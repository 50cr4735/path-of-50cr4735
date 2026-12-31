//! Çalışma sırasındaki ortak durum ve yapay zeka istemcisinin kurulması.

use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use serde::Serialize;

use crate::ai::Client;
use crate::error::{AppError, Result};
use crate::model::{ProviderId, Settings};
use crate::quiz::QuizSession;
use crate::secrets;
use crate::store::Store;
use crate::video::Upload;

/// Bir basamağın ayrı ayrı hazırlanan parçaları.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Piece {
    Notes,
    Pdf,
    Script,
    Voice,
    Quiz,
}

impl Piece {
    pub const ALL: [Piece; 5] =
        [Piece::Notes, Piece::Pdf, Piece::Script, Piece::Voice, Piece::Quiz];

    /// Parça hazır olduğunda diskte bulunan dosya.
    pub fn file(self) -> &'static str {
        match self {
            Piece::Notes => "notes.json",
            Piece::Pdf => "lesson.pdf",
            Piece::Script => "script.json",
            Piece::Voice => "voice.json",
            Piece::Quiz => "quiz.json",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "state", rename_all = "lowercase")]
pub enum Status {
    Missing,
    Working,
    Ready,
    Failed { error: AppError },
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
    /// Dosya pencerelerinde en son kullanılan klasör.
    pub folder: Mutex<Option<PathBuf>>,
}

/// Bir iş parçacığı paniklese bile uygulama kilitli kalmasın.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl State {
    pub fn new(store: Store) -> Self {
        Self {
            store,
            preparing: Default::default(),
            pieces: Default::default(),
            quiz: Default::default(),
            upload: Default::default(),
            creating: Default::default(),
            cancel_creating: Default::default(),
            folder: Default::default(),
        }
    }

    pub fn settings(&self) -> Settings {
        self.store.settings().unwrap_or_default()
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
        if ready {
            return Status::Ready;
        }
        match lock(&self.pieces).get(&((id.to_string(), stage), piece)) {
            Some(Status::Ready) | None => Status::Missing,
            Some(status) => status.clone(),
        }
    }

    /// Seçili sağlayıcının istemcisi; anahtar ya da model eksikse hata.
    pub fn client(&self) -> Result<Client> {
        let settings = self.settings();
        let client = client(&settings, settings.provider, settings.model(), None)?;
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
        None if matches!(provider, ProviderId::Ollama | ProviderId::Demo) => String::new(),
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
