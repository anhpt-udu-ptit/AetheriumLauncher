use std::collections::{BTreeSet, HashSet};
use std::fs::File;
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use serde::Deserialize;
use tauri::Emitter;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::models::manifest::DownloadTaskProgress;
use crate::services::content::modrinth::validate_modrinth_download_url;
use crate::services::content::{
    ContentItem, ContentProjectDetails, ContentProjectVersion, InstalledModFile,
    ProjectGalleryImage, ProjectVersionDependency, ProjectVersionFile,
};
use crate::services::downloader::{compute_sha1, shared_http_client, DownloadEngine, DownloadItem};

const CURSEFORGE_API_BASE: &str = "https://api.curseforge.com/v1";
const MINECRAFT_GAME_ID: &str = "432";

#[derive(Debug, Clone, Default)]
pub struct CurseForgeSearchParams {
    pub query: String,
    pub project_type: String,
    pub mc_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub sort_by: Option<String>,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Deserialize, Debug)]
struct CfSearchResponse {
    data: Vec<CfMod>,
}

#[derive(Deserialize, Debug)]
struct CfSingleModResponse {
    data: CfMod,
}

#[derive(Deserialize, Debug)]
struct CfDescriptionResponse {
    data: String,
}

#[derive(Deserialize, Debug)]
struct CfFilesResponse {
    data: Vec<CfFile>,
}

#[derive(Deserialize, Debug)]
struct CfSingleFileResponse {
    data: CfFile,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfMod {
    id: u64,
    slug: String,
    name: String,
    #[serde(default)]
    summary: Option<String>,
    #[serde(default)]
    download_count: Option<u64>,
    #[serde(default)]
    thumbs_up_count: Option<u64>,
    #[serde(default)]
    date_created: Option<String>,
    #[serde(default)]
    date_modified: Option<String>,
    #[serde(default)]
    date_released: Option<String>,
    #[serde(default)]
    logo: Option<CfAsset>,
    #[serde(default)]
    screenshots: Option<Vec<CfAsset>>,
    #[serde(default)]
    links: Option<CfLinks>,
    #[serde(default)]
    authors: Option<Vec<CfAuthor>>,
    #[serde(default)]
    categories: Option<Vec<CfCategory>>,
    #[serde(default)]
    main_file_id: Option<u64>,
    #[serde(default)]
    class_id: Option<u32>,
    #[serde(default)]
    latest_files: Option<Vec<CfFile>>,
    #[serde(default)]
    latest_files_indexes: Option<Vec<CfFileIndex>>,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfAsset {
    #[serde(default)]
    url: Option<String>,
    #[serde(default)]
    thumbnail_url: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    description: Option<String>,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfLinks {
    #[serde(default)]
    wiki_url: Option<String>,
    #[serde(default)]
    issues_url: Option<String>,
    #[serde(default)]
    source_url: Option<String>,
}

#[derive(Deserialize, Debug)]
struct CfAuthor {
    name: String,
}

#[derive(Deserialize, Debug)]
struct CfCategory {
    name: String,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfFileIndex {
    #[serde(default)]
    game_version: Option<String>,
    #[serde(default)]
    mod_loader: Option<u32>,
}

#[derive(Deserialize, Debug, Clone, Default)]
#[serde(rename_all = "camelCase")]
struct CfFile {
    id: u64,
    #[serde(default)]
    mod_id: Option<u64>,
    #[serde(default)]
    display_name: Option<String>,
    file_name: String,
    #[serde(default)]
    release_type: Option<u32>,
    #[serde(default)]
    file_date: Option<String>,
    #[serde(default)]
    download_count: Option<u64>,
    #[serde(default)]
    download_url: Option<String>,
    #[serde(default)]
    file_length: Option<u64>,
    #[serde(default)]
    hashes: Option<Vec<CfHash>>,
    #[serde(default)]
    game_versions: Option<Vec<String>>,
    #[serde(default)]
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
    relation_type: u32, // 3 = RequiredDependency, 2 = OptionalDependency, 5 = Incompatible
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfModpackManifest {
    #[serde(default)]
    minecraft: CfModpackMinecraft,
    #[serde(default)]
    overrides: Option<String>,
    #[serde(default)]
    files: Vec<CfModpackManifestFile>,
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfModpackMinecraft {
    #[serde(default)]
    version: String,
    #[serde(default)]
    mod_loaders: Vec<CfModpackLoader>,
}

#[derive(Deserialize, Debug, Default)]
struct CfModpackLoader {
    #[serde(default)]
    id: String,
    #[serde(default)]
    primary: bool,
}

#[derive(Deserialize, Debug)]
struct CfModpackManifestFile {
    #[serde(rename = "projectID")]
    #[allow(dead_code)]
    project_id: u64,
    #[serde(rename = "fileID")]
    file_id: u64,
    #[serde(default)]
    required: Option<bool>,
}

fn builtin_api_key() -> Option<&'static str> {
    option_env!("AETHERIUM_CURSEFORGE_API_KEY")
        .or(option_env!("CURSEFORGE_API_KEY"))
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

pub fn has_builtin_api_key() -> bool {
    builtin_api_key().is_some()
}

fn resolve_api_key<'a>(api_key: Option<&'a str>, builtin: Option<&'a str>) -> AppResult<&'a str> {
    api_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| builtin.map(str::trim).filter(|s| !s.is_empty()))
        .ok_or_else(|| {
            AppError::from(
                "CurseForge API Key chưa được cấu hình. Vui lòng nhập x-api-key trong Cài đặt hoặc chuyển sang Modrinth (không cần API Key). / CurseForge API Key is not configured; enter it in Settings or use Modrinth.",
            )
        })
}

fn require_api_key(api_key: Option<&str>) -> AppResult<&str> {
    resolve_api_key(api_key, builtin_api_key())
}

fn validate_curseforge_numeric_id(raw: &str) -> AppResult<u64> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 20 || !trimmed.bytes().all(|b| b.is_ascii_digit()) {
        return Err(AppError::from("Invalid CurseForge project or file ID"));
    }
    let parsed = trimmed
        .parse::<u64>()
        .map_err(|_| AppError::from("Invalid CurseForge project or file ID"))?;
    if parsed == 0 {
        return Err(AppError::from("Invalid CurseForge project or file ID"));
    }
    Ok(parsed)
}

pub(crate) fn validate_curseforge_download_url(raw: &str) -> AppResult<String> {
    validate_modrinth_download_url(raw)
}

fn sanitize_curseforge_filename(raw: &str, fallback: &str) -> AppResult<String> {
    let trimmed_raw = raw.trim();
    if trimmed_raw.contains("..")
        || trimmed_raw.contains('/')
        || trimmed_raw.contains('\\')
        || trimmed_raw.contains(':')
        || trimmed_raw.chars().any(|c| c.is_control())
    {
        return Err(AppError::from(format!("Unsafe CurseForge filename '{}'", raw)));
    }
    let chosen = if trimmed_raw.is_empty() {
        fallback.trim()
    } else {
        trimmed_raw
    };
    if chosen.is_empty()
        || chosen == "."
        || chosen == ".."
        || chosen.contains('/')
        || chosen.contains('\\')
        || chosen.contains(':')
        || chosen.chars().any(|c| c.is_control())
    {
        return Err(AppError::from(format!("Unsafe CurseForge filename '{}'", raw)));
    }
    Ok(chosen.to_string())
}

fn sanitize_relative_path(raw: &str) -> Option<PathBuf> {
    let normalized = raw.replace('\\', "/");
    if normalized.contains(':') || normalized.contains('\0') {
        return None;
    }
    let mut rel = PathBuf::new();
    for comp in Path::new(&normalized).components() {
        match comp {
            std::path::Component::Normal(seg) => rel.push(seg),
            std::path::Component::CurDir => {}
            _ => return None,
        }
    }
    if rel.as_os_str().is_empty() {
        None
    } else {
        Some(rel)
    }
}

fn class_id_for_type(project_type: &str) -> u32 {
    match project_type.trim().to_ascii_lowercase().as_str() {
        "resourcepack" => 12,
        "modpack" => 4471,
        "shader" => 6552,
        _ => 6,
    }
}

fn project_type_for_class_id(class_id: Option<u32>, fallback: &str) -> String {
    match class_id {
        Some(12) => "resourcepack".to_string(),
        Some(4471) => "modpack".to_string(),
        Some(6552) => "shader".to_string(),
        Some(6) => "mod".to_string(),
        _ => fallback.trim().to_ascii_lowercase(),
    }
}

fn target_subdir_for_project_type(project_type: &str) -> &'static str {
    match project_type.trim().to_ascii_lowercase().as_str() {
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        _ => "mods",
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

fn loader_name_from_id(id: u32) -> Option<&'static str> {
    match id {
        1 => Some("forge"),
        4 => Some("fabric"),
        5 => Some("quilt"),
        6 => Some("neoforge"),
        _ => None,
    }
}

fn sort_field_for_index(sort_by: Option<&str>, has_query: bool) -> u32 {
    match sort_by
        .map(str::trim)
        .unwrap_or("relevance")
        .to_ascii_lowercase()
        .as_str()
    {
        "downloads" => 6,
        "updated" => 3,
        "newest" => 11,
        "follows" => 2,
        _ => {
            if has_query {
                2
            } else {
                1
            }
        }
    }
}

fn release_type_name(rt: Option<u32>) -> &'static str {
    match rt {
        Some(2) => "beta",
        Some(3) => "alpha",
        _ => "release",
    }
}

fn split_game_versions_and_loaders(raw: &[String]) -> (Vec<String>, Vec<String>) {
    let mut versions = Vec::new();
    let mut loaders = Vec::new();
    let mut seen_ver = HashSet::new();
    let mut seen_ldr = HashSet::new();

    for entry in raw {
        let trimmed = entry.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_ascii_lowercase();
        if matches!(
            lower.as_str(),
            "forge" | "fabric" | "neoforge" | "quilt" | "liteloader" | "rift" | "iris" | "optifine"
        ) {
            if seen_ldr.insert(lower.clone()) {
                loaders.push(lower);
            }
        } else if matches!(lower.as_str(), "client" | "server") {
            continue;
        } else if seen_ver.insert(trimmed.to_string()) {
            versions.push(trimmed.to_string());
        }
    }
    (versions, loaders)
}

fn collect_mod_versions_and_loaders(m: &CfMod) -> (Vec<String>, Vec<String>) {
    let mut mc_set = BTreeSet::new();
    let mut ldr_set = BTreeSet::new();

    if let Some(indexes) = &m.latest_files_indexes {
        for idx in indexes {
            if let Some(ref gv) = idx.game_version {
                let clean = gv.trim();
                if !clean.is_empty() {
                    mc_set.insert(clean.to_string());
                }
            }
            if let Some(lid) = idx.mod_loader {
                if let Some(name) = loader_name_from_id(lid) {
                    ldr_set.insert(name.to_string());
                }
            }
        }
    }

    if let Some(files) = &m.latest_files {
        for f in files {
            if let Some(ref raw_gvs) = f.game_versions {
                let (gvs, ldrs) = split_game_versions_and_loaders(raw_gvs);
                for gv in gvs {
                    mc_set.insert(gv);
                }
                for ldr in ldrs {
                    ldr_set.insert(ldr);
                }
            }
        }
    }

    (
        mc_set.into_iter().rev().collect(),
        ldr_set.into_iter().collect(),
    )
}

fn extract_sha1(file: &CfFile) -> Option<String> {
    file.hashes
        .as_ref()
        .and_then(|hs| hs.iter().find(|h| h.algo == 1))
        .map(|h| h.value.clone())
}

fn api_client() -> reqwest::Client {
    shared_http_client().clone()
}

fn map_cf_http_error(status: reqwest::StatusCode, body: &str, context: &str) -> AppError {
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return AppError::from(
            "CurseForge API Key không hợp lệ hoặc bị từ chối (HTTP 401/403). / Invalid or unauthorized CurseForge API key (HTTP 401/403).",
        );
    }
    AppError::from(format!("{} (HTTP {}): {}", context, status.as_u16(), body))
}

/// Searches CurseForge Core API v1 (`/v1/mods/search`) using the configured `x-api-key`.
pub async fn search_curseforge(
    api_key: Option<&str>,
    params: &CurseForgeSearchParams,
) -> AppResult<Vec<ContentItem>> {
    let key = require_api_key(api_key)?;
    let client = api_client();
    let class_id = class_id_for_type(&params.project_type).to_string();
    let page_size = params.limit.clamp(1, 50).to_string();
    let index = params.offset.min(9950).to_string();
    let trimmed_query = params.query.trim();
    let sort_field = sort_field_for_index(params.sort_by.as_deref(), !trimmed_query.is_empty()).to_string();

    let mut query_params: Vec<(&str, String)> = vec![
        ("gameId", MINECRAFT_GAME_ID.to_string()),
        ("classId", class_id),
        ("searchFilter", trimmed_query.to_string()),
        ("sortField", sort_field),
        ("sortOrder", "desc".to_string()),
        ("index", index),
        ("pageSize", page_size),
    ];

    if let Some(first_ver) = params
        .mc_versions
        .iter()
        .map(|v| v.trim())
        .find(|v| !v.is_empty())
    {
        query_params.push(("gameVersion", first_ver.to_string()));
    }

    if matches!(
        params.project_type.trim().to_ascii_lowercase().as_str(),
        "mod" | "modpack"
    ) {
        if let Some(lid) = params.loaders.iter().find_map(|l| loader_id_from_slug(l)) {
            query_params.push(("modLoaderType", lid.to_string()));
        }
    }

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client
            .get(format!("{}/mods/search", CURSEFORGE_API_BASE))
            .header("x-api-key", key)
            .header("Accept", "application/json")
            .query(&query_params)
            .send(),
    )
    .await
    .map_err(|_| AppError::from("CurseForge search request timed out"))??;

    if !resp.status().is_success() {
        let status = resp.status();
        let err = resp.text().await.unwrap_or_default();
        return Err(map_cf_http_error(status, &err, "CurseForge search failed"));
    }

    let parsed: CfSearchResponse = resp.json().await?;
    Ok(parsed
        .data
        .into_iter()
        .map(|m| {
            let (game_versions, loaders) = collect_mod_versions_and_loaders(&m);
            let author = m
                .authors
                .as_ref()
                .and_then(|a| a.first())
                .map(|a| a.name.clone())
                .unwrap_or_else(|| "Unknown".to_string());
            let categories: Vec<String> = m
                .categories
                .unwrap_or_default()
                .into_iter()
                .map(|c| c.name)
                .collect();
            let ptype = project_type_for_class_id(m.class_id, &params.project_type);

            ContentItem {
                id: m.id.to_string(),
                slug: m.slug,
                title: m.name,
                description: m.summary.unwrap_or_default(),
                author,
                downloads: m.download_count.unwrap_or(0),
                follows: m.thumbs_up_count.unwrap_or(0),
                updated_at: m.date_modified.or(m.date_released),
                client_side: None,
                server_side: None,
                icon_url: m.logo.and_then(|l| l.url.or(l.thumbnail_url)),
                project_type: ptype,
                source: "CurseForge".to_string(),
                latest_version_id: m.main_file_id.map(|id| id.to_string()),
                categories,
                game_versions,
                loaders,
                selected_version_id: None,
            }
        })
        .collect())
}

/// Fetches detailed CurseForge mod metadata (`/v1/mods/{id}`) and HTML description (`/v1/mods/{id}/description`).
pub async fn get_curseforge_project_details(
    api_key: Option<&str>,
    mod_id: &str,
) -> AppResult<ContentProjectDetails> {
    let key = require_api_key(api_key)?;
    let safe_id = validate_curseforge_numeric_id(mod_id)?;
    let client = api_client();

    let mod_url = format!("{}/mods/{}", CURSEFORGE_API_BASE, safe_id);
    let desc_url = format!("{}/mods/{}/description", CURSEFORGE_API_BASE, safe_id);

    let (mod_res, desc_res) = tokio::join!(
        tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client
                .get(&mod_url)
                .header("x-api-key", key)
                .header("Accept", "application/json")
                .send()
        ),
        tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client
                .get(&desc_url)
                .header("x-api-key", key)
                .header("Accept", "application/json")
                .send()
        )
    );

    let mod_resp = mod_res
        .map_err(|_| AppError::from("CurseForge project request timed out"))??;
    if !mod_resp.status().is_success() {
        let status = mod_resp.status();
        let err = mod_resp.text().await.unwrap_or_default();
        return Err(map_cf_http_error(
            status,
            &err,
            "Failed to fetch CurseForge project details",
        ));
    }

    let parsed_mod: CfSingleModResponse = mod_resp.json().await?;
    let m = parsed_mod.data;

    let mut body_html = m.summary.clone().unwrap_or_default();
    if let Ok(Ok(desc_resp)) = desc_res {
        if desc_resp.status().is_success() {
            if let Ok(parsed_desc) = desc_resp.json::<CfDescriptionResponse>().await {
                if !parsed_desc.data.trim().is_empty() {
                    body_html = parsed_desc.data;
                }
            }
        }
    }

    let (game_versions, loaders) = collect_mod_versions_and_loaders(&m);
    let ptype = project_type_for_class_id(m.class_id, "mod");
    let summary = m.summary.unwrap_or_default();
    let categories: Vec<String> = m
        .categories
        .unwrap_or_default()
        .into_iter()
        .map(|c| c.name)
        .collect();
    let gallery: Vec<ProjectGalleryImage> = m
        .screenshots
        .unwrap_or_default()
        .into_iter()
        .enumerate()
        .filter_map(|(idx, s)| {
            let url = s.url.or(s.thumbnail_url)?;
            Some(ProjectGalleryImage {
                url,
                title: s.title,
                description: s.description,
                featured: idx == 0,
                ordering: idx as i64,
            })
        })
        .collect();

    Ok(ContentProjectDetails {
        id: m.id.to_string(),
        slug: m.slug,
        title: m.name,
        description: summary,
        body: body_html,
        project_type: ptype,
        downloads: m.download_count.unwrap_or(0),
        followers: m.thumbs_up_count.unwrap_or(0),
        categories,
        additional_categories: Vec::new(),
        loaders,
        game_versions,
        client_side: None,
        server_side: None,
        icon_url: m.logo.and_then(|l| l.url.or(l.thumbnail_url)),
        published: m.date_created.or(m.date_released),
        updated: m.date_modified,
        license_id: None,
        license_name: None,
        source_url: m.links.as_ref().and_then(|l| l.source_url.clone()),
        issues_url: m.links.as_ref().and_then(|l| l.issues_url.clone()),
        wiki_url: m.links.and_then(|l| l.wiki_url),
        discord_url: None,
        gallery,
    })
}

fn map_cf_file_to_version(mod_id: u64, f: CfFile) -> ContentProjectVersion {
    let raw_gvs = f.game_versions.unwrap_or_default();
    let (game_versions, loaders) = split_game_versions_and_loaders(&raw_gvs);
    let version_number = f
        .display_name
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&f.file_name)
        .to_string();
    let name = version_number.clone();

    let files = match f.download_url {
        Some(url) if !url.trim().is_empty() => vec![ProjectVersionFile {
            url,
            filename: f.file_name,
            primary: true,
            size: f.file_length.unwrap_or(0),
        }],
        _ => vec![ProjectVersionFile {
            url: String::new(),
            filename: f.file_name,
            primary: true,
            size: f.file_length.unwrap_or(0),
        }],
    };

    let dependencies = f
        .dependencies
        .unwrap_or_default()
        .into_iter()
        .filter_map(|d| {
            let dtype = match d.relation_type {
                3 => "required",
                2 => "optional",
                5 => "incompatible",
                _ => return None,
            };
            Some(ProjectVersionDependency {
                version_id: None,
                project_id: Some(d.mod_id.to_string()),
                dependency_type: dtype.to_string(),
            })
        })
        .collect();

    ContentProjectVersion {
        id: f.id.to_string(),
        project_id: f.mod_id.unwrap_or(mod_id).to_string(),
        name,
        version_number,
        changelog: None,
        version_type: release_type_name(f.release_type).to_string(),
        game_versions,
        loaders,
        date_published: f.file_date.unwrap_or_default(),
        downloads: f.download_count.unwrap_or(0),
        featured: f.release_type == Some(1),
        files,
        dependencies,
    }
}

/// Lists published files for a CurseForge mod (`/v1/mods/{id}/files`).
pub async fn list_curseforge_project_versions(
    api_key: Option<&str>,
    mod_id: &str,
) -> AppResult<Vec<ContentProjectVersion>> {
    let key = require_api_key(api_key)?;
    let safe_id = validate_curseforge_numeric_id(mod_id)?;
    let client = api_client();

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(25),
        client
            .get(format!("{}/mods/{}/files", CURSEFORGE_API_BASE, safe_id))
            .header("x-api-key", key)
            .header("Accept", "application/json")
            .query(&[("pageSize", "50")])
            .send(),
    )
    .await
    .map_err(|_| AppError::from("CurseForge versions request timed out"))??;

    if !resp.status().is_success() {
        let status = resp.status();
        let err = resp.text().await.unwrap_or_default();
        return Err(map_cf_http_error(
            status,
            &err,
            "Failed to fetch CurseForge files",
        ));
    }

    let parsed: CfFilesResponse = resp.json().await?;
    Ok(parsed
        .data
        .into_iter()
        .map(|f| map_cf_file_to_version(safe_id, f))
        .collect())
}

async fn fetch_cf_file_by_id(
    client: &reqwest::Client,
    key: &str,
    mod_id: u64,
    file_id: u64,
) -> AppResult<CfFile> {
    let url = format!("{}/mods/{}/files/{}", CURSEFORGE_API_BASE, mod_id, file_id);
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client
            .get(&url)
            .header("x-api-key", key)
            .header("Accept", "application/json")
            .send(),
    )
    .await
    .map_err(|_| AppError::from("CurseForge file lookup timed out"))??;

    if !resp.status().is_success() {
        let status = resp.status();
        let err = resp.text().await.unwrap_or_default();
        return Err(map_cf_http_error(
            status,
            &err,
            "Failed to fetch CurseForge file metadata",
        ));
    }
    let parsed: CfSingleFileResponse = resp.json().await?;
    Ok(parsed.data)
}

async fn fetch_compatible_cf_file(
    client: &reqwest::Client,
    key: &str,
    mod_id: u64,
    mc_version: &str,
    loader: &ModLoaderType,
    is_mod_like: bool,
) -> AppResult<CfFile> {
    let url = format!("{}/mods/{}/files", CURSEFORGE_API_BASE, mod_id);
    let clean_mc = mc_version.trim();

    if !clean_mc.is_empty() {
        let mut params: Vec<(&str, String)> = vec![
            ("gameVersion", clean_mc.to_string()),
            ("pageSize", "20".to_string()),
        ];
        if is_mod_like {
            if let Some(lid) = mod_loader_type_id(loader) {
                params.push(("modLoaderType", lid.to_string()));
            }
        }
        if let Ok(Ok(resp)) = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client
                .get(&url)
                .header("x-api-key", key)
                .header("Accept", "application/json")
                .query(&params)
                .send(),
        )
        .await
        {
            if resp.status().is_success() {
                if let Ok(files) = resp.json::<CfFilesResponse>().await {
                    if let Some(best) = pick_best_cf_file(files.data) {
                        return Ok(best);
                    }
                }
            }
        }
    }

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client
            .get(&url)
            .header("x-api-key", key)
            .header("Accept", "application/json")
            .query(&[("pageSize", "20")])
            .send(),
    )
    .await
    .map_err(|_| AppError::from("CurseForge files request timed out"))??;

    if !resp.status().is_success() {
        let status = resp.status();
        let err = resp.text().await.unwrap_or_default();
        return Err(map_cf_http_error(
            status,
            &err,
            "Failed to fetch CurseForge files",
        ));
    }

    let parsed: CfFilesResponse = resp.json().await?;
    pick_best_cf_file(parsed.data).ok_or_else(|| {
        AppError::from(format!(
            "Không tìm thấy file khả dụng trên CurseForge cho project '{}' (tác giả có thể đã tắt tải qua API bên thứ ba). / No downloadable CurseForge file available for mod '{}'.",
            mod_id, mod_id
        ))
    })
}

fn pick_best_cf_file(files: Vec<CfFile>) -> Option<CfFile> {
    files
        .into_iter()
        .filter(|f| {
            f.download_url
                .as_deref()
                .map(|u| !u.trim().is_empty())
                .unwrap_or(false)
        })
        .max_by_key(|f| match f.release_type {
            Some(1) => 30,
            Some(2) => 20,
            _ => 10,
        })
}

async fn fetch_cf_files_batch(
    client: &reqwest::Client,
    key: &str,
    file_ids: &[u64],
) -> AppResult<Vec<CfFile>> {
    let mut results = Vec::new();
    for chunk in file_ids.chunks(100) {
        let body = serde_json::json!({ "fileIds": chunk });
        let resp = tokio::time::timeout(
            std::time::Duration::from_secs(25),
            client
                .post(format!("{}/mods/files", CURSEFORGE_API_BASE))
                .header("x-api-key", key)
                .header("Accept", "application/json")
                .json(&body)
                .send(),
        )
        .await
        .map_err(|_| AppError::from("CurseForge batch file lookup timed out"))??;

        if !resp.status().is_success() {
            let status = resp.status();
            let err = resp.text().await.unwrap_or_default();
            return Err(map_cf_http_error(
                status,
                &err,
                "CurseForge batch file lookup failed",
            ));
        }

        let parsed: CfFilesResponse = resp.json().await?;
        results.extend(parsed.data);
    }
    Ok(results)
}

fn apply_cf_modpack_loader(instance: &mut InstanceConfig, manifest: &CfModpackManifest) {
    let mc_ver = manifest.minecraft.version.trim();
    if !mc_ver.is_empty() {
        instance.mc_version = mc_ver.to_string();
    }
    let chosen_loader = manifest
        .minecraft
        .mod_loaders
        .iter()
        .find(|l| l.primary)
        .or_else(|| manifest.minecraft.mod_loaders.first());

    if let Some(ldr) = chosen_loader {
        let raw_id = ldr.id.trim();
        if let Some((kind, ver)) = raw_id.split_once('-') {
            let parsed_kind = match kind.to_ascii_lowercase().as_str() {
                "neoforge" => Some(ModLoaderType::NeoForge),
                "forge" => Some(ModLoaderType::Forge),
                "fabric" => Some(ModLoaderType::Fabric),
                "quilt" => Some(ModLoaderType::Quilt),
                _ => None,
            };
            if let Some(loader_type) = parsed_kind {
                instance.loader = loader_type;
                let clean_ver = ver.trim();
                if !clean_ver.is_empty() {
                    instance.loader_version = Some(clean_ver.to_string());
                }
            }
        }
    }
}

async fn install_curseforge_modpack_archive(
    app: Option<&tauri::AppHandle>,
    client: &reqwest::Client,
    key: &str,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    primary_file: CfFile,
    primary_url: String,
    primary_sha1: Option<String>,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let safe_zip_name = sanitize_curseforge_filename(&primary_file.file_name, "modpack.zip")?;
    let instance_dir = data_root.join("instances").join(&instance.id);
    let mc_dir = instance_dir.join(".minecraft");
    let tmp_dir = instance_dir.join("tmp");
    std::fs::create_dir_all(&mc_dir)?;
    std::fs::create_dir_all(&tmp_dir)?;
    let zip_dest = tmp_dir.join(&safe_zip_name);
    let dl_size = primary_file.file_length.unwrap_or(0);
    let task_id = format!("cf-modpack-dl-{}", item.id);

    if let Some(app_handle) = app {
        let _ = app_handle.emit(
            "download-progress",
            DownloadTaskProgress {
                task_id: task_id.clone(),
                title: format!("Downloading Modpack archive: {}", item.title),
                completed_files: 0,
                total_files: 1,
                bytes_downloaded: 0,
                total_bytes: dl_size,
                speed_bps: 0,
                status: "downloading".to_string(),
            },
        );
    }

    let engine = DownloadEngine::new(concurrency);
    let download_res = engine
        .download_file(&primary_url, &zip_dest, primary_sha1.as_deref(), None)
        .await;
    let downloaded_len = match download_res {
        Ok(len) => len,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&tmp_dir);
            return Err(err);
        }
    };

    if let Some(app_handle) = app {
        let _ = app_handle.emit(
            "download-progress",
            DownloadTaskProgress {
                task_id,
                title: format!("Extracting Modpack: {}", item.title),
                completed_files: 1,
                total_files: 1,
                bytes_downloaded: downloaded_len,
                total_bytes: downloaded_len.max(dl_size),
                speed_bps: downloaded_len,
                status: "completed".to_string(),
            },
        );
    }

    let zip_owned = zip_dest.clone();
    let mc_dir_clone = mc_dir.clone();
    let manifest_res: AppResult<CfModpackManifest> = tokio::task::spawn_blocking(move || {
        const MAX_MANIFEST_BYTES: u64 = 16 * 1024 * 1024;
        const MAX_OVERRIDE_ENTRY_BYTES: u64 = 64 * 1024 * 1024;
        const MAX_OVERRIDE_TOTAL_BYTES: u64 = 512 * 1024 * 1024;

        let file = File::open(&zip_owned)?;
        let mut archive = zip::ZipArchive::new(file)?;

        let mut manifest_str = String::new();
        {
            let entry = archive.by_name("manifest.json").map_err(|_| {
                AppError::from("Invalid CurseForge modpack archive: missing manifest.json")
            })?;
            let n = entry
                .take(MAX_MANIFEST_BYTES + 1)
                .read_to_string(&mut manifest_str)?;
            if n as u64 > MAX_MANIFEST_BYTES {
                return Err(AppError::from("CurseForge manifest.json exceeds 16 MB safety limit"));
            }
        }
        let manifest: CfModpackManifest = serde_json::from_str(&manifest_str)?;
        let overrides_prefix = {
            let raw = manifest.overrides.as_deref().unwrap_or("overrides").trim().trim_matches('/');
            if raw.is_empty() {
                "overrides/".to_string()
            } else {
                format!("{}/", raw)
            }
        };

        let mut total_overrides: u64 = 0;
        for i in 0..archive.len() {
            let entry = archive.by_index(i)?;
            let raw_name = entry.name().replace('\\', "/");
            let Some(rel_raw) = raw_name.strip_prefix(&overrides_prefix) else {
                continue;
            };
            let Some(rel) = sanitize_relative_path(rel_raw) else {
                continue;
            };
            let out_path = mc_dir_clone.join(&rel);
            if entry.is_dir() || raw_name.ends_with('/') {
                std::fs::create_dir_all(&out_path)?;
            } else {
                if let Some(parent) = out_path.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                let mut out = File::create(&out_path)?;
                let copied = io::copy(&mut entry.take(MAX_OVERRIDE_ENTRY_BYTES + 1), &mut out)?;
                if copied > MAX_OVERRIDE_ENTRY_BYTES {
                    drop(out);
                    let _ = std::fs::remove_file(&out_path);
                    return Err(AppError::from("Modpack override file exceeds 64 MB safety limit"));
                }
                total_overrides = total_overrides.saturating_add(copied);
                if total_overrides > MAX_OVERRIDE_TOTAL_BYTES {
                    return Err(AppError::from("Modpack overrides exceed 512 MB safety limit"));
                }
            }
        }

        Ok(manifest)
    })
    .await
    .map_err(|e| AppError::from(format!("CurseForge modpack extraction panicked: {}", e)))?;

    let _ = std::fs::remove_dir_all(&tmp_dir);
    let manifest = manifest_res?;

    apply_cf_modpack_loader(instance, &manifest);

    let file_ids: Vec<u64> = manifest
        .files
        .iter()
        .filter(|f| f.required.unwrap_or(true))
        .map(|f| f.file_id)
        .collect();

    if !file_ids.is_empty() {
        let resolved_files = fetch_cf_files_batch(client, key, &file_ids).await?;
        let mods_dir = mc_dir.join("mods");
        tokio::fs::create_dir_all(&mods_dir).await?;

        let mut download_items = Vec::new();
        for cf_file in resolved_files {
            let Some(raw_url) = cf_file.download_url.as_deref() else {
                continue;
            };
            let Ok(safe_url) = validate_curseforge_download_url(raw_url) else {
                continue;
            };
            let Ok(safe_name) = sanitize_curseforge_filename(&cf_file.file_name, "mod.jar") else {
                continue;
            };
            let dest = mods_dir.join(&safe_name);
            download_items.push(DownloadItem {
                url: safe_url,
                dest,
                sha1: extract_sha1(&cf_file),
                size: cf_file.file_length,
            });
        }

        if !download_items.is_empty() {
            engine
                .download_all(
                    download_items,
                    app,
                    &format!("cf-modpack-{}", instance.id),
                    &format!("Installing Modpack: {}", instance.name),
                )
                .await?;
        }
    }

    Ok(InstalledModFile {
        file_name: safe_zip_name,
        enabled: true,
        size_bytes: primary_file.file_length.unwrap_or(downloaded_len),
        sha1: primary_sha1.unwrap_or_default(),
        update_available: false,
        latest_version_id: Some(primary_file.id.to_string()),
        latest_file_url: Some(primary_url),
        display_name: Some(item.title.clone()),
        ..Default::default()
    })
}

/// Downloads a CurseForge item (mod, resourcepack, shader, or modpack) and required dependencies into the instance.
pub async fn install_curseforge_item(
    app: Option<&tauri::AppHandle>,
    api_key: Option<&str>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    Box::pin(async move {
        let key = require_api_key(api_key)?;
        let mod_id = validate_curseforge_numeric_id(&item.id)?;
        let client = api_client();
        let project_type_lower = item.project_type.trim().to_ascii_lowercase();
        let is_modpack = project_type_lower == "modpack";
        let is_mod_like = matches!(project_type_lower.as_str(), "mod" | "modpack");

        let explicit_fid = item
            .selected_version_id
            .as_deref()
            .and_then(|v| validate_curseforge_numeric_id(v).ok());

        let primary_file = if let Some(fid) = explicit_fid {
            fetch_cf_file_by_id(&client, key, mod_id, fid).await?
        } else {
            fetch_compatible_cf_file(
                &client,
                key,
                mod_id,
                &instance.mc_version,
                &instance.loader,
                is_mod_like,
            )
            .await?
        };

        let raw_primary_url = primary_file.download_url.clone().ok_or_else(|| {
            AppError::from(
                "Tệp CurseForge này không cho phép tải trực tiếp qua API (tác giả đã tắt 3rd-party distribution). / This CurseForge file does not expose a 3rd-party API download URL.",
            )
        })?;
        let primary_url = validate_curseforge_download_url(&raw_primary_url)?;
        let primary_sha1 = extract_sha1(&primary_file);

        if is_modpack {
            return install_curseforge_modpack_archive(
                app,
                &client,
                key,
                data_root,
                instance,
                item,
                primary_file,
                primary_url,
                primary_sha1,
                concurrency,
            )
            .await;
        }

        let safe_primary_name = sanitize_curseforge_filename(&primary_file.file_name, "mod.jar")?;
        let mc_dir = data_root.join("instances").join(&instance.id).join(".minecraft");
        let dest_dir = mc_dir.join(target_subdir_for_project_type(&project_type_lower));
        tokio::fs::create_dir_all(&dest_dir).await?;

        let primary_dest = dest_dir.join(&safe_primary_name);
        let mut downloads = vec![DownloadItem {
            url: primary_url.clone(),
            dest: primary_dest.clone(),
            sha1: primary_sha1.clone(),
            size: primary_file.file_length,
        }];

        let mut visited: HashSet<u64> = HashSet::new();
        visited.insert(mod_id);

        if project_type_lower == "mod" {
            if let Some(deps) = &primary_file.dependencies {
                for dep in deps {
                    if dep.relation_type != 3 || !visited.insert(dep.mod_id) {
                        continue;
                    }
                    if let Ok(df) = fetch_compatible_cf_file(
                        &client,
                        key,
                        dep.mod_id,
                        &instance.mc_version,
                        &instance.loader,
                        true,
                    )
                    .await
                    {
                        if let Some(raw_dep_url) = df.download_url.as_deref() {
                            if let (Ok(dep_url), Ok(dep_name)) = (
                                validate_curseforge_download_url(raw_dep_url),
                                sanitize_curseforge_filename(&df.file_name, "dep.jar"),
                            ) {
                                let dep_dest = mc_dir.join("mods").join(&dep_name);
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
            }
        }

        let engine = DownloadEngine::new(concurrency);
        engine
            .download_all(
                downloads,
                app,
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
            file_name: safe_primary_name,
            enabled: true,
            size_bytes: bytes.len() as u64,
            sha1,
            update_available: false,
            latest_version_id: Some(primary_file.id.to_string()),
            latest_file_url: Some(primary_url),
            display_name: Some(item.title.clone()),
            ..Default::default()
        })
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_require_api_key_rejects_empty_and_whitespace() {
        assert!(resolve_api_key(None, None).is_err());
        assert!(resolve_api_key(Some(""), None).is_err());
        assert!(resolve_api_key(Some("   \t\n "), Some("  ")).is_err());
        assert_eq!(resolve_api_key(Some("  test-key-value  "), None).unwrap(), "test-key-value");
    }

    #[test]
    fn test_resolve_api_key_prefers_settings_over_builtin() {
        assert_eq!(
            resolve_api_key(Some("custom-key"), Some("builtin-key")).unwrap(),
            "custom-key"
        );
        assert_eq!(
            resolve_api_key(None, Some("  builtin-key  ")).unwrap(),
            "builtin-key"
        );
        assert_eq!(
            resolve_api_key(Some("   "), Some("builtin-key")).unwrap(),
            "builtin-key"
        );
        assert!(resolve_api_key(None, None).is_err());
    }

    #[test]
    fn test_validate_curseforge_numeric_id() {
        assert_eq!(validate_curseforge_numeric_id("238222").unwrap(), 238222);
        assert_eq!(validate_curseforge_numeric_id(" 12345 ").unwrap(), 12345);
        assert!(validate_curseforge_numeric_id("").is_err());
        assert!(validate_curseforge_numeric_id("0").is_err());
        assert!(validate_curseforge_numeric_id("../etc").is_err());
        assert!(validate_curseforge_numeric_id("238222?admin=1").is_err());
        assert!(validate_curseforge_numeric_id("sodium").is_err());
    }

    #[test]
    fn test_class_id_loader_and_sort_mappings() {
        assert_eq!(class_id_for_type("mod"), 6);
        assert_eq!(class_id_for_type("modpack"), 4471);
        assert_eq!(class_id_for_type("resourcepack"), 12);
        assert_eq!(class_id_for_type("shader"), 6552);

        assert_eq!(project_type_for_class_id(Some(4471), "mod"), "modpack");
        assert_eq!(project_type_for_class_id(Some(12), "mod"), "resourcepack");
        assert_eq!(project_type_for_class_id(Some(6552), "mod"), "shader");

        assert_eq!(loader_id_from_slug("forge"), Some(1));
        assert_eq!(loader_id_from_slug("fabric"), Some(4));
        assert_eq!(loader_id_from_slug("quilt"), Some(5));
        assert_eq!(loader_id_from_slug("neoforge"), Some(6));
        assert_eq!(loader_id_from_slug("vanilla"), None);

        assert_eq!(sort_field_for_index(Some("downloads"), false), 6);
        assert_eq!(sort_field_for_index(Some("updated"), false), 3);
        assert_eq!(sort_field_for_index(Some("newest"), false), 11);
        assert_eq!(sort_field_for_index(Some("relevance"), true), 2);
        assert_eq!(sort_field_for_index(Some("relevance"), false), 1);
    }

    #[test]
    fn test_sanitize_curseforge_filename_and_url_ssrf() {
        assert_eq!(
            sanitize_curseforge_filename("jei-1.21.1-neoforge.jar", "mod.jar").unwrap(),
            "jei-1.21.1-neoforge.jar"
        );
        assert!(sanitize_curseforge_filename("../../evil.jar", "mod.jar").is_err());
        assert!(sanitize_curseforge_filename("sub\\evil.jar", "mod.jar").is_err());
        assert!(sanitize_curseforge_filename("C:evil.jar", "mod.jar").is_err());
        assert!(validate_curseforge_download_url("https://edge.forgecdn.net/files/5000/123/jei.jar").is_ok());
        assert!(validate_curseforge_download_url("http://edge.forgecdn.net/files/1/jei.jar").is_err());
        assert!(validate_curseforge_download_url("https://127.0.0.1/mod.jar").is_err());
        assert!(validate_curseforge_download_url("https://169.254.169.254/latest").is_err());
    }

    #[test]
    fn test_split_game_versions_and_loaders() {
        let raw = vec![
            "1.21.1".to_string(),
            "NeoForge".to_string(),
            "Fabric".to_string(),
            "Client".to_string(),
            "1.21.1".to_string(),
            "1.20.1".to_string(),
        ];
        let (versions, loaders) = split_game_versions_and_loaders(&raw);
        assert_eq!(versions, vec!["1.21.1".to_string(), "1.20.1".to_string()]);
        assert_eq!(loaders, vec!["neoforge".to_string(), "fabric".to_string()]);
    }
}
