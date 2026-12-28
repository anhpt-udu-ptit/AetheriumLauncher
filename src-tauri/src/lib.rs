pub mod error;
pub mod models;
pub mod services;
pub mod state;

use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::{Emitter, Manager, State};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

use crate::error::{AppError, AppResult};
use crate::models::account::{
    AccountProfile, AccountType, DeviceCodeResponse, MojangCosmeticsProfile,
    MojangSkinLookupResult, SavedSkinOutfit, SkinVariant,
};
use crate::models::instance::{
    InstanceConfig, JvmPreset, ModLoaderType, ScreenshotInfo, ServerEntry, WorldBackupInfo,
    WorldInfo,
};
use crate::models::manifest::{CrashAnalysisReport, LoaderVersionEntry, McVersionEntry};
use crate::models::performance::{
    AutoTuneRecommendation, HardwareProfile, InstancePerfConfig, JavaVendorSource, PerfPresetId,
};
use crate::models::settings::{JavaInstallation, LauncherSettings};
use crate::services::content::{ContentItem, InstalledModFile};
use crate::services::instance_io::options::MinecraftOptionsSummary;
use crate::services::minecraft::jvm_optimizer::JvmFlagValidationResult;
use crate::services::minecraft::launcher::{LaunchRuntimeOptions, QuickPlayTarget};
use crate::services::minecraft::mod_scanner::ModScanReport;
use crate::services::minecraft::perf_metrics::PerfComparisonSummary;
use crate::services::minecraft::telemetry::ProcessTelemetry;
use crate::services::system::media_controls::SystemMediaSession;
use crate::services::system::os_boost::OsBoostStatus;
use crate::services::updater::{
    check_github_release_update, download_and_apply_update, validate_github_repo, UpdateCheckResult,
};
use crate::state::AppState;

pub(crate) fn validate_single_segment(raw: &str, label: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.contains("..")
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(AppError::from(format!(
            "Invalid {}: path traversal or separator is not allowed",
            label
        )));
    }
    let mut comps = std::path::Path::new(trimmed).components();
    match (comps.next(), comps.next()) {
        (Some(std::path::Component::Normal(_)), None) => Ok(trimmed.to_string()),
        _ => Err(AppError::from(format!("Invalid {}", label))),
    }
}

pub(crate) fn sanitize_relative_subpath(raw: &str) -> AppResult<PathBuf> {
    let normalized = raw.trim().replace('\\', "/");
    if normalized.is_empty()
        || normalized.contains(':')
        || normalized.chars().any(|c| c.is_control())
    {
        return Err(AppError::from("Invalid subpath"));
    }
    let mut rel = PathBuf::new();
    for comp in std::path::Path::new(&normalized).components() {
        match comp {
            std::path::Component::Normal(seg) => rel.push(seg),
            std::path::Component::CurDir => {}
            _ => return Err(AppError::from("Invalid subpath traversal")),
        }
    }
    if rel.as_os_str().is_empty() {
        return Err(AppError::from("Invalid subpath"));
    }
    Ok(rel)
}

pub(crate) fn validate_external_http_url(raw: &str) -> AppResult<String> {
    if raw.chars().any(|c| c.is_control()) {
        return Err(AppError::from("Invalid external URL"));
    }
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.contains('"')
        || trimmed.chars().any(|c| c.is_whitespace())
    {
        return Err(AppError::from("Invalid external URL"));
    }
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| AppError::from(format!("Invalid URL: {}", e)))?;
    if !matches!(parsed.scheme(), "https" | "http") || parsed.host_str().is_none() {
        return Err(AppError::from(
            "Only http:// and https:// URLs with a valid host are allowed",
        ));
    }
    let safe_str = parsed.as_str().to_string();
    if safe_str.contains('"') || safe_str.chars().any(|c| c.is_control()) {
        return Err(AppError::from("URL contains disallowed characters"));
    }
    Ok(safe_str)
}

fn instance_dir_for(state: &AppState, instance_id: &str) -> AppResult<PathBuf> {
    let safe_id = validate_single_segment(instance_id, "instance ID")?;
    Ok(state.data_root().join("instances").join(safe_id))
}

fn upsert_account(state: &AppState, profile: AccountProfile) -> AppResult<AccountProfile> {
    {
        let mut accounts = state.accounts.lock().unwrap();
        if let Some(existing) = accounts
            .iter_mut()
            .find(|a| a.uuid == profile.uuid && a.account_type == profile.account_type)
        {
            let kept_id = existing.id.clone();
            let mut updated = profile.clone();
            updated.id = kept_id;
            if updated.skin_url.is_none() {
                updated.skin_url = existing.skin_url.clone();
            }
            if updated.cape_url.is_none() {
                updated.cape_url = existing.cape_url.clone();
            }
            *existing = updated.clone();
            *state.active_account_id.lock().unwrap() = Some(existing.id.clone());
            drop(accounts);
            state.save_all()?;
            return Ok(updated);
        }
        accounts.push(profile.clone());
    }
    *state.active_account_id.lock().unwrap() = Some(profile.id.clone());
    state.save_all()?;
    Ok(profile)
}

fn hydrate_account_skin_fields(data_root: &std::path::Path, acc: &mut AccountProfile) {
    use base64::Engine as _;
    const PNG_MAGIC: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    if let Some(ref raw) = acc.skin_url {
        let norm = crate::services::auth::microsoft::normalize_mojang_texture_url(raw);
        if norm != *raw {
            acc.skin_url = Some(norm);
        }
    }
    if let Some(ref raw) = acc.cape_url {
        let norm = crate::services::auth::microsoft::normalize_mojang_texture_url(raw);
        if norm != *raw {
            acc.cape_url = Some(norm);
        }
    }

    let norm_uuid = crate::services::auth::normalize_uuid(&acc.uuid);
    if norm_uuid.is_empty() {
        return;
    }
    let skins_dir = data_root.join("shared").join("skins");
    if acc.skin_url.as_deref().map(str::trim).unwrap_or("").is_empty() {
        let skin_path = skins_dir.join(format!("{}.png", norm_uuid));
        if let Ok(bytes) = std::fs::read(&skin_path) {
            if bytes.starts_with(&PNG_MAGIC) {
                acc.skin_url = Some(format!(
                    "data:image/png;base64,{}",
                    base64::engine::general_purpose::STANDARD.encode(&bytes)
                ));
            }
        }
    }
    if acc.cape_url.as_deref().map(str::trim).unwrap_or("").is_empty() {
        let cape_path = skins_dir.join(format!("{}_cape.png", norm_uuid));
        if let Ok(bytes) = std::fs::read(&cape_path) {
            if bytes.starts_with(&PNG_MAGIC) {
                acc.cape_url = Some(format!(
                    "data:image/png;base64,{}",
                    base64::engine::general_purpose::STANDARD.encode(&bytes)
                ));
            }
        }
    }
}

#[tauri::command]
async fn get_system_media_session() -> AppResult<Option<SystemMediaSession>> {
    tokio::task::spawn_blocking(crate::services::system::media_controls::get_system_media_session)
        .await
        .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
async fn control_system_media(action: String) -> AppResult<bool> {
    tokio::task::spawn_blocking(move || {
        crate::services::system::media_controls::control_system_media(&action)
    })
    .await
    .map_err(|e| AppError::from(e.to_string()))?
}

#[tauri::command]
async fn get_settings(state: State<'_, AppState>) -> AppResult<LauncherSettings> {
    Ok(state.settings.lock().unwrap().clone())
}

pub(crate) fn validate_data_root(raw: &str) -> AppResult<PathBuf> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control()) {
        return Err(AppError::from("Invalid data_root: empty or control characters"));
    }
    if trimmed.starts_with(r"\\") || trimmed.starts_with("//") {
        return Err(AppError::from("Invalid data_root: network/UNC paths are not allowed"));
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute() {
        return Err(AppError::from("Invalid data_root: path must be absolute"));
    }
    if path.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(AppError::from("Invalid data_root: parent traversal '..' is not allowed"));
    }
    // Reject bare drive/filesystem roots like `C:\` or `/`
    if path.parent().is_none() {
        return Err(AppError::from("Invalid data_root: cannot use a filesystem root directory"));
    }
    let norm = trimmed.replace('/', "\\").trim_end_matches('\\').to_ascii_lowercase();
    for blocked in [
        "c:\\windows",
        "c:\\program files",
        "c:\\program files (x86)",
        "c:\\programdata",
    ] {
        if norm == blocked || norm.starts_with(&format!("{}\\", blocked)) {
            return Err(AppError::from("Invalid data_root: system directory is not allowed"));
        }
    }
    Ok(path)
}

const MAX_SKIN_OUTFITS: usize = 64;
const MAX_OUTFIT_DATA_URL_BYTES: usize = 512 * 1024;

fn validate_outfit_media_url(raw: &str, field: &str) -> AppResult<()> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Ok(());
    }
    if trimmed.len() > MAX_OUTFIT_DATA_URL_BYTES {
        return Err(AppError::from(format!("{} exceeds 512 KB limit", field)));
    }
    if trimmed.starts_with("data:image/png;base64,") {
        return Ok(());
    }
    let _ = validate_external_http_url(trimmed)?;
    Ok(())
}

pub(crate) fn validate_skin_outfit(outfit: &SavedSkinOutfit) -> AppResult<()> {
    let id = outfit.id.trim();
    if id.is_empty() || id.len() > 64 || id.chars().any(|c| c.is_control()) {
        return Err(AppError::from("Invalid outfit id"));
    }
    let name = outfit.name.trim();
    if name.is_empty() || name.len() > 80 || name.chars().any(|c| c.is_control()) {
        return Err(AppError::from("Invalid outfit name"));
    }
    validate_outfit_media_url(&outfit.skin_url, "skin_url")?;
    if let Some(ref cape_url) = outfit.cape_url {
        validate_outfit_media_url(cape_url, "cape_url")?;
    }
    Ok(())
}

#[tauri::command]
async fn update_settings(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    mut settings: LauncherSettings,
) -> AppResult<LauncherSettings> {
    settings.update_repo = validate_github_repo(&settings.update_repo)?;
    let prev_root = state.settings.lock().unwrap().data_root.clone();
    if settings.data_root.trim().is_empty() {
        settings.data_root = prev_root.clone();
    } else {
        settings.data_root = settings.data_root.trim().to_string();
    }
    let new_root = validate_data_root(&settings.data_root)?;
    let root_changed = settings.data_root != prev_root;
    *state.settings.lock().unwrap() = settings.clone();
    if root_changed {
        state.load_accounts_and_instances_if_present(&new_root);
    }
    let _ = app.asset_protocol_scope().allow_directory(&new_root, true);
    state.save_all()?;
    Ok(settings)
}

#[tauri::command]
async fn list_accounts(state: State<'_, AppState>) -> AppResult<Vec<AccountProfile>> {
    let data_root = state.data_root();
    let active_id = state.active_account_id.lock().unwrap().clone();
    let mut accounts: Vec<AccountProfile> = state
        .accounts
        .lock()
        .unwrap()
        .iter()
        .map(|acc| {
            let mut safe = acc.redacted_for_ipc();
            hydrate_account_skin_fields(&data_root, &mut safe);
            safe
        })
        .collect();
    if let Some(active) = active_id {
        if let Some(pos) = accounts.iter().position(|a| a.id == active) {
            if pos > 0 {
                let item = accounts.remove(pos);
                accounts.insert(0, item);
            }
        }
    }
    Ok(accounts)
}

#[tauri::command]
async fn login_microsoft_popup(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> AppResult<AccountProfile> {
    if let Some(existing) = app.get_webview_window("ms-auth-popup") {
        let _ = existing.close();
    }

    let (tx, rx) = tokio::sync::oneshot::channel::<Result<String, String>>();
    let sender_arc = std::sync::Arc::new(std::sync::Mutex::new(Some(tx)));

    let auth_url: tauri::Url = crate::services::auth::microsoft::MS_LIVE_DESKTOP_AUTH_URL
        .parse()
        .map_err(|e| AppError::from(format!("Invalid Microsoft auth URL: {}", e)))?;

    let app_for_nav = app.clone();
    let tx_for_nav = sender_arc.clone();
    let popup = tauri::WebviewWindowBuilder::new(
        &app,
        "ms-auth-popup",
        tauri::WebviewUrl::External(auth_url),
    )
    .title("Đăng nhập tài khoản Microsoft — Aetherium Launcher")
    .inner_size(500.0, 680.0)
    .center()
    .resizable(true)
    .on_navigation(move |url| {
        if let Some(result) =
            crate::services::auth::microsoft::parse_live_desktop_callback(url.as_str())
        {
            if let Some(sender) = tx_for_nav.lock().unwrap().take() {
                let _ = sender.send(result);
            }
            if let Some(win) = app_for_nav.get_webview_window("ms-auth-popup") {
                let _ = win.close();
            }
            return false;
        }
        true
    })
    .build()
    .map_err(|e| AppError::from(format!("Không thể mở cửa sổ đăng nhập Microsoft: {}", e)))?;

    let tx_for_close = sender_arc;
    popup.on_window_event(move |event| {
        if matches!(event, tauri::WindowEvent::Destroyed) {
            if let Some(sender) = tx_for_close.lock().unwrap().take() {
                let _ = sender.send(Err("Đã đóng cửa sổ đăng nhập Microsoft.".to_string()));
            }
        }
    });

    let code = match tokio::time::timeout(std::time::Duration::from_secs(300), rx).await {
        Ok(Ok(Ok(c))) => c,
        Ok(Ok(Err(e))) => return Err(AppError::from(e)),
        Ok(Err(_)) => return Err(AppError::from("Đã hủy đăng nhập Microsoft.")),
        Err(_) => {
            if let Some(win) = app.get_webview_window("ms-auth-popup") {
                let _ = win.close();
            }
            return Err(AppError::from("Hết thời gian chờ đăng nhập Microsoft."));
        }
    };

    let profile = crate::services::auth::microsoft::exchange_live_desktop_code(&code).await?;
    upsert_account(&state, profile).map(|p| p.redacted_for_ipc())
}

#[tauri::command]
async fn start_microsoft_device_login(
    state: State<'_, AppState>,
    client_id: Option<String>,
) -> AppResult<DeviceCodeResponse> {
    let resolved_cid = client_id
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            state
                .settings
                .lock()
                .unwrap()
                .microsoft_client_id
                .clone()
                .filter(|s| !s.trim().is_empty())
        });
    crate::services::auth::microsoft::request_device_code(resolved_cid.as_deref()).await
}

#[tauri::command]
async fn poll_microsoft_device_login(
    state: State<'_, AppState>,
    device_code: String,
    client_id: Option<String>,
) -> AppResult<AccountProfile> {
    let resolved_cid = client_id
        .filter(|s| !s.trim().is_empty())
        .or_else(|| {
            state
                .settings
                .lock()
                .unwrap()
                .microsoft_client_id
                .clone()
                .filter(|s| !s.trim().is_empty())
        });
    let profile = crate::services::auth::microsoft::poll_and_complete_microsoft_auth(
        resolved_cid.as_deref(),
        &device_code,
    )
    .await?;
    upsert_account(&state, profile).map(|p| p.redacted_for_ipc())
}

async fn resolve_fresh_ms_token(
    state: &State<'_, AppState>,
    account_id: &str,
) -> AppResult<(AccountProfile, String)> {
    let (ms_client_id, snapshot) = {
        let accounts = state.accounts.lock().unwrap();
        let acc = accounts
            .iter()
            .find(|a| a.id == account_id)
            .cloned()
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        let cid = state
            .settings
            .lock()
            .unwrap()
            .microsoft_client_id
            .clone()
            .filter(|s| !s.trim().is_empty());
        (cid, acc)
    };

    let now_ts = chrono::Utc::now().timestamp();
    let needs_refresh = snapshot
        .expires_at
        .map(|exp| exp <= now_ts + 300)
        .unwrap_or(false);

    if needs_refresh && snapshot.refresh_token.is_some() {
        if let Ok(refreshed) = crate::services::auth::microsoft::refresh_microsoft_account(
            ms_client_id.as_deref(),
            &snapshot,
        )
        .await
        {
            {
                let mut accounts = state.accounts.lock().unwrap();
                if let Some(target) = accounts.iter_mut().find(|a| a.id == account_id) {
                    target.access_token = refreshed.access_token.clone();
                    target.refresh_token = refreshed.refresh_token.clone();
                    target.expires_at = refreshed.expires_at;
                }
            }
            let _ = state.save_all();
            let token = refreshed.access_token.clone();
            return Ok((refreshed, token));
        }
    }

    let token = snapshot.access_token.clone();
    Ok((snapshot, token))
}

fn outfits_file_path(data_root: &std::path::Path) -> PathBuf {
    data_root.join("skin_outfits.json")
}

#[tauri::command]
async fn get_mojang_cosmetics(
    state: State<'_, AppState>,
    account_id: String,
) -> AppResult<MojangCosmeticsProfile> {
    let (_acc, token) = resolve_fresh_ms_token(&state, &account_id).await?;
    let cosmetics = crate::services::auth::microsoft::fetch_mojang_cosmetics(&token).await?;
    {
        let mut accounts = state.accounts.lock().unwrap();
        if let Some(target) = accounts.iter_mut().find(|a| a.id == account_id) {
            if let Some(ref url) = cosmetics.skin_url {
                target.skin_url = Some(url.clone());
            }
            target.skin_variant = cosmetics.skin_variant.clone();
            target.cape_url = cosmetics
                .active_cape_id
                .as_ref()
                .and_then(|cid| cosmetics.capes.iter().find(|c| &c.id == cid))
                .map(|c| c.url.clone());
        }
    }
    let _ = state.save_all();
    Ok(cosmetics)
}

#[tauri::command]
async fn lookup_mojang_skin(username: String) -> AppResult<MojangSkinLookupResult> {
    crate::services::auth::microsoft::lookup_mojang_skin_by_username(&username).await
}

#[tauri::command]
async fn apply_mojang_skin(
    state: State<'_, AppState>,
    account_id: String,
    variant: SkinVariant,
    png_base64: Option<String>,
    skin_url: Option<String>,
) -> AppResult<AccountProfile> {
    let (acc, token) = resolve_fresh_ms_token(&state, &account_id).await?;
    let data_root = state.data_root();

    let next_skin_url = if let Some(raw_b64) = png_base64.filter(|s| !s.trim().is_empty()) {
        let pure_b64 = raw_b64
            .split_once("base64,")
            .map(|(_, b)| b)
            .unwrap_or(&raw_b64);
        let bytes = STANDARD
            .decode(pure_b64.trim())
            .map_err(|e| AppError::from(format!("Invalid skin base64: {}", e)))?;
        crate::services::auth::microsoft::upload_microsoft_skin(&token, &bytes, &variant).await?;
        crate::services::auth::save_custom_skin_base64(
            &data_root, &acc.uuid, &raw_b64, false,
        )?
    } else if let Some(url) = skin_url.filter(|s| !s.trim().is_empty()) {
        let bytes =
            crate::services::auth::microsoft::apply_microsoft_skin_url(&token, &url, &variant)
                .await?;
        let b64 = STANDARD.encode(&bytes);
        let _ = crate::services::auth::save_custom_skin_base64(&data_root, &acc.uuid, &b64, false);
        url
    } else {
        return Err(AppError::from("Please provide a skin PNG file or URL."));
    };

    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        target.skin_url = Some(next_skin_url);
        target.skin_variant = variant;
        target.redacted_for_ipc()
    };
    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn reset_mojang_skin(
    state: State<'_, AppState>,
    account_id: String,
) -> AppResult<AccountProfile> {
    let (_acc, token) = resolve_fresh_ms_token(&state, &account_id).await?;
    crate::services::auth::microsoft::reset_microsoft_skin(&token).await?;
    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        target.skin_url = None;
        target.skin_variant = SkinVariant::Classic;
        target.redacted_for_ipc()
    };
    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn set_mojang_cape(
    state: State<'_, AppState>,
    account_id: String,
    cape_id: Option<String>,
    cape_url: Option<String>,
) -> AppResult<AccountProfile> {
    let (_acc, token) = resolve_fresh_ms_token(&state, &account_id).await?;
    crate::services::auth::microsoft::set_microsoft_cape(&token, cape_id.as_deref()).await?;
    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        target.cape_url = cape_id.as_deref().filter(|s| !s.is_empty()).and(cape_url);
        target.redacted_for_ipc()
    };
    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn list_skin_outfits(state: State<'_, AppState>) -> AppResult<Vec<SavedSkinOutfit>> {
    let path = outfits_file_path(&state.data_root());
    if !path.is_file() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    Ok(serde_json::from_str(&raw).unwrap_or_default())
}

#[tauri::command]
async fn save_skin_outfit(
    state: State<'_, AppState>,
    outfit: SavedSkinOutfit,
) -> AppResult<Vec<SavedSkinOutfit>> {
    validate_skin_outfit(&outfit)?;
    let path = outfits_file_path(&state.data_root());
    let mut outfits: Vec<SavedSkinOutfit> = if path.is_file() {
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|r| serde_json::from_str(&r).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    outfits.retain(|o| o.id != outfit.id);
    outfits.insert(0, outfit);
    outfits.truncate(MAX_SKIN_OUTFITS);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    crate::state::atomic_write_str(&path, &serde_json::to_string_pretty(&outfits)?)?;
    Ok(outfits)
}

#[tauri::command]
async fn delete_skin_outfit(
    state: State<'_, AppState>,
    outfit_id: String,
) -> AppResult<Vec<SavedSkinOutfit>> {
    let trimmed_id = outfit_id.trim();
    if trimmed_id.is_empty() || trimmed_id.len() > 64 || trimmed_id.chars().any(|c| c.is_control()) {
        return Err(AppError::from("Invalid outfit id"));
    }
    let path = outfits_file_path(&state.data_root());
    let mut outfits: Vec<SavedSkinOutfit> = if path.is_file() {
        std::fs::read_to_string(&path)
            .ok()
            .and_then(|r| serde_json::from_str(&r).ok())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    outfits.retain(|o| o.id != trimmed_id);
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    crate::state::atomic_write_str(&path, &serde_json::to_string_pretty(&outfits)?)?;
    Ok(outfits)
}

#[tauri::command]
async fn search_global_servers(
    state: State<'_, AppState>,
    query: Option<String>,
    region: Option<String>,
    gamemode: Option<String>,
    sort: Option<String>,
    only_crossplay: Option<bool>,
    page: Option<usize>,
    page_size: Option<usize>,
) -> AppResult<crate::services::instance_io::server_directory::GlobalServerSearchResponse> {
    let data_root = state.data_root();
    crate::services::instance_io::server_directory::search_global_servers(
        &data_root,
        query.as_deref().unwrap_or(""),
        region.as_deref().unwrap_or("ALL"),
        gamemode.as_deref().unwrap_or("ALL"),
        sort.as_deref().unwrap_or("popular"),
        only_crossplay.unwrap_or(false),
        page.unwrap_or(0),
        page_size.unwrap_or(24),
    )
    .await
}

#[tauri::command]
async fn remove_account(state: State<'_, AppState>, account_id: String) -> AppResult<()> {
    {
        let mut accounts = state.accounts.lock().unwrap();
        accounts.retain(|a| a.id != account_id);
        let mut active = state.active_account_id.lock().unwrap();
        if active.as_deref() == Some(account_id.as_str()) {
            *active = accounts.first().map(|a| a.id.clone());
        }
    }
    state.save_all()
}

#[tauri::command]
async fn set_active_account(state: State<'_, AppState>, account_id: String) -> AppResult<()> {
    {
        let accounts = state.accounts.lock().unwrap();
        if !accounts.iter().any(|a| a.id == account_id) {
            return Err(AppError::from(format!("Account '{}' not found", account_id)));
        }
    }
    *state.active_account_id.lock().unwrap() = Some(account_id);
    state.save_all()
}

#[tauri::command]
async fn update_account_skin(
    state: State<'_, AppState>,
    account_id: String,
    png_base64: String,
    is_cape: bool,
    skin_variant: Option<SkinVariant>,
) -> AppResult<AccountProfile> {
    use base64::Engine as _;
    let (data_root, ms_client_id, target_snapshot) = {
        let accounts = state.accounts.lock().unwrap();
        let acc = accounts
            .iter()
            .find(|a| a.id == account_id)
            .cloned()
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        let cid = state
            .settings
            .lock()
            .unwrap()
            .microsoft_client_id
            .clone()
            .filter(|s| !s.trim().is_empty());
        (state.data_root(), cid, acc)
    };

    let data_url = if png_base64.trim().is_empty() {
        if skin_variant.is_none() {
            return Err(AppError::from("Skin PNG data cannot be empty"));
        }
        None
    } else {
        Some(
            crate::services::auth::save_custom_skin_base64(
                &data_root,
                &target_snapshot.uuid,
                &png_base64,
                is_cape,
            )?,
        )
    };

    // For Microsoft accounts, also sync custom skin uploads (non-cape) to Mojang Services so it applies in-game.
    let mut refreshed_tokens: Option<(String, Option<String>, Option<i64>)> = None;
    if !is_cape && target_snapshot.account_type == AccountType::Microsoft {
        let effective_variant = skin_variant
            .clone()
            .unwrap_or_else(|| target_snapshot.skin_variant.clone());
        let upload_b64_source = data_url
            .as_deref()
            .or(target_snapshot.skin_url.as_deref())
            .filter(|s| s.starts_with("data:"));
        let raw_png_bytes = upload_b64_source
            .and_then(|s| s.split_once("base64,").map(|(_, b)| b))
            .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
            .or_else(|| {
                let norm = crate::services::auth::normalize_uuid(&target_snapshot.uuid);
                std::fs::read(data_root.join("shared").join("skins").join(format!("{}.png", norm)))
                    .ok()
            });

        if let Some(png_bytes) = raw_png_bytes {
            let now_ts = chrono::Utc::now().timestamp();
            let needs_refresh = target_snapshot
                .expires_at
                .map(|exp| exp <= now_ts + 300)
                .unwrap_or(false);
            let mut active_token = target_snapshot.access_token.clone();
            if needs_refresh && target_snapshot.refresh_token.is_some() {
                if let Ok(refreshed) = crate::services::auth::microsoft::refresh_microsoft_account(
                    ms_client_id.as_deref(),
                    &target_snapshot,
                )
                .await
                {
                    active_token = refreshed.access_token.clone();
                    refreshed_tokens = Some((
                        refreshed.access_token,
                        refreshed.refresh_token,
                        refreshed.expires_at,
                    ));
                }
            }
            if let Err(err) = crate::services::auth::microsoft::upload_microsoft_skin(
                &active_token,
                &png_bytes,
                &effective_variant,
            )
            .await
            {
                eprintln!("[Auth/WARN] Could not sync skin to Microsoft/Mojang Services: {}", err);
            }
        }
    }

    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        if let Some((access_token, refresh_token, expires_at)) = refreshed_tokens {
            target.access_token = access_token;
            target.refresh_token = refresh_token;
            target.expires_at = expires_at;
        }
        if let Some(url) = data_url {
            if is_cape {
                target.cape_url = Some(url);
            } else {
                target.skin_url = Some(url);
            }
        }
        if let Some(variant) = skin_variant {
            target.skin_variant = variant;
        }
        target.redacted_for_ipc()
    };

    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn clone_mojang_skin(
    state: State<'_, AppState>,
    account_id: String,
    mojang_username: String,
) -> AppResult<AccountProfile> {
    use base64::Engine as _;
    let (data_root, ms_client_id, target_snapshot) = {
        let accounts = state.accounts.lock().unwrap();
        let acc = accounts
            .iter()
            .find(|a| a.id == account_id)
            .cloned()
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        let cid = state
            .settings
            .lock()
            .unwrap()
            .microsoft_client_id
            .clone()
            .filter(|s| !s.trim().is_empty());
        (state.data_root(), cid, acc)
    };

    let (skin_url, cape_url, variant) =
        crate::services::auth::clone_skin_from_mojang_username(&mojang_username).await?;

    if let Some(ref skin_b64) = skin_url {
        let _ = crate::services::auth::save_custom_skin_base64(
            &data_root,
            &target_snapshot.uuid,
            skin_b64,
            false,
        );
    }
    if let Some(ref cape_b64) = cape_url {
        let _ = crate::services::auth::save_custom_skin_base64(
            &data_root,
            &target_snapshot.uuid,
            cape_b64,
            true,
        );
    }

    let mut refreshed_tokens: Option<(String, Option<String>, Option<i64>)> = None;
    if target_snapshot.account_type == AccountType::Microsoft {
        if let Some(raw_png_bytes) = skin_url
            .as_deref()
            .and_then(|s| s.split_once("base64,").map(|(_, b)| b))
            .and_then(|b| base64::engine::general_purpose::STANDARD.decode(b).ok())
        {
            let now_ts = chrono::Utc::now().timestamp();
            let needs_refresh = target_snapshot
                .expires_at
                .map(|exp| exp <= now_ts + 300)
                .unwrap_or(false);
            let mut active_token = target_snapshot.access_token.clone();
            if needs_refresh && target_snapshot.refresh_token.is_some() {
                if let Ok(refreshed) = crate::services::auth::microsoft::refresh_microsoft_account(
                    ms_client_id.as_deref(),
                    &target_snapshot,
                )
                .await
                {
                    active_token = refreshed.access_token.clone();
                    refreshed_tokens = Some((
                        refreshed.access_token,
                        refreshed.refresh_token,
                        refreshed.expires_at,
                    ));
                }
            }
            if let Err(err) = crate::services::auth::microsoft::upload_microsoft_skin(
                &active_token,
                &raw_png_bytes,
                &variant,
            )
            .await
            {
                eprintln!("[Auth/WARN] Could not sync cloned skin to Microsoft/Mojang Services: {}", err);
            }
        }
    }

    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        if let Some((access_token, refresh_token, expires_at)) = refreshed_tokens {
            target.access_token = access_token;
            target.refresh_token = refresh_token;
            target.expires_at = expires_at;
        }
        if skin_url.is_some() {
            target.skin_url = skin_url;
        }
        if cape_url.is_some() {
            target.cape_url = cape_url;
        }
        target.skin_variant = variant;
        target.redacted_for_ipc()
    };

    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn scan_java_installations(state: State<'_, AppState>) -> AppResult<Vec<JavaInstallation>> {
    let data_root = state.data_root();
    Ok(crate::services::java::detector::scan_all_java(&data_root))
}

#[tauri::command]
async fn install_java_runtime(
    state: State<'_, AppState>,
    major_version: u32,
    vendor: Option<JavaVendorSource>,
) -> AppResult<JavaInstallation> {
    let (data_root, preferred_vendor) = {
        let s = state.settings.lock().unwrap();
        (PathBuf::from(&s.data_root), s.preferred_java_vendor)
    };
    crate::services::java::installer::download_jre_for_vendor(
        &data_root,
        major_version,
        vendor.unwrap_or(preferred_vendor),
    )
    .await
}

#[tauri::command]
async fn preview_jvm_flags(
    preset: JvmPreset,
    ram_mb: u32,
    java_major: u32,
    custom_args: Option<Vec<String>>,
    supports_shenandoah: Option<bool>,
) -> AppResult<JvmFlagValidationResult> {
    Ok(crate::services::minecraft::jvm_optimizer::validate_and_merge_jvm_flags(
        &preset,
        ram_mb,
        java_major,
        &custom_args.unwrap_or_default(),
        supports_shenandoah.unwrap_or(true),
    ))
}

#[tauri::command]
async fn list_mc_versions(
    state: State<'_, AppState>,
    include_snapshots: bool,
) -> AppResult<Vec<McVersionEntry>> {
    let data_root = state.data_root();
    crate::services::minecraft::vanilla::fetch_vanilla_versions_cached(
        &data_root,
        include_snapshots,
    )
    .await
}

#[tauri::command]
async fn list_loader_versions(
    state: State<'_, AppState>,
    loader: ModLoaderType,
    mc_version: String,
) -> AppResult<Vec<LoaderVersionEntry>> {
    if loader == ModLoaderType::Vanilla {
        return Ok(Vec::new());
    }
    let data_root = state.data_root();
    let cache_key = format!("loader_{:?}_{}", loader, mc_version);
    if let Some(cached) =
        crate::services::cache::read_cached_json::<Vec<LoaderVersionEntry>>(&data_root, &cache_key, 1800, false)
    {
        return Ok(cached);
    }

    let res = match loader {
        ModLoaderType::Vanilla => Ok(Vec::new()),
        ModLoaderType::Fabric | ModLoaderType::Quilt => {
            crate::services::minecraft::fabric_quilt::fetch_loader_versions(&loader, &mc_version)
                .await
        }
        ModLoaderType::Forge | ModLoaderType::NeoForge => {
            crate::services::minecraft::forge_neoforge::fetch_forge_neoforge_versions(
                &loader,
                &mc_version,
            )
            .await
        }
    };

    match res {
        Ok(list) => {
            crate::services::cache::write_cached_json(&data_root, &cache_key, &list);
            Ok(list)
        }
        Err(e) => {
            if let Some(stale) = crate::services::cache::read_cached_json::<Vec<LoaderVersionEntry>>(
                &data_root, &cache_key, 1800, true,
            ) {
                return Ok(stale);
            }
            Err(e)
        }
    }
}

#[tauri::command]
async fn list_instances(state: State<'_, AppState>) -> AppResult<Vec<InstanceConfig>> {
    Ok(state.instances.lock().unwrap().clone())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn create_instance(
    state: State<'_, AppState>,
    name: String,
    mc_version: String,
    loader: ModLoaderType,
    loader_version: Option<String>,
    ram_mb: u32,
    jvm_preset: JvmPreset,
    java_path: Option<String>,
    custom_jvm_args: Vec<String>,
    resolution_width: u32,
    resolution_height: u32,
    enable_aetherium_mod: Option<bool>,
) -> AppResult<InstanceConfig> {
    Box::pin(async move {
        let trimmed_name = name.trim();
        let final_name = if trimmed_name.is_empty() {
            format!("Minecraft {}", mc_version)
        } else {
            trimmed_name.to_string()
        };

        let slug: String = final_name
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let suffix = &uuid::Uuid::new_v4().simple().to_string()[..6];
        let id = if slug.is_empty() {
            format!("instance-{}", suffix)
        } else {
            format!("{}-{}", slug, suffix)
        };

        let data_root = state.data_root();
        let inst_dir = data_root.join("instances").join(&id);
        let mc_dir = inst_dir.join(".minecraft");
        for sub in ["mods", "saves", "resourcepacks", "shaderpacks", "screenshots"] {
            std::fs::create_dir_all(mc_dir.join(sub))?;
        }
        std::fs::create_dir_all(inst_dir.join("backups"))?;

        let default_companion = matches!(loader, ModLoaderType::Fabric)
            && crate::services::minecraft::companion::is_companion_supported(&loader, &mc_version);

        let instance = InstanceConfig {
            id,
            name: final_name,
            mc_version,
            loader,
            loader_version: loader_version.filter(|s| !s.trim().is_empty()),
            icon: None,
            java_path: java_path.filter(|s| !s.trim().is_empty()),
            ram_mb: ram_mb.max(512),
            jvm_preset,
            custom_jvm_args,
            resolution_width: resolution_width.max(640),
            resolution_height: resolution_height.max(480),
            last_played: None,
            play_time_seconds: 0,
            created_at: chrono::Utc::now().to_rfc3339(),
            perf_config: InstancePerfConfig::default(),
            enable_aetherium_mod: enable_aetherium_mod.unwrap_or(default_companion),
        };

        {
            let mut instances = state.instances.lock().unwrap();
            instances.insert(0, instance.clone());
        }
        state.save_all()?;
        Ok(instance)
    })
    .await
}

#[tauri::command]
async fn delete_instance(state: State<'_, AppState>, instance_id: String) -> AppResult<()> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    {
        let mut instances = state.instances.lock().unwrap();
        instances.retain(|i| i.id != instance_id);
    }
    if inst_dir.exists() {
        let _ = std::fs::remove_dir_all(&inst_dir);
    }
    state.save_all()
}

#[tauri::command]
async fn launch_instance(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
    quick_play: Option<QuickPlayTarget>,
) -> AppResult<u32> {
    Box::pin(async move {
        let instance = state.get_instance(&instance_id)?;
        let mut account = state.get_active_account().ok_or_else(|| {
            AppError::from("Vui lòng đăng nhập tài khoản Microsoft/Minecraft bản quyền để chơi. / Please sign in with a licensed Microsoft/Minecraft account.")
        })?;
        if account.account_type != AccountType::Microsoft {
            return Err(AppError::from(
                "Launcher chỉ cho phép chạy bằng tài khoản Microsoft/Minecraft bản quyền. Vui lòng đăng nhập Microsoft tại mục Tài khoản. / Only licensed Microsoft/Minecraft accounts are permitted to launch.",
            ));
        }

        let (data_root, concurrency, ms_client_id, runtime_opts) = {
            let settings = state.settings.lock().unwrap();
            let p_core_mask = state
                .hardware_profile
                .lock()
                .unwrap()
                .as_ref()
                .filter(|hw| hw.cpu.is_hybrid && hw.cpu.p_core_threads >= 4)
                .map(|hw| hw.cpu.p_core_mask);
            let hib_mode = if settings.close_launcher_on_play
                && settings.hibernation_mode == crate::models::performance::HibernationMode::None
            {
                crate::models::performance::HibernationMode::CloseLauncher
            } else {
                settings.hibernation_mode
            };
            (
                PathBuf::from(&settings.data_root),
                settings.concurrent_downloads.clamp(1, 64),
                settings.microsoft_client_id.clone(),
                LaunchRuntimeOptions {
                    os_boost: settings.os_boost.clone(),
                    hibernation_mode: hib_mode,
                    preferred_java_vendor: settings.preferred_java_vendor,
                    p_core_mask,
                    active_ui_kit: settings.active_ui_kit.clone(),
                    custom_theme_tokens: settings.custom_theme_tokens.clone(),
                    language: settings.language.clone(),
                },
            )
        };

        if account.account_type == AccountType::Microsoft {
            let now_ts = chrono::Utc::now().timestamp();
            let needs_refresh = account
                .expires_at
                .map(|exp| exp <= now_ts + 300)
                .unwrap_or(false);
            if needs_refresh && account.refresh_token.is_some() {
                match crate::services::auth::microsoft::refresh_microsoft_account(
                    ms_client_id.as_deref(),
                    &account,
                )
                .await
                {
                    Ok(refreshed) => {
                        account = upsert_account(&state, refreshed).unwrap_or(account);
                    }
                    Err(err) => {
                        let _ = app.emit(
                            "game-log",
                            format!(
                                "[Auth/WARN] Không thể làm mới token Microsoft ({}); nếu mất skin hoặc lỗi xác thực hãy đăng nhập lại.",
                                err
                            ),
                        );
                    }
                }
            }
        }

        let pid = crate::services::minecraft::launcher::prepare_and_launch_instance(
            Some(&app),
            &data_root,
            &instance,
            &account,
            quick_play,
            concurrency,
            runtime_opts,
        )
        .await?;

        if pid > 0 {
            state.active_game_pids.lock().unwrap().insert(pid);
        }

        {
            let mut instances = state.instances.lock().unwrap();
            if let Some(inst) = instances.iter_mut().find(|i| i.id == instance_id) {
                inst.last_played = Some(chrono::Utc::now().to_rfc3339());
            }
        }
        {
            let today = chrono::Local::now().format("%Y-%m-%d").to_string();
            let acct_key = services::player_stats::normalize_account_activity_key(
                Some(&account.uuid),
                Some(&account.username),
            );
            {
                let mut activity_map = state.account_activity.lock().unwrap();
                let entry = activity_map.entry(acct_key).or_default();
                *entry.daily_sessions.entry(today.clone()).or_insert(0) += 1;
                entry.daily_seconds.entry(today.clone()).or_insert(0);
                entry.total_sessions = entry.total_sessions.saturating_add(1);
            }
            let mut settings = state.settings.lock().unwrap();
            if !settings.play_dates.contains(&today) {
                settings.play_dates.push(today);
                settings.play_dates.sort();
            }
            settings.total_sessions = settings.total_sessions.saturating_add(1);
        }
        let _ = state.save_all();

        Ok(pid)
    })
    .await
}

#[tauri::command]
async fn analyze_latest_crash(
    state: State<'_, AppState>,
    instance_id: String,
    log_lines: Vec<String>,
) -> AppResult<CrashAnalysisReport> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    Ok(crate::services::minecraft::crash_analyzer::analyze_crash_log(
        1,
        &log_lines,
        &inst_dir,
    ))
}

#[tauri::command]
fn has_builtin_curseforge_key() -> bool {
    crate::services::content::curseforge::has_builtin_api_key()
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn search_content(
    state: State<'_, AppState>,
    query: String,
    source: String,
    project_type: String,
    mc_version: Option<String>,
    loader: Option<ModLoaderType>,
    mc_versions: Option<Vec<String>>,
    loaders: Option<Vec<String>>,
    categories: Option<Vec<String>>,
    environment: Option<String>,
    sort_by: Option<String>,
    offset: Option<u32>,
    limit: u32,
) -> AppResult<Vec<ContentItem>> {
    Box::pin(async move {
        let mut resolved_versions: Vec<String> = mc_versions
            .unwrap_or_default()
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect();
        if resolved_versions.is_empty() {
            if let Some(v) = mc_version.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
                resolved_versions.push(v);
            }
        }

        let mut resolved_loaders: Vec<String> = loaders
            .unwrap_or_default()
            .into_iter()
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
            .collect();
        if resolved_loaders.is_empty() {
            if let Some(l) = loader {
                let slug = match l {
                    ModLoaderType::Fabric => Some("fabric"),
                    ModLoaderType::Quilt => Some("quilt"),
                    ModLoaderType::Forge => Some("forge"),
                    ModLoaderType::NeoForge => Some("neoforge"),
                    ModLoaderType::Vanilla => None,
                };
                if let Some(s) = slug {
                    resolved_loaders.push(s.to_string());
                }
            }
        }

        let resolved_categories: Vec<String> = categories
            .unwrap_or_default()
            .into_iter()
            .map(|s| s.trim().to_ascii_lowercase())
            .filter(|s| !s.is_empty())
            .collect();

        if source.trim().eq_ignore_ascii_case("CurseForge") {
            let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
            let cf_params = crate::services::content::curseforge::CurseForgeSearchParams {
                query,
                project_type,
                mc_versions: resolved_versions,
                loaders: resolved_loaders,
                categories: resolved_categories,
                sort_by,
                offset: offset.unwrap_or(0),
                limit,
            };
            return crate::services::content::curseforge::search_curseforge(
                api_key.as_deref(),
                &cf_params,
            )
            .await;
        }
        if source.trim().eq_ignore_ascii_case("FTB") {
            return crate::services::content::extra_providers::search_ftb_modpacks(
                &query,
                limit as usize,
            )
            .await;
        }
        if source.trim().eq_ignore_ascii_case("Technic") {
            return crate::services::content::extra_providers::search_technic_modpacks(
                &query,
                limit as usize,
            )
            .await;
        }
        if source.trim().eq_ignore_ascii_case("ATLauncher") {
            return crate::services::content::extra_providers::search_atlauncher_modpacks(
                &query,
                limit as usize,
            )
            .await;
        }

        let params = crate::services::content::modrinth::ModrinthSearchParams {
            query,
            project_type,
            mc_versions: resolved_versions,
            loaders: resolved_loaders,
            categories: resolved_categories,
            environment,
            sort_by,
            offset: offset.unwrap_or(0),
            limit,
        };
        crate::services::content::modrinth::search_modrinth(&params).await
    })
    .await
}

#[tauri::command]
async fn list_curseforge_categories(
    state: State<'_, AppState>,
    project_type: String,
) -> AppResult<Vec<crate::services::content::curseforge::CurseForgeCategoryItem>> {
    let (data_root, api_key) = {
        let s = state.settings.lock().unwrap();
        (PathBuf::from(&s.data_root), s.curseforge_api_key.clone())
    };
    crate::services::content::curseforge::list_curseforge_categories(
        api_key.as_deref(),
        &data_root,
        &project_type,
    )
    .await
}

#[tauri::command]
async fn get_content_project_details(
    state: State<'_, AppState>,
    project_id: String,
    source: Option<String>,
) -> AppResult<crate::services::content::ContentProjectDetails> {
    let src = source
        .as_deref()
        .map(str::trim)
        .unwrap_or("Modrinth")
        .to_ascii_lowercase();
    match src.as_str() {
        "curseforge" => {
            let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
            crate::services::content::curseforge::get_curseforge_project_details(
                api_key.as_deref(),
                &project_id,
            )
            .await
        }
        "ftb" => crate::services::content::extra_providers::get_ftb_project_details(&project_id).await,
        "technic" => {
            crate::services::content::extra_providers::get_technic_project_details(&project_id)
                .await
        }
        "atlauncher" => {
            crate::services::content::extra_providers::get_atlauncher_project_details(&project_id)
                .await
        }
        _ => crate::services::content::modrinth::get_project_details(&project_id).await,
    }
}

#[tauri::command]
async fn list_content_project_versions(
    state: State<'_, AppState>,
    project_id: String,
    source: Option<String>,
) -> AppResult<Vec<crate::services::content::ContentProjectVersion>> {
    let src = source
        .as_deref()
        .map(str::trim)
        .unwrap_or("Modrinth")
        .to_ascii_lowercase();
    match src.as_str() {
        "curseforge" => {
            let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
            crate::services::content::curseforge::list_curseforge_project_versions(
                api_key.as_deref(),
                &project_id,
            )
            .await
        }
        "ftb" => {
            crate::services::content::extra_providers::list_ftb_project_versions(&project_id).await
        }
        "technic" => {
            crate::services::content::extra_providers::list_technic_project_versions(&project_id)
                .await
        }
        "atlauncher" => {
            crate::services::content::extra_providers::list_atlauncher_project_versions(&project_id)
                .await
        }
        _ => crate::services::content::modrinth::list_project_versions(&project_id).await,
    }
}

#[tauri::command]
async fn install_content_item(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
    item: ContentItem,
) -> AppResult<InstalledModFile> {
    Box::pin(async move {
        let mut instance = state.get_instance(&instance_id)?;
        let (data_root, concurrency, cf_api_key) = {
            let settings = state.settings.lock().unwrap();
            (
                PathBuf::from(&settings.data_root),
                settings.concurrent_downloads.clamp(1, 64),
                settings.curseforge_api_key.clone(),
            )
        };

        let src = item.source.trim().to_ascii_lowercase();
        let installed = match src.as_str() {
            "curseforge" => {
                crate::services::content::curseforge::install_curseforge_item(
                    Some(&app),
                    cf_api_key.as_deref(),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?
            }
            "ftb" => {
                crate::services::content::extra_providers::install_ftb_modpack(
                    Some(&app),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?
            }
            "technic" => {
                crate::services::content::extra_providers::install_technic_modpack(
                    Some(&app),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?
            }
            "atlauncher" => {
                return Err(AppError::from(
                    "ATLauncher public API does not expose direct modpack file manifests for third-party launchers. Please download the pack via ATLauncher or import its .mrpack/ZIP archive.",
                ));
            }
            _ => {
                crate::services::content::modrinth::install_modrinth_item(
                    Some(&app),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?
            }
        };

        let mods_dir = data_root.join("instances").join(&instance_id).join(".minecraft").join("mods");
        if mods_dir.is_dir() {
            let _ = crate::services::minecraft::mod_scanner::dedupe_duplicate_mod_jars(&mods_dir);
        }

        if item.project_type.eq_ignore_ascii_case("modpack") {
            if item.icon_url.as_ref().is_some_and(|u| !u.trim().is_empty()) {
                instance.icon = item.icon_url.clone();
            }
            {
                let mut instances = state.instances.lock().unwrap();
                if let Some(existing) = instances.iter_mut().find(|i| i.id == instance_id) {
                    *existing = instance;
                }
            }
            state.save_all()?;
        }

        Ok(installed)
    })
    .await
}

#[tauri::command]
async fn install_modpack_as_instance(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    item: ContentItem,
    target_instance_id: Option<String>,
    preferred_mc_version: Option<String>,
    preferred_loader: Option<ModLoaderType>,
) -> AppResult<InstanceConfig> {
    Box::pin(async move {
        let (data_root, concurrency, default_ram, default_jvm, cf_api_key) = {
            let settings = state.settings.lock().unwrap();
            (
                PathBuf::from(&settings.data_root),
                settings.concurrent_downloads.clamp(1, 64),
                settings.default_ram_mb.max(512),
                settings.default_jvm_preset.clone(),
                settings.curseforge_api_key.clone(),
            )
        };

        let is_curseforge = item.source.trim().eq_ignore_ascii_case("CurseForge");

        if let Some(existing_id) = target_instance_id
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
        {
            let mut instance = state.get_instance(&existing_id)?;
            if is_curseforge {
                crate::services::content::curseforge::install_curseforge_item(
                    Some(&app),
                    cf_api_key.as_deref(),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?;
            } else {
                crate::services::content::modrinth::install_modrinth_item(
                    Some(&app),
                    &data_root,
                    &mut instance,
                    &item,
                    concurrency,
                )
                .await?;
            }

            if item.icon_url.as_ref().is_some_and(|u| !u.trim().is_empty()) {
                instance.icon = item.icon_url.clone();
            }

            {
                let mut instances = state.instances.lock().unwrap();
                if let Some(existing) = instances.iter_mut().find(|i| i.id == existing_id) {
                    *existing = instance.clone();
                }
            }
            state.save_all()?;
            return Ok(instance);
        }

        let final_name = if item.title.trim().is_empty() {
            item.slug.clone()
        } else {
            item.title.trim().to_string()
        };

        let slug: String = final_name
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let suffix = &uuid::Uuid::new_v4().simple().to_string()[..6];
        let id = if slug.is_empty() {
            format!("modpack-{}", suffix)
        } else {
            format!("{}-{}", slug, suffix)
        };

        let inst_dir = data_root.join("instances").join(&id);
        let mc_dir = inst_dir.join(".minecraft");
        for sub in ["mods", "saves", "resourcepacks", "shaderpacks", "screenshots"] {
            std::fs::create_dir_all(mc_dir.join(sub))?;
        }
        std::fs::create_dir_all(inst_dir.join("backups"))?;

        let initial_mc = preferred_mc_version
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_default();

        let initial_loader = preferred_loader.clone().unwrap_or(ModLoaderType::Vanilla);

        let mut new_instance = InstanceConfig {
            id,
            name: final_name,
            mc_version: initial_mc.clone(),
            loader: initial_loader,
            loader_version: None,
            icon: item.icon_url.clone(),
            java_path: None,
            ram_mb: default_ram,
            jvm_preset: default_jvm,
            custom_jvm_args: Vec::new(),
            resolution_width: 1280,
            resolution_height: 720,
            last_played: None,
            play_time_seconds: 0,
            created_at: chrono::Utc::now().to_rfc3339(),
            perf_config: InstancePerfConfig::default(),
            enable_aetherium_mod: false,
        };

        let filter_mc = (!initial_mc.is_empty()).then_some(initial_mc.as_str());
        let install_res = if is_curseforge {
            crate::services::content::curseforge::install_curseforge_item_with_filter(
                Some(&app),
                cf_api_key.as_deref(),
                &data_root,
                &mut new_instance,
                &item,
                concurrency,
                filter_mc,
                preferred_loader.as_ref(),
            )
            .await
        } else {
            crate::services::content::modrinth::install_modrinth_item_with_filter(
                Some(&app),
                &data_root,
                &mut new_instance,
                &item,
                concurrency,
                filter_mc,
                preferred_loader.as_ref(),
            )
            .await
        };

        if let Err(err) = install_res {
            let _ = std::fs::remove_dir_all(&inst_dir);
            return Err(err);
        }

        let mods_dir = inst_dir.join(".minecraft").join("mods");
        if mods_dir.is_dir() {
            let _ = crate::services::minecraft::mod_scanner::dedupe_duplicate_mod_jars(&mods_dir);
        }

        {
            let mut instances = state.instances.lock().unwrap();
            instances.insert(0, new_instance.clone());
        }
        state.save_all()?;
        Ok(new_instance)
    })
    .await
}

#[tauri::command]
async fn list_installed_mods(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<InstalledModFile>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::list_installed_mods(&inst_dir)
}

#[tauri::command]
async fn toggle_mod_file(
    state: State<'_, AppState>,
    instance_id: String,
    file_name: String,
) -> AppResult<InstalledModFile> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::toggle_mod_file(&inst_dir, &file_name)
}

#[tauri::command]
async fn set_mod_files_enabled(
    state: State<'_, AppState>,
    instance_id: String,
    file_names: Vec<String>,
    enabled: bool,
) -> AppResult<Vec<InstalledModFile>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::set_mod_files_enabled(&inst_dir, &file_names, enabled)
}

#[tauri::command]
async fn delete_mod_files_batch(
    state: State<'_, AppState>,
    instance_id: String,
    file_names: Vec<String>,
) -> AppResult<Vec<InstalledModFile>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::delete_mod_files_batch(&inst_dir, &file_names)
}

#[tauri::command]
async fn check_instance_updates(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<InstalledModFile>> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modrinth::check_modrinth_updates(
        &inst_dir,
        &instance.mc_version,
        &instance.loader,
    )
    .await
}

#[tauri::command]
async fn update_instance_mods(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
    file_names: Vec<String>,
) -> AppResult<Vec<InstalledModFile>> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    let concurrency = state
        .settings
        .lock()
        .unwrap()
        .concurrent_downloads
        .clamp(1, 64);
    crate::services::content::modrinth::update_selected_mods(
        Some(&app),
        &inst_dir,
        &instance.mc_version,
        &instance.loader,
        &file_names,
        concurrency,
    )
    .await
}

#[tauri::command]
async fn import_mrpack_as_instance(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    file_name: String,
    mrpack_path: String,
) -> AppResult<InstanceConfig> {
    Box::pin(async move {
        let (data_root, concurrency, default_ram, default_jvm) = {
            let settings = state.settings.lock().unwrap();
            (
                PathBuf::from(&settings.data_root),
                settings.concurrent_downloads.clamp(1, 64),
                settings.default_ram_mb.max(512),
                settings.default_jvm_preset.clone(),
            )
        };

        let base_name = std::path::Path::new(&file_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Imported Modpack")
            .to_string();
        let slug: String = base_name
            .to_lowercase()
            .chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
            .collect::<String>()
            .trim_matches('-')
            .to_string();
        let suffix = &uuid::Uuid::new_v4().simple().to_string()[..6];
        let id = if slug.is_empty() {
            format!("imported-{}", suffix)
        } else {
            format!("{}-{}", slug, suffix)
        };

        let inst_dir = data_root.join("instances").join(&id);
        let mc_dir = inst_dir.join(".minecraft");
        for sub in ["mods", "saves", "resourcepacks", "shaderpacks", "screenshots"] {
            std::fs::create_dir_all(mc_dir.join(sub))?;
        }
        std::fs::create_dir_all(inst_dir.join("backups"))?;

        let mut new_instance = InstanceConfig {
            id: id.clone(),
            name: base_name,
            mc_version: String::new(),
            loader: ModLoaderType::Vanilla,
            loader_version: None,
            icon: None,
            java_path: None,
            ram_mb: default_ram,
            jvm_preset: default_jvm,
            custom_jvm_args: Vec::new(),
            resolution_width: 1280,
            resolution_height: 720,
            last_played: None,
            play_time_seconds: 0,
            created_at: chrono::Utc::now().to_rfc3339(),
            perf_config: InstancePerfConfig::default(),
            enable_aetherium_mod: false,
        };

        let candidate_path = PathBuf::from(&mrpack_path);
        let (resolved_path, temp_cleanup) = if candidate_path.is_file() {
            let ext_ok = candidate_path
                .extension()
                .and_then(|s| s.to_str())
                .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "mrpack" | "zip"))
                .unwrap_or(false);
            if !ext_ok {
                let _ = std::fs::remove_dir_all(&inst_dir);
                return Err(AppError::from(
                    "Modpack import file must have a .mrpack or .zip extension",
                ));
            }
            (candidate_path, None)
        } else {
            let b64_part = if let Some(idx) = mrpack_path.find("base64,") {
                &mrpack_path[idx + 7..]
            } else {
                mrpack_path.as_str()
            };
            let compact: String = b64_part.chars().filter(|c| !c.is_whitespace()).collect();
            if compact.len() > 256 * 1024 * 1024 {
                let _ = std::fs::remove_dir_all(&inst_dir);
                return Err(AppError::from("MRPACK base64 payload exceeds 256 MB safety limit"));
            }
            let bytes = match STANDARD.decode(compact) {
                Ok(b) => b,
                Err(_) => {
                    let _ = std::fs::remove_dir_all(&inst_dir);
                    return Err(AppError::from("MRPACK file not found or invalid base64 archive"));
                }
            };
            let tmp_dir = data_root.join("shared").join("tools");
            std::fs::create_dir_all(&tmp_dir)?;
            let tmp_file = tmp_dir.join(format!("import_{}.mrpack", uuid::Uuid::new_v4().simple()));
            std::fs::write(&tmp_file, &bytes)?;
            (tmp_file.clone(), Some(tmp_file))
        };

        let result = crate::services::content::modpack::import_mrpack(
            Some(&app),
            &data_root,
            &mut new_instance,
            &resolved_path,
            concurrency,
        )
        .await;

        if let Some(tmp) = temp_cleanup {
            let _ = std::fs::remove_file(tmp);
        }

        let updated = match result {
            Ok(inst) => inst,
            Err(err) => {
                let _ = std::fs::remove_dir_all(&inst_dir);
                return Err(err);
            }
        };

        {
            let mut instances = state.instances.lock().unwrap();
            instances.insert(0, updated.clone());
        }
        state.save_all()?;
        Ok(updated)
    })
    .await
}

#[tauri::command]
async fn import_mrpack(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
    mrpack_path: String,
) -> AppResult<InstanceConfig> {
    Box::pin(async move {
        let mut instance = state.get_instance(&instance_id)?;
        let (data_root, concurrency) = {
            let settings = state.settings.lock().unwrap();
            (
                PathBuf::from(&settings.data_root),
                settings.concurrent_downloads.clamp(1, 64),
            )
        };

        let candidate_path = PathBuf::from(&mrpack_path);
        let (resolved_path, temp_cleanup) = if candidate_path.is_file() {
            let ext_ok = candidate_path
                .extension()
                .and_then(|s| s.to_str())
                .map(|ext| matches!(ext.to_ascii_lowercase().as_str(), "mrpack" | "zip"))
                .unwrap_or(false);
            if !ext_ok {
                return Err(AppError::from(
                    "Modpack import file must have a .mrpack or .zip extension",
                ));
            }
            (candidate_path, None)
        } else {
            let b64_part = if let Some(idx) = mrpack_path.find("base64,") {
                &mrpack_path[idx + 7..]
            } else {
                mrpack_path.as_str()
            };
            let compact: String = b64_part.chars().filter(|c| !c.is_whitespace()).collect();
            if compact.len() > 256 * 1024 * 1024 {
                return Err(AppError::from("MRPACK base64 payload exceeds 256 MB safety limit"));
            }
            let bytes = STANDARD
                .decode(compact)
                .map_err(|_| AppError::from("MRPACK file not found or invalid base64 archive"))?;
            let tmp_dir = data_root.join("shared").join("tools");
            std::fs::create_dir_all(&tmp_dir)?;
            let tmp_file = tmp_dir.join(format!("import_{}.mrpack", uuid::Uuid::new_v4().simple()));
            std::fs::write(&tmp_file, &bytes)?;
            (tmp_file.clone(), Some(tmp_file))
        };

        let result = crate::services::content::modpack::import_mrpack(
            Some(&app),
            &data_root,
            &mut instance,
            &resolved_path,
            concurrency,
        )
        .await;

        if let Some(tmp) = temp_cleanup {
            let _ = std::fs::remove_file(tmp);
        }

        let updated = result?;
        {
            let mut instances = state.instances.lock().unwrap();
            if let Some(existing) = instances.iter_mut().find(|i| i.id == instance_id) {
                *existing = updated.clone();
            }
        }
        state.save_all()?;
        Ok(updated)
    })
    .await
}

#[tauri::command]
async fn list_instance_worlds(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<WorldInfo>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::worlds::list_worlds(&inst_dir)
}

#[tauri::command]
async fn backup_instance_world(
    state: State<'_, AppState>,
    instance_id: String,
    world_folder: String,
) -> AppResult<String> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::worlds::backup_world(&inst_dir, &world_folder)
}

#[tauri::command]
async fn list_instance_screenshots(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<ScreenshotInfo>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::screenshots::list_screenshots(&inst_dir)
}

#[tauri::command]
async fn list_instance_servers(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<ServerEntry>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::servers::list_servers(&inst_dir)
}

#[tauri::command]
async fn ping_mc_server(address: String) -> AppResult<ServerEntry> {
    crate::services::instance_io::servers::ping_server(&address).await
}

#[tauri::command]
async fn ping_servers_batch(
    addresses: Vec<String>,
    force_refresh: Option<bool>,
) -> AppResult<Vec<ServerEntry>> {
    Ok(
        crate::services::instance_io::servers::ping_servers_batch_with_options(
            addresses,
            force_refresh.unwrap_or(false),
        )
        .await,
    )
}

#[tauri::command]
async fn save_instance_servers(
    state: State<'_, AppState>,
    instance_id: String,
    servers: Vec<ServerEntry>,
) -> AppResult<()> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::servers::save_servers(&inst_dir, &servers)
}

#[tauri::command]
async fn list_world_backups(
    state: State<'_, AppState>,
    instance_id: String,
    world_folder: Option<String>,
) -> AppResult<Vec<WorldBackupInfo>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::worlds::list_world_backups(&inst_dir, world_folder.as_deref())
}

#[tauri::command]
async fn restore_instance_world(
    state: State<'_, AppState>,
    instance_id: String,
    backup_file_name: String,
) -> AppResult<()> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::worlds::restore_world_backup_by_name(&inst_dir, &backup_file_name)
}

#[tauri::command]
async fn get_companion_mod_status(
    state: State<'_, AppState>,
    mc_version: String,
    loader: ModLoaderType,
) -> AppResult<serde_json::Value> {
    let supported = crate::services::minecraft::companion::is_companion_supported(&loader, &mc_version);
    let data_root = state.data_root();
    let jar_available = supported
        && crate::services::minecraft::companion::resolve_companion_jar_path(None, &data_root, &mc_version).is_some();
    Ok(serde_json::json!({
        "supported": supported,
        "jar_available": jar_available,
        "mc_version": mc_version,
    }))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn update_instance(
    state: State<'_, AppState>,
    instance_id: String,
    name: Option<String>,
    ram_mb: Option<u32>,
    jvm_preset: Option<JvmPreset>,
    loader: Option<ModLoaderType>,
    loader_version: Option<String>,
    java_path: Option<String>,
    custom_jvm_args: Option<Vec<String>>,
    resolution_width: Option<u32>,
    resolution_height: Option<u32>,
    auto_tune_options_on_launch: Option<bool>,
    enable_aetherium_mod: Option<bool>,
    icon: Option<String>,
) -> AppResult<InstanceConfig> {
    let updated = {
        let mut instances = state.instances.lock().unwrap();
        let target = instances
            .iter_mut()
            .find(|i| i.id == instance_id)
            .ok_or_else(|| AppError::from(format!("Instance '{}' not found", instance_id)))?;
        if let Some(n) = name.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
            target.name = n;
        }
        if let Some(ram) = ram_mb {
            target.ram_mb = ram.max(512);
        }
        if let Some(preset) = jvm_preset {
            target.jvm_preset = preset;
        }
        if let Some(ldr) = loader {
            target.loader = ldr;
            if matches!(target.loader, ModLoaderType::Vanilla) {
                target.loader_version = None;
            }
        }
        if let Some(lv) = loader_version {
            target.loader_version = if matches!(target.loader, ModLoaderType::Vanilla) || lv.trim().is_empty() {
                None
            } else {
                Some(lv.trim().to_string())
            };
        }
        if let Some(jp) = java_path {
            target.java_path = if jp.trim().is_empty() { None } else { Some(jp.trim().to_string()) };
        }
        if let Some(args) = custom_jvm_args {
            target.custom_jvm_args = args;
        }
        if let Some(w) = resolution_width {
            target.resolution_width = w.max(640);
        }
        if let Some(h) = resolution_height {
            target.resolution_height = h.max(480);
        }
        if let Some(auto_opts) = auto_tune_options_on_launch {
            target.perf_config.auto_tune_options_on_launch = auto_opts;
        }
        if let Some(en) = enable_aetherium_mod {
            target.enable_aetherium_mod = en;
        }
        if let Some(ic) = icon {
            target.icon = if ic.trim().is_empty() {
                None
            } else {
                Some(ic.trim().to_string())
            };
        }
        target.clone()
    };
    state.save_all()?;
    Ok(updated)
}

fn copy_dir_recursive_sync(src: &std::path::Path, dst: &std::path::Path) -> AppResult<()> {
    std::fs::create_dir_all(dst)?;
    for entry in std::fs::read_dir(src)? {
        let entry = entry?;
        if entry.file_type()?.is_symlink() {
            continue;
        }
        let p = entry.path();
        let out = dst.join(entry.file_name());
        if p.is_dir() {
            copy_dir_recursive_sync(&p, &out)?;
        } else if p.is_file() {
            std::fs::copy(&p, &out)?;
        }
    }
    Ok(())
}

#[tauri::command]
async fn duplicate_instance(
    state: State<'_, AppState>,
    instance_id: String,
    new_name: Option<String>,
) -> AppResult<InstanceConfig> {
    let source = state.get_instance(&instance_id)?;
    let suffix = &uuid::Uuid::new_v4().simple().to_string()[..6];
    let final_name = new_name
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("{} (Copy)", source.name));
    let raw_prefix: String = source.id.chars().take(40).collect();
    let trimmed_prefix = raw_prefix.trim_end_matches('-');
    let new_id = if trimmed_prefix.is_empty() {
        format!("instance-{}", suffix)
    } else {
        format!("{}-{}", trimmed_prefix, suffix)
    };

    let src_dir = instance_dir_for(&state, &source.id)?;
    let dst_dir = instance_dir_for(&state, &new_id)?;
    if src_dir.is_dir() {
        copy_dir_recursive_sync(&src_dir, &dst_dir)?;
    } else {
        std::fs::create_dir_all(dst_dir.join(".minecraft"))?;
    }

    let cloned = InstanceConfig {
        id: new_id,
        name: final_name,
        mc_version: source.mc_version,
        loader: source.loader,
        loader_version: source.loader_version,
        icon: source.icon,
        java_path: source.java_path,
        ram_mb: source.ram_mb,
        jvm_preset: source.jvm_preset,
        custom_jvm_args: source.custom_jvm_args,
        resolution_width: source.resolution_width,
        resolution_height: source.resolution_height,
        last_played: None,
        play_time_seconds: 0,
        created_at: chrono::Utc::now().to_rfc3339(),
        perf_config: source.perf_config,
        enable_aetherium_mod: source.enable_aetherium_mod,
    };

    {
        let mut instances = state.instances.lock().unwrap();
        instances.insert(0, cloned.clone());
    }
    state.save_all()?;
    Ok(cloned)
}

#[tauri::command]
async fn export_instance_mrpack(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<String> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    let export_dir = state.data_root().join("exports");
    let raw_safe: String = instance
        .name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let safe_name = if raw_safe.trim_matches('_').is_empty() {
        "exported_modpack".to_string()
    } else {
        raw_safe
    };
    let out_path = export_dir.join(format!("{}.mrpack", safe_name));
    crate::services::content::modpack::export_instance_mrpack(&inst_dir, &instance, &out_path)
}

#[tauri::command]
async fn stop_running_instance(state: State<'_, AppState>, pid: u32) -> AppResult<()> {
    let is_tracked = state.active_game_pids.lock().unwrap().contains(&pid);
    if !is_tracked {
        return Err(AppError::from(format!(
            "Refusing to terminate PID {}: process was not launched by Aetherium Launcher",
            pid
        )));
    }
    let res = crate::services::minecraft::telemetry::stop_process_by_pid(pid);
    if res.is_ok() {
        state.active_game_pids.lock().unwrap().remove(&pid);
    }
    res
}

#[tauri::command]
async fn get_process_telemetry(pid: u32) -> AppResult<ProcessTelemetry> {
    Ok(crate::services::minecraft::telemetry::get_process_telemetry(pid))
}

#[tauri::command]
async fn record_instance_playtime(
    state: State<'_, AppState>,
    instance_id: String,
    elapsed_seconds: u64,
    account_uuid: Option<String>,
) -> AppResult<u64> {
    let total = {
        let mut instances = state.instances.lock().unwrap();
        let target = instances
            .iter_mut()
            .find(|i| i.id == instance_id)
            .ok_or_else(|| AppError::from(format!("Instance '{}' not found", instance_id)))?;
        target.play_time_seconds = target.play_time_seconds.saturating_add(elapsed_seconds);
        target.play_time_seconds
    };

    if elapsed_seconds > 0 {
        let active_acc = state.get_active_account();
        let acct_key = if let Some(u) = account_uuid.as_deref().filter(|s| !s.trim().is_empty()) {
            services::player_stats::normalize_account_activity_key(Some(u), None)
        } else {
            services::player_stats::normalize_account_activity_key(
                active_acc.as_ref().map(|a| a.uuid.as_str()),
                active_acc.as_ref().map(|a| a.username.as_str()),
            )
        };
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let mut activity_map = state.account_activity.lock().unwrap();
        let entry = activity_map.entry(acct_key).or_default();
        *entry.daily_seconds.entry(today).or_insert(0) += elapsed_seconds;
        entry.total_play_time_seconds = entry
            .total_play_time_seconds
            .saturating_add(elapsed_seconds);
        *entry.instance_play_seconds.entry(instance_id).or_insert(0) += elapsed_seconds;
    }

    state.save_all()?;
    Ok(total)
}

#[tauri::command]
async fn scan_instance_mods(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<ModScanReport> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::minecraft::mod_scanner::scan_instance_mods(&inst_dir, &instance.loader)
}

#[tauri::command]
async fn install_performance_preset(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<InstalledModFile>> {
    let instance = state.get_instance(&instance_id)?;
    let (data_root, concurrency) = {
        let s = state.settings.lock().unwrap();
        (PathBuf::from(&s.data_root), s.concurrent_downloads.clamp(1, 64))
    };
    crate::services::content::modrinth::install_performance_preset(&data_root, &instance, concurrency)
        .await
}

#[tauri::command]
async fn list_installed_packs(
    state: State<'_, AppState>,
    instance_id: String,
    pack_type: String,
) -> AppResult<Vec<InstalledModFile>> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::list_installed_packs(&inst_dir, &pack_type)
}

#[tauri::command]
async fn toggle_pack_file(
    state: State<'_, AppState>,
    instance_id: String,
    pack_type: String,
    file_name: String,
) -> AppResult<InstalledModFile> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::toggle_pack_file(&inst_dir, &pack_type, &file_name)
}

#[tauri::command]
async fn delete_instance_content_file(
    state: State<'_, AppState>,
    instance_id: String,
    pack_type: String,
    file_name: String,
) -> AppResult<()> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::content::modpack::delete_instance_content_file(&inst_dir, &pack_type, &file_name)
}

#[tauri::command]
async fn open_instance_folder(
    state: State<'_, AppState>,
    instance_id: String,
    subpath: Option<String>,
) -> AppResult<()> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    let target = match subpath.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        Some("backups") => inst_dir.join("backups"),
        Some("exports") => state.data_root().join("exports"),
        Some(sub) => {
            let clean_rel = sanitize_relative_subpath(sub)?;
            inst_dir.join(".minecraft").join(clean_rel)
        }
        None => inst_dir,
    };
    std::fs::create_dir_all(&target)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&target)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open Explorer: {}", e)))?;
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open").arg(&target).spawn()?;
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open").arg(&target).spawn()?;
    }
    Ok(())
}

#[tauri::command]
async fn read_instance_options(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<MinecraftOptionsSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::options::read_instance_options(&inst_dir)
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn write_instance_options(
    state: State<'_, AppState>,
    instance_id: String,
    fov: f32,
    gamma: f32,
    render_distance: u32,
    simulation_distance: u32,
    max_fps: u32,
    gui_scale: u32,
    vsync: bool,
    master_volume: f32,
) -> AppResult<MinecraftOptionsSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::options::write_instance_options(
        &inst_dir,
        fov,
        gamma,
        render_distance,
        simulation_distance,
        max_fps,
        gui_scale,
        vsync,
        master_volume,
    )
}

#[tauri::command]
async fn write_instance_options_entries(
    state: State<'_, AppState>,
    instance_id: String,
    entries: std::collections::BTreeMap<String, String>,
) -> AppResult<MinecraftOptionsSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::options::write_instance_options_entries(&inst_dir, entries)
}

#[tauri::command]
async fn copy_instance_keybinds(
    state: State<'_, AppState>,
    source_instance_id: String,
    target_instance_id: String,
) -> AppResult<usize> {
    let src_dir = instance_dir_for(&state, &source_instance_id)?;
    let dst_dir = instance_dir_for(&state, &target_instance_id)?;
    crate::services::instance_io::options::copy_instance_keybinds(&src_dir, &dst_dir)
}

#[tauri::command]
async fn open_external_url(url: String) -> AppResult<()> {
    let validated = validate_external_http_url(&url)?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", &validated])
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open browser URL: {}", e)))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(&validated)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open browser URL: {}", e)))?;
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(&validated)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open browser URL: {}", e)))?;
    }

    Ok(())
}

#[tauri::command]
async fn window_minimize(window: tauri::Window) -> AppResult<()> {
    window
        .minimize()
        .map_err(|e| AppError::from(format!("Failed to minimize window: {}", e)))
}

#[tauri::command]
async fn window_toggle_maximize(window: tauri::Window) -> AppResult<bool> {
    let is_max = window
        .is_maximized()
        .map_err(|e| AppError::from(format!("Failed to check window maximize state: {}", e)))?;
    if is_max {
        window
            .unmaximize()
            .map_err(|e| AppError::from(format!("Failed to unmaximize window: {}", e)))?;
        Ok(false)
    } else {
        window
            .maximize()
            .map_err(|e| AppError::from(format!("Failed to maximize window: {}", e)))?;
        Ok(true)
    }
}

#[tauri::command]
async fn window_close(window: tauri::Window) -> AppResult<()> {
    window
        .close()
        .map_err(|e| AppError::from(format!("Failed to close window: {}", e)))
}

#[tauri::command]
async fn check_launcher_update(
    state: State<'_, AppState>,
    repo: Option<String>,
    preferred_kind: Option<String>,
) -> AppResult<UpdateCheckResult> {
    let current_version = env!("CARGO_PKG_VERSION");
    let (target_repo, target_kind) = {
        let settings = state.settings.lock().unwrap();
        (
            repo.unwrap_or_else(|| settings.update_repo.clone()),
            preferred_kind.unwrap_or_else(|| settings.preferred_installer_type.clone()),
        )
    };

    check_github_release_update(current_version, &target_repo, &target_kind).await
}

#[tauri::command]
async fn install_launcher_update(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    download_url: String,
    file_name: String,
    kind: String,
    relaunch: Option<bool>,
) -> AppResult<String> {
    let (repo, preferred_kind) = {
        let s = state.settings.lock().unwrap();
        (s.update_repo.clone(), s.preferred_installer_type.clone())
    };
    let latest = check_github_release_update(env!("CARGO_PKG_VERSION"), &repo, &preferred_kind)
        .await
        .ok();
    let expected_sha256 = latest.as_ref().and_then(|res| {
        res.assets
            .iter()
            .find(|a| a.name.eq_ignore_ascii_case(&file_name) && a.download_url == download_url)
            .and_then(|a| a.sha256.clone())
    });
    download_and_apply_update(
        &app,
        &download_url,
        &file_name,
        &kind,
        relaunch.unwrap_or(true),
        Some(&repo),
        expected_sha256.as_deref(),
    )
    .await
}

#[tauri::command]
async fn get_hardware_profile(
    state: State<'_, AppState>,
    force_refresh: Option<bool>,
) -> AppResult<HardwareProfile> {
    if !force_refresh.unwrap_or(false) {
        if let Some(cached) = state.hardware_profile.lock().unwrap().clone() {
            return Ok(cached);
        }
    }
    let profile = tokio::task::spawn_blocking(crate::services::system::hardware::detect_hardware_profile)
        .await
        .map_err(|e| AppError::from(format!("Hardware detection task failed: {}", e)))?;
    *state.hardware_profile.lock().unwrap() = Some(profile.clone());
    Ok(profile)
}

#[tauri::command]
async fn compute_auto_tune(
    state: State<'_, AppState>,
    instance_id: Option<String>,
    preset: PerfPresetId,
) -> AppResult<AutoTuneRecommendation> {
    let cached = { state.hardware_profile.lock().unwrap().clone() };
    let profile = match cached {
        Some(p) => p,
        None => {
            let detected =
                tokio::task::spawn_blocking(crate::services::system::hardware::detect_hardware_profile)
                    .await
                    .map_err(|e| AppError::from(format!("Hardware detection failed: {}", e)))?;
            *state.hardware_profile.lock().unwrap() = Some(detected.clone());
            detected
        }
    };

    let (mc_version, mod_count) = if let Some(ref id) = instance_id {
        if let Ok(inst) = state.get_instance(id) {
            let inst_dir = instance_dir_for(&state, id)?;
            let mods = crate::services::content::modpack::list_installed_mods(&inst_dir)
                .unwrap_or_default();
            (inst.mc_version, mods.iter().filter(|m| m.enabled).count())
        } else {
            ("1.21.4".to_string(), 0)
        }
    } else {
        ("1.21.4".to_string(), 0)
    };

    Ok(crate::services::system::hardware::compute_auto_tune(
        &profile,
        preset,
        &mc_version,
        mod_count,
    ))
}

#[tauri::command]
async fn apply_perf_preset_to_instance(
    state: State<'_, AppState>,
    instance_id: String,
    preset: PerfPresetId,
    apply_options_txt: Option<bool>,
) -> AppResult<InstanceConfig> {
    let rec = compute_auto_tune(state.clone(), Some(instance_id.clone()), preset).await?;

    let updated = {
        let mut instances = state.instances.lock().unwrap();
        let target = instances
            .iter_mut()
            .find(|i| i.id == instance_id)
            .ok_or_else(|| AppError::from(format!("Instance '{}' not found", instance_id)))?;
        target.ram_mb = rec.recommended_ram_mb;
        target.jvm_preset = rec.recommended_jvm_preset.clone();
        target.perf_config.perf_preset = Some(preset);
        target.perf_config.safe_fallback_pending = false;
        target.perf_config.last_fallback_reason = None;
        target.clone()
    };

    if apply_options_txt.unwrap_or(true) {
        let inst_dir = instance_dir_for(&state, &instance_id)?;
        let _ = crate::services::instance_io::options::apply_options_fps_preset(
            &inst_dir,
            &updated.mc_version,
            preset,
        );
    }

    {
        let mut settings = state.settings.lock().unwrap();
        settings.os_boost.prefer_discrete_gpu = rec.recommended_prefer_dgpu;
        settings.os_boost.process_priority = rec.recommended_priority;
        settings.os_boost.pin_p_cores = rec.recommended_pin_p_cores;
    }

    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn apply_instance_options_preset(
    state: State<'_, AppState>,
    instance_id: String,
    preset: PerfPresetId,
) -> AppResult<MinecraftOptionsSummary> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::options::apply_options_fps_preset(
        &inst_dir,
        &instance.mc_version,
        preset,
    )
}

#[tauri::command]
async fn restore_instance_options_backup(
    state: State<'_, AppState>,
    instance_id: String,
    target: Option<String>,
) -> AppResult<MinecraftOptionsSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    crate::services::instance_io::options::restore_instance_options(
        &inst_dir,
        target.as_deref().unwrap_or("original"),
    )
}

#[tauri::command]
async fn get_os_boost_status(state: State<'_, AppState>) -> AppResult<OsBoostStatus> {
    let data_root = state.data_root();
    Ok(crate::services::system::os_boost::get_os_boost_status(&data_root))
}

#[tauri::command]
async fn restore_os_gpu_preferences(state: State<'_, AppState>) -> AppResult<usize> {
    let data_root = state.data_root();
    let _ = crate::services::system::os_boost::restore_power_plan(&data_root);
    crate::services::system::os_boost::restore_gpu_preferences(&data_root)
}

#[tauri::command]
async fn get_instance_perf_metrics(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<PerfComparisonSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    Ok(crate::services::minecraft::perf_metrics::compute_perf_comparison(&inst_dir))
}

#[tauri::command]
async fn clear_safe_fallback(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<InstanceConfig> {
    let updated = {
        let mut instances = state.instances.lock().unwrap();
        let target = instances
            .iter_mut()
            .find(|i| i.id == instance_id)
            .ok_or_else(|| AppError::from(format!("Instance '{}' not found", instance_id)))?;
        target.perf_config.safe_fallback_pending = false;
        target.perf_config.last_fallback_reason = None;
        target.clone()
    };
    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn scan_instance_translatables(
    state: State<'_, AppState>,
    instance_id: String,
    options: Option<services::translator::TranslateInstanceOptions>,
) -> AppResult<services::translator::TranslateScanSummary> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    let data_root = state.data_root();
    let opts = options.unwrap_or_default();
    tokio::task::spawn_blocking(move || {
        services::translator::scan_instance_translatables(&inst_dir, &data_root, &opts)
    })
    .await
    .map_err(|e| AppError::from(format!("Translation scan task panicked: {}", e)))?
}

#[tauri::command]
async fn translate_instance_mods(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
    instance_id: String,
    options: Option<services::translator::TranslateInstanceOptions>,
) -> AppResult<services::translator::TranslateInstanceResult> {
    let inst_dir = instance_dir_for(&state, &instance_id)?;
    let data_root = state.data_root();
    let instance = state.get_instance(&instance_id)?;
    let opts = options.unwrap_or_default();
    services::translator::translate_instance_mods(
        &app,
        &instance_id,
        &inst_dir,
        &data_root,
        &instance.mc_version,
        &opts,
    )
    .await
}

#[tauri::command]
async fn clear_translation_cache(state: State<'_, AppState>) -> AppResult<usize> {
    let data_root = state.data_root();
    services::translator::clear_translation_cache(&data_root)
}

#[tauri::command]
async fn pick_hero_background(
    app: tauri::AppHandle,
    state: State<'_, AppState>,
) -> AppResult<Option<LauncherSettings>> {
    #[cfg(target_os = "windows")]
    let picked: Option<PathBuf> = tokio::task::spawn_blocking(|| {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"
Add-Type -AssemblyName System.Windows.Forms
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
$dlg = New-Object System.Windows.Forms.OpenFileDialog
$dlg.Title = 'Chon video hoac anh nen (Hero Background)'
$dlg.Filter = 'Video & Images (*.mp4;*.webm;*.mov;*.mkv;*.png;*.jpg;*.jpeg;*.webp)|*.mp4;*.webm;*.mov;*.mkv;*.png;*.jpg;*.jpeg;*.webp|All Files (*.*)|*.*'
if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    Write-Output $dlg.FileName
}
$owner.Dispose()
"#;
        let output = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-STA", "-Command", script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .ok()?;
        let path_str = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if path_str.is_empty() {
            None
        } else {
            Some(PathBuf::from(path_str))
        }
    })
    .await
    .map_err(|e| AppError::from(format!("Dialog task failed: {}", e)))?;

    #[cfg(not(target_os = "windows"))]
    let picked: Option<PathBuf> = None;

    let Some(src_path) = picked else {
        return Ok(None);
    };
    if !src_path.is_file() {
        return Err(AppError::from("Selected file does not exist"));
    }

    let ext = src_path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let kind = match ext.as_str() {
        "mp4" | "webm" | "mov" | "mkv" => "video",
        "png" | "jpg" | "jpeg" | "webp" => "image",
        _ => {
            return Err(AppError::from(
                "Unsupported file format. Choose mp4, webm, mov, mkv, png, jpg, jpeg, or webp.",
            ))
        }
    };

    let data_root = state.data_root();
    let bg_dir = data_root.join("shared").join("backgrounds");
    std::fs::create_dir_all(&bg_dir)?;

    // Clean up old hero_* files before copying new selection
    if let Ok(entries) = std::fs::read_dir(&bg_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("hero_") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }

    let ts = chrono::Utc::now().timestamp_millis();
    let dest_path = bg_dir.join(format!("hero_{}.{}", ts, ext));
    std::fs::copy(&src_path, &dest_path)?;

    let _ = app.asset_protocol_scope().allow_directory(&data_root, true);
    let _ = app.asset_protocol_scope().allow_directory(&bg_dir, true);

    let updated = {
        let mut settings = state.settings.lock().unwrap();
        settings.hero_background_path = Some(dest_path.to_string_lossy().to_string());
        settings.hero_background_kind = Some(kind.to_string());
        settings.clone()
    };
    state.save_all()?;
    Ok(Some(updated))
}

#[tauri::command]
async fn clear_hero_background(state: State<'_, AppState>) -> AppResult<LauncherSettings> {
    let data_root = state.data_root();
    let bg_dir = data_root.join("shared").join("backgrounds");
    if let Ok(entries) = std::fs::read_dir(&bg_dir) {
        for entry in entries.flatten() {
            let name = entry.file_name().to_string_lossy().to_string();
            if name.starts_with("hero_") {
                let _ = std::fs::remove_file(entry.path());
            }
        }
    }
    let updated = {
        let mut settings = state.settings.lock().unwrap();
        settings.hero_background_path = None;
        settings.hero_background_kind = None;
        settings.clone()
    };
    state.save_all()?;
    Ok(updated)
}

#[tauri::command]
async fn get_player_activity(
    state: State<'_, AppState>,
    account_uuid: Option<String>,
) -> AppResult<services::player_stats::PlayActivitySummary> {
    let active_acc = state.get_active_account();
    let acct_key = if let Some(u) = account_uuid.as_deref().filter(|s| !s.trim().is_empty()) {
        services::player_stats::normalize_account_activity_key(Some(u), None)
    } else {
        services::player_stats::normalize_account_activity_key(
            active_acc.as_ref().map(|a| a.uuid.as_str()),
            active_acc.as_ref().map(|a| a.username.as_str()),
        )
    };
    let activity = state
        .account_activity
        .lock()
        .unwrap()
        .get(&acct_key)
        .cloned()
        .unwrap_or_default();
    let account_count = state.accounts.lock().unwrap().len();
    let fallback_total_play_time_seconds: u64 =
        if account_count <= 1 && activity.total_play_time_seconds == 0 {
            let instances = state.instances.lock().unwrap();
            instances.iter().map(|i| i.play_time_seconds).sum()
        } else {
            0
        };
    let today = chrono::Local::now().date_naive();
    Ok(services::player_stats::compute_account_activity(
        &activity,
        Some(acct_key),
        fallback_total_play_time_seconds,
        today,
    ))
}

#[tauri::command]
async fn get_player_server_stats(
    username: String,
    uuid: Option<String>,
    force_refresh: Option<bool>,
) -> AppResult<services::player_stats::PlayerServerStatsReport> {
    services::player_stats::fetch_player_server_stats(
        &username,
        uuid.as_deref(),
        force_refresh.unwrap_or(false),
    )
    .await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::load_or_init();
    let data_root = app_state.data_root();
    // Auto-recover Windows Power Plan if a previous session exited abnormally.
    let _ = crate::services::system::os_boost::restore_power_plan(&data_root);

    let data_root_for_tray = data_root.clone();
    tauri::Builder::default()
        .manage(app_state)
        .setup(move |app| {
            let _ = app
                .asset_protocol_scope()
                .allow_directory(&data_root_for_tray, true);
            let bg_dir = data_root_for_tray.join("shared").join("backgrounds");
            let _ = app.asset_protocol_scope().allow_directory(&bg_dir, true);
            if let (Ok(show_item), Ok(quit_item)) = (
                MenuItem::with_id(app, "show", "Mở Aetherium Launcher / Show", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Thoát / Quit", true, None::<&str>),
            ) {
                if let Ok(menu) = Menu::with_items(app, &[&show_item, &quit_item]) {
                    let mut builder = TrayIconBuilder::new()
                        .menu(&menu)
                        .tooltip("Aetherium Launcher");
                    if let Some(icon) = app.default_window_icon().cloned() {
                        builder = builder.icon(icon);
                    }
                    let _ = builder
                        .on_menu_event(move |app_handle, event| match event.id.as_ref() {
                            "show" => {
                                let _ = app_handle.emit("launcher-hibernate-state", false);
                                if let Some(win) = app_handle.get_webview_window("main") {
                                    let _ = win.show();
                                    let _ = win.unminimize();
                                    let _ = win.set_focus();
                                }
                            }
                            "quit" => {
                                let dr = app_handle
                                    .try_state::<AppState>()
                                    .map(|s| s.data_root())
                                    .unwrap_or_else(|| data_root_for_tray.clone());
                                let _ = crate::services::system::os_boost::restore_power_plan(&dr);
                                app_handle.exit(0);
                            }
                            _ => {}
                        })
                        .on_tray_icon_event(|tray, event| {
                            if let TrayIconEvent::Click {
                                button: MouseButton::Left,
                                button_state: MouseButtonState::Up,
                                ..
                            } = event
                            {
                                let app_handle = tray.app_handle();
                                let _ = app_handle.emit("launcher-hibernate-state", false);
                                if let Some(win) = app_handle.get_webview_window("main") {
                                    let _ = win.show();
                                    let _ = win.unminimize();
                                    let _ = win.set_focus();
                                }
                            }
                        })
                        .build(app);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            update_settings,
            list_accounts,
            login_microsoft_popup,
            start_microsoft_device_login,
            poll_microsoft_device_login,
            remove_account,
            set_active_account,
            update_account_skin,
            clone_mojang_skin,
            scan_java_installations,
            install_java_runtime,
            preview_jvm_flags,
            list_mc_versions,
            list_loader_versions,
            list_instances,
            create_instance,
            delete_instance,
            launch_instance,
            analyze_latest_crash,
            has_builtin_curseforge_key,
            list_curseforge_categories,
            search_content,
            get_content_project_details,
            list_content_project_versions,
            install_content_item,
            install_modpack_as_instance,
            list_installed_mods,
            toggle_mod_file,
            set_mod_files_enabled,
            delete_mod_files_batch,
            check_instance_updates,
            update_instance_mods,
            import_mrpack,
            import_mrpack_as_instance,
            list_instance_worlds,
            backup_instance_world,
            list_instance_screenshots,
            list_instance_servers,
            ping_mc_server,
            ping_servers_batch,
            save_instance_servers,
            list_world_backups,
            restore_instance_world,
            update_instance,
            duplicate_instance,
            export_instance_mrpack,
            stop_running_instance,
            get_process_telemetry,
            record_instance_playtime,
            scan_instance_mods,
            install_performance_preset,
            list_installed_packs,
            toggle_pack_file,
            delete_instance_content_file,
            open_instance_folder,
            read_instance_options,
            write_instance_options,
            write_instance_options_entries,
            copy_instance_keybinds,
            apply_instance_options_preset,
            restore_instance_options_backup,
            open_external_url,
            window_minimize,
            window_toggle_maximize,
            window_close,
            check_launcher_update,
            install_launcher_update,
            get_hardware_profile,
            compute_auto_tune,
            apply_perf_preset_to_instance,
            get_os_boost_status,
            restore_os_gpu_preferences,
            get_system_media_session,
            control_system_media,
            get_instance_perf_metrics,
            clear_safe_fallback,
            scan_instance_translatables,
            translate_instance_mods,
            clear_translation_cache,
            pick_hero_background,
            clear_hero_background,
            get_player_activity,
            get_player_server_stats,
            get_mojang_cosmetics,
            lookup_mojang_skin,
            apply_mojang_skin,
            reset_mojang_skin,
            set_mojang_cape,
            list_skin_outfits,
            save_skin_outfit,
            delete_skin_outfit,
            search_global_servers,
            get_companion_mod_status,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod security_tests {
    use super::*;

    #[test]
    fn test_validate_single_segment_blocks_traversal_and_separators() {
        assert_eq!(
            validate_single_segment("fabric-1.21.4", "id").unwrap(),
            "fabric-1.21.4"
        );
        for bad in [
            "",
            "   ",
            ".",
            "..",
            "../evil",
            "a/b",
            "a\\b",
            "C:evil",
            "foo\0bar",
            "foo\nbar",
        ] {
            assert!(
                validate_single_segment(bad, "id").is_err(),
                "expected error for {:?}",
                bad
            );
        }
    }

    #[test]
    fn test_sanitize_relative_subpath_blocks_escape() {
        let ok = sanitize_relative_subpath("mods/sodium.jar").unwrap();
        assert_eq!(ok, PathBuf::from("mods").join("sodium.jar"));

        for bad in ["", "../secret", "mods/../../secret", "/etc/passwd", "C:\\foo", "a\0b"] {
            assert!(
                sanitize_relative_subpath(bad).is_err(),
                "expected subpath rejection for {:?}",
                bad
            );
        }
    }

    #[test]
    fn test_validate_external_http_url_allows_only_http_https() {
        assert!(validate_external_http_url("https://modrinth.com/mods").is_ok());
        assert!(validate_external_http_url("http://127.0.0.1:8080/test").is_ok());

        for bad in [
            "",
            "javascript:alert(1)",
            "file:///C:/Windows/System32/calc.exe",
            "cmd://calc",
            "ms-msdt:/id",
            "https://example.com/a\"b",
            "https://example.com/a b",
            "https://example.com/\n",
        ] {
            assert!(
                validate_external_http_url(bad).is_err(),
                "expected URL rejection for {:?}",
                bad
            );
        }
    }

    #[test]
    fn test_validate_data_root_blocks_roots_unc_traversal_and_system_dirs() {
        assert!(validate_data_root(r"D:\Games\AetheriumData").is_ok());

        for bad in [
            "",
            "   ",
            "relative/path",
            r"C:\",
            r"\\evil\share\mc",
            "//evil/share/mc",
            r"D:\Games\..\Windows",
            r"C:\Windows",
            r"C:\Windows\System32",
            r"C:\Program Files\Aetherium",
            "D:\\Games\\Aeth\0rium",
        ] {
            assert!(
                validate_data_root(bad).is_err(),
                "expected data_root rejection for {:?}",
                bad
            );
        }
    }

    #[test]
    fn test_validate_skin_outfit_bounds_and_schemes() {
        let valid = SavedSkinOutfit {
            id: "outfit-1".to_string(),
            name: "PvP Blue".to_string(),
            skin_url: "data:image/png;base64,iVBORw0KGgo=".to_string(),
            variant: SkinVariant::Classic,
            cape_id: None,
            cape_alias: None,
            cape_url: Some("https://textures.minecraft.net/texture/abc".to_string()),
            created_at: "2026-01-01T00:00:00Z".to_string(),
        };
        assert!(validate_skin_outfit(&valid).is_ok());

        let mut bad_id = valid.clone();
        bad_id.id = "".to_string();
        assert!(validate_skin_outfit(&bad_id).is_err());

        let mut bad_scheme = valid.clone();
        bad_scheme.skin_url = "javascript:alert(1)".to_string();
        assert!(validate_skin_outfit(&bad_scheme).is_err());

        let mut bad_file = valid.clone();
        bad_file.cape_url = Some("file:///C:/Windows/win.ini".to_string());
        assert!(validate_skin_outfit(&bad_file).is_err());

        let mut huge = valid;
        huge.skin_url = format!(
            "data:image/png;base64,{}",
            "A".repeat(MAX_OUTFIT_DATA_URL_BYTES + 10)
        );
        assert!(validate_skin_outfit(&huge).is_err());
    }
}
