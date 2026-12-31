//! Güncelleme: GitHub sürümlerindeki `latest.json` okunur, indirilen kurulum dosyası
//! uygulamaya gömülü açık anahtarla doğrulanmadan çalıştırılmaz.

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::{Error, Update, UpdaterExt};

use crate::error::{AppError, Code, Result};

#[derive(Debug, Serialize)]
pub struct UpdateInfo {
    pub version: String,
    pub current: String,
    pub notes: String,
}

#[derive(Clone, Serialize)]
struct Progress {
    received: u64,
    total: Option<u64>,
}

fn failed(error: Error) -> AppError {
    let code = match &error {
        Error::ReleaseNotFound | Error::TargetNotFound(_) | Error::TargetsNotFound(_) => {
            Code::NoRelease
        }
        Error::Reqwest(_) | Error::Network(_) => Code::Network,
        _ => Code::Update,
    };
    AppError::new(code, error.to_string())
}

async fn find(app: &AppHandle) -> Result<Option<Update>> {
    app.updater().map_err(failed)?.check().await.map_err(failed)
}

pub async fn check(app: &AppHandle) -> Result<Option<UpdateInfo>> {
    Ok(find(app).await?.map(|update| UpdateInfo {
        version: update.version,
        current: update.current_version,
        notes: update.body.unwrap_or_default(),
    }))
}

/// İndirir, imzayı doğrular, kurar ve uygulamayı yeni sürümle yeniden açar.
pub async fn install(app: &AppHandle) -> Result<()> {
    let update = find(app).await?.ok_or_else(|| AppError::new(Code::NoRelease, "guncel"))?;
    let mut received = 0;
    update
        .download_and_install(
            |chunk, total| {
                received += chunk as u64;
                let _ = app.emit("update", Progress { received, total });
            },
            || {},
        )
        .await
        .map_err(failed)?;
    app.restart()
}
