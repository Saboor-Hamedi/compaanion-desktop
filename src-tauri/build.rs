use std::env;
use std::fs;
use std::path::PathBuf;

/// Same manifest tauri-build embeds into the app binary. Windows loads
/// ComCtl32 v5 without it, and `TaskDialogIndirect` (imported by the Windows
/// crate and used by Tauri) only exists in v6.
///
/// tauri-build embeds resources only into normal binaries, not into the
/// `cargo test` harness, so unit tests abort with STATUS_ENTRYPOINT_NOT_FOUND
/// (0xc0000139). We therefore let tauri-build skip the manifest and compile a
/// separate manifest-only resource for *every* linkable target.
const APP_MANIFEST: &str = r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <dependency>
    <dependentAssembly>
      <assemblyIdentity
        type="win32"
        name="Microsoft.Windows.Common-Controls"
        version="6.0.0.0"
        processorArchitecture="*"
        publicKeyToken="6595b64144ccf1df"
        language="*"
      />
    </dependentAssembly>
  </dependency>
</assembly>
"#;

fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest()),
    )
    .expect("failed to run tauri-build");

    if env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows") {
        embed_manifest_for_all_targets();
    }
}

fn embed_manifest_for_all_targets() {
    let out_dir = match env::var("OUT_DIR") {
        Ok(dir) => PathBuf::from(dir),
        Err(_) => return,
    };

    let manifest_path = out_dir.join("companion-app.manifest");
    // Only rewrite when the content actually changes, otherwise the
    // rerun-if-changed on this file would force a rebuild on every invocation.
    let needs_write = fs::read_to_string(&manifest_path)
        .map(|existing| existing != APP_MANIFEST)
        .unwrap_or(true);
    if needs_write && fs::write(&manifest_path, APP_MANIFEST).is_err() {
        println!(
            "cargo:warning=could not write app manifest; Rust unit tests may fail with STATUS_ENTRYPOINT_NOT_FOUND"
        );
        return;
    }
    println!("cargo:rerun-if-changed={}", manifest_path.display());

    // Resource type 24 is RT_MANIFEST.
    let rc_path = out_dir.join("companion-app-manifest.rc");
    let manifest_for_rc = manifest_path.display().to_string().replace('\\', "/");
    if fs::write(&rc_path, format!("1 24 \"{manifest_for_rc}\"\n")).is_err() {
        println!("cargo:warning=could not write resource script for the app manifest");
        return;
    }

    // Use a distinct .rc name so this artifact never collides with
    // tauri-build's icon/version resource in OUT_DIR.
    if let Err(err) =
        embed_resource::compile_for_everything(&rc_path, embed_resource::NONE).manifest_required()
    {
        println!(
            "cargo:warning=could not embed app manifest ({err}); Rust unit tests may fail with STATUS_ENTRYPOINT_NOT_FOUND"
        );
    }
}
