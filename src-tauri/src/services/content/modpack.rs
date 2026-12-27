use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Deserialize;
use sha1::{Digest as Sha1Digest, Sha1};

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::content::InstalledModFile;
use crate::services::downloader::{DownloadEngine, MirroredDownloadItem};

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct MrpackIndex {
    #[allow(dead_code)]
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    files: Vec<MrpackFile>,
    #[serde(default)]
    dependencies: HashMap<String, String>,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct MrpackFile {
    path: String,
    #[serde(default)]
    hashes: Option<MrpackHashes>,
    #[serde(default)]
    env: Option<MrpackEnv>,
    #[serde(default)]
    downloads: Vec<String>,
    #[serde(default)]
    file_size: Option<u64>,
}

#[derive(Deserialize, Debug, Default)]
struct MrpackHashes {
    sha1: Option<String>,
}

#[derive(Deserialize, Debug, Default)]
struct MrpackEnv {
    client: Option<String>,
}

#[derive(Debug, Default)]
struct ExtractedJarMeta {
    mod_id: Option<String>,
    display_name: Option<String>,
    version: Option<String>,
    authors: Vec<String>,
    description: Option<String>,
    icon_data_url: Option<String>,
}

fn mods_dir(instance_dir: &Path) -> PathBuf {
    instance_dir.join(".minecraft").join("mods")
}

fn compute_file_sha1_and_size(path: &Path) -> (u64, String) {
    let Ok(meta) = std::fs::metadata(path) else {
        return (0, String::new());
    };
    let size = meta.len();
    let Ok(mut file) = File::open(path) else {
        return (size, String::new());
    };
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; 32_768];
    loop {
        match file.read(&mut buf) {
            Ok(0) => break,
            Ok(n) => hasher.update(&buf[..n]),
            Err(_) => return (size, String::new()),
        }
    }
    (size, hex::encode(hasher.finalize()))
}

fn read_zip_entry_string(archive: &mut zip::ZipArchive<File>, name: &str) -> Option<String> {
    const MAX_MANIFEST_BYTES: u64 = 2 * 1024 * 1024;
    let entry = archive.by_name(name).ok()?;
    if entry.size() > MAX_MANIFEST_BYTES {
        return None;
    }
    let mut s = String::new();
    let n = entry.take(MAX_MANIFEST_BYTES + 1).read_to_string(&mut s).ok()?;
    if n as u64 > MAX_MANIFEST_BYTES {
        return None;
    }
    Some(s)
}

fn read_zip_icon_data_url(archive: &mut zip::ZipArchive<File>, icon_path: &str) -> Option<String> {
    const MAX_ICON_BYTES: u64 = 512 * 1024;
    let normalized = icon_path.trim().trim_start_matches('/').replace('\\', "/");
    if normalized.is_empty() {
        return None;
    }
    let entry = archive.by_name(&normalized).ok()?;
    if entry.size() == 0 || entry.size() > MAX_ICON_BYTES {
        return None;
    }
    let mut bytes = Vec::new();
    let n = entry.take(MAX_ICON_BYTES + 1).read_to_end(&mut bytes).ok()?;
    if n == 0 || n as u64 > MAX_ICON_BYTES {
        return None;
    }
    let lower = normalized.to_ascii_lowercase();
    let mime = if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else {
        "image/png"
    };
    Some(format!("data:{};base64,{}", mime, STANDARD.encode(&bytes)))
}

fn find_fallback_icon(archive: &mut zip::ZipArchive<File>, mod_id: Option<&str>) -> Option<String> {
    let mut candidates = Vec::new();
    if let Some(id) = mod_id {
        let clean = id.trim().to_ascii_lowercase();
        if !clean.is_empty() {
            candidates.push(format!("assets/{}/icon.png", clean));
            candidates.push(format!("assets/{}/logo.png", clean));
            candidates.push(format!("{}_logo.png", clean));
        }
    }
    candidates.extend(
        ["icon.png", "logo.png", "assets/icon.png", "pack.png"]
            .iter()
            .map(|s| s.to_string()),
    );

    for cand in candidates {
        if let Some(url) = read_zip_icon_data_url(archive, &cand) {
            return Some(url);
        }
    }

    // Last resort: scan entry names for *icon.png or *logo.png inside assets/
    let mut matched_name: Option<String> = None;
    for i in 0..archive.len() {
        if let Ok(entry) = archive.by_index(i) {
            let Ok(entry_name) = entry.name() else {
                continue;
            };
            let name = entry_name.to_string();
            let lower = name.to_ascii_lowercase();
            if (lower.ends_with("/icon.png") || lower.ends_with("/logo.png"))
                && entry.size() > 0
                && entry.size() <= 512 * 1024
            {
                matched_name = Some(name);
                break;
            }
        }
    }
    if let Some(name) = matched_name {
        return read_zip_icon_data_url(archive, &name);
    }

    None
}

fn parse_toml_field(content: &str, key: &str) -> Option<String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('#') || trimmed.is_empty() {
            continue;
        }
        if let Some((lhs, rhs)) = trimmed.split_once('=') {
            if lhs.trim() == key {
                let mut val = rhs.trim();
                // Strip trailing inline comment outside quotes
                if let Some(stripped) = val.strip_prefix('"') {
                    if let Some(end_idx) = stripped.find('"') {
                        return Some(stripped[..end_idx].to_string());
                    }
                } else if let Some(stripped) = val.strip_prefix('\'') {
                    if let Some(end_idx) = stripped.find('\'') {
                        return Some(stripped[..end_idx].to_string());
                    }
                } else {
                    val = val.split('#').next().unwrap_or(val).trim();
                    if !val.is_empty() {
                        return Some(val.to_string());
                    }
                }
            }
        }
    }
    None
}

fn parse_toml_multiline_description(content: &str) -> Option<String> {
    if let Some(idx) = content.find("description") {
        let after = &content[idx + "description".len()..];
        let trimmed = after.trim_start();
        if let Some(rest) = trimmed.strip_prefix('=') {
            let r = rest.trim_start();
            if let Some(body) = r.strip_prefix("'''") {
                if let Some(end) = body.find("'''") {
                    return Some(body[..end].trim().to_string());
                }
            } else if let Some(body) = r.strip_prefix("\"\"\"") {
                if let Some(end) = body.find("\"\"\"") {
                    return Some(body[..end].trim().to_string());
                }
            } else {
                return parse_toml_field(content, "description");
            }
        }
    }
    None
}

fn parse_manifest_impl_version(manifest: &str) -> Option<String> {
    for line in manifest.lines() {
        if let Some(rest) = line.strip_prefix("Implementation-Version:") {
            let v = rest.trim();
            if !v.is_empty() {
                return Some(v.to_string());
            }
        }
    }
    None
}

fn extract_jar_metadata(jar_path: &Path) -> ExtractedJarMeta {
    let mut meta = ExtractedJarMeta::default();
    let Ok(file) = File::open(jar_path) else {
        return meta;
    };
    let Ok(mut archive) = zip::ZipArchive::new(file) else {
        return meta;
    };

    let mut declared_icon: Option<String> = None;

    // 1. Try Fabric (`fabric.mod.json`)
    if let Some(raw_json) = read_zip_entry_string(&mut archive, "fabric.mod.json") {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_json) {
            meta.mod_id = val.get("id").and_then(|v| v.as_str()).map(|s| s.to_string());
            meta.display_name = val.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());
            meta.version = val.get("version").and_then(|v| v.as_str()).map(|s| s.to_string());
            meta.description = val
                .get("description")
                .and_then(|v| v.as_str())
                .map(|s| s.trim().to_string());

            if let Some(arr) = val.get("authors").and_then(|v| v.as_array()) {
                for a in arr {
                    if let Some(s) = a.as_str() {
                        meta.authors.push(s.to_string());
                    } else if let Some(s) = a.get("name").and_then(|v| v.as_str()) {
                        meta.authors.push(s.to_string());
                    }
                }
            }

            if let Some(icon_val) = val.get("icon") {
                if let Some(s) = icon_val.as_str() {
                    declared_icon = Some(s.to_string());
                } else if let Some(obj) = icon_val.as_object() {
                    for key in ["128", "64", "256", "32", "512"] {
                        if let Some(s) = obj.get(key).and_then(|v| v.as_str()) {
                            declared_icon = Some(s.to_string());
                            break;
                        }
                    }
                    if declared_icon.is_none() {
                        if let Some(s) = obj.values().find_map(|v| v.as_str()) {
                            declared_icon = Some(s.to_string());
                        }
                    }
                }
            }
        }
    } else if let Some(raw_json) = read_zip_entry_string(&mut archive, "quilt.mod.json") {
        // 2. Try Quilt (`quilt.mod.json`)
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw_json) {
            let ql = val.get("quilt_loader");
            meta.mod_id = ql
                .and_then(|q| q.get("id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            meta.version = ql
                .and_then(|q| q.get("version"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            if let Some(md) = ql.and_then(|q| q.get("metadata")) {
                meta.display_name = md.get("name").and_then(|v| v.as_str()).map(|s| s.to_string());
                meta.description = md
                    .get("description")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_string());
                if let Some(obj) = md.get("contributors").and_then(|v| v.as_object()) {
                    meta.authors = obj.keys().cloned().collect();
                }
                if let Some(icon_val) = md.get("icon") {
                    if let Some(s) = icon_val.as_str() {
                        declared_icon = Some(s.to_string());
                    } else if let Some(obj) = icon_val.as_object() {
                        declared_icon = obj.values().find_map(|v| v.as_str()).map(|s| s.to_string());
                    }
                }
            }
        }
    } else {
        // 3. Try NeoForge / Forge (`META-INF/neoforge.mods.toml` or `META-INF/mods.toml`)
        let toml_text = read_zip_entry_string(&mut archive, "META-INF/neoforge.mods.toml")
            .or_else(|| read_zip_entry_string(&mut archive, "META-INF/mods.toml"));

        if let Some(toml) = toml_text {
            meta.mod_id = parse_toml_field(&toml, "modId");
            meta.display_name = parse_toml_field(&toml, "displayName");
            let mut ver = parse_toml_field(&toml, "version");
            if ver.as_deref().map(|v| v.contains("${file.jarVersion}")).unwrap_or(false) {
                if let Some(manifest) = read_zip_entry_string(&mut archive, "META-INF/MANIFEST.MF") {
                    if let Some(impl_ver) = parse_manifest_impl_version(&manifest) {
                        ver = Some(impl_ver);
                    }
                }
            }
            meta.version = ver;
            if let Some(auth_str) = parse_toml_field(&toml, "authors") {
                meta.authors = auth_str
                    .split(',')
                    .map(|s| s.trim().to_string())
                    .filter(|s| !s.is_empty())
                    .collect();
            }
            meta.description = parse_toml_multiline_description(&toml);
            declared_icon = parse_toml_field(&toml, "logoFile");
        }
    }

    if let Some(ref icon_path) = declared_icon {
        meta.icon_data_url = read_zip_icon_data_url(&mut archive, icon_path);
    }
    if meta.icon_data_url.is_none() {
        meta.icon_data_url = find_fallback_icon(&mut archive, meta.mod_id.as_deref());
    }

    meta
}

fn build_installed_mod_entry(
    path: &Path,
    file_name: String,
    enabled: bool,
) -> InstalledModFile {
    let (size_bytes, sha1) = compute_file_sha1_and_size(path);
    let meta = extract_jar_metadata(path);
    InstalledModFile {
        file_name,
        enabled,
        size_bytes,
        sha1,
        update_available: false,
        latest_version_id: None,
        latest_file_url: None,
        display_name: meta.display_name,
        version: meta.version,
        authors: meta.authors,
        description: meta.description,
        icon_data_url: meta.icon_data_url,
        mod_id: meta.mod_id,
    }
}

/// Lists all `.jar` and `.jar.disabled` mod files inside `instances/{id}/.minecraft/mods`.
pub fn list_installed_mods(instance_dir: &Path) -> AppResult<Vec<InstalledModFile>> {
    let dir = mods_dir(instance_dir);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut mods = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }

        let file_name = entry.file_name().to_string_lossy().to_string();
        let lower = file_name.to_ascii_lowercase();
        let enabled = if lower.ends_with(".jar") {
            true
        } else if lower.ends_with(".jar.disabled") {
            false
        } else {
            continue;
        };

        mods.push(build_installed_mod_entry(&path, file_name, enabled));
    }

    mods.sort_by(|a, b| {
        let label_a = a.display_name.as_deref().unwrap_or(&a.file_name);
        let label_b = b.display_name.as_deref().unwrap_or(&b.file_name);
        label_a
            .to_ascii_lowercase()
            .cmp(&label_b.to_ascii_lowercase())
    });
    Ok(mods)
}

fn validate_mod_filename(file_name: &str) -> AppResult<&str> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(AppError::from("Invalid mod file name"));
    }
    Ok(trimmed)
}

/// Toggles a mod between enabled (`.jar`) and disabled (`.jar.disabled`) by renaming on disk.
pub fn toggle_mod_file(instance_dir: &Path, file_name: &str) -> AppResult<InstalledModFile> {
    let trimmed = validate_mod_filename(file_name)?;
    let dir = mods_dir(instance_dir);
    let current_path = dir.join(trimmed);
    if !current_path.is_file() {
        return Err(AppError::from(format!("Mod file '{}' not found", trimmed)));
    }

    let lower = trimmed.to_ascii_lowercase();
    let (new_name, new_enabled) = if lower.ends_with(".jar.disabled") {
        let stripped = &trimmed[..trimmed.len() - ".disabled".len()];
        (stripped.to_string(), true)
    } else if lower.ends_with(".jar") {
        (format!("{}.disabled", trimmed), false)
    } else {
        return Err(AppError::from(
            "Only .jar and .jar.disabled files can be toggled",
        ));
    };

    let new_path = dir.join(&new_name);
    if new_path.exists() {
        return Err(AppError::from(format!(
            "Target mod file '{}' already exists",
            new_name
        )));
    }

    std::fs::rename(&current_path, &new_path)?;
    Ok(build_installed_mod_entry(&new_path, new_name, new_enabled))
}

/// Batch enable/disable selected mods in `instances/{id}/.minecraft/mods`.
pub fn set_mod_files_enabled(
    instance_dir: &Path,
    file_names: &[String],
    enabled: bool,
) -> AppResult<Vec<InstalledModFile>> {
    let dir = mods_dir(instance_dir);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    for raw in file_names {
        let Ok(trimmed) = validate_mod_filename(raw) else {
            continue;
        };
        let current_path = dir.join(trimmed);
        if !current_path.is_file() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        let target_name = if enabled && lower.ends_with(".jar.disabled") {
            Some(trimmed[..trimmed.len() - ".disabled".len()].to_string())
        } else if !enabled && lower.ends_with(".jar") {
            Some(format!("{}.disabled", trimmed))
        } else {
            None
        };

        if let Some(next_name) = target_name {
            let next_path = dir.join(&next_name);
            if !next_path.exists() {
                let _ = std::fs::rename(&current_path, &next_path);
            }
        }
    }

    list_installed_mods(instance_dir)
}

/// Batch delete selected mods in `instances/{id}/.minecraft/mods`.
pub fn delete_mod_files_batch(
    instance_dir: &Path,
    file_names: &[String],
) -> AppResult<Vec<InstalledModFile>> {
    let dir = mods_dir(instance_dir);
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    for raw in file_names {
        let Ok(trimmed) = validate_mod_filename(raw) else {
            continue;
        };
        let lower = trimmed.to_ascii_lowercase();
        if !(lower.ends_with(".jar") || lower.ends_with(".jar.disabled")) {
            continue;
        }
        let target = dir.join(trimmed);
        if target.is_file() {
            let _ = std::fs::remove_file(&target);
        }
    }

    list_installed_mods(instance_dir)
}

fn sanitize_relative_path(raw: &str) -> Option<PathBuf> {
    let normalized = raw.replace('\\', "/");
    if normalized.contains(':') || normalized.contains('\0') {
        return None;
    }
    let mut rel = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            std::path::Component::Normal(seg) => rel.push(seg),
            std::path::Component::CurDir => {}
            _ => return None,
        }
    }
    if rel.as_os_str().is_empty() {
        None
    } else {
        Some(rel)
    }
}

const MAX_OVERRIDE_COMPRESSION_RATIO: u64 = 100;
const RATIO_CHECK_MIN_ENTRY_BYTES: u64 = 16 * 1024 * 1024;
const RATIO_CHECK_MIN_TOTAL_BYTES: u64 = 64 * 1024 * 1024;

/// Copies a ZIP entry in 64 KB chunks while guarding against zip-bombs via compression ratio
/// once extracted bytes pass safe small-file thresholds (no hard total size cap for legitimate packs).
pub(crate) fn copy_zip_entry_with_ratio_guard<R: io::Read, W: io::Write>(
    reader: &mut R,
    writer: &mut W,
    compressed_size: u64,
    total_compressed: u64,
    total_extracted: &mut u64,
    entry_label: &str,
) -> AppResult<u64> {
    let mut buf = [0u8; 64 * 1024];
    let mut entry_extracted: u64 = 0;

    loop {
        let n = reader.read(&mut buf)?;
        if n == 0 {
            break;
        }
        let chunk_len = n as u64;
        entry_extracted = entry_extracted.saturating_add(chunk_len);
        *total_extracted = total_extracted.saturating_add(chunk_len);

        if entry_extracted > RATIO_CHECK_MIN_ENTRY_BYTES
            && entry_extracted > compressed_size.max(1).saturating_mul(MAX_OVERRIDE_COMPRESSION_RATIO)
        {
            return Err(AppError::from(format!(
                "Suspected zip-bomb in modpack override '{}': abnormal compression ratio (> {}x)",
                entry_label, MAX_OVERRIDE_COMPRESSION_RATIO
            )));
        }

        if *total_extracted > RATIO_CHECK_MIN_TOTAL_BYTES
            && *total_extracted > total_compressed.max(1).saturating_mul(MAX_OVERRIDE_COMPRESSION_RATIO)
        {
            return Err(AppError::from(format!(
                "Suspected zip-bomb in modpack overrides: abnormal total compression ratio (> {}x)",
                MAX_OVERRIDE_COMPRESSION_RATIO
            )));
        }

        writer.write_all(&buf[..n])?;
    }

    Ok(entry_extracted)
}

fn strip_overrides_prefix(raw_name: &str) -> Option<&str> {
    let trimmed = raw_name.trim_start_matches("./");
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("overrides/") {
        Some(&trimmed["overrides/".len()..])
    } else if lower.starts_with("client-overrides/") {
        Some(&trimmed["client-overrides/".len()..])
    } else {
        None
    }
}

/// Imports a `.mrpack` (Modrinth Modpack archive): reads `modrinth.index.json`, updates
/// the instance's MC version & loader metadata, downloads all client mods/assets with fallback mirrors,
/// and extracts `overrides/` & `client-overrides/`.
pub async fn import_mrpack(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    mrpack_path: &Path,
    concurrency: usize,
) -> AppResult<InstanceConfig> {
    Box::pin(async move {
        if !mrpack_path.is_file() {
            return Err(AppError::from(format!(
                "Modpack file '{}' not found",
                mrpack_path.display()
            )));
        }

        let instance_dir = data_root.join("instances").join(&instance.id);
        let mc_dir = instance_dir.join(".minecraft");
        std::fs::create_dir_all(&mc_dir)?;

        let mrpack_owned = mrpack_path.to_path_buf();
        let mc_dir_clone = mc_dir.clone();

        let index: MrpackIndex = tokio::task::spawn_blocking(move || -> AppResult<MrpackIndex> {
            let file = File::open(&mrpack_owned)?;
            let mut archive = zip::ZipArchive::new(file)?;

            const MAX_INDEX_BYTES: u64 = 16 * 1024 * 1024;

            let mut index_str = String::new();
            {
                let idx_entry = archive.by_name("modrinth.index.json").map_err(|_| {
                    AppError::from("Invalid .mrpack archive: missing modrinth.index.json")
                })?;
                let read_len = idx_entry.take(MAX_INDEX_BYTES + 1).read_to_string(&mut index_str)?;
                if read_len as u64 > MAX_INDEX_BYTES {
                    return Err(AppError::from(".mrpack index exceeds 16 MB safety limit"));
                }
            }
            let parsed: MrpackIndex = serde_json::from_str(&index_str)?;

            let mut total_compressed: u64 = 0;
            let mut total_extracted: u64 = 0;
            // Extract `overrides/` and `client-overrides/` (supports `./` prefix and mixed casing)
            for i in 0..archive.len() {
                let mut entry = archive.by_index(i)?;
                let raw_name = entry.name()?.replace('\\', "/");
                let Some(rel_raw) = strip_overrides_prefix(&raw_name) else {
                    continue;
                };
                let Some(rel) = sanitize_relative_path(rel_raw) else {
                    continue;
                };

                let out_path = mc_dir_clone.join(&rel);
                if entry.is_dir() || raw_name.ends_with('/') {
                    std::fs::create_dir_all(&out_path)?;
                } else {
                    if let Some(parent) = out_path.parent() {
                        std::fs::create_dir_all(parent)?;
                    }
                    let compressed_size = entry.compressed_size();
                    total_compressed = total_compressed.saturating_add(compressed_size);
                    let mut out = File::create(&out_path)?;
                    if let Err(err) = copy_zip_entry_with_ratio_guard(
                        &mut entry,
                        &mut out,
                        compressed_size,
                        total_compressed,
                        &mut total_extracted,
                        rel_raw,
                    ) {
                        drop(out);
                        let _ = std::fs::remove_file(&out_path);
                        return Err(err);
                    }
                }
            }

            Ok(parsed)
        })
        .await
        .map_err(|e| AppError::from(format!("mrpack extraction panicked: {}", e)))??;

        // Update instance version & loader from modrinth.index.json dependencies
        if let Some(mc_ver) = index.dependencies.get("minecraft") {
            instance.mc_version = mc_ver.clone();
        }
        if let Some(v) = index.dependencies.get("fabric-loader") {
            instance.loader = ModLoaderType::Fabric;
            instance.loader_version = Some(v.clone());
        } else if let Some(v) = index.dependencies.get("quilt-loader") {
            instance.loader = ModLoaderType::Quilt;
            instance.loader_version = Some(v.clone());
        } else if let Some(v) = index.dependencies.get("neoforge") {
            instance.loader = ModLoaderType::NeoForge;
            instance.loader_version = Some(v.clone());
        } else if let Some(v) = index.dependencies.get("forge") {
            instance.loader = ModLoaderType::Forge;
            instance.loader_version = Some(v.clone());
        }

        let mut download_items = Vec::new();
        for file in index.files {
            if let Some(env) = &file.env {
                if env.client.as_deref() == Some("unsupported") {
                    continue;
                }
            }
            let urls: Vec<String> = file
                .downloads
                .into_iter()
                .map(|u| u.trim().to_string())
                .filter(|u| crate::services::content::modrinth::validate_modrinth_download_url(u).is_ok())
                .collect();
            if urls.is_empty() {
                continue;
            }
            let Some(rel_path) = sanitize_relative_path(&file.path) else {
                continue;
            };

            download_items.push(MirroredDownloadItem {
                urls,
                dest: mc_dir.join(rel_path),
                sha1: file.hashes.and_then(|h| h.sha1),
                size: file.file_size,
            });
        }

        if !download_items.is_empty() {
            let engine = DownloadEngine::new(concurrency);
            engine
                .download_all_mirrored(
                    download_items,
                    app,
                    &format!("mrpack-{}", instance.id),
                    &format!("Installing Modpack: {}", instance.name),
                )
                .await?;
        }

        Ok(instance.clone())
    })
    .await
}

fn resolve_pack_dir(instance_dir: &Path, pack_type: &str) -> AppResult<(PathBuf, &'static str)> {
    match pack_type.trim().to_ascii_lowercase().as_str() {
        "mod" | "mods" => Ok((instance_dir.join(".minecraft").join("mods"), ".jar")),
        "resourcepack" | "resourcepacks" => {
            Ok((instance_dir.join(".minecraft").join("resourcepacks"), ".zip"))
        }
        "shader" | "shaderpack" | "shaderpacks" => {
            Ok((instance_dir.join(".minecraft").join("shaderpacks"), ".zip"))
        }
        other => Err(AppError::from(format!("Unsupported pack type: {}", other))),
    }
}

/// Lists installed files in `mods/`, `resourcepacks/`, or `shaderpacks/`.
pub fn list_installed_packs(instance_dir: &Path, pack_type: &str) -> AppResult<Vec<InstalledModFile>> {
    let (dir, ext) = resolve_pack_dir(instance_dir, pack_type)?;
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    let disabled_ext = format!("{}.disabled", ext);
    let mut items = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        let lower = file_name.to_ascii_lowercase();
        let enabled = if lower.ends_with(ext) {
            true
        } else if lower.ends_with(&disabled_ext) {
            false
        } else {
            continue;
        };

        let (size_bytes, sha1) = compute_file_sha1_and_size(&path);

        items.push(InstalledModFile {
            file_name,
            enabled,
            size_bytes,
            sha1,
            update_available: false,
            latest_version_id: None,
            latest_file_url: None,
            ..Default::default()
        });
    }

    items.sort_by(|a, b| a.file_name.to_ascii_lowercase().cmp(&b.file_name.to_ascii_lowercase()));
    Ok(items)
}

/// Toggles a `.jar`/`.zip` file in `mods/`, `resourcepacks/`, or `shaderpacks/` between enabled and `.disabled`.
pub fn toggle_pack_file(
    instance_dir: &Path,
    pack_type: &str,
    file_name: &str,
) -> AppResult<InstalledModFile> {
    let trimmed = validate_mod_filename(file_name)?;
    let (dir, ext) = resolve_pack_dir(instance_dir, pack_type)?;
    let current_path = dir.join(trimmed);
    if !current_path.is_file() {
        return Err(AppError::from(format!("File '{}' not found", trimmed)));
    }

    let lower = trimmed.to_ascii_lowercase();
    let disabled_ext = format!("{}.disabled", ext);
    let (new_name, new_enabled) = if lower.ends_with(&disabled_ext) {
        (trimmed[..trimmed.len() - ".disabled".len()].to_string(), true)
    } else if lower.ends_with(ext) {
        (format!("{}.disabled", trimmed), false)
    } else {
        return Err(AppError::from(format!("Only {} or {} files can be toggled", ext, disabled_ext)));
    };

    let new_path = dir.join(&new_name);
    if new_path.exists() {
        return Err(AppError::from(format!("Target file '{}' already exists", new_name)));
    }

    std::fs::rename(&current_path, &new_path)?;
    if ext == ".jar" {
        Ok(build_installed_mod_entry(&new_path, new_name, new_enabled))
    } else {
        let (size_bytes, sha1) = compute_file_sha1_and_size(&new_path);
        Ok(InstalledModFile {
            file_name: new_name,
            enabled: new_enabled,
            size_bytes,
            sha1,
            update_available: false,
            latest_version_id: None,
            latest_file_url: None,
            ..Default::default()
        })
    }
}

/// Deletes an installed file from `mods/`, `resourcepacks/`, or `shaderpacks/`.
pub fn delete_instance_content_file(
    instance_dir: &Path,
    pack_type: &str,
    file_name: &str,
) -> AppResult<()> {
    let trimmed = validate_mod_filename(file_name)?;
    let (dir, _) = resolve_pack_dir(instance_dir, pack_type)?;
    let target = dir.join(trimmed);
    if !target.is_file() {
        return Err(AppError::from(format!("File '{}' not found", trimmed)));
    }
    std::fs::remove_file(&target)?;
    Ok(())
}

/// Exports an instance's mods, resourcepacks, shaderpacks, and config into a `.mrpack` archive.
pub fn export_instance_mrpack(
    instance_dir: &Path,
    instance: &InstanceConfig,
    output_path: &Path,
) -> AppResult<String> {
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    if let Some(parent) = output_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let mut dependencies = HashMap::new();
    dependencies.insert("minecraft".to_string(), instance.mc_version.clone());
    if let Some(ref lv) = instance.loader_version {
        match instance.loader {
            ModLoaderType::Fabric => {
                dependencies.insert("fabric-loader".to_string(), lv.clone());
            }
            ModLoaderType::Quilt => {
                dependencies.insert("quilt-loader".to_string(), lv.clone());
            }
            ModLoaderType::Forge => {
                dependencies.insert("forge".to_string(), lv.clone());
            }
            ModLoaderType::NeoForge => {
                dependencies.insert("neoforge".to_string(), lv.clone());
            }
            ModLoaderType::Vanilla => {}
        }
    }

    let index_json = serde_json::json!({
        "formatVersion": 1,
        "game": "minecraft",
        "versionId": "1.0.0",
        "name": instance.name,
        "summary": format!("Exported from MC Launcher ({} {:?})", instance.mc_version, instance.loader),
        "files": [],
        "dependencies": dependencies,
    });

    let file = File::create(output_path)?;
    let mut writer = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    writer.start_file("modrinth.index.json", opts)?;
    writer.write_all(serde_json::to_string_pretty(&index_json)?.as_bytes())?;

    let mc_dir = instance_dir.join(".minecraft");
    for folder in ["mods", "resourcepacks", "shaderpacks", "config"] {
        let src_folder = mc_dir.join(folder);
        if !src_folder.is_dir() {
            continue;
        }
        fn add_dir_overrides(
            root: &Path,
            curr: &Path,
            folder_name: &str,
            writer: &mut zip::ZipWriter<File>,
            opts: SimpleFileOptions,
        ) -> AppResult<()> {
            for entry in std::fs::read_dir(curr)? {
                let entry = entry?;
                let meta = entry.metadata()?;
                if meta.file_type().is_symlink() {
                    continue;
                }
                let p = entry.path();
                let rel = p.strip_prefix(root).unwrap_or(&p).to_string_lossy().replace('\\', "/");
                let zip_name = format!("overrides/{}/{}", folder_name, rel);
                if p.is_dir() {
                    add_dir_overrides(root, &p, folder_name, writer, opts)?;
                } else if p.is_file() {
                    writer.start_file(&zip_name, opts)?;
                    let mut f = File::open(&p)?;
                    io::copy(&mut f, writer)?;
                }
            }
            Ok(())
        }
        add_dir_overrides(&src_folder, &src_folder, folder, &mut writer, opts)?;
    }

    writer.finish()?;
    Ok(output_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    #[test]
    fn test_extract_fabric_jar_metadata_and_icon() {
        let temp_dir = std::env::temp_dir().join(format!("mc_mod_meta_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&temp_dir).unwrap();
        let jar_path = temp_dir.join("sample-mod.jar");

        {
            let file = File::create(&jar_path).unwrap();
            let mut zip = zip::ZipWriter::new(file);
            let opts = SimpleFileOptions::default();

            zip.start_file("fabric.mod.json", opts).unwrap();
            zip.write_all(
                br#"{
                  "id": "sodium",
                  "version": "0.6.5",
                  "name": "Sodium",
                  "description": "Fast rendering engine",
                  "authors": ["JellySquid"],
                  "icon": "assets/sodium/icon.png"
                }"#,
            )
            .unwrap();

            zip.start_file("assets/sodium/icon.png", opts).unwrap();
            // Minimal valid PNG header bytes
            zip.write_all(&[137, 80, 78, 71, 13, 10, 26, 10]).unwrap();
            zip.finish().unwrap();
        }

        let meta = extract_jar_metadata(&jar_path);
        assert_eq!(meta.mod_id.as_deref(), Some("sodium"));
        assert_eq!(meta.display_name.as_deref(), Some("Sodium"));
        assert_eq!(meta.version.as_deref(), Some("0.6.5"));
        assert_eq!(meta.authors, vec!["JellySquid"]);
        assert!(meta
            .icon_data_url
            .as_deref()
            .unwrap_or("")
            .starts_with("data:image/png;base64,"));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_sanitize_relative_path() {
        assert!(sanitize_relative_path("../evil.jar").is_none());
        assert_eq!(
            sanitize_relative_path("mods\\sodium.jar"),
            Some(PathBuf::from("mods").join("sodium.jar"))
        );
    }

    #[test]
    fn test_copy_zip_entry_with_ratio_guard() {
        // 1. Small highly-compressed file (1 MB from 1 KB, below 16 MB entry threshold) -> allowed
        let mut reader1 = io::repeat(b'a').take(1024 * 1024);
        let mut out1 = io::sink();
        let mut total1 = 0u64;
        let n1 = copy_zip_entry_with_ratio_guard(
            &mut reader1,
            &mut out1,
            1024,
            1024,
            &mut total1,
            "config/small.json",
        )
        .expect("small compressed file should pass");
        assert_eq!(n1, 1024 * 1024);

        // 2. Large legitimate file (20 MB from 10 MB compressed = 2x ratio) -> allowed
        let mut reader2 = io::repeat(b'b').take(20 * 1024 * 1024);
        let mut out2 = io::sink();
        let mut total2 = 0u64;
        let n2 = copy_zip_entry_with_ratio_guard(
            &mut reader2,
            &mut out2,
            10 * 1024 * 1024,
            10 * 1024 * 1024,
            &mut total2,
            "saves/region.mca",
        )
        .expect("normal large file should pass without 512MB/4GB cap");
        assert_eq!(n2, 20 * 1024 * 1024);

        // 3. Zip-bomb (18 MB extracted from 10 KB compressed = ~1843x > 100x) -> blocked
        let mut reader3 = io::repeat(b'z').take(18 * 1024 * 1024);
        let mut out3 = io::sink();
        let mut total3 = 0u64;
        let err = copy_zip_entry_with_ratio_guard(
            &mut reader3,
            &mut out3,
            10 * 1024,
            10 * 1024,
            &mut total3,
            "evil.bin",
        )
        .expect_err("zip-bomb should be blocked by compression ratio guard");
        assert!(err.to_string().contains("Suspected zip-bomb"));
    }

    #[test]
    fn test_strip_overrides_prefix_handles_case_and_dot_slash() {
        assert_eq!(
            strip_overrides_prefix("overrides/config/sodium-options.json"),
            Some("config/sodium-options.json")
        );
        assert_eq!(
            strip_overrides_prefix("./Overrides/defaultconfigs/common.toml"),
            Some("defaultconfigs/common.toml")
        );
        assert_eq!(
            strip_overrides_prefix("client-overrides/options.txt"),
            Some("options.txt")
        );
        assert!(strip_overrides_prefix("modrinth.index.json").is_none());
        assert!(strip_overrides_prefix("server-overrides/config/server.properties").is_none());
    }
}
