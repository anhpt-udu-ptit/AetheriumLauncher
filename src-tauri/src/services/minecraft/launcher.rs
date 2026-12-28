use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Instant;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{Emitter, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, AccountType};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::models::performance::{
    HibernationMode, JavaVendorSource, LaunchSessionMetrics, OsBoostConfig,
};
use crate::services::java::{download_jre_for_vendor, required_java_major, scan_all_java};
use crate::services::minecraft::crash_analyzer::analyze_crash_log;
use crate::services::minecraft::fabric_quilt::{fetch_loader_versions, install_fabric_or_quilt};
use crate::services::minecraft::forge_neoforge::{
    fetch_forge_neoforge_versions, install_forge_or_neoforge,
};
use crate::services::minecraft::jvm_optimizer::{
    build_gpu_driver_env_vars, build_lwjgl_and_driver_args, build_safe_fallback_flags,
    validate_and_merge_jvm_flags,
};
use crate::services::minecraft::perf_metrics::{parse_gc_log_stats, record_session_metrics};
use crate::services::minecraft::telemetry::{get_launcher_memory_mb, get_process_telemetry};
use crate::services::minecraft::vanilla::{
    ensure_vanilla_installed, maven_coord_to_path,
};
use crate::services::system::os_boost::{
    activate_high_perf_power_plan, apply_gpu_preference_for_java,
    apply_process_priority_and_affinity, begin_high_res_timer, end_high_res_timer,
    restore_power_plan, trim_launcher_working_set,
};
use crate::state::AppState;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickPlayTarget {
    pub mode: String,
    pub identifier: String,
}

#[derive(Debug, Clone)]
pub struct LaunchRuntimeOptions {
    pub os_boost: OsBoostConfig,
    pub hibernation_mode: HibernationMode,
    pub preferred_java_vendor: JavaVendorSource,
    pub p_core_mask: Option<u64>,
    pub active_ui_kit: String,
    pub custom_theme_tokens: serde_json::Value,
    pub language: String,
}

impl Default for LaunchRuntimeOptions {
    fn default() -> Self {
        Self {
            os_boost: OsBoostConfig::default(),
            hibernation_mode: HibernationMode::MinimizeToTray,
            preferred_java_vendor: JavaVendorSource::Adoptium,
            p_core_mask: None,
            active_ui_kit: "aether-prismatic".to_string(),
            custom_theme_tokens: serde_json::json!({}),
            language: "vi".to_string(),
        }
    }
}

fn is_valid_java_binary(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    #[cfg(windows)]
    {
        name.eq_ignore_ascii_case("java.exe") || name.eq_ignore_ascii_case("javaw.exe")
    }
    #[cfg(not(windows))]
    {
        name == "java" || name == "javaw"
    }
}

/// Normalizes a user-provided Java path, recovering gracefully if the user selected
/// a JDK root folder or the `release` metadata file instead of `bin/javaw.exe`.
pub(crate) fn normalize_custom_java_path(raw: &Path) -> Option<PathBuf> {
    if is_valid_java_binary(raw) {
        return Some(raw.to_path_buf());
    }

    let base_dir = if raw.is_dir() {
        Some(raw)
    } else if raw
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("release"))
    {
        raw.parent()
    } else {
        None
    };

    if let Some(home) = base_dir {
        #[cfg(windows)]
        let candidates = [
            home.join("bin").join("javaw.exe"),
            home.join("bin").join("java.exe"),
            home.join("javaw.exe"),
            home.join("java.exe"),
        ];
        #[cfg(not(windows))]
        let candidates = [
            home.join("bin").join("javaw"),
            home.join("bin").join("java"),
            home.join("javaw"),
            home.join("java"),
        ];
        for cand in candidates {
            if is_valid_java_binary(&cand) {
                return Some(cand);
            }
        }
    }

    None
}

fn resolve_console_java(java_path: &Path) -> PathBuf {
    if java_path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("javaw.exe"))
    {
        if let Some(parent) = java_path.parent() {
            let sibling = parent.join("java.exe");
            if sibling.is_file() {
                return sibling;
            }
        }
    }
    java_path.to_path_buf()
}

fn has_lwjgl3ify_mod(game_dir: &Path) -> bool {
    if game_dir
        .join("config")
        .join("lwjgl3ify-relauncher.json")
        .is_file()
    {
        return true;
    }
    let mods_dir = game_dir.join("mods");
    let Ok(entries) = std::fs::read_dir(mods_dir) else {
        return false;
    };
    entries.flatten().any(|entry| {
        let path = entry.path();
        path.is_file()
            && entry
                .file_name()
                .to_str()
                .map(|n| n.to_ascii_lowercase())
                .is_some_and(|lower| lower.contains("lwjgl3ify") && lower.ends_with(".jar"))
    })
}

/// Repairs or initializes `.minecraft/config/lwjgl3ify-relauncher.json` so `lwjgl3ify`
/// never executes a non-executable file (such as `.../release`) or Java <= 8.
pub(crate) fn repair_lwjgl3ify_relauncher_config<F>(
    config_path: &Path,
    preferred_java_exe: &Path,
    ram_mb: u32,
    is_valid_java17_plus: F,
) -> AppResult<()>
where
    F: Fn(&Path) -> bool,
{
    let preferred_str = preferred_java_exe.to_string_lossy().to_string();
    let mut obj = if config_path.is_file() {
        std::fs::read_to_string(config_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Map<String, Value>>(&raw).ok())
            .unwrap_or_default()
    } else {
        serde_json::Map::new()
    };

    let existing_list: Vec<String> = obj
        .get("javaInstallationsCache")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.trim().to_string()))
                .collect()
        })
        .unwrap_or_default();

    let prev_index = obj
        .get("javaInstallation")
        .and_then(|v| v.as_u64())
        .map(|n| n as usize);
    let prev_selected = prev_index.and_then(|idx| existing_list.get(idx)).cloned();

    let mut cleaned: Vec<String> = Vec::new();
    for cand in existing_list {
        let p = Path::new(&cand);
        if is_valid_java_binary(p) && is_valid_java17_plus(p) {
            if !cleaned.iter().any(|x| x.eq_ignore_ascii_case(&cand)) {
                cleaned.push(cand);
            }
        }
    }

    if !cleaned.iter().any(|x| x.eq_ignore_ascii_case(&preferred_str)) {
        cleaned.insert(0, preferred_str.clone());
    }

    let selected_idx = prev_selected
        .as_deref()
        .and_then(|prev| cleaned.iter().position(|x| x.eq_ignore_ascii_case(prev)))
        .unwrap_or_else(|| {
            cleaned
                .iter()
                .position(|x| x.eq_ignore_ascii_case(&preferred_str))
                .unwrap_or(0)
        });

    obj.insert(
        "javaInstallationsCache".to_string(),
        Value::Array(cleaned.into_iter().map(Value::String).collect()),
    );
    obj.insert(
        "javaInstallation".to_string(),
        Value::Number(serde_json::Number::from(selected_idx as u64)),
    );
    // Keep launcher stdout/stderr connected across the lwjgl3ify relaunch so logs, crash reports,
    // playtime tracking, and the real exit code are not lost when the Java 8 bootstrap exits.
    obj.insert("forwardLogs".to_string(), Value::Bool(true));
    if !obj.contains_key("minMemoryMB") {
        obj.insert(
            "minMemoryMB".to_string(),
            Value::Number(serde_json::Number::from(512u64)),
        );
    }
    if obj
        .get("maxMemoryMB")
        .and_then(|v| v.as_u64())
        .unwrap_or(0)
        < 512
    {
        obj.insert(
            "maxMemoryMB".to_string(),
            Value::Number(serde_json::Number::from(ram_mb.max(512) as u64)),
        );
    }

    if let Some(parent) = config_path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let tmp_path = config_path.with_extension("json.tmp");
    std::fs::write(&tmp_path, serde_json::to_string_pretty(&Value::Object(obj))?)?;
    std::fs::rename(&tmp_path, config_path)?;
    Ok(())
}

async fn prepare_lwjgl3ify_relauncher_if_needed<L: Fn(&str)>(
    data_root: &Path,
    game_dir: &Path,
    instance: &InstanceConfig,
    preferred_vendor: JavaVendorSource,
    emit_log: &L,
) -> AppResult<()> {
    if !has_lwjgl3ify_mod(game_dir) {
        return Ok(());
    }

    let installed = scan_all_java(data_root);
    let picked = installed
        .iter()
        .find(|j| j.major_version == 17 && is_valid_java_binary(Path::new(&j.path)))
        .or_else(|| {
            installed
                .iter()
                .find(|j| j.major_version >= 17 && is_valid_java_binary(Path::new(&j.path)))
        })
        .cloned();

    let java17_bin = match picked {
        Some(j) => resolve_console_java(Path::new(&j.path)),
        None => {
            emit_log("[MC-Launcher] lwjgl3ify detected on legacy Forge — installing managed Java 17...");
            let downloaded = download_jre_for_vendor(data_root, 17, preferred_vendor).await?;
            resolve_console_java(Path::new(&downloaded.path))
        }
    };

    let config_path = game_dir.join("config").join("lwjgl3ify-relauncher.json");
    repair_lwjgl3ify_relauncher_config(&config_path, &java17_bin, instance.ram_mb, |p| {
        crate::services::java::detector::inspect_java_executable(p, false)
            .is_some_and(|info| info.major_version >= 17)
    })?;

    emit_log(&format!(
        "[MC-Launcher] lwjgl3ify relauncher configured -> {}",
        java17_bin.display()
    ));
    Ok(())
}

async fn resolve_java_runtime(
    data_root: &Path,
    instance: &InstanceConfig,
    preferred_vendor: JavaVendorSource,
) -> AppResult<(PathBuf, u32, bool)> {
    let required_major = required_java_major(&instance.mc_version);
    let installed = scan_all_java(data_root);

    if let Some(ref custom_path) = instance.java_path {
        if let Some(p) = normalize_custom_java_path(Path::new(custom_path.trim())) {
            let matched = installed.iter().find(|j| {
                Path::new(&j.path)
                    .parent()
                    .zip(p.parent())
                    .is_some_and(|(a, b)| a == b)
            });
            let major = matched.map(|j| j.major_version).unwrap_or(required_major);
            let shen = matched.map(|j| j.supports_shenandoah).unwrap_or(false);
            return Ok((resolve_console_java(&p), major, shen));
        }
    }

    if let Some(exact) = installed.iter().find(|j| j.major_version == required_major) {
        return Ok((
            resolve_console_java(Path::new(&exact.path)),
            exact.major_version,
            exact.supports_shenandoah,
        ));
    }

    if required_major >= 17 {
        if let Some(newer) = installed.iter().find(|j| j.major_version >= required_major) {
            return Ok((
                resolve_console_java(Path::new(&newer.path)),
                newer.major_version,
                newer.supports_shenandoah,
            ));
        }
    }

    let downloaded = download_jre_for_vendor(data_root, required_major, preferred_vendor).await?;
    Ok((
        resolve_console_java(Path::new(&downloaded.path)),
        downloaded.major_version,
        downloaded.supports_shenandoah,
    ))
}

fn load_version_chain(shared_dir: &Path, version_id: &str) -> AppResult<Vec<Value>> {
    let mut chain = Vec::new();
    let mut current = Some(version_id.to_string());
    let mut seen = HashSet::new();

    while let Some(vid) = current {
        if !seen.insert(vid.clone()) {
            break;
        }
        let path = shared_dir
            .join("versions")
            .join(&vid)
            .join(format!("{}.json", vid));
        let raw = std::fs::read_to_string(&path).map_err(|e| {
            AppError::from(format!("Missing version JSON '{}': {}", path.display(), e))
        })?;
        let json: Value = serde_json::from_str(&raw)?;
        current = json
            .get("inheritsFrom")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        chain.push(json);
    }

    // Order base -> child so child libraries/mainClass appear after/override base cleanly
    chain.reverse();
    Ok(chain)
}

fn detect_java_target_arch(java_exe: &Path) -> &'static str {
    if let Some(release_path) = java_exe
        .parent()
        .and_then(|p| p.parent())
        .map(|home| home.join("release"))
    {
        if let Ok(contents) = std::fs::read_to_string(release_path) {
            for line in contents.lines() {
                if let Some((k, v)) = line.split_once('=') {
                    if k.trim() == "OS_ARCH" {
                        let lower = v.trim().trim_matches('"').to_ascii_lowercase();
                        if lower.contains("aarch64") || lower.contains("arm64") {
                            return "arm64";
                        }
                        if lower.contains("64") || lower.contains("amd64") || lower.contains("x86_64") {
                            return "x64";
                        }
                        if lower.contains("86") || lower.contains("32") {
                            return "x86";
                        }
                    }
                }
            }
        }
    }
    crate::services::minecraft::vanilla::host_windows_arch()
}

fn native_zip_entry_matches_arch(normalized_path: &str, target_arch: &str) -> bool {
    let p = normalized_path.trim_start_matches('/').to_ascii_lowercase();
    if p.starts_with("meta-inf") {
        return false;
    }
    if p.starts_with("linux/")
        || p.contains("/linux/")
        || p.starts_with("macos/")
        || p.contains("/macos/")
        || p.starts_with("osx/")
        || p.contains("/osx/")
        || p.starts_with("freebsd/")
        || p.contains("/freebsd/")
    {
        return false;
    }
    if p.contains("windows/arm64/") || p.contains("windows/aarch64/") {
        return target_arch == "arm64";
    }
    if p.contains("windows/x86/") || p.contains("windows/32/") {
        return target_arch == "x86";
    }
    if p.contains("windows/x64/")
        || p.contains("windows/amd64/")
        || p.contains("windows/x86_64/")
        || p.contains("windows/64/")
    {
        return target_arch == "x64";
    }
    true
}

fn cleanup_stale_native_files(extract_dirs: &[PathBuf]) {
    for dir in extract_dirs {
        let Ok(entries) = std::fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if !path.is_file() {
                continue;
            }
            let ext = path
                .extension()
                .and_then(|e| e.to_str())
                .unwrap_or("")
                .to_ascii_lowercase();
            if matches!(ext.as_str(), "dll" | "so" | "dylib") {
                let _ = std::fs::remove_file(&path);
            }
        }
    }
}

fn extract_native_jar_to_dirs(
    jar_path: &Path,
    target_dirs: &[PathBuf],
    target_arch: &str,
) -> AppResult<usize> {
    if !jar_path.is_file() || target_dirs.is_empty() {
        return Ok(0);
    }
    let file = File::open(jar_path)?;
    let mut archive = zip::ZipArchive::new(file)?;
    let mut extracted_count = 0usize;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let path_str = enclosed.to_string_lossy().replace('\\', "/");
        if !native_zip_entry_matches_arch(&path_str, target_arch) {
            continue;
        }
        let ext = enclosed
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !matches!(ext.as_str(), "dll" | "so" | "dylib") {
            continue;
        }
        let Some(file_name) = enclosed.file_name().map(|n| n.to_os_string()) else {
            continue;
        };

        let needs_write: Vec<&PathBuf> = target_dirs
            .iter()
            .filter(|dir| !dir.join(&file_name).exists())
            .collect();
        if needs_write.is_empty() {
            continue;
        }

        let mut buf = Vec::new();
        io::Read::read_to_end(&mut entry, &mut buf)?;
        for dir in needs_write {
            let out_path = dir.join(&file_name);
            if !out_path.exists() {
                if let Ok(mut out) = File::create(&out_path) {
                    let _ = io::Write::write_all(&mut out, &buf);
                    extracted_count += 1;
                }
            }
        }
    }
    Ok(extracted_count)
}

fn is_windows_native_artifact(coord_name: &str, rel_path: &str) -> bool {
    let coord_l = coord_name.to_ascii_lowercase();
    let rel_l = rel_path.to_ascii_lowercase();
    coord_l.contains(":natives-windows") || rel_l.contains("-natives-windows")
}

fn library_key(coord: &str) -> String {
    let base = coord.split('@').next().unwrap_or(coord);
    let parts: Vec<&str> = base.split(':').collect();
    if parts.len() >= 4 {
        format!("{}:{}:{}", parts[0], parts[1], parts[3])
    } else if parts.len() >= 2 {
        format!("{}:{}", parts[0], parts[1])
    } else {
        coord.to_string()
    }
}

fn collect_native_target_dirs(
    chain: &[Value],
    vars: &HashMap<&str, String>,
    natives_dir: &Path,
    target_arch: &str,
) -> (Vec<PathBuf>, Vec<PathBuf>) {
    let mut extract_dirs: Vec<PathBuf> = vec![natives_dir.to_path_buf()];
    let mut create_dirs: Vec<PathBuf> = vec![natives_dir.to_path_buf()];
    let mut seen_extract: HashSet<String> =
        HashSet::from([natives_dir.to_string_lossy().to_ascii_lowercase()]);
    let mut seen_create: HashSet<String> = seen_extract.clone();

    let mut raw_jvm_args: Vec<String> = Vec::new();
    for v in chain {
        if let Some(args_obj) = v.get("arguments") {
            collect_arg_list_for_arch(args_obj.get("jvm"), vars, target_arch, &mut raw_jvm_args);
        }
    }

    let push_dir = |raw_val: &str, extract: bool, ext_vec: &mut Vec<PathBuf>, cre_vec: &mut Vec<PathBuf>, ext_set: &mut HashSet<String>, cre_set: &mut HashSet<String>| {
        let sep = if cfg!(windows) { ';' } else { ':' };
        for segment in raw_val.split(sep) {
            let trimmed = segment.trim().trim_matches('"');
            if trimmed.is_empty() || trimmed.contains("${") {
                continue;
            }
            let norm = PathBuf::from(trimmed.replace('/', std::path::MAIN_SEPARATOR_STR));
            let key = norm.to_string_lossy().to_ascii_lowercase();
            if cre_set.insert(key.clone()) {
                cre_vec.push(norm.clone());
            }
            if extract && ext_set.insert(key) {
                ext_vec.push(norm);
            }
        }
    };

    for arg in &raw_jvm_args {
        if let Some(val) = arg
            .strip_prefix("-Djava.library.path=")
            .or_else(|| arg.strip_prefix("-Dorg.lwjgl.librarypath="))
        {
            push_dir(val, true, &mut extract_dirs, &mut create_dirs, &mut seen_extract, &mut seen_create);
        } else if let Some(val) = arg
            .strip_prefix("-Djna.tmpdir=")
            .or_else(|| arg.strip_prefix("-Dorg.lwjgl.system.SharedLibraryExtractPath="))
            .or_else(|| arg.strip_prefix("-Dio.netty.native.workdir="))
        {
            push_dir(val, false, &mut extract_dirs, &mut create_dirs, &mut seen_extract, &mut seen_create);
        }
    }

    (extract_dirs, create_dirs)
}

fn collect_classpath_and_natives(
    chain: &[Value],
    shared_dir: &Path,
    extract_dirs: &[PathBuf],
    mc_version: &str,
    version_id: &str,
    target_arch: &str,
) -> AppResult<(Vec<String>, usize, Vec<String>)> {
    let libraries_dir = shared_dir.join("libraries");
    // Iterate child -> parent so loader libraries take precedence over vanilla libraries with same group:artifact
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut seen_paths: HashSet<PathBuf> = HashSet::new();
    let mut cp_entries: Vec<String> = Vec::new();
    let mut warnings: Vec<String> = Vec::new();
    let mut total_extracted: usize = 0;
    let arch_bits = if target_arch == "x86" { "32" } else { "64" };

    for ver_json in chain.iter().rev() {
        let Some(Value::Array(libs)) = ver_json.get("libraries") else {
            continue;
        };

        for lib in libs {
            if !crate::services::minecraft::vanilla::rules_allow_windows_for_arch(
                lib.get("rules"),
                target_arch,
            ) || !crate::services::minecraft::vanilla::library_matches_windows_arch(
                lib,
                target_arch,
            ) {
                continue;
            }

            // Legacy classifier natives (Minecraft <= 1.18.2)
            if let Some(win_key_raw) = lib
                .get("natives")
                .and_then(|n| n.get("windows"))
                .and_then(|v| v.as_str())
            {
                let win_key = win_key_raw.replace("${arch}", arch_bits);
                if let Some(rel) = lib
                    .get("downloads")
                    .and_then(|d| d.get("classifiers"))
                    .and_then(|c| c.get(&win_key).or_else(|| c.get("natives-windows")))
                    .and_then(|c| c.get("path"))
                    .and_then(|v| v.as_str())
                {
                    let native_jar =
                        libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                    if native_jar.is_file() {
                        match extract_native_jar_to_dirs(&native_jar, extract_dirs, target_arch) {
                            Ok(n) => total_extracted += n,
                            Err(e) => warnings.push(format!(
                                "Failed extracting legacy native jar {}: {}",
                                native_jar.display(),
                                e
                            )),
                        }
                    } else {
                        warnings.push(format!(
                            "Missing legacy native library: {}",
                            native_jar.display()
                        ));
                    }
                }
            }

            let coord_name = lib.get("name").and_then(|v| v.as_str()).unwrap_or("");
            let rel_path = lib
                .get("downloads")
                .and_then(|d| d.get("artifact"))
                .and_then(|a| a.get("path"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or_else(|| maven_coord_to_path(coord_name));

            let Some(rel) = rel_path else {
                continue;
            };
            let jar_path = libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
            if !jar_path.is_file() {
                if is_windows_native_artifact(coord_name, &rel) {
                    warnings.push(format!(
                        "Missing Windows native library: {}",
                        jar_path.display()
                    ));
                }
                continue;
            }

            // Deduplicate overrides before extracting or adding to classpath so child loader version wins cleanly
            if !coord_name.is_empty() {
                let key = library_key(coord_name);
                if !seen_keys.insert(key) {
                    continue;
                }
            }

            // Modern natives (MC 1.19+ / 26.x+) come as `:natives-windows` artifacts in `downloads.artifact`:
            // Extract DLLs into all native library directories AND keep the JAR on `-cp` for LWJGL SharedLibraryExtractPath!
            if is_windows_native_artifact(coord_name, &rel) {
                match extract_native_jar_to_dirs(&jar_path, extract_dirs, target_arch) {
                    Ok(n) => total_extracted += n,
                    Err(e) => warnings.push(format!(
                        "Failed extracting native jar {}: {}",
                        jar_path.display(),
                        e
                    )),
                }
            }

            if seen_paths.insert(jar_path.clone()) {
                cp_entries.push(jar_path.to_string_lossy().to_string());
            }
        }
    }

    // Add client jar (prefer version-specific if non-empty, else vanilla mc_version jar)
    let child_jar = shared_dir
        .join("versions")
        .join(version_id)
        .join(format!("{}.jar", version_id));
    let vanilla_jar = shared_dir
        .join("versions")
        .join(mc_version)
        .join(format!("{}.jar", mc_version));

    if child_jar.is_file() {
        cp_entries.push(child_jar.to_string_lossy().to_string());
    } else if vanilla_jar.is_file() {
        cp_entries.push(vanilla_jar.to_string_lossy().to_string());
    }

    Ok((cp_entries, total_extracted, warnings))
}

fn arg_rules_allow_for_arch(rules: Option<&Value>, target_arch: &str) -> bool {
    let Some(Value::Array(arr)) = rules else {
        return true;
    };
    let mut allowed = false;
    for rule in arr {
        if let Some(Value::Object(features)) = rule.get("features") {
            let demo = features
                .get("is_demo_user")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);
            let quick_play = features
                .keys()
                .any(|k| k.starts_with("is_quick_play") || k == "has_quick_plays_support");
            if demo || quick_play {
                continue;
            }
            // Allow `has_custom_resolution`
            if !features
                .get("has_custom_resolution")
                .and_then(|v| v.as_bool())
                .unwrap_or(false)
            {
                continue;
            }
        }

        let action = rule
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("allow");

        let os_ok = match rule.get("os") {
            None => true,
            Some(os_obj) => {
                let name_ok = os_obj
                    .get("name")
                    .and_then(|v| v.as_str())
                    .map(|n| n.eq_ignore_ascii_case("windows"))
                    .unwrap_or(true);
                let arch_ok = os_obj
                    .get("arch")
                    .and_then(|v| v.as_str())
                    .map(|a| {
                        let al = a.to_ascii_lowercase();
                        match target_arch {
                            "arm64" => al == "arm64" || al == "aarch64",
                            "x86" => al == "x86" || al == "i386" || al == "32",
                            _ => al == "x86_64" || al == "amd64" || al == "x64",
                        }
                    })
                    .unwrap_or(true);
                name_ok && arch_ok
            }
        };

        if os_ok {
            allowed = action == "allow";
        }
    }
    allowed
}

fn collect_arg_list_for_arch(
    val: Option<&Value>,
    vars: &HashMap<&str, String>,
    target_arch: &str,
    out: &mut Vec<String>,
) {
    let Some(Value::Array(arr)) = val else {
        return;
    };
    for item in arr {
        match item {
            Value::String(s) => out.push(substitute_placeholders(s, vars)),
            Value::Object(obj) => {
                if !arg_rules_allow_for_arch(obj.get("rules"), target_arch) {
                    continue;
                }
                match obj.get("value") {
                    Some(Value::String(s)) => out.push(substitute_placeholders(s, vars)),
                    Some(Value::Array(vs)) => {
                        for v in vs {
                            if let Some(s) = v.as_str() {
                                out.push(substitute_placeholders(s, vars));
                            }
                        }
                    }
                    _ => {}
                }
            }
            _ => {}
        }
    }
}

fn substitute_placeholders(raw: &str, vars: &HashMap<&str, String>) -> String {
    let mut out = raw.to_string();
    for (k, v) in vars {
        let token = format!("${{{}}}", k);
        if out.contains(&token) {
            out = out.replace(&token, v);
        }
    }
    out
}

fn collect_arg_list(
    val: Option<&Value>,
    vars: &HashMap<&str, String>,
    out: &mut Vec<String>,
) {
    collect_arg_list_for_arch(
        val,
        vars,
        crate::services::minecraft::vanilla::host_windows_arch(),
        out,
    );
}

fn supports_modern_quick_play(mc_version: &str) -> bool {
    let clean = mc_version.split(['-', '_']).next().unwrap_or(mc_version);
    let mut parts = clean.split('.').filter_map(|p| p.parse::<u32>().ok());
    match (parts.next(), parts.next()) {
        (Some(1), Some(minor)) => minor >= 20,
        (Some(major), _) if major >= 2 => true,
        _ => false,
    }
}

/// Prepares all Minecraft/loader assets, resolves Java, builds JVM & game arguments,
/// spawns the Minecraft process, and streams `game-log` / `game-exit` events to Tauri.
#[allow(clippy::too_many_arguments)]
pub async fn prepare_and_launch_instance(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &InstanceConfig,
    account: &AccountProfile,
    quick_play: Option<QuickPlayTarget>,
    concurrency: usize,
    runtime_opts: LaunchRuntimeOptions,
) -> AppResult<u32> {
    let prepare_start = Instant::now();
    let launcher_ram_before_mb = get_launcher_memory_mb();
    let safe_fallback = instance.perf_config.safe_fallback_pending;

    let emit_log = |msg: &str| {
        if let Some(handle) = app {
            let _ = handle.emit("game-log", msg.to_string());
        }
    };

    emit_log(&format!(
        "[MC-Launcher] Preparing instance '{}' ({} / {:?})...",
        instance.name, instance.mc_version, instance.loader
    ));
    if safe_fallback {
        emit_log(
            "[FPS Booster] Safe Fallback Mode active due to previous JVM/early crash — using standard G1GC and skipping OS overrides.",
        );
    }

    // 1. Resolve Java runtime & target CPU architecture
    let (java_exe, java_major, supports_shenandoah) =
        resolve_java_runtime(data_root, instance, runtime_opts.preferred_java_vendor).await?;
    let target_arch = detect_java_target_arch(&java_exe);
    let java_bin_str = java_exe.to_string_lossy().to_string();
    emit_log(&format!(
        "[MC-Launcher] Using Java {} ({}) at {}",
        java_major, target_arch, java_bin_str
    ));

    // 2. Ensure Vanilla + Mod Loader installed
    ensure_vanilla_installed(data_root, &instance.mc_version, concurrency).await?;

    let version_id = match &instance.loader {
        ModLoaderType::Vanilla => instance.mc_version.clone(),
        ModLoaderType::Fabric | ModLoaderType::Quilt => {
            let lv = match &instance.loader_version {
                Some(v) if !v.trim().is_empty() => v.clone(),
                _ => {
                    let versions =
                        fetch_loader_versions(&instance.loader, &instance.mc_version).await?;
                    let latest = versions.first().cloned();
                    versions
                        .into_iter()
                        .find(|v| v.stable)
                        .or(latest)
                        .map(|v| v.version)
                        .ok_or_else(|| {
                            AppError::from(format!(
                                "No {:?} version found for Minecraft {}",
                                instance.loader, instance.mc_version
                            ))
                        })?
                }
            };
            install_fabric_or_quilt(data_root, &instance.mc_version, &instance.loader, &lv).await?
        }
        ModLoaderType::Forge | ModLoaderType::NeoForge => {
            let lv = match &instance.loader_version {
                Some(v) if !v.trim().is_empty() => v.clone(),
                _ => {
                    let versions =
                        fetch_forge_neoforge_versions(&instance.loader, &instance.mc_version)
                            .await?;
                    let latest = versions.first().cloned();
                    versions
                        .into_iter()
                        .find(|v| v.stable)
                        .or(latest)
                        .map(|v| v.version)
                        .ok_or_else(|| {
                            AppError::from(format!(
                                "No {:?} version found for Minecraft {}",
                                instance.loader, instance.mc_version
                            ))
                        })?
                }
            };
            install_forge_or_neoforge(
                data_root,
                &instance.mc_version,
                &instance.loader,
                &lv,
                &java_bin_str,
            )
            .await?
        }
    };

    // 3. Load version inheritance chain & extract natives + classpath
    let shared_dir = data_root.join("shared");
    let instance_dir = data_root.join("instances").join(&instance.id);
    let game_dir = instance_dir.join(".minecraft");
    let natives_dir = instance_dir.join("natives");
    let assets_dir = shared_dir.join("assets");

    for sub in ["mods", "saves", "resourcepacks", "shaderpacks", "screenshots"] {
        tokio::fs::create_dir_all(game_dir.join(sub)).await?;
    }

    prepare_lwjgl3ify_relauncher_if_needed(
        data_root,
        &game_dir,
        instance,
        runtime_opts.preferred_java_vendor,
        &emit_log,
    )
    .await?;

    // Default GUI Scale to x2 when unset or Auto (0), preserving explicit user choice
    if let Ok(true) = crate::services::instance_io::options::ensure_default_gui_scale(&instance_dir, 2) {
        emit_log("[Launcher] Defaulted GUI Scale to x2 (guiScale:2).");
    }

    // Auto-remove older duplicate mod JARs sharing the same mod_id before launch
    let launch_mods_dir = game_dir.join("mods");
    if launch_mods_dir.is_dir() {
        let removed_dups =
            crate::services::minecraft::mod_scanner::dedupe_duplicate_mod_jars(&launch_mods_dir);
        if !removed_dups.is_empty() {
            emit_log(&format!(
                "[Mod Scanner] Removed {} older duplicate mod(s): {}",
                removed_dups.len(),
                removed_dups.join(", ")
            ));
        }
    }

    // Built-in Aetherium Companion Mod sync & authenticated IPC bridge
    let mut companion_ipc: Option<crate::services::minecraft::companion::CompanionIpcHandle> = None;
    match crate::services::minecraft::companion::sync_companion_mod_for_instance(
        app,
        data_root,
        &game_dir,
        instance,
    ) {
        Ok(Some(jar_path)) => {
            emit_log(&format!(
                "[Aetherium Mod] Synced built-in companion -> {}",
                jar_path.file_name().and_then(|n| n.to_str()).unwrap_or("companion.jar")
            ));
            match crate::services::minecraft::companion::start_companion_ipc_server().await {
                Ok(ipc) => {
                    let bridge = crate::services::minecraft::companion::LauncherBridgeConfig {
                        instance_id: instance.id.clone(),
                        active_ui_kit: runtime_opts.active_ui_kit.clone(),
                        custom_theme_tokens: runtime_opts.custom_theme_tokens.clone(),
                        language: runtime_opts.language.clone(),
                        ipc_port: ipc.port,
                        ipc_token: ipc.token.clone(),
                    };
                    if let Err(e) = crate::services::minecraft::companion::write_launcher_bridge_config(
                        &game_dir, &bridge,
                    ) {
                        emit_log(&format!("[Aetherium Mod/WARN] Could not write launcher_bridge.json: {}", e));
                    } else {
                        emit_log(&format!(
                            "[Aetherium Mod] IPC bridge listening on 127.0.0.1:{} (theme={})",
                            ipc.port, bridge.active_ui_kit
                        ));
                    }
                    companion_ipc = Some(ipc);
                }
                Err(e) => {
                    emit_log(&format!("[Aetherium Mod/WARN] IPC bridge disabled: {}", e));
                }
            }
        }
        Ok(None) => {}
        Err(e) => {
            emit_log(&format!("[Aetherium Mod/WARN] Sync failed: {}", e));
        }
    }

    let chain = load_version_chain(&shared_dir, &version_id)?;
    let sep = if cfg!(windows) { ";" } else { ":" };
    let mut pre_vars: HashMap<&str, String> = HashMap::new();
    pre_vars.insert("natives_directory", natives_dir.to_string_lossy().to_string());
    pre_vars.insert(
        "library_directory",
        shared_dir.join("libraries").to_string_lossy().to_string(),
    );
    pre_vars.insert("classpath_separator", sep.to_string());
    pre_vars.insert("launcher_name", "MC-Launcher".to_string());
    pre_vars.insert("launcher_version", env!("CARGO_PKG_VERSION").to_string());

    let (extract_dirs, create_dirs) =
        collect_native_target_dirs(&chain, &pre_vars, &natives_dir, target_arch);
    for dir in &create_dirs {
        tokio::fs::create_dir_all(dir).await?;
    }
    cleanup_stale_native_files(&extract_dirs);

    let (cp_entries, extracted_count, native_warnings) = collect_classpath_and_natives(
        &chain,
        &shared_dir,
        &extract_dirs,
        &instance.mc_version,
        &version_id,
        target_arch,
    )?;
    for w in native_warnings {
        emit_log(&format!("[MC-Launcher/WARN] {}", w));
    }
    emit_log(&format!(
        "[MC-Launcher] Prepared {} classpath entries and {} native library file(s) (arch={}).",
        cp_entries.len(),
        extracted_count,
        target_arch
    ));
    let classpath_str = cp_entries.join(sep);

    // 4. Determine mainClass & asset index name from chain (base -> child)
    let mut main_class = "net.minecraft.client.main.Main".to_string();
    let mut asset_index_id = instance.mc_version.clone();
    for v in &chain {
        if let Some(mc) = v.get("mainClass").and_then(|s| s.as_str()) {
            main_class = mc.to_string();
        }
        if let Some(a) = v
            .get("assetIndex")
            .and_then(|ai| ai.get("id"))
            .and_then(|s| s.as_str())
        {
            asset_index_id = a.to_string();
        } else if let Some(a) = v.get("assets").and_then(|s| s.as_str()) {
            asset_index_id = a.to_string();
        }
    }

    let mut jvm_args: Vec<String> = Vec::new();

    let gc_log_path = if runtime_opts.os_boost.enable_gc_diagnostics && !safe_fallback {
        let p = instance_dir.join("gc_diagnostics.log");
        let _ = std::fs::remove_file(&p);
        Some(p)
    } else {
        None
    };

    if safe_fallback {
        jvm_args.extend(build_safe_fallback_flags(instance.ram_mb));
    } else {
        let validation = validate_and_merge_jvm_flags(
            &instance.jvm_preset,
            instance.ram_mb,
            java_major,
            &instance.custom_jvm_args,
            supports_shenandoah,
        );
        for w in &validation.warnings {
            emit_log(&format!("[JVM Validator/WARN] {}", w));
        }
        for c in &validation.conflicts_resolved {
            emit_log(&format!("[JVM Validator] {}", c));
        }
        jvm_args.extend(validation.flags);

        for extra in build_lwjgl_and_driver_args(java_major, &instance.mc_version) {
            if !jvm_args.contains(&extra) {
                jvm_args.push(extra);
            }
        }

        if let Some(ref gcp) = gc_log_path {
            if java_major >= 17 {
                // Quote file path because Windows drive letters (`C:\...`) contain `:` which splits -Xlog options.
                jvm_args.push(format!("-Xlog:gc*:file=\"{}\":time,uptime,level,tags", gcp.display()));
            } else {
                jvm_args.push(format!("-Xloggc:{}", gcp.display()));
                jvm_args.push("-XX:+PrintGCDetails".to_string());
            }
        }
    }

    // Optional pre-launch options.txt tuning if locked on launch
    if !safe_fallback && instance.perf_config.auto_tune_options_on_launch {
        if let Some(preset) = instance.perf_config.perf_preset {
            if crate::services::instance_io::options::apply_options_fps_preset(
                &instance_dir,
                &instance.mc_version,
                preset,
            )
            .is_ok()
            {
                emit_log(&format!(
                    "[FPS Booster] Applied pre-launch options.txt preset ({:?}) with auto-backup.",
                    preset
                ));
            }
        }
    }

    // Pre-spawn OS/GPU Boost (Windows HKCU GPU preference & High Perf power plan)
    if !safe_fallback {
        if runtime_opts.os_boost.prefer_discrete_gpu {
            if let Ok(count) = apply_gpu_preference_for_java(data_root, &java_exe) {
                if count > 0 {
                    emit_log(&format!(
                        "[OS Boost] Enforced High Performance GPU preference (HKCU) for {} Java binary(ies).",
                        count
                    ));
                }
            }
        }
        if runtime_opts.os_boost.high_performance_power_plan {
            if let Some(plan_guid) = activate_high_perf_power_plan(data_root) {
                emit_log(&format!(
                    "[OS Boost] Activated High Performance Power Plan ({}) — will auto-restore on exit.",
                    plan_guid
                ));
            }
        }
    }

    let uuid_nodash = account.uuid.replace('-', "");
    let access_token = if account.access_token.trim().is_empty() {
        "0".to_string()
    } else {
        account.access_token.clone()
    };
    let user_type = match account.account_type {
        AccountType::Microsoft => "msa".to_string(),
    };

    let mut vars: HashMap<&str, String> = HashMap::new();
    vars.insert("auth_player_name", account.username.clone());
    vars.insert("version_name", version_id.clone());
    vars.insert("game_directory", game_dir.to_string_lossy().to_string());
    vars.insert("assets_root", assets_dir.to_string_lossy().to_string());
    vars.insert("assets_index_name", asset_index_id);
    vars.insert("auth_uuid", uuid_nodash);
    vars.insert("auth_access_token", access_token);
    vars.insert("user_type", user_type);
    vars.insert("user_properties", "{}".to_string());
    vars.insert("auth_xuid", "0".to_string());
    vars.insert("clientid", "0".to_string());
    vars.insert("game_assets", assets_dir.to_string_lossy().to_string());
    vars.insert("version_type", "MC-Launcher".to_string());
    vars.insert("natives_directory", natives_dir.to_string_lossy().to_string());
    vars.insert("launcher_name", "MC-Launcher".to_string());
    vars.insert("launcher_version", env!("CARGO_PKG_VERSION").to_string());
    vars.insert("classpath", classpath_str.clone());
    vars.insert(
        "library_directory",
        shared_dir.join("libraries").to_string_lossy().to_string(),
    );
    vars.insert("classpath_separator", sep.to_string());
    vars.insert("resolution_width", instance.resolution_width.to_string());
    vars.insert("resolution_height", instance.resolution_height.to_string());

    // Collect JVM args from version chain (`arguments.jvm`), plus fallback `-Djava.library.path`, `-Dorg.lwjgl.librarypath` & `-cp`
    let mut manifest_jvm_args: Vec<String> = Vec::new();
    for v in &chain {
        if let Some(args_obj) = v.get("arguments") {
            collect_arg_list_for_arch(args_obj.get("jvm"), &vars, target_arch, &mut manifest_jvm_args);
        }
    }

    if !manifest_jvm_args
        .iter()
        .chain(jvm_args.iter())
        .any(|a| a.starts_with("-Djava.library.path="))
    {
        jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
    }
    if !manifest_jvm_args
        .iter()
        .chain(jvm_args.iter())
        .any(|a| a.starts_with("-Dorg.lwjgl.librarypath="))
    {
        jvm_args.push(format!("-Dorg.lwjgl.librarypath={}", natives_dir.display()));
    }
    if java_major >= 24
        && !manifest_jvm_args
            .iter()
            .chain(jvm_args.iter())
            .any(|a| a.starts_with("--enable-native-access"))
    {
        jvm_args.push("--enable-native-access=ALL-UNNAMED".to_string());
    }
    jvm_args.extend(manifest_jvm_args);
    if !jvm_args.iter().any(|a| a == "-cp" || a == "-classpath") {
        jvm_args.push("-cp".to_string());
        jvm_args.push(classpath_str);
    }

    // Collect game args (`arguments.game` or legacy `minecraftArguments`)
    let mut game_args: Vec<String> = Vec::new();
    let has_modern_args = chain
        .iter()
        .any(|v| v.get("arguments").and_then(|a| a.get("game")).is_some());

    if has_modern_args {
        for v in &chain {
            if let Some(args_obj) = v.get("arguments") {
                collect_arg_list(args_obj.get("game"), &vars, &mut game_args);
            }
        }
    } else {
        let legacy = chain
            .iter()
            .rev()
            .find_map(|v| v.get("minecraftArguments").and_then(|s| s.as_str()))
            .unwrap_or("");
        for token in legacy.split_whitespace() {
            game_args.push(substitute_placeholders(token, &vars));
        }
    }

    if !game_args.iter().any(|a| a == "--width") {
        game_args.push("--width".to_string());
        game_args.push(instance.resolution_width.to_string());
    }
    if !game_args.iter().any(|a| a == "--height") {
        game_args.push("--height".to_string());
        game_args.push(instance.resolution_height.to_string());
    }

    // Quick Play arguments
    if let Some(qp) = quick_play {
        let target_id = qp.identifier.trim().to_string();
        if !target_id.is_empty() {
            if qp.mode.eq_ignore_ascii_case("singleplayer") {
                if supports_modern_quick_play(&instance.mc_version) {
                    game_args.push("--quickPlaySingleplayer".to_string());
                    game_args.push(target_id);
                }
            } else if qp.mode.eq_ignore_ascii_case("multiplayer") {
                if supports_modern_quick_play(&instance.mc_version) {
                    game_args.push("--quickPlayMultiplayer".to_string());
                    game_args.push(target_id);
                } else {
                    let (host, port) = if let Some(rest) = target_id.strip_prefix('[') {
                        if let Some((h, after)) = rest.split_once(']') {
                            let p = after.strip_prefix(':').unwrap_or("25565");
                            (h.to_string(), p.to_string())
                        } else {
                            (target_id, "25565".to_string())
                        }
                    } else if target_id.matches(':').count() == 1 {
                        target_id
                            .rsplit_once(':')
                            .map(|(h, p)| (h.to_string(), p.to_string()))
                            .unwrap_or((target_id, "25565".to_string()))
                    } else {
                        (target_id, "25565".to_string())
                    };
                    game_args.push("--server".to_string());
                    game_args.push(host);
                    game_args.push("--port".to_string());
                    game_args.push(port);
                }
            }
        }
    }

    let mut cmd = Command::new(&java_exe);
    cmd.current_dir(&game_dir)
        .args(&jvm_args)
        .arg(&main_class)
        .args(&game_args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    if !safe_fallback && runtime_opts.os_boost.prefer_discrete_gpu {
        for (k, v) in build_gpu_driver_env_vars() {
            cmd.env(k, v);
        }
        emit_log("[OS Boost] Applied OpenGL threaded driver env vars & LWJGL fast-path flags.");
    }

    let timer_boost_active = if !safe_fallback && runtime_opts.os_boost.high_res_timer {
        let active = begin_high_res_timer();
        if active {
            emit_log("[OS Boost] Enabled Windows 1ms high-resolution timer for frametime stability.");
        }
        active
    } else {
        false
    };

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            if timer_boost_active {
                end_high_res_timer();
            }
            let _ = restore_power_plan(data_root);
            return Err(AppError::from(format!("Failed to launch Java process: {}", e)));
        }
    };

    let pid = child.id().unwrap_or(0);
    let prepare_ms = prepare_start.elapsed().as_millis() as u64;
    let launch_instant = Instant::now();
    emit_log(&format!(
        "[MC-Launcher] Launched Minecraft PID {} in {} ms (version={}, player={})",
        pid, prepare_ms, version_id, account.username
    ));

    // Post-spawn OS Boost: Process Priority & Safe P-Core Affinity
    if !safe_fallback && pid > 0 {
        let mask = if runtime_opts.os_boost.pin_p_cores {
            runtime_opts.p_core_mask
        } else {
            None
        };
        for note in apply_process_priority_and_affinity(pid, runtime_opts.os_boost.process_priority, mask) {
            emit_log(&format!("[OS Boost] {}", note));
        }
    }

    // Launcher Hibernation: shed WebView2/GPU/RAM while Minecraft runs
    let hib_mode = runtime_opts.hibernation_mode;
    if let Some(handle) = app {
        match hib_mode {
            HibernationMode::None => {}
            HibernationMode::LightHibernate => {
                let _ = handle.emit("launcher-hibernate-state", true);
                trim_launcher_working_set();
            }
            HibernationMode::MinimizeToTray | HibernationMode::CloseLauncher => {
                let _ = handle.emit("launcher-hibernate-state", true);
                if let Some(win) = handle.get_webview_window("main") {
                    if hib_mode == HibernationMode::MinimizeToTray {
                        if win.hide().is_err() {
                            let _ = win.minimize();
                        }
                    } else {
                        let _ = win.hide();
                    }
                }
                trim_launcher_working_set();
            }
        }
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let app_cloned = app.cloned();
    let inst_dir_cloned = instance_dir.clone();
    let data_root_cloned = data_root.to_path_buf();
    let instance_id_cloned = instance.id.clone();
    let instance_cloned = instance.clone();
    let account_cloned = account.clone();
    let runtime_opts_cloned = runtime_opts.clone();
    let preset_used_str = instance
        .perf_config
        .perf_preset
        .map(|p| format!("{:?}", p))
        .unwrap_or_else(|| "Custom".to_string());
    let jvm_preset_str = format!("{:?}", instance.jvm_preset);
    let ram_allocated_mb = instance.ram_mb;

    tokio::spawn(async move {
        let log_buffer = Arc::new(Mutex::new(Vec::<String>::new()));
        let time_to_window_ms = Arc::new(AtomicU64::new(0));
        let peak_game_ram = Arc::new(AtomicU64::new(0));
        let hibernated_launcher_ram = Arc::new(AtomicU64::new(0));
        let monitor_stop = Arc::new(AtomicBool::new(false));

        let peak_clone = peak_game_ram.clone();
        let hib_ram_clone = hibernated_launcher_ram.clone();
        let stop_clone = monitor_stop.clone();
        let telemetry_task = tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_secs(2)).await;
            if hib_mode != HibernationMode::None {
                trim_launcher_working_set();
                hib_ram_clone.store(get_launcher_memory_mb(), Ordering::Relaxed);
            }
            while !stop_clone.load(Ordering::Relaxed) {
                let tel = get_process_telemetry(pid);
                if tel.running {
                    let prev = peak_clone.load(Ordering::Relaxed);
                    if tel.memory_mb > prev {
                        peak_clone.store(tel.memory_mb, Ordering::Relaxed);
                    }
                } else {
                    break;
                }
                tokio::time::sleep(std::time::Duration::from_secs(5)).await;
            }
        });

        let buf_out = log_buffer.clone();
        let app_out = app_cloned.clone();
        let ttw_out = time_to_window_ms.clone();
        let stdout_task = tokio::spawn(async move {
            if let Some(out) = stdout {
                let mut reader = BufReader::new(out).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if ttw_out.load(Ordering::Relaxed) == 0
                        && (line.contains("LWJGL")
                            || line.contains("OpenGL")
                            || line.contains("Setting user:"))
                    {
                        ttw_out.store(launch_instant.elapsed().as_millis() as u64, Ordering::Relaxed);
                    }
                    if let Some(ref handle) = app_out {
                        let _ = handle.emit("game-log", line.clone());
                    }
                    let mut guard = buf_out.lock().await;
                    if guard.len() >= 600 {
                        guard.remove(0);
                    }
                    guard.push(line);
                }
            }
        });

        let buf_err = log_buffer.clone();
        let app_err = app_cloned.clone();
        let stderr_task = tokio::spawn(async move {
            if let Some(err) = stderr {
                let mut reader = BufReader::new(err).lines();
                while let Ok(Some(line)) = reader.next_line().await {
                    if let Some(ref handle) = app_err {
                        let _ = handle.emit("game-log", line.clone());
                    }
                    let mut guard = buf_err.lock().await;
                    if guard.len() >= 600 {
                        guard.remove(0);
                    }
                    guard.push(line);
                }
            }
        });

        let exit_code = match child.wait().await {
            Ok(status) => status.code().unwrap_or(-1),
            Err(_) => -1,
        };
        let runtime_secs = launch_instant.elapsed().as_secs();
        monitor_stop.store(true, Ordering::Relaxed);

        let _ = tokio::join!(stdout_task, stderr_task);
        telemetry_task.abort();

        // Check if Aetherium Companion requested a Fast Relaunch with pending mod changes
        let pending_relaunch = if let Some(mut ipc) = companion_ipc {
            ipc.shutdown();
            ipc.take_pending_relaunch()
        } else {
            None
        };

        if let Some(relaunch) = pending_relaunch {
            if let Some(ref handle) = app_cloned {
                if let Some(app_state) = handle.try_state::<AppState>() {
                    app_state.active_game_pids.lock().unwrap().remove(&pid);
                }
                let _ = handle.emit(
                    "game-log",
                    format!(
                        "[Aetherium Mod] Applying {} mod change(s) and fast-relaunching...",
                        relaunch.changes.len()
                    ),
                );
            }
            if let Err(e) = crate::services::minecraft::companion::apply_mod_changes(
                &inst_dir_cloned,
                &relaunch.changes,
            ) {
                if let Some(ref handle) = app_cloned {
                    let _ = handle.emit(
                        "game-log",
                        format!("[Aetherium Mod/ERR] Failed to apply mod changes: {}", e),
                    );
                }
            }
            let _ = std::fs::remove_file(
                inst_dir_cloned
                    .join(".minecraft")
                    .join("config")
                    .join("aetherium")
                    .join("launcher_bridge.json"),
            );
            let _ = restore_power_plan(&data_root_cloned);
            if timer_boost_active {
                end_high_res_timer();
            }
            let app_rel = app_cloned.clone();
            let dr_rel = data_root_cloned.clone();
            let inst_rel = instance_cloned.clone();
            let acc_rel = account_cloned.clone();
            let opts_rel = runtime_opts_cloned.clone();
            let qp_rel = relaunch.quick_play.clone();
            std::thread::spawn(move || {
                match tauri::async_runtime::block_on(prepare_and_launch_instance(
                    app_rel.as_ref(),
                    &dr_rel,
                    &inst_rel,
                    &acc_rel,
                    qp_rel,
                    concurrency,
                    opts_rel,
                )) {
                    Ok(new_pid) => {
                        if let Some(ref handle) = app_rel {
                            if let Some(app_state) = handle.try_state::<AppState>() {
                                app_state.active_game_pids.lock().unwrap().insert(new_pid);
                            }
                        }
                    }
                    Err(err) => {
                        if let Some(ref handle) = app_rel {
                            let _ = handle.emit("launcher-hibernate-state", false);
                            let _ = handle.emit(
                                "game-log",
                                format!("[Aetherium Mod/ERR] Fast relaunch failed: {}", err),
                            );
                            if let Some(win) = handle.get_webview_window("main") {
                                let _ = win.show();
                                let _ = win.unminimize();
                                let _ = win.set_focus();
                            }
                            let _ = handle.emit(
                                "game-exit",
                                crate::models::manifest::CrashAnalysisReport {
                                    error_code: -1,
                                    category: "RELAUNCH_FAILED".to_string(),
                                    summary_vi: format!("Khởi chạy lại thất bại: {}", err),
                                    summary_en: format!("Fast relaunch failed: {}", err),
                                    causes: vec![err.to_string()],
                                    recommendations: vec![
                                        "Kiểm tra lại danh sách mod và nhấn CHƠI lại / Check mods and relaunch manually.".to_string(),
                                    ],
                                    offending_mods: Vec::new(),
                                    raw_excerpt: err.to_string(),
                                    is_jvm_or_early_crash: false,
                                },
                            );
                        }
                    }
                }
            });
            return;
        }

        // Remove exited PID so Windows PID reuse can never cause taskkill to hit another process.
        if let Some(ref handle) = app_cloned {
            if let Some(app_state) = handle.try_state::<AppState>() {
                app_state.active_game_pids.lock().unwrap().remove(&pid);
            }
        }
        let _ = std::fs::remove_file(
            inst_dir_cloned
                .join(".minecraft")
                .join("config")
                .join("aetherium")
                .join("launcher_bridge.json"),
        );

        // Restore OS Power Plan & Windows timer resolution
        let _ = restore_power_plan(&data_root_cloned);
        if timer_boost_active {
            end_high_res_timer();
        }

        // Wake Launcher UI from Hibernation
        if let Some(ref handle) = app_cloned {
            let _ = handle.emit("launcher-hibernate-state", false);
            if hib_mode != HibernationMode::None {
                if let Some(win) = handle.get_webview_window("main") {
                    let _ = win.show();
                    let _ = win.unminimize();
                    let _ = win.set_focus();
                }
            }
        }

        let lines = log_buffer.lock().await.clone();
        let mut report = analyze_crash_log(exit_code, &lines, &inst_dir_cloned);
        if exit_code != 0 && !safe_fallback && (report.is_jvm_or_early_crash || runtime_secs < 10) {
            report.is_jvm_or_early_crash = true;
            if let Some(ref handle) = app_cloned {
                if let Some(app_state) = handle.try_state::<AppState>() {
                    let mut instances = app_state.instances.lock().unwrap();
                    if let Some(inst) = instances.iter_mut().find(|i| i.id == instance_id_cloned) {
                        inst.perf_config.safe_fallback_pending = true;
                        inst.perf_config.last_fallback_reason = Some(report.category.clone());
                    }
                    drop(instances);
                    let _ = app_state.save_all();
                }
            }
        } else if safe_fallback && (exit_code == 0 || runtime_secs >= 30) {
            if let Some(ref handle) = app_cloned {
                if let Some(app_state) = handle.try_state::<AppState>() {
                    let mut instances = app_state.instances.lock().unwrap();
                    if let Some(inst) = instances.iter_mut().find(|i| i.id == instance_id_cloned) {
                        inst.perf_config.safe_fallback_pending = false;
                        inst.perf_config.last_fallback_reason = None;
                    }
                    drop(instances);
                    let _ = app_state.save_all();
                }
            }
        }

        // Parse optional GC diagnostics & record session benchmark metrics
        let (gc_pause_count, gc_max_pause_ms) = gc_log_path
            .as_deref()
            .map(parse_gc_log_stats)
            .unwrap_or((0, None));
        let ttw_val = time_to_window_ms.load(Ordering::Relaxed);
        let hib_ram_val = hibernated_launcher_ram.load(Ordering::Relaxed);
        let metrics = LaunchSessionMetrics {
            session_id: uuid::Uuid::new_v4().to_string(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            instance_id: instance_id_cloned,
            preset_used: preset_used_str,
            jvm_preset: jvm_preset_str,
            ram_allocated_mb,
            safe_fallback_active: safe_fallback,
            prepare_ms,
            time_to_window_ms: if ttw_val > 0 { Some(ttw_val) } else { None },
            launcher_ram_before_mb,
            launcher_ram_hibernated_mb: if hib_ram_val > 0 {
                Some(hib_ram_val)
            } else {
                None
            },
            game_ram_peak_mb: peak_game_ram.load(Ordering::Relaxed),
            gc_pause_count,
            gc_max_pause_ms,
            exit_code,
        };
        let _ = record_session_metrics(&inst_dir_cloned, metrics);

        if let Some(ref handle) = app_cloned {
            let _ = handle.emit("game-exit", report);
        }
    });

    Ok(pid)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::io::Write;

    fn write_test_zip(path: &Path, entries: &[(&str, &[u8])]) {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).unwrap();
        }
        let file = File::create(path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let opts = zip::write::SimpleFileOptions::default();
        for (name, data) in entries {
            zip.start_file(*name, opts).unwrap();
            zip.write_all(data).unwrap();
        }
        zip.finish().unwrap();
    }

    #[test]
    fn test_modern_26_x_native_subdirs_arch_filter_and_classpath() {
        let temp_root = std::env::temp_dir().join(format!(
            "aetherium_launcher_test_{}",
            uuid::Uuid::new_v4()
        ));
        let shared_dir = temp_root.join("shared");
        let libs_dir = shared_dir.join("libraries");
        let natives_dir = temp_root.join("instances").join("inst").join("natives");

        let x64_jar = libs_dir.join("org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows.jar");
        let arm64_jar = libs_dir.join("org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows-arm64.jar");
        let core_jar = libs_dir.join("org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3.jar");

        write_test_zip(
            &x64_jar,
            &[
                ("windows/x64/org/lwjgl/lwjgl.dll", b"X64_DLL"),
                ("windows/arm64/org/lwjgl/lwjgl.dll", b"WRONG_ARM64"),
            ],
        );
        write_test_zip(
            &arm64_jar,
            &[("windows/arm64/org/lwjgl/lwjgl.dll", b"WRONG_ARM64_JAR")],
        );
        write_test_zip(&core_jar, &[("org/lwjgl/Version.class", b"CLASS")]);

        let version_json = json!({
            "id": "26.3",
            "arguments": {
                "jvm": [
                    "-Djava.library.path=${natives_directory}/java",
                    "-Djna.tmpdir=${natives_directory}/jna",
                    "-Dorg.lwjgl.system.SharedLibraryExtractPath=${natives_directory}/lwjgl",
                    "-Dio.netty.native.workdir=${natives_directory}/netty"
                ]
            },
            "libraries": [
                {
                    "name": "org.lwjgl:lwjgl:3.4.3",
                    "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3.jar"}}
                },
                {
                    "name": "org.lwjgl:lwjgl:3.4.3:natives-windows-arm64",
                    "rules": [{"action": "allow", "os": {"name": "windows"}}],
                    "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows-arm64.jar"}}
                },
                {
                    "name": "org.lwjgl:lwjgl:3.4.3:natives-windows",
                    "rules": [{"action": "allow", "os": {"name": "windows"}}],
                    "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows.jar"}}
                }
            ]
        });
        let chain = vec![version_json];

        let mut vars = HashMap::new();
        vars.insert("natives_directory", natives_dir.to_string_lossy().to_string());
        let (extract_dirs, create_dirs) =
            collect_native_target_dirs(&chain, &vars, &natives_dir, "x64");

        for dir in &create_dirs {
            std::fs::create_dir_all(dir).unwrap();
        }
        // Seed a stale wrong-architecture DLL to verify cleanup refreshes it.
        std::fs::write(natives_dir.join("lwjgl.dll"), b"STALE").unwrap();
        cleanup_stale_native_files(&extract_dirs);

        assert!(natives_dir.join("lwjgl").is_dir());
        assert!(natives_dir.join("jna").is_dir());
        assert!(natives_dir.join("netty").is_dir());

        let (cp, extracted, warnings) = collect_classpath_and_natives(
            &chain,
            &shared_dir,
            &extract_dirs,
            "26.3",
            "26.3",
            "x64",
        )
        .unwrap();

        assert!(warnings.is_empty());
        assert!(extracted >= 2);
        assert_eq!(std::fs::read(natives_dir.join("lwjgl.dll")).unwrap(), b"X64_DLL");
        assert_eq!(
            std::fs::read(natives_dir.join("java").join("lwjgl.dll")).unwrap(),
            b"X64_DLL"
        );
        assert!(cp.iter().any(|p| p.ends_with("lwjgl-3.4.3.jar")));
        assert!(cp.iter().any(|p| p.ends_with("lwjgl-3.4.3-natives-windows.jar")));
        assert!(!cp.iter().any(|p| p.contains("arm64")));

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_legacy_classifier_native_extraction_skips_classpath() {
        let temp_root = std::env::temp_dir().join(format!(
            "aetherium_legacy_test_{}",
            uuid::Uuid::new_v4()
        ));
        let shared_dir = temp_root.join("shared");
        let libs_dir = shared_dir.join("libraries");
        let natives_dir = temp_root.join("instances").join("inst").join("natives");
        std::fs::create_dir_all(&natives_dir).unwrap();

        let main_jar = libs_dir.join("org/lwjgl/lwjgl/3.2.2/lwjgl-3.2.2.jar");
        let native_jar = libs_dir.join("org/lwjgl/lwjgl/3.2.2/lwjgl-3.2.2-natives-windows.jar");
        write_test_zip(&main_jar, &[("org/lwjgl/Version.class", b"CLASS")]);
        write_test_zip(&native_jar, &[("lwjgl.dll", b"LEGACY_X64_DLL")]);

        let chain = vec![json!({
            "id": "1.16.5",
            "libraries": [{
                "name": "org.lwjgl:lwjgl:3.2.2",
                "natives": {"windows": "natives-windows"},
                "downloads": {
                    "artifact": {"path": "org/lwjgl/lwjgl/3.2.2/lwjgl-3.2.2.jar"},
                    "classifiers": {
                        "natives-windows": {"path": "org/lwjgl/lwjgl/3.2.2/lwjgl-3.2.2-natives-windows.jar"}
                    }
                }
            }]
        })];

        let (cp, extracted, warnings) = collect_classpath_and_natives(
            &chain,
            &shared_dir,
            &[natives_dir.clone()],
            "1.16.5",
            "1.16.5",
            "x64",
        )
        .unwrap();

        assert!(warnings.is_empty());
        assert_eq!(extracted, 1);
        assert_eq!(std::fs::read(natives_dir.join("lwjgl.dll")).unwrap(), b"LEGACY_X64_DLL");
        assert!(cp.iter().any(|p| p.ends_with("lwjgl-3.2.2.jar")));
        assert!(!cp.iter().any(|p| p.ends_with("natives-windows.jar")));

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_normalize_custom_java_path_recovers_from_release_file() {
        let temp_root = std::env::temp_dir().join(format!(
            "aetherium_java_norm_{}",
            uuid::Uuid::new_v4()
        ));
        let bin_dir = temp_root.join("java-17").join("bin");
        std::fs::create_dir_all(&bin_dir).unwrap();
        let release_file = temp_root.join("java-17").join("release");
        std::fs::write(&release_file, "JAVA_VERSION=\"17.0.13\"").unwrap();
        #[cfg(windows)]
        let expected_bin = bin_dir.join("javaw.exe");
        #[cfg(not(windows))]
        let expected_bin = bin_dir.join("javaw");
        std::fs::write(&expected_bin, b"MOCK_EXE").unwrap();

        assert_eq!(normalize_custom_java_path(&release_file), Some(expected_bin.clone()));
        assert_eq!(normalize_custom_java_path(&temp_root.join("java-17")), Some(expected_bin));

        let bad_txt = temp_root.join("notes.txt");
        std::fs::write(&bad_txt, b"not java").unwrap();
        assert!(normalize_custom_java_path(&bad_txt).is_none());

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_repair_lwjgl3ify_relauncher_config_replaces_release_and_old_java() {
        let temp_root = std::env::temp_dir().join(format!(
            "aetherium_lwjgl3ify_cfg_{}",
            uuid::Uuid::new_v4()
        ));
        let j17_bin_dir = temp_root.join("java-17").join("bin");
        std::fs::create_dir_all(&j17_bin_dir).unwrap();
        #[cfg(windows)]
        let j17_exe = j17_bin_dir.join("java.exe");
        #[cfg(not(windows))]
        let j17_exe = j17_bin_dir.join("java");
        std::fs::write(&j17_exe, b"MOCK_JAVA17").unwrap();

        let release_file = temp_root.join("java-17").join("release");
        std::fs::write(&release_file, "JAVA_VERSION=\"17.0.13\"").unwrap();

        let cfg_path = temp_root.join("config").join("lwjgl3ify-relauncher.json");
        std::fs::create_dir_all(cfg_path.parent().unwrap()).unwrap();
        std::fs::write(
            &cfg_path,
            serde_json::to_string_pretty(&json!({
                "javaInstallationsCache": [release_file.to_string_lossy()],
                "javaInstallation": 0,
                "maxMemoryMB": 7168
            }))
            .unwrap(),
        )
        .unwrap();

        repair_lwjgl3ify_relauncher_config(&cfg_path, &j17_exe, 4096, |p| p == j17_exe).unwrap();

        let repaired: Value =
            serde_json::from_str(&std::fs::read_to_string(&cfg_path).unwrap()).unwrap();
        let cache = repaired["javaInstallationsCache"].as_array().unwrap();
        assert_eq!(cache.len(), 1);
        assert_eq!(cache[0].as_str().unwrap(), j17_exe.to_string_lossy());
        assert_eq!(repaired["javaInstallation"].as_u64(), Some(0));
        assert_eq!(repaired["maxMemoryMB"].as_u64(), Some(7168));
        assert_eq!(repaired["forwardLogs"].as_bool(), Some(true));

        let _ = std::fs::remove_dir_all(&temp_root);
    }

    #[test]
    fn test_substitute_placeholders_resolves_legacy_user_properties() {
        let mut vars = HashMap::new();
        vars.insert("auth_player_name", "Steve".to_string());
        vars.insert("user_properties", "{}".to_string());
        vars.insert("user_type", "msa".to_string());

        let resolved: Vec<String> = "--username ${auth_player_name} --userProperties ${user_properties} --userType ${user_type}"
            .split_whitespace()
            .map(|token| substitute_placeholders(token, &vars))
            .collect();

        assert_eq!(
            resolved,
            vec!["--username", "Steve", "--userProperties", "{}", "--userType", "msa"]
        );
    }
}
