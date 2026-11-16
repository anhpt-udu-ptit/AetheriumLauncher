import type { JvmPreset } from './instance';
import type { ThemeTokens, UiverseKitId } from './theme';

export type NavTabId =
  | 'dashboard'
  | 'instances'
  | 'content'
  | 'accounts'
  | 'console'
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
}

export interface JavaInstallation {
  path: string;
  version: string;
  major_version: number;
  arch: string;
  vendor: string;
  is_managed: boolean;
}
