//! Arayüzün çağırdığı komutlar. Sıra kuralları (hangi basamak ve bölüm açık) ve
//! quiz puanı burada, yani arayüzün değiştiremeyeceği yerde denetlenir.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::Engine;
use rand::SeedableRng;
use serde::Serialize;
use tauri::{AppHandle, Manager, Wry};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_dialog::{DialogExt, FileDialogBuilder};
use tauri_plugin_opener::OpenerExt;
use tokio::task::spawn_blocking;

use crate::ai::chat::Ask;
use crate::ai::studio::Report;
use crate::ai::{self, ModelInfo, prompts};
use crate::attach::{self, FileCheck};
use crate::error::{AppError, Code, Result};
use crate::model::{
    Audience, CriterionResult, Game, Journey, JourneyRequest, Lang, Notes, Profile, ProviderId,
    Role, Script, Settings, Solo, SoloRequest, SourceMode, StageProgress, Task, TaskAttempt, Unit,
    Verdict, Voice,
};
use crate::quiz::{AnswerResult, Question, QuizSession, QuizState};
use crate::rehearsal::Trial;
use crate::state::{self, Piece, State, Status, lock};
use crate::store::read_json;
use crate::terms::{self, Entry};
use crate::tts::{self, SystemVoice};
use crate::video::{self, Chapter, Format, Upload};
use crate::{jobs, plan, secrets, share, updater};

type Shared<'a> = tauri::State<'a, State>;

const GITHUB: &str = "https://github.com/50cr4735";
const REPOSITORY: &str = env!("CARGO_PKG_REPOSITORY");

const VIDEO_XP: u32 = 10;
const NOTES_XP: u32 = 10;
const GAME_XP: u32 = 15;
const TASK_XP: u32 = 50;
const PRACTICE_XP: u32 = 5;

// ---- Açılış, profil ve ayarlar ----------------------------------------------------

#[derive(Serialize)]
pub struct ProviderInfo {
    id: ProviderId,
    needs_key: bool,
    has_key: bool,
    default_model: &'static str,
    models: Vec<ModelInfo>,
}

#[derive(Serialize)]
pub struct JourneyCard {
    id: String,
    title: String,
    topic: String,
    language: Lang,
    xp: u32,
    stages: usize,
    done: usize,
    /// Dersi hazır olan basamaklar.
    ready: usize,
    open: bool,
    imported: bool,
    next: String,
    /// Yolculuk değil, tek başına yapılmış video, oyun ya da PDF.
    solo: Option<Solo>,
    preparing: bool,
}

#[derive(Serialize)]
pub struct Boot {
    version: String,
    github: &'static str,
    repository: &'static str,
    data_dir: PathBuf,
    profile: Option<Profile>,
    settings: Settings,
    providers: Vec<ProviderInfo>,
    journeys: Vec<JourneyCard>,
    streak: u32,
}

fn providers() -> Vec<ProviderInfo> {
    ProviderId::ALL
        .iter()
        .map(|&id| ProviderInfo {
            id,
            needs_key: id.needs_key(),
            has_key: !matches!(id, ProviderId::Ollama | ProviderId::Demo | ProviderId::Chat)
                && secrets::get(id).is_ok_and(|key| key.is_some()),
            default_model: ai::default_model(id),
            models: ai::known_models(id),
        })
        .collect()
}

fn cards(state: &State) -> Vec<JourneyCard> {
    let card = |journey: Journey| {
        let next = journey.stages.iter().find(|stage| stage.progress.completed_at.is_none());
        JourneyCard {
            next: next.map(|stage| stage.title.clone()).unwrap_or_default(),
            done: journey.done(),
            ready: ready(state, &journey).into_iter().filter(|&ready| ready).count(),
            open: journey.open,
            imported: journey.origin.is_some(),
            solo: journey.solo,
            preparing: state.is_preparing(&journey.id),
            stages: journey.stages.len(),
            id: journey.id,
            title: journey.title,
            topic: journey.topic,
            language: journey.language,
            xp: journey.xp,
        }
    };
    state.store.journeys().into_iter().map(card).collect()
}

/// Basamakların hangilerinin dersi hazır?
fn ready(state: &State, journey: &Journey) -> Vec<bool> {
    if let Some(solo) = &journey.solo {
        return vec![share::is_made(&state.store, &journey.id, solo)];
    }
    // Öğretmenin kendi yolunda "hazır", paylaşılabilir demektir; alınan dosyada film sonradan çizilir.
    let ready = if journey.open && journey.origin.is_none() {
        share::is_shareable
    } else {
        share::is_ready
    };
    (0..journey.stages.len()).map(|i| ready(&state.store, &journey.id, i)).collect()
}

fn today() -> chrono::NaiveDate {
    chrono::Local::now().date_naive()
}

/// `locale`: dil henüz seçilmediyse kullanılacak sistem dili.
#[tauri::command]
pub async fn boot(app: AppHandle, state: Shared<'_>, locale: String) -> Result<Boot> {
    // Sayfa yeniden yüklendiyse çizimi yarım kalan videonun sahibi artık yoktur.
    *lock(&state.upload) = None;
    let mut settings = state.settings();
    if !settings.language_chosen {
        settings.language = Lang::from_locale(&locale);
    }
    Ok(Boot {
        version: app.package_info().version.to_string(),
        github: GITHUB,
        repository: REPOSITORY,
        data_dir: state.store.root().into(),
        profile: state.store.profile(),
        settings,
        providers: spawn_blocking(providers).await?,
        journeys: cards(&state),
        streak: state.store.activity().streak_on(today()),
    })
}

#[tauri::command]
pub async fn journeys(state: Shared<'_>) -> Result<Vec<JourneyCard>> {
    Ok(cards(&state))
}

#[tauri::command]
pub async fn save_profile(state: Shared<'_>, profile: Profile) -> Result<Profile> {
    let clean = |text: &str| text.trim().chars().take(300).collect::<String>();
    let age = |age: Option<u8>| age.filter(|age| (3..=120).contains(age));
    let class = profile.audience;
    let (from, to) = (age(class.age_from), age(class.age_to));
    let audience = Audience {
        level: clean(&class.level),
        // Ters yazılan yaş aralığı düzeltilir.
        age_from: from.min(to).or(from).or(to),
        age_to: from.max(to),
        group: clean(&class.group),
        interests: clean(&class.interests),
        needs: clean(&class.needs),
    };
    let profile = Profile {
        role: profile.role,
        audience,
        first_name: clean(&profile.first_name),
        last_name: clean(&profile.last_name),
        age: age(profile.age),
        education: clean(&profile.education),
        occupation: clean(&profile.occupation),
        interests: clean(&profile.interests),
    };
    if profile.first_name.is_empty() {
        return Err(AppError::invalid("ad bos"));
    }
    state.store.save_profile(&profile)?;
    Ok(profile)
}

fn check_url(url: &str) -> Result<String> {
    let url = url.trim().trim_end_matches('/');
    let valid = url.is_empty() || url.starts_with("https://") || url.starts_with("http://");
    if valid { Ok(url.into()) } else { Err(AppError::invalid("adres http ile baslamali")) }
}

/// Uygulamayı kapatıp yeniden açar; ekran kartı seçimi ancak açılışta değişebilir.
#[tauri::command]
pub fn reopen(app: AppHandle) {
    #[cfg(desktop)]
    tauri_plugin_single_instance::destroy(&app);
    app.restart()
}

#[tauri::command]
pub async fn save_settings(state: Shared<'_>, mut settings: Settings) -> Result<Settings> {
    settings.ollama_url = check_url(&settings.ollama_url)?;
    if settings.ollama_url.is_empty() {
        settings.ollama_url = Settings::default().ollama_url;
    }
    settings.compatible_url = check_url(&settings.compatible_url)?;
    settings.sfx_volume = settings.sfx_volume.clamp(0.0, 1.0);
    settings.music_volume = settings.music_volume.clamp(0.0, 1.0);
    settings.video_volume = settings.video_volume.clamp(0.0, 1.0);
    settings.models.retain(|_, model| !model.trim().is_empty());
    let before = state.settings().provider;
    state.store.save_settings(&settings)?;
    if before != settings.provider {
        // Bekleyen istekler eski seçimindi; basamak yeniden açılınca yenisiyle hazırlanır.
        state.desk.close(None);
    }
    Ok(settings)
}

/// Boş anahtar, kayıtlı olanı siler.
#[tauri::command]
pub async fn set_api_key(provider: ProviderId, key: String) -> Result<bool> {
    let key = key.trim().to_string();
    spawn_blocking(move || {
        if key.is_empty() {
            secrets::clear(provider).map(|()| false)
        } else {
            secrets::set(provider, &key).map(|()| true)
        }
    })
    .await?
}

/// Sağlayıcının güncel model listesi. Anahtarın çalışıp çalışmadığını da gösterir;
/// `key` ve `url` henüz kaydedilmemiş değerleri denemek içindir.
#[tauri::command]
pub async fn list_models(
    state: Shared<'_>,
    provider: ProviderId,
    key: Option<String>,
    url: Option<String>,
) -> Result<Vec<ModelInfo>> {
    let mut settings = state.settings();
    if let Some(url) = url {
        let url = check_url(&url)?;
        match provider {
            ProviderId::Ollama => settings.ollama_url = url,
            ProviderId::Compatible => settings.compatible_url = url,
            _ => {}
        }
    }
    let key = key.filter(|key| !key.trim().is_empty());
    let client =
        spawn_blocking(move || state::client(&settings, provider, String::new(), key)).await??;
    if provider == ProviderId::Compatible && client.base_url.is_empty() {
        return Err(AppError::invalid("sunucu adresi bos"));
    }
    client.models().await
}

// ---- Yolculuklar -------------------------------------------------------------------

#[derive(Serialize)]
pub struct StageCard {
    title: String,
    summary: String,
    objectives: Vec<String>,
    day_start: u32,
    day_end: u32,
    unlocked: bool,
    ready: bool,
    video_done: bool,
    notes_done: bool,
    game_done: bool,
    quiz_done: bool,
    quiz_attempts: u32,
    quiz_best: u8,
    task_done: bool,
    task_attempts: usize,
    completed: bool,
}

#[derive(Serialize)]
pub struct JourneyView {
    id: String,
    title: String,
    tagline: String,
    topic: String,
    goal: String,
    language: Lang,
    from_level: u8,
    to_level: u8,
    days: u32,
    minutes_per_day: u32,
    /// Başlangıçtan beri kaçıncı gün (ilk gün 1).
    today: i64,
    files: Vec<String>,
    source_mode: SourceMode,
    units: Vec<Unit>,
    stages: Vec<StageCard>,
    xp: u32,
    completed: bool,
    open: bool,
    imported: bool,
    solo: Option<Solo>,
}

impl JourneyView {
    fn new(state: &State, journey: Journey) -> Self {
        let ready = ready(state, &journey);
        let started = chrono::DateTime::parse_from_rfc3339(&journey.created_at)
            .map(|at| at.with_timezone(&chrono::Local).date_naive())
            .unwrap_or_else(|_| today());
        let unlocked: Vec<bool> =
            (0..journey.stages.len()).map(|index| journey.unlocked(index)).collect();
        let card = |((stage, unlocked), ready): ((crate::model::Stage, bool), bool)| {
            let StageProgress {
                video_done,
                notes_done,
                game_done,
                quiz_done,
                quiz_attempts,
                quiz_best,
                task_done,
                task_attempts,
                completed_at,
            } = stage.progress;
            StageCard {
                title: stage.title,
                summary: stage.summary,
                objectives: stage.objectives,
                day_start: stage.day_start,
                day_end: stage.day_end,
                unlocked,
                ready,
                video_done,
                notes_done,
                game_done,
                quiz_done,
                quiz_attempts,
                quiz_best,
                task_done,
                task_attempts: task_attempts.len(),
                completed: completed_at.is_some(),
            }
        };
        JourneyView {
            today: (today() - started).num_days().max(0) + 1,
            files: journey.attachments.into_iter().map(|a| a.name).collect(),
            stages: journey.stages.into_iter().zip(unlocked).zip(ready).map(card).collect(),
            id: journey.id,
            title: journey.title,
            tagline: journey.tagline,
            topic: journey.topic,
            goal: journey.goal,
            language: journey.language,
            from_level: journey.from_level,
            to_level: journey.to_level,
            days: journey.days,
            minutes_per_day: journey.minutes_per_day,
            source_mode: journey.source_mode,
            units: journey.units,
            xp: journey.xp,
            completed: journey.completed_at.is_some(),
            open: journey.open,
            imported: journey.origin.is_some(),
            solo: journey.solo,
        }
    }
}

/// Dosya penceresi önce Belgeler'de, sonra en son kullanılan klasörde açılır.
fn file_dialog(app: &AppHandle) -> Option<FileDialogBuilder<Wry>> {
    let dialog = app.dialog().file().set_parent(&app.get_webview_window("main")?);
    let last = lock(&app.state::<State>().folder).clone();
    Some(match last.or_else(|| app.path().document_dir().ok()) {
        Some(folder) => dialog.set_directory(folder),
        None => dialog,
    })
}

fn remember_folder(app: &AppHandle, file: &Path) {
    *lock(&app.state::<State>().folder) = file.parent().map(Into::into);
}

#[tauri::command]
pub async fn pick_files(app: AppHandle) -> Result<Vec<FileCheck>> {
    spawn_blocking(move || {
        let files = file_dialog(&app).and_then(FileDialogBuilder::blocking_pick_files);
        let paths: Vec<PathBuf> =
            files.into_iter().flatten().filter_map(|file| file.into_path().ok()).collect();
        if let Some(path) = paths.first() {
            remember_folder(&app, path);
        }
        paths.iter().map(|path| attach::inspect(path)).collect()
    })
    .await
    .map_err(Into::into)
}

#[tauri::command]
pub async fn inspect_files(paths: Vec<PathBuf>) -> Vec<FileCheck> {
    paths.iter().map(|path| attach::inspect(path)).collect()
}

#[derive(Serialize)]
pub struct PlanSize {
    stages: usize,
    units: usize,
}

/// Süre seçilirken gösterilen tahmin.
#[tauri::command]
pub async fn plan_size(days: u32, minutes: u32) -> PlanSize {
    let stages = plan::stage_count(days, minutes);
    PlanSize { stages, units: plan::unit_count(stages) }
}

#[tauri::command]
pub async fn create_journey(app: AppHandle, request: JourneyRequest) -> Result<JourneyView> {
    let journey = jobs::create_journey(&app, request).await?;
    // Kullanıcı yola bakarken ilk ders hazırlanmaya başlar.
    jobs::prepare(&app, &journey.id, 0);
    Ok(JourneyView::new(&app.state::<State>(), journey))
}

/// Yolculuk olmadan, tek bir konu hakkında video, oyun ya da PDF yaptırır.
#[tauri::command]
pub async fn create_solo(app: AppHandle, request: SoloRequest) -> Result<String> {
    let journey = jobs::create_solo(&app, request).await?;
    jobs::prepare(&app, &journey.id, 0);
    Ok(journey.id)
}

#[tauri::command]
pub async fn cancel_creating(state: Shared<'_>) -> Result<()> {
    state.cancel_creating.notify_waiters();
    Ok(())
}

#[tauri::command]
pub async fn get_journey(state: Shared<'_>, id: String) -> Result<JourneyView> {
    Ok(JourneyView::new(&state, state.store.journey(&id)?))
}

#[tauri::command]
pub async fn delete_journey(state: Shared<'_>, id: String) -> Result<()> {
    // Sohbetten cevap bekleyen ders sonsuza kadar "hazırlanıyor" kalmasın.
    state.desk.close(Some(&id));
    for _ in 0..20 {
        if !state.is_preparing(&id) {
            break;
        }
        tokio::time::sleep(Duration::from_millis(50)).await;
    }
    if state.is_preparing(&id) || lock(&state.upload).as_ref().is_some_and(|u| u.journey == id) {
        return Err(AppError::new(Code::Busy, "ders hazirlaniyor"));
    }
    state.store.delete_journey(&id)
}

// ---- Basamak -----------------------------------------------------------------------

#[derive(Serialize)]
pub struct StageView {
    journey: String,
    stage: usize,
    pieces: BTreeMap<String, Status>,
    notes: Option<Notes>,
    script: Option<Script>,
    voice: Option<Voice>,
    /// Ses dosyalarının bulunduğu basamak klasörü.
    folder: PathBuf,
    video: Option<PathBuf>,
    /// Film var ama senaryosu ya da sesi sonradan değişti; yenisi çizilecek.
    stale: bool,
    chapters: Vec<Chapter>,
    pages: Vec<PathBuf>,
    game: Option<Game>,
    task: Option<Task>,
    questions: usize,
    attempts: Vec<TaskAttempt>,
}

fn open_place(state: &State, id: &str, stage: usize) -> Result<Journey> {
    let journey = state.store.journey(id)?;
    if stage >= journey.stages.len() {
        return Err(AppError::invalid("basamak yok"));
    }
    if !journey.unlocked(stage) {
        return Err(AppError::new(Code::Locked, "onceki basamak bitmedi"));
    }
    Ok(journey)
}

fn existing(path: PathBuf) -> Option<PathBuf> {
    path.is_file().then_some(path)
}

/// Basamağı açar; `prepare` ise eksik ya da hatalı parçaların üretimi (yeniden) başlar.
#[tauri::command]
pub async fn open_stage(
    app: AppHandle,
    state: Shared<'_>,
    id: String,
    stage: usize,
    prepare: bool,
) -> Result<StageView> {
    let journey = open_place(&state, &id, stage)?;
    if prepare {
        jobs::prepare(&app, &id, stage);
    }
    stage_view(&state, journey, stage)
}

/// Sırası gelmemiş basamağın dersi: paylaşmadan önce hazırlamak ve filmini çizmek için.
#[tauri::command]
pub async fn workshop(
    app: AppHandle,
    state: Shared<'_>,
    id: String,
    stage: usize,
    prepare: bool,
) -> Result<StageView> {
    let journey = state.store.journey(&id)?;
    if stage >= journey.stages.len() {
        return Err(AppError::invalid("basamak yok"));
    }
    if prepare {
        jobs::prepare(&app, &id, stage);
    }
    stage_view(&state, journey, stage)
}

fn stage_view(state: &State, journey: Journey, stage: usize) -> Result<StageView> {
    let id = journey.id;
    let folder = state.store.stage_dir(&id, stage)?;
    let mut pages: Vec<PathBuf> = std::fs::read_dir(folder.join("pages"))
        .map(|entries| entries.flatten().map(|entry| entry.path()).collect())
        .unwrap_or_default();
    pages.retain(|page| page.extension().is_some_and(|e| e == "png"));
    pages.sort();
    let name = |piece: Piece| format!("{piece:?}").to_lowercase();
    Ok(StageView {
        pieces: Piece::ALL.iter().map(|&p| (name(p), state.status(&id, stage, p))).collect(),
        notes: read_json(&folder.join(Piece::Notes.file())).ok(),
        script: read_json(&folder.join(Piece::Script.file())).ok(),
        voice: read_json(&folder.join(Piece::Voice.file())).ok(),
        video: existing(folder.join(video::FILE)),
        stale: video::is_stale(&folder),
        chapters: video::chapters(&folder),
        pages: if folder.join(Piece::Pdf.file()).is_file() { pages } else { Vec::new() },
        game: read_json(&folder.join(Piece::Game.file())).ok(),
        task: read_json(&folder.join("task.json")).ok(),
        questions: read_json::<Vec<Question>>(&folder.join(Piece::Quiz.file()))
            .map_or(0, |questions| questions.len()),
        attempts: journey.stages[stage].progress.task_attempts.clone(),
        folder,
        journey: id,
        stage,
    })
}

/// Bir bölüm bitince arayüze dönen yeni durum.
#[derive(Serialize)]
pub struct Reward {
    journey: JourneyView,
    gained: u32,
    streak: u32,
}

fn reward(state: &State, journey: Journey, gained: u32) -> Result<Reward> {
    let streak = state.store.touch_activity(today())?.streak_on(today());
    Ok(Reward { journey: JourneyView::new(state, journey), gained, streak })
}

#[tauri::command]
pub async fn complete_part(
    state: Shared<'_>,
    id: String,
    stage: usize,
    part: String,
) -> Result<Reward> {
    open_place(&state, &id, stage)?;
    let folder = state.store.stage_dir(&id, stage)?;
    let (journey, gained) = state.store.update_journey(&id, |journey| {
        let (open, solo) = (journey.open, journey.solo.is_some());
        let progress = &mut journey.stages[stage].progress;
        if part == "game" && !open && !(progress.video_done && progress.notes_done) {
            return Err(AppError::new(Code::Locked, "once video ve notlar"));
        }
        let (done, xp, made) = match part.as_str() {
            "video" => (&mut progress.video_done, VIDEO_XP, folder.join(video::FILE)),
            "notes" => (&mut progress.notes_done, NOTES_XP, folder.join(Piece::Pdf.file())),
            "game" => (&mut progress.game_done, GAME_XP, folder.join(Piece::Game.file())),
            other => return Err(AppError::invalid(other)),
        };
        // Üretilemeyen bölüm geçilebilir ama puan kazandırmaz. Puan yolculukta ilerlemenindir.
        let gained = if !solo && !*done && made.is_file() { xp } else { 0 };
        *done = true;
        journey.xp += gained;
        Ok(gained)
    })?;
    reward(&state, journey, gained)
}

#[tauri::command]
pub async fn quiz_start(state: Shared<'_>, id: String, stage: usize) -> Result<QuizState> {
    let journey = open_place(&state, &id, stage)?;
    let progress = &journey.stages[stage].progress;
    if !journey.open && !(progress.video_done && progress.notes_done && progress.game_done) {
        return Err(AppError::new(Code::Locked, "once video, notlar ve oyun"));
    }
    let path = state.store.stage_dir(&id, stage)?.join(Piece::Quiz.file());
    let questions: Vec<Question> = read_json(&path)?;
    let mut rng = rand::rngs::StdRng::from_os_rng();
    let session = QuizSession::new(id, stage, questions, &mut rng);
    let view = session.state();
    *lock(&state.quiz) = Some(session);
    Ok(view)
}

#[derive(Serialize)]
pub struct TermsView {
    entries: Vec<Entry>,
    /// Dersine daha başlanmamış basamak var mı? Terimleri sonra eklenir.
    growing: bool,
    /// Quiz için gereken en az terim ve öğrenilmiş sayılan düzey.
    least: usize,
    known: u8,
}

/// Yolculukta şimdiye kadar geçen terimler, yabancı sözler, formüller ve adlar.
#[tauri::command]
pub async fn journey_terms(state: Shared<'_>, id: String) -> Result<TermsView> {
    let journey = state.store.journey(&id)?;
    let entries = terms::list(&state.store, &journey)?;
    let growing = !journey.open
        && journey.stages.iter().any(|stage| {
            !stage.progress.video_done
                && !stage.progress.notes_done
                && stage.progress.completed_at.is_none()
        });
    Ok(TermsView { entries, growing, least: terms::LEAST, known: terms::KNOWN })
}

/// Listeden quiz kurar. `kinds`: sorulacak türler, boşsa hepsi; `weak`: öğrenilmişler sorulmaz.
#[tauri::command]
pub async fn terms_quiz(
    state: Shared<'_>,
    id: String,
    kinds: Vec<terms::Kind>,
    weak: bool,
    count: usize,
) -> Result<QuizState> {
    let journey = state.store.journey(&id)?;
    let all = terms::list(&state.store, &journey)?;
    let mut chosen = all.clone();
    chosen.retain(|entry| {
        (kinds.is_empty() || kinds.contains(&entry.kind)) && !(weak && entry.level >= terms::KNOWN)
    });
    let mut rng = rand::rngs::StdRng::from_os_rng();
    let made = terms::quiz(&all, &chosen, count.clamp(1, 40), journey.language, &mut rng);
    if made.is_empty() {
        return Err(AppError::new(Code::NotFound, "yeterli terim yok"));
    }
    let session = QuizSession::terms(id, made, &mut rng);
    let view = session.state();
    *lock(&state.quiz) = Some(session);
    Ok(view)
}

#[derive(Serialize)]
pub struct QuizReply {
    result: AnswerResult,
    next: QuizState,
    reward: Option<Reward>,
}

#[tauri::command]
pub async fn quiz_answer(state: Shared<'_>, answers: Vec<String>) -> Result<QuizReply> {
    let (result, next, ended, learned) = {
        let mut slot = lock(&state.quiz);
        let session = slot.as_mut().ok_or_else(|| AppError::invalid("quiz acik degil"))?;
        let result = session.answer(&answers).ok_or_else(|| AppError::invalid("quiz bitti"))?;
        let next = session.state();
        let ended = (result.finished || result.failed)
            .then(|| (session.journey.clone(), session.stage, session.xp()));
        let learned = (session.journey.clone(), session.judged().to_vec());
        if ended.is_some() {
            *slot = None;
        }
        (result, next, ended, learned)
    };
    terms::learn(&state.store, &learned.0, &learned.1)?;
    let Some((id, stage, xp)) = ended else {
        return Ok(QuizReply { result, next, reward: None });
    };
    let (journey, gained) = state.store.update_journey(&id, |journey| {
        let Some(stage) = stage else {
            let gained = if result.finished && !journey.open { PRACTICE_XP } else { 0 };
            journey.xp += gained;
            return Ok(gained);
        };
        let progress = &mut journey.stages[stage].progress;
        progress.quiz_attempts += 1;
        progress.quiz_best = progress.quiz_best.max(result.score);
        if !result.finished {
            return Ok(0);
        }
        let gained = if progress.quiz_done { PRACTICE_XP } else { xp };
        progress.quiz_done = true;
        journey.xp += gained;
        Ok(gained)
    })?;
    let reward = reward(&state, journey, gained)?;
    Ok(QuizReply { result, next, reward: Some(reward) })
}

#[derive(Serialize)]
pub struct TaskReply {
    verdict: Verdict,
    reward: Reward,
}

/// Görevi modele değerlendirtir. Basamak ancak model onay verirse tamamlanır.
#[tauri::command]
pub async fn submit_task(
    app: AppHandle,
    state: Shared<'_>,
    id: String,
    stage: usize,
    text: String,
    files: Vec<PathBuf>,
) -> Result<TaskReply> {
    let journey = open_place(&state, &id, stage)?;
    let progress = &journey.stages[stage].progress;
    if !journey.open && !progress.quiz_done {
        return Err(AppError::new(Code::Locked, "once quiz"));
    }
    let folder = state.store.stage_dir(&id, stage)?;
    let task: Task = read_json(&folder.join("task.json"))?;
    let client = state.client()?;
    let attempt = progress.task_attempts.len() + 1;

    let (work, reads_pdf, sent) = (folder.join("work"), client.reads_pdf(), text.clone());
    let (parts, names) =
        spawn_blocking(move || jobs::task_work(work, &sent, &files, reads_pdf)).await??;
    let profile = state.store.profile().unwrap_or_default();
    let request = prompts::review(&profile, &journey, stage, &task, attempt, parts);
    let verdict: Verdict = client.generate(request, prompts::check_review).await?;

    let (journey, gained) = judged(&state, &id, stage, text, names, verdict.clone())?;
    if gained > 0 && stage + 1 < journey.stages.len() {
        jobs::prepare(&app, &id, stage + 1);
    }
    Ok(TaskReply { verdict, reward: reward(&state, journey, gained)? })
}

/// Verilen kararı kaydeder; ilk onayda basamağı tamamlar.
fn judged(
    state: &State,
    id: &str,
    stage: usize,
    text: String,
    files: Vec<String>,
    verdict: Verdict,
) -> Result<(Journey, u32)> {
    let now = chrono::Utc::now().to_rfc3339();
    state.store.update_journey(id, |journey| {
        let progress = &mut journey.stages[stage].progress;
        let gained = if verdict.approved && !progress.task_done { TASK_XP } else { 0 };
        progress.task_attempts.push(TaskAttempt { at: now.clone(), text, files, verdict });
        if gained > 0 {
            progress.task_done = true;
            progress.completed_at = Some(now.clone());
            journey.xp += gained;
            if journey.done() == journey.stages.len() {
                journey.completed_at = Some(now);
            }
        }
        Ok(gained)
    })
}

/// Öğrenci modunda yapay zeka yoktur: öğrenci işini ölçütlere göre kendisi denetler.
#[tauri::command]
pub async fn finish_task(
    state: Shared<'_>,
    id: String,
    stage: usize,
    text: String,
) -> Result<Reward> {
    let journey = open_place(&state, &id, stage)?;
    if state.role() != Role::Student {
        return Err(AppError::invalid("gorevi model degerlendirir"));
    }
    if !journey.stages[stage].progress.quiz_done {
        return Err(AppError::new(Code::Locked, "once quiz"));
    }
    let task: Task = read_json(&state.store.stage_dir(&id, stage)?.join("task.json"))?;
    let met = |criterion| CriterionResult { criterion, met: true, comment: String::new() };
    let verdict = Verdict {
        approved: true,
        criteria: task.criteria.into_iter().map(met).collect(),
        ..Default::default()
    };
    let text = text.chars().take(60_000).collect();
    let (journey, gained) = judged(&state, &id, stage, text, Vec::new(), verdict)?;
    reward(&state, journey, gained)
}

// ---- Ders dosyası ----------------------------------------------------------------------

#[tauri::command]
pub async fn share_overview(app: AppHandle, id: String) -> Result<share::Overview> {
    spawn_blocking(move || {
        let store = &app.state::<State>().store;
        share::overview(store, &id, &store.profile().unwrap_or_default().first_name)
    })
    .await?
}

/// Hazır dersleri kullanıcının seçtiği dosyaya yazar; vazgeçtiyse `false`.
#[tauri::command]
pub async fn export_course(app: AppHandle, id: String, light: bool) -> Result<bool> {
    spawn_blocking(move || {
        let state = app.state::<State>();
        let name = file_name(&state.store.journey(&id)?.title);
        let chosen = file_dialog(&app)
            .and_then(|dialog| {
                dialog
                    .set_file_name(format!("{name}.{}", share::EXTENSION))
                    .add_filter("Path of 50cr4735", &[share::EXTENSION])
                    .blocking_save_file()
            })
            .and_then(|file| file.into_path().ok());
        let Some(target) = chosen else { return Ok(false) };
        remember_folder(&app, &target);
        share::export(&state.store, &id, &target, light)?;
        *lock(&state.exported) = Some(target);
        Ok(true)
    })
    .await?
}

/// Son dışa aktarılan dosyayı klasöründe gösterir.
#[tauri::command]
pub async fn reveal_export(app: AppHandle, state: Shared<'_>) -> Result<()> {
    let path = lock(&state.exported).clone().filter(|path| path.is_file());
    show(&app, &path.ok_or_else(|| AppError::new(Code::NotFound, "ders dosyasi"))?, true)
}

/// Ders dosyasını alır. `path` yoksa dosya penceresi açılır; vazgeçildiyse `None`.
#[tauri::command]
pub async fn import_course(
    app: AppHandle,
    path: Option<PathBuf>,
) -> Result<Option<share::Imported>> {
    spawn_blocking(move || {
        let state = app.state::<State>();
        let chosen = path.or_else(|| {
            let dialog = file_dialog(&app)?;
            let file = dialog
                .add_filter("Path of 50cr4735", &[share::EXTENSION])
                .blocking_pick_file()?
                .into_path()
                .ok()?;
            remember_folder(&app, &file);
            Some(file)
        });
        let Some(path) = chosen else { return Ok(None) };
        // Eski kopyanın çizilmekte olan filmi ve sohbetten beklenen cevabı bırakılır.
        let release = |id: &str| {
            let mut upload = lock(&state.upload);
            if upload.as_ref().is_some_and(|upload| upload.journey == id) {
                *upload = None;
            }
            state.desk.close(Some(id));
        };
        share::import(&state.store, &path, state.role() == Role::Teacher, release).map(Some)
    })
    .await?
}

/// Çift tıklanarak açılan ders dosyası; bir kez verilir.
#[tauri::command]
pub async fn opened_course(state: Shared<'_>) -> Result<Option<PathBuf>> {
    Ok(lock(&state.opened).take())
}

// ---- Video ---------------------------------------------------------------------------

#[tauri::command]
pub async fn video_begin(state: Shared<'_>, id: String, stage: usize) -> Result<String> {
    let folder = state.store.stage_dir(&id, stage)?;
    let upload = Upload::begin(id, &folder)?;
    let token = upload.id.clone();
    // Önceki yarım yükleme varsa burada düşer ve geçici dosyaları silinir.
    *lock(&state.upload) = Some(upload);
    Ok(token)
}

/// Gövde ham bayttır: `x-track` başlığı ses mi görüntü mü olduğunu söyler.
#[tauri::command]
pub async fn video_samples(state: Shared<'_>, request: tauri::ipc::Request<'_>) -> Result<()> {
    let header = |name: &str| request.headers().get(name).and_then(|v| v.to_str().ok());
    let tauri::ipc::InvokeBody::Raw(batch) = request.body() else {
        return Err(AppError::invalid("ham veri bekleniyordu"));
    };
    let mut slot = lock(&state.upload);
    let upload = slot
        .as_mut()
        .filter(|upload| Some(upload.id.as_str()) == header("x-upload"))
        .ok_or_else(|| AppError::invalid("video yuklemesi yok"))?;
    upload.push(header("x-track") == Some("audio"), batch)
}

#[tauri::command]
pub async fn video_finish(
    state: Shared<'_>,
    upload: String,
    format: Option<Format>,
    chapters: Option<Vec<Chapter>>,
) -> Result<Option<PathBuf>> {
    let taken = {
        let mut slot = lock(&state.upload);
        if slot.as_ref().is_some_and(|current| current.id == upload) { slot.take() } else { None }
    };
    match (taken, format) {
        (Some(upload), Some(format)) => {
            let chapters = chapters.unwrap_or_default();
            spawn_blocking(move || upload.finish(&format, &chapters)).await?.map(Some)
        }
        // Biçim verilmezse yükleme iptal edilir.
        (_, None) => Ok(None),
        (None, _) => Err(AppError::invalid("video yuklemesi yok")),
    }
}

// ---- Ses -----------------------------------------------------------------------------

#[tauri::command]
pub async fn voices() -> Result<Vec<SystemVoice>> {
    Ok(spawn_blocking(tts::voices).await?)
}

/// Sesin nasıl olduğunu duyurmak için kısa bir metni okur; WAV döner.
#[tauri::command]
pub async fn hear_voice(voice: String, text: String) -> Result<tauri::ipc::Response> {
    let text: String = text.chars().take(200).collect();
    let speech = spawn_blocking(move || tts::open(&voice)?(&text)).await??;
    Ok(tauri::ipc::Response::new(speech.wav))
}

/// Windows'un konuşma paketini kurar ve güncel ses listesini döner.
#[tauri::command]
pub async fn install_voice(lang: String) -> Result<Vec<SystemVoice>> {
    spawn_blocking(move || {
        tts::install_voice(&lang)?;
        Ok(tts::voices())
    })
    .await?
}

// ---- Yeniden yapma ve deneme ----------------------------------------------------------

/// Filmi (`script`), sesini (`voice`) ya da oyunu (`game`) yeniden yaptırır.
#[tauri::command]
pub async fn remake(
    app: AppHandle,
    state: Shared<'_>,
    id: String,
    stage: usize,
    piece: Piece,
) -> Result<()> {
    open_place(&state, &id, stage)?;
    jobs::remake(&app, &id, stage, piece)
}

/// Yapay zekânın yazdığı programın kilitli alandaki denemesi bitti. `sheets`: küçük kareler
/// (JPEG, base64).
#[tauri::command]
pub async fn rehearsed(
    state: Shared<'_>,
    id: u64,
    report: Report,
    sheets: Vec<String>,
) -> Result<()> {
    let engine = base64::engine::general_purpose::STANDARD;
    let sheets = sheets.iter().filter_map(|sheet| engine.decode(sheet).ok()).collect();
    state.trials.answer(id, Trial { report, sheets });
    Ok(())
}

/// Sohbetin cevap olarak verebileceği düz metin dosyaları.
const REPLY_FILES: [&str; 5] = ["txt", "md", "json", "js", "html"];
const REPLY_BYTES: u64 = 4 << 20;

// ---- Kullanıcının kendi sohbeti ---------------------------------------------------------

#[tauri::command]
pub async fn chat_asks(state: Shared<'_>) -> Result<Vec<Ask>> {
    Ok(state.desk.asks())
}

/// İsteği panoya koyar. `whole`: sohbet kapatıldıysa baştan anlatan uzun hali.
#[tauri::command]
pub async fn chat_copy(app: AppHandle, state: Shared<'_>, id: u64, whole: bool) -> Result<()> {
    let text = state.desk.text(id, whole)?;
    app.clipboard().write_text(text).map_err(|e| AppError::new(Code::Io, e.to_string()))
}

/// Cevabı alır; `text` yoksa panodan okur. Pano yalnızca kullanıcı yapıştır dediğinde okunur.
#[tauri::command]
pub async fn chat_paste(
    app: AppHandle,
    state: Shared<'_>,
    id: u64,
    text: Option<String>,
) -> Result<()> {
    // Panoda metin yoksa okuma hata verir; bu da boş cevaptır.
    let text = text.unwrap_or_else(|| app.clipboard().read_text().unwrap_or_default());
    state.desk.answer(id, text)
}

#[tauri::command]
pub async fn chat_skip(state: Shared<'_>, id: u64) -> Result<()> {
    state.desk.skip(id)
}

/// Uzun isteği sohbete eklenecek dosya olarak hazırlar, yanına yazılacak cümleyi kopyalar.
#[tauri::command]
pub async fn chat_as_file(app: AppHandle, state: Shared<'_>, id: u64) -> Result<()> {
    let (folder, note) = state.desk.as_file(id)?;
    app.clipboard().write_text(note).map_err(|e| AppError::new(Code::Io, e.to_string()))?;
    show(&app, &folder, false)
}

/// Sohbetin dosya olarak verdiği cevabı alır; `path` yoksa dosyayı sorar. Seçilmediyse `false`.
#[tauri::command]
pub async fn chat_file(app: AppHandle, id: u64, path: Option<PathBuf>) -> Result<bool> {
    spawn_blocking(move || {
        let chosen = path.or_else(|| {
            let dialog = file_dialog(&app)?.add_filter("TXT, MD, JSON, JS", &REPLY_FILES);
            dialog.blocking_pick_file()?.into_path().ok()
        });
        let Some(path) = chosen else { return Ok(false) };
        if std::fs::metadata(&path)?.len() > REPLY_BYTES {
            return Err(AppError::new(Code::FileTooBig, "cevap dosyasi"));
        }
        let text = String::from_utf8_lossy(&std::fs::read(&path)?).into_owned();
        app.state::<State>().desk.answer(id, text).map(|()| true)
    })
    .await?
}

/// Sohbete eklenecek dosyaları klasöründe gösterir.
#[tauri::command]
pub async fn chat_files(app: AppHandle, state: Shared<'_>, id: u64) -> Result<()> {
    match state.desk.folder(id)? {
        Some(folder) => show(&app, &folder, false),
        None => Ok(()),
    }
}

// ---- Dosyalar ve bağlantılar ------------------------------------------------------------

fn lesson_file(state: &State, id: &str, stage: usize, kind: &str) -> Result<PathBuf> {
    let name = match kind {
        "pdf" => Piece::Pdf.file(),
        "video" => video::FILE,
        other => return Err(AppError::invalid(other)),
    };
    let path = state.store.stage_dir(id, stage)?.join(name);
    existing(path).ok_or_else(|| AppError::new(Code::NotFound, kind))
}

/// Windows'un dosya adında kabul etmediği karakterleri ayıklar.
fn file_name(title: &str) -> String {
    let clean: String = title
        .chars()
        .map(|c| if c.is_control() || r#"<>:"/\|?*"#.contains(c) { ' ' } else { c })
        .take(80)
        .collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    clean.trim_end_matches('.').to_string()
}

fn show(app: &AppHandle, path: &Path, reveal: bool) -> Result<()> {
    let opener = app.opener();
    let shown = if reveal {
        opener.reveal_item_in_dir(path)
    } else {
        opener.open_path(path.to_string_lossy(), None::<&str>)
    };
    shown.map_err(|e| AppError::new(Code::Io, e.to_string()))
}

/// `action`: open (varsayılan uygulamada), reveal (klasörde), save (farklı kaydet).
#[tauri::command]
pub async fn lesson_action(
    app: AppHandle,
    state: Shared<'_>,
    id: String,
    stage: usize,
    kind: String,
    action: String,
) -> Result<bool> {
    let path = lesson_file(&state, &id, stage, &kind)?;
    if action != "save" {
        show(&app, &path, action == "reveal")?;
        return Ok(true);
    }
    let journey = state.store.journey(&id)?;
    let extension = path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_string();
    let title = match journey.solo {
        Some(_) => journey.title,
        None => format!("{:02} {}", stage + 1, journey.stages[stage].title),
    };
    let name = format!("{}.{extension}", file_name(&title));
    let target = spawn_blocking(move || {
        let target = file_dialog(&app)?
            .set_file_name(name)
            .add_filter(extension.to_uppercase(), &[extension.as_str()])
            .blocking_save_file()?
            .into_path()
            .ok()?;
        remember_folder(&app, &target);
        Some(target)
    })
    .await?;
    if let Some(target) = &target {
        std::fs::copy(path, target)?;
    }
    Ok(target.is_some())
}

/// Arayüz adres değil ad gönderir; yalnızca buradaki adresler açılabilir.
#[tauri::command]
pub async fn open_link(app: AppHandle, state: Shared<'_>, name: String) -> Result<()> {
    let url = match name.as_str() {
        "github" => GITHUB,
        "repository" => REPOSITORY,
        "anthropic" => "https://platform.claude.com/settings/keys",
        "openai" => "https://platform.openai.com/api-keys",
        "gemini" => "https://aistudio.google.com/api-keys",
        "ollama" => "https://ollama.com/download",
        "speech" => "ms-settings:speech",
        "data" => return show(&app, state.store.root(), false),
        other => return Err(AppError::invalid(other)),
    };
    app.opener().open_url(url, None::<&str>).map_err(|e| AppError::new(Code::Io, e.to_string()))
}

// ---- Güncelleme ---------------------------------------------------------------------------

#[tauri::command]
pub async fn check_update(app: AppHandle) -> Result<Option<updater::UpdateInfo>> {
    updater::check(&app).await
}

#[tauri::command]
pub async fn install_update(app: AppHandle) -> Result<()> {
    updater::install(&app).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exported_names_are_valid_on_windows() {
        assert_eq!(file_name("01 Ne: \"A/B\"?  Işık."), "01 Ne A B Işık");
        assert_eq!(file_name("第一课：光"), "第一课：光");
        assert!(file_name(&"x".repeat(300)).len() <= 80);
    }

    #[test]
    fn only_web_addresses_are_accepted_as_servers() {
        assert_eq!(check_url(" http://localhost:1234/v1/ ").unwrap(), "http://localhost:1234/v1");
        assert_eq!(check_url("").unwrap(), "");
        assert!(check_url("file:///c:/x").is_err());
        assert!(check_url("localhost:1234").is_err());
    }
}
