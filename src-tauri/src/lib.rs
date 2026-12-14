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
use crate::models::account::{AccountProfile, AccountType, DeviceCodeResponse, SkinVariant};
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
use crate::services::mc_tools::PaintingInput;
use crate::services::minecraft::jvm_optimizer::JvmFlagValidationResult;
use crate::services::minecraft::launcher::{LaunchRuntimeOptions, QuickPlayTarget};
use crate::services::minecraft::mod_scanner::ModScanReport;
use crate::services::minecraft::perf_metrics::PerfComparisonSummary;
use crate::services::minecraft::telemetry::ProcessTelemetry;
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

    let norm_uuid = crate::services::auth::offline::normalize_uuid(&acc.uuid);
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
async fn get_settings(state: State<'_, AppState>) -> AppResult<LauncherSettings> {
    Ok(state.settings.lock().unwrap().clone())
}

#[tauri::command]
async fn update_settings(
    state: State<'_, AppState>,
    mut settings: LauncherSettings,
) -> AppResult<LauncherSettings> {
    let bound_port = *state.local_skin_port.lock().unwrap();
    if settings.local_skin_server_port == 0 && bound_port > 0 {
        settings.local_skin_server_port = bound_port;
    }
    settings.update_repo = validate_github_repo(&settings.update_repo)?;
    let prev_root = state.settings.lock().unwrap().data_root.clone();
    if settings.data_root.trim().is_empty() {
        settings.data_root = prev_root.clone();
    } else {
        settings.data_root = settings.data_root.trim().to_string();
    }
    let root_changed = settings.data_root != prev_root;
    let new_root = PathBuf::from(&settings.data_root);
    *state.settings.lock().unwrap() = settings.clone();
    if root_changed {
        state.load_accounts_and_instances_if_present(&new_root);
    }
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
async fn create_offline_account(
    state: State<'_, AppState>,
    username: String,
    skin_variant: SkinVariant,
    local_skin_enabled: bool,
) -> AppResult<AccountProfile> {
    let profile = crate::services::auth::offline::create_offline_profile(
        &username,
        skin_variant,
        local_skin_enabled,
    )?;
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

#[tauri::command]
async fn login_yggdrasil(
    state: State<'_, AppState>,
    provider: AccountType,
    username_or_email: String,
    password: String,
    custom_url: Option<String>,
) -> AppResult<AccountProfile> {
    let profile = crate::services::auth::yggdrasil::authenticate_yggdrasil(
        provider,
        custom_url,
        &username_or_email,
        &password,
    )
    .await?;
    upsert_account(&state, profile).map(|p| p.redacted_for_ipc())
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
            crate::services::auth::local_skin_server::save_custom_skin_base64(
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
                let norm = crate::services::auth::offline::normalize_uuid(&target_snapshot.uuid);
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
            target.local_skin_enabled = true;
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
        crate::services::auth::local_skin_server::clone_skin_from_mojang_username(
            &data_root,
            &mojang_username,
        )
        .await?;

    if let Some(ref skin_b64) = skin_url {
        let _ = crate::services::auth::local_skin_server::save_custom_skin_base64(
            &data_root,
            &target_snapshot.uuid,
            skin_b64,
            false,
        );
    }
    if let Some(ref cape_b64) = cape_url {
        let _ = crate::services::auth::local_skin_server::save_custom_skin_base64(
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
        target.local_skin_enabled = true;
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
            AppError::from("No active account found. Please create or log in to an account first.")
        })?;

        let (data_root, concurrency, ms_client_id, local_skin_port, runtime_opts) = {
            let settings = state.settings.lock().unwrap();
            let port = *state.local_skin_port.lock().unwrap();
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
                if port > 0 {
                    port
                } else {
                    settings.local_skin_server_port
                },
                LaunchRuntimeOptions {
                    os_boost: settings.os_boost.clone(),
                    hibernation_mode: hib_mode,
                    preferred_java_vendor: settings.preferred_java_vendor,
                    p_core_mask,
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
            local_skin_port,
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

fn parse_loader_str_for_modpack(raw: Option<&str>) -> ModLoaderType {
    match raw.map(str::trim).unwrap_or("").to_ascii_lowercase().as_str() {
        "neoforge" => ModLoaderType::NeoForge,
        "forge" => ModLoaderType::Forge,
        "quilt" => ModLoaderType::Quilt,
        "vanilla" => ModLoaderType::Vanilla,
        _ => ModLoaderType::Fabric,
    }
}

#[tauri::command]
async fn get_content_project_details(
    state: State<'_, AppState>,
    project_id: String,
    source: Option<String>,
) -> AppResult<crate::services::content::ContentProjectDetails> {
    if source
        .as_deref()
        .map(|s| s.trim().eq_ignore_ascii_case("CurseForge"))
        .unwrap_or(false)
    {
        let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
        return crate::services::content::curseforge::get_curseforge_project_details(
            api_key.as_deref(),
            &project_id,
        )
        .await;
    }
    crate::services::content::modrinth::get_project_details(&project_id).await
}

#[tauri::command]
async fn list_content_project_versions(
    state: State<'_, AppState>,
    project_id: String,
    source: Option<String>,
) -> AppResult<Vec<crate::services::content::ContentProjectVersion>> {
    if source
        .as_deref()
        .map(|s| s.trim().eq_ignore_ascii_case("CurseForge"))
        .unwrap_or(false)
    {
        let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
        return crate::services::content::curseforge::list_curseforge_project_versions(
            api_key.as_deref(),
            &project_id,
        )
        .await;
    }
    crate::services::content::modrinth::list_project_versions(&project_id).await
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

        let installed = if item.source.trim().eq_ignore_ascii_case("CurseForge") {
            crate::services::content::curseforge::install_curseforge_item(
                Some(&app),
                cf_api_key.as_deref(),
                &data_root,
                &mut instance,
                &item,
                concurrency,
            )
            .await?
        } else {
            crate::services::content::modrinth::install_modrinth_item(
                Some(&app),
                &data_root,
                &mut instance,
                &item,
                concurrency,
            )
            .await?
        };

        if item.project_type.eq_ignore_ascii_case("modpack") {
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
async fn ping_servers_batch(addresses: Vec<String>) -> AppResult<Vec<ServerEntry>> {
    Ok(crate::services::instance_io::servers::ping_servers_batch(addresses).await)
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
async fn mc_tools_generate_avatar(
    skin_base64: String,
    style: String,
    size: u32,
) -> AppResult<String> {
    crate::services::mc_tools::generate_avatar_png_async(&skin_base64, &style, size).await
}

#[tauri::command]
async fn mc_tools_preview_totem(
    skin_base64: String,
    hd_32: bool,
    skin_variant: Option<SkinVariant>,
) -> AppResult<String> {
    let is_slim = matches!(skin_variant, Some(SkinVariant::Slim));
    crate::services::mc_tools::generate_totem_preview_png_async(&skin_base64, hd_32, is_slim).await
}

#[tauri::command]
async fn mc_tools_build_totem_pack(
    state: State<'_, AppState>,
    skin_base64: String,
    pack_name: String,
    pack_format: u32,
    hd_32: bool,
    target_instance_id: Option<String>,
    skin_variant: Option<SkinVariant>,
) -> AppResult<String> {
    let raw_safe: String = pack_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let safe_name = if raw_safe.trim_matches('_').is_empty() {
        "CustomTotem".to_string()
    } else {
        raw_safe
    };
    let out_path = if let Some(inst_id) = target_instance_id.filter(|s| !s.trim().is_empty()) {
        instance_dir_for(&state, &inst_id)?
            .join(".minecraft")
            .join("resourcepacks")
            .join(format!("{}_totem.zip", safe_name))
    } else {
        state
            .data_root()
            .join("exports")
            .join(format!("{}_totem.zip", safe_name))
    };
    let is_slim = matches!(skin_variant, Some(SkinVariant::Slim));
    crate::services::mc_tools::build_custom_totem_pack_async(
        &skin_base64,
        &pack_name,
        pack_format,
        hd_32,
        is_slim,
        &out_path,
    )
    .await
}

#[tauri::command]
async fn mc_tools_convert_pack_format(
    state: State<'_, AppState>,
    instance_id: String,
    file_name: String,
    target_pack_format: u32,
) -> AppResult<String> {
    let rp_dir = instance_dir_for(&state, &instance_id)?
        .join(".minecraft")
        .join("resourcepacks");
    let safe_file = validate_single_segment(&file_name, "resource pack file name")?;
    let in_path = rp_dir.join(&safe_file);
    let stem = safe_file.trim_end_matches(".zip");
    let out_path = rp_dir.join(format!("{}_fmt{}.zip", stem, target_pack_format));
    crate::services::mc_tools::convert_resource_pack_format(&in_path, &out_path, target_pack_format)
}

#[tauri::command]
async fn mc_tools_merge_packs(
    state: State<'_, AppState>,
    instance_id: String,
    file_names: Vec<String>,
    output_name: String,
    pack_format: u32,
) -> AppResult<String> {
    let rp_dir = instance_dir_for(&state, &instance_id)?
        .join(".minecraft")
        .join("resourcepacks");
    let mut inputs: Vec<PathBuf> = Vec::with_capacity(file_names.len());
    for raw_name in file_names {
        let safe_file = validate_single_segment(&raw_name, "resource pack file name")?;
        inputs.push(rp_dir.join(safe_file));
    }
    let raw_out: String = output_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let safe_out = if raw_out.trim_matches('_').is_empty() {
        "MergedPack".to_string()
    } else {
        raw_out
    };
    let out_path = rp_dir.join(format!("{}.zip", safe_out));
    crate::services::mc_tools::merge_resource_packs(&inputs, &out_path, &output_name, pack_format)
}

#[tauri::command]
async fn mc_tools_build_paintings_pack(
    state: State<'_, AppState>,
    paintings: Vec<PaintingInput>,
    pack_name: String,
    pack_format: u32,
    target_instance_id: Option<String>,
) -> AppResult<String> {
    let raw_safe: String = pack_name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    let safe_name = if raw_safe.trim_matches('_').is_empty() {
        "CustomPaintings".to_string()
    } else {
        raw_safe
    };
    let out_path = if let Some(inst_id) = target_instance_id.filter(|s| !s.trim().is_empty()) {
        instance_dir_for(&state, &inst_id)?
            .join(".minecraft")
            .join("resourcepacks")
            .join(format!("{}_paintings.zip", safe_name))
    } else {
        state
            .data_root()
            .join("exports")
            .join(format!("{}_paintings.zip", safe_name))
    };
    crate::services::mc_tools::build_custom_paintings_pack(
        paintings,
        &pack_name,
        pack_format,
        &out_path,
    )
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
    download_url: String,
    file_name: String,
    kind: String,
    relaunch: Option<bool>,
) -> AppResult<String> {
    download_and_apply_update(
        &app,
        &download_url,
        &file_name,
        &kind,
        relaunch.unwrap_or(true),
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
async fn get_bedrock_environment_status(
    state: State<'_, AppState>,
) -> AppResult<services::bedrock::BedrockEnvironmentStatus> {
    let custom_horizon = state.settings.lock().unwrap().horizon_exe_path.clone();
    tokio::task::spawn_blocking(move || {
        services::bedrock::get_environment_status(custom_horizon.as_deref())
    })
    .await
    .map_err(|e| AppError::from(format!("Bedrock status check panicked: {}", e)))
}

#[tauri::command]
async fn launch_bedrock_edition(edition: services::bedrock::BedrockEditionKind) -> AppResult<()> {
    services::bedrock::launch_bedrock(edition)
}

#[tauri::command]
async fn open_bedrock_folder(
    edition: services::bedrock::BedrockEditionKind,
    subpath: Option<String>,
) -> AppResult<()> {
    services::bedrock::open_bedrock_data_dir(edition, subpath.as_deref())
}

#[tauri::command]
async fn search_bedrock_addons(
    state: State<'_, AppState>,
    query: String,
    category: Option<String>,
    offset: Option<u32>,
    limit: Option<u32>,
) -> AppResult<Vec<services::bedrock::BedrockAddonSearchItem>> {
    let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
    services::bedrock::search_bedrock_addons(
        api_key.as_deref(),
        &query,
        category.as_deref().unwrap_or("all"),
        offset.unwrap_or(0),
        limit.unwrap_or(20),
    )
    .await
}

#[tauri::command]
async fn install_bedrock_addon_from_cf(
    state: State<'_, AppState>,
    edition: services::bedrock::BedrockEditionKind,
    mod_id: u64,
    file_id: u64,
    download_url: Option<String>,
    file_name: String,
) -> AppResult<services::bedrock::BedrockInstallResult> {
    let api_key = state.settings.lock().unwrap().curseforge_api_key.clone();
    services::bedrock::download_and_install_bedrock_addon(
        api_key.as_deref(),
        edition,
        mod_id,
        file_id,
        download_url,
        &file_name,
    )
    .await
}

#[tauri::command]
async fn install_local_bedrock_pack(
    edition: services::bedrock::BedrockEditionKind,
    file_name: String,
    data_base64: String,
) -> AppResult<services::bedrock::BedrockInstallResult> {
    tokio::task::spawn_blocking(move || {
        services::bedrock::install_local_bedrock_pack_base64(edition, &file_name, &data_base64)
    })
    .await
    .map_err(|e| AppError::from(format!("Bedrock pack install panicked: {}", e)))?
}

#[tauri::command]
async fn list_installed_bedrock_packs(
    edition: services::bedrock::BedrockEditionKind,
) -> AppResult<Vec<services::bedrock::InstalledBedrockPack>> {
    tokio::task::spawn_blocking(move || services::bedrock::list_installed_bedrock_packs(edition))
        .await
        .map_err(|e| AppError::from(format!("Bedrock pack list panicked: {}", e)))?
}

#[tauri::command]
async fn delete_installed_bedrock_pack(
    edition: services::bedrock::BedrockEditionKind,
    pack_type: String,
    folder_name: String,
) -> AppResult<()> {
    services::bedrock::delete_installed_bedrock_pack(edition, &pack_type, &folder_name)
}

#[tauri::command]
async fn launch_horizon_client(state: State<'_, AppState>) -> AppResult<String> {
    let custom_horizon = state.settings.lock().unwrap().horizon_exe_path.clone();
    services::bedrock::launch_horizon(custom_horizon.as_deref())
}

#[tauri::command]
async fn get_horizon_latest_release() -> AppResult<services::bedrock::HorizonReleaseInfo> {
    services::bedrock::fetch_horizon_latest_release().await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::load_or_init();
    let data_root = app_state.data_root();
    // Auto-recover Windows Power Plan if a previous session exited abnormally.
    let _ = crate::services::system::os_boost::restore_power_plan(&data_root);

    if let Ok(handle) =
        crate::services::auth::local_skin_server::start_local_skin_server_with_accounts(
            data_root.clone(),
            Some(app_state.accounts.clone()),
        )
    {
        *app_state.local_skin_port.lock().unwrap() = handle.port;
        app_state.settings.lock().unwrap().local_skin_server_port = handle.port;
        let _ = app_state.save_all();
    }

    let data_root_for_tray = data_root.clone();
    tauri::Builder::default()
        .manage(app_state)
        .setup(move |app| {
            if let (Ok(show_item), Ok(quit_item)) = (
                MenuItem::with_id(app, "show", "Mở Aetherium Launcher / Show", true, None::<&str>),
                MenuItem::with_id(app, "quit", "Thoát / Quit", true, None::<&str>),
            ) {
                if let Ok(menu) = Menu::with_items(app, &[&show_item, &quit_item]) {
                    let mut builder = TrayIconBuilder::new()
                        .menu(&menu)
                        .tooltip("Aetherium Launcher (FPS Booster)");
                    if let Some(icon) = app.default_window_icon().cloned() {
                        builder = builder.icon(icon);
                    }
                    let dr = data_root_for_tray.clone();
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
            create_offline_account,
            start_microsoft_device_login,
            poll_microsoft_device_login,
            login_yggdrasil,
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
            copy_instance_keybinds,
            apply_instance_options_preset,
            restore_instance_options_backup,
            mc_tools_generate_avatar,
            mc_tools_preview_totem,
            mc_tools_build_totem_pack,
            mc_tools_convert_pack_format,
            mc_tools_merge_packs,
            mc_tools_build_paintings_pack,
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
            get_instance_perf_metrics,
            clear_safe_fallback,
            scan_instance_translatables,
            translate_instance_mods,
            clear_translation_cache,
            get_bedrock_environment_status,
            launch_bedrock_edition,
            open_bedrock_folder,
            search_bedrock_addons,
            install_bedrock_addon_from_cf,
            install_local_bedrock_pack,
            list_installed_bedrock_packs,
            delete_installed_bedrock_pack,
            launch_horizon_client,
            get_horizon_latest_release,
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
}
