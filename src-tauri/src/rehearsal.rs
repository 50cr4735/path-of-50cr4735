//! Yapay zekânın yazdığı programın denenmesi ve düzelttirilmesi.
//!
//! Kod burada çalıştırılmaz: arayüz onu dosyalara, ağa ve uygulamanın kendisine ulaşamadığı
//! kilitli bir alanda baştan sona yürütür, raporu ve küçük kareleri geri verir.

use std::collections::HashMap;
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

use crate::ai::studio::{self, Kind, Program, Repair, Report};
use crate::ai::{Client, Request};
use crate::error::{Code, Result};
use crate::model::{Lang, ProviderId};
use crate::state::{State, Step, lock};

/// Arayüz takılan programı kendisi durdurur; bu süre yalnızca pencere kapandığında dolar.
const PATIENCE: Duration = Duration::from_secs(300);
/// İlk yazımdan sonra en çok kaç düzeltme istenir.
const REPAIRS: usize = 2;

pub struct Trial {
    pub report: Report,
    /// Filmin ya da oyunun küçük kareleri (JPEG).
    pub sheets: Vec<Vec<u8>>,
}

/// Arayüzden sonucu beklenen denemeler.
#[derive(Default)]
pub struct Trials {
    last: AtomicU64,
    waiting: Mutex<HashMap<u64, oneshot::Sender<Trial>>>,
}

impl Trials {
    fn open(&self) -> (u64, oneshot::Receiver<Trial>) {
        let id = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let (sender, answer) = oneshot::channel();
        lock(&self.waiting).insert(id, sender);
        (id, answer)
    }

    fn close(&self, id: u64) {
        lock(&self.waiting).remove(&id);
    }

    pub fn answer(&self, id: u64, trial: Trial) {
        if let Some(sender) = lock(&self.waiting).remove(&id) {
            let _ = sender.send(trial);
        }
    }
}

#[derive(Clone, Serialize)]
struct Call {
    id: u64,
    kind: Kind,
    code: String,
    lang: Lang,
    /// Filmin istenen süresi, saniye.
    length: (u32, u32),
    /// Programlar tek tek denendi; birleşmiş hali yalnızca yürütülür, resmine bakılmaz.
    joined: bool,
}

/// Programı arayüzde denetir. Arayüz yanıt vermezse `None`.
pub async fn rehearse(
    app: &AppHandle,
    kind: Kind,
    code: String,
    lang: Lang,
    length: (u32, u32),
    joined: bool,
) -> Option<Trial> {
    let trials = &app.state::<State>().trials;
    let (id, answer) = trials.open();
    let sent = app.emit("rehearse", Call { id, kind, code, lang, length, joined });
    let trial = match sent {
        Ok(()) => tokio::time::timeout(PATIENCE, answer).await.ok()?.ok(),
        Err(_) => None,
    };
    trials.close(id);
    trial
}

/// Programı yazdırır, dener, kusurlarını bir kez düzelttirir. `written`: dersle birlikte gelmiş
/// program varsa ilk istek yapılmaz. Döner: çalışan en iyi sürüm ve
/// raporu; hiçbir sürüm çalışmadıysa `None`.
///
/// Hata yalnızca ilk istekte bağlantı ya da hesap yüzünden çıkarsa döner: bunu kullanıcı
/// giderip yeniden deneyebilir. Eldeki çalışan sürüm sonraki bir hata yüzünden kaybolmaz.
pub async fn produce<Tried: Future<Output = Option<Trial>>>(
    client: &Client,
    kind: Kind,
    written: Option<String>,
    request: impl Fn() -> Request,
    rehearse: impl Fn(String) -> Tried,
    tell: impl Fn(Step),
) -> Result<Option<(String, Report)>> {
    let mut code = match written {
        Some(code) if !code.is_empty() => code,
        missing => {
            tell(Step::Writing);
            let first = match missing {
                Some(_) => studio::still_missing(kind, request()),
                None => request(),
            };
            match client.generate(first, studio::check).await {
                Ok(Program { code }) => code,
                // Program yazamayan ya da yazmayı reddeden model dersi durdurmaz.
                Err(e) if matches!(e.code, Code::BadOutput | Code::Truncated | Code::Refused) => {
                    return Ok(None);
                }
                Err(error) => return Err(error),
            }
        }
    };
    let mut best: Option<(String, Report)> = None;
    let mut reviewed = false;
    for repairs in 0..=REPAIRS {
        tell(Step::Trying);
        let Some(Trial { report, mut sheets }) = rehearse(code.clone()).await else { break };
        let improved =
            |(_, old): &(String, Report)| report.problems.len() <= old.problems.len() + 1;
        if report.ok && best.as_ref().is_none_or(improved) {
            best = Some((code.clone(), report.clone()));
        }
        // Çalışan program bir kez gözden geçirilir, çalışmayan hakkı bitene kadar düzeltilir.
        // Sohbette her düzeltme bir kopyalama demektir: çalışan program olduğu gibi kalır.
        let useful = if report.ok {
            client.provider != ProviderId::Chat
                && !std::mem::replace(&mut reviewed, true)
                && (client.sees() || !report.problems.is_empty())
        } else {
            best.is_none()
        };
        if !useful || repairs == REPAIRS || client.provider == ProviderId::Demo {
            break;
        }
        tell(Step::Polishing);
        if !client.sees() {
            sheets.clear();
        }
        let again = studio::repair(kind, request(), &code, &report, sheets);
        match client.generate(again, |repair: &mut Repair| repair.apply(&code)).await {
            Ok(repair) if repair.code != code => code = repair.code,
            _ => break,
        }
    }
    Ok(best)
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;

    use serde_json::{Value, json};

    use super::*;
    use crate::ai::Part;
    use crate::ai::wire::{Reply, client, error, ok, serve};

    /// OpenAI uyumlu sunucunun yanıtı.
    fn says(answer: Value) -> Reply {
        ok(
            json!({"choices": [{"message": {"content": answer.to_string()}, "finish_reason": "stop"}]}),
        )
    }

    fn program(mark: &str) -> String {
        format!("function* film(stage) {{ /* {mark} */ {} }}", "yield* wait(1); ".repeat(15))
    }

    /// Sırayla verilen yanıtlar ve deneme sonuçlarıyla akışı yürütür. Döner: sonuç, denenen
    /// programlar, bildirilen adımlar.
    async fn run(
        replies: Vec<Reply>,
        trials: &[std::result::Result<usize, &str>],
    ) -> (Result<Option<String>>, Vec<String>, Vec<Step>) {
        run_with(None, replies, trials).await
    }

    async fn run_with(
        written: Option<String>,
        replies: Vec<Reply>,
        trials: &[std::result::Result<usize, &str>],
    ) -> (Result<Option<String>>, Vec<String>, Vec<Step>) {
        let (url, _seen) = serve(replies);
        let client = client(ProviderId::Compatible, "m", &url);
        let (tried, steps) = (RefCell::new(vec![]), RefCell::new(vec![]));
        let rehearse = |code: String| {
            let turn = tried.borrow().len();
            tried.borrow_mut().push(code);
            std::future::ready(trials.get(turn).map(|trial| {
                let report = match trial {
                    Ok(problems) => Report {
                        ok: true,
                        problems: vec!["kusur".into(); *problems],
                        ..Default::default()
                    },
                    Err(error) => Report { error: (*error).into(), ..Default::default() },
                };
                Trial { report, sheets: vec![vec![1]] }
            }))
        };
        let request = || Request {
            parts: vec![Part::Text("istek".into())],
            shared: 1,
            name: "film",
            ..Default::default()
        };
        let made = produce(&client, Kind::Film, written, request, rehearse, |step| {
            steps.borrow_mut().push(step)
        })
        .await;
        (made.map(|best| best.map(|(code, _)| code)), tried.into_inner(), steps.into_inner())
    }

    #[tokio::test]
    async fn a_clean_program_is_used_as_it_is() {
        let (made, tried, steps) = run(vec![says(json!({"code": program("a")}))], &[Ok(0)]).await;
        assert_eq!(made.unwrap(), Some(program("a")));
        assert_eq!(tried.len(), 1);
        assert_eq!(steps, [Step::Writing, Step::Trying]);
    }

    #[tokio::test]
    async fn a_program_that_came_with_the_lesson_is_not_asked_for_again() {
        let (made, tried, steps) = run_with(Some(program("a")), vec![], &[Ok(0)]).await;
        assert_eq!((made.unwrap(), tried.len()), (Some(program("a")), 1));
        assert_eq!(steps, [Step::Trying]);
        // Derste eksik kaldıysa istenir.
        let reply = says(json!({"code": program("b")}));
        let (made, _, steps) = run_with(Some(String::new()), vec![reply], &[Ok(0)]).await;
        assert_eq!(made.unwrap(), Some(program("b")));
        assert_eq!(steps, [Step::Writing, Step::Trying]);
    }

    #[tokio::test]
    async fn faults_are_sent_back_and_the_better_version_wins() {
        let fix = |from: &str, to: &str| {
            says(
                json!({"edits": [{"find": format!("/* {from} */"), "replace": format!("/* {to} */")}], "code": ""}),
            )
        };
        let first = || says(json!({"code": program("a")}));
        let (made, tried, steps) = run(vec![first(), fix("a", "b")], &[Ok(3), Ok(0)]).await;
        assert_eq!(made.unwrap(), Some(program("b")));
        assert_eq!(tried.len(), 2);
        assert_eq!(steps, [Step::Writing, Step::Trying, Step::Polishing, Step::Trying]);

        // Düzeltme programı bozduysa ya da kötüleştirdiyse önceki sürüm kalır.
        let (made, ..) = run(vec![first(), fix("a", "b")], &[Ok(3), Err("bozuldu")]).await;
        assert_eq!(made.unwrap(), Some(program("a")));
        let (made, ..) = run(vec![first(), fix("a", "b")], &[Ok(1), Ok(9)]).await;
        assert_eq!(made.unwrap(), Some(program("a")));
        // Düzeltme isteği hata verdiyse de.
        let (made, ..) = run(vec![first(), error(401, "anahtar")], &[Ok(1)]).await;
        assert_eq!(made.unwrap(), Some(program("a")));

        // Çalışmayan program iki kez düzeltilir.
        let replies = vec![first(), fix("a", "b"), fix("b", "c")];
        let (made, tried, _) = run(replies, &[Err("x"), Err("y"), Ok(2)]).await;
        assert_eq!(made.unwrap(), Some(program("c")));
        assert_eq!(tried.len(), 3);
    }

    #[tokio::test]
    async fn without_a_working_program_the_lesson_goes_on() {
        let first = || says(json!({"code": program("a")}));
        let same = || says(json!({"edits": [], "code": ""}));
        let (made, ..) = run(vec![first(), same()], &[Err("x")]).await;
        assert_eq!(made.unwrap(), None);
        // Kod yerine boş yanıt veren model.
        let empty = || says(json!({"code": ""}));
        let (made, tried, _) = run(vec![empty(), empty()], &[]).await;
        assert!(made.unwrap().is_none() && tried.is_empty());
        // Arayüz yanıt vermedi.
        let (made, ..) = run(vec![first()], &[]).await;
        assert_eq!(made.unwrap(), None);
        // Hesap hatasını kullanıcı görmeli.
        let (made, ..) = run(vec![error(401, "anahtar gecersiz")], &[]).await;
        assert_eq!(made.unwrap_err().code, Code::Auth);
    }
}
