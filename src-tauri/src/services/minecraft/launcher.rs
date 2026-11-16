use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::Emitter;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::Mutex;

use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, AccountType};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::auth::ensure_authlib_injector;
use crate::services::auth::yggdrasil::{ELY_BY_AUTH_URL, LITTLESKIN_AUTH_URL};
use crate::services::java::{download_adoptium_jre, required_java_major, scan_all_java};
use crate::services::minecraft::crash_analyzer::analyze_crash_log;
use crate::services::minecraft::fabric_quilt::{fetch_loader_versions, install_fabric_or_quilt};
use crate::services::minecraft::forge_neoforge::{
    fetch_forge_neoforge_versions, install_forge_or_neoforge,
};
use crate::services::minecraft::jvm_optimizer::build_jvm_flags;
use crate::services::minecraft::vanilla::{
    ensure_vanilla_installed, maven_coord_to_path, rules_allow_windows,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QuickPlayTarget {
    pub mode: String,
    pub identifier: String,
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

async fn resolve_java_runtime(
    data_root: &Path,
    instance: &InstanceConfig,
) -> AppResult<(PathBuf, u32)> {
    let required_major = required_java_major(&instance.mc_version);
    let installed = scan_all_java(data_root);

    if let Some(ref custom_path) = instance.java_path {
        let p = PathBuf::from(custom_path.trim());
        if p.is_file() {
            let major = installed
                .iter()
                .find(|j| {
                    Path::new(&j.path)
                        .parent()
                        .zip(p.parent())
                        .is_some_and(|(a, b)| a == b)
                })
                .map(|j| j.major_version)
                .unwrap_or(required_major);
            return Ok((resolve_console_java(&p), major));
        }
    }

    if let Some(exact) = installed.iter().find(|j| j.major_version == required_major) {
        return Ok((
            resolve_console_java(Path::new(&exact.path)),
            exact.major_version,
        ));
    }

    if required_major >= 17 {
        if let Some(newer) = installed.iter().find(|j| j.major_version >= required_major) {
            return Ok((
                resolve_console_java(Path::new(&newer.path)),
                newer.major_version,
            ));
        }
    }

    let downloaded = download_adoptium_jre(data_root, required_major).await?;
    Ok((
        resolve_console_java(Path::new(&downloaded.path)),
        downloaded.major_version,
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

fn extract_native_jar_to_dir(jar_path: &Path, natives_dir: &Path) -> AppResult<()> {
    if !jar_path.is_file() {
        return Ok(());
    }
    let file = File::open(jar_path)?;
    let mut archive = zip::ZipArchive::new(file)?;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let path_str = enclosed.to_string_lossy();
        if path_str.starts_with("META-INF") {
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

        let Some(file_name) = enclosed.file_name() else {
            continue;
        };
        let out_path = natives_dir.join(file_name);
        if !out_path.exists() {
            let mut out = File::create(&out_path)?;
            io::copy(&mut entry, &mut out)?;
        }
    }
    Ok(())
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

fn collect_classpath_and_natives(
    chain: &[Value],
    shared_dir: &Path,
    natives_dir: &Path,
    mc_version: &str,
    version_id: &str,
) -> AppResult<Vec<String>> {
    let libraries_dir = shared_dir.join("libraries");
    // Iterate child -> parent so loader libraries take precedence over vanilla libraries with same group:artifact
    let mut seen_keys: HashSet<String> = HashSet::new();
    let mut seen_paths: HashSet<PathBuf> = HashSet::new();
    let mut cp_entries: Vec<String> = Vec::new();

    for ver_json in chain.iter().rev() {
        let Some(Value::Array(libs)) = ver_json.get("libraries") else {
            continue;
        };

        for lib in libs {
            if !rules_allow_windows(lib.get("rules")) {
                continue;
            }

            // Legacy classifier natives
            if let Some(win_key_raw) = lib
                .get("natives")
                .and_then(|n| n.get("windows"))
                .and_then(|v| v.as_str())
            {
                let win_key = win_key_raw.replace("${arch}", "64");
                if let Some(rel) = lib
                    .get("downloads")
                    .and_then(|d| d.get("classifiers"))
                    .and_then(|c| c.get(&win_key))
                    .and_then(|c| c.get("path"))
                    .and_then(|v| v.as_str())
                {
                    let native_jar =
                        libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                    let _ = extract_native_jar_to_dir(&native_jar, natives_dir);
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
                continue;
            }

            // Modern LWJGL natives come as `:natives-windows` artifacts in `downloads.artifact`
            if coord_name.contains(":natives-windows") || rel.contains("-natives-windows") {
                let _ = extract_native_jar_to_dir(&jar_path, natives_dir);
                continue;
            }

            if !coord_name.is_empty() {
                let key = library_key(coord_name);
                if !seen_keys.insert(key) {
                    continue;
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

    Ok(cp_entries)
}

fn arg_rules_allow(rules: Option<&Value>) -> bool {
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
                        al == "x86_64" || al == "amd64" || al == "x64"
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
    let Some(Value::Array(arr)) = val else {
        return;
    };
    for item in arr {
        match item {
            Value::String(s) => out.push(substitute_placeholders(s, vars)),
            Value::Object(obj) => {
                if !arg_rules_allow(obj.get("rules")) {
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

fn supports_modern_quick_play(mc_version: &str) -> bool {
    let clean = mc_version.split(['-', '_']).next().unwrap_or(mc_version);
    let mut parts = clean.split('.').filter_map(|p| p.parse::<u32>().ok());
    match (parts.next(), parts.next()) {
        (Some(1), Some(minor)) => minor >= 20,
        (Some(major), _) if major >= 2 => true,
        _ => false,
    }
}

/// Prepares all Minecraft/loader assets, resolves Java & authlib-injector, builds JVM & game arguments,
/// spawns the Minecraft process, and streams `game-log` / `game-exit` events to Tauri.
pub async fn prepare_and_launch_instance(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &InstanceConfig,
    account: &AccountProfile,
    local_skin_port: u16,
    quick_play: Option<QuickPlayTarget>,
    concurrency: usize,
) -> AppResult<u32> {
    let emit_log = |msg: &str| {
        if let Some(handle) = app {
            let _ = handle.emit("game-log", msg.to_string());
        }
    };

    emit_log(&format!(
        "[MC-Launcher] Preparing instance '{}' ({} / {:?})...",
        instance.name, instance.mc_version, instance.loader
    ));

    // 1. Resolve Java runtime
    let (java_exe, java_major) = resolve_java_runtime(data_root, instance).await?;
    let java_bin_str = java_exe.to_string_lossy().to_string();
    emit_log(&format!(
        "[MC-Launcher] Using Java {} at {}",
        java_major, java_bin_str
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
                    versions
                        .into_iter()
                        .find(|v| v.stable)
                        .or_else(|| None)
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
                    versions
                        .into_iter()
                        .find(|v| v.stable)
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
    tokio::fs::create_dir_all(&natives_dir).await?;

    let chain = load_version_chain(&shared_dir, &version_id)?;
    let cp_entries = collect_classpath_and_natives(
        &chain,
        &shared_dir,
        &natives_dir,
        &instance.mc_version,
        &version_id,
    )?;
    let sep = if cfg!(windows) { ";" } else { ":" };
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

    // 5. Authlib-injector (-javaagent) configuration
    let yggdrasil_url: Option<String> = match account.account_type {
        AccountType::Offline => {
            if account.local_skin_enabled && local_skin_port > 0 {
                Some(format!("http://127.0.0.1:{}", local_skin_port))
            } else {
                None
            }
        }
        AccountType::ElyBy => Some(
            account
                .yggdrasil_auth_url
                .clone()
                .unwrap_or_else(|| ELY_BY_AUTH_URL.to_string()),
        ),
        AccountType::LittleSkin => Some(
            account
                .yggdrasil_auth_url
                .clone()
                .unwrap_or_else(|| LITTLESKIN_AUTH_URL.to_string()),
        ),
        AccountType::CustomYggdrasil => account.yggdrasil_auth_url.clone(),
        AccountType::Microsoft => None,
    };

    let mut jvm_args: Vec<String> = Vec::new();
    if let Some(ygg_url) = yggdrasil_url {
        match ensure_authlib_injector(data_root).await {
            Ok(agent_jar) => {
                jvm_args.push(format!("-javaagent:{}={}", agent_jar.display(), ygg_url));
                emit_log(&format!(
                    "[MC-Launcher] Authlib-Injector enabled -> {}",
                    ygg_url
                ));
            }
            Err(e) => {
                emit_log(&format!(
                    "[MC-Launcher] Warning: Could not prepare authlib-injector ({}); continuing without skin agent.",
                    e
                ));
            }
        }
    }

    jvm_args.extend(build_jvm_flags(
        &instance.jvm_preset,
        instance.ram_mb,
        java_major,
        &instance.custom_jvm_args,
    ));

    let uuid_nodash = account.uuid.replace('-', "");
    let access_token = if account.access_token.trim().is_empty() {
        "0".to_string()
    } else {
        account.access_token.clone()
    };
    let user_type = match account.account_type {
        AccountType::Microsoft => "msa".to_string(),
        _ => "mojang".to_string(),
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
    vars.insert("version_type", "MC-Launcher".to_string());
    vars.insert("natives_directory", natives_dir.to_string_lossy().to_string());
    vars.insert("launcher_name", "MC-Launcher".to_string());
    vars.insert("launcher_version", "0.1.0".to_string());
    vars.insert("classpath", classpath_str.clone());
    vars.insert(
        "library_directory",
        shared_dir.join("libraries").to_string_lossy().to_string(),
    );
    vars.insert("classpath_separator", sep.to_string());
    vars.insert("resolution_width", instance.resolution_width.to_string());
    vars.insert("resolution_height", instance.resolution_height.to_string());

    // Collect JVM args from version chain (`arguments.jvm`), plus fallback `-Djava.library.path` & `-cp`
    let mut manifest_jvm_args: Vec<String> = Vec::new();
    for v in &chain {
        if let Some(args_obj) = v.get("arguments") {
            collect_arg_list(args_obj.get("jvm"), &vars, &mut manifest_jvm_args);
        }
    }

    if !manifest_jvm_args
        .iter()
        .any(|a| a.starts_with("-Djava.library.path="))
    {
        jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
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
                    let (host, port) = target_id
                        .rsplit_once(':')
                        .map(|(h, p)| (h.to_string(), p.to_string()))
                        .unwrap_or((target_id, "25565".to_string()));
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

    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| AppError::from(format!("Failed to launch Java process: {}", e)))?;

    let pid = child.id().unwrap_or(0);
    emit_log(&format!(
        "[MC-Launcher] Launched Minecraft PID {} (version={}, player={})",
        pid, version_id, account.username
    ));

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();
    let app_cloned = app.cloned();
    let inst_dir_cloned = instance_dir.clone();

    tokio::spawn(async move {
        let log_buffer = Arc::new(Mutex::new(Vec::<String>::new()));

        let buf_out = log_buffer.clone();
        let app_out = app_cloned.clone();
        let stdout_task = tokio::spawn(async move {
            if let Some(out) = stdout {
                let mut reader = BufReader::new(out).lines();
                while let Ok(Some(line)) = reader.next_line().await {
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

        let _ = tokio::join!(stdout_task, stderr_task);

        let lines = log_buffer.lock().await.clone();
        let report = analyze_crash_log(exit_code, &lines, &inst_dir_cloned);
        if let Some(ref handle) = app_cloned {
            let _ = handle.emit("game-exit", report);
        }
    });

    Ok(pid)
}
