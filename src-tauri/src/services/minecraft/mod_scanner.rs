use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::Path;

use serde::{Deserialize, Serialize};
use zip::ZipArchive;

use crate::error::AppResult;
use crate::models::instance::ModLoaderType;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScannedModMetadata {
    pub file_name: String,
    pub mod_id: String,
    pub name: String,
    pub version: String,
    pub loader: String,
    pub depends: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModConflictIssue {
    pub severity: String, // "error" | "warning"
    pub issue_type: String, // "DuplicateModId" | "MissingDependency" | "IncompatibleLoader"
    pub mod_id: String,
    pub files: Vec<String>,
    pub missing_dep: Option<String>,
    pub message_vi: String,
    pub message_en: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModScanReport {
    pub total_mods: usize,
    pub scanned_mods: Vec<ScannedModMetadata>,
    pub issues: Vec<ModConflictIssue>,
}

const BUILTIN_IGNORE_DEPS: &[&str] = &[
    "minecraft",
    "java",
    "fabricloader",
    "fabric-loader",
    "quilt_loader",
    "forge",
    "neoforge",
    "fml",
    "fabric",
];

fn extract_mod_metadata_from_jar(path: &Path, file_name: &str) -> Option<ScannedModMetadata> {
    const MAX_MOD_META_BYTES: u64 = 2 * 1024 * 1024;
    let file = File::open(path).ok()?;
    let mut archive = ZipArchive::new(file).ok()?;

    // 1. Fabric: fabric.mod.json
    if let Ok(entry) = archive.by_name("fabric.mod.json") {
        let mut raw = String::new();
        if entry
            .take(MAX_MOD_META_BYTES + 1)
            .read_to_string(&mut raw)
            .is_ok_and(|n| (n as u64) <= MAX_MOD_META_BYTES)
        {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                let mod_id = val.get("id").and_then(|v| v.as_str())?.to_string();
                let name = val
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&mod_id)
                    .to_string();
                let version = val
                    .get("version")
                    .and_then(|v| v.as_str())
                    .unwrap_or("0.0.0")
                    .to_string();
                let mut depends = Vec::new();
                if let Some(obj) = val.get("depends").and_then(|v| v.as_object()) {
                    for k in obj.keys() {
                        if !BUILTIN_IGNORE_DEPS.contains(&k.as_str()) {
                            depends.push(k.clone());
                        }
                    }
                }
                return Some(ScannedModMetadata {
                    file_name: file_name.to_string(),
                    mod_id,
                    name,
                    version,
                    loader: "Fabric".to_string(),
                    depends,
                });
            }
        }
    }

    // 2. Quilt: quilt.mod.json
    if let Ok(entry) = archive.by_name("quilt.mod.json") {
        let mut raw = String::new();
        if entry
            .take(MAX_MOD_META_BYTES + 1)
            .read_to_string(&mut raw)
            .is_ok_and(|n| (n as u64) <= MAX_MOD_META_BYTES)
        {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                let ql = val.get("quilt_loader").unwrap_or(&val);
                if let Some(mod_id) = ql.get("id").and_then(|v| v.as_str()) {
                    let meta = ql.get("metadata");
                    let name = meta
                        .and_then(|m| m.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(mod_id)
                        .to_string();
                    let version = ql
                        .get("version")
                        .and_then(|v| v.as_str())
                        .unwrap_or("0.0.0")
                        .to_string();
                    return Some(ScannedModMetadata {
                        file_name: file_name.to_string(),
                        mod_id: mod_id.to_string(),
                        name,
                        version,
                        loader: "Quilt".to_string(),
                        depends: Vec::new(),
                    });
                }
            }
        }
    }

    // 3. NeoForge / Forge: META-INF/neoforge.mods.toml or META-INF/mods.toml
    for (toml_path, loader_label) in [
        ("META-INF/neoforge.mods.toml", "NeoForge"),
        ("META-INF/mods.toml", "Forge"),
    ] {
        if let Ok(entry) = archive.by_name(toml_path) {
            let mut raw = String::new();
            if entry
                .take(MAX_MOD_META_BYTES + 1)
                .read_to_string(&mut raw)
                .is_ok_and(|n| (n as u64) <= MAX_MOD_META_BYTES)
            {
                if let Ok(parsed) = raw.parse::<toml::Value>() {
                    if let Some(mods_arr) = parsed.get("mods").and_then(|v| v.as_array()) {
                        if let Some(first) = mods_arr.first() {
                            if let Some(mod_id) = first.get("modId").and_then(|v| v.as_str()) {
                                let name = first
                                    .get("displayName")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or(mod_id)
                                    .to_string();
                                let version = first
                                    .get("version")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or("0.0.0")
                                    .to_string();

                                let mut depends = Vec::new();
                                if let Some(dep_table) =
                                    parsed.get("dependencies").and_then(|v| v.get(mod_id)).and_then(|v| v.as_array())
                                {
                                    for d in dep_table {
                                        let mandatory = d
                                            .get("mandatory")
                                            .and_then(|v| v.as_bool())
                                            .unwrap_or(false);
                                        if mandatory {
                                            if let Some(dep_id) = d.get("modId").and_then(|v| v.as_str()) {
                                                if !BUILTIN_IGNORE_DEPS.contains(&dep_id) {
                                                    depends.push(dep_id.to_string());
                                                }
                                            }
                                        }
                                    }
                                }

                                return Some(ScannedModMetadata {
                                    file_name: file_name.to_string(),
                                    mod_id: mod_id.to_string(),
                                    name,
                                    version,
                                    loader: loader_label.to_string(),
                                    depends,
                                });
                            }
                        }
                    }
                }
            }
        }
    }

    None
}

/// Scans all enabled `.jar` files in `instance_dir/.minecraft/mods` for duplicates,
/// missing dependencies, and loader mismatches.
pub fn scan_instance_mods(
    instance_dir: &Path,
    expected_loader: &ModLoaderType,
) -> AppResult<ModScanReport> {
    let mods_dir = instance_dir.join(".minecraft").join("mods");
    if !mods_dir.is_dir() {
        return Ok(ModScanReport {
            total_mods: 0,
            scanned_mods: Vec::new(),
            issues: Vec::new(),
        });
    }

    let mut scanned_mods = Vec::new();
    for entry in std::fs::read_dir(&mods_dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let file_name = entry.file_name().to_string_lossy().to_string();
        if !file_name.to_ascii_lowercase().ends_with(".jar") {
            continue;
        }
        if let Some(meta) = extract_mod_metadata_from_jar(&path, &file_name) {
            scanned_mods.push(meta);
        }
    }

    let mut by_id: HashMap<String, Vec<String>> = HashMap::new();
    let mut present_ids: HashSet<String> = HashSet::new();
    for m in &scanned_mods {
        present_ids.insert(m.mod_id.to_ascii_lowercase());
        by_id
            .entry(m.mod_id.to_ascii_lowercase())
            .or_default()
            .push(m.file_name.clone());
    }

    let mut issues = Vec::new();

    // 1. Duplicate mod IDs
    for (mod_id, files) in &by_id {
        if files.len() > 1 {
            issues.push(ModConflictIssue {
                severity: "error".to_string(),
                issue_type: "DuplicateModId".to_string(),
                mod_id: mod_id.clone(),
                files: files.clone(),
                missing_dep: None,
                message_vi: format!(
                    "Phát hiện {} bản trùng lặp của mod '{}' ({}). Hãy tắt bớt 1 file.",
                    files.len(),
                    mod_id,
                    files.join(", ")
                ),
                message_en: format!(
                    "Detected {} duplicate files for mod '{}' ({}). Disable one copy.",
                    files.len(),
                    mod_id,
                    files.join(", ")
                ),
            });
        }
    }

    // 2. Missing dependencies
    for m in &scanned_mods {
        for dep in &m.depends {
            let dep_low = dep.to_ascii_lowercase();
            // Handle common aliases: fabric-api <-> fabric
            let has_dep = present_ids.contains(&dep_low)
                || (dep_low == "fabric-api" && present_ids.contains("fabric"))
                || (dep_low == "fabric" && present_ids.contains("fabric-api"));
            if !has_dep {
                issues.push(ModConflictIssue {
                    severity: "error".to_string(),
                    issue_type: "MissingDependency".to_string(),
                    mod_id: m.mod_id.clone(),
                    files: vec![m.file_name.clone()],
                    missing_dep: Some(dep.clone()),
                    message_vi: format!(
                        "Mod '{}' ({}) yêu cầu mod phụ thuộc '{}' nhưng chưa được cài.",
                        m.name, m.file_name, dep
                    ),
                    message_en: format!(
                        "Mod '{}' ({}) requires missing dependency '{}'.",
                        m.name, m.file_name, dep
                    ),
                });
            }
        }
    }

    // 3. Loader compatibility warnings
    for m in &scanned_mods {
        let mismatch = match expected_loader {
            ModLoaderType::Vanilla => true,
            ModLoaderType::Fabric => m.loader == "Forge" || m.loader == "NeoForge",
            ModLoaderType::Quilt => m.loader == "Forge" || m.loader == "NeoForge",
            ModLoaderType::Forge => m.loader == "Fabric" || m.loader == "Quilt",
            ModLoaderType::NeoForge => m.loader == "Fabric" || m.loader == "Quilt",
        };
        if mismatch {
            issues.push(ModConflictIssue {
                severity: "warning".to_string(),
                issue_type: "IncompatibleLoader".to_string(),
                mod_id: m.mod_id.clone(),
                files: vec![m.file_name.clone()],
                missing_dep: None,
                message_vi: format!(
                    "File '{}' dành cho {} nhưng Instance đang dùng {:?}.",
                    m.file_name, m.loader, expected_loader
                ),
                message_en: format!(
                    "File '{}' targets {} while this instance uses {:?}.",
                    m.file_name, m.loader, expected_loader
                ),
            });
        }
    }

    Ok(ModScanReport {
        total_mods: scanned_mods.len(),
        scanned_mods,
        issues,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use zip::write::SimpleFileOptions;

    fn write_test_fabric_jar(path: &Path, json_body: &str) {
        let f = File::create(path).unwrap();
        let mut w = zip::ZipWriter::new(f);
        w.start_file("fabric.mod.json", SimpleFileOptions::default())
            .unwrap();
        w.write_all(json_body.as_bytes()).unwrap();
        w.finish().unwrap();
    }

    #[test]
    fn test_scan_detects_duplicate_and_missing_dependency() {
        let root = std::env::temp_dir().join(format!("mc_scan_test_{}", uuid::Uuid::new_v4().simple()));
        let mods_dir = root.join(".minecraft").join("mods");
        std::fs::create_dir_all(&mods_dir).unwrap();

        write_test_fabric_jar(
            &mods_dir.join("sodium-0.5.jar"),
            r#"{"id":"sodium","name":"Sodium","version":"0.5.8"}"#,
        );
        write_test_fabric_jar(
            &mods_dir.join("sodium-0.6.jar"),
            r#"{"id":"sodium","name":"Sodium","version":"0.6.0"}"#,
        );
        write_test_fabric_jar(
            &mods_dir.join("iris.jar"),
            r#"{"id":"iris","name":"Iris Shaders","version":"1.7.0","depends":{"fabric-api":"*"}}"#,
        );

        let report = scan_instance_mods(&root, &ModLoaderType::Fabric).unwrap();
        assert_eq!(report.total_mods, 3);
        assert!(report
            .issues
            .iter()
            .any(|i| i.issue_type == "DuplicateModId" && i.mod_id == "sodium"));
        assert!(report
            .issues
            .iter()
            .any(|i| i.issue_type == "MissingDependency" && i.missing_dep.as_deref() == Some("fabric-api")));

        let _ = std::fs::remove_dir_all(&root);
    }
}
