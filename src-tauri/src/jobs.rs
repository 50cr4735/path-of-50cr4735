//! Yolculuğun planlanması ve basamak içeriğinin hazırlanması.
//!
//! Bir basamak açıldığında önce ders notu yazılır; PDF, video senaryosu ile sesi ve
//! quiz ile görev bu nottan, aynı anda üretilir. Biten her parça diske yazılır:
//! uygulama kapanırsa ya da bir parça hata verirse yalnızca eksik olan yeniden yapılır.

use std::future::Future;
use std::path::PathBuf;

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::task::spawn_blocking;

use crate::ai::{Client, Part, prompts};
use crate::error::{AppError, Code, Result};
use crate::model::{
    Clip, Journey, JourneyRequest, Lang, MAX_LEVEL, Notes, Profile, Script, Stage, Unit, Voice,
};
use crate::state::{Piece, State, Status};
use crate::store::{read_json, write_file, write_json};
use crate::{attach, pdf, plan, quiz, tts};

/// Basamağın istemine eklenen belge bölümlerinin toplam uzunluğu.
const PASSAGE_CHARS: usize = 14_000;

#[derive(Clone, Serialize)]
struct StageEvent<'a> {
    journey: &'a str,
    stage: usize,
    piece: Piece,
    status: Status,
}

// ---- Yeni yolculuk --------------------------------------------------------------

fn validate(request: &JourneyRequest) -> Result<()> {
    if request.topic.trim().is_empty() {
        return Err(AppError::invalid("konu bos"));
    }
    if request.to_level <= request.from_level || request.to_level > MAX_LEVEL {
        return Err(AppError::invalid("hedef duzey baslangictan yuksek olmali"));
    }
    if !(1..=plan::MAX_DAYS).contains(&request.days)
        || !(5..=600).contains(&request.minutes_per_day)
    {
        return Err(AppError::invalid("sure gecersiz"));
    }
    if request.files.len() > attach::MAX_FILES {
        return Err(AppError::invalid("cok fazla dosya"));
    }
    Ok(())
}

pub async fn create_journey(app: &AppHandle, request: JourneyRequest) -> Result<Journey> {
    let state = app.state::<State>();
    validate(&request)?;
    let client = state.client()?;
    let Ok(_only_one) = state.creating.try_lock() else {
        return Err(AppError::new(Code::Busy, "baska bir yolculuk hazirlaniyor"));
    };

    let id = uuid::Uuid::new_v4().to_string();
    let dir = state.store.journey_dir(&id)?;
    let made = tokio::select! {
        made = build_journey(app, &state, &client, &id, request) => made,
        () = state.cancel_creating.notified() => Err(AppError::new(Code::Busy, "cancelled")),
    };
    if made.is_err() {
        // Yarım kalan yolculuğun kopyalanan dosyaları.
        let _ = std::fs::remove_dir_all(dir);
    }
    made
}

async fn build_journey(
    app: &AppHandle,
    state: &State,
    client: &Client,
    id: &str,
    request: JourneyRequest,
) -> Result<Journey> {
    let lang = state.settings().language;
    let profile = state.store.profile().unwrap_or_default();
    let step = |name: &str| app.emit("creating", name);

    step("files")?;
    let folder = state.store.journey_dir(id)?.join("files");
    let (paths, reads_pdf) = (request.files.clone(), client.reads_pdf());
    let (attachments, material) = spawn_blocking(move || -> Result<_> {
        let attachments =
            paths.iter().map(|path| attach::import(path, &folder)).collect::<Result<Vec<_>>>()?;
        let material = attach::parts(&folder, &attachments, reads_pdf)?;
        Ok((attachments, material))
    })
    .await??;

    step("plan")?;
    let stages = plan::stage_count(request.days, request.minutes_per_day);
    let units = plan::unit_count(stages);
    let prompt = prompts::plan(&profile, &request, lang, stages, units, material);
    let plan: prompts::Plan = client.generate(prompt, prompts::check_plan).await?;

    let journey = assemble(id, request, lang, plan, attachments);
    state.store.save_journey(&journey)?;
    step("done")?;
    Ok(journey)
}

fn assemble(
    id: &str,
    request: JourneyRequest,
    lang: Lang,
    plan: prompts::Plan,
    attachments: Vec<crate::model::Attachment>,
) -> Journey {
    let total: usize = plan.units.iter().map(|unit| unit.stages.len()).sum();
    let mut stages = Vec::with_capacity(total);
    let mut units = Vec::with_capacity(plan.units.len());
    for unit in plan.units {
        units.push(Unit {
            title: unit.title,
            goal: unit.goal,
            first_stage: stages.len(),
            stage_count: unit.stages.len(),
        });
        for stage in unit.stages {
            let (day_start, day_end) = plan::day_range(stages.len(), total, request.days);
            stages.push(Stage {
                title: stage.title,
                summary: stage.summary,
                objectives: stage.objectives,
                task_idea: stage.task_idea,
                source_notes: stage.source_notes,
                day_start,
                day_end,
                progress: Default::default(),
            });
        }
    }
    Journey {
        id: id.into(),
        title: plan.title,
        tagline: plan.tagline,
        topic: request.topic.trim().into(),
        goal: request.goal.trim().into(),
        language: lang,
        from_level: request.from_level,
        to_level: request.to_level,
        days: request.days,
        minutes_per_day: request.minutes_per_day,
        created_at: chrono::Utc::now().to_rfc3339(),
        attachments,
        units,
        stages,
        xp: 0,
        completed_at: None,
    }
}

// ---- Basamak içeriği --------------------------------------------------------------

/// Hazır olmayan parçaları arka planda üretmeye başlar.
pub fn prepare(app: &AppHandle, id: &str, index: usize) {
    let state = app.state::<State>();
    let complete =
        Piece::ALL.iter().all(|piece| matches!(state.status(id, index, *piece), Status::Ready));
    if complete || !state.claim(id, index) {
        return;
    }
    let claim = Claim { app: app.clone(), id: id.to_string(), index };
    tauri::async_runtime::spawn(async move {
        let Claim { app, id, index } = &claim;
        if let Err(error) = run(app, id, *index).await {
            announce(app, id, *index, Piece::Notes, Status::Failed { error });
        }
    });
}

/// Hazırlanan basamak; iş beklenmedik biçimde kesilse bile sonunda serbest kalır.
struct Claim {
    app: AppHandle,
    id: String,
    index: usize,
}

impl Drop for Claim {
    fn drop(&mut self) {
        self.app.state::<State>().release(&self.id, self.index);
    }
}

fn announce(app: &AppHandle, journey: &str, stage: usize, piece: Piece, status: Status) {
    app.state::<State>().set_status(journey, stage, piece, status.clone());
    let _ = app.emit("stage", StageEvent { journey, stage, piece, status });
}

struct Job<'a> {
    app: &'a AppHandle,
    state: &'a State,
    client: Result<Client>,
    profile: Profile,
    journey: Journey,
    index: usize,
    dir: PathBuf,
}

async fn run(app: &AppHandle, id: &str, index: usize) -> Result<()> {
    let state = app.state::<State>();
    let journey = state.store.journey(id)?;
    if index >= journey.stages.len() {
        return Err(AppError::invalid("basamak yok"));
    }
    let job = Job {
        app,
        state: &state,
        client: state.client(),
        profile: state.store.profile().unwrap_or_default(),
        dir: state.store.stage_dir(id, index)?,
        journey,
        index,
    };

    let Some(notes) = job.piece(Piece::Notes, job.notes()).await else {
        return Ok(());
    };
    tokio::join!(
        job.piece(Piece::Pdf, job.pdf(&notes)),
        async {
            if let Some(script) = job.piece(Piece::Script, job.script(&notes)).await {
                job.piece(Piece::Voice, job.voice(&script)).await;
            }
        },
        job.piece(Piece::Quiz, job.quiz(&notes)),
    );
    Ok(())
}

impl Job<'_> {
    /// Parçayı üretir ve arayüze durumunu bildirir. Hazırsa üretici yalnızca diskten okur.
    async fn piece<T>(&self, piece: Piece, make: impl Future<Output = Result<T>>) -> Option<T> {
        let ready = self.dir.join(piece.file()).is_file();
        let tell = |status| announce(self.app, &self.journey.id, self.index, piece, status);
        if !ready {
            tell(Status::Working);
        }
        match make.await {
            Ok(value) => {
                if !ready {
                    tell(Status::Ready);
                }
                Some(value)
            }
            Err(error) => {
                tell(Status::Failed { error });
                None
            }
        }
    }

    fn client(&self) -> Result<&Client> {
        self.client.as_ref().map_err(Clone::clone)
    }

    async fn notes(&self) -> Result<Notes> {
        let path = self.dir.join(Piece::Notes.file());
        if let Ok(notes) = read_json(&path) {
            return Ok(notes);
        }
        let client = self.client()?;
        let stage = &self.journey.stages[self.index];
        let query =
            format!("{} {} {}", stage.title, stage.objectives.join(" "), stage.source_notes);
        let files = self.state.store.journey_dir(&self.journey.id)?.join("files");
        let attachments = self.journey.attachments.clone();
        let passages =
            spawn_blocking(move || attach::passages(&files, &attachments, &query, PASSAGE_CHARS))
                .await?;
        let request = prompts::notes(&self.profile, &self.journey, self.index, &passages);
        let notes: Notes = client.generate(request, prompts::check_notes).await?;
        write_json(&path, &notes)?;
        Ok(notes)
    }

    async fn pdf(&self, notes: &Notes) -> Result<()> {
        if self.dir.join(Piece::Pdf.file()).is_file() {
            return Ok(());
        }
        let (journey, index, notes) = (self.journey.clone(), self.index, notes.clone());
        let dir = self.dir.clone();
        spawn_blocking(move || {
            let lesson = pdf::lesson(&journey, index, &notes)?;
            let pages = dir.join("pages");
            let _ = std::fs::remove_dir_all(&pages);
            for (number, page) in lesson.pages.iter().enumerate() {
                write_file(&pages.join(format!("{:02}.png", number + 1)), page)?;
            }
            // En son yazılır: PDF varsa sayfa görüntüleri de tamamdır.
            write_file(&dir.join(Piece::Pdf.file()), &lesson.pdf)
        })
        .await?
    }

    async fn script(&self, notes: &Notes) -> Result<Script> {
        let path = self.dir.join(Piece::Script.file());
        if let Ok(script) = read_json(&path) {
            return Ok(script);
        }
        let request = prompts::script(&self.profile, &self.journey, self.index, notes);
        let script: Script = self.client()?.generate(request, prompts::check_script).await?;
        write_json(&path, &script)?;
        Ok(script)
    }

    async fn quiz(&self, notes: &Notes) -> Result<()> {
        let path = self.dir.join(Piece::Quiz.file());
        if path.is_file() {
            return Ok(());
        }
        let request = prompts::assessment(&self.profile, &self.journey, self.index, notes);
        let made: prompts::Assessment =
            self.client()?.generate(request, prompts::check_assessment).await?;
        write_json(&self.dir.join("task.json"), &made.task)?;
        write_json(&path, &quiz::sanitize(made.questions))
    }

    async fn voice(&self, script: &Script) -> Result<()> {
        let path = self.dir.join(Piece::Voice.file());
        if path.is_file() {
            return Ok(());
        }
        let settings = self.state.settings();
        let lang = self.journey.language;
        let voices = spawn_blocking(tts::voices).await?;
        let gemini = self.state.voice_client();
        let engine = tts::choose(&settings, lang, &voices, gemini.is_some());

        let spoken = match (&engine, gemini) {
            (tts::Engine::System(voice), _) => self.system_voice(voice, script).await,
            (tts::Engine::Gemini, Some(client)) => {
                self.gemini_voice(&client, &settings.gemini_voice, script).await
            }
            _ => Ok(self.captions(script)),
        };
        // Ses üretilemezse ders altyazılı videoyla sürer; nedeni ekranda gösterilir.
        let voice =
            spoken.unwrap_or_else(|error| Voice { problem: Some(error), ..self.captions(script) });
        write_json(&path, &voice)
    }

    fn captions(&self, script: &Script) -> Voice {
        let clips = script
            .scenes
            .iter()
            .map(|scene| {
                let seconds = tts::reading_seconds(&scene.narration, self.journey.language);
                Clip {
                    file: String::new(),
                    seconds,
                    words: tts::estimate(&scene.narration, seconds - 1.0),
                }
            })
            .collect();
        Voice { engine: "off".into(), clips, ..Default::default() }
    }

    fn clip_name(index: usize) -> String {
        format!("voice/{:02}.wav", index + 1)
    }

    async fn system_voice(&self, voice: &tts::SystemVoice, script: &Script) -> Result<Voice> {
        let texts: Vec<String> = script.scenes.iter().map(|s| s.narration.clone()).collect();
        let (dir, id) = (self.dir.clone(), voice.id.clone());
        let clips = spawn_blocking(move || {
            texts
                .iter()
                .enumerate()
                .map(|(index, text)| {
                    let speech = tts::speak(&id, text)?;
                    let file = Self::clip_name(index);
                    write_file(&dir.join(&file), &speech.wav)?;
                    Ok(Clip { file, seconds: speech.seconds, words: speech.words })
                })
                .collect::<Result<Vec<_>>>()
        })
        .await??;
        Ok(Voice { engine: "system".into(), voice: voice.name.clone(), clips, problem: None })
    }

    async fn gemini_voice(&self, client: &Client, name: &str, script: &Script) -> Result<Voice> {
        let mut clips = Vec::with_capacity(script.scenes.len());
        for (index, scene) in script.scenes.iter().enumerate() {
            let wav = client.speak(&scene.narration, name, self.journey.language).await?;
            let seconds = tts::wav_seconds(&wav)
                .ok_or_else(|| AppError::new(Code::NoVoice, "ses bicimi taninmadi"))?;
            let file = Self::clip_name(index);
            write_file(&self.dir.join(&file), &wav)?;
            clips.push(Clip { file, seconds, words: tts::estimate(&scene.narration, seconds) });
        }
        Ok(Voice { engine: "gemini".into(), voice: name.into(), clips, problem: None })
    }
}

/// Sesi (ve ona bağlı videoyu) silip yeniden üretir: yeni bir ses kurulunca.
pub fn remake_voice(app: &AppHandle, id: &str, index: usize) -> Result<()> {
    let state = app.state::<State>();
    let dir = state.store.stage_dir(id, index)?;
    for file in [Piece::Voice.file(), crate::video::FILE] {
        match std::fs::remove_file(dir.join(file)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
    }
    prepare(app, id, index);
    Ok(())
}

/// Görev için gönderilen metin ve dosyaları modele verilecek hale getirir.
pub fn task_work(
    dir: PathBuf,
    text: &str,
    files: &[PathBuf],
    reads_pdf: bool,
) -> Result<(Vec<Part>, Vec<String>)> {
    let attachments =
        files.iter().map(|path| attach::import(path, &dir)).collect::<Result<Vec<_>>>()?;
    let mut parts = Vec::new();
    if !text.trim().is_empty() {
        parts.push(Part::Text(text.trim().to_string()));
    }
    parts.extend(attach::parts(&dir, &attachments, reads_pdf)?);
    if parts.is_empty() {
        return Err(AppError::invalid("gonderilecek bir sey yok"));
    }
    Ok((parts, attachments.into_iter().map(|a| a.name).collect()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ai::prompts::{Plan, PlanStage, PlanUnit};

    fn request() -> JourneyRequest {
        JourneyRequest {
            topic: " Python ".into(),
            goal: String::new(),
            files: vec![],
            from_level: 0,
            to_level: 2,
            days: 10,
            minutes_per_day: 30,
        }
    }

    #[test]
    fn impossible_requests_are_refused() {
        assert!(validate(&request()).is_ok());
        let bad: [fn(&mut JourneyRequest); 6] = [
            |r| r.topic = "  ".into(),
            |r| r.to_level = 0,
            |r| r.to_level = 6,
            |r| r.days = 0,
            |r| r.days = 5000,
            |r| r.files = vec![PathBuf::new(); 11],
        ];
        for (number, change) in bad.iter().enumerate() {
            let mut request = request();
            change(&mut request);
            assert!(validate(&request).is_err(), "{number}");
        }
    }

    #[test]
    fn plans_become_units_and_a_calendar() {
        let stage = |title: &str| PlanStage { title: title.into(), ..Default::default() };
        let unit =
            |title: &str, stages| PlanUnit { title: title.into(), stages, ..Default::default() };
        let plan = Plan {
            title: "Python".into(),
            tagline: String::new(),
            units: vec![
                unit("A", vec![stage("1"), stage("2"), stage("3")]),
                unit("B", vec![stage("4"), stage("5")]),
            ],
        };
        let journey = assemble("x", request(), Lang::Tr, plan, vec![]);
        assert_eq!(journey.topic, "Python");
        assert_eq!(journey.units[1].first_stage, 3);
        assert_eq!(journey.units[1].stage_count, 2);
        let days: Vec<_> = journey.stages.iter().map(|s| (s.day_start, s.day_end)).collect();
        assert_eq!(days, [(1, 2), (3, 4), (5, 6), (7, 8), (9, 10)]);
    }

    #[test]
    fn empty_submissions_are_refused_before_asking_the_model() {
        let dir = std::env::temp_dir().join(format!("pos-work-{}", uuid::Uuid::new_v4()));
        let code = |text| task_work(dir.clone(), text, &[], true).err().map(|e| e.code);
        assert_eq!(code("   "), Some(Code::Invalid));
        assert_eq!(code("Bitti"), None);
    }
}
