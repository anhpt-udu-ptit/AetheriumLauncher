pub mod error;
pub mod models;
pub mod services;
pub mod state;

use std::path::PathBuf;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use tauri::State;

use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, AccountType, DeviceCodeResponse, SkinVariant};
use crate::models::instance::{
    InstanceConfig, JvmPreset, ModLoaderType, ScreenshotInfo, ServerEntry, WorldInfo,
};
use crate::models::manifest::{CrashAnalysisReport, LoaderVersionEntry, McVersionEntry};
use crate::models::settings::{JavaInstallation, LauncherSettings};
use crate::services::content::{ContentItem, InstalledModFile};
use crate::services::minecraft::launcher::QuickPlayTarget;
use crate::state::AppState;

fn instance_dir_for(state: &AppState, instance_id: &str) -> PathBuf {
    state.data_root().join("instances").join(instance_id)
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
    if settings.data_root.trim().is_empty() {
        settings.data_root = state.settings.lock().unwrap().data_root.clone();
    }
    *state.settings.lock().unwrap() = settings.clone();
    state.save_all()?;
    Ok(settings)
}

#[tauri::command]
async fn list_accounts(state: State<'_, AppState>) -> AppResult<Vec<AccountProfile>> {
    let active_id = state.active_account_id.lock().unwrap().clone();
    let mut accounts = state.accounts.lock().unwrap().clone();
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
    upsert_account(&state, profile)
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
    upsert_account(&state, profile)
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
    upsert_account(&state, profile)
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
    let data_root = state.data_root();
    let account_uuid = {
        let accounts = state.accounts.lock().unwrap();
        accounts
            .iter()
            .find(|a| a.id == account_id)
            .map(|a| a.uuid.clone())
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?
    };

    let data_url = crate::services::auth::local_skin_server::save_custom_skin_base64(
        &data_root,
        &account_uuid,
        &png_base64,
        is_cape,
    )?;

    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        if is_cape {
            target.cape_url = Some(data_url);
        } else {
            target.skin_url = Some(data_url);
        }
        if let Some(variant) = skin_variant {
            target.skin_variant = variant;
        }
        target.local_skin_enabled = true;
        target.clone()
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
    let data_root = state.data_root();
    let account_uuid = {
        let accounts = state.accounts.lock().unwrap();
        accounts
            .iter()
            .find(|a| a.id == account_id)
            .map(|a| a.uuid.clone())
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?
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
            &account_uuid,
            skin_b64,
            false,
        );
    }
    if let Some(ref cape_b64) = cape_url {
        let _ = crate::services::auth::local_skin_server::save_custom_skin_base64(
            &data_root,
            &account_uuid,
            cape_b64,
            true,
        );
    }

    let updated = {
        let mut accounts = state.accounts.lock().unwrap();
        let target = accounts
            .iter_mut()
            .find(|a| a.id == account_id)
            .ok_or_else(|| AppError::from(format!("Account '{}' not found", account_id)))?;
        if skin_url.is_some() {
            target.skin_url = skin_url;
        }
        if cape_url.is_some() {
            target.cape_url = cape_url;
        }
        target.skin_variant = variant;
        target.local_skin_enabled = true;
        target.clone()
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
) -> AppResult<JavaInstallation> {
    let data_root = state.data_root();
    crate::services::java::installer::download_adoptium_jre(&data_root, major_version).await
}

#[tauri::command]
async fn list_mc_versions(include_snapshots: bool) -> AppResult<Vec<McVersionEntry>> {
    crate::services::minecraft::vanilla::fetch_vanilla_versions(include_snapshots).await
}

#[tauri::command]
async fn list_loader_versions(
    loader: ModLoaderType,
    mc_version: String,
) -> AppResult<Vec<LoaderVersionEntry>> {
    match loader {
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
    };

    {
        let mut instances = state.instances.lock().unwrap();
        instances.insert(0, instance.clone());
    }
    state.save_all()?;
    Ok(instance)
}

#[tauri::command]
async fn delete_instance(state: State<'_, AppState>, instance_id: String) -> AppResult<()> {
    {
        let mut instances = state.instances.lock().unwrap();
        instances.retain(|i| i.id != instance_id);
    }
    let inst_dir = instance_dir_for(&state, &instance_id);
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
    let instance = state.get_instance(&instance_id)?;
    let mut account = state.get_active_account().ok_or_else(|| {
        AppError::from("No active account found. Please create or log in to an account first.")
    })?;

    let (data_root, concurrency, ms_client_id, local_skin_port) = {
        let settings = state.settings.lock().unwrap();
        let port = *state.local_skin_port.lock().unwrap();
        (
            PathBuf::from(&settings.data_root),
            settings.concurrent_downloads.clamp(1, 64),
            settings.microsoft_client_id.clone(),
            if port > 0 {
                port
            } else {
                settings.local_skin_server_port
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
            if let Ok(refreshed) = crate::services::auth::microsoft::refresh_microsoft_account(
                ms_client_id.as_deref(),
                &account,
            )
            .await
            {
                account = upsert_account(&state, refreshed).unwrap_or(account);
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
    )
    .await?;

    {
        let mut instances = state.instances.lock().unwrap();
        if let Some(inst) = instances.iter_mut().find(|i| i.id == instance_id) {
            inst.last_played = Some(chrono::Utc::now().to_rfc3339());
        }
    }
    let _ = state.save_all();

    Ok(pid)
}

#[tauri::command]
async fn analyze_latest_crash(
    state: State<'_, AppState>,
    instance_id: String,
    log_lines: Vec<String>,
) -> AppResult<CrashAnalysisReport> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    Ok(crate::services::minecraft::crash_analyzer::analyze_crash_log(
        1,
        &log_lines,
        &inst_dir,
    ))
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

    let cf_key = state.settings.lock().unwrap().curseforge_api_key.clone();
    if source.eq_ignore_ascii_case("CurseForge") {
        crate::services::content::curseforge::search_curseforge(
            cf_key.as_deref(),
            &query,
            &project_type,
            &resolved_versions,
            &resolved_loaders,
            &resolved_categories,
            sort_by.as_deref(),
            offset.unwrap_or(0),
            limit,
        )
        .await
    } else {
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
    }
}

#[tauri::command]
async fn install_content_item(
    state: State<'_, AppState>,
    instance_id: String,
    item: ContentItem,
) -> AppResult<InstalledModFile> {
    let instance = state.get_instance(&instance_id)?;
    let (data_root, concurrency, cf_key) = {
        let settings = state.settings.lock().unwrap();
        (
            PathBuf::from(&settings.data_root),
            settings.concurrent_downloads.clamp(1, 64),
            settings.curseforge_api_key.clone(),
        )
    };

    if item.source.eq_ignore_ascii_case("CurseForge") {
        crate::services::content::curseforge::install_curseforge_item(
            cf_key.as_deref(),
            &data_root,
            &instance,
            &item,
            concurrency,
        )
        .await
    } else {
        crate::services::content::modrinth::install_modrinth_item(
            &data_root,
            &instance,
            &item,
            concurrency,
        )
        .await
    }
}

#[tauri::command]
async fn list_installed_mods(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<InstalledModFile>> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::content::modpack::list_installed_mods(&inst_dir)
}

#[tauri::command]
async fn toggle_mod_file(
    state: State<'_, AppState>,
    instance_id: String,
    file_name: String,
) -> AppResult<InstalledModFile> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::content::modpack::toggle_mod_file(&inst_dir, &file_name)
}

#[tauri::command]
async fn check_instance_updates(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<InstalledModFile>> {
    let instance = state.get_instance(&instance_id)?;
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::content::modrinth::check_modrinth_updates(
        &inst_dir,
        &instance.mc_version,
        &instance.loader,
    )
    .await
}

#[tauri::command]
async fn import_mrpack(
    state: State<'_, AppState>,
    instance_id: String,
    mrpack_path: String,
) -> AppResult<InstanceConfig> {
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
        (candidate_path, None)
    } else {
        let b64_part = if let Some(idx) = mrpack_path.find("base64,") {
            &mrpack_path[idx + 7..]
        } else {
            mrpack_path.as_str()
        };
        let compact: String = b64_part.chars().filter(|c| !c.is_whitespace()).collect();
        let bytes = STANDARD
            .decode(compact)
            .map_err(|_| AppError::from(format!("MRPACK file not found: {}", mrpack_path)))?;
        let tmp_dir = data_root.join("shared").join("tools");
        std::fs::create_dir_all(&tmp_dir)?;
        let tmp_file = tmp_dir.join(format!("import_{}.mrpack", uuid::Uuid::new_v4().simple()));
        std::fs::write(&tmp_file, &bytes)?;
        (tmp_file.clone(), Some(tmp_file))
    };

    let result = crate::services::content::modpack::import_mrpack(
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
}

#[tauri::command]
async fn list_instance_worlds(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<WorldInfo>> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::instance_io::worlds::list_worlds(&inst_dir)
}

#[tauri::command]
async fn backup_instance_world(
    state: State<'_, AppState>,
    instance_id: String,
    world_folder: String,
) -> AppResult<String> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::instance_io::worlds::backup_world(&inst_dir, &world_folder)
}

#[tauri::command]
async fn list_instance_screenshots(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<ScreenshotInfo>> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::instance_io::screenshots::list_screenshots(&inst_dir)
}

#[tauri::command]
async fn list_instance_servers(
    state: State<'_, AppState>,
    instance_id: String,
) -> AppResult<Vec<ServerEntry>> {
    let inst_dir = instance_dir_for(&state, &instance_id);
    crate::services::instance_io::servers::list_servers(&inst_dir)
}

#[tauri::command]
async fn ping_mc_server(address: String) -> AppResult<ServerEntry> {
    crate::services::instance_io::servers::ping_server(&address).await
}

#[tauri::command]
async fn open_external_url(url: String) -> AppResult<()> {
    let trimmed = url.trim();
    if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
        return Err(AppError::from("Only http:// and https:// URLs are allowed"));
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", trimmed])
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open browser URL: {}", e)))?;
    }

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map_err(|e| AppError::from(format!("Failed to open browser URL: {}", e)))?;
    }

    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        std::process::Command::new("xdg-open")
            .arg(trimmed)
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app_state = AppState::load_or_init();
    let data_root = app_state.data_root();
    if let Ok(handle) =
        crate::services::auth::local_skin_server::start_local_skin_server(data_root)
    {
        *app_state.local_skin_port.lock().unwrap() = handle.port;
        app_state.settings.lock().unwrap().local_skin_server_port = handle.port;
        let _ = app_state.save_all();
    }

    tauri::Builder::default()
        .manage(app_state)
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
            list_mc_versions,
            list_loader_versions,
            list_instances,
            create_instance,
            delete_instance,
            launch_instance,
            analyze_latest_crash,
            search_content,
            install_content_item,
            list_installed_mods,
            toggle_mod_file,
            check_instance_updates,
            import_mrpack,
            list_instance_worlds,
            backup_instance_world,
            list_instance_screenshots,
            list_instance_servers,
            ping_mc_server,
            open_external_url,
            window_minimize,
            window_toggle_maximize,
            window_close,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
