export type ModLoaderType = 'Vanilla' | 'Fabric' | 'Quilt' | 'Forge' | 'NeoForge';

export type JvmPreset =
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
}

export interface WorldInfo {
  folder_name: string;
  display_name: string;
  last_played?: string | null;
  size_bytes: number;
  icon_base64?: string | null;
}

export interface ServerEntry {
  name: string;
  address: string;
  online: boolean;
  players_online: number;
  players_max: number;
  latency_ms?: number | null;
  motd?: string | null;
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
