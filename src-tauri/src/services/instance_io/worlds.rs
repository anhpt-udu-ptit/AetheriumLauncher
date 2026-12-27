use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use zip::write::SimpleFileOptions;

use crate::error::{AppError, AppResult};
use crate::models::instance::{WorldBackupInfo, WorldInfo};

fn saves_dir(instance_dir: &Path) -> PathBuf {
    instance_dir.join(".minecraft").join("saves")
}

fn dir_size_recursive(dir: &Path) -> u64 {
    let mut total = 0u64;
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            let Ok(ft) = entry.file_type() else { continue };
            // Skip symlinks/junctions to prevent infinite recursion or escaping saves/.
            if ft.is_symlink() {
                continue;
            }
            if ft.is_dir() {
                total = total.saturating_add(dir_size_recursive(&path));
            } else if ft.is_file() {
                if let Ok(meta) = entry.metadata() {
                    total = total.saturating_add(meta.len());
                }
            }
        }
    }
    total
}

fn format_system_time(time: std::time::SystemTime) -> String {
    let dt: chrono::DateTime<chrono::Utc> = time.into();
    dt.to_rfc3339()
}

/// Lists all Minecraft worlds inside `instances/{id}/.minecraft/saves`.
pub fn list_worlds(instance_dir: &Path) -> AppResult<Vec<WorldInfo>> {
    let saves = saves_dir(instance_dir);
    if !saves.is_dir() {
        return Ok(Vec::new());
    }

    let mut worlds = Vec::new();
    for entry in std::fs::read_dir(&saves)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }

        let folder_name = entry.file_name().to_string_lossy().to_string();
        let level_dat = path.join("level.dat");
        if !level_dat.is_file() && !path.join("region").is_dir() {
            continue;
        }

        let last_played = std::fs::metadata(&level_dat)
            .or_else(|_| entry.metadata())
            .and_then(|m| m.modified())
            .ok()
            .map(format_system_time);

        let icon_base64 = {
            let icon_path = path.join("icon.png");
            if icon_path.is_file() {
                std::fs::read(&icon_path)
                    .ok()
                    .map(|bytes| format!("data:image/png;base64,{}", STANDARD.encode(&bytes)))
            } else {
                None
            }
        };

        let size_bytes = dir_size_recursive(&path);

        worlds.push(WorldInfo {
            display_name: folder_name.clone(),
            folder_name,
            last_played,
            size_bytes,
            icon_base64,
        });
    }

    worlds.sort_by(|a, b| b.last_played.cmp(&a.last_played));
    Ok(worlds)
}

fn zip_directory_recursive(
    root: &Path,
    current: &Path,
    prefix: &str,
    writer: &mut zip::ZipWriter<File>,
    options: SimpleFileOptions,
) -> AppResult<()> {
    for entry in std::fs::read_dir(current)? {
        let entry = entry?;
        let path = entry.path();
        let rel = path
            .strip_prefix(root)
            .map_err(|e| AppError::from(format!("Failed to compute relative path: {}", e)))?;
        let rel_str = rel.to_string_lossy().replace('\\', "/");
        let zip_entry_name = if prefix.is_empty() {
            rel_str
        } else {
            format!("{}/{}", prefix, rel_str)
        };

        let Ok(ft) = entry.file_type() else { continue };
        // Never follow symlinks/junctions out of the world folder during backup.
        if ft.is_symlink() {
            continue;
        }
        if ft.is_dir() {
            writer.add_directory(format!("{}/", zip_entry_name), options)?;
            zip_directory_recursive(root, &path, prefix, writer, options)?;
        } else if ft.is_file() {
            writer.start_file(&zip_entry_name, options)?;
            let mut f = File::open(&path)?;
            io::copy(&mut f, writer)?;
        }
    }
    Ok(())
}

/// Zips a world folder into `instances/{id}/backups/{world}_{timestamp}.zip` and returns the backup path.
pub fn backup_world(instance_dir: &Path, world_folder: &str) -> AppResult<String> {
    let trimmed = world_folder.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(AppError::from("Invalid world folder name"));
    }

    let world_dir = saves_dir(instance_dir).join(trimmed);
    if !world_dir.is_dir() {
        return Err(AppError::from(format!(
            "World folder '{}' does not exist",
            trimmed
        )));
    }

    let backups_dir = instance_dir.join("backups");
    std::fs::create_dir_all(&backups_dir)?;

    let safe_name: String = trimmed
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let timestamp = chrono::Utc::now().format("%Y%m%d_%H%M%S");
    let zip_name = format!("{}_{}.zip", safe_name, timestamp);
    let zip_path = backups_dir.join(&zip_name);

    let file = File::create(&zip_path)?;
    let mut writer = zip::ZipWriter::new(file);
    let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    zip_directory_recursive(&world_dir, &world_dir, trimmed, &mut writer, options)?;
    writer.finish()?;

    Ok(zip_path.to_string_lossy().to_string())
}

/// Restores a world backup `.zip` into `instances/{id}/.minecraft/saves/`.
pub fn restore_world_backup(instance_dir: &Path, backup_zip_path: &Path) -> AppResult<()> {
    if !backup_zip_path.is_file() {
        return Err(AppError::from(format!(
            "Backup file '{}' not found",
            backup_zip_path.display()
        )));
    }

    let file = File::open(backup_zip_path)?;
    let mut archive = zip::ZipArchive::new(file)?;

    // Check whether entries already sit under a single folder containing level.dat
    let mut has_root_level_dat = false;
    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        if let Some(enclosed) = entry.enclosed_name() {
            if enclosed.components().count() == 1
                && enclosed.file_name().and_then(|s| s.to_str()) == Some("level.dat")
            {
                has_root_level_dat = true;
                break;
            }
        }
    }

    let saves = saves_dir(instance_dir);
    std::fs::create_dir_all(&saves)?;

    let fallback_raw = backup_zip_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("restored_world");
    let fallback_folder: String = fallback_raw
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | ' ') {
                c
            } else {
                '_'
            }
        })
        .collect::<String>()
        .trim()
        .to_string();
    let fallback_folder = if fallback_folder.is_empty() {
        "restored_world".to_string()
    } else {
        fallback_folder
    };

    let staging_dir = instance_dir
        .join("tmp")
        .join(format!("world_restore_{}", uuid::Uuid::new_v4().simple()));
    std::fs::create_dir_all(&staging_dir)?;

    const MAX_WORLD_ENTRY_BYTES: u64 = 256 * 1024 * 1024;
    const MAX_WORLD_TOTAL_BYTES: u64 = 1024 * 1024 * 1024;
    let mut total_extracted: u64 = 0;

    let extract_res: AppResult<()> = (|| {
        for i in 0..archive.len() {
            let entry = archive.by_index(i)?;
            let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
                continue;
            };
            let dest_path = staging_dir.join(&enclosed);
            if entry.is_dir() {
                std::fs::create_dir_all(&dest_path)?;
            } else {
                if let Some(parent) = dest_path.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                let mut out = File::create(&dest_path)?;
                let copied = io::copy(&mut entry.take(MAX_WORLD_ENTRY_BYTES + 1), &mut out)?;
                if copied > MAX_WORLD_ENTRY_BYTES {
                    drop(out);
                    let _ = std::fs::remove_file(&dest_path);
                    return Err(AppError::from(format!(
                        "World backup entry '{}' exceeds 256 MB safety limit",
                        enclosed.display()
                    )));
                }
                total_extracted = total_extracted.saturating_add(copied);
                if total_extracted > MAX_WORLD_TOTAL_BYTES {
                    return Err(AppError::from(
                        "World backup archive exceeds 1 GB uncompressed safety limit",
                    ));
                }
            }
        }
        Ok(())
    })();

    if let Err(e) = extract_res {
        let _ = std::fs::remove_dir_all(&staging_dir);
        return Err(e);
    }

    let extract_root = if has_root_level_dat {
        saves.join(&fallback_folder)
    } else {
        saves.clone()
    };
    std::fs::create_dir_all(&extract_root)?;

    // Move staged top-level entries into saves/ (backup existing target folder until replace completes)
    for item in std::fs::read_dir(&staging_dir)? {
        let item = item?;
        let src = item.path();
        let target = extract_root.join(item.file_name());
        if target.exists() {
            let rollback = saves.join(format!(
                ".rollback_{}_{}",
                item.file_name().to_string_lossy(),
                uuid::Uuid::new_v4().simple()
            ));
            if std::fs::rename(&target, &rollback).is_ok() {
                if let Err(e) = std::fs::rename(&src, &target) {
                    let _ = std::fs::rename(&rollback, &target);
                    let _ = std::fs::remove_dir_all(&staging_dir);
                    return Err(e.into());
                }
                let _ = std::fs::remove_dir_all(&rollback);
                continue;
            }
        }
        std::fs::rename(&src, &target)?;
    }
    let _ = std::fs::remove_dir_all(&staging_dir);

    Ok(())
}

/// Lists all `.zip` world backups in `instances/{id}/backups/`.
/// If `world_folder` is provided, filters backups matching that world prefix.
pub fn list_world_backups(
    instance_dir: &Path,
    world_folder: Option<&str>,
) -> AppResult<Vec<WorldBackupInfo>> {
    let backups_dir = instance_dir.join("backups");
    if !backups_dir.is_dir() {
        return Ok(Vec::new());
    }

    let prefix = world_folder.map(|w| {
        let safe: String = w
            .trim()
            .chars()
            .map(|c| {
                if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                    c
                } else {
                    '_'
                }
            })
            .collect();
        format!("{}_", safe)
    });

    let mut items = Vec::new();
    for entry in std::fs::read_dir(&backups_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.to_ascii_lowercase().ends_with(".zip") {
            continue;
        }
        if let Some(ref pfx) = prefix {
            if !file_name.starts_with(pfx) {
                continue;
            }
        }
        let meta = entry.metadata()?;
        let created_at = meta
            .modified()
            .map(format_system_time)
            .unwrap_or_else(|_| chrono::Utc::now().to_rfc3339());
        items.push(WorldBackupInfo {
            file_name,
            file_path: path.to_string_lossy().to_string(),
            size_bytes: meta.len(),
            created_at,
        });
    }

    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}

/// Restores a world backup by file name inside `instances/{id}/backups/`.
pub fn restore_world_backup_by_name(instance_dir: &Path, backup_file_name: &str) -> AppResult<()> {
    let trimmed = backup_file_name.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
        || !trimmed.to_ascii_lowercase().ends_with(".zip")
    {
        return Err(AppError::from("Invalid backup file name"));
    }
    let backup_zip_path = instance_dir.join("backups").join(trimmed);
    restore_world_backup(instance_dir, &backup_zip_path)
}
