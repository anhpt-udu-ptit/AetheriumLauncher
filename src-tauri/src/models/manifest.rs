use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McVersionEntry {
    pub id: String,
    pub version_type: String,
    pub url: String,
    pub release_time: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoaderVersionEntry {
    pub version: String,
    pub stable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadTaskProgress {
    pub task_id: String,
    pub title: String,
    pub completed_files: usize,
    pub total_files: usize,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CrashAnalysisReport {
    pub error_code: i32,
    pub category: String,
    pub summary_vi: String,
    pub summary_en: String,
    pub causes: Vec<String>,
    pub recommendations: Vec<String>,
    pub offending_mods: Vec<String>,
    pub raw_excerpt: String,
    #[serde(default)]
    pub is_jvm_or_early_crash: bool,
}
