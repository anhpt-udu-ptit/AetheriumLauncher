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

export interface CurseForgeCategoryItem {
  id: number;
  name: string;
  slug: string;
  class_id: number;
}

export interface NewsArticleItem {
  id: string;
  title: string;
  category: string;
  date: string;
  text: string;
  image_url?: string | null;
  read_more_url?: string | null;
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
  selected_version_id?: string | null;
}

export interface ProjectGalleryImage {
  url: string;
  title?: string | null;
  description?: string | null;
  featured?: boolean;
  ordering?: number;
}

export interface ContentProjectDetails {
  id: string;
  slug: string;
  title: string;
  description: string;
  body: string;
  project_type: string;
  downloads: number;
  followers: number;
  categories: string[];
  additional_categories: string[];
  loaders: string[];
  game_versions: string[];
  client_side?: string | null;
  server_side?: string | null;
  icon_url?: string | null;
  published?: string | null;
  updated?: string | null;
  license_id?: string | null;
  license_name?: string | null;
  source_url?: string | null;
  issues_url?: string | null;
  wiki_url?: string | null;
  discord_url?: string | null;
  gallery: ProjectGalleryImage[];
}

export interface ProjectVersionFile {
  url: string;
  filename: string;
  primary: boolean;
  size: number;
}

export interface ProjectVersionDependency {
  version_id?: string | null;
  project_id?: string | null;
  dependency_type: string;
}

export interface ContentProjectVersion {
  id: string;
  project_id: string;
  name: string;
  version_number: string;
  changelog?: string | null;
  version_type: 'release' | 'beta' | 'alpha' | string;
  game_versions: string[];
  loaders: string[];
  date_published: string;
  downloads: number;
  featured: boolean;
  files: ProjectVersionFile[];
  dependencies: ProjectVersionDependency[];
}

export interface InstalledModFile {
  file_name: string;
  enabled: boolean;
  size_bytes: number;
  sha1: string;
  update_available: boolean;
  latest_version_id?: string | null;
  latest_file_url?: string | null;
  display_name?: string | null;
  version?: string | null;
  authors?: string[];
  description?: string | null;
  icon_data_url?: string | null;
  mod_id?: string | null;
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
