//! Arayüze taşınan tek hata türü. `code` çevrilir, `detail` teknik ayrıntıdır.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    Io,
    NotFound,
    Invalid,
    NoKey,
    Auth,
    Quota,
    RateLimit,
    Overloaded,
    Network,
    Timeout,
    ModelMissing,
    Refused,
    Truncated,
    BadOutput,
    Provider,
    UnsupportedFile,
    FileTooBig,
    NoVoice,
    Update,
    NoRelease,
    Busy,
    Locked,
    Secret,
    Closed,
    /// Ders, alınan dosyada yok ve bu cihazda hazırlanamaz.
    NotInFile,
    BadCourse,
    NewerFile,
}

#[derive(Debug, Clone, Serialize, Deserialize, thiserror::Error)]
#[error("{code:?}: {detail}")]
pub struct AppError {
    pub code: Code,
    pub detail: String,
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn new(code: Code, detail: impl Into<String>) -> Self {
        Self { code, detail: detail.into() }
    }

    pub fn invalid(detail: impl Into<String>) -> Self {
        Self::new(Code::Invalid, detail)
    }

    /// Aynı isteği yeniden göndermenin sonuç verebileceği hatalar.
    pub fn is_transient(&self) -> bool {
        matches!(self.code, Code::RateLimit | Code::Overloaded | Code::Network | Code::Timeout)
    }
}

impl From<std::io::Error> for AppError {
    fn from(error: std::io::Error) -> Self {
        let code =
            if error.kind() == std::io::ErrorKind::NotFound { Code::NotFound } else { Code::Io };
        Self::new(code, error.to_string())
    }
}

impl From<serde_json::Error> for AppError {
    fn from(error: serde_json::Error) -> Self {
        Self::new(Code::Io, error.to_string())
    }
}

impl From<tauri::Error> for AppError {
    fn from(error: tauri::Error) -> Self {
        Self::new(Code::Io, error.to_string())
    }
}

impl From<tokio::task::JoinError> for AppError {
    fn from(error: tokio::task::JoinError) -> Self {
        Self::new(Code::Io, error.to_string())
    }
}
