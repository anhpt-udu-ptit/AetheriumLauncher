import type { JvmPreset } from './instance';
import type { HibernationMode, JavaVendorSource, OsBoostConfig } from './performance';
import type { ThemeTokens, UiverseKitId } from './theme';

export type NavTabId =
  | 'dashboard'
  | 'instances'
  | 'bedrock'
  | 'servers'
  | 'mc-tools'
  | 'content'
  | 'accounts'
  | 'console'
  | 'theme-studio'
  | 'settings';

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
  local_skin_server_port: number;
  auto_check_updates: boolean;
  preferred_installer_type: 'msi' | 'exe';
  update_repo: string;
  os_boost?: OsBoostConfig;
  hibernation_mode?: HibernationMode;
  preferred_java_vendor?: JavaVendorSource;
  horizon_exe_path?: string | null;
}

export type BedrockEditionKind = 'Release' | 'Preview';

export interface BedrockEnvironmentStatus {
  release_installed: boolean;
  release_version?: string | null;
  release_data_dir?: string | null;
  preview_installed: boolean;
  preview_version?: string | null;
  preview_data_dir?: string | null;
  horizon_installed: boolean;
  horizon_exe_path?: string | null;
  horizon_latest_version?: string | null;
}

export interface InstalledBedrockPack {
  folder_name: string;
  pack_type: string;
  name: string;
  description: string;
  version: string;
  uuid: string;
  path: string;
}

export interface BedrockAddonSearchItem {
  id: number;
  slug: string;
  name: string;
  summary: string;
  author: string;
  download_count: number;
  icon_url?: string | null;
  website_url?: string | null;
  category: string;
  latest_file_id?: number | null;
  latest_file_name?: string | null;
  latest_download_url?: string | null;
  game_versions: string[];
}

export interface BedrockInstallResult {
  installed_packs: string[];
  target_dir: string;
  pack_kind_summary: string;
}

export interface HorizonReleaseInfo {
  version: string;
  release_name: string;
  html_url: string;
  windows_asset_name?: string | null;
  windows_download_url?: string | null;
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
