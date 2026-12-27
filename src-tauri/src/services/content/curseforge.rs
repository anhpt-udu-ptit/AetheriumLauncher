use std::collections::{BTreeSet, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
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
    pub categories: Vec<String>,
    pub sort_by: Option<String>,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CurseForgeCategoryItem {
    pub id: u32,
    pub name: String,
    pub slug: String,
    pub class_id: u32,
}

#[derive(Deserialize, Debug)]
struct CfSearchResponse {
    data: Vec<CfMod>,
}

#[derive(Deserialize, Debug)]
struct CfCategoriesResponse {
    data: Vec<CfCategory>,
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

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct CfCategory {
    #[serde(default)]
    id: Option<u32>,
    name: String,
    #[serde(default)]
    slug: Option<String>,
    #[serde(default)]
    class_id: Option<u32>,
    #[serde(default)]
    is_class: Option<bool>,
    #[serde(default)]
    display_index: Option<i32>,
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
    #[serde(default)]
    recommended_ram: Option<u32>,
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
    project_id: u64,
    #[serde(rename = "fileID")]
    file_id: u64,
    #[serde(default)]
    required: Option<bool>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
enum CfEndpoint {
    Direct { base_url: String, api_key: String },
    Proxy { base_url: String },
}

impl CfEndpoint {
    fn base_url(&self) -> &str {
        match self {
            CfEndpoint::Direct { base_url, .. } | CfEndpoint::Proxy { base_url } => base_url,
        }
    }
}

fn apply_cf_auth(req: reqwest::RequestBuilder, endpoint: &CfEndpoint) -> reqwest::RequestBuilder {
    match endpoint {
        CfEndpoint::Direct { api_key, .. } => req.header("x-api-key", api_key),
        CfEndpoint::Proxy { .. } => req,
    }
}

fn normalize_proxy_base_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }
    let parsed = reqwest::Url::parse(trimmed).ok()?;
    if parsed.scheme() != "https" {
        return None;
    }
    let with_v1 = if trimmed.ends_with("/v1") {
        trimmed.to_string()
    } else {
        format!("{}/v1", trimmed)
    };
    Some(with_v1)
}

fn builtin_api_key() -> Option<&'static str> {
    option_env!("AETHERIUM_CURSEFORGE_API_KEY")
        .or(option_env!("CURSEFORGE_API_KEY"))
        .map(str::trim)
        .filter(|s| !s.is_empty())
}

fn builtin_proxy_base_url() -> Option<String> {
    option_env!("AETHERIUM_CURSEFORGE_PROXY_URL").and_then(normalize_proxy_base_url)
}

pub fn has_builtin_api_key() -> bool {
    builtin_api_key().is_some() || builtin_proxy_base_url().is_some()
}

fn resolve_api_key<'a>(api_key: Option<&'a str>, builtin: Option<&'a str>) -> AppResult<&'a str> {
    api_key
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| builtin.map(str::trim).filter(|s| !s.is_empty()))
        .ok_or_else(|| {
            AppError::from(
                "CurseForge API Key chưa được cấu hình. Vui lòng nhập x-api-key trong Cài đặt, cấu hình Cloudflare Worker Proxy (AETHERIUM_CURSEFORGE_PROXY_URL), hoặc chuyển sang Modrinth (không cần API Key). / CurseForge API Key is not configured; enter it in Settings, configure a proxy, or use Modrinth.",
            )
        })
}

fn resolve_cf_endpoint_with(
    api_key: Option<&str>,
    builtin_key: Option<&str>,
    proxy_url: Option<&str>,
) -> AppResult<CfEndpoint> {
    if let Some(k) = api_key.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok(CfEndpoint::Direct {
            base_url: CURSEFORGE_API_BASE.to_string(),
            api_key: k.to_string(),
        });
    }
    if let Some(k) = builtin_key.map(str::trim).filter(|s| !s.is_empty()) {
        return Ok(CfEndpoint::Direct {
            base_url: CURSEFORGE_API_BASE.to_string(),
            api_key: k.to_string(),
        });
    }
    if let Some(base_url) = proxy_url.and_then(normalize_proxy_base_url) {
        return Ok(CfEndpoint::Proxy { base_url });
    }
    Err(AppError::from(
        "CurseForge API Key chưa được cấu hình. Vui lòng nhập x-api-key trong Cài đặt, cấu hình Cloudflare Worker Proxy (AETHERIUM_CURSEFORGE_PROXY_URL), hoặc chuyển sang Modrinth (không cần API Key). / CurseForge API Key is not configured; enter it in Settings, configure a proxy, or use Modrinth.",
    ))
}

fn resolve_cf_endpoint(api_key: Option<&str>) -> AppResult<CfEndpoint> {
    resolve_cf_endpoint_with(
        api_key,
        builtin_api_key(),
        option_env!("AETHERIUM_CURSEFORGE_PROXY_URL"),
    )
}

#[allow(dead_code)]
pub(crate) fn require_api_key(api_key: Option<&str>) -> AppResult<&str> {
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
    let trimmed = raw.trim();
    if trimmed.chars().any(|c| c.is_control() || matches!(c, '\t' | '\r' | '\n')) {
        return Err(AppError::from("Invalid CurseForge download URL"));
    }
    // Many older CurseForge CDN URLs return literal spaces in filenames (e.g. `Mod 1.7.10.jar`)
    let encoded_spaces = trimmed.replace(' ', "%20");
    validate_modrinth_download_url(&encoded_spaces)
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

fn parse_curseforge_category_ids(raw: &[String]) -> Vec<u32> {
    let mut out = Vec::new();
    for s in raw {
        if let Ok(id) = validate_curseforge_numeric_id(s) {
            if let Ok(id_u32) = u32::try_from(id) {
                if !out.contains(&id_u32) {
                    out.push(id_u32);
                    if out.len() >= 10 {
                        break;
                    }
                }
            }
        }
    }
    out
}

fn filter_and_sort_cf_categories(
    raw: Vec<CfCategory>,
    class_id: u32,
) -> Vec<CurseForgeCategoryItem> {
    let mut seen = HashSet::new();
    let mut indexed: Vec<(i32, CurseForgeCategoryItem)> = raw
        .into_iter()
        .filter_map(|c| {
            let id = c.id?;
            if id == 0 || id == class_id || c.is_class == Some(true) {
                return None;
            }
            if c.class_id.is_some_and(|cid| cid != class_id) {
                return None;
            }
            let name = c.name.trim().to_string();
            if name.is_empty() || !seen.insert(id) {
                return None;
            }
            let slug = c
                .slug
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| name.to_ascii_lowercase().replace(' ', "-"));
            Some((
                c.display_index.unwrap_or(i32::MAX),
                CurseForgeCategoryItem {
                    id,
                    name,
                    slug,
                    class_id,
                },
            ))
        })
        .collect();

    indexed.sort_by(|(idx_a, a), (idx_b, b)| {
        idx_a
            .cmp(idx_b)
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });
    indexed.into_iter().map(|(_, item)| item).collect()
}

/// Lists CurseForge categories for the requested Minecraft project type (`mod`, `modpack`, `resourcepack`, `shader`),
/// cached for 24 hours in `data_root/shared/cache`.
pub async fn list_curseforge_categories(
    api_key: Option<&str>,
    data_root: &Path,
    project_type: &str,
) -> AppResult<Vec<CurseForgeCategoryItem>> {
    let class_id = class_id_for_type(project_type);
    let cache_key = format!("cf_categories_{}", class_id);
    if let Some(cached) = crate::services::cache::read_cached_json::<Vec<CurseForgeCategoryItem>>(
        data_root,
        &cache_key,
        86_400,
        false,
    ) {
        return Ok(cached);
    }

    let endpoint = resolve_cf_endpoint(api_key)?;
    let client = api_client();
    let class_str = class_id.to_string();
    let res = tokio::time::timeout(
        std::time::Duration::from_secs(15),
        apply_cf_auth(
            client.get(format!("{}/categories", endpoint.base_url())),
            &endpoint,
        )
        .header("Accept", "application/json")
        .query(&[("gameId", MINECRAFT_GAME_ID), ("classId", class_str.as_str())])
        .send(),
    )
    .await;

    match res {
        Ok(Ok(resp)) => {
            if !resp.status().is_success() {
                let status = resp.status();
                let err = resp.text().await.unwrap_or_default();
                if status != reqwest::StatusCode::UNAUTHORIZED
                    && status != reqwest::StatusCode::FORBIDDEN
                {
                    if let Some(stale) = crate::services::cache::read_cached_json::<
                        Vec<CurseForgeCategoryItem>,
                    >(data_root, &cache_key, 86_400, true)
                    {
                        return Ok(stale);
                    }
                }
                return Err(map_cf_http_error(
                    status,
                    &err,
                    "Failed to load CurseForge categories",
                ));
            }
            let parsed: CfCategoriesResponse = resp.json().await?;
            let list = filter_and_sort_cf_categories(parsed.data, class_id);
            crate::services::cache::write_cached_json(data_root, &cache_key, &list);
            Ok(list)
        }
        Ok(Err(e)) => {
            if let Some(stale) = crate::services::cache::read_cached_json::<
                Vec<CurseForgeCategoryItem>,
            >(data_root, &cache_key, 86_400, true)
            {
                return Ok(stale);
            }
            Err(AppError::from(e))
        }
        Err(_) => {
            if let Some(stale) = crate::services::cache::read_cached_json::<
                Vec<CurseForgeCategoryItem>,
            >(data_root, &cache_key, 86_400, true)
            {
                return Ok(stale);
            }
            Err(AppError::from("CurseForge categories request timed out"))
        }
    }
}

/// Searches CurseForge Core API v1 (`/v1/mods/search`) using the configured `x-api-key`.
pub async fn search_curseforge(
    api_key: Option<&str>,
    params: &CurseForgeSearchParams,
) -> AppResult<Vec<ContentItem>> {
    let endpoint = resolve_cf_endpoint(api_key)?;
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

    let category_ids = parse_curseforge_category_ids(&params.categories);
    if category_ids.len() == 1 {
        query_params.push(("categoryId", category_ids[0].to_string()));
    } else if category_ids.len() > 1 {
        let joined = category_ids
            .iter()
            .map(|id| id.to_string())
            .collect::<Vec<_>>()
            .join(",");
        query_params.push(("categoryIds", joined));
    }

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        apply_cf_auth(
            client.get(format!("{}/mods/search", endpoint.base_url())),
            &endpoint,
        )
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
    let endpoint = resolve_cf_endpoint(api_key)?;
    let safe_id = validate_curseforge_numeric_id(mod_id)?;
    let client = api_client();

    let mod_url = format!("{}/mods/{}", endpoint.base_url(), safe_id);
    let desc_url = format!("{}/mods/{}/description", endpoint.base_url(), safe_id);

    let (mod_res, desc_res) = tokio::join!(
        tokio::time::timeout(
            std::time::Duration::from_secs(20),
            apply_cf_auth(client.get(&mod_url), &endpoint)
                .header("Accept", "application/json")
                .send()
        ),
        tokio::time::timeout(
            std::time::Duration::from_secs(20),
            apply_cf_auth(client.get(&desc_url), &endpoint)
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
            let url = s.thumbnail_url.clone().or_else(|| s.url.clone())?;
            let raw_url = s.url.or(s.thumbnail_url);
            Some(ProjectGalleryImage {
                url,
                raw_url,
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
    let endpoint = resolve_cf_endpoint(api_key)?;
    let safe_id = validate_curseforge_numeric_id(mod_id)?;
    let client = api_client();

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(25),
        apply_cf_auth(
            client.get(format!("{}/mods/{}/files", endpoint.base_url(), safe_id)),
            &endpoint,
        )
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

    let mut parsed: CfFilesResponse = resp.json().await?;
    parsed.data.sort_by(|a, b| {
        b.file_date
            .as_deref()
            .unwrap_or("")
            .cmp(a.file_date.as_deref().unwrap_or(""))
            .then_with(|| b.id.cmp(&a.id))
    });
    Ok(parsed
        .data
        .into_iter()
        .map(|f| map_cf_file_to_version(safe_id, f))
        .collect())
}

async fn fetch_cf_file_by_id(
    client: &reqwest::Client,
    endpoint: &CfEndpoint,
    mod_id: u64,
    file_id: u64,
) -> AppResult<CfFile> {
    let url = format!("{}/mods/{}/files/{}", endpoint.base_url(), mod_id, file_id);
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        apply_cf_auth(client.get(&url), endpoint)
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

async fn query_cf_files(
    client: &reqwest::Client,
    endpoint: &CfEndpoint,
    mod_id: u64,
    game_version: Option<&str>,
    loader_type_id: Option<u32>,
) -> AppResult<Vec<CfFile>> {
    let url = format!("{}/mods/{}/files", endpoint.base_url(), mod_id);
    let mut params: Vec<(&str, String)> = vec![("pageSize", "50".to_string())];
    if let Some(gv) = game_version.map(str::trim).filter(|s| !s.is_empty()) {
        params.push(("gameVersion", gv.to_string()));
    }
    if let Some(lid) = loader_type_id {
        params.push(("modLoaderType", lid.to_string()));
    }

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        apply_cf_auth(client.get(&url), endpoint)
            .header("Accept", "application/json")
            .query(&params)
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
    Ok(parsed.data)
}

async fn fetch_compatible_cf_file(
    client: &reqwest::Client,
    key: &CfEndpoint,
    mod_id: u64,
    mc_version: &str,
    loader: Option<&ModLoaderType>,
    is_mod_like: bool,
    is_modpack: bool,
) -> AppResult<CfFile> {
    let clean_mc = mc_version.trim();
    let loader_id = if is_mod_like {
        loader.and_then(mod_loader_type_id)
    } else {
        None
    };

    if !clean_mc.is_empty() {
        if let Some(lid) = loader_id {
            if let Ok(files) = query_cf_files(client, key, mod_id, Some(clean_mc), Some(lid)).await {
                if let Some(best) =
                    pick_best_cf_file_for(files, Some(clean_mc), loader, is_modpack)
                {
                    return Ok(best);
                }
            }
            // Quilt is largely backwards-compatible with Fabric mods on CurseForge
            if matches!(loader, Some(ModLoaderType::Quilt)) {
                if let Ok(files) =
                    query_cf_files(client, key, mod_id, Some(clean_mc), Some(4)).await
                {
                    if let Some(best) =
                        pick_best_cf_file_for(files, Some(clean_mc), loader, is_modpack)
                    {
                        return Ok(best);
                    }
                }
            }
        }

        if let Ok(files) = query_cf_files(client, key, mod_id, Some(clean_mc), None).await {
            if let Some(best) = pick_best_cf_file_for(files, Some(clean_mc), loader, is_modpack) {
                return Ok(best);
            }
        }

        if is_mod_like && !is_modpack {
            return Err(AppError::from(format!(
                "Không tìm thấy phiên bản khả dụng trên CurseForge cho project '{}' khớp Minecraft {} (hoặc tác giả đã tắt tải qua API bên thứ ba). / No compatible downloadable CurseForge file found for mod '{}' on Minecraft {}.",
                mod_id, clean_mc, mod_id, clean_mc
            )));
        }
    }

    if let Some(lid) = loader_id {
        if let Ok(files) = query_cf_files(client, key, mod_id, None, Some(lid)).await {
            if let Some(best) = pick_best_cf_file_for(files, None, loader, is_modpack) {
                return Ok(best);
            }
        }
    }

    let files = query_cf_files(client, key, mod_id, None, None).await?;
    pick_best_cf_file_for(
        files,
        (!clean_mc.is_empty()).then_some(clean_mc),
        loader,
        is_modpack,
    )
    .ok_or_else(|| {
        AppError::from(format!(
            "Không tìm thấy file khả dụng trên CurseForge cho project '{}' (tác giả có thể đã tắt tải qua API bên thứ ba). / No downloadable CurseForge file available for mod '{}'.",
            mod_id, mod_id
        ))
    })
}

fn cf_loader_tag(loader: &ModLoaderType) -> Option<&'static str> {
    match loader {
        ModLoaderType::Forge => Some("forge"),
        ModLoaderType::Fabric => Some("fabric"),
        ModLoaderType::Quilt => Some("quilt"),
        ModLoaderType::NeoForge => Some("neoforge"),
        ModLoaderType::Vanilla => None,
    }
}

fn is_standard_release_mc(v: &str) -> bool {
    let clean = v.trim();
    let parts: Vec<&str> = clean.split('.').collect();
    parts.len() >= 2
        && parts
            .iter()
            .all(|seg| !seg.is_empty() && seg.chars().all(|c| c.is_ascii_digit()))
}

fn pick_best_cf_file_for(
    files: Vec<CfFile>,
    preferred_mc: Option<&str>,
    preferred_loader: Option<&ModLoaderType>,
    is_modpack: bool,
) -> Option<CfFile> {
    let target_mc = preferred_mc.map(str::trim).filter(|s| !s.is_empty());
    let target_loader = preferred_loader.and_then(cf_loader_tag);

    files
        .into_iter()
        .filter(|f| {
            f.download_url
                .as_deref()
                .map(|u| !u.trim().is_empty())
                .unwrap_or(false)
        })
        .enumerate()
        .max_by(|(idx_a, a), (idx_b, b)| {
            let score = |f: &CfFile| {
                let (gvs, ldrs) = f
                    .game_versions
                    .as_deref()
                    .map(split_game_versions_and_loaders)
                    .unwrap_or_default();

                let exact_mc_match = if let Some(mc) = target_mc {
                    i32::from(gvs.iter().any(|v| v.eq_ignore_ascii_case(mc)))
                } else {
                    1
                };

                let standard_mc_rank = if target_mc.is_none() {
                    i32::from(gvs.iter().any(|v| is_standard_release_mc(v)))
                } else {
                    1
                };

                let ldr_score = if let Some(tl) = target_loader {
                    let has_exact = ldrs.iter().any(|l| l == tl);
                    let has_quilt_compat =
                        tl == "quilt" && ldrs.iter().any(|l| l == "fabric");
                    let has_conflict =
                        !has_exact && !has_quilt_compat && !ldrs.is_empty();
                    if has_exact {
                        2
                    } else if has_quilt_compat {
                        1
                    } else if has_conflict {
                        -2
                    } else {
                        0
                    }
                } else {
                    0
                };

                let archive_score = if is_modpack {
                    i32::from(f.file_name.to_ascii_lowercase().ends_with(".zip"))
                } else {
                    0
                };

                let release_rank = match f.release_type {
                    Some(1) => 3,
                    Some(2) => 2,
                    _ => 1,
                };

                (
                    exact_mc_match,
                    ldr_score,
                    archive_score,
                    release_rank,
                    standard_mc_rank,
                )
            };

            let key_a = (
                score(a),
                a.file_date.as_deref().unwrap_or(""),
                a.id,
                std::cmp::Reverse(*idx_a),
            );
            let key_b = (
                score(b),
                b.file_date.as_deref().unwrap_or(""),
                b.id,
                std::cmp::Reverse(*idx_b),
            );
            key_a.cmp(&key_b)
        })
        .map(|(_, f)| f)
}

#[cfg_attr(not(test), allow(dead_code))]
fn pick_best_cf_file(files: Vec<CfFile>) -> Option<CfFile> {
    pick_best_cf_file_for(files, None, None, false)
}

async fn fetch_cf_mods_batch(
    client: &reqwest::Client,
    endpoint: &CfEndpoint,
    mod_ids: &[u64],
) -> AppResult<Vec<CfMod>> {
    let mut results = Vec::new();
    for chunk in mod_ids.chunks(100) {
        let body = serde_json::json!({ "modIds": chunk });
        let resp = tokio::time::timeout(
            std::time::Duration::from_secs(25),
            apply_cf_auth(
                client.post(format!("{}/mods", endpoint.base_url())),
                endpoint,
            )
            .header("Accept", "application/json")
            .json(&body)
            .send(),
        )
        .await
        .map_err(|_| AppError::from("CurseForge batch mods request timed out"))??;

        if !resp.status().is_success() {
            let status = resp.status();
            let err = resp.text().await.unwrap_or_default();
            return Err(map_cf_http_error(
                status,
                &err,
                "Failed to fetch CurseForge modpack project metadata",
            ));
        }

        let parsed: CfSearchResponse = resp.json().await?;
        results.extend(parsed.data);
    }
    Ok(results)
}

async fn fetch_cf_files_batch(
    client: &reqwest::Client,
    endpoint: &CfEndpoint,
    file_ids: &[u64],
) -> AppResult<Vec<CfFile>> {
    let mut results = Vec::new();
    for chunk in file_ids.chunks(100) {
        let body = serde_json::json!({ "fileIds": chunk });
        let resp = tokio::time::timeout(
            std::time::Duration::from_secs(25),
            apply_cf_auth(
                client.post(format!("{}/mods/files", endpoint.base_url())),
                endpoint,
            )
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

fn strip_cf_overrides_prefix<'a>(raw_name: &'a str, overrides_dir: &str) -> Option<&'a str> {
    let trimmed = raw_name.trim_start_matches("./");
    let clean_overrides = overrides_dir.trim_start_matches("./");
    for prefix in [clean_overrides, "client-overrides/"] {
        if prefix.is_empty() {
            continue;
        }
        if trimmed.len() >= prefix.len()
            && trimmed
                .get(..prefix.len())
                .map(|p| p.eq_ignore_ascii_case(prefix))
                .unwrap_or(false)
        {
            return Some(&trimmed[prefix.len()..]);
        }
    }
    None
}

fn apply_cf_modpack_loader(instance: &mut InstanceConfig, manifest: &CfModpackManifest) {
    let mc_ver = manifest.minecraft.version.trim();
    if !mc_ver.is_empty() {
        instance.mc_version = mc_ver.to_string();
    }
    if let Some(ram) = manifest.minecraft.recommended_ram {
        if ram >= 512 {
            let clamped = ram.clamp(512, 16384);
            instance.ram_mb = instance.ram_mb.max(clamped);
        }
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
                instance.loader_version = (!clean_ver.is_empty()).then(|| clean_ver.to_string());
                return;
            }
        }
    }
    if manifest.minecraft.mod_loaders.is_empty() {
        instance.loader = ModLoaderType::Vanilla;
        instance.loader_version = None;
    }
}

async fn install_curseforge_modpack_archive(
    app: Option<&tauri::AppHandle>,
    client: &reqwest::Client,
    key: &CfEndpoint,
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
            let raw = manifest
                .overrides
                .as_deref()
                .unwrap_or("overrides")
                .trim()
                .trim_start_matches("./")
                .trim_matches('/');
            if raw.is_empty() {
                "overrides/".to_string()
            } else {
                format!("{}/", raw)
            }
        };

        let mut total_compressed: u64 = 0;
        let mut total_extracted: u64 = 0;
        for i in 0..archive.len() {
            let mut entry = archive.by_index(i)?;
            let raw_name = entry.name()?.replace('\\', "/");
            let Some(rel_raw) = strip_cf_overrides_prefix(&raw_name, &overrides_prefix) else {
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
                let compressed_size = entry.compressed_size();
                total_compressed = total_compressed.saturating_add(compressed_size);
                let mut out = File::create(&out_path)?;
                if let Err(err) = crate::services::content::modpack::copy_zip_entry_with_ratio_guard(
                    &mut entry,
                    &mut out,
                    compressed_size,
                    total_compressed,
                    &mut total_extracted,
                    rel_raw,
                ) {
                    drop(out);
                    let _ = std::fs::remove_file(&out_path);
                    return Err(err);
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

    let required_entries: Vec<(u64, u64)> = manifest
        .files
        .iter()
        .filter(|f| f.required.unwrap_or(true))
        .map(|f| (f.project_id, f.file_id))
        .collect();
    let file_to_project: std::collections::HashMap<u64, u64> = required_entries
        .iter()
        .map(|(pid, fid)| (*fid, *pid))
        .collect();
    let file_ids: Vec<u64> = required_entries.iter().map(|(_, fid)| *fid).collect();

    if !file_ids.is_empty() {
        let resolved_files = fetch_cf_files_batch(client, key, &file_ids).await?;

        // Look up class_id for non-JAR entries (.zip resourcepacks / shaders referenced in manifest.files)
        let mut non_jar_project_ids: Vec<u64> = Vec::new();
        for cf_file in &resolved_files {
            let lower_name = cf_file.file_name.to_ascii_lowercase();
            if !lower_name.ends_with(".jar") && !lower_name.ends_with(".litemod") {
                if let Some(pid) = cf_file
                    .mod_id
                    .or_else(|| file_to_project.get(&cf_file.id).copied())
                {
                    if !non_jar_project_ids.contains(&pid) {
                        non_jar_project_ids.push(pid);
                    }
                }
            }
        }
        let mut project_classes: std::collections::HashMap<u64, u32> =
            std::collections::HashMap::new();
        if !non_jar_project_ids.is_empty() {
            if let Ok(mods_meta) = fetch_cf_mods_batch(client, key, &non_jar_project_ids).await {
                for m in mods_meta {
                    if let Some(cid) = m.class_id {
                        project_classes.insert(m.id, cid);
                    }
                }
            }
        }

        let mods_dir = mc_dir.join("mods");
        let resourcepacks_dir = mc_dir.join("resourcepacks");
        let shaderpacks_dir = mc_dir.join("shaderpacks");
        tokio::fs::create_dir_all(&mods_dir).await?;

        let mut download_items = Vec::new();
        let mut skipped_third_party: Vec<String> = Vec::new();
        for cf_file in resolved_files {
            let pid = cf_file
                .mod_id
                .or_else(|| file_to_project.get(&cf_file.id).copied());
            let Some(raw_url) = cf_file.download_url.as_deref() else {
                skipped_third_party.push(format!(
                    "{} (projectID={}, fileID={})",
                    cf_file.file_name,
                    pid.unwrap_or(0),
                    cf_file.id
                ));
                continue;
            };
            let Ok(safe_url) = validate_curseforge_download_url(raw_url) else {
                continue;
            };
            let Ok(safe_name) = sanitize_curseforge_filename(&cf_file.file_name, "mod.jar") else {
                continue;
            };
            let target_dir = match pid.and_then(|id| project_classes.get(&id).copied()) {
                Some(12) => {
                    tokio::fs::create_dir_all(&resourcepacks_dir).await?;
                    &resourcepacks_dir
                }
                Some(6552) => {
                    tokio::fs::create_dir_all(&shaderpacks_dir).await?;
                    &shaderpacks_dir
                }
                _ => &mods_dir,
            };
            let dest = target_dir.join(&safe_name);
            download_items.push(DownloadItem {
                url: safe_url,
                dest,
                sha1: extract_sha1(&cf_file),
                size: cf_file.file_length,
            });
        }

        if !skipped_third_party.is_empty() {
            eprintln!(
                "[CurseForge/WARN] Modpack '{}' skipped {} file(s) with 3rd-party distribution disabled: {}",
                item.title,
                skipped_third_party.len(),
                skipped_third_party.join(", ")
            );
            let note_path = mc_dir.join("CURSEFORGE_MANUAL_DOWNLOADS.txt");
            let note_body = format!(
                "The following files in CurseForge modpack '{}' have 3rd-party API downloads disabled by their authors and must be downloaded manually from CurseForge if needed:\n\n{}\n",
                item.title,
                skipped_third_party.join("\n")
            );
            let _ = tokio::fs::write(&note_path, note_body).await;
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
    let mc_owned = instance.mc_version.clone();
    let loader_owned = instance.loader.clone();
    install_curseforge_item_with_filter(
        app,
        api_key,
        data_root,
        instance,
        item,
        concurrency,
        Some(mc_owned.as_str()),
        Some(&loader_owned),
    )
    .await
}

pub async fn install_curseforge_item_with_filter(
    app: Option<&tauri::AppHandle>,
    api_key: Option<&str>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
    filter_mc: Option<&str>,
    filter_loader: Option<&ModLoaderType>,
) -> AppResult<InstalledModFile> {
    let filter_mc_owned = filter_mc.map(str::to_string);
    let filter_loader_owned = filter_loader.cloned();
    Box::pin(async move {
        let key = resolve_cf_endpoint(api_key)?;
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
            fetch_cf_file_by_id(&client, &key, mod_id, fid).await?
        } else {
            fetch_compatible_cf_file(
                &client,
                &key,
                mod_id,
                filter_mc_owned.as_deref().unwrap_or(""),
                filter_loader_owned.as_ref(),
                is_mod_like,
                is_modpack,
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
                &key,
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
                let mods_dir = mc_dir.join("mods");
                tokio::fs::create_dir_all(&mods_dir).await?;
                for dep in deps {
                    if dep.relation_type != 3 || !visited.insert(dep.mod_id) {
                        continue;
                    }
                    match fetch_compatible_cf_file(
                        &client,
                        &key,
                        dep.mod_id,
                        &instance.mc_version,
                        Some(&instance.loader),
                        true,
                        false,
                    )
                    .await
                    {
                        Ok(df) => {
                            if let Some(raw_dep_url) = df.download_url.as_deref() {
                                if let (Ok(dep_url), Ok(dep_name)) = (
                                    validate_curseforge_download_url(raw_dep_url),
                                    sanitize_curseforge_filename(&df.file_name, "dep.jar"),
                                ) {
                                    let dep_dest = mods_dir.join(&dep_name);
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
                        Err(e) => {
                            eprintln!(
                                "[CurseForge/WARN] Failed to resolve required dependency {} for '{}': {}",
                                dep.mod_id, item.title, e
                            );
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
    fn test_resolve_cf_endpoint_priority_and_proxy_normalization() {
        assert_eq!(
            resolve_cf_endpoint_with(
                Some("user-key"),
                Some("builtin-key"),
                Some("https://proxy.example"),
            )
            .unwrap(),
            CfEndpoint::Direct {
                base_url: CURSEFORGE_API_BASE.to_string(),
                api_key: "user-key".to_string(),
            }
        );
        assert_eq!(
            resolve_cf_endpoint_with(None, Some("builtin-key"), Some("https://proxy.example"))
                .unwrap(),
            CfEndpoint::Direct {
                base_url: CURSEFORGE_API_BASE.to_string(),
                api_key: "builtin-key".to_string(),
            }
        );
        assert_eq!(
            resolve_cf_endpoint_with(None, None, Some("https://cf-proxy.workers.dev/")).unwrap(),
            CfEndpoint::Proxy {
                base_url: "https://cf-proxy.workers.dev/v1".to_string(),
            }
        );
        assert!(resolve_cf_endpoint_with(None, None, Some("http://insecure.example")).is_err());
        assert!(resolve_cf_endpoint_with(None, None, None).is_err());
    }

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

    #[test]
    fn test_parse_curseforge_category_ids_dedups_and_caps_at_ten() {
        let input: Vec<String> = vec![
            "412", "invalid", "0", "419", "412", "422", "406", "420",
            "421", "424", "434", "435", "436", "411",
        ]
        .into_iter()
        .map(String::from)
        .collect();
        let parsed = parse_curseforge_category_ids(&input);
        assert_eq!(parsed, vec![412, 419, 422, 406, 420, 421, 424, 434, 435, 436]);
    }

    #[test]
    fn test_filter_and_sort_cf_categories() {
        let raw = vec![
            CfCategory {
                id: Some(6),
                name: "Mods".to_string(),
                slug: Some("mc-mods".to_string()),
                class_id: Some(6),
                is_class: Some(true),
                display_index: Some(0),
            },
            CfCategory {
                id: Some(412),
                name: "Technology".to_string(),
                slug: Some("technology".to_string()),
                class_id: Some(6),
                is_class: Some(false),
                display_index: Some(2),
            },
            CfCategory {
                id: Some(419),
                name: "Magic".to_string(),
                slug: Some("magic".to_string()),
                class_id: Some(6),
                is_class: Some(false),
                display_index: Some(1),
            },
            CfCategory {
                id: Some(4472),
                name: "Tech Modpack".to_string(),
                slug: Some("tech".to_string()),
                class_id: Some(4471),
                is_class: Some(false),
                display_index: Some(1),
            },
        ];
        let filtered = filter_and_sort_cf_categories(raw, 6);
        assert_eq!(filtered.len(), 2);
        assert_eq!(filtered[0].id, 419);
        assert_eq!(filtered[1].id, 412);
    }

    #[test]
    fn test_pick_best_cf_file_prefers_newest_release() {
        let older = CfFile {
            id: 5000,
            file_name: "modpack-1.0.zip".to_string(),
            release_type: Some(1),
            file_date: Some("2024-05-01T00:00:00Z".to_string()),
            download_url: Some("https://edge.forgecdn.net/files/5000/1/modpack-1.0.zip".to_string()),
            game_versions: Some(vec!["1.20.1".to_string(), "Forge".to_string()]),
            ..Default::default()
        };
        let newer = CfFile {
            id: 6200,
            file_name: "modpack-2.0.zip".to_string(),
            release_type: Some(1),
            file_date: Some("2025-10-12T18:30:00Z".to_string()),
            download_url: Some("https://edge.forgecdn.net/files/6200/1/modpack-2.0.zip".to_string()),
            game_versions: Some(vec!["1.21.1".to_string(), "NeoForge".to_string()]),
            ..Default::default()
        };
        let newest_no_url = CfFile {
            id: 6300,
            file_name: "modpack-2.1.zip".to_string(),
            release_type: Some(1),
            file_date: Some("2025-11-01T00:00:00Z".to_string()),
            download_url: None,
            game_versions: Some(vec!["1.21.1".to_string(), "NeoForge".to_string()]),
            ..Default::default()
        };

        let picked = pick_best_cf_file(vec![newest_no_url, newer.clone(), older.clone()])
            .expect("should pick newer downloadable release");
        assert_eq!(picked.id, 6200);

        let picked_reversed = pick_best_cf_file(vec![older, newer])
            .expect("should pick newer regardless of list order");
        assert_eq!(picked_reversed.id, 6200);
    }

    #[test]
    fn test_pick_best_cf_file_modpack_prefers_newest_release_over_newer_alpha() {
        let older_release = CfFile {
            id: 7001,
            file_name: "pack-1.0.zip".to_string(),
            release_type: Some(1),
            file_date: Some("2025-02-01T00:00:00Z".to_string()),
            download_url: Some("https://edge.forgecdn.net/files/7001/1/pack-1.0.zip".to_string()),
            game_versions: Some(vec!["1.21.4".to_string(), "Fabric".to_string()]),
            ..Default::default()
        };
        let newest_release = CfFile {
            id: 7002,
            file_name: "pack-2.0.zip".to_string(),
            release_type: Some(1),
            file_date: Some("2026-04-10T00:00:00Z".to_string()),
            download_url: Some("https://edge.forgecdn.net/files/7002/1/pack-2.0.zip".to_string()),
            game_versions: Some(vec!["26.1".to_string(), "Fabric".to_string()]),
            ..Default::default()
        };
        let newer_alpha = CfFile {
            id: 7003,
            file_name: "pack-3.0-alpha.zip".to_string(),
            release_type: Some(3),
            file_date: Some("2026-12-01T00:00:00Z".to_string()),
            download_url: Some("https://edge.forgecdn.net/files/7003/1/pack-3.0-alpha.zip".to_string()),
            game_versions: Some(vec!["26.2".to_string(), "Fabric".to_string()]),
            ..Default::default()
        };

        let picked = pick_best_cf_file_for(vec![newer_alpha, older_release, newest_release], None, None, true)
            .expect("should pick newest release");
        assert_eq!(picked.id, 7002);
    }

    #[test]
    fn test_apply_cf_modpack_loader_sets_recommended_ram() {
        let mut instance = InstanceConfig {
            id: "inst-1".to_string(),
            name: "Pack".to_string(),
            mc_version: String::new(),
            loader: ModLoaderType::Vanilla,
            loader_version: None,
            icon: None,
            java_path: None,
            ram_mb: 2048,
            jvm_preset: crate::models::instance::JvmPreset::Standard,
            custom_jvm_args: vec![],
            resolution_width: 1280,
            resolution_height: 720,
            last_played: None,
            play_time_seconds: 0,
            created_at: String::new(),
            perf_config: crate::models::performance::InstancePerfConfig::default(),
            enable_aetherium_mod: false,
        };
        let manifest = CfModpackManifest {
            minecraft: CfModpackMinecraft {
                version: "1.21.1".to_string(),
                mod_loaders: vec![CfModpackLoader {
                    id: "neoforge-21.1.77".to_string(),
                    primary: true,
                }],
                recommended_ram: Some(6144),
            },
            overrides: Some("overrides".to_string()),
            files: vec![],
        };
        apply_cf_modpack_loader(&mut instance, &manifest);
        assert_eq!(instance.mc_version, "1.21.1");
        assert_eq!(instance.loader, ModLoaderType::NeoForge);
        assert_eq!(instance.loader_version.as_deref(), Some("21.1.77"));
        assert_eq!(instance.ram_mb, 6144);
    }

    #[test]
    fn test_strip_cf_overrides_prefix_and_url_spaces() {
        assert_eq!(
            strip_cf_overrides_prefix("./Overrides/config/jei.toml", "overrides/"),
            Some("config/jei.toml")
        );
        assert_eq!(
            strip_cf_overrides_prefix("client-overrides/options.txt", "overrides/"),
            Some("options.txt")
        );
        assert!(strip_cf_overrides_prefix("manifest.json", "overrides/").is_none());
        assert_eq!(
            validate_curseforge_download_url("https://edge.forgecdn.net/files/2234/Mod 1.7.10.jar").unwrap(),
            "https://edge.forgecdn.net/files/2234/Mod%201.7.10.jar"
        );
    }
}
