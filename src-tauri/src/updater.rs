use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

const GITHUB_OWNER: &str = "Saboor-Hamedi";
const GITHUB_REPO: &str = "companion-desktop";
const LATEST_MANIFEST_URL: &str =
    "https://github.com/Saboor-Hamedi/companion-desktop/releases/latest/download/latest.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingUpdate {
    pub version: String,
    pub current_version: String,
    pub notes: String,
    pub pub_date: String,
    pub file_path: String,
    pub file_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub status: String, // "up-to-date" | "downloading" | "ready" | "error"
    pub current_version: String,
    pub latest_version: Option<String>,
    pub notes: Option<String>,
    pub pending: Option<PendingUpdate>,
    pub error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LatestPlatformEntry {
    url: String,
    #[serde(default)]
    sha256: Option<String>,
}

#[derive(Debug, Deserialize)]
struct LatestManifest {
    version: String,
    #[serde(default)]
    notes: String,
    #[serde(default)]
    pub_date: String,
    #[serde(default)]
    platforms: HashMap<String, LatestPlatformEntry>,
}

fn get_updates_dir() -> PathBuf {
    std::env::temp_dir().join("companion-updates")
}

fn get_pending_manifest_path() -> PathBuf {
    get_updates_dir().join("pending-update.json")
}

fn parse_semver(version: &str) -> (u64, u64, u64) {
    let clean = version.trim().trim_start_matches(['v', 'V']);
    let core = clean.split('-').next().unwrap_or(clean);
    let mut parts = core.split('.');
    let major = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    (major, minor, patch)
}

fn is_newer_version(candidate: &str, current: &str) -> bool {
    parse_semver(candidate) > parse_semver(current)
}

fn sanitize_update_file_name(file_name: &str) -> Result<String, String> {
    let basename = Path::new(file_name)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .trim();
    let cleaned: String = basename
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .collect();
    if cleaned.is_empty() || cleaned.starts_with('.') {
        return Err("Invalid update package filename.".to_string());
    }
    Ok(cleaned)
}

fn validate_release_download_url(raw_url: &str) -> Result<String, String> {
    let trimmed = raw_url.trim();
    let parsed = reqwest::Url::parse(trimmed).map_err(|_| "Invalid download URL.".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Update downloads require HTTPS.".to_string());
    }
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    let path = parsed.path();

    let allowed = if host == "github.com" {
        let prefix = format!("/{GITHUB_OWNER}/{GITHUB_REPO}/releases/");
        path.starts_with(&prefix)
    } else {
        host == "objects.githubusercontent.com"
            || host == "release-assets.githubusercontent.com"
            || host.ends_with(".githubusercontent.com")
    };

    if !allowed {
        return Err("Update download host is not an official GitHub release origin.".to_string());
    }
    Ok(trimmed.to_string())
}

fn pick_platform_asset<'a>(
    platforms: &'a HashMap<String, LatestPlatformEntry>,
) -> Option<&'a LatestPlatformEntry> {
    let os = std::env::consts::OS;
    let arch = std::env::consts::ARCH;

    let keys: Vec<&str> = match os {
        "windows" => vec!["windows-x86_64", "windows-x64"],
        "macos" => {
            if arch == "aarch64" {
                vec!["darwin-aarch64", "darwin-universal", "darwin-x86_64"]
            } else {
                vec!["darwin-x86_64", "darwin-x64", "darwin-universal"]
            }
        }
        "linux" => vec!["linux-x86_64", "linux-amd64"],
        _ => vec![],
    };

    for key in keys {
        if let Some(entry) = platforms.get(key) {
            return Some(entry);
        }
    }
    None
}

fn read_valid_pending_update() -> Option<PendingUpdate> {
    let manifest_path = get_pending_manifest_path();
    let raw = fs::read_to_string(&manifest_path).ok()?;
    let pending: PendingUpdate = serde_json::from_str(&raw).ok()?;
    let current = env!("CARGO_PKG_VERSION");

    // Discard stale pending updates once user has already upgraded to that version
    if !is_newer_version(&pending.version, current) {
        let _ = fs::remove_file(&manifest_path);
        let _ = fs::remove_file(&pending.file_path);
        return None;
    }

    let updates_dir = get_updates_dir().canonicalize().ok()?;
    let installer_path = PathBuf::from(&pending.file_path).canonicalize().ok()?;
    if !installer_path.starts_with(&updates_dir) || !installer_path.is_file() {
        let _ = fs::remove_file(&manifest_path);
        return None;
    }

    Some(pending)
}

fn download_installer_silently(
    url: &str,
    expected_sha256: Option<&str>,
) -> Result<(PathBuf, String), String> {
    let safe_url = validate_release_download_url(url)?;
    let url_path_name = safe_url
        .split('?')
        .next()
        .unwrap_or(&safe_url)
        .rsplit('/')
        .next()
        .unwrap_or("companion-update");
    let safe_name = sanitize_update_file_name(url_path_name)?;

    let updates_dir = get_updates_dir();
    fs::create_dir_all(&updates_dir)
        .map_err(|e| format!("Could not prepare updates directory: {e}"))?;

    let final_path = updates_dir.join(&safe_name);
    let part_path = updates_dir.join(format!("{safe_name}.part"));

    let client = reqwest::blocking::Client::builder()
        .user_agent(format!("Companion-Desktop/{}", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))?;

    let mut response = client
        .get(&safe_url)
        .send()
        .map_err(|e| format!("Failed to download update: {e}"))?;

    if !response.status().is_success() {
        return Err(format!("Update server returned status {}", response.status()));
    }

    // Re-validate final redirected URL host for safety
    validate_release_download_url(response.url().as_str())?;

    let mut file =
        File::create(&part_path).map_err(|e| format!("Failed to create temporary file: {e}"))?;
    let mut hasher = Sha256::new();
    let mut buffer = [0u8; 64 * 1024];

    loop {
        let n = response
            .read(&mut buffer)
            .map_err(|e| format!("Error reading update stream: {e}"))?;
        if n == 0 {
            break;
        }
        file.write_all(&buffer[..n])
            .map_err(|e| format!("Error writing update file: {e}"))?;
        hasher.update(&buffer[..n]);
    }
    file.flush()
        .map_err(|e| format!("Error flushing update file: {e}"))?;
    drop(file);

    if let Some(expected) = expected_sha256.map(str::trim).filter(|s| !s.is_empty()) {
        let digest = hasher
            .finalize()
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>();
        if !digest.eq_ignore_ascii_case(expected) {
            let _ = fs::remove_file(&part_path);
            return Err("Update checksum verification failed.".to_string());
        }
    }

    fs::rename(&part_path, &final_path)
        .map_err(|e| format!("Failed to finalize downloaded installer: {e}"))?;

    Ok((final_path, safe_name))
}

fn check_and_download_sync(app: &AppHandle, silent_background: bool) -> UpdateCheckResult {
    let current_version = env!("CARGO_PKG_VERSION").to_string();

    if let Some(pending) = read_valid_pending_update() {
        return UpdateCheckResult {
            status: "ready".to_string(),
            current_version,
            latest_version: Some(pending.version.clone()),
            notes: Some(pending.notes.clone()),
            pending: Some(pending),
            error: None,
        };
    }

    let client = match reqwest::blocking::Client::builder()
        .user_agent(format!("Companion-Desktop/{current_version}"))
        .timeout(Duration::from_secs(15))
        .build()
    {
        Ok(c) => c,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version,
                latest_version: None,
                notes: None,
                pending: None,
                error: Some(format!("HTTP client error: {e}")),
            };
        }
    };

    let response = match client.get(LATEST_MANIFEST_URL).send() {
        Ok(resp) => resp,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version,
                latest_version: None,
                notes: None,
                pending: None,
                error: Some(format!("Unable to check GitHub releases: {e}")),
            };
        }
    };

    if !response.status().is_success() {
        return UpdateCheckResult {
            status: "up-to-date".to_string(),
            current_version,
            latest_version: None,
            notes: None,
            pending: None,
            error: None,
        };
    }

    let manifest: LatestManifest = match response.json() {
        Ok(m) => m,
        Err(e) => {
            return UpdateCheckResult {
                status: "error".to_string(),
                current_version,
                latest_version: None,
                notes: None,
                pending: None,
                error: Some(format!("Invalid release manifest: {e}")),
            };
        }
    };

    if !is_newer_version(&manifest.version, &current_version) {
        return UpdateCheckResult {
            status: "up-to-date".to_string(),
            current_version,
            latest_version: Some(manifest.version),
            notes: Some(manifest.notes),
            pending: None,
            error: None,
        };
    }

    let Some(asset) = pick_platform_asset(&manifest.platforms) else {
        return UpdateCheckResult {
            status: "up-to-date".to_string(),
            current_version,
            latest_version: Some(manifest.version),
            notes: Some(manifest.notes),
            pending: None,
            error: None,
        };
    };

    match download_installer_silently(&asset.url, asset.sha256.as_deref()) {
        Ok((file_path, file_name)) => {
            let pending = PendingUpdate {
                version: manifest.version.clone(),
                current_version: current_version.clone(),
                notes: manifest.notes.clone(),
                pub_date: manifest.pub_date.clone(),
                file_path: file_path.to_string_lossy().to_string(),
                file_name,
            };

            if let Ok(serialized) = serde_json::to_string_pretty(&pending) {
                let _ = fs::write(get_pending_manifest_path(), serialized);
            }

            // Notify the desktop titlebar immediately once the silent download finishes
            // so the "Install Update" button appears right on the titlebar (and also on next launch).
            let _ = app.emit("companion://update-ready", &pending);

            UpdateCheckResult {
                status: "ready".to_string(),
                current_version,
                latest_version: Some(manifest.version),
                notes: Some(manifest.notes),
                pending: Some(pending),
                error: None,
            }
        }
        Err(err) => UpdateCheckResult {
            status: "error".to_string(),
            current_version,
            latest_version: Some(manifest.version),
            notes: Some(manifest.notes),
            pending: None,
            error: Some(err),
        },
    }
}

/// Spawned automatically on desktop startup:
/// 1. If a silent download from a previous session is already waiting, notifies UI immediately.
/// 2. Silently checks GitHub Releases on startup and periodically, downloading any new version
///    in the background and surfacing the install button directly on the titlebar when ready.
pub fn start_background_updater(app: AppHandle) {
    std::thread::spawn(move || {
        if let Some(pending) = read_valid_pending_update() {
            std::thread::sleep(Duration::from_millis(900));
            let _ = app.emit("companion://update-ready", &pending);
            return;
        }

        // Brief startup delay so first paint is never delayed
        std::thread::sleep(Duration::from_secs(5));
        loop {
            let result = check_and_download_sync(&app, true);
            if result.status == "ready" {
                break;
            }
            // Re-check silently every 30 minutes while the app stays open
            std::thread::sleep(Duration::from_secs(30 * 60));
        }
    });
}

#[tauri::command]
pub fn get_pending_update() -> Option<PendingUpdate> {
    read_valid_pending_update()
}

#[tauri::command]
pub async fn check_for_updates(app: AppHandle) -> Result<UpdateCheckResult, String> {
    tauri::async_runtime::spawn_blocking(move || check_and_download_sync(&app, false))
        .await
        .map_err(|e| format!("Update check interrupted: {e}"))
}

#[tauri::command]
pub async fn install_downloaded_update(app: AppHandle, file_path: String) -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let updates_dir = get_updates_dir()
            .canonicalize()
            .map_err(|_| "Updates directory does not exist.".to_string())?;
        let canonical = PathBuf::from(&file_path)
            .canonicalize()
            .map_err(|_| "Downloaded update package not found.".to_string())?;

        if !canonical.starts_with(&updates_dir) || !canonical.is_file() {
            return Err("Refusing to execute update package outside updates folder.".to_string());
        }

        // Clear pending manifest so the app won't re-prompt after installing
        let _ = fs::remove_file(get_pending_manifest_path());

        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x08000000;

            let ext = canonical
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();

            if ext == "msi" {
                Command::new("msiexec")
                    .arg("/i")
                    .arg(&canonical)
                    .creation_flags(CREATE_NO_WINDOW)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("Failed to launch Windows MSI installer: {e}"))?;
            } else {
                Command::new(&canonical)
                    .creation_flags(CREATE_NO_WINDOW)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("Failed to launch Windows installer: {e}"))?;
            }
        }

        #[cfg(target_os = "macos")]
        {
            Command::new("open")
                .arg(&canonical)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| format!("Failed to open macOS installer: {e}"))?;
        }

        #[cfg(target_os = "linux")]
        {
            let ext = canonical
                .extension()
                .and_then(|s| s.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();

            if ext == "appimage" {
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    if let Ok(meta) = fs::metadata(&canonical) {
                        let mut perms = meta.permissions();
                        perms.set_mode(0o755);
                        let _ = fs::set_permissions(&canonical, perms);
                    }
                }
                Command::new(&canonical)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("Failed to launch AppImage update: {e}"))?;
            } else {
                Command::new("xdg-open")
                    .arg(&canonical)
                    .stdin(Stdio::null())
                    .stdout(Stdio::null())
                    .stderr(Stdio::null())
                    .spawn()
                    .map_err(|e| format!("Failed to open Linux package installer: {e}"))?;
            }
        }

        app.exit(0);
        Ok(true)
    })
    .await
    .map_err(|e| format!("Installer launch failed: {e}"))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_works() {
        assert!(is_newer_version("1.0.1", "1.0.0"));
        assert!(is_newer_version("v2.0.0", "1.9.9"));
        assert!(!is_newer_version("1.0.0", "1.0.0"));
        assert!(!is_newer_version("0.9.9", "1.0.0"));
    }

    #[test]
    fn sanitizes_update_filenames() {
        assert_eq!(
            sanitize_update_file_name("../Companion-windows-x64-setup.exe").unwrap(),
            "Companion-windows-x64-setup.exe"
        );
        assert!(sanitize_update_file_name(".hidden").is_err());
        assert!(sanitize_update_file_name("...").is_err());
    }

    #[test]
    fn validates_official_github_release_urls() {
        assert!(validate_release_download_url(
            "https://github.com/Saboor-Hamedi/companion-desktop/releases/download/v1.0.1/Companion-macos-universal.pkg"
        )
        .is_ok());
        assert!(validate_release_download_url(
            "https://objects.githubusercontent.com/github-production-release-asset/test.exe"
        )
        .is_ok());
        assert!(validate_release_download_url("http://github.com/Saboor-Hamedi/companion-desktop/releases/test.exe").is_err());
        assert!(validate_release_download_url("https://evil.example.com/payload.exe").is_err());
    }
}

