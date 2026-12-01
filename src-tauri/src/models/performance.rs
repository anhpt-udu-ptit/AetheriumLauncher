use serde::{Deserialize, Serialize};

use crate::models::instance::JvmPreset;

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum PerfPresetId {
    Potato,
    #[default]
    Balanced,
    CompetitivePvp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum ProcessPriorityLevel {
    Normal,
    #[default]
    AboveNormal,
    High,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum HibernationMode {
    None,
    LightHibernate,
    #[default]
    MinimizeToTray,
    CloseLauncher,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum JavaVendorSource {
    #[default]
    Adoptium,
    AzulZulu,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct CpuInfo {
    pub brand: String,
    pub physical_cores: u32,
    pub logical_threads: u32,
    pub is_hybrid: bool,
    pub p_core_threads: u32,
    pub e_core_threads: u32,
    pub p_core_mask: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GpuAdapterInfo {
    pub name: String,
    pub vendor: String,
    pub vendor_id: u32,
    pub vram_mb: u64,
    pub is_discrete: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareProfile {
    pub cpu: CpuInfo,
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub gpus: Vec<GpuAdapterInfo>,
    pub has_discrete_gpu: bool,
    pub os_name: String,
    pub os_arch: String,
    pub detected_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutoTuneRecommendation {
    pub preset: PerfPresetId,
    pub recommended_ram_mb: u32,
    pub recommended_jvm_preset: JvmPreset,
    pub recommended_priority: ProcessPriorityLevel,
    pub recommended_pin_p_cores: bool,
    pub recommended_prefer_dgpu: bool,
    pub recommended_render_distance: u32,
    pub recommended_simulation_distance: u32,
    pub summary_vi: String,
    pub summary_en: String,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OsBoostConfig {
    #[serde(default = "default_true")]
    pub prefer_discrete_gpu: bool,
    #[serde(default)]
    pub process_priority: ProcessPriorityLevel,
    #[serde(default)]
    pub pin_p_cores: bool,
    #[serde(default)]
    pub high_performance_power_plan: bool,
    #[serde(default)]
    pub enable_gc_diagnostics: bool,
    #[serde(default = "default_true")]
    pub high_res_timer: bool,
}

impl Default for OsBoostConfig {
    fn default() -> Self {
        Self {
            prefer_discrete_gpu: true,
            process_priority: ProcessPriorityLevel::AboveNormal,
            pin_p_cores: false,
            high_performance_power_plan: false,
            enable_gc_diagnostics: false,
            high_res_timer: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct InstancePerfConfig {
    #[serde(default)]
    pub perf_preset: Option<PerfPresetId>,
    #[serde(default)]
    pub auto_tune_options_on_launch: bool,
    #[serde(default)]
    pub safe_fallback_pending: bool,
    #[serde(default)]
    pub last_fallback_reason: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LaunchSessionMetrics {
    pub session_id: String,
    pub timestamp: String,
    pub instance_id: String,
    pub preset_used: String,
    pub jvm_preset: String,
    pub ram_allocated_mb: u32,
    pub safe_fallback_active: bool,
    pub prepare_ms: u64,
    #[serde(default)]
    pub time_to_window_ms: Option<u64>,
    pub launcher_ram_before_mb: u64,
    #[serde(default)]
    pub launcher_ram_hibernated_mb: Option<u64>,
    pub game_ram_peak_mb: u64,
    #[serde(default)]
    pub gc_pause_count: u32,
    #[serde(default)]
    pub gc_max_pause_ms: Option<f64>,
    pub exit_code: i32,
}
