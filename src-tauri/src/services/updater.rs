use std::cmp::Ordering;
use std::path::Path;
use std::time::Instant;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use tauri::Emitter;
use tokio::io::AsyncWriteExt;

use crate::error::{AppError, AppResult};
use crate::models::manifest::DownloadTaskProgress;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateAssetInfo {
    pub name: String,
    pub download_url: String,
    pub size: u64,
    pub kind: String, // "msi" | "exe" | "zip" | "other"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub release_title: String,
    pub release_notes: String,
    pub published_at: String,
    pub assets: Vec<UpdateAssetInfo>,
    pub selected_asset: Option<UpdateAssetInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdaterProgressPayload {
    pub task_id: String,
    pub file_name: String,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub percentage: f64,
    pub speed_bps: u64,
    pub status: String, // "downloading" | "ready_to_install" | "installing" | "error"
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    name: Option<String>,
    body: Option<String>,
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
    size: u64,
}

/// Parse a semver string like "v0.1.0", "0.1.2-beta.1", "1.0.0" into (major, minor, patch, pre_release)
pub fn parse_semver(v: &str) -> Option<(u64, u64, u64, Option<String>)> {
    let clean = v.trim().trim_start_matches('v').trim_start_matches('V');
    let mut parts = clean.splitn(2, '-');
    let core = parts.next()?;
    let prerelease = parts.next().map(|s| s.to_string());

    let mut nums = core.split('.');
    let major: u64 = nums.next()?.parse().ok()?;
    let minor: u64 = nums.next()?.parse().ok()?;
    let patch: u64 = nums.next().and_then(|n| n.parse().ok()).unwrap_or(0);

    Some((major, minor, patch, prerelease))
}

/// Compares two semver strings.
/// Returns:
///   Ordering::Greater if latest > current (update is available)
///   Ordering::Equal if same
///   Ordering::Less if latest < current
pub fn compare_semver(current: &str, latest: &str) -> Ordering {
    let curr = match parse_semver(current) {
        Some(c) => c,
        None => return Ordering::Equal,
    };
    let lat = match parse_semver(latest) {
        Some(l) => l,
        None => return Ordering::Equal,
    };

    // Compare major
    match lat.0.cmp(&curr.0) {
        Ordering::Equal => {}
        other => return other,
    }

    // Compare minor
    match lat.1.cmp(&curr.1) {
        Ordering::Equal => {}
        other => return other,
    }

    // Compare patch
    match lat.2.cmp(&curr.2) {
        Ordering::Equal => {}
        other => return other,
    }

    // Both major.minor.patch are equal. Compare prerelease
    match (&curr.3, &lat.3) {
        (None, None) => Ordering::Equal,
        (Some(_), None) => Ordering::Greater, // latest is release, current is pre-release -> latest > current
        (None, Some(_)) => Ordering::Less,    // latest is pre-release, current is release -> latest < current
        (Some(c_pre), Some(l_pre)) => l_pre.cmp(c_pre),
    }
}

/// Determine asset kind from filename
pub fn classify_asset_kind(name: &str) -> String {
    let lower = name.to_lowercase();
    if lower.ends_with(".msi") {
        "msi".to_string()
    } else if lower.ends_with(".exe") {
        "exe".to_string()
    } else if lower.ends_with(".zip") {
        "zip".to_string()
    } else {
        "other".to_string()
    }
}

/// Validate GitHub `owner/repo` identifier strictly to avoid URL path injection.
pub fn validate_github_repo(repo: &str) -> AppResult<String> {
    let repo_clean = repo
        .trim()
        .trim_start_matches("https://github.com/")
        .trim_matches('/');
    if repo_clean.is_empty() {
        return Ok("anhpt-udu-ptit/AetheriumLauncher".to_string());
    }
    let parts: Vec<&str> = repo_clean.split('/').collect();
    if parts.len() != 2 {
        return Err(AppError::from("GitHub repository must be in 'owner/repo' format"));
    }
    for seg in parts {
        if seg.is_empty()
            || seg.len() > 100
            || seg == "."
            || seg == ".."
            || !seg
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
        {
            return Err(AppError::from("Invalid GitHub repository owner or name"));
        }
    }
    Ok(repo_clean.to_string())
}

/// Validate updater download URL: HTTPS only and restricted to official GitHub release hosts.
pub fn validate_update_download_url(raw_url: &str) -> AppResult<reqwest::Url> {
    let parsed = reqwest::Url::parse(raw_url.trim())
        .map_err(|e| AppError::from(format!("Invalid update download URL: {}", e)))?;
    if parsed.scheme() != "https" {
        return Err(AppError::from("Update downloads must use HTTPS"));
    }
    let host = parsed
        .host_str()
        .ok_or_else(|| AppError::from("Update download URL has no host"))?
        .to_ascii_lowercase();
    let allowed = host == "github.com"
        || host.ends_with(".github.com")
        || host == "githubusercontent.com"
        || host.ends_with(".githubusercontent.com");
    if !allowed {
        return Err(AppError::from(format!(
            "Untrusted update download host '{}'; only GitHub release hosts are allowed",
            host
        )));
    }
    Ok(parsed)
}

/// Sanitize downloaded installer file name to prevent path traversal and ensure `.msi`/`.exe`.
pub fn sanitize_installer_filename(file_name: &str, kind: &str) -> AppResult<String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains("..")
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(AppError::from("Invalid installer file name"));
    }
    let lower = trimmed.to_ascii_lowercase();
    let expected_msi = kind.eq_ignore_ascii_case("msi") || lower.ends_with(".msi");
    if expected_msi && !lower.ends_with(".msi") {
        return Err(AppError::from("Installer filename must end with .msi"));
    }
    if !expected_msi && !lower.ends_with(".exe") {
        return Err(AppError::from("Installer filename must end with .exe or .msi"));
    }
    Ok(trimmed.to_string())
}

/// Check GitHub Releases for launcher updates
pub async fn check_github_release_update(
    current_version: &str,
    repo: &str,
    preferred_kind: &str,
) -> AppResult<UpdateCheckResult> {
    let target_repo = validate_github_repo(repo)?;
    let url = format!("https://api.github.com/repos/{}/releases/latest", target_repo);

    let client = reqwest::Client::builder()
        .user_agent(concat!("AetheriumLauncher-Updater/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(20))
        .build()
        .map_err(|e| AppError::from(format!("Failed to build HTTP client: {}", e)))?;

    let res = client.get(&url).send().await;

    let response = match res {
        Ok(r) => r,
        Err(err) => {
            return Ok(UpdateCheckResult {
                current_version: current_version.to_string(),
                latest_version: current_version.to_string(),
                update_available: false,
                release_title: "Không thể kết nối máy chủ GitHub".to_string(),
                release_notes: format!("Lỗi kết nối kiểm tra cập nhật: {}", err),
                published_at: String::new(),
                assets: Vec::new(),
                selected_asset: None,
            });
        }
    };

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Ok(UpdateCheckResult {
            current_version: current_version.to_string(),
            latest_version: current_version.to_string(),
            update_available: false,
            release_title: if status.as_u16() == 404 {
                "Chưa có bản phát hành trên GitHub".to_string()
            } else {
                format!("GitHub API phản hồi mã {}", status)
            },
            release_notes: if status.as_u16() == 404 {
                format!(
                    "Repository '{}' hiện chưa có bản phát hành (Release) nào trên GitHub hoặc đang ở chế độ riêng tư.",
                    target_repo
                )
            } else {
                format!("Chi tiết: {}", body)
            },
            published_at: String::new(),
            assets: Vec::new(),
            selected_asset: None,
        });
    }

    let release: GithubRelease = response
        .json()
        .await
        .map_err(|e| AppError::from(format!("Failed to parse GitHub release JSON: {}", e)))?;

    let latest_version = release.tag_name.trim().trim_start_matches('v').to_string();
    let is_newer = compare_semver(current_version, &latest_version) == Ordering::Greater;

    let assets: Vec<UpdateAssetInfo> = release
        .assets
        .into_iter()
        .map(|a| UpdateAssetInfo {
            kind: classify_asset_kind(&a.name),
            name: a.name,
            download_url: a.browser_download_url,
            size: a.size,
        })
        .collect();

    // Select preferred asset (.msi or .exe)
    let pref = preferred_kind.to_lowercase();
    let selected_asset = assets
        .iter()
        .find(|a| a.kind == pref)
        .or_else(|| {
            // Fallback: if preferred msi, fallback to exe; if preferred exe, fallback to msi
            let fallback_kind = if pref == "msi" { "exe" } else { "msi" };
            assets.iter().find(|a| a.kind == fallback_kind)
        })
        .cloned();

    Ok(UpdateCheckResult {
        current_version: current_version.to_string(),
        latest_version,
        update_available: is_newer,
        release_title: release.name.unwrap_or_else(|| release.tag_name.clone()),
        release_notes: release.body.unwrap_or_default(),
        published_at: release.published_at.unwrap_or_default(),
        assets,
        selected_asset,
    })
}

/// Download installer file and launch update script, then exit current app.
pub async fn download_and_apply_update(
    app: &tauri::AppHandle,
    download_url: &str,
    file_name: &str,
    kind: &str,
    relaunch: bool,
) -> AppResult<String> {
    let validated_url = validate_update_download_url(download_url)?;
    let safe_file_name = sanitize_installer_filename(file_name, kind)?;

    let client = reqwest::Client::builder()
        .user_agent(concat!("AetheriumLauncher-Updater/", env!("CARGO_PKG_VERSION")))
        .connect_timeout(std::time::Duration::from_secs(15))
        .timeout(std::time::Duration::from_secs(300))
        .build()
        .map_err(|e| AppError::from(format!("Failed to build HTTP client: {}", e)))?;

    let res = client
        .get(validated_url)
        .send()
        .await
        .map_err(|e| AppError::from(format!("Failed to start download: {}", e)))?;

    if !res.status().is_success() {
        return Err(AppError::from(format!(
            "Download failed with HTTP status {}",
            res.status()
        )));
    }

    let total_bytes = res.content_length().unwrap_or(0);
    let temp_dir = std::env::temp_dir().join("aetherium-launcher-updater");
    tokio::fs::create_dir_all(&temp_dir).await?;

    let installer_path = temp_dir.join(&safe_file_name);
    let mut file = tokio::fs::File::create(&installer_path).await?;

    let mut stream = res.bytes_stream();
    let mut downloaded_bytes: u64 = 0;
    let started_at = Instant::now();
    let mut last_emit = Instant::now();

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| AppError::from(format!("Error while streaming installer: {}", e)))?;
        file.write_all(&chunk).await?;
        downloaded_bytes += chunk.len() as u64;

        if last_emit.elapsed().as_millis() >= 150 || downloaded_bytes == total_bytes {
            last_emit = Instant::now();
            let elapsed_sec = started_at.elapsed().as_secs_f64().max(0.001);
            let speed_bps = (downloaded_bytes as f64 / elapsed_sec) as u64;
            let percentage = if total_bytes > 0 {
                ((downloaded_bytes as f64 / total_bytes as f64) * 100.0).clamp(0.0, 100.0)
            } else {
                0.0
            };

            let progress = UpdaterProgressPayload {
                task_id: "launcher-update".to_string(),
                file_name: safe_file_name.clone(),
                bytes_downloaded: downloaded_bytes,
                total_bytes,
                percentage,
                speed_bps,
                status: "downloading".to_string(),
            };

            let _ = app.emit("launcher-update-progress", &progress);
            let _ = app.emit(
                "download-progress",
                DownloadTaskProgress {
                    task_id: "launcher-update".to_string(),
                    title: format!("Đang tải bản cập nhật: {}", safe_file_name),
                    completed_files: 0,
                    total_files: 1,
                    bytes_downloaded: downloaded_bytes,
                    total_bytes,
                    speed_bps,
                    status: "downloading".to_string(),
                },
            );
        }
    }

    file.flush().await?;
    drop(file);

    // Notify ready to install
    let ready_progress = UpdaterProgressPayload {
        task_id: "launcher-update".to_string(),
        file_name: file_name.to_string(),
        bytes_downloaded: downloaded_bytes,
        total_bytes,
        percentage: 100.0,
        speed_bps: 0,
        status: "ready_to_install".to_string(),
    };
    let _ = app.emit("launcher-update-progress", &ready_progress);

    // Get current running executable
    let current_exe = std::env::current_exe()
        .map_err(|e| AppError::from(format!("Failed to get current executable path: {}", e)))?;

    let ps_script = build_windows_updater_ps_script(&installer_path, kind, &current_exe, relaunch);

    // Execute detached script safely
    spawn_detached_installer(&ps_script, &installer_path)?;

    let installing_progress = UpdaterProgressPayload {
        task_id: "launcher-update".to_string(),
        file_name: safe_file_name,
        bytes_downloaded: downloaded_bytes,
        total_bytes: total_bytes.max(downloaded_bytes),
        percentage: 100.0,
        speed_bps: 0,
        status: "installing".to_string(),
    };
    let _ = app.emit("launcher-update-progress", &installing_progress);

    // Give the detached process a brief moment, then exit app
    let app_handle = app.clone();
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(500)).await;
        app_handle.exit(0);
    });

    Ok(format!(
        "Bắt đầu cài đặt bản cập nhật từ {}",
        installer_path.display()
    ))
}

fn ps_single_quoted(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn build_windows_updater_ps_script(
    installer_path: &Path,
    kind: &str,
    current_exe: &Path,
    relaunch: bool,
) -> String {
    let is_msi = kind.eq_ignore_ascii_case("msi")
        || installer_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("msi"))
            .unwrap_or(false);

    let installer_lit = ps_single_quoted(&installer_path.to_string_lossy());
    let exe_lit = ps_single_quoted(&current_exe.to_string_lossy());

    let install_stmt = if is_msi {
        "Start-Process -FilePath 'msiexec.exe' -ArgumentList @('/i', $installer, '/passive', '/norestart') -Wait".to_string()
    } else {
        "Start-Process -FilePath $installer -ArgumentList @('/S') -Wait".to_string()
    };

    let relaunch_stmt = if relaunch {
        format!(
            "Start-Sleep -Seconds 1; if (Test-Path -LiteralPath {exe}) {{ Start-Process -FilePath {exe} }}",
            exe = exe_lit
        )
    } else {
        String::new()
    };

    format!(
        "Start-Sleep -Seconds 2; $installer = {}; {}; {}",
        installer_lit, install_stmt, relaunch_stmt
    )
}

#[cfg(windows)]
fn spawn_detached_installer(ps_script: &str, _installer_path: &Path) -> AppResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    const DETACHED_PROCESS: u32 = 0x00000008;

    let utf16_bytes: Vec<u8> = ps_script
        .encode_utf16()
        .flat_map(|u| u.to_le_bytes())
        .collect();
    let encoded = STANDARD.encode(utf16_bytes);

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            &encoded,
        ])
        .creation_flags(CREATE_NO_WINDOW | DETACHED_PROCESS)
        .spawn()
        .map_err(|e| AppError::from(format!("Failed to spawn updater process: {}", e)))?;

    Ok(())
}

#[cfg(not(windows))]
fn spawn_detached_installer(_ps_script: &str, installer_path: &Path) -> AppResult<()> {
    std::process::Command::new("sh")
        .arg(installer_path)
        .spawn()
        .map_err(|e| AppError::from(format!("Failed to spawn updater process: {}", e)))?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_semver() {
        assert_eq!(parse_semver("0.1.0"), Some((0, 1, 0, None)));
        assert_eq!(parse_semver("v1.2.3"), Some((1, 2, 3, None)));
        assert_eq!(
            parse_semver("v0.1.1-beta.1"),
            Some((0, 1, 1, Some("beta.1".to_string())))
        );
        assert_eq!(parse_semver("2.0"), Some((2, 0, 0, None)));
    }

    #[test]
    fn test_compare_semver() {
        // Newer version available
        assert_eq!(compare_semver("0.1.0", "0.1.1"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0", "v0.2.0"), Ordering::Greater);
        assert_eq!(compare_semver("0.9.9", "1.0.0"), Ordering::Greater);
        assert_eq!(compare_semver("v0.1.0", "v0.1.1"), Ordering::Greater);

        // Same version
        assert_eq!(compare_semver("0.1.0", "0.1.0"), Ordering::Equal);
        assert_eq!(compare_semver("v0.1.0", "0.1.0"), Ordering::Equal);

        // Older version
        assert_eq!(compare_semver("0.1.1", "0.1.0"), Ordering::Less);
        assert_eq!(compare_semver("1.0.0", "0.9.9"), Ordering::Less);

        // Prerelease comparison
        assert_eq!(compare_semver("0.1.0-alpha", "0.1.0"), Ordering::Greater);
        assert_eq!(compare_semver("0.1.0", "0.1.0-alpha"), Ordering::Less);
    }

    #[test]
    fn test_classify_asset_kind() {
        assert_eq!(classify_asset_kind("Aetherium_0.1.1_x64.msi"), "msi");
        assert_eq!(classify_asset_kind("Aetherium_Setup.exe"), "exe");
        assert_eq!(classify_asset_kind("Aetherium_portable.zip"), "zip");
        assert_eq!(classify_asset_kind("checksums.txt"), "other");
    }

    #[test]
    fn test_updater_security_validation() {
        assert!(validate_github_repo("anhpt-udu-ptit/AetheriumLauncher").is_ok());
        assert!(validate_github_repo("../../users/evil").is_err());
        assert!(validate_github_repo("owner/repo?foo=1").is_err());

        assert!(validate_update_download_url("https://github.com/org/repo/releases/download/v1.0.0/app.msi").is_ok());
        assert!(validate_update_download_url("https://objects.githubusercontent.com/file.exe").is_ok());
        assert!(validate_update_download_url("http://github.com/org/repo/app.msi").is_err());
        assert!(validate_update_download_url("https://evil.example.com/payload.exe").is_err());

        assert!(sanitize_installer_filename("Aetherium_1.0.msi", "msi").is_ok());
        assert!(sanitize_installer_filename("..\\..\\startup\\evil.exe", "exe").is_err());
        assert!(sanitize_installer_filename("evil.bat", "exe").is_err());

        let ps = build_windows_updater_ps_script(
            Path::new(r"C:\Temp\aetherium & whoami.msi"),
            "msi",
            Path::new(r"C:\Program Files\Aetherium\app.exe"),
            true,
        );
        assert!(ps.contains("'C:\\Temp\\aetherium & whoami.msi'"));
    }
}
