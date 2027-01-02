//! Path of 50cr4735: kişiye özel, yapay zeka destekli öğrenme yolculuğu.

mod ai;
mod attach;
mod commands;
mod error;
mod game;
mod jobs;
mod model;
mod mp4;
mod narration;
mod pdf;
mod pictures;
mod plan;
mod quiz;
mod reading;
#[cfg(windows)]
mod recovery;
mod rehearsal;
mod secrets;
mod share;
mod source;
mod state;
mod store;
mod terms;
#[cfg(test)]
mod translations;
mod tts;
mod turkish;
mod updater;
mod video;

use tauri::{Emitter, Manager};

/// Kayıtların klasörü. `POS_DATA_DIR` taşınabilir kullanım ve denemeler içindir.
fn data_dir(app: &tauri::App) -> tauri::Result<std::path::PathBuf> {
    match std::env::var_os("POS_DATA_DIR") {
        Some(dir) if !dir.is_empty() => Ok(dir.into()),
        _ => app.path().app_data_dir(),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Pencereyi `tauri.conf.json` içindeki gibi açar. `strong`: bilgisayarda iki ekran kartı varsa
/// güçlü olanı çizer. Sayfa bunu kendisi seçemez; pili çabuk tükettiği için ayara bağlıdır.
fn open_window(app: &tauri::App, strong: bool) -> tauri::Result<tauri::WebviewWindow> {
    let mut config = app.config().app.windows[0].clone();
    if strong {
        let given = config.additional_browser_args.take().unwrap_or_default();
        config.additional_browser_args = Some(format!("{given} --force_high_performance_gpu"));
    }
    tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?.build()
}

pub fn run() {
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // İkinci kez açılırsa var olan pencere öne gelir.
        builder = builder
            .plugin(tauri_plugin_single_instance::init(|app, arguments, _| {
                if let Some(file) = share::in_arguments(arguments) {
                    *state::lock(&app.state::<state::State>().opened) = Some(file);
                    let _ = app.emit("course", ());
                }
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }))
            .plugin(tauri_plugin_updater::Builder::new().build());
    }
    builder
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let dir = data_dir(app)?;
            // Arayüz video ve sayfa görüntülerini yalnızca bu klasörden okuyabilir.
            app.asset_protocol_scope().allow_directory(&dir, true)?;
            let state = state::State::new(store::Store::open(dir)?);
            let handle = app.handle().clone();
            state.desk.listen(move |asks| {
                let _ = handle.emit("asks", asks);
            });
            *state::lock(&state.opened) = share::in_arguments(std::env::args_os());
            let strong = state.settings().graphics == model::Graphics::Advanced;
            app.manage(state);
            let _window = open_window(app, strong)?;
            #[cfg(windows)]
            recovery::watch(&_window)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::boot,
            commands::journeys,
            commands::save_profile,
            commands::save_settings,
            commands::reopen,
            commands::set_api_key,
            commands::list_models,
            commands::pick_files,
            commands::inspect_files,
            commands::plan_size,
            commands::create_journey,
            commands::create_solo,
            commands::cancel_creating,
            commands::get_journey,
            commands::delete_journey,
            commands::open_stage,
            commands::workshop,
            commands::share_overview,
            commands::export_course,
            commands::reveal_export,
            commands::import_course,
            commands::opened_course,
            commands::complete_part,
            commands::quiz_start,
            commands::quiz_answer,
            commands::journey_terms,
            commands::terms_quiz,
            commands::submit_task,
            commands::finish_task,
            commands::video_begin,
            commands::video_samples,
            commands::video_finish,
            commands::voices,
            commands::hear_voice,
            commands::install_voice,
            commands::remake,
            commands::rehearsed,
            commands::chat_asks,
            commands::chat_copy,
            commands::chat_paste,
            commands::chat_skip,
            commands::chat_files,
            commands::chat_as_file,
            commands::chat_file,
            commands::lesson_action,
            commands::open_link,
            commands::check_update,
            commands::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("uygulama baslatilamadi");
}
