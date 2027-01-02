//! Yolculuğun planlanması ve basamak içeriğinin hazırlanması.
//!
//! Bir basamak açıldığında önce ders notu yazılır; PDF, film ile sesi, oyunlar ve quiz ile
//! görev bu nottan, aynı anda üretilir. Biten her parça diske yazılır: uygulama kapanırsa ya
//! da bir parça hata verirse yalnızca eksik olan yeniden yapılır.
//!
//! Filmi ve konuya özel oyunu yapay zekâ program olarak yazar; çalışan bir program çıkmazsa
//! ders hazır sahneler ve hazır oyunlarla sürer.

use std::future::Future;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use futures_util::{StreamExt, TryStreamExt, stream};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::task::spawn_blocking;

use crate::ai::chat::Place;
use crate::ai::prompts::{self, Lesson};
use crate::ai::studio::{self, Kind, Order, Report, Share};
use crate::ai::{Client, Part};
use crate::attach::ReadsPdf;
use crate::error::{AppError, Code, Result};
use crate::model::{
    Attachment, Audience, Clip, Foreign, Game, Journey, JourneyRequest, LOOK, Lab, Lang, MAX_LEVEL,
    Notes, Pictures, Profile, ProviderId, Role, Script, SoloRequest, SourceMode, Stage, Unit,
    Voice, VoiceEngine,
};
use crate::rehearsal;
use crate::source::{self, Passage};
use crate::state::{Piece, State, Status, Step};
use crate::store::{read_json, write_file, write_json};
use crate::{attach, narration, pdf, pictures, plan, quiz, tts};

/// Basamağın istemine eklenen belge bölümlerinin toplam uzunluğu.
const PASSAGE_CHARS: usize = 14_000;
/// Sohbet modunda notla aynı cevapta gelen sahneler, oyun içeriği, sorular, görev ve programlar.
const DRAFT: &str = "draft.json";
/// Uzun bir basamağın notu yazılırken aynı anda gönderilen istek.
const AT_ONCE: usize = 3;

#[derive(Clone, Serialize)]
struct StageEvent<'a> {
    journey: &'a str,
    stage: usize,
    piece: Piece,
    status: Status,
    /// Yeniden yapılamayan parçanın eskisi duruyor.
    kept: bool,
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

/// Tek bir konu hakkında video, oyun ya da PDF için kaydı açar. Plan gerekmez, parçaları
/// `prepare` hazırlar.
pub async fn create_solo(app: &AppHandle, request: SoloRequest) -> Result<Journey> {
    let state = app.state::<State>();
    let topic = request.topic.trim();
    if topic.is_empty() || request.level > MAX_LEVEL || !request.solo.fits() {
        return Err(AppError::invalid("istek eksik ya da gecersiz"));
    }
    if request.files.len() > attach::MAX_FILES {
        return Err(AppError::invalid("cok fazla dosya"));
    }
    // Anahtarı eksik olan bunu hemen öğrensin.
    state.client()?;

    let id = uuid::Uuid::new_v4().to_string();
    let dir = state.store.journey_dir(&id)?;
    let (paths, into) = (request.files.clone(), dir.join("files"));
    let imported = spawn_blocking(move || {
        paths.iter().map(|path| attach::import(path, &into)).collect::<Result<Vec<_>>>()
    })
    .await?;
    let profile = state.store.profile().unwrap_or_default();
    let made = imported.and_then(|attachments| {
        let lang = state.settings().language;
        let audience = (profile.role == Role::Teacher).then_some(profile.audience);
        let journey = solo_journey(&id, &request, lang, attachments, audience);
        state.store.save_journey(&journey)?;
        Ok(journey)
    });
    if made.is_err() {
        let _ = std::fs::remove_dir_all(dir);
    }
    made
}

fn solo_journey(
    id: &str,
    request: &SoloRequest,
    lang: Lang,
    attachments: Vec<Attachment>,
    audience: Option<Audience>,
) -> Journey {
    let topic = request.topic.trim();
    // Notun başlığı gelene kadar görünen ad.
    let mut title: String = topic.lines().next().unwrap_or_default().chars().take(70).collect();
    if title.len() < topic.len() {
        title = format!("{}…", title.trim_end());
    }
    Journey {
        id: id.into(),
        title: title.clone(),
        tagline: String::new(),
        topic: topic.into(),
        goal: request.goal.trim().into(),
        language: lang,
        from_level: request.level,
        to_level: request.level,
        days: 1,
        minutes_per_day: 0,
        created_at: chrono::Utc::now().to_rfc3339(),
        source_mode: if attachments.is_empty() {
            SourceMode::Reference
        } else {
            request.source_mode
        },
        attachments,
        units: vec![Unit { stage_count: 1, ..Default::default() }],
        stages: vec![Stage { title, day_start: 1, day_end: 1, ..Default::default() }],
        xp: 0,
        completed_at: None,
        look: LOOK,
        audience,
        open: true,
        origin: None,
        solo: Some(request.solo),
    }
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
    mut request: JourneyRequest,
) -> Result<Journey> {
    let lang = state.settings().language;
    let profile = state.store.profile().unwrap_or_default();
    let step = |name: &str| app.emit("creating", name);
    // Belge yoksa bağlı kalınacak kaynak da yoktur; örnek ders ise belgeleri hiç okumaz.
    if request.files.is_empty() || client.provider == ProviderId::Demo {
        request.source_mode = SourceMode::Reference;
    }
    let strict = request.source_mode == SourceMode::Strict;
    if profile.role == Role::Teacher {
        request.audience = Some(profile.audience.clone());
    }

    step("files")?;
    let dir = state.store.journey_dir(id)?;
    let folder = dir.join("files");
    let (paths, into) = (request.files.clone(), folder.clone());
    let mut attachments = spawn_blocking(move || {
        paths.iter().map(|path| attach::import(path, &into)).collect::<Result<Vec<_>>>()
    })
    .await??;
    let passages = if strict {
        if attachments.iter().any(attach::is_picture) {
            step("read")?;
            read_pictures(client, &folder, &mut attachments, lang).await?;
        }
        passages(&folder, &attachments)?
    } else {
        Vec::new()
    };

    step("plan")?;
    let material = {
        let (reads_pdf, mut shown) = (client.reads_pdf(), attachments.clone());
        if strict {
            // Metin numaralı bölümlerle gider; dosyanın kendisi çizim ve tabloları içindir.
            shown.retain(|one| !attach::is_picture(one) && attach::goes_as_file(one, reads_pdf));
        }
        spawn_blocking(move || attach::parts(&folder, &shown, reads_pdf)).await??
    };
    let mut stages = plan::stage_count(request.days, request.minutes_per_day);
    if strict {
        stages = source::stage_count(stages, &passages);
    }
    let units = plan::unit_count(stages);
    let prompt = prompts::plan(&profile, &request, lang, stages, units, material, &passages);
    let first = AtomicBool::new(true);
    let mut plan: prompts::Plan = client
        .generate(prompt, |plan: &mut prompts::Plan| {
            prompts::check_plan(plan, stages.min(3))?;
            // Eksik dağıtılan kaynak bir kez geri çevrilir, yine eksikse aşağıda tamamlanır.
            if strict && first.swap(false, Ordering::Relaxed) {
                let claims: Vec<_> = plan
                    .units
                    .iter()
                    .flat_map(|unit| &unit.stages)
                    .map(|stage| stage.sources.clone())
                    .collect();
                source::problems(&claims, &passages)?;
            }
            Ok(())
        })
        .await?;
    if strict {
        prompts::place_passages(&mut plan, passages.len());
        write_json(&dir.join(source::FILE), &passages)?;
    }

    let journey = assemble(id, request, lang, plan, attachments);
    state.store.save_journey(&journey)?;
    step("done")?;
    Ok(journey)
}

/// Görsellerin ve taranmış belgelerin içeriğini modele yazdırır: kaynağın tamamı öğretilecekse
/// onlar da metin olarak bölümlere ayrılabilmelidir.
async fn read_pictures(
    client: &Client,
    folder: &Path,
    attachments: &mut [Attachment],
    lang: Lang,
) -> Result<()> {
    for attachment in attachments.iter_mut().filter(|one| attach::is_picture(one)) {
        let (dir, one, reads_pdf) = (folder.to_path_buf(), attachment.clone(), client.reads_pdf());
        let picture =
            spawn_blocking(move || attach::parts(&dir, std::slice::from_ref(&one), reads_pdf))
                .await??;
        // Dosya olarak gönderilemeyen uzun belgede çıkarılabilen metinle yetinilir.
        if matches!(picture.as_slice(), [Part::Text(_)]) {
            continue;
        }
        let request = prompts::transcript(lang, picture);
        let made: prompts::Transcript = client.generate(request, prompts::check_transcript).await?;
        attach::set_text(folder, attachment, &made.text)?;
    }
    Ok(())
}

/// Belgelerin tam metni, bölümlere ayrılmış olarak.
fn passages(folder: &Path, attachments: &[Attachment]) -> Result<Vec<Passage>> {
    let mut documents = Vec::new();
    for attachment in attachments {
        let text = attach::text_of(folder, attachment);
        if attach::is_cut(&text) {
            // Sonu okunmayan belgenin tamamını öğretme sözü verilemez.
            return Err(AppError::new(Code::FileTooBig, attachment.name.clone()));
        }
        documents.push((attachment.name.clone(), text));
    }
    let passages = source::split(&documents);
    if passages.is_empty() {
        return Err(AppError::new(Code::UnsupportedFile, "belgelerde metin yok"));
    }
    Ok(passages)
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
                sources: stage.passages,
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
        source_mode: request.source_mode,
        units,
        stages,
        xp: 0,
        completed_at: None,
        look: LOOK,
        open: request.audience.is_some(),
        audience: request.audience,
        origin: None,
        solo: None,
    }
}

// ---- Basamak içeriği --------------------------------------------------------------

/// Hazır olmayan parçaları arka planda üretmeye başlar.
pub fn prepare(app: &AppHandle, id: &str, index: usize) {
    let state = app.state::<State>();
    let pieces = state.store.journey(id).map_or(&Piece::ALL[..], |journey| journey.pieces());
    let complete =
        pieces.iter().all(|piece| matches!(state.status(id, index, *piece), Status::Ready));
    if !complete {
        begin(app, id, index, None);
    }
}

/// Hazır bir parçayı (ve ona bağlı olanları) yeniden yapar. Eskisi, yenisi bitene kadar durur:
/// yenisi yapılamazsa ders eksilmez.
pub fn remake(app: &AppHandle, id: &str, index: usize, piece: Piece) -> Result<()> {
    if !matches!(piece, Piece::Pdf | Piece::Script | Piece::Voice | Piece::Game) {
        return Err(AppError::invalid(piece.file()));
    }
    if begin(app, id, index, Some(piece)) {
        Ok(())
    } else {
        Err(AppError::new(Code::Busy, "basamak hazirlaniyor"))
    }
}

/// Basamak zaten hazırlanıyorsa `false`.
fn begin(app: &AppHandle, id: &str, index: usize, again: Option<Piece>) -> bool {
    let state = app.state::<State>();
    if !state.claim(id, index) {
        return false;
    }
    // Arayüz, iş başlamadan sorsa da parçayı hazırlanıyor görsün.
    if let Some(piece) = again {
        state.set_status(id, index, piece, Status::Working { step: Step::Making });
    }
    let claim = Claim { app: app.clone(), id: id.to_string(), index };
    tauri::async_runtime::spawn(async move {
        let Claim { app, id, index } = &claim;
        if let Err(error) = run(app, id, *index, again).await {
            announce(app, id, *index, again.unwrap_or(Piece::Notes), Status::Failed { error });
        }
    });
    true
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
    let state = app.state::<State>();
    let failed = matches!(status, Status::Failed { .. });
    state.set_status(journey, stage, piece, status.clone());
    let kept = failed && matches!(state.status(journey, stage, piece), Status::Ready);
    let _ = app.emit("stage", StageEvent { journey, stage, piece, status, kept });
}

struct Job<'a> {
    app: &'a AppHandle,
    state: &'a State,
    client: Result<Client>,
    profile: Profile,
    journey: Journey,
    index: usize,
    dir: PathBuf,
    /// Diskte olsa da yeniden yapılması istenen parça.
    again: Option<Piece>,
}

async fn run(app: &AppHandle, id: &str, index: usize, again: Option<Piece>) -> Result<()> {
    let state = app.state::<State>();
    let journey = state.store.journey(id)?;
    if index >= journey.stages.len() {
        return Err(AppError::invalid("basamak yok"));
    }
    let job = Job {
        app,
        state: &state,
        client: state.client().and_then(|mut client| {
            if journey.sealed() {
                return Err(AppError::new(Code::NotInFile, "kaynak dosyada yok"));
            }
            let title = journey.stages[index].title.clone();
            client.place = Some(Place { journey: id.into(), stage: index, title });
            Ok(client)
        }),
        profile: state.store.profile().unwrap_or_default(),
        dir: state.store.stage_dir(id, index)?,
        journey,
        index,
        again,
    };

    let Some(notes) = job.piece(Piece::Notes, job.notes()).await else {
        return Ok(());
    };
    tokio::join!(
        job.wanted(Piece::Pdf, job.pdf(&notes)),
        async {
            if let Some(script) = job.wanted(Piece::Script, job.script(&notes)).await {
                job.piece(Piece::Voice, job.voice(&script)).await;
            }
        },
        job.wanted(Piece::Game, job.game(&notes)),
        job.wanted(Piece::Quiz, job.quiz(&notes)),
    );
    Ok(())
}

impl Job<'_> {
    /// Parça diskte hazır mı? Yeniden istenen parça hazır sayılmaz.
    fn made(&self, piece: Piece) -> bool {
        self.again != Some(piece) && self.dir.join(piece.file()).is_file()
    }

    /// Uzun süren parçanın o anki adımını bildirir.
    fn step(&self, piece: Piece, step: Step) {
        announce(self.app, &self.journey.id, self.index, piece, Status::Working { step });
    }

    /// Tek parçalık kayıtta istenmeyen parçalar hiç yapılmaz.
    async fn wanted<T>(&self, piece: Piece, make: impl Future<Output = Result<T>>) -> Option<T> {
        if self.journey.pieces().contains(&piece) { self.piece(piece, make).await } else { None }
    }

    /// Parçayı üretir ve arayüze durumunu bildirir. Hazırsa üretici yalnızca diskten okur.
    async fn piece<T>(&self, piece: Piece, make: impl Future<Output = Result<T>>) -> Option<T> {
        let ready = self.made(piece);
        let tell = |status| announce(self.app, &self.journey.id, self.index, piece, status);
        if !ready {
            self.step(piece, Step::Making);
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
        let folder = self.state.store.journey_dir(&self.journey.id)?;
        if self.journey.solo.is_some() {
            let notes = self.solo_notes(client, &folder).await?;
            write_json(&path, &notes)?;
            return Ok(notes);
        }
        let strict = self.journey.source_mode == SourceMode::Strict;
        let notes = if strict && client.provider != ProviderId::Demo {
            let passages: Vec<Passage> = read_json(&folder.join(source::FILE))?;
            let lessons = source::lessons(&passages, &stage.sources);
            match client.provider {
                ProviderId::Chat => self.lesson(client, "", Some(&lessons.join("\n\n"))).await?,
                _ => self.faithful_notes(client, &lessons).await?,
            }
        } else {
            let query =
                format!("{} {} {}", stage.title, stage.objectives.join(" "), stage.source_notes);
            let (files, attachments) = (folder.join("files"), self.journey.attachments.clone());
            let passages = spawn_blocking(move || {
                attach::passages(&files, &attachments, &query, PASSAGE_CHARS)
            })
            .await?;
            if client.provider == ProviderId::Chat {
                self.lesson(client, &passages, None).await?
            } else {
                let request = prompts::notes(&self.profile, &self.journey, self.index, &passages);
                client.generate(request, prompts::check_notes).await?
            }
        };
        write_json(&path, &notes)?;
        Ok(notes)
    }

    /// Tek parçanın dayandığı not. Plan yapılmadığı için belgeler doğrudan bu istekte gider.
    async fn solo_notes(&self, client: &Client, folder: &Path) -> Result<Notes> {
        let journey = &self.journey;
        let demo = client.provider == ProviderId::Demo;
        let mut material = Vec::new();
        if !demo && !journey.attachments.is_empty() {
            let (files, attachments) = (folder.join("files"), journey.attachments.clone());
            let (query, reads_pdf) =
                (format!("{} {}", journey.topic, journey.goal), client.reads_pdf());
            material = spawn_blocking(move || -> Result<Vec<Part>> {
                let mut parts = attach::parts(&files, &attachments, reads_pdf)?;
                // Uzun belgenin yalnızca kesitleri gider: konuyla ilgili yerleri de eklenir.
                if attachments.iter().map(|one| one.chars).sum::<usize>() > attach::PLAN_CHARS {
                    let found = attach::passages(&files, &attachments, &query, PASSAGE_CHARS);
                    parts.push(prompts::excerpts(&found));
                }
                Ok(parts)
            })
            .await??;
        }
        // Örnek ders hazırdır, seçilen belge türüne uymaz.
        let usable = |notes: &mut Notes| {
            if demo { Ok(()) } else { prompts::check_solo_notes(notes, journey) }
        };
        let notes = if client.provider == ProviderId::Chat {
            // Kullanıcı bir kez kopyalasın: not ile parça aynı cevapta istenir.
            let settings = self.state.settings();
            let animated = settings.animates();
            let request =
                studio::solo(&self.profile, journey, material, (animated, settings.graphics));
            let check = |lesson: &mut Lesson| prompts::check_solo(lesson, journey, animated);
            let lesson: Lesson = client.generate(request, check).await?;
            write_json(&self.dir.join(DRAFT), &lesson)?;
            lesson.notes
        } else {
            let request = prompts::solo_notes(&self.profile, journey, material);
            client.generate(request, usable).await?
        };
        let title = notes.title.trim().to_string();
        if !title.is_empty() {
            self.state.store.update_journey(&journey.id, |journey| {
                journey.stages[0].title = title.clone();
                journey.title = title;
                Ok(())
            })?;
        }
        Ok(notes)
    }

    /// Kullanıcının kendi sohbetinde bütün basamak tek cevapta yazılır. Notun dışındakiler
    /// sırası gelene kadar saklanır.
    async fn lesson(
        &self,
        client: &Client,
        excerpts: &str,
        material: Option<&str>,
    ) -> Result<Notes> {
        let mut request =
            prompts::lesson(&self.profile, &self.journey, self.index, excerpts, material);
        if self.state.settings().animates() {
            request = studio::with_lesson(request, &self.journey, self.state.settings().graphics);
        }
        let usable = |lesson: &mut Lesson| prompts::check_lesson(lesson, &self.journey, material);
        let lesson: Lesson = client.generate(request, usable).await?;
        write_json(&self.dir.join(DRAFT), &lesson)?;
        Ok(lesson.notes)
    }

    /// Notla birlikte gelen parçalar; yeniden yapılması istenen parça için kullanılmaz.
    fn draft(&self, piece: Piece) -> Option<Lesson> {
        if self.again == Some(piece) { None } else { read_json(&self.dir.join(DRAFT)).ok() }
    }

    /// Yalnızca kaynağa bağlı ders: basamağın kaynağı uzunsa notlar birkaç istekte yazılır.
    async fn faithful_notes(&self, client: &Client, lessons: &[String]) -> Result<Notes> {
        let parts: Vec<_> = lessons
            .iter()
            .enumerate()
            .map(|(number, material)| {
                self.faithful_part(client, material, (number + 1, lessons.len()))
            })
            .collect();
        let parts: Vec<Notes> = stream::iter(parts).buffered(AT_ONCE).try_collect().await?;
        Ok(source::join(parts))
    }

    /// Kaynağın bir kümesinden yazılan not, kaynakla karşılaştırılır; eksik ya da fazla bir
    /// şey varsa düzeltilerek yeniden yazılır.
    async fn faithful_part(
        &self,
        client: &Client,
        material: &str,
        part: (usize, usize),
    ) -> Result<Notes> {
        let request =
            || prompts::faithful_notes(&self.profile, &self.journey, self.index, material, part);
        let usable = |notes: &mut Notes| prompts::check_faithful_notes(notes, material);
        let draft: Notes = client.generate(request(), usable).await?;

        let question = prompts::audit(&self.journey, self.index, material, &draft);
        let audit: prompts::Audit = match client.generate(question, prompts::check_audit).await {
            // Karşılaştırmayı yapamayan model dersi durdurmaz.
            Err(error) if error.code == Code::BadOutput => return Ok(draft),
            other => other?,
        };
        if audit.missing.is_empty() && audit.unsupported.is_empty() {
            return Ok(draft);
        }
        let mut again = request();
        again.parts.push(prompts::revision(&draft, &audit));
        client.generate(again, usable).await
    }

    /// Notun görselleri. Çıkmazlarsa not görselsiz dizilir; kullanıcı sonradan yeniden isteyebilir.
    async fn pictures(&self, notes: &Notes) -> Result<Pictures> {
        let path = self.dir.join(pictures::FILE);
        let (again, sections) = (self.again == Some(Piece::Pdf), notes.sections.len());
        if !again && let Ok(pictures) = read_json(&path) {
            return Ok(pictures);
        }
        let usable = |made: &mut Pictures| prompts::check_pictures(made, sections);
        let made = match self.draft(Piece::Pdf) {
            Some(mut lesson) => usable(&mut lesson.pictures)
                .map(|()| lesson.pictures)
                .map_err(|reason| AppError::new(Code::BadOutput, reason)),
            // Sohbette ayrı bir kopyalama ancak kullanıcı görselleri kendisi isteyince yapılır.
            None => match self.client() {
                Ok(client) if again || client.provider != ProviderId::Chat => {
                    let request =
                        prompts::pictures(&self.profile, &self.journey, self.index, notes);
                    client.generate(request, usable).await
                }
                Ok(_) => return Ok(Pictures::default()),
                Err(error) => Err(error),
            },
        };
        match made {
            Ok(pictures) => {
                write_json(&path, &pictures)?;
                Ok(pictures)
            }
            Err(error) if again => Err(error),
            Err(_) => Ok(Pictures::default()),
        }
    }

    async fn pdf(&self, notes: &Notes) -> Result<()> {
        if self.made(Piece::Pdf) {
            return Ok(());
        }
        let pictures = self.pictures(notes).await?;
        let (journey, index, notes) = (self.journey.clone(), self.index, notes.clone());
        let dir = self.dir.clone();
        spawn_blocking(move || {
            let lesson = pdf::lesson(&journey, index, &notes, &pictures)?;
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
        if self.made(Piece::Script)
            && let Ok(script) = read_json(&path)
        {
            return Ok(script);
        }
        let animated = self.state.settings().animates();
        let film = if animated { self.film(notes).await? } else { None };
        let script = match film {
            Some((program, report)) => {
                let mut script = Script { program, ..Default::default() };
                for (index, line) in report.lines.into_iter().enumerate() {
                    script.lines.push(line.text);
                    let own = line.foreign.into_iter();
                    script.foreign.extend(own.map(|one| Foreign { line: index, ..one }));
                }
                script
            }
            // Yenisi çıkmadıysa eldeki film daha iyidir.
            None if animated && self.again == Some(Piece::Script) => {
                return Err(AppError::new(Code::BadOutput, "calisan bir canlandirma cikmadi"));
            }
            None => {
                self.step(Piece::Script, Step::Making);
                let script = match self.draft(Piece::Script) {
                    Some(lesson) if !lesson.script.scenes.is_empty() => lesson.script,
                    _ => {
                        let request =
                            prompts::script(&self.profile, &self.journey, self.index, notes);
                        let usable =
                            |script: &mut Script| prompts::check_solo_script(script, &self.journey);
                        self.client()?.generate(request, usable).await?
                    }
                };
                Script { fell_back: animated, ..script }
            }
        };
        // Önceki metnin sesi yenisine uymaz; önceki film ise yenisi çizilene kadar izlenebilir.
        match std::fs::remove_file(self.dir.join(Piece::Voice.file())) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(e.into()),
            _ => write_json(&path, &script)?,
        }
        Ok(script)
    }

    /// Filmin programı. Uzun film birkaç programdan birleşir: önce ilki yazılır, öbürleri onun
    /// görünümüne uyarak birlikte. Biri bile çıkmazsa film eksik kalmasın diye `None`.
    async fn film(&self, notes: &Notes) -> Result<Option<(String, Report)>> {
        let client = self.client()?;
        let in_chat = client.provider == ProviderId::Chat;
        let of = match client.provider {
            ProviderId::Demo => 1,
            _ => studio::shares(&self.journey, in_chat),
        };
        if of == 1 {
            return self.program(Kind::Film, notes, (Share::WHOLE, None)).await;
        }
        let part = async |number, first: Option<&str>| {
            let share = (Share { number, of }, first);
            match self.program(Kind::Film, notes, share).await? {
                // Bir bölüm yüzünden bütün film boşa gitmesin. Sohbette atlanan bölüm atlanmıştır.
                None if !in_chat => self.program(Kind::Film, notes, share).await,
                made => Ok(made),
            }
        };
        let Some((first, _)) = part(0, None).await? else { return Ok(None) };
        let rest: Vec<_> = (1..of).map(|number| part(number, Some(&first))).collect();
        let rest: Vec<Option<(String, Report)>> =
            stream::iter(rest).buffered(AT_ONCE).try_collect().await?;
        let Some(rest) = rest.into_iter().collect::<Option<Vec<_>>>() else { return Ok(None) };
        let programs: Vec<String> =
            std::iter::once(first).chain(rest.into_iter().map(|(code, _)| code)).collect();
        let (code, lang) = (studio::join(&programs), self.journey.language);
        self.step(Piece::Script, Step::Trying);
        let length = studio::length(&self.journey, notes);
        let trial =
            rehearsal::rehearse(self.app, Kind::Film, code.clone(), lang, length, true).await;
        Ok(trial.filter(|trial| trial.report.ok).map(|trial| (code, trial.report)))
    }

    /// Yapay zekânın bu ders için yazdığı program; çalışanı çıkmazsa `None`. `part`: uzun filmin
    /// hangi programı ve ilk programın kendisi.
    async fn program(
        &self,
        kind: Kind,
        notes: &Notes,
        part: (Share, Option<&str>),
    ) -> Result<Option<(String, Report)>> {
        let (journey, index) = (&self.journey, self.index);
        let order =
            Order { share: part.0, first: part.1, graphics: self.state.settings().graphics };
        let length = part.0.length(studio::length(journey, notes));
        let piece = match kind {
            Kind::Film => Piece::Script,
            Kind::Game => Piece::Game,
        };
        let written =
            self.draft(piece).filter(|_| part.0.is_first()).and_then(|lesson| match kind {
                Kind::Film => lesson.film,
                Kind::Game => lesson.play,
            });
        rehearsal::produce(
            self.client()?,
            kind,
            written,
            || studio::write(kind, &self.profile, journey, index, notes, order),
            |code| rehearsal::rehearse(self.app, kind, code, journey.language, length, false),
            |step| self.step(piece, step),
        )
        .await
    }

    /// Hazır oyunların içeriği ile konuya özel oyun aynı anda yazılır; biri yeterlidir.
    async fn game(&self, notes: &Notes) -> Result<()> {
        let path = self.dir.join(Piece::Game.file());
        if self.made(Piece::Game) {
            return Ok(());
        }
        let request = prompts::game(&self.profile, &self.journey, self.index, notes);
        let usable = |game: &mut Game| prompts::check_game(game, &self.journey, notes);
        let (client, animated) = (self.client()?, self.state.settings().animates());
        // Tek başına istenen oyun konuya özel olandır; hazır oyunlar ancak o çıkmazsa yazdırılır.
        if animated && self.journey.solo.is_some() {
            if let Some((code, Report { title, intro, .. })) =
                self.program(Kind::Game, notes, (Share::WHOLE, None)).await?
            {
                let lab = Some(Lab { title, intro, code });
                return write_json(&path, &Game { lab, ..Default::default() });
            }
            if self.again == Some(Piece::Game) {
                return Err(AppError::new(Code::BadOutput, "calisan bir oyun cikmadi"));
            }
            self.step(Piece::Game, Step::Making);
            return write_json(&path, &client.generate(request, usable).await?);
        }
        let classic = async {
            match self.draft(Piece::Game) {
                Some(lesson) => Ok(lesson.game),
                None => match read_json(&path) {
                    // Sohbette özel oyunu yenileyen, hazır oyunlar için ayrıca kopyalamasın.
                    Ok(old) if animated && client.provider == ProviderId::Chat => Ok(old),
                    _ => client.generate(request, usable).await,
                },
            }
        };
        let (classic, own) = tokio::join!(classic, async {
            if animated {
                self.program(Kind::Game, notes, (Share::WHOLE, None)).await
            } else {
                Ok(None)
            }
        });
        let renewing = animated && self.again == Some(Piece::Game);
        let lab = match own {
            Ok(Some((code, Report { title, intro, .. }))) => Some(Lab { title, intro, code }),
            // Yenisi çıkmadıysa eldeki oyun daha iyidir.
            Ok(None) if renewing => {
                return Err(AppError::new(Code::BadOutput, "calisan bir oyun cikmadi"));
            }
            Err(error) if renewing => return Err(error),
            _ => None,
        };
        let game = match classic {
            Err(error) if lab.is_none() => return Err(error),
            classic => Game { lab, ..classic.unwrap_or_default() },
        };
        write_json(&path, &game)
    }

    async fn quiz(&self, notes: &Notes) -> Result<()> {
        let path = self.dir.join(Piece::Quiz.file());
        if self.made(Piece::Quiz) {
            return Ok(());
        }
        let made = match self.draft(Piece::Quiz) {
            Some(lesson) => lesson.assessment,
            None => {
                let request = prompts::assessment(&self.profile, &self.journey, self.index, notes);
                self.client()?.generate(request, prompts::check_assessment).await?
            }
        };
        write_json(&self.dir.join("task.json"), &made.task)?;
        write_json(&path, &quiz::sanitize(made.questions))
    }

    async fn voice(&self, script: &Script) -> Result<()> {
        let path = self.dir.join(Piece::Voice.file());
        if self.made(Piece::Voice) {
            return Ok(());
        }
        let settings = self.state.settings();
        let lang = self.journey.language;
        let voices = spawn_blocking(tts::voices).await?;
        // Sohbet modunu seçen kullanıcı API kullanmak istemiyordur; Gemini sesi ancak açıkça
        // seçildiyse kullanılır.
        let free = settings.provider == ProviderId::Chat;
        let gemini = match settings.voice_engine {
            VoiceEngine::Auto if free => None,
            _ => self.state.voice_client(),
        };
        let engine = tts::choose(&settings, lang, &voices, gemini.is_some());

        // Derste geçen öbür dillerin sesleri ve sesi olmayan diller.
        let (mut guests, mut missing) = (Vec::new(), Vec::new());
        for tag in script.guests(lang) {
            match tts::speaker(&voices, tag, &settings.system_voice) {
                Some(voice) => guests.push((tag.to_string(), voice.clone())),
                None => missing.push(tag),
            }
        }
        // Gemini her dili konuşur: seçim ona bırakıldıysa sesi olmayan dil için dersi o okur.
        let both = match (&engine, &gemini, settings.voice_engine) {
            (tts::Engine::System(_), Some(client), VoiceEngine::Auto) if !missing.is_empty() => {
                self.gemini_voice(client, &settings.gemini_voice, script).await.ok()
            }
            _ => None,
        };
        let spoken = match (&engine, gemini) {
            _ if let Some(voice) = both => Ok(voice),
            (tts::Engine::System(voice), _) => {
                let missing = missing.into_iter().filter_map(tts::package).map(String::from);
                let made = self.system_voice(voice, guests, script).await;
                made.map(|made| Voice { missing: missing.collect(), ..made })
            }
            (tts::Engine::Gemini, Some(client)) => {
                self.gemini_voice(&client, &settings.gemini_voice, script).await
            }
            _ => Ok(self.captions(script)),
        };
        // Ses üretilemezse ders altyazılı videoyla sürer; nedeni ekranda gösterilir.
        let voice =
            spoken.unwrap_or_else(|error| Voice { problem: Some(error), ..self.captions(script) });
        write_json(&path, &voice)?;
        // Yarım kalan seslendirmenin biten cümleleri sonraki denemede kullanılır.
        if voice.problem.is_none() {
            sweep_voices(&self.dir, &voice.clips);
        }
        Ok(())
    }

    fn captions(&self, script: &Script) -> Voice {
        let clips = script
            .spoken()
            .into_iter()
            .map(|text| {
                let seconds = tts::reading_seconds(text, self.journey.language);
                Clip { file: String::new(), seconds, words: tts::estimate(text, seconds - 1.0) }
            })
            .collect();
        Voice { engine: "off".into(), clips, ..Default::default() }
    }

    fn clip_name(index: usize) -> String {
        format!("voice/{:02}.wav", index + 1)
    }

    async fn system_voice(
        &self,
        voice: &tts::SystemVoice,
        guests: Vec<(String, tts::SystemVoice)>,
        script: &Script,
    ) -> Result<Voice> {
        let (dir, own, script) = (self.dir.clone(), voice.clone(), script.clone());
        let clips = spawn_blocking(move || {
            let reader = tts::Reader::open(&own, &guests)?;
            script
                .spoken()
                .into_iter()
                .enumerate()
                .map(|(index, text)| {
                    let foreign = script.foreign.iter().filter(|one| one.line == index);
                    let speech = reader.speak(text, &foreign.collect::<Vec<_>>())?;
                    let file = Self::clip_name(index);
                    write_file(&dir.join(&file), &speech.wav)?;
                    Ok(Clip { file, seconds: speech.seconds, words: speech.words })
                })
                .collect::<Result<Vec<_>>>()
        })
        .await??;
        Ok(Voice {
            engine: "system".into(),
            voice: voice.name.clone(),
            clips,
            ..Default::default()
        })
    }

    async fn gemini_voice(&self, client: &Client, name: &str, script: &Script) -> Result<Voice> {
        let wait = Duration::from_secs(20);
        let clips =
            speak_all(client, &script.spoken(), name, self.journey.language, &self.dir, wait)
                .await?;
        Ok(Voice { engine: "gemini".into(), voice: name.into(), clips, ..Default::default() })
    }
}

/// Tek istekte okunan cümlelerin en çok harf sayısı: bir dakikaya yakın konuşma.
const BREATH: f64 = 800.0;

/// Cümleleri seslendirir. Ücretsiz kotada dakikada birkaç, günde sınırlı sayıda istek vardır:
/// art arda gelen cümleler tek istekte okutulup kayıttan ayrılır, sınır dolunca beklenir, biten
/// cümleler saklanır ve sonraki denemede yeniden istenmez.
async fn speak_all(
    client: &Client,
    texts: &[&str],
    name: &str,
    lang: Lang,
    dir: &Path,
    wait: Duration,
) -> Result<Vec<Clip>> {
    let ask = async |text: &str| {
        for _ in 0..4 {
            match client.speak(text, name, lang).await {
                Err(error) if error.code == Code::RateLimit => tokio::time::sleep(wait).await,
                done => return done,
            }
        }
        client.speak(text, name, lang).await
    };
    let file = |text: &str| {
        let mut hash = DefaultHasher::new();
        (text, name).hash(&mut hash);
        format!("voice/{:016x}.wav", hash.finish())
    };
    let save = |text: &str, wav: &[u8]| write_file(&dir.join(file(text)), wav);

    let (mut missing, mut long) = (Vec::<Vec<&str>>::new(), 0.0);
    for text in texts.iter().copied().filter(|text| !dir.join(file(text)).exists()) {
        let letters = tts::letters(text);
        match missing.last_mut() {
            Some(group) if long + letters <= BREATH => group.push(text),
            _ => {
                missing.push(vec![text]);
                long = 0.0;
            }
        }
        long += letters;
    }
    for group in missing {
        let whole = ask(&group.join("\n\n")).await?;
        if let Some(pieces) = narration::split(&whole, &group) {
            for (text, wav) in group.iter().zip(&pieces) {
                save(text, wav)?;
            }
        } else if let [text] = group[..] {
            save(text, &whole)?;
        } else {
            // Kayıt cümlelere ayrılamadı: her cümle ayrıca istenir.
            for text in group {
                let wav = ask(text).await?;
                let pieces = narration::split(&wav, &[text]);
                save(text, pieces.as_ref().map_or(&wav, |pieces| &pieces[0]))?;
            }
        }
    }
    texts
        .iter()
        .map(|text| {
            let file = file(text);
            let wav = std::fs::read(dir.join(&file))?;
            let (seconds, words) = narration::time(&wav, text)
                .ok_or_else(|| AppError::new(Code::NoVoice, "ses bicimi taninmadi"))?;
            Ok(Clip { file, seconds, words })
        })
        .collect()
}

/// Artık hiçbir cümlenin kullanmadığı ses dosyalarını siler.
fn sweep_voices(dir: &Path, clips: &[Clip]) {
    for entry in std::fs::read_dir(dir.join("voice")).into_iter().flatten().flatten() {
        let file = format!("voice/{}", entry.file_name().to_string_lossy());
        if clips.iter().all(|clip| clip.file != file) {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// Görev için gönderilen metin ve dosyaları modele verilecek hale getirir.
pub fn task_work(
    dir: PathBuf,
    text: &str,
    files: &[PathBuf],
    reads_pdf: ReadsPdf,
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
    use crate::ai::wire;

    fn request() -> JourneyRequest {
        JourneyRequest {
            topic: " Python ".into(),
            goal: String::new(),
            files: vec![],
            source_mode: SourceMode::Reference,
            from_level: 0,
            to_level: 2,
            days: 10,
            minutes_per_day: 30,
            audience: None,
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
    fn a_single_piece_prepares_only_what_it_needs() {
        let solo = |kind, style| -> SoloRequest {
            serde_json::from_value(serde_json::json!({
                "topic": format!(" Fotosentez {}", "uzun ".repeat(20)), "level": 2,
                "source_mode": "strict",
                "solo": {"kind": kind, "size": "low", "detail": "high", "style": style},
            }))
            .unwrap()
        };
        let video = solo("video", "story");
        let made = solo_journey("x", &video, Lang::Tr, vec![], None);
        assert!(video.solo.fits() && made.open && made.unlocked(0));
        assert_eq!(made.pieces(), [Piece::Notes, Piece::Script, Piece::Voice]);
        assert!(made.title.starts_with("Fotosentez") && made.title.ends_with('…'));
        assert_eq!(made.source_mode, SourceMode::Reference, "belge yoksa kaynak da yok");
        assert!(!solo("game", "story").solo.fits());
        let paper = solo_journey("x", &solo("pdf", "summary"), Lang::Tr, vec![], None);
        assert_eq!(paper.pieces(), [Piece::Notes, Piece::Pdf]);
        let plan = assemble("x", request(), Lang::Tr, Plan::default(), vec![]);
        assert_eq!(plan.pieces(), Piece::ALL);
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

    #[tokio::test]
    async fn narration_takes_few_requests_and_continues_where_it_stopped() {
        use base64::Engine;
        let voice = |texts: &[&str]| {
            let wav = narration::tests::speech(texts, 9).0;
            let data = base64::engine::general_purpose::STANDARD.encode(wav);
            wire::ok(serde_json::json!({"status": "completed", "steps": [
                {"type": "model_output", "content": [{"type": "audio", "data": data}]},
            ]}))
        };
        let dir = std::env::temp_dir().join(format!("pos-voice-{}", uuid::Uuid::new_v4()));
        let speak = async |replies, texts: &[&str]| {
            let (url, seen) = wire::serve(replies);
            let client = wire::client(ProviderId::Gemini, "m", &url);
            let clips = speak_all(&client, texts, "Kore", Lang::Tr, &dir, Duration::ZERO).await;
            (clips, seen.try_iter().count())
        };
        let texts = ["Anahtar kapanıyor ve lamba yanıyor.", "Peki içeride ne oluyor?", "Bu, akım."];
        let limit = || wire::error(429, "Too many requests");
        let day = || wire::error(429, "Quota exceeded: GenerateRequestsPerDayPerProject");

        // Üç cümle tek istekte okunur; dakikalık sınır beklenir.
        let (clips, asked) = speak(vec![limit(), limit(), voice(&texts)], &texts).await;
        let clips = clips.unwrap();
        // Her 429, istemcinin kendi denemeleriyle birlikte sayılır.
        assert_eq!((clips.len(), asked), (3, 3));
        assert!(clips[0].seconds > clips[2].seconds && clips[2].seconds > 0.3);
        assert_eq!(clips[1].words.len(), 4);

        // Kayıtlı cümleler yeniden istenmez. Kayıt ayrılamazsa cümleler tek tek istenir,
        // günlük sınır dolunca biten cümle saklanır.
        let more = [texts[0], "Direnç akışı zorlaştırır, akım azalır.", "Şimdi sıra sende."];
        let joined = voice(&["Direnç akışı zorlaştırır"]);
        let (clips, asked) = speak(vec![joined, voice(&more[1..2]), day()], &more).await;
        assert_eq!((clips.unwrap_err().code, asked), (Code::Quota, 3));
        let (clips, asked) = speak(vec![voice(&more[2..])], &more).await;
        let clips = clips.unwrap();
        assert_eq!((clips.len(), asked), (3, 1));

        sweep_voices(&dir, &clips[1..]);
        assert!(!dir.join(&clips[0].file).exists() && dir.join(&clips[1].file).exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn empty_submissions_are_refused_before_asking_the_model() {
        let dir = std::env::temp_dir().join(format!("pos-work-{}", uuid::Uuid::new_v4()));
        let code = |text| task_work(dir.clone(), text, &[], ReadsPdf::Always).err().map(|e| e.code);
        assert_eq!(code("   "), Some(Code::Invalid));
        assert_eq!(code("Bitti"), None);
    }
}
