use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;
use tokio::sync::oneshot;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::minecraft::launcher::QuickPlayTarget;

/// Maps supported Minecraft version prefixes to the bundled companion JAR name.
/// Future Stonecutter targets (e.g. 1.21.11, 1.21.4, 1.21.1, 1.20.1) plug in here.
pub const SUPPORTED_COMPANION_VERSIONS: &[(&str, &str)] = &[
    ("26.3", "aetherium-companion-mc26.3.jar"),
    ("26.4", "aetherium-companion-mc26.4.jar"),
];

pub fn companion_jar_filename(mc_version: &str) -> Option<&'static str> {
    let trimmed = mc_version.trim();
    SUPPORTED_COMPANION_VERSIONS
        .iter()
        .find(|(prefix, _)| trimmed == *prefix || trimmed.starts_with(&format!("{}.", prefix)))
        .map(|(_, filename)| *filename)
}

pub fn is_companion_supported(loader: &ModLoaderType, mc_version: &str) -> bool {
    matches!(loader, ModLoaderType::Fabric) && companion_jar_filename(mc_version).is_some()
}

/// Resolves the companion JAR from:
/// 1. `<data_root>/shared/companion-mods/<file>`
/// 2. Tauri `resource_dir()/resources/companion-mods/<file>` or `resource_dir()/companion-mods/<file>`
/// 3. Dev repository paths (`src-tauri/resources/companion-mods/<file>` or `companion-mod/build/libs/...`)
pub fn resolve_companion_jar_path(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    mc_version: &str,
) -> Option<PathBuf> {
    let filename = companion_jar_filename(mc_version)?;

    let shared_cand = data_root.join("shared").join("companion-mods").join(filename);
    if shared_cand.is_file() {
        return Some(shared_cand);
    }

    if let Some(handle) = app {
        use tauri::Manager;
        if let Ok(res_dir) = handle.path().resource_dir() {
            let c1 = res_dir.join("resources").join("companion-mods").join(filename);
            if c1.is_file() {
                return Some(c1);
            }
            let c2 = res_dir.join("companion-mods").join(filename);
            if c2.is_file() {
                return Some(c2);
            }
        }
    }

    // Dev fallback relative to cwd / CARGO_MANIFEST_DIR
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let bundled_dev = manifest_dir
        .join("resources")
        .join("companion-mods")
        .join(filename);
    if bundled_dev.is_file() {
        return Some(bundled_dev);
    }

    let build_libs = manifest_dir
        .parent()
        .map(|p| p.join("companion-mod").join("build").join("libs"));
    if let Some(libs_dir) = build_libs {
        let suffix = format!("+mc{}.jar", mc_version.trim());
        if let Ok(entries) = std::fs::read_dir(libs_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                        if name.starts_with("aetherium-companion-")
                            && name.ends_with(&suffix)
                            && !name.contains("-sources")
                        {
                            return Some(p);
                        }
                    }
                }
            }
        }
    }

    None
}

fn file_sha256(path: &Path) -> Option<String> {
    let bytes = std::fs::read(path).ok()?;
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    Some(hex::encode(hasher.finalize()))
}

fn is_companion_mod_filename(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.starts_with("aetherium-companion")
        && (lower.ends_with(".jar") || lower.ends_with(".jar.disabled"))
}

/// Synchronizes the built-in Aetherium Companion JAR into `<game_dir>/mods/`.
/// - Never touches user mods.
/// - Removes stale `aetherium-companion*.jar` if disabled or unsupported loader.
/// - Skips copying if SHA-256 already matches.
pub fn sync_companion_mod_for_instance(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    game_dir: &Path,
    instance: &InstanceConfig,
) -> AppResult<Option<PathBuf>> {
    let mods_dir = game_dir.join("mods");
    std::fs::create_dir_all(&mods_dir)?;

    let should_install = instance.enable_aetherium_mod
        && is_companion_supported(&instance.loader, &instance.mc_version);

    if !should_install {
        if let Ok(entries) = std::fs::read_dir(&mods_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                    if p.is_file() && is_companion_mod_filename(name) {
                        let _ = std::fs::remove_file(&p);
                    }
                }
            }
        }
        return Ok(None);
    }

    let Some(filename) = companion_jar_filename(&instance.mc_version) else {
        return Ok(None);
    };
    let Some(src_jar) = resolve_companion_jar_path(app, data_root, &instance.mc_version) else {
        return Ok(None);
    };

    // Clean out any differently-named stale companion jars first
    if let Ok(entries) = std::fs::read_dir(&mods_dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if p.is_file() && is_companion_mod_filename(name) && !name.eq_ignore_ascii_case(filename) {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
    }

    let dest_jar = mods_dir.join(filename);
    let needs_copy = match (file_sha256(&src_jar), file_sha256(&dest_jar)) {
        (Some(a), Some(b)) => a != b,
        _ => true,
    };

    if needs_copy {
        std::fs::copy(&src_jar, &dest_jar)?;
    }

    Ok(Some(dest_jar))
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LauncherBridgeConfig {
    pub instance_id: String,
    pub active_ui_kit: String,
    pub custom_theme_tokens: serde_json::Value,
    pub language: String,
    pub ipc_port: u16,
    pub ipc_token: String,
}

pub fn write_launcher_bridge_config(
    game_dir: &Path,
    cfg: &LauncherBridgeConfig,
) -> AppResult<PathBuf> {
    let dir = game_dir.join("config").join("aetherium");
    std::fs::create_dir_all(&dir)?;
    let target = dir.join("launcher_bridge.json");
    let tmp = dir.join("launcher_bridge.json.tmp");
    let json = serde_json::to_string_pretty(cfg)?;
    std::fs::write(&tmp, json)?;
    if std::fs::rename(&tmp, &target).is_err() {
        std::fs::copy(&tmp, &target)?;
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(target)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModToggleChange {
    pub file_name: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PendingRelaunch {
    pub changes: Vec<ModToggleChange>,
    #[serde(default)]
    pub quick_play: Option<QuickPlayTarget>,
}

pub struct CompanionIpcHandle {
    pub port: u16,
    pub token: String,
    pending: Arc<Mutex<Option<PendingRelaunch>>>,
    shutdown_tx: Option<oneshot::Sender<()>>,
}

impl CompanionIpcHandle {
    pub fn shutdown(&mut self) {
        if let Some(tx) = self.shutdown_tx.take() {
            let _ = tx.send(());
        }
    }

    pub fn take_pending_relaunch(&self) -> Option<PendingRelaunch> {
        self.pending.lock().unwrap().take()
    }
}

fn is_safe_mod_filename(name: &str) -> bool {
    let trimmed = name.trim();
    !trimmed.is_empty()
        && !trimmed.contains('/')
        && !trimmed.contains('\\')
        && !trimmed.contains(':')
        && !trimmed.contains("..")
        && !trimmed.chars().any(|c| c.is_control())
        && (trimmed.ends_with(".jar") || trimmed.ends_with(".jar.disabled"))
}

fn validate_and_parse_payload(body: &str) -> Option<PendingRelaunch> {
    let payload: PendingRelaunch = serde_json::from_str(body).ok()?;
    for c in &payload.changes {
        if !is_safe_mod_filename(&c.file_name) {
            return None;
        }
    }
    Some(payload)
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Starts a lightweight loopback HTTP IPC server bound to `127.0.0.1:0` authenticated by a random token.
pub async fn start_companion_ipc_server() -> AppResult<CompanionIpcHandle> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| AppError::from(format!("Failed to bind companion IPC port: {}", e)))?;
    let port = listener
        .local_addr()
        .map_err(|e| AppError::from(format!("Failed to read IPC port: {}", e)))?
        .port();
    let token = uuid::Uuid::new_v4().simple().to_string();
    let pending: Arc<Mutex<Option<PendingRelaunch>>> = Arc::new(Mutex::new(None));
    let (shutdown_tx, mut shutdown_rx) = oneshot::channel::<()>();

    let token_cloned = token.clone();
    let pending_cloned = pending.clone();
    let conn_limit = Arc::new(tokio::sync::Semaphore::new(16));

    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = &mut shutdown_rx => break,
                accepted = listener.accept() => {
                    let Ok((mut stream, _)) = accepted else { break };
                    let Ok(permit) = conn_limit.clone().try_acquire_owned() else {
                        let resp = "HTTP/1.1 429 Too Many Requests\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                        let _ = stream.write_all(resp.as_bytes()).await;
                        continue;
                    };
                    let expected_token = token_cloned.clone();
                    let pending_store = pending_cloned.clone();
                    tokio::spawn(async move {
                        let _permit = permit;
                        const MAX_BODY_BYTES: usize = 65_536;
                        let mut buf = Vec::with_capacity(4096);
                        let mut tmp = [0u8; 4096];
                        let mut header_end: Option<(usize, usize)> = None; // (head_len, sep_len)
                        let mut content_length: usize = 0;
                        let mut payload_too_large = false;

                        let read_res = tokio::time::timeout(std::time::Duration::from_secs(2), async {
                            loop {
                                if buf.len() >= MAX_BODY_BYTES + 16_384 {
                                    payload_too_large = true;
                                    break;
                                }
                                let Ok(n) = stream.read(&mut tmp).await else { break };
                                if n == 0 {
                                    break;
                                }
                                buf.extend_from_slice(&tmp[..n]);

                                if header_end.is_none() {
                                    if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
                                        header_end = Some((pos, 4));
                                    } else if let Some(pos) = buf.windows(2).position(|w| w == b"\n\n") {
                                        header_end = Some((pos, 2));
                                    }
                                    if let Some((head_len, _)) = header_end {
                                        let head_str = String::from_utf8_lossy(&buf[..head_len]);
                                        for line in head_str.lines().skip(1) {
                                            if let Some((k, v)) = line.split_once(':') {
                                                if k.trim().eq_ignore_ascii_case("content-length") {
                                                    let parsed_len = v.trim().parse::<usize>().unwrap_or(0);
                                                    if parsed_len > MAX_BODY_BYTES {
                                                        payload_too_large = true;
                                                        break;
                                                    }
                                                    content_length = parsed_len;
                                                }
                                            }
                                        }
                                        if payload_too_large {
                                            break;
                                        }
                                    }
                                }

                                if let Some((head_len, sep_len)) = header_end {
                                    if buf.len() >= head_len + sep_len + content_length {
                                        break;
                                    }
                                }
                            }
                        })
                        .await;

                        if read_res.is_err() || buf.is_empty() {
                            return;
                        }
                        if payload_too_large {
                            let resp = "HTTP/1.1 413 Payload Too Large\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        }
                        let Some((head_len, sep_len)) = header_end else {
                            let resp = "HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        };
                        let head = String::from_utf8_lossy(&buf[..head_len]);
                        let body_start = head_len + sep_len;
                        let body_end = (body_start + content_length).min(buf.len());
                        let body_owned = if content_length > 0 {
                            String::from_utf8_lossy(&buf[body_start..body_end]).into_owned()
                        } else {
                            String::from_utf8_lossy(&buf[body_start..]).into_owned()
                        };
                        let body = body_owned.as_str();
                        let mut lines = head.lines();
                        let request_line = lines.next().unwrap_or("");
                        let mut host_ok = true;
                        let mut has_origin = false;
                        let mut auth_ok = false;
                        let expected_host_ip = format!("127.0.0.1:{}", port);
                        let expected_host_local = format!("localhost:{}", port);
                        for line in lines {
                            if let Some((k, v)) = line.split_once(':') {
                                let key = k.trim();
                                let val = v.trim();
                                if key.eq_ignore_ascii_case("host") {
                                    host_ok = val.eq_ignore_ascii_case(&expected_host_ip)
                                        || val.eq_ignore_ascii_case(&expected_host_local);
                                } else if key.eq_ignore_ascii_case("origin") {
                                    has_origin = true;
                                } else if key.eq_ignore_ascii_case("x-aetherium-token")
                                    && constant_time_eq(val.as_bytes(), expected_token.as_bytes())
                                {
                                    auth_ok = true;
                                }
                            }
                        }
                        if !host_ok || has_origin {
                            let resp = "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        }
                        if request_line.starts_with("GET /health ") {
                            let resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 15\r\nConnection: close\r\n\r\n{\"status\":\"ok\"}";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        }
                        if !request_line.starts_with("POST /api/mods/apply-and-relaunch ") {
                            let resp = "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        }
                        if !auth_ok {
                            let resp = "HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                            let _ = stream.write_all(resp.as_bytes()).await;
                            return;
                        }
                        match validate_and_parse_payload(body) {
                            Some(payload) => {
                                *pending_store.lock().unwrap() = Some(payload);
                                let resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"ok\":true}";
                                let _ = stream.write_all(resp.as_bytes()).await;
                            }
                            None => {
                                let resp = "HTTP/1.1 400 Bad Request\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                                let _ = stream.write_all(resp.as_bytes()).await;
                            }
                        }
                    });
                }
            }
        }
    });

    Ok(CompanionIpcHandle {
        port,
        token,
        pending,
        shutdown_tx: Some(shutdown_tx),
    })
}

/// Applies queued mod enable/disable changes once Minecraft has exited (zero Windows file locks).
pub fn apply_mod_changes(inst_dir: &Path, changes: &[ModToggleChange]) -> AppResult<usize> {
    let mut enable_list = Vec::new();
    let mut disable_list = Vec::new();
    for c in changes {
        if !is_safe_mod_filename(&c.file_name) {
            continue;
        }
        if c.enabled {
            enable_list.push(c.file_name.clone());
        } else {
            disable_list.push(c.file_name.clone());
        }
    }
    let mut count = 0usize;
    if !enable_list.is_empty() {
        count += enable_list.len();
        let _ = crate::services::content::modpack::set_mod_files_enabled(inst_dir, &enable_list, true)?;
    }
    if !disable_list.is_empty() {
        count += disable_list.len();
        let _ = crate::services::content::modpack::set_mod_files_enabled(inst_dir, &disable_list, false)?;
    }
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::instance::JvmPreset;
    use crate::models::performance::InstancePerfConfig;

    fn dummy_instance(loader: ModLoaderType, mc_version: &str, enable: bool) -> InstanceConfig {
        InstanceConfig {
            id: "test-inst".to_string(),
            name: "Test".to_string(),
            mc_version: mc_version.to_string(),
            loader,
            loader_version: Some("0.20.1".to_string()),
            icon: None,
            java_path: None,
            ram_mb: 4096,
            jvm_preset: JvmPreset::AikarG1GC,
            custom_jvm_args: vec![],
            resolution_width: 1280,
            resolution_height: 720,
            last_played: None,
            play_time_seconds: 0,
            created_at: "2026-12-26T00:00:00Z".to_string(),
            perf_config: InstancePerfConfig::default(),
            enable_aetherium_mod: enable,
        }
    }

    #[test]
    fn test_supported_versions() {
        assert!(is_companion_supported(&ModLoaderType::Fabric, "26.3"));
        assert!(is_companion_supported(&ModLoaderType::Fabric, "26.4"));
        assert!(is_companion_supported(&ModLoaderType::Fabric, "26.4.1"));
        assert!(!is_companion_supported(&ModLoaderType::Forge, "26.3"));
        assert!(!is_companion_supported(&ModLoaderType::Fabric, "1.20.1"));
    }

    #[test]
    fn test_sync_and_cleanup_never_touches_user_mods() {
        let tmp = std::env::temp_dir().join(format!("aeth_comp_test_{}", uuid::Uuid::new_v4()));
        let data_root = tmp.join("data");
        let shared_comp = data_root.join("shared").join("companion-mods");
        std::fs::create_dir_all(&shared_comp).unwrap();
        let fake_jar = shared_comp.join("aetherium-companion-mc26.3.jar");
        std::fs::write(&fake_jar, b"COMPANION_JAR_BYTES").unwrap();

        let game_dir = tmp.join("game");
        let mods_dir = game_dir.join("mods");
        std::fs::create_dir_all(&mods_dir).unwrap();
        let user_mod = mods_dir.join("sodium-fabric-0.9.4+mc26.3.jar");
        std::fs::write(&user_mod, b"USER_MOD").unwrap();

        // Enabled -> installs companion JAR
        let inst_on = dummy_instance(ModLoaderType::Fabric, "26.3", true);
        let installed = sync_companion_mod_for_instance(None, &data_root, &game_dir, &inst_on).unwrap();
        assert!(installed.is_some());
        assert!(mods_dir.join("aetherium-companion-mc26.3.jar").is_file());
        assert!(user_mod.is_file());

        // Disabled -> removes only companion JAR
        let inst_off = dummy_instance(ModLoaderType::Fabric, "26.3", false);
        let removed = sync_companion_mod_for_instance(None, &data_root, &game_dir, &inst_off).unwrap();
        assert!(removed.is_none());
        assert!(!mods_dir.join("aetherium-companion-mc26.3.jar").exists());
        assert!(user_mod.is_file());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_bridge_config_write() {
        let tmp = std::env::temp_dir().join(format!("aeth_bridge_test_{}", uuid::Uuid::new_v4()));
        let cfg = LauncherBridgeConfig {
            instance_id: "demo".to_string(),
            active_ui_kit: "aether-prismatic".to_string(),
            custom_theme_tokens: serde_json::json!({"--ui-accent": "#38BDF8"}),
            language: "vi".to_string(),
            ipc_port: 54321,
            ipc_token: "abc123".to_string(),
        };
        let path = write_launcher_bridge_config(&tmp, &cfg).unwrap();
        let raw = std::fs::read_to_string(path).unwrap();
        let parsed: LauncherBridgeConfig = serde_json::from_str(&raw).unwrap();
        assert_eq!(parsed.ipc_port, 54321);
        assert_eq!(parsed.active_ui_kit, "aether-prismatic");
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_ipc_filename_validation() {
        assert!(is_safe_mod_filename("sodium-0.9.4.jar"));
        assert!(is_safe_mod_filename("sodium-0.9.4.jar.disabled"));
        assert!(!is_safe_mod_filename("../evil.jar"));
        assert!(!is_safe_mod_filename("sub/mod.jar"));
        assert!(!is_safe_mod_filename("script.exe"));
    }

    #[tokio::test]
    async fn test_ipc_auth_and_capture() {
        let mut handle = start_companion_ipc_server().await.unwrap();
        let url = format!("http://127.0.0.1:{}/api/mods/apply-and-relaunch", handle.port);
        let client = reqwest::Client::new();

        // Wrong token rejected
        let r_bad = client
            .post(&url)
            .header("X-Aetherium-Token", "wrong")
            .body(r#"{"changes":[{"file_name":"foo.jar","enabled":false}],"quick_play":null}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(r_bad.status().as_u16(), 401);
        assert!(handle.take_pending_relaunch().is_none());

        // Valid token accepted
        let r_ok = client
            .post(&url)
            .header("X-Aetherium-Token", &handle.token)
            .body(r#"{"changes":[{"file_name":"foo.jar","enabled":false}],"quick_play":{"mode":"multiplayer","identifier":"mc.hypixel.net"}}"#)
            .send()
            .await
            .unwrap();
        assert_eq!(r_ok.status().as_u16(), 200);
        let pending = handle.take_pending_relaunch().unwrap();
        assert_eq!(pending.changes.len(), 1);
        assert_eq!(pending.changes[0].file_name, "foo.jar");
        assert!(!pending.changes[0].enabled);
        assert_eq!(pending.quick_play.unwrap().identifier, "mc.hypixel.net");
        handle.shutdown();
    }
}
