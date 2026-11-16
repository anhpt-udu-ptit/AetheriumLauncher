export type ModrinthSortIndex =
  | 'relevance'
  | 'downloads'
  | 'follows'
  | 'newest'
  | 'updated';

export type ContentEnvironmentFilter = 'all' | 'client' | 'server' | 'both';

export interface ContentSearchFilters {
  mcVersions?: string[];
  loaders?: string[];
  categories?: string[];
  environment?: ContentEnvironmentFilter;
  sortBy?: ModrinthSortIndex;
  offset?: number;
  limit?: number;
}

export interface ContentItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  author: string;
  downloads: number;
  follows?: number;
  updated_at?: string | null;
  client_side?: string | null;
  server_side?: string | null;
  icon_url?: string | null;
  project_type: string;
  source: string;
  latest_version_id?: string | null;
  categories: string[];
  game_versions?: string[];
  loaders?: string[];
}

export interface InstalledModFile {
  file_name: string;
  enabled: boolean;
  size_bytes: number;
  sha1: string;
  update_available: boolean;
  latest_version_id?: string | null;
  latest_file_url?: string | null;
}

export interface DownloadTaskProgress {
  task_id: string;
  title: string;
  completed_files: number;
  total_files: number;
  bytes_downloaded: number;
  total_bytes: number;
  speed_bps: number;
  status: string;
}

export interface CrashAnalysisReport {
  error_code: number;
  category: string;
  summary_vi: string;
  summary_en: string;
  causes: string[];
  recommendations: string[];
  offending_mods: string[];
  raw_excerpt: string;
}
