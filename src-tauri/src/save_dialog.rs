//! Native cross-platform "Save As" file dialog command for Companion Desktop
//! (Windows, macOS, Linux) with zero extra Cargo dependencies.
//! Modularization rule: keep every source file strictly <= 700 lines.

use serde::Serialize;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveFileResult {
    pub saved: bool,
    pub cancelled: bool,
    pub path: Option<String>,
}

/// Sanitizes a suggested filename so shell/dialog arguments stay safe.
fn sanitize_suggested_name(raw: &str) -> String {
    let clean: String = raw
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
        .collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() {
        "companion-download.zip".to_string()
    } else {
        trimmed.chars().take(120).collect()
    }
}

#[cfg(target_os = "windows")]
fn prompt_save_path(suggested_name: &str) -> Result<Option<PathBuf>, String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let safe = suggested_name.replace('\'', "''");
    let script = format!(
        "Add-Type -AssemblyName System.Windows.Forms; \
         $d = New-Object System.Windows.Forms.SaveFileDialog; \
         $d.FileName = '{}'; \
         $d.Filter = 'All Files (*.*)|*.*'; \
         if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ \
           [Console]::Out.Write($d.FileName) \
         }}",
        safe
    );

    let output = Command::new("powershell")
        .args(["-NoProfile", "-STA", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Failed to open Windows Save dialog: {}", e))?;

    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(PathBuf::from(chosen)))
    }
}

#[cfg(target_os = "macos")]
fn prompt_save_path(suggested_name: &str) -> Result<Option<PathBuf>, String> {
    let safe = suggested_name.replace('"', "\\\"");
    let script = format!(
        "POSIX path of (choose file name with prompt \"Save Game / File\" default name \"{}\")",
        safe
    );
    let output = Command::new("osascript")
        .args(["-e", &script])
        .output()
        .map_err(|e| format!("Failed to open macOS Save dialog: {}", e))?;

    if !output.status.success() {
        // User pressed Cancel (-128)
        return Ok(None);
    }
    let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if chosen.is_empty() {
        Ok(None)
    } else {
        Ok(Some(PathBuf::from(chosen)))
    }
}

#[cfg(target_os = "linux")]
fn prompt_save_path(suggested_name: &str) -> Result<Option<PathBuf>, String> {
    if let Ok(output) = Command::new("zenity")
        .args([
            "--file-selection",
            "--save",
            "--confirm-overwrite",
            &format!("--filename={}", suggested_name),
        ])
        .output()
    {
        if !output.status.success() {
            return Ok(None);
        }
        let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Ok(if chosen.is_empty() {
            None
        } else {
            Some(PathBuf::from(chosen))
        });
    }

    if let Ok(output) = Command::new("kdialog")
        .args(["--getsavefilename", suggested_name])
        .output()
    {
        if !output.status.success() {
            return Ok(None);
        }
        let chosen = String::from_utf8_lossy(&output.stdout).trim().to_string();
        return Ok(if chosen.is_empty() {
            None
        } else {
            Some(PathBuf::from(chosen))
        });
    }

    Err("No native file dialog (zenity or kdialog) found on this Linux system.".to_string())
}

/// Opens a native OS Save As dialog and writes `bytes` to the user's chosen path.
#[tauri::command]
pub fn save_file_with_dialog(
    file_name: String,
    bytes: Vec<u8>,
) -> Result<SaveFileResult, String> {
    let safe_name = sanitize_suggested_name(&file_name);
    match prompt_save_path(&safe_name)? {
        Some(target_path) => {
            fs::write(&target_path, &bytes)
                .map_err(|e| format!("Could not write file to {}: {}", target_path.display(), e))?;
            Ok(SaveFileResult {
                saved: true,
                cancelled: false,
                path: Some(target_path.to_string_lossy().to_string()),
            })
        }
        None => Ok(SaveFileResult {
            saved: false,
            cancelled: true,
            path: None,
        }),
    }
}
