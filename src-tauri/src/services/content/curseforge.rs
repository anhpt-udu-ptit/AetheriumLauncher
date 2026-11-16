use std::collections::HashSet;
use std::path::Path;

use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::content::{ContentItem, InstalledModFile};
use crate::services::downloader::{compute_sha1, DownloadEngine, DownloadItem};

const CURSEFORGE_API_BASE: &str = "https://api.curseforge.com/v1";
const MINECRAFT_GAME_ID: &str = "432";

#[derive(Deserialize, Debug)]
struct CfSearchResponse {
    data: Vec<CfMod>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct CfMod {
    id: u64,
    slug: String,
    name: String,
    summary: Option<String>,
    download_count: Option<u64>,
    date_modified: Option<String>,
    logo: Option<CfLogo>,
    authors: Option<Vec<CfAuthor>>,
    categories: Option<Vec<CfCategory>>,
    main_file_id: Option<u64>,
    class_id: Option<u64>,
}

#[derive(Deserialize, Debug)]
struct CfLogo {
    url: Option<String>,
}

#[derive(Deserialize, Debug)]
struct CfAuthor {
    name: String,
}

#[derive(Deserialize, Debug)]
struct CfCategory {
    name: String,
}

#[derive(Deserialize, Debug)]
struct CfFilesResponse {
    data: Vec<CfFile>,
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
struct CfFile {
    id: u64,
    file_name: String,
    download_url: Option<String>,
    file_length: Option<u64>,
    hashes: Option<Vec<CfHash>>,
    dependencies: Option<Vec<CfDependency>>,
}

#[derive(Deserialize, Debug, Clone)]
struct CfHash {
    value: String,
    algo: u32, // 1 = SHA-1, 2 = MD5
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
struct CfDependency {
    mod_id: u64,
    relation_type: u32, // 3 = RequiredDependency
}

fn require_api_key(api_key: Option<&str>) -> AppResult<&str> {
    api_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .ok_or_else(|| {
            AppError::from(
                "CurseForge API Key chưa được cấu hình. Vui lòng nhập x-api-key trong Cài đặt hoặc chuyển sang Modrinth (không cần API Key). / CurseForge API Key is not configured; enter it in Settings or use Modrinth.",
            )
        })
}

fn class_id_for_project_type(project_type: &str) -> u32 {
    match project_type.trim().to_ascii_lowercase().as_str() {
        "resourcepack" => 12,
        "modpack" => 4471,
        "shader" => 6552,
        _ => 6,
    }
}

fn project_type_from_class_id(class_id: Option<u64>, fallback: &str) -> String {
    match class_id {
        Some(12) => "resourcepack".to_string(),
        Some(4471) => "modpack".to_string(),
        Some(6552) => "shader".to_string(),
        Some(6) => "mod".to_string(),
        _ => fallback.to_string(),
    }
}

fn mod_loader_type_id(loader: &ModLoaderType) -> Option<u32> {
    match loader {
        ModLoaderType::Forge => Some(1),
        ModLoaderType::Fabric => Some(4),
        ModLoaderType::Quilt => Some(5),
        ModLoaderType::NeoForge => Some(6),
        ModLoaderType::Vanilla => None,
    }
}

fn loader_id_from_slug(slug: &str) -> Option<u32> {
    match slug.trim().to_ascii_lowercase().as_str() {
        "forge" => Some(1),
        "fabric" => Some(4),
        "quilt" => Some(5),
        "neoforge" => Some(6),
        _ => None,
    }
}

fn curseforge_sort_field(sort_by: Option<&str>, has_query: bool) -> &'static str {
    match sort_by
        .map(str::trim)
        .unwrap_or("relevance")
        .to_ascii_lowercase()
        .as_str()
    {
        "downloads" => "6", // TotalDownloads
        "updated" => "3",   // LastUpdated
        "newest" => "11",   // ReleasedDate
        "follows" => "2",   // Popularity
        _ => {
            if has_query {
                "1" // Featured / best match
            } else {
                "2" // Popularity
            }
        }
    }
}

fn build_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("MC-Launcher/0.1.0")
        .timeout(std::time::Duration::from_secs(30))
        .build()?)
}

/// Searches CurseForge Core API v1 (`/v1/mods/search`) using the provided API key.
#[allow(clippy::too_many_arguments)]
pub async fn search_curseforge(
    api_key: Option<&str>,
    query: &str,
    project_type: &str,
    mc_versions: &[String],
    loaders: &[String],
    categories: &[String],
    sort_by: Option<&str>,
    offset: u32,
    limit: u32,
) -> AppResult<Vec<ContentItem>> {
    let key = require_api_key(api_key)?;
    let client = build_client()?;
    let class_id = class_id_for_project_type(project_type).to_string();
    let page_size = limit.clamp(1, 50).to_string();
    let trimmed_query = query.trim();
    let sort_field = curseforge_sort_field(sort_by, !trimmed_query.is_empty());

    let mut params: Vec<(&str, String)> = vec![
        ("gameId", MINECRAFT_GAME_ID.to_string()),
        ("classId", class_id),
        ("searchFilter", trimmed_query.to_string()),
        ("pageSize", page_size),
        ("index", offset.to_string()),
        ("sortField", sort_field.to_string()),
        ("sortOrder", "desc".to_string()),
    ];

    if let Some(first_ver) = mc_versions.iter().map(|v| v.trim()).find(|v| !v.is_empty()) {
        params.push(("gameVersion", first_ver.to_string()));
    }
    if matches!(
        project_type.trim().to_ascii_lowercase().as_str(),
        "mod" | "modpack"
    ) {
        if let Some(lid) = loaders.iter().find_map(|l| loader_id_from_slug(l)) {
            params.push(("modLoaderType", lid.to_string()));
        }
    }
    if trimmed_query.is_empty() && !categories.is_empty() {
        // Fallback keyword narrowing when searching CurseForge by category tags
        if let Some(first_cat) = categories.first().map(|s| s.trim()).filter(|s| !s.is_empty()) {
            if let Some(sf) = params.iter_mut().find(|(k, _)| *k == "searchFilter") {
                sf.1 = first_cat.to_string();
            }
        }
    }

    let resp = client
        .get(format!("{}/mods/search", CURSEFORGE_API_BASE))
        .header("x-api-key", key)
        .header("Accept", "application/json")
        .query(&params)
        .send()
        .await?;

    if resp.status() == reqwest::StatusCode::FORBIDDEN
        || resp.status() == reqwest::StatusCode::UNAUTHORIZED
    {
        return Err(AppError::from(
            "CurseForge API Key is invalid or unauthorized (HTTP 401/403).",
        ));
    }

    if !resp.status().is_success() {
        let err = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!("CurseForge search failed: {}", err)));
    }

    let parsed: CfSearchResponse = resp.json().await?;
    Ok(parsed
        .data
        .into_iter()
        .map(|m| {
            let author = m
                .authors
                .as_ref()
                .and_then(|a| a.first())
                .map(|a| a.name.clone())
                .unwrap_or_else(|| "Unknown".to_string());
            let item_categories = m
                .categories
                .unwrap_or_default()
                .into_iter()
                .map(|c| c.name)
                .collect();
            ContentItem {
                id: m.id.to_string(),
                slug: m.slug,
                title: m.name,
                description: m.summary.unwrap_or_default(),
                author,
                downloads: m.download_count.unwrap_or(0),
                follows: 0,
                updated_at: m.date_modified,
                client_side: None,
                server_side: None,
                icon_url: m.logo.and_then(|l| l.url),
                project_type: project_type_from_class_id(m.class_id, project_type),
                source: "CurseForge".to_string(),
                latest_version_id: m.main_file_id.map(|id| id.to_string()),
                categories: item_categories,
                game_versions: Vec::new(),
                loaders: Vec::new(),
            }
        })
        .collect())
}

async fn fetch_latest_cf_file(
    client: &reqwest::Client,
    key: &str,
    mod_id: &str,
    mc_version: &str,
    loader: &ModLoaderType,
    is_mod_like: bool,
) -> AppResult<CfFile> {
    let url = format!("{}/mods/{}/files", CURSEFORGE_API_BASE, mod_id);
    let mut params: Vec<(&str, String)> = vec![
        ("gameVersion", mc_version.to_string()),
        ("pageSize", "10".to_string()),
    ];
    if is_mod_like {
        if let Some(lid) = mod_loader_type_id(loader) {
            params.push(("modLoaderType", lid.to_string()));
        }
    }

    let resp = client
        .get(&url)
        .header("x-api-key", key)
        .query(&params)
        .send()
        .await?;

    if resp.status().is_success() {
        if let Ok(files) = resp.json::<CfFilesResponse>().await {
            if let Some(f) = files.data.into_iter().find(|f| f.download_url.is_some()) {
                return Ok(f);
            }
        }
    }

    // Fallback without loader/version filter
    let resp_any = client
        .get(&url)
        .header("x-api-key", key)
        .query(&[("pageSize", "10")])
        .send()
        .await?
        .error_for_status()?;
    let files_any: CfFilesResponse = resp_any.json().await?;
    files_any
        .data
        .into_iter()
        .find(|f| f.download_url.is_some())
        .ok_or_else(|| {
            AppError::from(format!(
                "No downloadable CurseForge file available for mod '{}' (author may have disabled 3rd-party distribution).",
                mod_id
            ))
        })
}

fn extract_sha1(file: &CfFile) -> Option<String> {
    file.hashes
        .as_ref()
        .and_then(|hs| hs.iter().find(|h| h.algo == 1))
        .map(|h| h.value.clone())
}

/// Downloads a CurseForge mod/resourcepack/shader (and required dependencies) into the instance folder.
pub async fn install_curseforge_item(
    api_key: Option<&str>,
    data_root: &Path,
    instance: &InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let key = require_api_key(api_key)?;
    let client = build_client()?;
    let project_type_lower = item.project_type.trim().to_ascii_lowercase();
    let is_mod_like = matches!(project_type_lower.as_str(), "mod" | "modpack");

    let primary_file = fetch_latest_cf_file(
        &client,
        key,
        &item.id,
        &instance.mc_version,
        &instance.loader,
        is_mod_like,
    )
    .await?;

    let primary_url = primary_file.download_url.clone().ok_or_else(|| {
        AppError::from("CurseForge file does not expose a download URL (distribution disabled)")
    })?;
    let primary_sha1 = extract_sha1(&primary_file);

    let mc_dir = data_root
        .join("instances")
        .join(&instance.id)
        .join(".minecraft");
    let subdir = match project_type_lower.as_str() {
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        "modpack" => "modpacks",
        _ => "mods",
    };
    let dest_dir = mc_dir.join(subdir);
    tokio::fs::create_dir_all(&dest_dir).await?;

    let primary_dest = dest_dir.join(&primary_file.file_name);
    let mut downloads = vec![DownloadItem {
        url: primary_url.clone(),
        dest: primary_dest.clone(),
        sha1: primary_sha1.clone(),
        size: primary_file.file_length,
    }];

    let mut visited: HashSet<u64> = HashSet::new();
    if let Ok(id_num) = item.id.parse::<u64>() {
        visited.insert(id_num);
    }

    if let Some(deps) = &primary_file.dependencies {
        for dep in deps {
            if dep.relation_type != 3 || !visited.insert(dep.mod_id) {
                continue;
            }
            if let Ok(df) = fetch_latest_cf_file(
                &client,
                key,
                &dep.mod_id.to_string(),
                &instance.mc_version,
                &instance.loader,
                true,
            )
            .await
            {
                if let Some(dep_url) = df.download_url.clone() {
                    let dep_dest = mc_dir.join("mods").join(&df.file_name);
                    if !dep_dest.exists() {
                        downloads.push(DownloadItem {
                            url: dep_url,
                            dest: dep_dest,
                            sha1: extract_sha1(&df),
                            size: df.file_length,
                        });
                    }
                }
            }
        }
    }

    let engine = DownloadEngine::new(concurrency);
    engine
        .download_all(
            downloads,
            None,
            &format!("cf-{}", item.id),
            &format!("Installing {}", item.title),
        )
        .await?;

    let bytes = tokio::fs::read(&primary_dest).await.unwrap_or_default();
    let sha1 = if !bytes.is_empty() {
        compute_sha1(&bytes)
    } else {
        primary_sha1.unwrap_or_default()
    };

    Ok(InstalledModFile {
        file_name: primary_file.file_name,
        enabled: true,
        size_bytes: bytes.len() as u64,
        sha1,
        update_available: false,
        latest_version_id: Some(primary_file.id.to_string()),
        latest_file_url: Some(primary_url),
    })
}
