use std::collections::{BTreeMap, HashSet};
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::sync::OnceCell;
use zip::ZipArchive;

use crate::error::{AppError, AppResult};
use crate::services::content::curseforge::require_api_key;
use crate::services::downloader::shared_http_client;

const CURSEFORGE_API_BASE: &str = "https://api.curseforge.com/v1";
const BEDROCK_GAME_ID: &str = "78022";
const HORIZON_LATEST_RELEASE_API: &str =
    "https://api.github.com/repos/horizon-rust/horizon/releases/latest";
const MAX_BEDROCK_ARCHIVE_BYTES: u64 = 512 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
pub enum BedrockEditionKind {
    #[default]
    Release,
    Preview,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BedrockEnvironmentStatus {
    pub release_installed: bool,
    pub release_version: Option<String>,
    pub release_data_dir: Option<String>,
    pub preview_installed: bool,
    pub preview_version: Option<String>,
    pub preview_data_dir: Option<String>,
    pub horizon_installed: bool,
    pub horizon_exe_path: Option<String>,
    pub horizon_latest_version: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstalledBedrockPack {
    pub folder_name: String,
    pub pack_type: String,
    pub name: String,
    pub description: String,
    pub version: String,
    pub uuid: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BedrockAddonSearchItem {
    pub id: u64,
    pub slug: String,
    pub name: String,
    pub summary: String,
    pub author: String,
    pub download_count: u64,
    pub icon_url: Option<String>,
    pub website_url: Option<String>,
    pub category: String,
    pub latest_file_id: Option<u64>,
    pub latest_file_name: Option<String>,
    pub latest_download_url: Option<String>,
    pub game_versions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BedrockInstallResult {
    pub installed_packs: Vec<String>,
    pub target_dir: String,
    pub pack_kind_summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HorizonReleaseInfo {
    pub version: String,
    pub release_name: String,
    pub html_url: String,
    pub windows_asset_name: Option<String>,
    pub windows_download_url: Option<String>,
}

#[derive(Debug, Clone)]
struct CfBedrockCategory {
    id: u32,
    class_id: Option<u32>,
    is_class: bool,
    name: String,
    slug: String,
}

static BEDROCK_CATEGORIES_CACHE: OnceCell<Vec<CfBedrockCategory>> = OnceCell::const_new();

fn sanitize_folder_name(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect();
    let cleaned = cleaned.replace("..", "_").trim().trim_matches('.').to_string();
    if cleaned.is_empty() {
        fallback.to_string()
    } else {
        cleaned
    }
}

fn sanitize_zip_entry_rel(raw: &str) -> AppResult<PathBuf> {
    let normalized = raw.replace('\\', "/");
    if normalized.starts_with('/') || normalized.contains(':') || normalized.chars().any(|c| c.is_control()) {
        return Err(AppError::from(format!("Unsafe archive entry path: {}", raw)));
    }
    let mut rel = PathBuf::new();
    for seg in normalized.split('/') {
        if seg.is_empty() || seg == "." {
            continue;
        }
        if seg == ".." {
            return Err(AppError::from(format!("Archive path traversal blocked: {}", raw)));
        }
        rel.push(seg);
    }
    Ok(rel)
}

pub fn resolve_bedrock_data_dir(edition: BedrockEditionKind) -> Option<PathBuf> {
    let local_app = dirs::data_local_dir();
    let roaming_app = dirs::data_dir();

    let candidates: Vec<PathBuf> = match edition {
        BedrockEditionKind::Release => {
            let mut v = Vec::new();
            if let Some(ref l) = local_app {
                v.push(
                    l.join("Packages")
                        .join("Microsoft.MinecraftUWP_8wekyb3d8bbwe")
                        .join("LocalState")
                        .join("games")
                        .join("com.mojang"),
                );
            }
            if let Some(ref r) = roaming_app {
                v.push(
                    r.join("Minecraft Bedrock")
                        .join("Users")
                        .join("Shared")
                        .join("games")
                        .join("com.mojang"),
                );
            }
            v
        }
        BedrockEditionKind::Preview => {
            let mut v = Vec::new();
            if let Some(ref l) = local_app {
                v.push(
                    l.join("Packages")
                        .join("Microsoft.MinecraftWindowsBeta_8wekyb3d8bbwe")
                        .join("LocalState")
                        .join("games")
                        .join("com.mojang"),
                );
            }
            if let Some(ref r) = roaming_app {
                v.push(
                    r.join("Minecraft Bedrock Preview")
                        .join("Users")
                        .join("Shared")
                        .join("games")
                        .join("com.mojang"),
                );
            }
            v
        }
    };

    for c in &candidates {
        if c.is_dir() {
            return Some(c.clone());
        }
    }
    candidates.into_iter().next()
}

fn detect_uwp_bedrock(package_name: &str) -> (bool, Option<String>) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let script = format!(
            "(Get-AppxPackage -Name '{}' -ErrorAction SilentlyContinue | Select-Object -First 1).Version",
            package_name
        );
        let Ok(output) = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return (false, None);
        };
        if !output.status.success() {
            return (false, None);
        }
        let ver = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if ver.is_empty() {
            (false, None)
        } else {
            (true, Some(ver))
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = package_name;
        (false, None)
    }
}

pub fn detect_horizon_exe(custom_path: Option<&str>) -> Option<PathBuf> {
    if let Some(raw) = custom_path.map(str::trim).filter(|s| !s.is_empty()) {
        let p = PathBuf::from(raw);
        if p.is_file()
            && p.extension()
                .and_then(|e| e.to_str())
                .is_some_and(|e| e.eq_ignore_ascii_case("exe"))
        {
            return Some(p);
        }
    }

    let mut candidates = Vec::new();
    if let Some(local) = dirs::data_local_dir() {
        candidates.push(local.join("Programs").join("Horizon").join("Horizon.exe"));
        candidates.push(local.join("Programs").join("Horizon").join("horizon-launcher.exe"));
        candidates.push(local.join("Programs").join("horizon-launcher").join("horizon-launcher.exe"));
        candidates.push(local.join("Horizon").join("Horizon.exe"));
        candidates.push(local.join("Horizon").join("horizon.exe"));
    }
    if let Ok(pf) = std::env::var("ProgramFiles") {
        let base = PathBuf::from(pf);
        candidates.push(base.join("Horizon").join("Horizon.exe"));
        candidates.push(base.join("Horizon").join("horizon-launcher.exe"));
    }

    candidates.into_iter().find(|p| p.is_file())
}

pub fn get_environment_status(custom_horizon_path: Option<&str>) -> BedrockEnvironmentStatus {
    let (mut rel_installed, rel_ver) = detect_uwp_bedrock("Microsoft.MinecraftUWP");
    let rel_dir = resolve_bedrock_data_dir(BedrockEditionKind::Release);
    if !rel_installed && rel_dir.as_ref().is_some_and(|d| d.is_dir()) {
        rel_installed = true;
    }

    let (mut prev_installed, prev_ver) = detect_uwp_bedrock("Microsoft.MinecraftWindowsBeta");
    let prev_dir = resolve_bedrock_data_dir(BedrockEditionKind::Preview);
    if !prev_installed && prev_dir.as_ref().is_some_and(|d| d.is_dir()) {
        prev_installed = true;
    }

    let horizon_exe = detect_horizon_exe(custom_horizon_path);

    BedrockEnvironmentStatus {
        release_installed: rel_installed,
        release_version: rel_ver,
        release_data_dir: rel_dir.map(|p| p.to_string_lossy().to_string()),
        preview_installed: prev_installed,
        preview_version: prev_ver,
        preview_data_dir: prev_dir.map(|p| p.to_string_lossy().to_string()),
        horizon_installed: horizon_exe.is_some(),
        horizon_exe_path: horizon_exe.map(|p| p.to_string_lossy().to_string()),
        horizon_latest_version: None,
    }
}

pub fn launch_bedrock(edition: BedrockEditionKind) -> AppResult<()> {
    #[cfg(target_os = "windows")]
    {
        let uri = match edition {
            BedrockEditionKind::Release => "minecraft://",
            BedrockEditionKind::Preview => "minecraft-preview://",
        };
        std::process::Command::new("explorer")
            .arg(uri)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to launch Bedrock ({}): {}", uri, e)))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = edition;
        Err(AppError::from("Minecraft Bedrock launch is only supported on Windows"))
    }
}

pub fn open_bedrock_data_dir(edition: BedrockEditionKind, subpath: Option<&str>) -> AppResult<()> {
    let base = resolve_bedrock_data_dir(edition)
        .ok_or_else(|| AppError::from("Could not resolve Bedrock com.mojang directory"))?;
    let target = match subpath.map(str::trim).filter(|s| !s.is_empty()) {
        Some(sub) => {
            let rel = sanitize_zip_entry_rel(sub)?;
            base.join(rel)
        }
        None => base,
    };
    std::fs::create_dir_all(&target)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open Explorer: {}", e)))?;
    }
    Ok(())
}

pub fn launch_horizon(custom_path: Option<&str>) -> AppResult<String> {
    let exe = detect_horizon_exe(custom_path).ok_or_else(|| {
        AppError::from(
            "Không tìm thấy Horizon Client (.exe) trên máy. Hãy tải từ playhorizon.dev hoặc chọn đường dẫn file Horizon.exe.",
        )
    })?;
    let mut cmd = std::process::Command::new(&exe);
    if let Some(parent) = exe.parent() {
        cmd.current_dir(parent);
    }
    cmd.spawn()
        .map_err(|e| AppError::from(format!("Failed to launch Horizon: {}", e)))?;
    Ok(exe.to_string_lossy().to_string())
}

pub async fn fetch_horizon_latest_release() -> AppResult<HorizonReleaseInfo> {
    let resp = shared_http_client()
        .get(HORIZON_LATEST_RELEASE_API)
        .header("Accept", "application/vnd.github+json")
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;

    let val: Value = resp.json().await?;
    let version = val
        .get("tag_name")
        .and_then(|v| v.as_str())
        .unwrap_or("latest")
        .to_string();
    let release_name = val
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&version)
        .to_string();
    let html_url = val
        .get("html_url")
        .and_then(|v| v.as_str())
        .unwrap_or("https://playhorizon.dev")
        .to_string();

    let mut windows_asset_name = None;
    let mut windows_download_url = None;
    if let Some(assets) = val.get("assets").and_then(|v| v.as_array()) {
        for asset in assets {
            let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let lower = name.to_ascii_lowercase();
            if (lower.ends_with(".exe") || (lower.contains("win") && lower.ends_with(".zip")))
                && !lower.contains("arm64")
            {
                windows_asset_name = Some(name.to_string());
                windows_download_url = asset
                    .get("browser_download_url")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string());
                break;
            }
        }
    }

    Ok(HorizonReleaseInfo {
        version,
        release_name,
        html_url,
        windows_asset_name,
        windows_download_url,
    })
}

async fn fetch_bedrock_categories(api_key: &str) -> Vec<CfBedrockCategory> {
    let url = format!("{}/categories?gameId={}", CURSEFORGE_API_BASE, BEDROCK_GAME_ID);
    let Ok(resp) = shared_http_client()
        .get(&url)
        .header("x-api-key", api_key)
        .timeout(Duration::from_secs(15))
        .send()
        .await
    else {
        return Vec::new();
    };
    if !resp.status().is_success() {
        return Vec::new();
    }
    let Ok(val) = resp.json::<Value>().await else {
        return Vec::new();
    };
    let mut out = Vec::new();
    if let Some(arr) = val.get("data").and_then(|v| v.as_array()) {
        for item in arr {
            let id = item.get("id").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
            if id == 0 {
                continue;
            }
            out.push(CfBedrockCategory {
                id,
                class_id: item.get("classId").and_then(|v| v.as_u64()).map(|n| n as u32),
                is_class: item.get("isClass").and_then(|v| v.as_bool()).unwrap_or(false),
                name: item.get("name").and_then(|v| v.as_str()).unwrap_or("").to_string(),
                slug: item.get("slug").and_then(|v| v.as_str()).unwrap_or("").to_string(),
            });
        }
    }
    out
}

async fn resolve_bedrock_class_id(api_key: &str, category_filter: &str) -> Option<u32> {
    let filter_lower = category_filter.trim().to_ascii_lowercase();
    if filter_lower.is_empty() || filter_lower == "all" {
        return None;
    }
    let cats = BEDROCK_CATEGORIES_CACHE
        .get_or_init(|| async { fetch_bedrock_categories(api_key).await })
        .await;

    let needles: &[&str] = match filter_lower.as_str() {
        "addons" => &["addon", "behavior"],
        "resourcepacks" => &["texture", "resource"],
        "worlds" => &["world", "map"],
        _ => return None,
    };

    for cat in cats.iter().filter(|c| c.is_class) {
        let name_l = cat.name.to_ascii_lowercase();
        let slug_l = cat.slug.to_ascii_lowercase();
        if needles.iter().any(|n| name_l.contains(n) || slug_l.contains(n)) {
            return Some(cat.id);
        }
    }
    for cat in cats {
        let name_l = cat.name.to_ascii_lowercase();
        let slug_l = cat.slug.to_ascii_lowercase();
        if needles.iter().any(|n| name_l.contains(n) || slug_l.contains(n)) {
            return cat.class_id.or(Some(cat.id));
        }
    }
    None
}

pub async fn search_bedrock_addons(
    api_key_opt: Option<&str>,
    query: &str,
    category_filter: &str,
    offset: u32,
    limit: u32,
) -> AppResult<Vec<BedrockAddonSearchItem>> {
    let api_key = require_api_key(api_key_opt)?;
    let class_id = resolve_bedrock_class_id(api_key, category_filter).await;

    let page_size = limit.clamp(1, 30);
    let mut query_params: Vec<(&str, String)> = vec![
        ("gameId", BEDROCK_GAME_ID.to_string()),
        ("sortField", "2".to_string()),
        ("sortOrder", "desc".to_string()),
        ("index", offset.to_string()),
        ("pageSize", page_size.to_string()),
    ];
    if let Some(cid) = class_id {
        query_params.push(("classId", cid.to_string()));
    }
    if !query.trim().is_empty() {
        query_params.push(("searchFilter", query.trim().to_string()));
    }

    let resp = shared_http_client()
        .get(format!("{}/mods/search", CURSEFORGE_API_BASE))
        .header("x-api-key", api_key)
        .query(&query_params)
        .timeout(Duration::from_secs(20))
        .send()
        .await?
        .error_for_status()?;

    let val: Value = resp.json().await?;
    let mut results = Vec::new();
    let Some(items) = val.get("data").and_then(|v| v.as_array()) else {
        return Ok(results);
    };

    for item in items {
        let id = item.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
        if id == 0 {
            continue;
        }
        let slug = item.get("slug").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let name = item.get("name").and_then(|v| v.as_str()).unwrap_or("Addon").to_string();
        let summary = item.get("summary").and_then(|v| v.as_str()).unwrap_or("").to_string();
        let author = item
            .get("authors")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|a| a.get("name"))
            .and_then(|s| s.as_str())
            .unwrap_or("Unknown")
            .to_string();
        let download_count = item.get("downloadCount").and_then(|v| v.as_u64()).unwrap_or(0);
        let icon_url = item
            .get("logo")
            .and_then(|l| l.get("thumbnailUrl").or_else(|| l.get("url")))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let website_url = item
            .get("links")
            .and_then(|l| l.get("websiteUrl"))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let category = item
            .get("categories")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|c| c.get("name"))
            .and_then(|s| s.as_str())
            .unwrap_or("Bedrock")
            .to_string();

        let latest_files = item
            .get("latestFiles")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();

        let chosen_file = latest_files
            .iter()
            .find(|f| {
                let fname = f.get("fileName").and_then(|s| s.as_str()).unwrap_or("").to_ascii_lowercase();
                fname.ends_with(".mcaddon") || fname.ends_with(".mcpack") || fname.ends_with(".mcworld")
            })
            .or_else(|| latest_files.first());

        let latest_file_id = chosen_file.and_then(|f| f.get("id")).and_then(|v| v.as_u64());
        let latest_file_name = chosen_file
            .and_then(|f| f.get("fileName"))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let latest_download_url = chosen_file
            .and_then(|f| f.get("downloadUrl"))
            .and_then(|s| s.as_str())
            .map(|s| s.to_string());
        let game_versions = chosen_file
            .and_then(|f| f.get("gameVersions"))
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|s| s.as_str().map(|x| x.to_string()))
                    .take(4)
                    .collect()
            })
            .unwrap_or_default();

        results.push(BedrockAddonSearchItem {
            id,
            slug,
            name,
            summary,
            author,
            download_count,
            icon_url,
            website_url,
            category,
            latest_file_id,
            latest_file_name,
            latest_download_url,
            game_versions,
        });
    }

    Ok(results)
}

pub fn classify_pack_manifest(manifest_json: &str) -> (&'static str, String, String, String, String) {
    let Ok(val) = serde_json::from_str::<Value>(manifest_json) else {
        return (
            "behavior_packs",
            "Unnamed Pack".to_string(),
            String::new(),
            "1.0.0".to_string(),
            String::new(),
        );
    };

    let header = val.get("header");
    let name = header
        .and_then(|h| h.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Unnamed Pack")
        .to_string();
    let description = header
        .and_then(|h| h.get("description"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let uuid = header
        .and_then(|h| h.get("uuid"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let version = header
        .and_then(|h| h.get("version"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|n| n.as_u64().map(|x| x.to_string()))
                .collect::<Vec<_>>()
                .join(".")
        })
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "1.0.0".to_string());

    let mut pack_type = "behavior_packs";
    if let Some(modules) = val.get("modules").and_then(|m| m.as_array()) {
        for m in modules {
            let mtype = m
                .get("type")
                .and_then(|t| t.as_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if mtype == "resources" {
                pack_type = "resource_packs";
                break;
            }
            if mtype == "data" || mtype == "script" {
                pack_type = "behavior_packs";
                break;
            }
        }
    }

    (pack_type, name, description, version, uuid)
}

pub fn install_bedrock_archive_bytes(
    com_mojang_dir: &Path,
    archive_name: &str,
    bytes: &[u8],
) -> AppResult<BedrockInstallResult> {
    install_bedrock_archive_inner(com_mojang_dir, archive_name, bytes, 0)
}

fn install_bedrock_archive_inner(
    com_mojang_dir: &Path,
    archive_name: &str,
    bytes: &[u8],
    depth: u8,
) -> AppResult<BedrockInstallResult> {
    if depth > 2 {
        return Err(AppError::from("Nested Bedrock archive exceeds max depth"));
    }
    let cursor = Cursor::new(bytes);
    let mut archive = ZipArchive::new(cursor)?;

    let mut entry_paths: Vec<PathBuf> = Vec::with_capacity(archive.len());
    let mut total_uncompressed: u64 = 0;

    for idx in 0..archive.len() {
        let entry = archive.by_index(idx)?;
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > MAX_BEDROCK_ARCHIVE_BYTES {
            return Err(AppError::from("Bedrock archive exceeds 512 MB safety limit"));
        }
        let rel = sanitize_zip_entry_rel(entry.name())?;
        entry_paths.push(rel);
    }

    let archive_stem = Path::new(archive_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("addon_pack");
    let lower_name = archive_name.to_ascii_lowercase();

    // Case 1: World archive (.mcworld or contains level.dat)
    let has_level_dat = entry_paths
        .iter()
        .any(|p| p.file_name().and_then(|s| s.to_str()).is_some_and(|f| f.eq_ignore_ascii_case("level.dat")));
    if lower_name.ends_with(".mcworld") || has_level_dat {
        let world_folder = sanitize_folder_name(archive_stem, "Imported_World");
        let dest_root = com_mojang_dir.join("minecraftWorlds").join(&world_folder);
        std::fs::create_dir_all(&dest_root)?;

        // If all entries share a single top-level folder containing level.dat, strip it
        let strip_prefix: Option<PathBuf> = entry_paths
            .iter()
            .find(|p| p.file_name().and_then(|s| s.to_str()).is_some_and(|f| f.eq_ignore_ascii_case("level.dat")))
            .and_then(|p| p.parent())
            .filter(|p| !p.as_os_str().is_empty())
            .map(|p| p.to_path_buf());

        for idx in 0..archive.len() {
            let mut entry = archive.by_index(idx)?;
            if entry.is_dir() {
                continue;
            }
            let rel = sanitize_zip_entry_rel(entry.name())?;
            let final_rel = match &strip_prefix {
                Some(pref) => rel.strip_prefix(pref).unwrap_or(&rel).to_path_buf(),
                None => rel,
            };
            if final_rel.as_os_str().is_empty() {
                continue;
            }
            let out_path = dest_root.join(final_rel);
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out_file = File::create(&out_path)?;
            std::io::copy(&mut entry, &mut out_file)?;
        }

        return Ok(BedrockInstallResult {
            installed_packs: vec![format!("minecraftWorlds/{}", world_folder)],
            target_dir: dest_root.to_string_lossy().to_string(),
            pack_kind_summary: "World".to_string(),
        });
    }

    // Case 2: Nested .mcpack / .zip files inside a .mcaddon bundle
    let nested_pack_indices: Vec<(usize, String)> = (0..archive.len())
        .filter_map(|idx| {
            let rel = &entry_paths[idx];
            let fname = rel.file_name()?.to_str()?;
            let fl = fname.to_ascii_lowercase();
            if fl.ends_with(".mcpack") || fl.ends_with(".mcworld") || fl.ends_with(".zip") {
                Some((idx, fname.to_string()))
            } else {
                None
            }
        })
        .collect();

    if !nested_pack_indices.is_empty() {
        let mut installed_packs = Vec::new();
        for (idx, fname) in nested_pack_indices {
            let mut buf = Vec::new();
            {
                let mut entry = archive.by_index(idx)?;
                entry.read_to_end(&mut buf)?;
            }
            let sub_res = install_bedrock_archive_inner(com_mojang_dir, &fname, &buf, depth + 1)?;
            installed_packs.extend(sub_res.installed_packs);
        }
        return Ok(BedrockInstallResult {
            installed_packs,
            target_dir: com_mojang_dir.to_string_lossy().to_string(),
            pack_kind_summary: "Addon Bundle (.mcaddon)".to_string(),
        });
    }

    // Case 3: Direct manifest.json pack(s) (root or subfolder packs inside .mcaddon/.mcpack/.zip)
    let mut pack_roots: BTreeMap<PathBuf, String> = BTreeMap::new();
    for idx in 0..archive.len() {
        let rel = &entry_paths[idx];
        if rel
            .file_name()
            .and_then(|s| s.to_str())
            .is_some_and(|f| f.eq_ignore_ascii_case("manifest.json"))
        {
            let mut raw_manifest = String::new();
            let mut entry = archive.by_index(idx)?;
            entry.read_to_string(&mut raw_manifest)?;
            let parent = rel.parent().unwrap_or_else(|| Path::new("")).to_path_buf();
            pack_roots.insert(parent, raw_manifest);
        }
    }

    if pack_roots.is_empty() {
        return Err(AppError::from(
            "Không tìm thấy manifest.json, .mcpack hoặc level.dat hợp lệ trong gói Bedrock.",
        ));
    }

    let mut installed_packs = Vec::new();
    let mut kinds = HashSet::new();

    for (root_rel, manifest_raw) in &pack_roots {
        let (pack_type, manifest_name, _, _, _) = classify_pack_manifest(manifest_raw);
        let default_name = if root_rel.as_os_str().is_empty() {
            archive_stem.to_string()
        } else {
            root_rel
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or(archive_stem)
                .to_string()
        };
        let clean_name = if manifest_name != "Unnamed Pack" && !manifest_name.starts_with("pack.") {
            sanitize_folder_name(&manifest_name, &default_name)
        } else {
            sanitize_folder_name(&default_name, "Bedrock_Pack")
        };

        let dest_root = com_mojang_dir.join(pack_type).join(&clean_name);
        std::fs::create_dir_all(&dest_root)?;

        for idx in 0..archive.len() {
            let mut entry = archive.by_index(idx)?;
            if entry.is_dir() {
                continue;
            }
            let rel = sanitize_zip_entry_rel(entry.name())?;
            let sub_rel = if root_rel.as_os_str().is_empty() {
                rel
            } else if let Ok(stripped) = rel.strip_prefix(root_rel) {
                stripped.to_path_buf()
            } else {
                continue;
            };
            if sub_rel.as_os_str().is_empty() {
                continue;
            }
            let out_path = dest_root.join(sub_rel);
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out_file = File::create(&out_path)?;
            std::io::copy(&mut entry, &mut out_file)?;
        }

        installed_packs.push(format!("{}/{}", pack_type, clean_name));
        kinds.insert(pack_type.to_string());
    }

    let mut kind_vec: Vec<String> = kinds.into_iter().collect();
    kind_vec.sort();

    Ok(BedrockInstallResult {
        installed_packs,
        target_dir: com_mojang_dir.to_string_lossy().to_string(),
        pack_kind_summary: kind_vec.join(" + "),
    })
}

fn validate_bedrock_cf_url(raw: &str) -> AppResult<String> {
    let parsed = reqwest::Url::parse(raw.trim())
        .map_err(|e| AppError::from(format!("Invalid addon URL: {}", e)))?;
    let host = parsed.host_str().unwrap_or("").to_ascii_lowercase();
    if parsed.scheme() != "https"
        || !(host == "edge.forgecdn.net"
            || host == "mediafilez.forgecdn.net"
            || host.ends_with(".forgecdn.net")
            || host.ends_with(".curseforge.com"))
    {
        return Err(AppError::from(format!("Disallowed Bedrock CDN host: {}", host)));
    }
    Ok(parsed.as_str().to_string())
}

pub async fn download_and_install_bedrock_addon(
    api_key_opt: Option<&str>,
    edition: BedrockEditionKind,
    mod_id: u64,
    file_id: u64,
    download_url: Option<String>,
    file_name: &str,
) -> AppResult<BedrockInstallResult> {
    let com_mojang_dir = resolve_bedrock_data_dir(edition)
        .ok_or_else(|| AppError::from("Could not resolve Bedrock com.mojang directory"))?;
    let api_key = require_api_key(api_key_opt)?;

    let resolved_url = match download_url.filter(|u| !u.trim().is_empty()) {
        Some(u) => validate_bedrock_cf_url(&u)?,
        None => {
            let api_url = format!(
                "{}/mods/{}/files/{}/download-url",
                CURSEFORGE_API_BASE, mod_id, file_id
            );
            let resp = shared_http_client()
                .get(&api_url)
                .header("x-api-key", api_key)
                .timeout(Duration::from_secs(15))
                .send()
                .await?
                .error_for_status()?;
            let val: Value = resp.json().await?;
            let raw = val
                .get("data")
                .and_then(|s| s.as_str())
                .ok_or_else(|| AppError::from("CurseForge did not return a download URL"))?;
            validate_bedrock_cf_url(raw)?
        }
    };

    let resp = shared_http_client()
        .get(&resolved_url)
        .timeout(Duration::from_secs(120))
        .send()
        .await?
        .error_for_status()?;
    let bytes = resp.bytes().await?;
    install_bedrock_archive_bytes(&com_mojang_dir, file_name, &bytes)
}

pub fn install_local_bedrock_pack_base64(
    edition: BedrockEditionKind,
    file_name: &str,
    data_base64: &str,
) -> AppResult<BedrockInstallResult> {
    let com_mojang_dir = resolve_bedrock_data_dir(edition)
        .ok_or_else(|| AppError::from("Could not resolve Bedrock com.mojang directory"))?;
    let payload = if let Some(idx) = data_base64.find("base64,") {
        &data_base64[idx + 7..]
    } else {
        data_base64
    };
    let compact: String = payload.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD
        .decode(compact)
        .map_err(|e| AppError::from(format!("Invalid pack base64: {}", e)))?;
    install_bedrock_archive_bytes(&com_mojang_dir, file_name, &bytes)
}

pub fn list_installed_bedrock_packs(edition: BedrockEditionKind) -> AppResult<Vec<InstalledBedrockPack>> {
    let Some(com_mojang_dir) = resolve_bedrock_data_dir(edition) else {
        return Ok(Vec::new());
    };
    list_installed_bedrock_packs_in_dir(&com_mojang_dir)
}

pub fn list_installed_bedrock_packs_in_dir(com_mojang_dir: &Path) -> AppResult<Vec<InstalledBedrockPack>> {
    let mut out = Vec::new();
    for pack_type in ["behavior_packs", "resource_packs"] {
        let dir = com_mojang_dir.join(pack_type);
        if !dir.is_dir() {
            continue;
        }
        let Ok(entries) = std::fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_dir() {
                continue;
            }
            let Some(folder_name) = path.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()) else {
                continue;
            };
            let manifest_path = path.join("manifest.json");
            let (name, description, version, uuid) = if manifest_path.is_file() {
                let raw = std::fs::read_to_string(&manifest_path).unwrap_or_default();
                let (_, n, d, v, u) = classify_pack_manifest(&raw);
                (n, d, v, u)
            } else {
                (folder_name.clone(), String::new(), "1.0.0".to_string(), String::new())
            };
            out.push(InstalledBedrockPack {
                folder_name,
                pack_type: pack_type.to_string(),
                name,
                description,
                version,
                uuid,
                path: path.to_string_lossy().to_string(),
            });
        }
    }

    let worlds_dir = com_mojang_dir.join("minecraftWorlds");
    if worlds_dir.is_dir() {
        if let Ok(entries) = std::fs::read_dir(&worlds_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if !path.is_dir() {
                    continue;
                }
                let Some(folder_name) = path.file_name().and_then(|s| s.to_str()).map(|s| s.to_string()) else {
                    continue;
                };
                let level_name_file = path.join("levelname.txt");
                let name = std::fs::read_to_string(&level_name_file)
                    .ok()
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .unwrap_or_else(|| folder_name.clone());
                out.push(InstalledBedrockPack {
                    folder_name,
                    pack_type: "minecraftWorlds".to_string(),
                    name,
                    description: "Bedrock World".to_string(),
                    version: "-".to_string(),
                    uuid: String::new(),
                    path: path.to_string_lossy().to_string(),
                });
            }
        }
    }

    out.sort_by(|a, b| a.pack_type.cmp(&b.pack_type).then_with(|| a.name.cmp(&b.name)));
    Ok(out)
}

pub fn delete_installed_bedrock_pack(
    edition: BedrockEditionKind,
    pack_type: &str,
    folder_name: &str,
) -> AppResult<()> {
    if !matches!(pack_type, "behavior_packs" | "resource_packs" | "minecraftWorlds") {
        return Err(AppError::from("Invalid Bedrock pack type"));
    }
    let clean_folder = folder_name.trim();
    if clean_folder.is_empty()
        || clean_folder == "."
        || clean_folder == ".."
        || clean_folder.contains('/')
        || clean_folder.contains('\\')
        || clean_folder.contains(':')
    {
        return Err(AppError::from("Invalid Bedrock pack folder name"));
    }
    let com_mojang_dir = resolve_bedrock_data_dir(edition)
        .ok_or_else(|| AppError::from("Could not resolve Bedrock com.mojang directory"))?;
    let target = com_mojang_dir.join(pack_type).join(clean_folder);
    if target.is_dir() {
        std::fs::remove_dir_all(&target)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::write::SimpleFileOptions;
    use zip::{CompressionMethod, ZipWriter};

    fn unique_temp_dir(label: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "aetherium_bedrock_test_{}_{}",
            label,
            uuid::Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn test_classify_pack_manifest_behavior_and_resource() {
        let bp_json = r#"{
            "header": { "name": "Super Guns BP", "description": "Behavior", "uuid": "1111", "version": [1, 2, 0] },
            "modules": [{ "type": "data", "uuid": "2222", "version": [1, 0, 0] }]
        }"#;
        let (ptype, name, _, ver, uuid) = classify_pack_manifest(bp_json);
        assert_eq!(ptype, "behavior_packs");
        assert_eq!(name, "Super Guns BP");
        assert_eq!(ver, "1.2.0");
        assert_eq!(uuid, "1111");

        let rp_json = r#"{
            "header": { "name": "Super Guns RP", "description": "Textures", "uuid": "3333", "version": [2, 0, 1] },
            "modules": [{ "type": "resources", "uuid": "4444", "version": [2, 0, 1] }]
        }"#;
        let (rtype, rname, _, rver, _) = classify_pack_manifest(rp_json);
        assert_eq!(rtype, "resource_packs");
        assert_eq!(rname, "Super Guns RP");
        assert_eq!(rver, "2.0.1");
    }

    #[test]
    fn test_install_mcaddon_nested_mcpacks_and_mcworld() {
        let com_mojang = unique_temp_dir("mojang");

        // Build inner BP .mcpack
        let mut bp_bytes = Vec::new();
        {
            let mut w = ZipWriter::new(Cursor::new(&mut bp_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("manifest.json", opts).unwrap();
            w.write_all(
                br#"{"header":{"name":"Demo Addon BP","description":"BP","uuid":"a1","version":[1,0,0]},"modules":[{"type":"data"}]}"#,
            )
            .unwrap();
            w.start_file("scripts/main.js", opts).unwrap();
            w.write_all(b"console.log('hi');").unwrap();
            w.finish().unwrap();
        }

        // Build inner RP .mcpack
        let mut rp_bytes = Vec::new();
        {
            let mut w = ZipWriter::new(Cursor::new(&mut rp_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("manifest.json", opts).unwrap();
            w.write_all(
                br#"{"header":{"name":"Demo Addon RP","description":"RP","uuid":"a2","version":[1,0,0]},"modules":[{"type":"resources"}]}"#,
            )
            .unwrap();
            w.finish().unwrap();
        }

        // Bundle both in .mcaddon
        let mut addon_bytes = Vec::new();
        {
            let mut w = ZipWriter::new(Cursor::new(&mut addon_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("demo_bp.mcpack", opts).unwrap();
            w.write_all(&bp_bytes).unwrap();
            w.start_file("demo_rp.mcpack", opts).unwrap();
            w.write_all(&rp_bytes).unwrap();
            w.finish().unwrap();
        }

        let res = install_bedrock_archive_bytes(&com_mojang, "DemoBundle.mcaddon", &addon_bytes).unwrap();
        assert_eq!(res.installed_packs.len(), 2);

        // Install a .mcworld
        let mut world_bytes = Vec::new();
        {
            let mut w = ZipWriter::new(Cursor::new(&mut world_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("level.dat", opts).unwrap();
            w.write_all(b"DAT").unwrap();
            w.start_file("levelname.txt", opts).unwrap();
            w.write_all(b"Skyblock BE").unwrap();
            w.finish().unwrap();
        }
        let wres = install_bedrock_archive_bytes(&com_mojang, "Skyblock.mcworld", &world_bytes).unwrap();
        assert_eq!(wres.pack_kind_summary, "World");

        let listed = list_installed_bedrock_packs_in_dir(&com_mojang).unwrap();
        assert_eq!(listed.len(), 3);
        assert!(listed.iter().any(|p| p.pack_type == "behavior_packs" && p.name == "Demo Addon BP"));
        assert!(listed.iter().any(|p| p.pack_type == "resource_packs" && p.name == "Demo Addon RP"));
        assert!(listed.iter().any(|p| p.pack_type == "minecraftWorlds" && p.name == "Skyblock BE"));

        // Zip-slip entry must be rejected
        let mut evil_bytes = Vec::new();
        {
            let mut w = ZipWriter::new(Cursor::new(&mut evil_bytes));
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            w.start_file("../evil.txt", opts).unwrap();
            w.write_all(b"x").unwrap();
            w.finish().unwrap();
        }
        assert!(install_bedrock_archive_bytes(&com_mojang, "evil.mcpack", &evil_bytes).is_err());

        let _ = std::fs::remove_dir_all(&com_mojang);
    }
}
