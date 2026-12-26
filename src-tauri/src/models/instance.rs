use serde::{Deserialize, Serialize};

use crate::models::performance::InstancePerfConfig;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ModLoaderType {
    Vanilla,
    Fabric,
    Quilt,
    Forge,
    NeoForge,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum JvmPreset {
    PvpLowLatency,
    AikarG1GC,
    GenerationalZGC,
    Shenandoah,
    Standard,
    Custom,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InstanceConfig {
    pub id: String,
    pub name: String,
    pub mc_version: String,
    pub loader: ModLoaderType,
    #[serde(default)]
    pub loader_version: Option<String>,
    #[serde(default)]
    pub icon: Option<String>,
    #[serde(default)]
    pub java_path: Option<String>,
    pub ram_mb: u32,
    pub jvm_preset: JvmPreset,
    #[serde(default)]
    pub custom_jvm_args: Vec<String>,
    pub resolution_width: u32,
    pub resolution_height: u32,
    #[serde(default)]
    pub last_played: Option<String>,
    #[serde(default)]
    pub play_time_seconds: u64,
    pub created_at: String,
    #[serde(default)]
    pub perf_config: InstancePerfConfig,
    #[serde(default)]
    pub enable_aetherium_mod: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldInfo {
    pub folder_name: String,
    pub display_name: String,
    #[serde(default)]
    pub last_played: Option<String>,
    pub size_bytes: u64,
    #[serde(default)]
    pub icon_base64: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldBackupInfo {
    pub file_name: String,
    pub file_path: String,
    pub size_bytes: u64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerEntry {
    pub name: String,
    pub address: String,
    pub online: bool,
    pub players_online: u32,
    pub players_max: u32,
    #[serde(default)]
    pub latency_ms: Option<u64>,
    #[serde(default)]
    pub motd: Option<String>,
    #[serde(default)]
    pub version_name: Option<String>,
    #[serde(default)]
    pub favicon_base64: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScreenshotInfo {
    pub file_name: String,
    pub file_path: String,
    pub created_at: String,
    pub size_bytes: u64,
    #[serde(default)]
    pub data_url: Option<String>,
}
