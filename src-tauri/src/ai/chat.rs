//! Kullanıcının kendi sohbetiyle çalışma: anahtar ve ücret gerekmez.
//!
//! İstek bir sunucuya gitmez. Uygulama onu panoya koyar, kullanıcı Gemini, ChatGPT ya da Claude
//! sohbetine yapıştırır ve cevabı geri getirir. Sohbet sitesine uygulama hiç dokunmaz.
//! Kullanılamayan cevap hata değildir: aynı sohbete yapıştırılacak düzeltme isteği hazırlanır.

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::{Map, Value};
use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};

use super::{Part, Request, json as reader, studio};
use crate::error::{AppError, Code, Result};
use crate::state::lock;

/// Uygulamanın her isteğinde geçer; cevap yerine isteğin yapıştırıldığı bundan anlaşılır.
const IN_CHAT: &str = "Write it directly in this chat, not in a canvas, a document or a file.";

/// Uzun cevapta dosya da olur; `IN_CHAT` gibi bu da isteğin kendisini tanıtır.
const IN_REPLY: &str = "Put everything into this one reply, not into a canvas. If you cannot write \
that much into the chat, attach it as one .txt file.";

/// Tek cevaptaki bölümlerin başındaki satırlar.
const LESSON: &str = "=== lesson.json ===";
const FILM: &str = "=== film.js ===";
const GAME: &str = "=== game.js ===";
const END: &str = "=== end ===";

/// Bundan uzun metni her sohbet kutusu almayabilir; istek dosya olarak da verilebilir.
const LONG: usize = 20_000;
const REQUEST_FILE: &str = "request.txt";

/// İsteğin hangi basamak için olduğu; yeni yolculukta ve görevde yoktur.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Place {
    pub journey: String,
    pub stage: usize,
    pub title: String,
}

/// Yapıştırılan son cevap neden kullanılamadı?
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Fault {
    Empty,
    /// Cevap değil, isteğin kendisi yapıştırıldı.
    Own,
    /// Cevapta beklenen kod bloğu yok.
    Nothing,
    Cut,
    Missing,
    Broken,
}

/// Cevabı beklenen istek; arayüz bunu gösterir.
#[derive(Debug, Clone, Serialize)]
pub struct Ask {
    pub id: u64,
    pub name: &'static str,
    pub place: Option<Place>,
    /// Kullanıcının sohbete elle ekleyeceği dosyaların sayısı.
    pub files: usize,
    /// Atlanırsa ders hazır sahneler ya da hazır oyunlarla sürer.
    pub optional: bool,
    pub fault: Option<Fault>,
    /// Geri çevrilen cevap sayısı.
    pub tries: u32,
    pub long: bool,
    /// Metin, önceki sohbetin devamı; başka sohbette tek başına anlaşılmaz.
    pub follows: bool,
    /// Film ile oyun da bu cevapta istenir.
    pub programs: bool,
}

struct Open {
    ask: Ask,
    /// Kopyalanacak metin ve sohbet kapatıldıysa kullanılacak tam hali.
    text: String,
    whole: String,
    folder: Option<PathBuf>,
    /// Cevaptaki JSON'un üst düzey alanları.
    fields: Vec<String>,
    replies: UnboundedSender<Reply>,
}

enum Reply {
    Text(String),
    Skip,
}

type Listener = Box<dyn Fn(Vec<Ask>) + Send + Sync>;

/// Cevabı beklenen isteklerin durduğu yer.
#[derive(Default)]
pub struct Desk {
    last: AtomicU64,
    /// Panonun kaçıncı kez izlenmeye başlandığı; yeni izleme öncekini bitirir.
    watch: AtomicU64,
    open: Mutex<Vec<Open>>,
    /// Sohbete eklenecek dosyaların klasörü.
    root: PathBuf,
    listener: OnceLock<Listener>,
}

impl Desk {
    pub fn new(root: PathBuf) -> Self {
        // Uygulama kapanınca yarım kalan isteklerin dosyaları.
        let _ = std::fs::remove_dir_all(&root);
        Self { root, ..Default::default() }
    }

    /// İstekler değiştikçe çağrılır.
    pub fn listen(&self, listener: impl Fn(Vec<Ask>) + Send + Sync + 'static) {
        let _ = self.listener.set(Box::new(listener));
    }

    pub fn asks(&self) -> Vec<Ask> {
        lock(&self.open).iter().map(|open| open.ask.clone()).collect()
    }

    fn changed(&self) {
        if let Some(listener) = self.listener.get() {
            listener(self.asks());
        }
    }

    fn find<T>(&self, id: u64, take: impl FnOnce(&Open) -> T) -> Result<T> {
        let open = lock(&self.open);
        let found = open.iter().find(|open| open.ask.id == id);
        found.map(take).ok_or_else(|| AppError::new(Code::Closed, "istek artik beklemiyor"))
    }

    pub fn text(&self, id: u64, whole: bool) -> Result<String> {
        self.find(id, |open| if whole { open.whole.clone() } else { open.text.clone() })
    }

    pub fn folder(&self, id: u64) -> Result<Option<PathBuf>> {
        self.find(id, |open| open.folder.clone())
    }

    /// İsteği dosyaya yazar. Döner: dosyanın klasörü ve sohbete yapıştırılacak kısa metin.
    pub fn as_file(&self, id: u64) -> Result<(PathBuf, String)> {
        let (folder, text) =
            self.find(id, |open| (self.root.join(id.to_string()), open.whole.clone()))?;
        std::fs::create_dir_all(&folder)?;
        std::fs::write(folder.join(REQUEST_FILE), text)?;
        let place = self.find(id, |open| if open.ask.programs { IN_REPLY } else { IN_CHAT })?;
        let note = format!("Do exactly what the attached file {REQUEST_FILE} asks for. {place}");
        Ok((folder, note))
    }

    /// Panoyu izlemeye başlar; dönen sayı `watching` için.
    pub fn watch(&self) -> u64 {
        self.watch.fetch_add(1, Ordering::Relaxed) + 1
    }

    /// İstek hâlâ bekliyor mu, izleme de sonuncu mu?
    pub fn watching(&self, id: u64, watch: u64) -> bool {
        self.watch.load(Ordering::Relaxed) == watch && self.find(id, |_| ()).is_ok()
    }

    /// Metin, bekleyen isteğin cevabına benziyor mu? Kopyalanan başka hiçbir şey alınmaz.
    pub fn recognises(&self, id: u64, text: &str) -> bool {
        self.find(id, |open| {
            let Ask { name, programs, follows, .. } = open.ask;
            if is_own(text) {
                return false;
            }
            if matches!(name, "film" | "play") {
                return program(name, text).is_ok();
            }
            if programs && Sections::find(text).is_some() {
                return true;
            }
            let named = |field: &&String| text.contains(&format!("\"{field}\""));
            let least = if follows { 1 } else { open.fields.len().min(2) };
            text.contains('{') && open.fields.iter().filter(named).count() >= least
        })
        .unwrap_or(false)
    }

    pub fn answer(&self, id: u64, text: String) -> Result<()> {
        self.find(id, |open| drop(open.replies.send(Reply::Text(text))))
    }

    pub fn skip(&self, id: u64) -> Result<()> {
        self.find(id, |open| {
            if open.ask.optional {
                let _ = open.replies.send(Reply::Skip);
            }
        })
    }

    /// Bekleyen istekleri kapatır; onları bekleyen işler `Closed` hatasıyla biter.
    pub fn close(&self, journey: Option<&str>) {
        lock(&self.open).retain(|open| {
            let own = open.ask.place.as_ref().map(|place| place.journey.as_str());
            journey.is_some() && own != journey
        });
        self.changed();
    }

    fn open(&self, request: &Request, place: Option<Place>) -> Result<Talk<'_>> {
        let id = self.last.fetch_add(1, Ordering::Relaxed) + 1;
        let files = self.save_files(id, request)?;
        let whole = written(request, 0);
        let follows = request.said > 0;
        let (replies, answers) = unbounded_channel();
        lock(&self.open).push(Open {
            ask: Ask {
                id,
                name: request.name,
                place,
                files,
                optional: matches!(request.name, "film" | "play" | "repair"),
                fault: None,
                tries: 0,
                long: whole.chars().count() > LONG,
                follows,
                programs: !request.programs.is_empty(),
            },
            text: if follows { written(request, request.said) } else { whole.clone() },
            whole,
            folder: (files > 0).then(|| self.root.join(id.to_string())),
            fields: fields(request).into_iter().cloned().collect(),
            replies,
        });
        self.changed();
        Ok(Talk { desk: self, id, answers })
    }

    fn save_files(&self, id: u64, request: &Request) -> Result<usize> {
        let folder = self.root.join(id.to_string());
        let mut count = 0;
        for part in &request.parts {
            let Some((name, data)) = file(part, count + 1) else { continue };
            std::fs::create_dir_all(&folder)?;
            std::fs::write(folder.join(name), data)?;
            count += 1;
        }
        Ok(count)
    }

    /// Kullanılabilir bir cevap gelene kadar sorar.
    pub async fn talk<T: DeserializeOwned>(
        &self,
        request: &Request,
        place: Option<Place>,
        check: impl Fn(&mut T) -> std::result::Result<(), String>,
    ) -> Result<T> {
        let mut talk = self.open(request, place)?;
        let mut known = Map::new();
        loop {
            let text = match talk.answers.recv().await {
                Some(Reply::Text(text)) => text,
                Some(Reply::Skip) => return Err(AppError::new(Code::Refused, "atlandi")),
                None => return Err(AppError::new(Code::Closed, "istek kapatildi")),
            };
            match read(request, &text, &mut known, &check) {
                Ok(value) => return Ok(value),
                Err((fault, next)) => talk.again(fault, next),
            }
        }
    }
}

/// Süren bir konuşma; iş kesilirse isteği de kalkar.
struct Talk<'a> {
    desk: &'a Desk,
    id: u64,
    answers: UnboundedReceiver<Reply>,
}

impl Talk<'_> {
    fn again(&self, fault: Fault, next: Option<String>) {
        if let Some(open) = lock(&self.desk.open).iter_mut().find(|open| open.ask.id == self.id) {
            open.ask.fault = Some(fault);
            open.ask.tries += 1;
            if let Some(next) = next {
                open.ask.follows = true;
                open.whole = format!("{}\n\n{next}", open.whole);
                open.text = next;
            }
        }
        self.desk.changed();
    }
}

impl Drop for Talk<'_> {
    fn drop(&mut self) {
        let mut open = lock(&self.desk.open);
        let folder = open
            .iter()
            .position(|open| open.ask.id == self.id)
            .and_then(|at| open.remove(at).folder)
            .or_else(|| Some(self.desk.root.join(self.id.to_string())));
        drop(open);
        if let Some(folder) = folder {
            let _ = std::fs::remove_dir_all(folder);
        }
        self.desk.changed();
    }
}

// ---- İsteğin yazılışı -----------------------------------------------------------

fn is_program(request: &Request) -> bool {
    matches!(request.name, "film" | "play")
}

/// Sohbete eklenecek dosyanın adı ve içeriği.
fn file(part: &Part, number: usize) -> Option<(String, &[u8])> {
    match part {
        Part::Text(_) => None,
        Part::Image { mime, data } => {
            let kind = mime.rsplit('/').next().unwrap_or("jpeg").replace("jpeg", "jpg");
            Some((format!("{number}.{kind}"), data))
        }
        Part::Pdf { data, .. } => Some((format!("{number}.pdf"), data)),
    }
}

/// `said`: baştan kaç parçanın sohbette zaten durduğu.
fn written(request: &Request, said: usize) -> String {
    let mut out = String::new();
    if said == 0 {
        out.push_str(&request.system);
        out.push_str("\n\n");
    }
    let mut files = 0;
    for (index, part) in request.parts.iter().enumerate() {
        let text = match part {
            Part::Text(text) => text.clone(),
            _ => {
                files += 1;
                let name = file(part, files).map(|(name, _)| name).unwrap_or_default();
                format!("[Attached file: {name}]")
            }
        };
        if index >= said {
            out.push_str(&text);
            out.push_str("\n\n");
        }
    }
    out.push_str(&how(request));
    out
}

fn how(request: &Request) -> String {
    if is_program(request) {
        return format!(
            "How to reply: `code` is the content of one ```js code block. Write the whole program \
in that block and nothing else. {IN_CHAT}"
        );
    }
    if !request.programs.is_empty() {
        let programs: String = request
            .programs
            .iter()
            .map(|kind| match kind {
                studio::Kind::Film => format!("{FILM}\n(the whole program of the film)\n"),
                studio::Kind::Game => format!("{GAME}\n(the whole program of the game)\n"),
            })
            .collect();
        let both = if request.programs.len() > 1 { "both programs" } else { "the program" };
        return format!(
            "How to reply: with one single ```text code block and nothing else. In it stand the \
JSON object and {both}, one after the other, below marker lines that you copy exactly:

```text
{LESSON}
(one complete JSON object)
{programs}{END}
```

{IN_REPLY} Write all of it out; never shorten a part or point to something above. The JSON object \
fits the schema below. Inside its strings write a line break as \\n and a double quote as \\\". What \
stands below the other markers is plain JavaScript, not JSON.\n{}",
            request.schema
        );
    }
    format!(
        "How to reply: with one ```json code block and nothing else. {IN_CHAT} The block holds one \
complete JSON object that fits the schema below. Inside strings write a line break as \\n and a \
double quote as \\\".\n{}",
        request.schema
    )
}

// ---- Cevabın okunması -----------------------------------------------------------

type Unusable = (Fault, Option<String>);

/// `known`: konuşmada şimdiye kadar gelen alanlar. Sohbet yalnız eksik ya da yanlış alanı
/// yeniden gönderebilir, uzun cevap da parça parça gelebilir.
fn read<T: DeserializeOwned>(
    request: &Request,
    text: &str,
    known: &mut Map<String, Value>,
    check: &impl Fn(&mut T) -> std::result::Result<(), String>,
) -> std::result::Result<T, Unusable> {
    if text.trim().is_empty() {
        return Err((Fault::Empty, None));
    }
    if is_own(text) {
        return Err((Fault::Own, None));
    }
    let fields = fields(request);
    let again = |reason: &str| {
        let form = if is_program(request) {
            "Reply with the whole corrected program in one ```js code block.".to_string()
        } else if fields.len() > 1 {
            format!(
                "Reply with one ```json code block that holds a JSON object with the corrected \
top-level fields ({}), each of them complete. Leave out the fields that were right.",
                list(&fields)
            )
        } else {
            "Reply again with the complete JSON object in one ```json code block.".into()
        };
        Some(format!("Your previous reply could not be used: {reason}\n{form} {IN_CHAT}"))
    };

    let value = match object(request, text) {
        Ok(value) => value,
        Err((Fault::Cut, _)) if fields.len() > 1 => {
            let half: Vec<&String> =
                fields.iter().filter(|f| !known.contains_key(**f)).copied().collect();
            let half = &half[..half.len().div_ceil(2)];
            let next = format!(
                "Your reply was cut off before its end. Send it in pieces. Now reply with one \
```json code block that holds a JSON object with only these top-level fields, complete: {}. I will \
ask for the rest. {IN_CHAT}",
                list(half)
            );
            return Err((Fault::Cut, Some(next)));
        }
        Err((Fault::Cut, _)) => {
            return Err((Fault::Cut, again("it was cut off before its end.")));
        }
        Err((fault, reason)) => return Err((fault, again(&reason))),
    };
    for (name, field) in value {
        if fields.contains(&&name) || programs(request).any(|program| program == name) {
            known.insert(name, field);
        }
    }
    // Eksik program dersi bekletmez, sonra ayrıca istenir.
    for name in programs(request) {
        known.entry(name).or_insert_with(|| "".into());
    }
    let reason = match serde_json::from_value::<T>(Value::Object(known.clone())) {
        Ok(mut value) => match check(&mut value) {
            Ok(()) => return Ok(value),
            Err(reason) => reason,
        },
        Err(error) => format!("the JSON does not fit the schema: {error}"),
    };
    let missing: Vec<&String> =
        fields.iter().filter(|name| !known.contains_key(**name)).copied().collect();
    let programs = ["film", "play"].iter().any(|name| known.get(*name).is_some_and(|c| c != ""));
    if !missing.is_empty() && (missing.len() < fields.len() || programs) {
        let next = format!(
            "Good so far. Now reply with one ```json code block that holds a JSON object with the \
top-level fields that are still missing, complete: {}. Keep to the same rules, and write a double \
quote inside a string as \\\". {IN_CHAT}",
            list(&missing)
        );
        return Err((Fault::Missing, Some(next)));
    }
    Err((Fault::Broken, again(&reason)))
}

fn list(names: &[&String]) -> String {
    names.iter().map(|name| format!("`{name}`")).collect::<Vec<_>>().join(", ")
}

/// Cevapta istenen programların alanları.
fn programs(request: &Request) -> impl Iterator<Item = &'static str> {
    request.programs.iter().map(|kind| match kind {
        studio::Kind::Film => "film",
        studio::Kind::Game => "play",
    })
}

fn fields(request: &Request) -> Vec<&String> {
    request.schema["properties"].as_object().into_iter().flat_map(Map::keys).collect()
}

/// Cevap değil, isteğin kendisi mi?
fn is_own(text: &str) -> bool {
    text.contains(IN_CHAT) || text.contains(IN_REPLY)
}

fn object(
    request: &Request,
    text: &str,
) -> std::result::Result<Map<String, Value>, (Fault, String)> {
    const NO_BLOCK: &str = "it has no such code block.";
    if is_program(request) {
        let code = program(request.name, text).map_err(|fault| (fault, NO_BLOCK.into()))?;
        return Ok(Map::from_iter([("code".to_string(), Value::String(code))]));
    }
    let mut found = Map::new();
    let mut body = text.to_string();
    if let Some(sections) = (!request.programs.is_empty()).then(|| Sections::find(text)).flatten() {
        for (name, code) in [("film", sections.film), ("play", sections.play)] {
            if let Some(code) = code {
                found.insert(name.into(), code.into());
            }
        }
        body = sections.lesson.unwrap_or_default();
    }
    let problem = match reader::parse::<Value>(&body) {
        Ok(Value::Object(map)) => {
            found.extend(map.into_iter().filter(|(name, _)| !matches!(&**name, "film" | "play")));
            return Ok(found);
        }
        Ok(_) => String::from(NO_BLOCK),
        Err(problem) => problem,
    };
    // Bir yeri bozuksa ya da sonu yoksa sağlam alanlar kalır, yalnızca öbürleri yeniden istenir.
    found.extend(reader::salvage(&body, &fields(request)));
    if !found.is_empty() {
        Ok(found)
    } else if problem.contains("cut off") || problem.contains("EOF") {
        Err((Fault::Cut, problem))
    } else if problem.contains("not valid JSON") {
        Err((Fault::Broken, problem))
    } else {
        Err((Fault::Nothing, NO_BLOCK.into()))
    }
}

/// Tek cevapta gelen ders ile programlar.
#[derive(Default)]
struct Sections {
    lesson: Option<String>,
    film: Option<String>,
    play: Option<String>,
}

impl Sections {
    /// Bölümleri işaret satırlarından, onlar yazılmadıysa ayrı kod bloklarından ayırır.
    fn find(text: &str) -> Option<Self> {
        let mut parts: Vec<(Option<&str>, Vec<&str>)> = vec![];
        let (mut ended, mut fences, mut marked) = (false, 0, false);
        for line in text.lines() {
            if let Some(mark) =
                [LESSON, FILM, GAME, END].into_iter().find(|mark| is_mark(line, mark))
            {
                marked = true;
                ended = mark == END;
                if ended {
                    break;
                }
                parts.push((Some(mark), vec![]));
            } else if line.trim_start().starts_with("```") {
                fences += 1;
                match parts.last_mut() {
                    _ if !marked => parts.push((None, vec![])),
                    // Notun içinde de kod bloğu olabilir; JSON okunurken baştaki ve sondaki atlanır.
                    Some((Some(LESSON), lines)) => lines.push(line),
                    _ => {}
                }
            } else if let Some((_, lines)) = parts.last_mut() {
                lines.push(line);
            }
        }
        // Son bölüm, bloğu kapanmadıysa yarım kalmış olabilir.
        let closed = ended || (fences > 0 && fences % 2 == 0);
        let last = parts.len().saturating_sub(1);
        let mut found = Self::default();
        for (index, (mark, lines)) in parts.into_iter().enumerate() {
            if marked && mark.is_none() {
                continue;
            }
            let body = lines.join("\n").trim().to_string();
            let whole = closed
                || index < last
                || lines.iter().rfind(|l| !l.trim().is_empty()).is_some_and(|l| l.starts_with('}'));
            let is_program = |name| whole && body.len() >= studio::LEAST && defines(&body, name);
            if mark != Some(LESSON) && mark != Some(GAME) && is_program("film") {
                found.film = Some(body);
            } else if mark != Some(LESSON) && mark != Some(FILM) && is_program("game") {
                found.play = Some(body);
            } else if mark == Some(LESSON) || (mark.is_none() && body.starts_with('{')) {
                found.lesson = Some(body);
            }
        }
        (marked || found.lesson.is_some() && (found.film.is_some() || found.play.is_some()))
            .then_some(found)
    }
}

fn is_mark(line: &str, mark: &str) -> bool {
    line.trim_matches(|c: char| c.is_whitespace() || matches!(c, '*' | '`' | '#'))
        .eq_ignore_ascii_case(mark)
}

fn defines(code: &str, name: &str) -> bool {
    code.match_indices("function").any(|(at, word)| {
        let rest = code[at + word.len()..].trim_start_matches([' ', '*']);
        rest.strip_prefix(name).is_some_and(|rest| rest.trim_start().starts_with('('))
    })
}

/// Cevaptaki film ya da oyun programı. İkisi aynı sohbetten gelir; birinin yerine öbürü
/// yapıştırılmış olabilir.
fn program(name: &str, text: &str) -> std::result::Result<String, Fault> {
    let sections = Sections::find(text).unwrap_or_default();
    if let Some(code) = if name == "film" { sections.film } else { sections.play } {
        return Ok(code);
    }
    let parsed = reader::parse::<Value>(text).ok();
    let code = match parsed.and_then(|value| value["code"].as_str().map(String::from)) {
        Some(code) => code,
        None => block(text)?,
    };
    if defines(&code, if name == "film" { "film" } else { "game" }) {
        Ok(code)
    } else {
        Err(Fault::Nothing)
    }
}

/// Kod bloğunun içi ya da yalnız kod kopyalandıysa metnin kendisi.
fn block(text: &str) -> std::result::Result<String, Fault> {
    if let Some((_, rest)) = text.split_once("```") {
        let (_, rest) = rest.split_once('\n').ok_or(Fault::Cut)?;
        return rest.rsplit_once("```").map(|(code, _)| code.into()).ok_or(Fault::Cut);
    }
    // Bloktan kopyalanan metnin başında dilin adı kalabilir ("JavaScript").
    let starts = ["const ", "let ", "var ", "function", "class ", "//", "/*", "\"use", "'use"];
    let code = text.lines().skip_while(|line| !starts.iter().any(|s| line.starts_with(s)));
    Ok(code.collect::<Vec<_>>().join("\n"))
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use serde_json::json;

    use super::*;
    use crate::ai::prompts::object as schema;

    fn request(name: &'static str, fields: &[&str]) -> Request {
        let text = || json!({"type": "string"});
        let fields: Vec<_> = fields.iter().map(|field| (*field, text())).collect();
        Request {
            system: "Sen öğretmensin.".into(),
            parts: vec![Part::Text("Soru".into())],
            name,
            schema: schema(&fields),
            ..Default::default()
        }
    }

    fn full(value: &mut Value) -> std::result::Result<(), String> {
        let good = ["a", "b"].iter().all(|f| value[f].as_str().is_some_and(|t| t != "kötü"));
        if good { Ok(()) } else { Err("a or b is wrong".into()) }
    }

    /// Cevapları sırayla yapıştırır. Döner: sonuç, her cevaptan sonraki kusur ve yeni istek.
    async fn paste(
        request: Request,
        replies: &[&str],
    ) -> (Result<Value>, Vec<(Option<Fault>, String)>) {
        let desk = Arc::new(Desk::default());
        let check = if is_program(&request) { |_: &mut Value| Ok(()) } else { full };
        let work = {
            let desk = desk.clone();
            tokio::spawn(async move { desk.talk(&request, None, check).await })
        };
        let mut seen = vec![];
        for reply in replies {
            tokio::task::yield_now().await;
            desk.answer(1, reply.to_string()).unwrap();
            tokio::task::yield_now().await;
            if let Some(ask) = desk.asks().first() {
                seen.push((ask.fault, desk.text(1, false).unwrap()));
            }
        }
        desk.close(None);
        let result = work.await.unwrap();
        assert!(desk.asks().is_empty());
        (result, seen)
    }

    #[tokio::test]
    async fn a_good_reply_ends_the_talk() {
        let good = "Elbette:\n```json\n{\"a\": \"1\", \"b\": \"2\"}\n```";
        let (result, seen) = paste(request("lesson", &["a", "b"]), &[good]).await;
        assert_eq!(result.unwrap(), json!({"a": "1", "b": "2"}));
        assert!(seen.is_empty());
    }

    #[tokio::test]
    async fn unusable_replies_are_explained_and_asked_again() {
        let own = written(&request("lesson", &["a", "b"]), 0);
        let replies =
            ["  ", own.as_str(), "Dersi tuvale yazdım.", "{\"a\": \"1\", \"b\": \"yar", "{}"];
        let (result, seen) = paste(request("lesson", &["a", "b"]), &replies).await;
        assert_eq!(result.unwrap_err().code, Code::Closed);
        let faults: Vec<_> = seen.iter().filter_map(|(fault, _)| *fault).collect();
        use Fault::*;
        assert_eq!(faults, [Empty, Own, Nothing, Cut, Broken]);
        // Yanlış şey yapıştırıldıysa istek aynı kalır; bozuk cevapta düzeltme isteği gelir.
        assert!(seen[1].1.starts_with("Sen öğretmensin."));
        assert!(seen[3].1.contains("only these top-level fields, complete: `a`."));
    }

    #[tokio::test]
    async fn fields_may_come_one_by_one_and_be_corrected_alone() {
        let replies = ["{\"a\": \"1\"}", "{\"b\": \"kötü\"}", "{\"b\": \"2\", \"c\": \"fazla\"}"];
        let (result, seen) = paste(request("lesson", &["a", "b"]), &replies).await;
        assert_eq!(result.unwrap(), json!({"a": "1", "b": "2"}));
        assert_eq!(seen[0].0, Some(Fault::Missing));
        assert!(seen[0].1.contains("still missing, complete: `b`."), "{}", seen[0].1);
        assert_eq!(seen[1].0, Some(Fault::Broken));
        assert!(seen[1].1.contains("a or b is wrong"));
    }

    #[tokio::test]
    async fn programs_are_found_however_they_were_copied() {
        let code = "const A = {x: 1};\nfunction* film(stage) {\n  yield* wait(1);\n}";
        let json = json!({ "code": code }).to_string();
        for reply in [
            format!("İşte film:\n```javascript\n{code}\n```\nİyi dersler!"),
            format!("```\n{code}\n```"),
            format!("JavaScript\n{code}"),
            code.to_string(),
            json,
        ] {
            let (result, _) = paste(request("film", &["code"]), &[&reply]).await;
            assert_eq!(result.unwrap()["code"].as_str().unwrap().trim(), code, "{reply}");
        }
        // Oyun isteğine film yapıştırıldı.
        let block = format!("```js\n{code}\n```");
        let (_, seen) = paste(request("play", &["code"]), &[code, &block]).await;
        assert!(seen.iter().all(|(fault, _)| *fault == Some(Fault::Nothing)));
        let cut = format!("```js\n{code}");
        let (_, seen) = paste(request("film", &["code"]), &[&cut, "Filmi yazdım."]).await;
        assert_eq!((seen[0].0, seen[1].0), (Some(Fault::Cut), Some(Fault::Nothing)));
    }

    /// Dersi, filmi ve oyunu tek cevapta isteyen istek.
    fn together() -> Request {
        Request {
            programs: &[studio::Kind::Film, studio::Kind::Game],
            ..request("lesson", &["a", "b"])
        }
    }

    fn code(name: &str) -> String {
        format!(
            "const T = `a`;\nfunction* {name}(stage) {{\n{}}}",
            "  yield* wait(1);\n".repeat(12)
        )
    }

    #[tokio::test]
    async fn the_lesson_and_both_programs_come_in_one_reply() {
        let (film, game) = (code("film"), code("game"));
        let json = "{\"a\": \"1\", \"b\": \"2\"}";
        let body = format!("{LESSON}\n{json}\n{FILM}\n{film}\n{GAME}\n{game}\n{END}");
        let whole = json!({"a": "1", "b": "2", "film": film, "play": game});
        for reply in [
            body.clone(),
            format!("İşte ders:\n```text\n{body}\n```\nİyi dersler!"),
            // Her bölümü ayrı bloğa koymuş ya da işaret satırlarını kalın yazmış.
            format!(
                "**{LESSON}**\n```json\n{json}\n```\n**{FILM}**\n```js\n{film}\n```\n**{GAME}**\n```js\n{game}\n```"
            ),
            // İşaret satırlarını hiç yazmamış.
            format!("```json\n{json}\n```\n```js\n{film}\n```\n```js\n{game}\n```"),
            body.replace('\n', "\r\n"),
        ] {
            let (result, seen) = paste(together(), &[&reply]).await;
            let mut made = result.unwrap();
            for name in ["film", "play"] {
                made[name] = made[name].as_str().unwrap().replace("\r\n", "\n").into();
            }
            assert_eq!(made, whole, "{reply}");
            assert!(seen.is_empty());
        }
    }

    #[tokio::test]
    async fn a_reply_cut_in_a_program_keeps_everything_before_it() {
        let (film, game) = (code("film"), code("game"));
        let json = "{\"a\": \"1\", \"b\": \"2\"}";
        let cut = &game[..game.len() - 9];
        let reply = format!("```text\n{LESSON}\n{json}\n{FILM}\n{film}\n{GAME}\n{cut}");
        let made = paste(together(), &[&reply]).await.0.unwrap();
        assert_eq!((made["film"].as_str(), made["play"].as_str()), (Some(&*film), Some("")));
        // Programlar gelip dersin bir alanı bozuksa yalnızca o alan istenir.
        let reply = format!("{LESSON}\n{{\"a\": \"1\"}}\n{FILM}\n{film}\n{GAME}\n{game}\n{END}");
        let (result, seen) = paste(together(), &[&reply, "{\"b\": \"2\"}"]).await;
        assert!(
            seen[0].1.contains("still missing, complete: `b`, and")
                || seen[0].1.contains("complete: `b`.")
        );
        let made = result.unwrap();
        assert_eq!((made["b"].as_str(), made["play"].as_str()), (Some("2"), Some(&*game)));
    }

    #[test]
    fn only_the_awaited_answer_is_taken_from_the_clipboard() {
        let desk = Desk::default();
        let _lesson = desk.open(&together(), None).unwrap();
        let _film = desk.open(&request("film", &["code"]), None).unwrap();
        let film = code("film");
        let reply = format!("{LESSON}\n{{\"a\": \"1\", \"b\"");
        assert!(desk.recognises(1, &reply), "yarim cevap da alinir, eksigi istenir");
        assert!(desk.recognises(1, "{\"a\": \"1\", \"b\": \"2\"}"));
        assert!(desk.recognises(2, &format!("```js\n{film}\n```")));
        for other in ["parola123", "{\"x\": 1}", "function f() {}", &desk.text(1, true).unwrap()] {
            assert!(!desk.recognises(1, other) && !desk.recognises(2, other), "{other}");
        }
        assert!(!desk.recognises(2, &code("game")));
        // Yeni izleme öncekini bitirir; cevabı alınan istek izlenmez.
        let first = desk.watch();
        assert!(desk.watching(1, first));
        let second = desk.watch();
        assert!(!desk.watching(1, first) && desk.watching(2, second));
        drop(_film);
        assert!(!desk.watching(2, second));
    }

    #[tokio::test]
    async fn only_extras_can_be_skipped_and_dropped_work_leaves_nothing() {
        let desk = Arc::new(Desk::default());
        let ask = |name| {
            let desk = desk.clone();
            tokio::spawn(async move {
                desk.talk::<Value>(&request(name, &["code"]), None, |_| Ok(())).await
            })
        };
        let (film, lesson) = (ask("film"), ask("lesson"));
        while desk.asks().len() < 2 {
            tokio::task::yield_now().await;
        }
        for one in desk.asks() {
            desk.skip(one.id).unwrap();
        }
        assert_eq!(film.await.unwrap().unwrap_err().code, Code::Refused);
        assert_eq!(desk.asks().len(), 1);
        lesson.abort();
        assert!(lesson.await.unwrap_err().is_cancelled());
        assert!(desk.asks().is_empty());
        assert_eq!(desk.answer(2, String::new()).unwrap_err().code, Code::Closed);
    }

    #[tokio::test]
    async fn attachments_wait_in_a_folder_until_the_reply_comes() {
        let root = std::env::temp_dir().join(format!("pos-chat-{}", uuid::Uuid::new_v4()));
        let desk = Desk::new(root.clone());
        let mut request = request("plan", &["a"]);
        request.parts.insert(0, Part::Image { mime: "image/jpeg".into(), data: vec![1, 2] });
        request.parts.insert(1, Part::Pdf { name: "kitap.pdf".into(), data: vec![3] });
        let talk = desk.open(&request, None).unwrap();
        let folder = desk.folder(1).unwrap().unwrap();
        assert_eq!(std::fs::read(folder.join("1.jpg")).unwrap(), [1, 2]);
        assert_eq!(std::fs::read(folder.join("2.pdf")).unwrap(), [3]);
        assert!(desk.text(1, false).unwrap().contains("[Attached file: 2.pdf]"));
        let (place, note) = desk.as_file(1).unwrap();
        assert_eq!(place, folder);
        assert!(note.contains(IN_CHAT), "yanlislikla geri yapistirilirsa taninmali");
        let saved = std::fs::read_to_string(folder.join(REQUEST_FILE)).unwrap();
        assert_eq!(saved, desk.text(1, true).unwrap());
        drop(talk);
        assert!(!folder.exists());
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn a_follow_up_repeats_only_what_is_new() {
        let mut request = request("repair", &["edits", "code"]);
        request.parts.push(Part::Text("Düzelt".into()));
        request.said = 1;
        let desk = Desk::default();
        let _talk = desk.open(&request, None).unwrap();
        let (short, whole) = (desk.text(1, false).unwrap(), desk.text(1, true).unwrap());
        assert!(short.starts_with("Düzelt") && !short.contains("Soru"));
        assert!(whole.starts_with("Sen öğretmensin.") && whole.contains("Soru"));
        assert!(desk.asks()[0].follows && desk.asks()[0].optional);
    }
}
