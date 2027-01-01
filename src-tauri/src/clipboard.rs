//! Sohbetten kopyalanan cevabın kendiliğinden alınması.
//!
//! Pano yalnızca kullanıcı bir isteği sohbetine götürdükten sonra, o isteğin cevabı gelene kadar
//! izlenir. Cevaba benzemeyen metinler saklanmaz ve kullanılmaz.

use std::time::Duration;

use tauri::{AppHandle, Manager, UserAttentionType};
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::state::State;

const EVERY: Duration = Duration::from_millis(600);
/// Başka bir program panoyu tutuyorsa kaç kez daha bakılır.
const MISSES: u32 = 4;

/// Panodaki içerik her değiştiğinde artan sayı; içeriği okumadan değişikliği gösterir.
#[cfg(windows)]
fn sequence() -> u32 {
    unsafe { windows::Win32::System::DataExchange::GetClipboardSequenceNumber() }
}

/// Öbür sistemlerde izlenmez, cevap düğmeyle alınır.
#[cfg(not(windows))]
fn sequence() -> u32 {
    0
}

pub fn watch(app: &AppHandle, id: u64) {
    let (app, turn) = (app.clone(), app.state::<State>().desk.watch());
    let (mut seen, mut misses) = (sequence(), 0);
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(EVERY).await;
            let desk = &app.state::<State>().desk;
            if !desk.watching(id, turn) {
                return;
            }
            let now = sequence();
            if now == seen {
                continue;
            }
            let Ok(text) = app.clipboard().read_text() else {
                // Panoda resim ya da dosya olabilir; o zaman beklenmez.
                misses += 1;
                if misses > MISSES {
                    (seen, misses) = (now, 0);
                }
                continue;
            };
            (seen, misses) = (now, 0);
            if desk.recognises(id, &text) && desk.answer(id, text).is_ok() {
                // Kullanıcı tarayıcıda; görev çubuğundaki simge cevabın alındığını belli eder.
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.request_user_attention(Some(UserAttentionType::Informational));
                }
            }
        }
    });
}
