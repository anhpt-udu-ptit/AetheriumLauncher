import type { InstancePerfConfig } from './performance';

export type ModLoaderType = 'Vanilla' | 'Fabric' | 'Quilt' | 'Forge' | 'NeoForge';

export type JvmPreset =
  | 'PvpLowLatency'
  | 'AikarG1GC'
  | 'GenerationalZGC'
  | 'Shenandoah'
  | 'Standard'
  | 'Custom';

export interface InstanceConfig {
  id: string;
  name: string;
  mc_version: string;
  loader: ModLoaderType;
  loader_version?: string | null;
  icon?: string | null;
  java_path?: string | null;
  ram_mb: number;
  jvm_preset: JvmPreset;
  custom_jvm_args: string[];
  resolution_width: number;
  resolution_height: number;
  last_played?: string | null;
  play_time_seconds: number;
  created_at: string;
  perf_config?: InstancePerfConfig;
  enable_aetherium_mod?: boolean;
}

export interface WorldInfo {
  folder_name: string;
  display_name: string;
  last_played?: string | null;
  size_bytes: number;
  icon_base64?: string | null;
}

export interface WorldBackupInfo {
  file_name: string;
  file_path: string;
  size_bytes: number;
  created_at: string;
}

export interface ServerEntry {
  name: string;
  address: string;
  online: boolean;
  players_online: number;
  players_max: number;
  latency_ms?: number | null;
  motd?: string | null;
  version_name?: string | null;
  favicon_base64?: string | null;
}

export interface ServerDirectoryEntry {
  id: string;
  name: string;
  address: string;
  descriptionVi: string;
  descriptionEn: string;
  authMode: 'cracked' | 'premium';
  gamemodes: string[];
  versions: string[];
  region: 'VN' | 'SEA' | 'Global';
  featured?: boolean;
}

export interface ModConflictIssue {
  severity: 'error' | 'warning';
  issue_type: 'DuplicateModId' | 'MissingDependency' | 'IncompatibleLoader';
  mod_id: string;
  files: string[];
  missing_dep?: string | null;
  message_vi: string;
  message_en: string;
}

export interface ModScanReport {
  total_mods: number;
  scanned_mods: Array<{
    file_name: string;
    mod_id: string;
    name: string;
    version: string;
    loader: string;
    depends: string[];
  }>;
  issues: ModConflictIssue[];
}

export interface ProcessTelemetry {
  pid: number;
  running: boolean;
  memory_mb: number;
}

export interface MinecraftOptionsSummary {
  fov: number;
  gamma: number;
  render_distance: number;
  simulation_distance: number;
  max_fps: number;
  gui_scale: number;
  vsync: boolean;
  master_volume: number;
  keybind_count: number;
  entity_distance_scaling?: number;
  particles?: number;
  mipmap_levels?: number;
  biome_blend_radius?: number;
  graphics_mode?: string;
  render_clouds?: string;
  entity_shadows?: boolean;
  has_backup?: boolean;
  raw_entries: Record<string, string>;
}

export interface ScreenshotInfo {
  file_name: string;
  file_path: string;
  created_at: string;
  size_bytes: number;
  data_url?: string | null;
}

export interface QuickPlayTarget {
  mode: 'singleplayer' | 'multiplayer';
  identifier: string;
}

export interface McVersionEntry {
  id: string;
  version_type: string;
  url: string;
  release_time: string;
}

export interface LoaderVersionEntry {
  version: string;
  stable: boolean;
}

export type TranslateEngineMode = 'AutoFreePool' | 'BingEdgeOnly' | 'GoogleGtxOnly';

export interface TranslateInstanceOptions {
  engine: TranslateEngineMode;
  include_kubejs: boolean;
  include_ftb_quests: boolean;
  overwrite_existing_vi: boolean;
  auto_enable_pack: boolean;
  set_game_lang_vi: boolean;
  pack_name: string;
}

export interface TranslateScanSummary {
  mods_scanned: number;
  namespaces_found: number;
  total_en_keys: number;
  already_vi_keys: number;
  cached_keys: number;
  missing_unique_strings: number;
  kubejs_keys: number;
  ftb_quest_files: number;
  ftb_quest_strings: number;
  patchouli_files?: number;
  patchouli_strings?: number;
  advancement_files?: number;
  advancement_strings?: number;
  detected_quest_systems?: string[];
  existing_pack_present: boolean;
  existing_pack_path: string;
}

export interface TranslateProgressPayload {
  instance_id: string;
  stage: string;
  provider: string;
  completed: number;
  total: number;
  percent: number;
  message: string;
}

export interface TranslateInstanceResult {
  pack_path: string;
  pack_file_name: string;
  pack_format: number;
  mods_processed: number;
  namespaces_written: number;
  keys_translated: number;
  keys_from_cache: number;
  keys_fetched_online: number;
  keys_skipped_existing_vi: number;
  ftb_quest_files_updated: number;
  ftb_quest_strings_translated: number;
  ftb_backup_path?: string | null;
  patchouli_files_written?: number;
  advancement_files_written?: number;
  advancement_datapacks_written?: number;
  options_updated: boolean;
  provider_usage: Record<string, number>;
  warnings: string[];
}
