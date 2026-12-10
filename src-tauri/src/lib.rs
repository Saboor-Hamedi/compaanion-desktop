mod embedded_server;
mod save_dialog;
mod updater;

use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    Emitter, Manager,
};
use tauri_plugin_opener::OpenerExt;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopEnvironment {
    pub platform: String,
    pub arch: String,
    pub family: String,
    pub modifier_key: String,
    pub tauri_version: String,
    pub app_version: String,
    pub is_desktop: bool,
}

#[tauri::command]
fn get_desktop_environment() -> DesktopEnvironment {
    let platform = std::env::consts::OS.to_string();
    let modifier_key = if platform == "macos" {
        "⌘".to_string()
    } else {
        "Ctrl".to_string()
    };

    DesktopEnvironment {
        platform,
        arch: std::env::consts::ARCH.to_string(),
        family: std::env::consts::FAMILY.to_string(),
        modifier_key,
        tauri_version: tauri::VERSION.to_string(),
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        is_desktop: true,
    }
}

#[tauri::command]
fn open_external_url(app: tauri::AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    if !(trimmed.starts_with("https://") || trimmed.starts_with("http://")) {
        return Err("Only http:// and https:// URLs can be opened externally.".to_string());
    }

    app.opener()
        .open_url(trimmed, None::<&str>)
        .map_err(|err| format!("Unable to open external link: {err}"))
}

fn build_desktop_menu(app: &tauri::AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let cmd_palette = MenuItem::with_id(
        app,
        "command-palette",
        "Command Palette…",
        true,
        Some("CmdOrCtrl+K"),
    )?;
    let new_article = MenuItem::with_id(
        app,
        "new-article",
        "New Article",
        true,
        Some("CmdOrCtrl+N"),
    )?;
    let open_settings = MenuItem::with_id(
        app,
        "nav-settings",
        "Settings…",
        true,
        Some("CmdOrCtrl+,"),
    )?;
    let check_updates = MenuItem::with_id(
        app,
        "check-updates",
        "Check for Updates…",
        true,
        None::<&str>,
    )?;

    let nav_feed = MenuItem::with_id(app, "nav-feed", "Editorial Feed", true, Some("CmdOrCtrl+1"))?;
    let nav_lessons = MenuItem::with_id(app, "nav-lessons", "Lessons", true, Some("CmdOrCtrl+2"))?;
    let nav_ai = MenuItem::with_id(app, "nav-ai", "AI Tutor", true, Some("CmdOrCtrl+3"))?;
    let nav_profile =
        MenuItem::with_id(app, "nav-profile", "Profile & Library", true, Some("CmdOrCtrl+4"))?;
    let toggle_theme = MenuItem::with_id(
        app,
        "toggle-theme",
        "Cycle Reading Theme",
        true,
        Some("CmdOrCtrl+Shift+L"),
    )?;

    let file_menu = Submenu::with_items(
        app,
        "File",
        true,
        &[
            &new_article,
            &cmd_palette,
            &PredefinedMenuItem::separator(app)?,
            &check_updates,
            &open_settings,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;

    let edit_menu = Submenu::with_items(
        app,
        "Edit",
        true,
        &[
            &PredefinedMenuItem::undo(app, None)?,
            &PredefinedMenuItem::redo(app, None)?,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::cut(app, None)?,
            &PredefinedMenuItem::copy(app, None)?,
            &PredefinedMenuItem::paste(app, None)?,
            &PredefinedMenuItem::select_all(app, None)?,
        ],
    )?;

    let view_menu = Submenu::with_items(
        app,
        "Navigate",
        true,
        &[
            &nav_feed,
            &nav_lessons,
            &nav_ai,
            &nav_profile,
            &PredefinedMenuItem::separator(app)?,
            &toggle_theme,
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::fullscreen(app, None)?,
        ],
    )?;

    let window_menu = Submenu::with_items(
        app,
        "Window",
        true,
        &[
            &PredefinedMenuItem::minimize(app, None)?,
            &PredefinedMenuItem::maximize(app, None)?,
            &PredefinedMenuItem::close_window(app, None)?,
        ],
    )?;

    #[cfg(target_os = "macos")]
    {
        let app_menu = Submenu::with_items(
            app,
            "Companion",
            true,
            &[
                &PredefinedMenuItem::about(app, None, None)?,
                &check_updates,
                &PredefinedMenuItem::separator(app)?,
                &open_settings,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::services(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::hide(app, None)?,
                &PredefinedMenuItem::hide_others(app, None)?,
                &PredefinedMenuItem::show_all(app, None)?,
                &PredefinedMenuItem::separator(app)?,
                &PredefinedMenuItem::quit(app, None)?,
            ],
        )?;
        Menu::with_items(
            app,
            &[&app_menu, &file_menu, &edit_menu, &view_menu, &window_menu],
        )
    }

    #[cfg(not(target_os = "macos"))]
    {
        Menu::with_items(app, &[&file_menu, &edit_menu, &view_menu, &window_menu])
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let menu = build_desktop_menu(app.handle())?;
            app.set_menu(menu)?;

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title("Companion — AI Reading & Knowledge Platform");
                // macOS keeps native traffic lights via titleBarStyle: "Overlay".
                // Windows & Linux use the unified cross-platform custom titlebar so the Update button sits directly on the titlebar.
                #[cfg(not(target_os = "macos"))]
                {
                    let _ = window.set_decorations(false);
                }
            }

            // Start VS Code-style silent background update checker & downloader
            updater::start_background_updater(app.handle().clone());

            // Embedded production API server: packaged builds without a baked
            // VITE_API_BASE_URL bundle their own server sidecar (port 3000).
            // No-op when a dev/remote server already answers, or when no
            // sidecar was prepared (`npm run build:sidecar`).
            app.manage(embedded_server::EmbeddedServer(std::sync::Mutex::new(None)));
            embedded_server::start_embedded_server(app.handle().clone());

            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref();
            match id {
                "command-palette" => {
                    let _ = app.emit("companion://command-palette", ());
                }
                "new-article" => {
                    let _ = app.emit("companion://new-article", ());
                }
                "toggle-theme" => {
                    let _ = app.emit("companion://toggle-theme", ());
                }
                "check-updates" => {
                    let _ = app.emit("companion://check-updates", ());
                }
                "nav-feed" => {
                    let _ = app.emit("companion://navigate", "feed");
                }
                "nav-lessons" => {
                    let _ = app.emit("companion://navigate", "lessons");
                }
                "nav-ai" => {
                    let _ = app.emit("companion://navigate", "ai");
                }
                "nav-profile" => {
                    let _ = app.emit("companion://navigate", "profile");
                }
                "nav-settings" => {
                    let _ = app.emit("companion://navigate", "settings");
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_desktop_environment,
            open_external_url,
            save_dialog::save_file_with_dialog,
            updater::get_pending_update,
            updater::check_for_updates,
            updater::install_downloaded_update
        ])
        .build(tauri::generate_context!())
        .expect("error while running Companion desktop application")
        .run(|app_handle, event| {
            if let tauri::RunEvent::ExitRequested { .. } = event {
                embedded_server::stop_embedded_server(app_handle);
            }
        });
}
