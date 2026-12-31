//! Tarayıcı motorunun sayfa süreci çökerse boş pencere kalmasın diye sayfayı yeniden yükler.
//! Yolculuklar diskte olduğu için hiçbir şey kaybolmaz.

use std::cell::Cell;
use std::time::{Duration, Instant};

use tauri::WebviewWindow;
use webview2_com::Microsoft::Web::WebView2::Win32::{
    COREWEBVIEW2_PROCESS_FAILED_KIND, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;

/// Açılır açılmaz çöken bir sayfa sonsuz döngüye girmesin.
const PAUSE: Duration = Duration::from_secs(5);

pub fn watch(window: &WebviewWindow) -> tauri::Result<()> {
    window.with_webview(|webview| {
        let last = Cell::new(None::<Instant>);
        let handler = ProcessFailedEventHandler::create(Box::new(move |core, args| {
            let mut kind = COREWEBVIEW2_PROCESS_FAILED_KIND::default();
            if let Some(args) = args {
                // SAFETY: WebView2 olay süresince geçerli bir nesne verir.
                unsafe { args.ProcessFailedKind(&mut kind)? };
            }
            let calm = last.get().is_none_or(|at| at.elapsed() > PAUSE);
            if kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED && calm {
                last.set(Some(Instant::now()));
                if let Some(core) = core {
                    // SAFETY: Olay arayüz iş parçacığında gelir, yenileme de orada istenmelidir.
                    unsafe { core.Reload()? };
                }
            }
            Ok(())
        }));
        let mut token = 0;
        // SAFETY: `with_webview` kapanışı arayüz iş parçacığında çalıştırır.
        let added = unsafe {
            webview
                .controller()
                .CoreWebView2()
                .and_then(|core| core.add_ProcessFailed(&handler, &mut token))
        };
        if let Err(error) = added {
            eprintln!("cokme izleyicisi kurulamadi: {error}");
        }
    })
}
