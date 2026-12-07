//! Embedded production API server (Tauri sidecar resource).
//!
//! Packaged desktop builds normally talk to a deployed API via the baked
//! `VITE_API_BASE_URL`. When no such URL exists (no hosted deployment), the
//! installer instead bundles a Node runtime + the Express server bundle under
//! `resources/server/` (see `scripts/prepare-sidecar.mjs`). On launch this
//! module checks port 3000 once: if a Companion server already answers
//! (dev workflow, a previously spawned instance), it does nothing; otherwise
//! it spawns the bundled server immediately — first-launch boot time must
//! stay well inside the frontend's request-retry window — and stops it again
//! when the app exits. The frontend already targets `http://localhost:3000`
//! inside Tauri webviews, so no URL configuration is needed in either mode.
//!
//! Lifecycle lines and the server's own stdout/stderr are appended to
//! `embedded-server.log` in the app log directory for field diagnosis
//! (release builds are GUI apps: plain stderr would be invisible).

use std::fs::OpenOptions;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Manager};

/// Child-process handle for the embedded API server, when one was spawned.
pub struct EmbeddedServer(pub Mutex<Option<Child>>);

fn server_healthy() -> bool {
    let Ok(client) = reqwest::blocking::Client::builder()
        .timeout(Duration::from_secs(1))
        .build()
    else {
        return false;
    };
    let Ok(response) = client.get("http://127.0.0.1:3000/api/system/status").send() else {
        return false;
    };
    if !response.status().is_success() {
        return false;
    }
    match response.json::<serde_json::Value>() {
        Ok(body) => body
            .get("databaseMode")
            .and_then(|value| value.as_str())
            .is_some(),
        Err(_) => false,
    }
}

fn log_path(app: &AppHandle) -> Option<PathBuf> {
    let dir = app.path().app_log_dir().ok()?;
    std::fs::create_dir_all(&dir).ok()?;
    Some(dir.join("embedded-server.log"))
}

fn log_line(app: &AppHandle, message: &str) {
    eprintln!("[companion] {message}");
    if let Some(path) = log_path(app) {
        if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
            let _ = writeln!(file, "{message}");
        }
    }
}

/// Tauri's `resource_dir()` returns extended-length (`\\?\C:\...`) paths on
/// Windows. Node 22's entry-point resolution crashes on such paths
/// (`EISDIR ... lstat 'C:'`), so spawn arguments use the plain form.
/// Install paths are far below MAX_PATH, making the prefix unnecessary.
fn strip_extended_prefix(path: &Path) -> PathBuf {
    let text = path.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        PathBuf::from(format!(r"\\{rest}"))
    } else if let Some(rest) = text.strip_prefix(r"\\?\") {
        PathBuf::from(rest)
    } else {
        path.to_path_buf()
    }
}

/// Locate the bundled Node runtime + server entry across the resource layouts
/// bundlers have used (`server/`, `resources/server/`, or flattened).
fn locate_bundled_server(app: &AppHandle) -> Option<(PathBuf, PathBuf, PathBuf)> {
    let resource_dir = app.path().resource_dir().ok()?;
    let node_name = if cfg!(windows) { "node.exe" } else { "node" };
    for dir in [
        resource_dir.join("server"),
        resource_dir.join("resources").join("server"),
        resource_dir,
    ] {
        let node = dir.join(node_name);
        let entry = dir.join("server.mjs");
        if node.exists() && entry.exists() {
            return Some((
                strip_extended_prefix(&node),
                strip_extended_prefix(&entry),
                strip_extended_prefix(&dir),
            ));
        }
    }
    None
}

/// Spawn the bundled API server unless one is already answering on port 3000.
/// Runs on a background thread; never blocks app startup.
pub fn start_embedded_server(app: AppHandle) {
    std::thread::spawn(move || {
        if server_healthy() {
            log_line(
                &app,
                "API server already reachable on port 3000; embedded server not started.",
            );
            return;
        }

        let Some((node, entry, server_dir)) = locate_bundled_server(&app) else {
            log_line(
                &app,
                "No embedded server bundled; relying on an external API server (dev mode).",
            );
            return;
        };

        // The dev server may have come up while we located the bundle.
        if server_healthy() {
            log_line(
                &app,
                "API server came up during startup check; embedded server not started.",
            );
            return;
        }

        let (stdout, stderr) = match log_path(&app)
            .and_then(|path| OpenOptions::new().create(true).append(true).open(path).ok())
        {
            Some(file) => match file.try_clone() {
                Ok(other) => (Stdio::from(file), Stdio::from(other)),
                Err(_) => (Stdio::null(), Stdio::null()),
            },
            None => (Stdio::null(), Stdio::null()),
        };

        let mut command = Command::new(&node);
        command
            .arg(&entry)
            .current_dir(&server_dir)
            .env("PORT", "3000")
            .env("NODE_ENV", "production")
            .env("COMPANION_API_ONLY", "true")
            .stdin(Stdio::null())
            .stdout(stdout)
            .stderr(stderr);
        // Never flash a console window for the Node sidecar on Windows.
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            command.creation_flags(CREATE_NO_WINDOW);
        }
        let child = command.spawn();

        match child {
            Ok(child) => {
                log_line(
                    &app,
                    &format!(
                        "Embedded API server started (pid {}) from {}",
                        child.id(),
                        server_dir.display()
                    ),
                );
                if let Some(state) = app.try_state::<EmbeddedServer>() {
                    if let Ok(mut slot) = state.0.lock() {
                        *slot = Some(child);
                    }
                }
            }
            Err(err) => {
                log_line(
                    &app,
                    &format!(
                        "Failed to start embedded API server ({} {}): {err}",
                        node.display(),
                        entry.display()
                    ),
                );
            }
        }
    });
}

/// Stop the embedded server child, if this process spawned one.
pub fn stop_embedded_server(app: &AppHandle) {
    if let Some(state) = app.try_state::<EmbeddedServer>() {
        if let Ok(mut slot) = state.0.lock() {
            if let Some(mut child) = slot.take() {
                let _ = child.kill();
                let _ = child.wait();
                log_line(app, "Embedded API server stopped.");
            }
        }
    }
}
