import type { JvmPreset } from './instance';
import type { HibernationMode, JavaVendorSource, OsBoostConfig } from './performance';
import type { ThemeTokens, UiverseKitId } from './theme';

export type NavTabId =
  | 'dashboard'
  | 'profile'
  | 'instances'
  | 'servers'
  | 'content'
  | 'accounts'
  | 'console'
  | 'settings';

export type SeasonalEffectMode =
  | 'auto'
  | 'spring'
  | 'summer'
  | 'autumn'
  | 'winter'
  | 'off';

export type SeasonalEffectIntensity = 'subtle' | 'balanced' | 'vivid';

export interface LauncherSettings {
  data_root: string;
  default_ram_mb: number;
  default_jvm_preset: JvmPreset;
  concurrent_downloads: number;
  language: 'vi' | 'en';
  active_ui_kit: UiverseKitId;
  custom_theme_tokens: Partial<ThemeTokens>;
  microsoft_client_id?: string | null;
  curseforge_api_key?: string | null;
  close_launcher_on_play: boolean;
  auto_check_updates: boolean;
  preferred_installer_type: 'msi' | 'exe';
  update_repo: string;
  os_boost?: OsBoostConfig;
  hibernation_mode?: HibernationMode;
  preferred_java_vendor?: JavaVendorSource;
  hero_background_path?: string | null;
  hero_background_kind?: 'video' | 'image' | null;
  play_dates?: string[];
  total_sessions?: number;
  hypixel_api_key?: string | null;
  seasonal_effect?: SeasonalEffectMode;
  seasonal_intensity?: SeasonalEffectIntensity;
}

export interface DayActivity {
  date: string;
  label: string;
  active: boolean;
}

export interface HeatmapDay {
  date: string;
  seconds: number;
  sessions: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface PlayActivitySummary {
  account_key?: string | null;
  current_streak: number;
  longest_streak: number;
  played_today: boolean;
  total_sessions: number;
  total_play_time_seconds: number;
  active_days_year: number;
  year_play_time_seconds: number;
  instance_play_seconds?: Record<string, number>;
  last_7_days: DayActivity[];
  heatmap_days: HeatmapDay[];
}

export interface ServerStatMetric {
  label: string;
  value: string;
}

export interface ServerStatCard {
  server_id: string;
  server_name: string;
  status: 'found' | 'not_found' | 'needs_key' | 'error';
  rank?: string | null;
  rank_color?: string | null;
  online?: boolean | null;
  metrics: ServerStatMetric[];
  note?: string | null;
}

export interface PlayerServerStatsReport {
  username: string;
  uuid?: string | null;
  fetched_at: string;
  servers: ServerStatCard[];
}

export interface JavaInstallation {
  path: string;
  version: string;
  major_version: number;
  arch: string;
  vendor: string;
  is_managed: boolean;
  supports_zgc?: boolean;
  supports_shenandoah?: boolean;
}

export interface UpdateAssetInfo {
  name: string;
  download_url: string;
  size: number;
  kind: 'msi' | 'exe' | 'zip' | 'other';
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  update_available: boolean;
  release_title: string;
  release_notes: string;
  published_at: string;
  assets: UpdateAssetInfo[];
  selected_asset: UpdateAssetInfo | null;
}

export interface UpdaterProgressPayload {
  task_id: string;
  file_name: string;
  bytes_downloaded: number;
  total_bytes: number;
  percentage: number;
  speed_bps: number;
  status: 'downloading' | 'ready_to_install' | 'installing' | 'error';
}

export interface GlobalServerItem {
  id: string;
  name: string;
  address: string;
  description: string;
  description_vi?: string | null;
  logo_url?: string | null;
  background_url?: string | null;
  primary_color?: string | null;
  secondary_color?: string | null;
  region: string;
  regions: string[];
  gamemodes: string[];
  versions: string[];
  crossplay: boolean;
  players_online?: number | null;
  players_max?: number | null;
  source: string;
}

export interface GlobalServerSearchResponse {
  total: number;
  page: number;
  page_size: number;
  available_regions: string[];
  available_gamemodes: string[];
  servers: GlobalServerItem[];
}
