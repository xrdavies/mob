mod history;
mod local;
mod proxy;
mod secrets;
mod transfers;
mod usb;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            updater_configured,
            secret_get,
            secret_set,
            secret_delete,
            secret_storage_info,
            clipboard_read_text,
            open_url,
            transfers::transfer_stage,
            transfers::transfer_read,
            transfers::transfer_size,
            transfers::transfer_append,
            transfers::transfer_digest,
            transfers::transfer_discard,
            transfers::transfer_place,
            transfers::local_places,
            transfers::local_list,
            transfers::local_walk,
            transfers::local_reveal,
            usb::usb_devices,
            usb::usb_shares,
            usb::usb_share,
            usb::usb_stop,
            history::history_load,
            history::history_list,
            history::history_save,
            history::history_remove,
            history::history_prune,
            history::history_clear,
            history::history_size,
            local::local_status,
            local::local_invite,
            local::local_link,
            local::local_workdir,
            local::local_open_settings,
            local::local_reveal_mobd,
            local::local_latest,
            local::local_install,
            local::local_setup,
            local::local_service,
            local::local_logs,
            local::local_control,
            proxy::system_proxy
        ])
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            use tauri::Manager;
            app.manage(history::History::new(
                app.path().app_data_dir()?.join("history.sqlite"),
            ));
            app.manage(usb::Shares::default());
            if app.config().plugins.0.contains_key("updater") {
                app.handle()
                    .plugin(tauri_plugin_updater::Builder::new().build())?;
            }
            #[cfg(target_os = "linux")]
            enable_webrtc(app)?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running mob");
}

// WebKitGTK ships with WebRTC switched off; the live view uses it when GStreamer's webrtcbin is
// installed, and otherwise falls back to the WebSocket stream played through Media Source.
#[cfg(target_os = "linux")]
fn enable_webrtc(app: &tauri::App) -> tauri::Result<()> {
    use tauri::Manager;
    use webkit2gtk::{SettingsExt, WebViewExt};
    for window in app.webview_windows().into_values() {
        window.with_webview(|webview| {
            if let Some(settings) = webview.inner().settings() {
                settings.set_enable_webrtc(true);
                settings.set_enable_mediasource(true);
            }
        })?;
    }
    Ok(())
}

#[tauri::command]
fn updater_configured(app: tauri::AppHandle) -> bool {
    app.config().plugins.0.contains_key("updater")
}

// Async commands run off the main thread, so a keychain prompt cannot freeze the window.
#[tauri::command]
async fn secret_get(account: String) -> Result<Option<String>, String> {
    secrets::get(&account)
}

#[tauri::command]
async fn secret_set(account: String, value: String) -> Result<String, String> {
    secrets::set(&account, &value).map(|backend| backend.to_string())
}

#[tauri::command]
async fn secret_delete(account: String) -> Result<(), String> {
    secrets::delete(&account)
}

#[tauri::command]
async fn secret_storage_info() -> secrets::StorageInfo {
    secrets::storage_info()
}

/// Reads clipboard text via the OS clipboard APIs (not WebKit).
/// WebKitGTK 2.54.0–2.54.1 can SIGSEGV in Clipboard::formats when paste runs against an empty
/// or one-shot clipboard (https://bugs.webkit.org/show_bug.cgi?id=324466). Pairing paste uses this
/// command instead of the webview's native paste path.
#[tauri::command]
fn clipboard_read_text() -> Result<String, String> {
    arboard::Clipboard::new()
        .and_then(|mut c| c.get_text())
        .map_err(|e| format!("Could not read the clipboard: {e}"))
}

/// Opens a web address in the default browser: the webview ignores links that leave the app.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !web_url(&url) {
        return Err("only http and https addresses open in the browser".into());
    }
    #[cfg(target_os = "macos")]
    let result = std::process::Command::new("/usr/bin/open").arg(&url).spawn();
    #[cfg(target_os = "windows")]
    let result = std::process::Command::new("rundll32").args(["url.dll,FileProtocolHandler", &url]).spawn();
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    let result = std::process::Command::new("xdg-open").arg(&url).spawn();
    result.map(|_| ()).map_err(|e| format!("Could not open the browser: {e}"))
}

/// http(s) only, so a link cannot run a program or open a local file.
fn web_url(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    (lower.starts_with("https://") || lower.starts_with("http://")) && !url.chars().any(|c| c.is_control() || c == ' ')
}

#[cfg(test)]
mod open_url_tests {
    #[test]
    fn only_web_addresses() {
        assert!(super::web_url("https://mymob.dev/faq/#proxy"));
        assert!(super::web_url("http://office.ts.net:8080/"));
        for bad in ["file:///etc/passwd", "javascript:alert(1)", "/Applications/Calculator.app", "-a Terminal", "https://x\nopen"] {
            assert!(!super::web_url(bad), "{bad}");
        }
    }
}

#[cfg(test)]
mod clipboard_tests {
    #[test]
    fn clipboard_read_does_not_panic() {
        // May Err if no display/clipboard; must not panic.
        let _ = super::clipboard_read_text();
    }
}
