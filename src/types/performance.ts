import type { JvmPreset } from './instance';

export type PerfPresetId = 'Potato' | 'Balanced' | 'CompetitivePvp';

export type ProcessPriorityLevel = 'Normal' | 'AboveNormal' | 'High';

export type HibernationMode =
  | 'None'
  | 'LightHibernate'
  | 'MinimizeToTray'
  | 'CloseLauncher';

export type JavaVendorSource = 'Adoptium' | 'AzulZulu';

export interface CpuInfo {
  brand: string;
  physical_cores: number;
  logical_threads: number;
  is_hybrid: boolean;
  p_core_threads: number;
  e_core_threads: number;
  p_core_mask: number;
}

export interface GpuAdapterInfo {
  name: string;
  vendor: string;
  vendor_id: number;
  vram_mb: number;
  is_discrete: boolean;
}

export interface HardwareProfile {
  cpu: CpuInfo;
  total_ram_mb: number;
  available_ram_mb: number;
  gpus: GpuAdapterInfo[];
  has_discrete_gpu: boolean;
  os_name: string;
  os_arch: string;
  detected_at: string;
}

export interface AutoTuneRecommendation {
  preset: PerfPresetId;
  recommended_ram_mb: number;
  recommended_jvm_preset: JvmPreset;
  recommended_priority: ProcessPriorityLevel;
  recommended_pin_p_cores: boolean;
  recommended_prefer_dgpu: boolean;
  recommended_render_distance: number;
  recommended_simulation_distance: number;
  summary_vi: string;
  summary_en: string;
  notes: string[];
}

export interface OsBoostConfig {
  prefer_discrete_gpu: boolean;
  process_priority: ProcessPriorityLevel;
  pin_p_cores: boolean;
  high_performance_power_plan: boolean;
  enable_gc_diagnostics: boolean;
  high_res_timer?: boolean;
}

export interface InstancePerfConfig {
  perf_preset?: PerfPresetId | null;
  auto_tune_options_on_launch: boolean;
  safe_fallback_pending: boolean;
  last_fallback_reason?: string | null;
}

export interface LaunchSessionMetrics {
  session_id: string;
  timestamp: string;
  instance_id: string;
  preset_used: string;
  jvm_preset: string;
  ram_allocated_mb: number;
  safe_fallback_active: boolean;
  prepare_ms: number;
  time_to_window_ms?: number | null;
  launcher_ram_before_mb: number;
  launcher_ram_hibernated_mb?: number | null;
  game_ram_peak_mb: number;
  gc_pause_count: number;
  gc_max_pause_ms?: number | null;
  exit_code: number;
}

export interface JvmFlagValidationResult {
  flags: string[];
  warnings: string[];
  conflicts_resolved: string[];
}

export interface OsBoostStatus {
  game_mode_enabled: boolean | null;
  gpu_pref_entries_backed_up: number;
  active_power_plan_guid: string | null;
  pending_power_plan_restore: boolean;
  background_fps_hogs?: string[];
}

export interface PerfComparisonSummary {
  total_sessions: number;
  latest: LaunchSessionMetrics | null;
  baseline: LaunchSessionMetrics | null;
  launcher_ram_saved_mb: number | null;
  prepare_ms_delta: number | null;
  gc_pause_delta_ms?: number | null;
  bottleneck_code?: string;
  bottleneck_vi?: string;
  bottleneck_en?: string;
}
