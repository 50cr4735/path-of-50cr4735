//! Uygulamanın veri modeli: profil, ayarlar, yolculuk, basamak ve ders içeriği.
//!
//! Alanların çoğunda `serde(default)` var: eski sürümün kaydettiği dosyalar ve
//! küçük modellerin eksik bıraktığı alanlar okunurken uygulama çökmesin diye.

use serde::{Deserialize, Serialize};

use crate::state::Piece;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Lang {
    #[default]
    En,
    Tr,
    De,
    Ru,
    Zh,
}

impl Lang {
    /// İstemlerde kullanılan ad.
    pub fn prompt_name(self) -> &'static str {
        match self {
            Lang::En => "English",
            Lang::Tr => "Turkish",
            Lang::De => "German",
            Lang::Ru => "Russian",
            Lang::Zh => "Simplified Chinese",
        }
    }

    pub fn bcp47(self) -> &'static str {
        match self {
            Lang::En => "en-US",
            Lang::Tr => "tr-TR",
            Lang::De => "de-DE",
            Lang::Ru => "ru-RU",
            Lang::Zh => "zh-CN",
        }
    }

    pub fn code(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::Tr => "tr",
            Lang::De => "de",
            Lang::Ru => "ru",
            Lang::Zh => "zh",
        }
    }

    pub fn from_locale(tag: &str) -> Lang {
        match tag.get(..2).map(str::to_ascii_lowercase).as_deref() {
            Some("tr") => Lang::Tr,
            Some("de") => Lang::De,
            Some("ru") => Lang::Ru,
            Some("zh") => Lang::Zh,
            _ => Lang::En,
        }
    }

    /// Seslendirme yoksa altyazının ekranda kalma süresini hesaplamak için
    /// saniyede rahat okunan karakter sayısı.
    pub fn reading_speed(self) -> f64 {
        match self {
            Lang::Zh => 4.6,
            _ => 14.5,
        }
    }
}

/// Uygulamanın nasıl kullanıldığı; açılışta seçilir.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    /// Kendisi için ders hazırlatır.
    #[default]
    Normal,
    /// Öğrencileri için ders hazırlatır ve dosya olarak paylaşır.
    Teacher,
    /// Hazır ders dosyalarını açar; yapay zeka kullanmaz.
    Student,
}

/// Öğretmenin derslerini hazırlattığı öğrenciler.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Audience {
    /// preschool, primary, middle, high, university, adult, mixed
    pub level: String,
    pub age_from: Option<u8>,
    pub age_to: Option<u8>,
    /// Sınıf ya da grup, öğretmenin sözleriyle.
    pub group: String,
    pub interests: String,
    /// Dersler hazırlanırken gözetilecekler.
    pub needs: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Profile {
    pub role: Role,
    pub first_name: String,
    pub last_name: String,
    pub age: Option<u8>,
    /// none, primary, middle, high, bachelor, master, doctorate, other
    pub education: String,
    /// Meslek; öğretmende verdiği ders.
    pub occupation: String,
    pub interests: String,
    /// Yalnızca öğretmene sorulur; mod değişince silinmez.
    pub audience: Audience,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize, Hash)]
#[serde(rename_all = "lowercase")]
pub enum ProviderId {
    /// Kullanıcının kendi sohbeti: istek ve cevap panoyla taşınır, anahtar yoktur.
    Chat,
    #[default]
    Anthropic,
    Openai,
    Gemini,
    Ollama,
    Compatible,
    Demo,
}

impl ProviderId {
    pub const ALL: [ProviderId; 7] = [
        ProviderId::Chat,
        ProviderId::Anthropic,
        ProviderId::Openai,
        ProviderId::Gemini,
        ProviderId::Ollama,
        ProviderId::Compatible,
        ProviderId::Demo,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            ProviderId::Chat => "chat",
            ProviderId::Anthropic => "anthropic",
            ProviderId::Openai => "openai",
            ProviderId::Gemini => "gemini",
            ProviderId::Ollama => "ollama",
            ProviderId::Compatible => "compatible",
            ProviderId::Demo => "demo",
        }
    }

    pub fn needs_key(self) -> bool {
        matches!(self, ProviderId::Anthropic | ProviderId::Openai | ProviderId::Gemini)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VoiceEngine {
    /// Bilgisayarda dile uygun ses varsa onu, yoksa Gemini anahtarı varsa onu kullan.
    #[default]
    Auto,
    System,
    Gemini,
    Off,
}

/// Videoların ve oyunların çizim ayrıntısı; `ui/js/lab/grade.js` içindeki basamaklar.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Graphics {
    Simple,
    #[default]
    Standard,
    Advanced,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub language: Lang,
    /// Dil kullanıcı tarafından seçildi mi, yoksa sistemden mi geldi?
    pub language_chosen: bool,
    pub provider: ProviderId,
    /// Sağlayıcı değişince son seçilen model kaybolmasın diye ayrı ayrı tutulur.
    pub models: std::collections::BTreeMap<String, String>,
    pub ollama_url: String,
    pub compatible_url: String,
    pub voice_engine: VoiceEngine,
    pub system_voice: String,
    pub gemini_voice: String,
    pub sfx_volume: f32,
    pub music_volume: f32,
    pub video_volume: f32,
    pub graphics: Graphics,
    pub reduced_motion: bool,
    /// Windows'ta animasyonlar kapalıyken gösterilen soru yanıtlandı mı?
    pub motion_chosen: bool,
    /// Film ve oyun her ders için baştan mı yazılsın? Seçilmediyse sağlayıcıya göre belirlenir.
    pub animated: Option<bool>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            language: Lang::En,
            language_chosen: false,
            // Anahtarı ve parası olmayan da başlayabilsin.
            provider: ProviderId::Chat,
            models: Default::default(),
            ollama_url: "http://localhost:11434".into(),
            compatible_url: String::new(),
            voice_engine: VoiceEngine::Auto,
            system_voice: String::new(),
            gemini_voice: "Charon".into(),
            sfx_volume: 0.7,
            music_volume: 0.35,
            video_volume: 1.0,
            graphics: Graphics::Standard,
            reduced_motion: false,
            motion_chosen: false,
            animated: None,
        }
    }
}

impl Settings {
    /// Kullanıcının bilgisayarındaki küçük modeller bunu çoğunlukla başaramaz ve uzun sürer.
    pub fn animates(&self) -> bool {
        self.animated.unwrap_or(self.provider != ProviderId::Ollama)
    }

    pub fn model(&self) -> String {
        self.models
            .get(self.provider.as_str())
            .filter(|model| !model.trim().is_empty())
            .cloned()
            .unwrap_or_else(|| crate::ai::default_model(self.provider).to_string())
    }
}

/// Düzey ölçeği: 0 sıfır, 1 başlangıç, 2 temel, 3 orta, 4 ileri, 5 uzman.
pub const MAX_LEVEL: u8 = 5;

pub fn level_name(level: u8) -> &'static str {
    match level {
        0 => "complete zero (has never touched the subject)",
        1 => "beginner",
        2 => "elementary",
        3 => "intermediate",
        4 => "advanced",
        _ => "expert",
    }
}

/// Yüklenen belgelere ne kadar bağlı kalınacağı.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SourceMode {
    /// Belge temel alınır, belgede olmayan ilgili bilgiler de eklenebilir.
    #[default]
    Reference,
    /// Yalnızca belgedeki bilgiler, ama hepsi öğretilir.
    Strict,
}

#[derive(Debug, Clone, Deserialize)]
pub struct JourneyRequest {
    pub topic: String,
    #[serde(default)]
    pub goal: String,
    #[serde(default)]
    pub files: Vec<std::path::PathBuf>,
    #[serde(default)]
    pub source_mode: SourceMode,
    pub from_level: u8,
    pub to_level: u8,
    pub days: u32,
    pub minutes_per_day: u32,
    /// Öğretmen hazırlıyorsa profildeki sınıf; arayüzden gelmez.
    #[serde(skip)]
    pub audience: Option<Audience>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FileKind {
    Image,
    Pdf,
    Text,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Attachment {
    pub id: String,
    pub name: String,
    pub kind: FileKind,
    pub mime: String,
    pub bytes: u64,
    /// Belgeden çıkarılan metnin karakter sayısı (görsellerde 0).
    #[serde(default)]
    pub chars: usize,
    /// PDF sayfa sayısı; bilinmiyorsa 0.
    #[serde(default)]
    pub pages: u32,
}

/// Yolculuk olmadan, tek bir konu hakkında yapılan parça.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Make {
    Video,
    Game,
    Pdf,
}

/// Uzunluk ve ayrıntı için üç kademe.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Amount {
    Low,
    #[default]
    Medium,
    High,
}

/// Parçanın türüne özel seçim: videoda anlatım, oyunda zorluk, PDF'te belgenin türü.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Style {
    Lesson,
    Story,
    Questions,
    /// Gerçekçi sahnelerde geçen kısa film.
    Cinema,
    Easy,
    Medium,
    Hard,
    Notes,
    Summary,
    Worksheet,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Solo {
    pub kind: Make,
    pub size: Amount,
    pub detail: Amount,
    pub style: Style,
}

impl Solo {
    /// Seçim bu tür için mi?
    pub fn fits(&self) -> bool {
        use Style::*;
        match self.kind {
            Make::Video => matches!(self.style, Lesson | Story | Questions | Cinema),
            Make::Game => matches!(self.style, Easy | Medium | Hard),
            Make::Pdf => matches!(self.style, Notes | Summary | Worksheet),
        }
    }

    /// Yapılması gereken parçalar. Not her şeyin dayanağıdır.
    pub fn pieces(&self) -> &'static [Piece] {
        match self.kind {
            Make::Video => &[Piece::Notes, Piece::Script, Piece::Voice],
            Make::Game => &[Piece::Notes, Piece::Game],
            Make::Pdf => &[Piece::Notes, Piece::Pdf],
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct SoloRequest {
    pub topic: String,
    #[serde(default)]
    pub goal: String,
    #[serde(default)]
    pub files: Vec<std::path::PathBuf>,
    #[serde(default)]
    pub source_mode: SourceMode,
    /// Konunun şimdiden ne kadar bilindiği.
    pub level: u8,
    pub solo: Solo,
}

/// Ders videosu ile ders notunun şu anki görünümü. Çizimler değişince bir artırılır.
pub const LOOK: u32 = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Journey {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub tagline: String,
    pub topic: String,
    #[serde(default)]
    pub goal: String,
    pub language: Lang,
    pub from_level: u8,
    pub to_level: u8,
    pub days: u32,
    pub minutes_per_day: u32,
    pub created_at: String,
    #[serde(default)]
    pub attachments: Vec<Attachment>,
    #[serde(default)]
    pub source_mode: SourceMode,
    #[serde(default)]
    pub units: Vec<Unit>,
    pub stages: Vec<Stage>,
    #[serde(default)]
    pub xp: u32,
    #[serde(default)]
    pub completed_at: Option<String>,
    /// Derslerin hangi görünümle çizildiği; geride kalanlar yeniden çizilir (bkz. store.rs).
    #[serde(default)]
    pub look: u32,
    /// Öğretmenin bu yolculuğu hazırlattığı öğrenciler.
    #[serde(default)]
    pub audience: Option<Audience>,
    /// Basamaklar ve bölümler sırayla yapılmadan açılabilir: öğretmen derslerine göz atar.
    #[serde(default)]
    pub open: bool,
    /// Dosyadan alındıysa yolculuğun ilk hazırlandığı cihazdaki kimliği.
    #[serde(default)]
    pub origin: Option<String>,
    /// Yolculuk değil, tek basamaklı bir kayıt: bir konu hakkında yalnızca bu parça.
    #[serde(default)]
    pub solo: Option<Solo>,
}

impl Journey {
    /// Her basamakta hazırlanan parçalar.
    pub fn pieces(&self) -> &'static [Piece] {
        self.solo.as_ref().map_or(&Piece::ALL, Solo::pieces)
    }

    /// İlk basamak hep açıktır; sonrakiler bir önceki tamamlanınca açılır.
    pub fn unlocked(&self, stage: usize) -> bool {
        self.open
            || stage == 0
            || self.stages.get(stage - 1).is_some_and(|s| s.progress.completed_at.is_some())
    }

    /// Eksik dersleri yalnızca ilk hazırlayan tamamlayabilir: bağlı kalınacak kaynak dosyayla gelmez.
    pub fn sealed(&self) -> bool {
        self.origin.is_some() && self.source_mode == SourceMode::Strict
    }

    pub fn done(&self) -> usize {
        self.stages.iter().filter(|stage| stage.progress.completed_at.is_some()).count()
    }

    /// Oyun bölümü 0.2.0 ile geldi: quizi daha önce geçilmiş basamaklarda oynanmış sayılır.
    pub fn upgraded(mut self) -> Self {
        for stage in &mut self.stages {
            let progress = &mut stage.progress;
            progress.game_done |= progress.quiz_done || progress.completed_at.is_some();
        }
        self
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Unit {
    pub title: String,
    pub goal: String,
    pub first_stage: usize,
    pub stage_count: usize,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Stage {
    pub title: String,
    pub summary: String,
    pub objectives: Vec<String>,
    pub task_idea: String,
    /// Kullanıcının belgelerinden bu basamağa düşen bilgiler.
    pub source_notes: String,
    /// Yalnızca kaynağa bağlı yolculukta: bu basamağın öğrettiği kaynak bölümleri (0'dan başlar).
    pub sources: Vec<usize>,
    pub day_start: u32,
    pub day_end: u32,
    pub progress: StageProgress,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct StageProgress {
    pub video_done: bool,
    pub notes_done: bool,
    pub game_done: bool,
    pub quiz_done: bool,
    pub quiz_attempts: u32,
    /// İlk denemede doğru yanıt yüzdesi (en iyi deneme).
    pub quiz_best: u8,
    pub task_done: bool,
    pub task_attempts: Vec<TaskAttempt>,
    pub completed_at: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct TaskAttempt {
    pub at: String,
    pub text: String,
    pub files: Vec<String>,
    pub verdict: Verdict,
}

/// Üst üste kaç gün çalışıldığı.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Activity {
    pub last_day: Option<chrono::NaiveDate>,
    pub streak: u32,
}

impl Activity {
    /// Bugün bir şey tamamlandıktan sonraki hali.
    pub fn after(self, today: chrono::NaiveDate) -> Activity {
        let streak = match self.last_day.map(|last| (today - last).num_days()) {
            Some(0) => self.streak.max(1),
            Some(1) => self.streak + 1,
            _ => 1,
        };
        Activity { last_day: Some(today), streak }
    }

    /// Seri dün ya da bugün sürdüyse geçerlidir.
    pub fn streak_on(self, today: chrono::NaiveDate) -> u32 {
        match self.last_day.map(|last| (today - last).num_days()) {
            Some(0 | 1) => self.streak,
            _ => 0,
        }
    }
}

/// Modelin son görev için verdiği karar.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Verdict {
    pub approved: bool,
    pub score: u8,
    pub headline: String,
    pub feedback: String,
    pub criteria: Vec<CriterionResult>,
    pub next_steps: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct CriterionResult {
    pub criterion: String,
    pub met: bool,
    pub comment: String,
}

// ---- Basamak içeriği ----------------------------------------------------

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Notes {
    pub title: String,
    pub lead: String,
    pub sections: Vec<Section>,
    pub glossary: Vec<Term>,
    pub recap: Vec<String>,
    pub practice: Vec<String>,
    /// Alıştırmaların cevapları; yalnızca çalışma kâğıdında.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub answers: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Section {
    pub heading: String,
    pub body: String,
    pub example: String,
    pub tip: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Term {
    pub term: String,
    pub meaning: String,
    /// term, word (yabancı söz), formula ya da name (kişi, yer, tarih); eski derslerde boştur.
    #[serde(skip_serializing_if = "String::is_empty")]
    pub kind: String,
}

/// Ders notunun görselleri; neyin çizilebileceğini `pictures.rs` denetler.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Pictures {
    /// Kapaktaki çizim (SVG).
    pub cover: String,
    #[serde(deserialize_with = "readable")]
    pub visuals: Vec<Visual>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Visual {
    /// Ait olduğu bölüm, 1'den başlar.
    pub section: usize,
    pub kind: String,
    pub caption: String,
    /// Grafikteki sayıların birimi.
    pub unit: String,
    pub items: Vec<Mark>,
    pub svg: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Mark {
    /// Emoji.
    pub icon: String,
    pub label: String,
    pub text: String,
    #[serde(deserialize_with = "number")]
    pub value: f64,
}

/// Okunabilen görseller: birinin bozuk yazılması ötekileri düşürmez.
fn readable<'de, D: serde::Deserializer<'de>>(source: D) -> Result<Vec<Visual>, D::Error> {
    let list = Vec::<serde_json::Value>::deserialize(source)?;
    Ok(list.into_iter().filter_map(|one| serde_json::from_value(one).ok()).collect())
}

/// Sohbetten gelen cevapta sayı bazen tırnak içinde ya da boştur.
fn number<'de, D: serde::Deserializer<'de>>(source: D) -> Result<f64, D::Error> {
    let value = serde_json::Value::deserialize(source)?;
    let text = || value.as_str()?.trim().replace(',', ".").parse().ok();
    Ok(value.as_f64().or_else(text).unwrap_or(0.0))
}

/// Quizden önceki mini oyunların içeriği; kuralları `game.rs` denetler.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Game {
    /// Sinyal avı: yakalanacakların kuralı, kurala uyanlar ve uymayanlar.
    pub rule: String,
    pub hits: Vec<String>,
    pub misses: Vec<String>,
    /// Bellek matrisi: terim ve anlamı.
    pub pairs: Vec<Term>,
    /// Şifre çözücü: harfleri dizilecek sözcük ve ipucu.
    pub words: Vec<Word>,
    /// Konuya özel oyun; yazılamadıysa yalnızca yukarıdakiler oynanır.
    pub lab: Option<Lab>,
}

/// Yapay zekânın bu ders için yazdığı oyun. Kod yalnızca arayüzün kilitli alanında çalışır.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Lab {
    pub title: String,
    pub intro: String,
    pub code: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Word {
    pub word: String,
    pub hint: String,
}

/// Dersin filmi: ya yapay zekânın bu ders için yazdığı program ya da hazır sahneler.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Script {
    pub scenes: Vec<Scene>,
    /// Canlandırma kodu; yalnızca arayüzün kilitli alanında çalışır. Boşsa `scenes` çizilir.
    pub program: String,
    /// Programın sırayla anlattığı cümleler.
    pub lines: Vec<String>,
    /// Anlatımın başka dilde söylenen sözleri.
    pub foreign: Vec<Foreign>,
    /// Canlandırma istendi ama çalışan bir program çıkmadı.
    pub fell_back: bool,
}

/// Anlatımda başka dilde söylenen söz; o dilin sesiyle okunur.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Foreign {
    /// Kaçıncı metinde (sıfırdan) ve o metnin neresinde (UTF-16).
    pub line: usize,
    pub from: u32,
    pub to: u32,
    /// BCP 47 etiketi, ör. `en` ya da `en-GB`.
    pub lang: String,
}

impl Script {
    /// Seslendirilecek metinler, sırasıyla.
    pub fn spoken(&self) -> Vec<&str> {
        if self.program.is_empty() {
            self.scenes.iter().map(|scene| scene.narration.as_str()).collect()
        } else {
            self.lines.iter().map(String::as_str).collect()
        }
    }

    /// Dersin dili dışında geçen dillerin etiketleri, her biri bir kez.
    pub fn guests(&self, own: Lang) -> Vec<&str> {
        let mut tags: Vec<&str> = self.foreign.iter().map(|one| one.lang.as_str()).collect();
        tags.retain(|tag| !crate::tts::same_language(tag, own.code()));
        tags.sort_unstable();
        tags.dedup();
        tags
    }
}

/// Ders videosunun bir sahnesi. Kullanılmayan alanlar boş gelir.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Scene {
    /// title, points, definition, compare, steps, code, formula, chart,
    /// diagram, example, recap
    pub kind: String,
    pub heading: String,
    pub narration: String,
    pub body: String,
    pub note: String,
    pub items: Vec<String>,
    pub left_title: String,
    pub left_items: Vec<String>,
    pub right_title: String,
    pub right_items: Vec<String>,
    pub labels: Vec<String>,
    pub values: Vec<f64>,
    pub unit: String,
    pub links: Vec<Link>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Link {
    pub from: String,
    pub to: String,
    pub label: String,
}

/// Dersin seslendirmesi: her metin için dosya, süre ve sözcük zamanları.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Voice {
    /// system, gemini, off
    pub engine: String,
    pub voice: String,
    pub clips: Vec<Clip>,
    /// Derste geçen ama bilgisayarda sesi olmayan, kurulabilecek diller.
    pub missing: Vec<String>,
    /// Seslendirme denenip başarılamadıysa nedeni.
    pub problem: Option<crate::error::AppError>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Clip {
    /// Basamak klasörüne göre yol; seslendirme yoksa boş.
    pub file: String,
    pub seconds: f64,
    pub words: Vec<WordCue>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct WordCue {
    pub start: f64,
    /// Seslendirme metnindeki UTF-16 konumu (JavaScript dizinleriyle aynı).
    pub from: u32,
    pub to: u32,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Task {
    pub title: String,
    pub brief: String,
    pub steps: Vec<String>,
    /// text, file, image, any
    pub deliverable: String,
    pub criteria: Vec<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn streaks_grow_daily_and_break_after_a_missed_day() {
        let day = |d| chrono::NaiveDate::from_ymd_opt(2026, 3, d).unwrap();
        let mut activity = Activity::default();
        assert_eq!(activity.streak_on(day(1)), 0);
        activity = activity.after(day(1)).after(day(1)).after(day(2));
        assert_eq!(activity.streak, 2);
        assert_eq!(activity.streak_on(day(3)), 2, "bugun henuz calisilmadi, seri suruyor");
        assert_eq!(activity.streak_on(day(4)), 0);
        assert_eq!(activity.after(day(5)).streak, 1);
    }

    #[test]
    fn journeys_from_before_the_game_part_keep_their_place() {
        let journey: Journey = serde_json::from_str(
            r#"{"id":"j","title":"T","topic":"K","language":"tr","from_level":0,"to_level":2,
                "days":7,"minutes_per_day":30,"created_at":"","stages":[
                {"progress":{"video_done":true,"notes_done":true,"quiz_done":true}},
                {"progress":{"video_done":true,"notes_done":true}}]}"#,
        )
        .unwrap();
        assert_eq!(journey.source_mode, SourceMode::Reference);
        let played: Vec<_> =
            journey.upgraded().stages.iter().map(|stage| stage.progress.game_done).collect();
        assert_eq!(played, [true, false], "gecilmis quiz yeniden kilitlenmemeli");
    }

    #[test]
    fn settings_from_older_versions_still_load() {
        let settings: Settings =
            serde_json::from_str(r#"{"language":"tr","provider":"anthropic"}"#).unwrap();
        assert_eq!(settings.language, Lang::Tr);
        assert_eq!(settings.model(), "claude-opus-5-6");
        assert_eq!(settings.ollama_url, "http://localhost:11434");
    }
}
