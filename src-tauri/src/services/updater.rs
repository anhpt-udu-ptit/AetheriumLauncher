use std::cmp::Ordering;
use std::path::Path;
use std::time::Instant;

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
    #[serde(default)]
    pub sha256: Option<String>,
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

/// Validate updater download URL: HTTPS only, restricted to official GitHub release hosts,
/// and locked to `expected_repo` when pointing to `github.com`.
pub fn validate_update_download_url(raw_url: &str) -> AppResult<reqwest::Url> {
    validate_update_download_url_for_repo(raw_url, None)
}

pub fn validate_update_download_url_for_repo(
    raw_url: &str,
    expected_repo: Option<&str>,
) -> AppResult<reqwest::Url> {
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
    if host == "github.com" {
        if let Some(repo) = expected_repo.map(str::trim).filter(|s| !s.is_empty()) {
            let expected_prefix = format!("/{}/releases/download/", repo.to_ascii_lowercase());
            if !parsed.path().to_ascii_lowercase().starts_with(&expected_prefix) {
                return Err(AppError::from(format!(
                    "Update download URL does not match expected repository '{}'",
                    repo
                )));
            }
        }
    }
    Ok(parsed)
}

pub fn parse_sha256_sums(raw: &str) -> std::collections::HashMap<String, String> {
    let mut map = std::collections::HashMap::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let mut parts = trimmed.split_whitespace();
        let (Some(hash), Some(name)) = (parts.next(), parts.next()) else {
            continue;
        };
        if hash.len() == 64 && hash.chars().all(|c| c.is_ascii_hexdigit()) {
            let clean_name = name.trim_start_matches('*');
            map.insert(clean_name.to_ascii_lowercase(), hash.to_ascii_lowercase());
        }
    }
    map
}

fn verify_file_sha256_hex(path: &Path, expected_hex: &str) -> AppResult<()> {
    use sha2::{Digest, Sha256};
    let bytes = std::fs::read(path)?;
    let actual = hex::encode(Sha256::digest(&bytes));
    if !actual.eq_ignore_ascii_case(expected_hex.trim()) {
        return Err(AppError::from(format!(
            "SHA-256 verification failed for update installer (expected {}, got {})",
            expected_hex.trim(),
            actual
        )));
    }
    Ok(())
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

fn detect_installed_installer_kind(current_exe: &Path) -> Option<&'static str> {
    if let Some(parent) = current_exe.parent() {
        if parent.join("uninstall.exe").is_file() {
            return Some("exe");
        }
    }
    let lower = current_exe.to_string_lossy().to_ascii_lowercase();
    if lower.contains(r"\appdata\local\") || lower.contains("/appdata/local/") {
        return Some("exe");
    }
    if lower.contains(r"\program files") || lower.contains("/program files") {
        return Some("msi");
    }
    None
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

    let sha256_url = release
        .assets
        .iter()
        .find(|a| a.name.eq_ignore_ascii_case("SHA256SUMS.txt"))
        .map(|a| a.browser_download_url.clone());

    let mut checksums = std::collections::HashMap::new();
    if let Some(sums_url) = sha256_url {
        if let Ok(valid_sums_url) = validate_update_download_url_for_repo(&sums_url, Some(&target_repo)) {
            if let Ok(resp) = client.get(valid_sums_url).send().await {
                if resp.status().is_success() {
                    if let Ok(text) = resp.text().await {
                        if text.len() <= 256 * 1024 {
                            checksums = parse_sha256_sums(&text);
                        }
                    }
                }
            }
        }
    }

    let assets: Vec<UpdateAssetInfo> = release
        .assets
        .into_iter()
        .map(|a| {
            let sha256 = checksums.get(&a.name.to_ascii_lowercase()).cloned();
            UpdateAssetInfo {
                kind: classify_asset_kind(&a.name),
                name: a.name,
                download_url: a.browser_download_url,
                size: a.size,
                sha256,
            }
        })
        .collect();

    // Auto-match active installation type (NSIS per-user vs MSI Program Files) before user preference
    let detected_kind = std::env::current_exe()
        .ok()
        .as_deref()
        .and_then(detect_installed_installer_kind);
    let user_pref = preferred_kind.to_lowercase();
    let effective_pref = detected_kind.unwrap_or(user_pref.as_str());
    let selected_asset = assets
        .iter()
        .find(|a| a.kind == effective_pref)
        .or_else(|| assets.iter().find(|a| a.kind == user_pref))
        .or_else(|| {
            let fallback_kind = if effective_pref == "msi" { "exe" } else { "msi" };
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

/// Download installer file, verify against expected release checksum when available,
/// and launch update script, then exit current app.
pub async fn download_and_apply_update(
    app: &tauri::AppHandle,
    download_url: &str,
    file_name: &str,
    kind: &str,
    relaunch: bool,
    expected_repo: Option<&str>,
    expected_sha256: Option<&str>,
) -> AppResult<String> {
    let validated_url = validate_update_download_url_for_repo(download_url, expected_repo)?;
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
    // Unique per-run directory reduces TOCTOU tampering risk inside shared %TEMP%.
    let temp_dir = std::env::temp_dir().join(format!(
        "aetherium-launcher-updater-{}",
        uuid::Uuid::new_v4().simple()
    ));
    tokio::fs::create_dir_all(&temp_dir).await?;

    let installer_path = temp_dir.join(&safe_file_name);
    let partial_path = temp_dir.join(format!("{}.part", safe_file_name));
    let _ = tokio::fs::remove_file(&partial_path).await;
    let mut file = tokio::fs::File::create(&partial_path).await?;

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

    if downloaded_bytes == 0 || (total_bytes > 0 && downloaded_bytes != total_bytes) {
        let _ = tokio::fs::remove_file(&partial_path).await;
        return Err(AppError::from(format!(
            "Tệp cài đặt tải về chưa hoàn tất ({} / {} bytes).",
            downloaded_bytes, total_bytes
        )));
    }

    let _ = tokio::fs::remove_file(&installer_path).await;
    tokio::fs::rename(&partial_path, &installer_path)
        .await
        .map_err(|e| {
            AppError::from(format!(
                "Không thể hoàn tất tệp cài đặt {}: {}",
                installer_path.display(),
                e
            ))
        })?;

    if let Some(expected_hash) = expected_sha256.map(str::trim).filter(|s| !s.is_empty()) {
        if let Err(err) = verify_file_sha256_hex(&installer_path, expected_hash) {
            let _ = tokio::fs::remove_file(&installer_path).await;
            let _ = app.emit(
                "download-progress",
                DownloadTaskProgress {
                    task_id: "launcher-update".to_string(),
                    title: format!("Lỗi kiểm tra SHA-256: {}", safe_file_name),
                    completed_files: 0,
                    total_files: 1,
                    bytes_downloaded: downloaded_bytes,
                    total_bytes: total_bytes.max(downloaded_bytes),
                    speed_bps: 0,
                    status: "error".to_string(),
                },
            );
            return Err(err);
        }
    }

    let _ = app.emit(
        "download-progress",
        DownloadTaskProgress {
            task_id: "launcher-update".to_string(),
            title: format!("Đã tải xong bản cập nhật: {}", safe_file_name),
            completed_files: 1,
            total_files: 1,
            bytes_downloaded: downloaded_bytes,
            total_bytes: total_bytes.max(downloaded_bytes),
            speed_bps: 0,
            status: "completed".to_string(),
        },
    );

    // Notify ready to install
    let ready_progress = UpdaterProgressPayload {
        task_id: "launcher-update".to_string(),
        file_name: safe_file_name.clone(),
        bytes_downloaded: downloaded_bytes,
        total_bytes: total_bytes.max(downloaded_bytes),
        percentage: 100.0,
        speed_bps: 0,
        status: "ready_to_install".to_string(),
    };
    let _ = app.emit("launcher-update-progress", &ready_progress);

    // Get current running executable and PID so updater waits cleanly before installing
    let current_exe = std::env::current_exe()
        .map_err(|e| AppError::from(format!("Failed to get current executable path: {}", e)))?;
    let parent_pid = std::process::id();

    let ps_script =
        build_windows_updater_ps_script(&installer_path, kind, &current_exe, parent_pid, relaunch);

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

    // Give the updater script a brief moment, then exit app so files unlock cleanly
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
    parent_pid: u32,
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
    let exe_name = current_exe
        .file_name()
        .and_then(|n| n.to_str())
        .filter(|n| !n.is_empty())
        .unwrap_or("mc-launcher.exe");
    let exe_name_lit = ps_single_quoted(exe_name);
    let relaunch_lit = if relaunch { "$true" } else { "$false" };
    let is_msi_lit = if is_msi { "$true" } else { "$false" };

    format!(
        r#"$ErrorActionPreference = 'Continue'
$installer = {installer_lit}
$currentExe = {exe_lit}
$exeName = {exe_name_lit}
$parentPid = {parent_pid}
$relaunch = {relaunch_lit}
$isMsi = {is_msi_lit}
$tempDir = Split-Path -Parent $installer
$logFile = Join-Path $tempDir 'updater.log'
$msiLog = Join-Path $tempDir 'msiexec.log'
function Write-Log([string]$m) {{
  $line = '[{{0}}] {{1}}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m
  Add-Content -LiteralPath $logFile -Value $line -Encoding UTF8 -ErrorAction SilentlyContinue
}}
Set-Content -LiteralPath $logFile -Value ('=== Aetherium Updater ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ===') -Encoding UTF8 -ErrorAction SilentlyContinue
Write-Log ("installer=" + $installer + " isMsi=" + $isMsi + " currentExe=" + $currentExe + " parentPid=" + $parentPid)
$deadline = (Get-Date).AddSeconds(30)
while ((Get-Process -Id $parentPid -ErrorAction SilentlyContinue) -and ((Get-Date) -lt $deadline)) {{
  Start-Sleep -Milliseconds 250
}}
if (Get-Process -Id $parentPid -ErrorAction SilentlyContinue) {{
  Write-Log ("Stopping lingering parent pid " + $parentPid)
  Stop-Process -Id $parentPid -Force -ErrorAction SilentlyContinue
  Start-Sleep -Milliseconds 500
}}
Get-Process -ErrorAction SilentlyContinue | Where-Object {{ $_.Path -and $_.Path.Equals($currentExe, [System.StringComparison]::OrdinalIgnoreCase) }} | ForEach-Object {{
  Write-Log ("Stopping lingering launcher instance pid=" + $_.Id)
  Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
}}
Start-Sleep -Milliseconds 400
function Test-IsAdmin {{
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $pr = New-Object Security.Principal.WindowsPrincipal($id)
  return $pr.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}}
function Test-DirWritable([string]$dir) {{
  try {{
    if (-not (Test-Path -LiteralPath $dir)) {{ return $false }}
    $probe = Join-Path $dir ('.upd_probe_' + $PID)
    [IO.File]::WriteAllText($probe, '')
    Remove-Item -LiteralPath $probe -Force -ErrorAction SilentlyContinue
    return $true
  }} catch {{
    return $false
  }}
}}
function Format-WinArgs([string[]]$items) {{
  return (($items | ForEach-Object {{
    if ($_ -match '[\s"]') {{ '"' + ($_ -replace '"', '\"') + '"' }} else {{ $_ }}
  }}) -join ' ')
}}
function Read-MsiExitCode([string]$logPath) {{
  if (-not (Test-Path -LiteralPath $logPath)) {{ return $null }}
  $m = Select-String -LiteralPath $logPath -Pattern 'MainEngineThread is returning (\d+)' -ErrorAction SilentlyContinue | Select-Object -Last 1
  if ($m) {{ return [int]$m.Matches[0].Groups[1].Value }}
  $ok = Select-String -LiteralPath $logPath -Pattern 'Installation completed successfully\.|Configuration completed successfully\.|Reconfiguration success or error status: 0\.' -ErrorAction SilentlyContinue | Select-Object -Last 1
  if ($ok) {{ return 0 }}
  return $null
}}
function Invoke-Step([string]$file, [string[]]$argList, [bool]$elevate, [bool]$checkMsiLog) {{
  $argStr = Format-WinArgs $argList
  Write-Log ("Exec elevate=" + $elevate + ": " + $file + " " + $argStr)
  try {{
    if ($elevate -and -not (Test-IsAdmin)) {{
      $p = Start-Process -FilePath $file -ArgumentList $argStr -Verb RunAs -Wait -PassThru -ErrorAction Stop
    }} else {{
      $p = Start-Process -FilePath $file -ArgumentList $argStr -Wait -PassThru -ErrorAction Stop
    }}
    if ($null -ne $p -and $null -ne $p.ExitCode) {{ return [int]$p.ExitCode }}
    if ($checkMsiLog) {{
      $parsed = Read-MsiExitCode $msiLog
      if ($null -ne $parsed) {{ return $parsed }}
    }}
    return 0
  }} catch {{
    Write-Log ("Exec exception: " + $_.Exception.Message)
    return -1
  }}
}}
$currentDir = Split-Path -Parent $currentExe
$isAdmin = Test-IsAdmin
$needsAdmin = (-not $isAdmin) -and ($isMsi -or ($currentDir -like ($env:ProgramFiles + '*')) -or (${{env:ProgramFiles(x86)}} -and $currentDir -like (${{env:ProgramFiles(x86)}} + '*')) -or (-not (Test-DirWritable $currentDir)))
$exitCode = -1
if ($isMsi) {{
  if (Test-Path -LiteralPath $msiLog) {{ Remove-Item -LiteralPath $msiLog -Force -ErrorAction SilentlyContinue }}
  $exitCode = Invoke-Step 'msiexec.exe' @('/i', $installer, '/passive', '/norestart', '/l*v', $msiLog) $needsAdmin $true
  Write-Log ("MSI initial exit=" + $exitCode)
  if ($exitCode -in @(5, 740, 1603, 1625, 1925) -and -not $needsAdmin) {{
    $exitCode = Invoke-Step 'msiexec.exe' @('/i', $installer, '/passive', '/norestart', '/l*v', $msiLog) $true $true
    Write-Log ("MSI elevated retry exit=" + $exitCode)
  }}
  if ($exitCode -eq 1638) {{
    Write-Log 'Detected MSI 1638; retrying with REINSTALL=ALL REINSTALLMODE=vomus'
    $exitCode = Invoke-Step 'msiexec.exe' @('/i', $installer, 'REINSTALL=ALL', 'REINSTALLMODE=vomus', '/passive', '/norestart', '/l*v', $msiLog) $true $true
    Write-Log ("MSI reinstall retry exit=" + $exitCode)
    if ($exitCode -eq 1638) {{
      $regRoots = @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')
      $oldEntry = Get-ItemProperty -Path $regRoots -ErrorAction SilentlyContinue | Where-Object {{ $_.DisplayName -match 'Aetherium Launcher|^MC Launcher$' -and $_.UninstallString -match '\{{[0-9A-Fa-f-]+\}}' }} | Select-Object -First 1
      if ($oldEntry -and $oldEntry.UninstallString -match '\{{[0-9A-Fa-f-]+\}}') {{
        $oldCode = $Matches[0]
        Write-Log ("Uninstalling conflicting MSI product " + $oldCode)
        $uExit = Invoke-Step 'msiexec.exe' @('/x', $oldCode, '/passive', '/norestart') $true $false
        Write-Log ("Uninstall exit=" + $uExit)
        if ($uExit -in @(0, 3010, 1641, 1605)) {{
          $exitCode = Invoke-Step 'msiexec.exe' @('/i', $installer, '/passive', '/norestart', '/l*v', $msiLog) $true $true
          Write-Log ("MSI post-uninstall install exit=" + $exitCode)
        }}
      }}
    }}
  }}
}} else {{
  $exitCode = Invoke-Step $installer @('/S') $needsAdmin $false
  Write-Log ("NSIS initial exit=" + $exitCode)
  if ($exitCode -in @(5, 740, 1603, 1925) -and -not $needsAdmin) {{
    $exitCode = Invoke-Step $installer @('/S') $true $false
    Write-Log ("NSIS elevated retry exit=" + $exitCode)
  }}
}}
Write-Log ("Final installer exit=" + $exitCode)
function Resolve-TargetExe {{
  $cands = New-Object System.Collections.Generic.List[string]
  $regRoots = @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')
  Get-ItemProperty -Path $regRoots -ErrorAction SilentlyContinue | Where-Object {{ $_.DisplayName -match 'Aetherium Launcher|^MC Launcher$' -and $_.InstallLocation }} | ForEach-Object {{
    $loc = ($_.InstallLocation -as [string]).Trim().Trim('"')
    if ($loc) {{
      $cands.Add((Join-Path $loc $exeName))
      $cands.Add((Join-Path $loc 'mc-launcher.exe'))
    }}
  }}
  if ($env:ProgramFiles) {{
    $cands.Add((Join-Path $env:ProgramFiles ('Aetherium Launcher\' + $exeName)))
    $cands.Add((Join-Path $env:ProgramFiles 'Aetherium Launcher\mc-launcher.exe'))
    $cands.Add((Join-Path $env:ProgramFiles ('MC Launcher\' + $exeName)))
  }}
  if ($env:LOCALAPPDATA) {{
    $cands.Add((Join-Path $env:LOCALAPPDATA ('Aetherium Launcher\' + $exeName)))
    $cands.Add((Join-Path $env:LOCALAPPDATA 'Aetherium Launcher\mc-launcher.exe'))
    $cands.Add((Join-Path $env:LOCALAPPDATA ('MC Launcher\' + $exeName)))
  }}
  $cands.Add($currentExe)
  $best = $null
  $bestVer = [uint64]0
  $bestPref = 0
  $hasBest = $false
  $seen = @{{}}
  foreach ($p in $cands) {{
    if (-not $p) {{ continue }}
    $norm = $p.Trim()
    if ($seen.ContainsKey($norm.ToLowerInvariant())) {{ continue }}
    $seen[$norm.ToLowerInvariant()] = $true
    if (-not (Test-Path -LiteralPath $norm -PathType Leaf)) {{ continue }}
    try {{
      $vi = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($norm)
      $ver64 = (([uint64]$vi.FileMajorPart) -shl 48) -bor (([uint64]$vi.FileMinorPart) -shl 32) -bor (([uint64]$vi.FileBuildPart) -shl 16) -bor ([uint64]$vi.FilePrivatePart)
      $pref = 0
      if ($isMsi -and $env:ProgramFiles -and $norm.StartsWith($env:ProgramFiles, [System.StringComparison]::OrdinalIgnoreCase)) {{ $pref = 2 }}
      elseif ((-not $isMsi) -and $env:LOCALAPPDATA -and $norm.StartsWith($env:LOCALAPPDATA, [System.StringComparison]::OrdinalIgnoreCase)) {{ $pref = 2 }}
      elseif ($norm.Equals($currentExe, [System.StringComparison]::OrdinalIgnoreCase)) {{ $pref = 1 }}
      if ((-not $hasBest) -or ($ver64 -gt $bestVer) -or (($ver64 -eq $bestVer) -and ($pref -gt $bestPref))) {{
        $hasBest = $true
        $bestVer = $ver64
        $bestPref = $pref
        $best = $norm
      }}
    }} catch {{
      if (-not $best) {{ $best = $norm }}
    }}
  }}
  return $best
}}
if ($exitCode -in @(0, 3010, 1641)) {{
  if ($relaunch) {{
    $targetExe = Resolve-TargetExe
    Write-Log ("Relaunching targetExe=" + $targetExe)
    if ($targetExe -and (Test-Path -LiteralPath $targetExe -PathType Leaf)) {{
      Start-Sleep -Milliseconds 600
      Start-Process -FilePath $targetExe
    }}
  }}
}} else {{
  Write-Log 'Update failed; suppressing relaunch of stale binary.'
  try {{
    Add-Type -AssemblyName PresentationFramework -ErrorAction Stop
    [System.Windows.MessageBox]::Show("Cập nhật Aetherium Launcher không thành công (mã lỗi: $exitCode).`nVui lòng kiểm tra log tại: $logFile", 'Aetherium Updater', [System.Windows.MessageBoxButton]::OK, [System.Windows.MessageBoxImage]::Error) | Out-Null
  }} catch {{}}
}}"#
    )
}

#[cfg(windows)]
fn spawn_detached_installer(ps_script: &str, installer_path: &Path) -> AppResult<()> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    const CREATE_NEW_PROCESS_GROUP: u32 = 0x00000200;

    let temp_dir = std::env::temp_dir().join("aetherium-launcher-updater");
    let script_dir = installer_path.parent().unwrap_or(&temp_dir);
    std::fs::create_dir_all(script_dir)?;
    let script_path = script_dir.join("apply_update.ps1");

    // Prepend UTF-8 BOM so Windows PowerShell 5.1 parses Unicode text cleanly under -File
    let mut content = Vec::with_capacity(ps_script.len() + 3);
    content.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
    content.extend_from_slice(ps_script.as_bytes());
    std::fs::write(&script_path, content).map_err(|e| {
        AppError::from(format!(
            "Failed to write updater script {}: {}",
            script_path.display(),
            e
        ))
    })?;

    std::process::Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-File",
        ])
        .arg(&script_path)
        .creation_flags(CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP)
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
        assert!(validate_update_download_url_for_repo(
            "https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/download/v1.0.0/app.msi",
            Some("anhpt-udu-ptit/AetheriumLauncher")
        )
        .is_ok());
        assert!(validate_update_download_url_for_repo(
            "https://github.com/evil/other/releases/download/v1.0.0/app.msi",
            Some("anhpt-udu-ptit/AetheriumLauncher")
        )
        .is_err());

        let sums = parse_sha256_sums(
            "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef  Aetherium-Launcher-v1.0.0-windows-x64.msi\n\
             invalid line\n\
             fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210 *setup.exe",
        );
        assert_eq!(sums.len(), 2);
        assert_eq!(
            sums.get("aetherium-launcher-v1.0.0-windows-x64.msi").map(String::as_str),
            Some("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
        );
        assert_eq!(
            sums.get("setup.exe").map(String::as_str),
            Some("fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210")
        );

        assert!(sanitize_installer_filename("Aetherium_1.0.msi", "msi").is_ok());
        assert!(sanitize_installer_filename("..\\..\\startup\\evil.exe", "exe").is_err());
        assert!(sanitize_installer_filename("evil.bat", "exe").is_err());

        assert_eq!(
            detect_installed_installer_kind(Path::new(
                r"C:\Users\Test\AppData\Local\Aetherium Launcher\mc-launcher.exe"
            )),
            Some("exe")
        );
        assert_eq!(
            detect_installed_installer_kind(Path::new(
                r"C:\Program Files\Aetherium Launcher\mc-launcher.exe"
            )),
            Some("msi")
        );

        let msi_ps = build_windows_updater_ps_script(
            Path::new(r"C:\Temp\aetherium & whoami.msi"),
            "msi",
            Path::new(r"C:\Program Files\Aetherium\app.exe"),
            4242,
            true,
        );
        assert!(msi_ps.contains("'C:\\Temp\\aetherium & whoami.msi'"));
        assert!(msi_ps.contains("$parentPid = 4242"));
        assert!(msi_ps.contains("-Verb RunAs"));
        assert!(msi_ps.contains("REINSTALL=ALL"));
        assert!(msi_ps.contains("Resolve-TargetExe"));
        assert!(msi_ps.contains(".Trim('\"')"));
        assert!(msi_ps.contains("$_.Path.Equals($currentExe"));

        let exe_ps = build_windows_updater_ps_script(
            Path::new(r"C:\Temp\Aetherium-Setup.exe"),
            "exe",
            Path::new(r"C:\Users\Test\AppData\Local\Aetherium\app.exe"),
            9001,
            true,
        );
        assert!(exe_ps.contains("'C:\\Temp\\Aetherium-Setup.exe'"));
        assert!(exe_ps.contains("$isMsi = $false"));
        assert!(exe_ps.contains("@('/S')"));
    }
}
