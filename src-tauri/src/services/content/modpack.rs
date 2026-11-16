use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::content::InstalledModFile;
use crate::services::downloader::{compute_sha1, DownloadEngine, DownloadItem};

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct MrpackIndex {
    #[allow(dead_code)]
    name: Option<String>,
    files: Vec<MrpackFile>,
    dependencies: HashMap<String, String>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct MrpackFile {
    path: String,
    hashes: Option<MrpackHashes>,
    env: Option<MrpackEnv>,
    downloads: Vec<String>,
    file_size: Option<u64>,
}

#[derive(Deserialize, Debug)]
struct MrpackHashes {
    sha1: Option<String>,
}

#[derive(Deserialize, Debug)]
struct MrpackEnv {
    client: Option<String>,
}

fn mods_dir(instance_dir: &Path) -> PathBuf {
    instance_dir.join(".minecraft").join("mods")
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

        let bytes = std::fs::read(&path).unwrap_or_default();
        let size_bytes = bytes.len() as u64;
        let sha1 = if !bytes.is_empty() {
            compute_sha1(&bytes)
        } else {
            String::new()
        };

        mods.push(InstalledModFile {
            file_name,
            enabled,
            size_bytes,
            sha1,
            update_available: false,
            latest_version_id: None,
            latest_file_url: None,
        });
    }

    mods.sort_by(|a, b| {
        a.file_name
            .to_ascii_lowercase()
            .cmp(&b.file_name.to_ascii_lowercase())
    });
    Ok(mods)
}

/// Toggles a mod between enabled (`.jar`) and disabled (`.jar.disabled`) by renaming on disk.
pub fn toggle_mod_file(instance_dir: &Path, file_name: &str) -> AppResult<InstalledModFile> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err(AppError::from("Invalid mod file name"));
    }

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
    let bytes = std::fs::read(&new_path).unwrap_or_default();
    let sha1 = if !bytes.is_empty() {
        compute_sha1(&bytes)
    } else {
        String::new()
    };

    Ok(InstalledModFile {
        file_name: new_name,
        enabled: new_enabled,
        size_bytes: bytes.len() as u64,
        sha1,
        update_available: false,
        latest_version_id: None,
        latest_file_url: None,
    })
}

fn sanitize_relative_path(raw: &str) -> Option<PathBuf> {
    let mut rel = PathBuf::new();
    for comp in Path::new(raw).components() {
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

/// Imports a `.mrpack` (Modrinth Modpack archive): reads `modrinth.index.json`, updates
/// the instance's MC version & loader metadata, downloads all client mods/assets, and extracts `overrides/`.
pub async fn import_mrpack(
    data_root: &Path,
    instance: &mut InstanceConfig,
    mrpack_path: &Path,
    concurrency: usize,
) -> AppResult<InstanceConfig> {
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

        let mut index_str = String::new();
        {
            let mut idx_entry = archive.by_name("modrinth.index.json").map_err(|_| {
                AppError::from("Invalid .mrpack archive: missing modrinth.index.json")
            })?;
            idx_entry.read_to_string(&mut index_str)?;
        }
        let parsed: MrpackIndex = serde_json::from_str(&index_str)?;

        // Extract `overrides/` and `client-overrides/`
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                continue;
            };

            let rel_override = if let Ok(r) = enclosed.strip_prefix("overrides") {
                Some(r.to_path_buf())
            } else if let Ok(r) = enclosed.strip_prefix("client-overrides") {
                Some(r.to_path_buf())
            } else {
                None
            };

            let Some(rel) = rel_override else {
                continue;
            };
            if rel.as_os_str().is_empty() {
                continue;
            }

            let out_path = mc_dir_clone.join(&rel);
            if entry.is_dir() {
                std::fs::create_dir_all(&out_path)?;
            } else {
                if let Some(parent) = out_path.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                let mut out = File::create(&out_path)?;
                io::copy(&mut entry, &mut out)?;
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
        let Some(url) = file.downloads.first().cloned() else {
            continue;
        };
        let Some(rel_path) = sanitize_relative_path(&file.path) else {
            continue;
        };

        download_items.push(DownloadItem {
            url,
            dest: mc_dir.join(rel_path),
            sha1: file.hashes.and_then(|h| h.sha1),
            size: file.file_size,
        });
    }

    if !download_items.is_empty() {
        let engine = DownloadEngine::new(concurrency);
        engine
            .download_all(
                download_items,
                None,
                &format!("mrpack-{}", instance.id),
                &format!("Importing modpack for {}", instance.name),
            )
            .await?;
    }

    Ok(instance.clone())
}
