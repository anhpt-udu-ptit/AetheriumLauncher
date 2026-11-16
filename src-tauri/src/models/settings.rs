use serde::{Deserialize, Serialize};

use crate::models::instance::JvmPreset;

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
}
