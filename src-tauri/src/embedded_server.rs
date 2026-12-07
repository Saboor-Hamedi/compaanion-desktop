//! Embedded production API server (Tauri sidecar resource).
//!
//! Packaged desktop builds normally talk to a deployed API via the baked
//! `VITE_API_BASE_URL`. When no such URL exists (no hosted deployment), the
//! installer instead bundles a Node runtime + the Express server bundle under
//! `resources/server/` (see `scripts/prepare-sidecar.mjs`). On launch this
//! module probes port 3000 briefly — if a dev/remote server already answers,
//! it does nothing — otherwise it spawns the bundled server as a child
//! process and stops it again when the app exits. The frontend already
//! targets `http://localhost:3000` inside Tauri webviews, so no URL
//! configuration is needed in either mode.

use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};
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

/// Probe briefly for an already-running Companion server (dev workflow or a
/// previously spawned embedded instance), then spawn the bundled sidecar if
/// one is present. Runs on a background thread; never blocks app startup.
pub fn start_embedded_server(app: AppHandle) {
    std::thread::spawn(move || {
        let deadline = Instant::now() + Duration::from_secs(3);
        loop {
            if server_healthy() {
                eprintln!("[companion] API server already reachable on port 3000; embedded server not started.");
                return;
            }
            if Instant::now() >= deadline {
                break;
            }
            std::thread::sleep(Duration::from_millis(400));
        }

        let Ok(resource_dir) = app.path().resource_dir() else {
            return;
        };
        let server_dir = resource_dir.join("server");
        let node_name = if cfg!(windows) { "node.exe" } else { "node" };
        let node = server_dir.join(node_name);
        let entry = server_dir.join("server.mjs");
        if !node.exists() || !entry.exists() {
            eprintln!(
                "[companion] No embedded server bundled at {}; relying on an external API server.",
                server_dir.display()
            );
            return;
        }

        let child = Command::new(&node)
            .arg(&entry)
            .current_dir(&server_dir)
            .env("PORT", "3000")
            .env("NODE_ENV", "production")
            .env("COMPANION_API_ONLY", "true")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();

        match child {
            Ok(child) => {
                eprintln!("[companion] Embedded API server started (pid {}).", child.id());
                if let Some(state) = app.try_state::<EmbeddedServer>() {
                    if let Ok(mut slot) = state.0.lock() {
                        *slot = Some(child);
                    }
                }
            }
            Err(err) => {
                eprintln!("[companion] Failed to start embedded API server: {err}");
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
            }
        }
    }
}
