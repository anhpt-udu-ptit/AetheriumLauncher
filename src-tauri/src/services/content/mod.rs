pub mod curseforge;
pub mod modpack;
pub mod modrinth;

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ContentItem {
    pub id: String,
    pub slug: String,
    pub title: String,
    pub description: String,
    pub author: String,
    pub downloads: u64,
    #[serde(default)]
    pub follows: u64,
    #[serde(default)]
    pub updated_at: Option<String>,
    #[serde(default)]
    pub client_side: Option<String>,
    #[serde(default)]
    pub server_side: Option<String>,
    pub icon_url: Option<String>,
    pub project_type: String,
    pub source: String,
    pub latest_version_id: Option<String>,
    #[serde(default)]
    pub categories: Vec<String>,
    #[serde(default)]
    pub game_versions: Vec<String>,
    #[serde(default)]
    pub loaders: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct InstalledModFile {
    pub file_name: String,
    pub enabled: bool,
    pub size_bytes: u64,
    pub sha1: String,
    pub update_available: bool,
    pub latest_version_id: Option<String>,
    pub latest_file_url: Option<String>,
}
