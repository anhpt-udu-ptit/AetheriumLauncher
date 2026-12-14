use serde::{Deserialize, Serialize};

use crate::models::instance::JvmPreset;
use crate::models::performance::{HibernationMode, JavaVendorSource, OsBoostConfig};

fn default_true() -> bool {
    true
}

fn default_installer_type() -> String {
    "msi".to_string()
}

fn default_update_repo() -> String {
    "anhpt-udu-ptit/AetheriumLauncher".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LauncherSettings {
    pub data_root: String,
    pub default_ram_mb: u32,
    pub default_jvm_preset: JvmPreset,
    pub concurrent_downloads: usize,
    pub language: String,
    pub active_ui_kit: String,
    #[serde(default)]
    pub custom_theme_tokens: serde_json::Value,
    #[serde(default)]
    pub microsoft_client_id: Option<String>,
    #[serde(default)]
    pub curseforge_api_key: Option<String>,
    #[serde(default)]
    pub close_launcher_on_play: bool,
    #[serde(default)]
    pub local_skin_server_port: u16,
    #[serde(default = "default_true")]
    pub auto_check_updates: bool,
    #[serde(default = "default_installer_type")]
    pub preferred_installer_type: String,
    #[serde(default = "default_update_repo")]
    pub update_repo: String,
    #[serde(default)]
    pub os_boost: OsBoostConfig,
    #[serde(default)]
    pub hibernation_mode: HibernationMode,
    #[serde(default)]
    pub preferred_java_vendor: JavaVendorSource,
    #[serde(default)]
    pub horizon_exe_path: Option<String>,
}

impl Default for LauncherSettings {
    fn default() -> Self {
        let default_root = dirs::data_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("mc-launcher")
            .to_string_lossy()
            .to_string();

        Self {
            data_root: default_root,
            default_ram_mb: 4096,
            default_jvm_preset: JvmPreset::AikarG1GC,
            concurrent_downloads: 16,
            language: "vi".to_string(),
            active_ui_kit: "overworld-rpg".to_string(),
            custom_theme_tokens: serde_json::json!({}),
            microsoft_client_id: None,
            curseforge_api_key: None,
            close_launcher_on_play: false,
            local_skin_server_port: 0,
            auto_check_updates: true,
            preferred_installer_type: "msi".to_string(),
            update_repo: "anhpt-udu-ptit/AetheriumLauncher".to_string(),
            os_boost: OsBoostConfig::default(),
            hibernation_mode: HibernationMode::default(),
            preferred_java_vendor: JavaVendorSource::default(),
            horizon_exe_path: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JavaInstallation {
    pub path: String,
    pub version: String,
    pub major_version: u32,
    pub arch: String,
    pub vendor: String,
    pub is_managed: bool,
    #[serde(default)]
    pub supports_zgc: bool,
    #[serde(default)]
    pub supports_shenandoah: bool,
}
