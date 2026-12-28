use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{Cursor, Read, Seek};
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
    "mixinextras",
];

const MAX_MOD_META_BYTES: u64 = 2 * 1024 * 1024;
const MAX_NESTED_JAR_BYTES: u64 = 32 * 1024 * 1024;
const MAX_NESTED_JARS_PER_ARCHIVE: usize = 64;
const MAX_NESTED_DEPTH: usize = 3;

fn read_zip_text<R: Read + Seek>(archive: &mut ZipArchive<R>, name: &str) -> Option<String> {
    let entry = archive.by_name(name).ok()?;
    let mut raw = String::new();
    let read = entry.take(MAX_MOD_META_BYTES + 1).read_to_string(&mut raw).ok()?;
    if (read as u64) <= MAX_MOD_META_BYTES {
        Some(raw)
    } else {
        None
    }
}

fn collect_provides_from_fabric_json(val: &serde_json::Value, out_ids: &mut HashSet<String>) {
    if let Some(arr) = val.get("provides").and_then(|v| v.as_array()) {
        for item in arr {
            if let Some(alias) = item.as_str() {
                if !alias.is_empty() {
                    out_ids.insert(alias.to_ascii_lowercase());
                }
            }
        }
    }
}

fn collect_nested_jar_ids<R: Read + Seek>(
    archive: &mut ZipArchive<R>,
    declared_jars: &[String],
    depth: usize,
    out_ids: &mut HashSet<String>,
) {
    if depth >= MAX_NESTED_DEPTH {
        return;
    }

    let jar_paths: Vec<String> = if !declared_jars.is_empty() {
        declared_jars
            .iter()
            .take(MAX_NESTED_JARS_PER_ARCHIVE)
            .cloned()
            .collect()
    } else {
        let mut found = Vec::new();
        for i in 0..archive.len() {
            if found.len() >= MAX_NESTED_JARS_PER_ARCHIVE {
                break;
            }
            if let Ok(entry) = archive.by_index(i) {
                let Ok(name) = entry.name() else {
                    continue;
                };
                if name.starts_with("META-INF/jars/")
                    && name.to_ascii_lowercase().ends_with(".jar")
                {
                    found.push(name.to_string());
                }
            }
        }
        found
    };

    for jar_path in jar_paths {
        let mut buf = Vec::new();
        let read_ok = match archive.by_name(&jar_path) {
            Ok(entry) => {
                if entry.size() > MAX_NESTED_JAR_BYTES {
                    continue;
                }
                entry
                    .take(MAX_NESTED_JAR_BYTES + 1)
                    .read_to_end(&mut buf)
                    .is_ok_and(|n| (n as u64) <= MAX_NESTED_JAR_BYTES)
            }
            Err(_) => continue,
        };
        if !read_ok || buf.is_empty() {
            continue;
        }
        let Ok(mut nested) = ZipArchive::new(Cursor::new(buf)) else {
            continue;
        };
        let mut next_declared = Vec::new();
        if let Some(raw) = read_zip_text(&mut nested, "fabric.mod.json") {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(id) = val.get("id").and_then(|v| v.as_str()) {
                    out_ids.insert(id.to_ascii_lowercase());
                }
                collect_provides_from_fabric_json(&val, out_ids);
                if let Some(arr) = val.get("jars").and_then(|v| v.as_array()) {
                    for item in arr {
                        if let Some(f) = item.get("file").and_then(|v| v.as_str()) {
                            next_declared.push(f.to_string());
                        }
                    }
                }
            }
        } else if let Some(raw) = read_zip_text(&mut nested, "quilt.mod.json") {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                let ql = val.get("quilt_loader").unwrap_or(&val);
                if let Some(id) = ql.get("id").and_then(|v| v.as_str()) {
                    out_ids.insert(id.to_ascii_lowercase());
                }
            }
        } else {
            for toml_path in ["META-INF/neoforge.mods.toml", "META-INF/mods.toml"] {
                if let Some(raw) = read_zip_text(&mut nested, toml_path) {
                    if let Ok(parsed) = raw.parse::<toml::Value>() {
                        if let Some(mods_arr) = parsed.get("mods").and_then(|v| v.as_array()) {
                            for m in mods_arr {
                                if let Some(id) = m.get("modId").and_then(|v| v.as_str()) {
                                    out_ids.insert(id.to_ascii_lowercase());
                                }
                            }
                        }
                    }
                }
            }
        }
        if let Some(raw) = read_zip_text(&mut nested, "META-INF/jarjar/metadata.json") {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                if let Some(jars) = val.get("jars").and_then(|v| v.as_array()) {
                    for item in jars {
                        if let Some(p) = item.get("path").and_then(|v| v.as_str()) {
                            next_declared.push(p.to_string());
                        }
                    }
                }
            }
        }
        collect_nested_jar_ids(&mut nested, &next_declared, depth + 1, out_ids);
    }
}

fn compare_version_loose(a: &str, b: &str) -> std::cmp::Ordering {
    let parse_nums = |s: &str| -> Vec<u64> {
        let mut nums = Vec::new();
        let mut cur: Option<u64> = None;
        for ch in s.chars() {
            if let Some(d) = ch.to_digit(10) {
                cur = Some(cur.unwrap_or(0).saturating_mul(10).saturating_add(d as u64));
            } else if let Some(n) = cur.take() {
                nums.push(n);
            }
        }
        if let Some(n) = cur {
            nums.push(n);
        }
        nums
    };
    let na = parse_nums(a);
    let nb = parse_nums(b);
    for i in 0..na.len().max(nb.len()) {
        let va = na.get(i).copied().unwrap_or(0);
        let vb = nb.get(i).copied().unwrap_or(0);
        if va != vb {
            return va.cmp(&vb);
        }
    }
    a.cmp(b)
}

/// Removes duplicate enabled mod JARs sharing the same `mod_id`, keeping the newest version.
/// Prevents conflicts like `sodium-fabric-0.9.3.jar` alongside `sodium-fabric-0.9.4.jar`
/// pulled in by transitive dependencies during concurrent modpack installs.
pub fn dedupe_duplicate_mod_jars(mods_dir: &Path) -> Vec<String> {
    let Ok(entries) = std::fs::read_dir(mods_dir) else {
        return Vec::new();
    };
    let mut by_id: HashMap<String, Vec<(std::path::PathBuf, String, String, u64)>> = HashMap::new();
    let mut dummy_provided = HashSet::new();

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|s| s.to_str()).map(String::from) else {
            continue;
        };
        if !file_name.to_ascii_lowercase().ends_with(".jar") {
            continue;
        }
        let metas = extract_mods_metadata_from_jar(&path, &file_name, &mut dummy_provided);
        let Some(first) = metas.first() else {
            continue;
        };
        let mod_id = first.mod_id.trim().to_ascii_lowercase();
        if mod_id.is_empty() {
            continue;
        }
        let mtime = entry
            .metadata()
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);
        by_id
            .entry(mod_id)
            .or_default()
            .push((path, file_name, first.version.clone(), mtime));
    }

    let mut removed = Vec::new();
    for (_mod_id, mut group) in by_id {
        if group.len() < 2 {
            continue;
        }
        group.sort_by(|a, b| {
            compare_version_loose(&b.2, &a.2)
                .then_with(|| b.3.cmp(&a.3))
                .then_with(|| b.1.cmp(&a.1))
        });
        for (dup_path, dup_name, _, _) in group.into_iter().skip(1) {
            if std::fs::remove_file(&dup_path).is_ok() {
                removed.push(dup_name);
            }
        }
    }
    removed
}

fn extract_mods_metadata_from_jar(
    path: &Path,
    file_name: &str,
    provided_ids: &mut HashSet<String>,
) -> Vec<ScannedModMetadata> {
    let Ok(file) = File::open(path) else {
        return Vec::new();
    };
    let Ok(mut archive) = ZipArchive::new(file) else {
        return Vec::new();
    };

    // 1. Fabric: fabric.mod.json
    if let Some(raw) = read_zip_text(&mut archive, "fabric.mod.json") {
        if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(mod_id) = val.get("id").and_then(|v| v.as_str()) {
                let name = val
                    .get("name")
                    .and_then(|v| v.as_str())
                    .unwrap_or(mod_id)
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
                collect_provides_from_fabric_json(&val, provided_ids);
                let mut declared_jars = Vec::new();
                if let Some(arr) = val.get("jars").and_then(|v| v.as_array()) {
                    for item in arr {
                        if let Some(f) = item.get("file").and_then(|v| v.as_str()) {
                            declared_jars.push(f.to_string());
                        }
                    }
                }
                collect_nested_jar_ids(&mut archive, &declared_jars, 0, provided_ids);
                return vec![ScannedModMetadata {
                    file_name: file_name.to_string(),
                    mod_id: mod_id.to_string(),
                    name,
                    version,
                    loader: "Fabric".to_string(),
                    depends,
                }];
            }
        }
    }

    // 2. Quilt: quilt.mod.json
    if let Some(raw) = read_zip_text(&mut archive, "quilt.mod.json") {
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
                collect_nested_jar_ids(&mut archive, &[], 0, provided_ids);
                return vec![ScannedModMetadata {
                    file_name: file_name.to_string(),
                    mod_id: mod_id.to_string(),
                    name,
                    version,
                    loader: "Quilt".to_string(),
                    depends: Vec::new(),
                }];
            }
        }
    }

    // 3. NeoForge / Forge: META-INF/neoforge.mods.toml or META-INF/mods.toml
    for (toml_path, loader_label) in [
        ("META-INF/neoforge.mods.toml", "NeoForge"),
        ("META-INF/mods.toml", "Forge"),
    ] {
        if let Some(raw) = read_zip_text(&mut archive, toml_path) {
            if let Ok(parsed) = raw.parse::<toml::Value>() {
                if let Some(mods_arr) = parsed.get("mods").and_then(|v| v.as_array()) {
                    let mut declared_jarjar = Vec::new();
                    if let Some(jj_raw) = read_zip_text(&mut archive, "META-INF/jarjar/metadata.json")
                    {
                        if let Ok(jj_val) = serde_json::from_str::<serde_json::Value>(&jj_raw) {
                            if let Some(jars) = jj_val.get("jars").and_then(|v| v.as_array()) {
                                for item in jars {
                                    if let Some(p) = item.get("path").and_then(|v| v.as_str()) {
                                        declared_jarjar.push(p.to_string());
                                    }
                                }
                            }
                        }
                    }
                    collect_nested_jar_ids(&mut archive, &declared_jarjar, 0, provided_ids);

                    let mut results = Vec::new();
                    for mod_entry in mods_arr {
                        if let Some(mod_id) = mod_entry.get("modId").and_then(|v| v.as_str()) {
                            let name = mod_entry
                                .get("displayName")
                                .and_then(|v| v.as_str())
                                .unwrap_or(mod_id)
                                .to_string();
                            let version = mod_entry
                                .get("version")
                                .and_then(|v| v.as_str())
                                .unwrap_or("0.0.0")
                                .to_string();

                            let mut depends = Vec::new();
                            if let Some(dep_table) = parsed
                                .get("dependencies")
                                .and_then(|v| v.get(mod_id))
                                .and_then(|v| v.as_array())
                            {
                                for d in dep_table {
                                    let is_required = d
                                        .get("type")
                                        .and_then(|v| v.as_str())
                                        .map(|t| t.eq_ignore_ascii_case("required"))
                                        .unwrap_or_else(|| {
                                            d.get("mandatory")
                                                .and_then(|v| v.as_bool())
                                                .unwrap_or(false)
                                        });
                                    if is_required {
                                        if let Some(dep_id) =
                                            d.get("modId").and_then(|v| v.as_str())
                                        {
                                            if !BUILTIN_IGNORE_DEPS.contains(&dep_id) {
                                                depends.push(dep_id.to_string());
                                            }
                                        }
                                    }
                                }
                            }
                            results.push(ScannedModMetadata {
                                file_name: file_name.to_string(),
                                mod_id: mod_id.to_string(),
                                name,
                                version,
                                loader: loader_label.to_string(),
                                depends,
                            });
                        }
                    }
                    if !results.is_empty() {
                        return results;
                    }
                }
            }
        }
    }

    Vec::new()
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
    let mut provided_ids: HashSet<String> = HashSet::new();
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
        scanned_mods.extend(extract_mods_metadata_from_jar(&path, &file_name, &mut provided_ids));
    }

    let mut by_id: HashMap<String, Vec<String>> = HashMap::new();
    let mut present_ids: HashSet<String> = provided_ids;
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

    fn build_fabric_jar_bytes(json_body: &str, nested: &[(&str, &[u8])]) -> Vec<u8> {
        let mut cursor = Cursor::new(Vec::new());
        {
            let mut w = zip::ZipWriter::new(&mut cursor);
            w.start_file("fabric.mod.json", SimpleFileOptions::default())
                .unwrap();
            w.write_all(json_body.as_bytes()).unwrap();
            for (path, bytes) in nested {
                w.start_file(*path, SimpleFileOptions::default()).unwrap();
                w.write_all(bytes).unwrap();
            }
            w.finish().unwrap();
        }
        cursor.into_inner()
    }

    #[test]
    fn test_scan_resolves_jij_provides_and_mixinextras() {
        let root = std::env::temp_dir().join(format!("mc_scan_jij_{}", uuid::Uuid::new_v4().simple()));
        let mods_dir = root.join(".minecraft").join("mods");
        std::fs::create_dir_all(&mods_dir).unwrap();

        // 2-level nested JiJ: fabric-api -> nested-wrapper -> fabric-resource-loader-v0
        let level2 = build_fabric_jar_bytes(
            r#"{"id":"fabric-resource-loader-v0","name":"Resource Loader","version":"1.0","provides":["res-alias"]}"#,
            &[],
        );
        let shared_lib = build_fabric_jar_bytes(
            r#"{"id":"render-chest","name":"Render Chest","version":"2.0"}"#,
            &[],
        );
        let level1 = build_fabric_jar_bytes(
            r#"{"id":"nested-wrapper","version":"1.0","jars":[{"file":"META-INF/jars/res.jar"}]}"#,
            &[("META-INF/jars/res.jar", &level2)],
        );
        let fapi = build_fabric_jar_bytes(
            r#"{"id":"fabric-api","name":"Fabric API","version":"0.170.0","jars":[{"file":"META-INF/jars/wrap.jar"}]}"#,
            &[("META-INF/jars/wrap.jar", &level1)],
        );
        std::fs::write(mods_dir.join("fabric-api.jar"), fapi).unwrap();

        // Two top-level mods bundling the same JiJ library must NOT trigger DuplicateModId
        let mod_a = build_fabric_jar_bytes(
            r#"{"id":"skyblocker","name":"Skyblocker","version":"6.12","depends":{"fabric-api":"*","render-chest":"*","res-alias":"*"},"jars":[{"file":"META-INF/jars/rc.jar"}]}"#,
            &[("META-INF/jars/rc.jar", &shared_lib)],
        );
        let mod_b = build_fabric_jar_bytes(
            r#"{"id":"skyhanni","name":"SkyHanni","version":"9.10","depends":{"fabric-api":"*","render-chest":"*"},"jars":[{"file":"META-INF/jars/rc.jar"}]}"#,
            &[("META-INF/jars/rc.jar", &shared_lib)],
        );
        std::fs::write(mods_dir.join("skyblocker.jar"), mod_a).unwrap();
        std::fs::write(mods_dir.join("skyhanni.jar"), mod_b).unwrap();

        // Lithium depending on bundled mixinextras
        write_test_fabric_jar(
            &mods_dir.join("lithium.jar"),
            r#"{"id":"lithium","name":"Lithium","version":"0.26","depends":{"mixinextras":"*"}}"#,
        );

        let report = scan_instance_mods(&root, &ModLoaderType::Fabric).unwrap();
        assert_eq!(report.total_mods, 4);
        assert!(
            report.issues.is_empty(),
            "Expected zero issues, got: {:?}",
            report.issues
        );

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_dedupe_duplicate_mod_jars_keeps_newest_version() {
        let root = std::env::temp_dir().join(format!("ae_dedupe_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&root).unwrap();

        write_test_fabric_jar(
            &root.join("sodium-fabric-0.9.3+mc26.3.jar"),
            r#"{"id":"sodium","name":"Sodium","version":"0.9.3+mc26.3"}"#,
        );
        write_test_fabric_jar(
            &root.join("sodium-fabric-0.9.4+mc26.3.jar"),
            r#"{"id":"sodium","name":"Sodium","version":"0.9.4+mc26.3"}"#,
        );
        write_test_fabric_jar(
            &root.join("lithium-fabric-0.26.6.jar"),
            r#"{"id":"lithium","name":"Lithium","version":"0.26.6"}"#,
        );

        let removed = dedupe_duplicate_mod_jars(&root);
        assert_eq!(removed, vec!["sodium-fabric-0.9.3+mc26.3.jar".to_string()]);
        assert!(!root.join("sodium-fabric-0.9.3+mc26.3.jar").exists());
        assert!(root.join("sodium-fabric-0.9.4+mc26.3.jar").exists());
        assert!(root.join("lithium-fabric-0.26.6.jar").exists());

        let _ = std::fs::remove_dir_all(&root);
    }
}
