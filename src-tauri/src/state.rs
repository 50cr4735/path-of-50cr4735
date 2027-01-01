//! Çalışma sırasındaki ortak durum ve yapay zeka istemcisinin kurulması.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

use crate::ai::Client;
use crate::ai::chat::Desk;
use crate::error::{AppError, Code, Result};
use crate::model::{ProviderId, Role, Settings};
use crate::quiz::QuizSession;
use crate::rehearsal::Trials;
use crate::secrets;
use crate::store::Store;
use crate::video::Upload;

/// Bir basamağın ayrı ayrı hazırlanan parçaları.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Piece {
    Notes,
    Pdf,
    Script,
    Voice,
    Game,
    Quiz,
}

impl Piece {
    pub const ALL: [Piece; 6] =
        [Piece::Notes, Piece::Pdf, Piece::Script, Piece::Voice, Piece::Game, Piece::Quiz];

    /// Parça hazır olduğunda diskte bulunan dosya.
    pub fn file(self) -> &'static str {
        match self {
            Piece::Notes => "notes.json",
            Piece::Pdf => "lesson.pdf",
            Piece::Script => "script.json",
            Piece::Voice => "voice.json",
            Piece::Game => "game.json",
            Piece::Quiz => "quiz.json",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Status {
    Missing,
    Working { step: Step },
    Ready,
    Failed { error: AppError },
}

/// Hazırlanan parçanın o anki adımı; uzun süren film ve oyunda ekranda yazar.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Step {
    Making,
    /// Program yazılıyor, deneniyor, kusurları gideriliyor.
    Writing,
    Trying,
    Polishing,
}

type Place = (String, usize);

pub struct State {
    pub store: Store,
    /// Şu an hazırlanan basamaklar.
    preparing: Mutex<HashSet<Place>>,
    /// Hazır olmayan parçaların durumu; hazır olanlar diskten anlaşılır.
    pieces: Mutex<HashMap<(Place, Piece), Status>>,
    pub quiz: Mutex<Option<QuizSession>>,
    pub upload: Mutex<Option<Upload>>,
    pub creating: tokio::sync::Mutex<()>,
    pub cancel_creating: tokio::sync::Notify,
    /// Arayüzde denenmekte olan programlar.
    pub trials: Trials,
    /// Kullanıcının kendi sohbetinden cevabı beklenen istekler.
    pub desk: Arc<Desk>,
    /// Dosya pencerelerinde en son kullanılan klasör.
    pub folder: Mutex<Option<PathBuf>>,
    /// Çift tıklanarak açılan ve henüz alınmamış ders dosyası.
    pub opened: Mutex<Option<PathBuf>>,
    /// En son dışa aktarılan dosya.
    pub exported: Mutex<Option<PathBuf>>,
}

/// Bir iş parçacığı paniklese bile uygulama kilitli kalmasın.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl State {
    pub fn new(store: Store) -> Self {
        Self {
            desk: Arc::new(Desk::new(store.root().join("chat"))),
            store,
            preparing: Default::default(),
            pieces: Default::default(),
            quiz: Default::default(),
            upload: Default::default(),
            creating: Default::default(),
            cancel_creating: Default::default(),
            trials: Default::default(),
            folder: Default::default(),
            opened: Default::default(),
            exported: Default::default(),
        }
    }

    pub fn settings(&self) -> Settings {
        self.store.settings().unwrap_or_default()
    }

    pub fn role(&self) -> Role {
        self.store.profile().unwrap_or_default().role
    }

    /// Basamağı hazırlama işini üstlenir ve eski hatalarını unutur; zaten hazırlanıyorsa `false`.
    pub fn claim(&self, id: &str, stage: usize) -> bool {
        let place = (id.to_string(), stage);
        let mine = lock(&self.preparing).insert(place.clone());
        if mine {
            lock(&self.pieces).retain(|(other, _), _| *other != place);
        }
        mine
    }

    pub fn release(&self, id: &str, stage: usize) {
        lock(&self.preparing).remove(&(id.to_string(), stage));
    }

    pub fn is_preparing(&self, id: &str) -> bool {
        lock(&self.preparing).iter().any(|(journey, _)| journey == id)
    }

    pub fn set_status(&self, id: &str, stage: usize, piece: Piece, status: Status) {
        lock(&self.pieces).insert(((id.to_string(), stage), piece), status);
    }

    pub fn status(&self, id: &str, stage: usize, piece: Piece) -> Status {
        let ready =
            self.store.stage_dir(id, stage).is_ok_and(|dir| dir.join(piece.file()).is_file());
        match lock(&self.pieces).get(&((id.to_string(), stage), piece)).cloned() {
            // Yeniden yapılan parçanın eskisi, yenisi bitene kadar diskte durur.
            Some(status @ Status::Working { .. }) => status,
            _ if ready => Status::Ready,
            Some(Status::Ready) | None => Status::Missing,
            Some(status) => status,
        }
    }

    /// Seçili sağlayıcının istemcisi; anahtar ya da model eksikse hata.
    pub fn client(&self) -> Result<Client> {
        if self.role() == Role::Student {
            return Err(AppError::new(Code::NotInFile, "ogrenci modu"));
        }
        let settings = self.settings();
        let mut client = client(&settings, settings.provider, settings.model(), None)?;
        client.desk = self.desk.clone();
        client.ready()?;
        Ok(client)
    }

    /// Gemini anahtarı varsa ses için kullanılacak istemci.
    pub fn voice_client(&self) -> Option<Client> {
        let settings = self.settings();
        let model = crate::ai::default_model(ProviderId::Gemini).to_string();
        let client = client(&settings, ProviderId::Gemini, model, None).ok()?;
        client.ready().ok()?;
        Some(client)
    }
}

/// `key`: henüz kaydedilmemiş anahtarı denemek için.
pub fn client(
    settings: &Settings,
    provider: ProviderId,
    model: String,
    key: Option<String>,
) -> Result<Client> {
    let key = match key {
        Some(key) => key,
        None if matches!(provider, ProviderId::Ollama | ProviderId::Demo | ProviderId::Chat) => {
            String::new()
        }
        None => secrets::get(provider)?.unwrap_or_default(),
    };
    let base_url = match provider {
        ProviderId::Ollama => settings.ollama_url.clone(),
        ProviderId::Compatible => settings.compatible_url.clone(),
        // Geliştirme sürümünde sahte sunucuyla deneme yapılabilsin diye.
        #[cfg(debug_assertions)]
        _ => std::env::var("POS_TEST_API").unwrap_or_default(),
        #[cfg(not(debug_assertions))]
        _ => String::new(),
    };
    Client::new(provider, model, key, base_url)
}
