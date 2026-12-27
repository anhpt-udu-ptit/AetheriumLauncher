use std::collections::{HashMap, HashSet};
use std::net::IpAddr;
use std::path::Path;

use serde::Deserialize;
use tauri::Emitter;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::models::manifest::DownloadTaskProgress;
use crate::services::content::modpack::list_installed_mods;
use crate::services::content::{
    ContentItem, ContentProjectDetails, ContentProjectVersion, InstalledModFile,
    ProjectGalleryImage, ProjectVersionDependency, ProjectVersionFile,
};
use crate::services::downloader::{compute_sha1, shared_http_client, DownloadEngine, DownloadItem};

const MODRINTH_API_BASE: &str = "https://api.modrinth.com/v2";

#[derive(Deserialize, Debug)]
struct ModrinthSearchResponse {
    hits: Vec<ModrinthHit>,
}

#[derive(Deserialize, Debug)]
struct ModrinthHit {
    project_id: String,
    slug: String,
    title: String,
    description: String,
    author: String,
    downloads: u64,
    follows: Option<u64>,
    date_modified: Option<String>,
    client_side: Option<String>,
    server_side: Option<String>,
    icon_url: Option<String>,
    project_type: String,
    latest_version: Option<String>,
    categories: Option<Vec<String>>,
    display_categories: Option<Vec<String>>,
    versions: Option<Vec<String>>,
}

#[derive(Debug, Clone, Default)]
pub struct ModrinthSearchParams {
    pub query: String,
    pub project_type: String,
    pub mc_versions: Vec<String>,
    pub loaders: Vec<String>,
    pub categories: Vec<String>,
    pub environment: Option<String>,
    pub sort_by: Option<String>,
    pub offset: u32,
    pub limit: u32,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthVersion {
    id: String,
    #[allow(dead_code)]
    project_id: Option<String>,
    #[allow(dead_code)]
    version_number: Option<String>,
    #[serde(default)]
    date_published: Option<String>,
    #[serde(default)]
    version_type: Option<String>,
    #[serde(default)]
    game_versions: Vec<String>,
    #[serde(default)]
    loaders: Vec<String>,
    #[serde(default)]
    files: Vec<ModrinthFile>,
    #[serde(default)]
    dependencies: Option<Vec<ModrinthDependency>>,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthFile {
    #[serde(default)]
    hashes: ModrinthFileHashes,
    url: String,
    filename: String,
    primary: Option<bool>,
    size: Option<u64>,
}

#[derive(Deserialize, Debug, Clone, Default)]
struct ModrinthFileHashes {
    sha1: Option<String>,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthDependency {
    version_id: Option<String>,
    project_id: Option<String>,
    #[serde(default)]
    dependency_type: Option<String>,
}

fn loader_slug(loader: &ModLoaderType) -> Option<&'static str> {
    match loader {
        ModLoaderType::Vanilla => None,
        ModLoaderType::Fabric => Some("fabric"),
        ModLoaderType::Quilt => Some("quilt"),
        ModLoaderType::Forge => Some("forge"),
        ModLoaderType::NeoForge => Some("neoforge"),
    }
}

fn api_client() -> reqwest::Client {
    shared_http_client().clone()
}

fn target_subdir_for_project_type(project_type: &str) -> &'static str {
    match project_type.trim().to_ascii_lowercase().as_str() {
        "resourcepack" => "resourcepacks",
        "shader" => "shaderpacks",
        _ => "mods",
    }
}

fn normalize_project_type(project_type: &str) -> &'static str {
    match project_type.trim().to_ascii_lowercase().as_str() {
        "modpack" => "modpack",
        "resourcepack" => "resourcepack",
        "shader" => "shader",
        _ => "mod",
    }
}

fn normalize_sort_index(sort_by: Option<&str>) -> &'static str {
    match sort_by
        .map(str::trim)
        .unwrap_or("relevance")
        .to_ascii_lowercase()
        .as_str()
    {
        "downloads" => "downloads",
        "follows" => "follows",
        "newest" => "newest",
        "updated" => "updated",
        _ => "relevance",
    }
}

fn is_loader_tag(tag: &str, project_type: &str) -> bool {
    let lower = tag.trim().to_ascii_lowercase();
    matches!(
        lower.as_str(),
        "fabric" | "forge" | "neoforge" | "quilt" | "iris" | "optifine" | "canvas" | "liteloader" | "rift"
    ) || (project_type == "shader" && lower == "vanilla")
}

pub fn build_modrinth_facets(params: &ModrinthSearchParams) -> Vec<Vec<String>> {
    let norm_type = normalize_project_type(&params.project_type);
    let mut facets: Vec<Vec<String>> = vec![vec![format!("project_type:{}", norm_type)]];

    // OR facet across selected Minecraft versions
    let version_facets: Vec<String> = params
        .mc_versions
        .iter()
        .map(|v| v.trim())
        .filter(|v| !v.is_empty())
        .map(|v| format!("versions:{}", v))
        .collect();
    if !version_facets.is_empty() {
        facets.push(version_facets);
    }

    // OR facet across selected loaders (for mod, modpack, shader)
    if matches!(norm_type, "mod" | "modpack" | "shader") {
        let loader_facets: Vec<String> = params
            .loaders
            .iter()
            .map(|l| l.trim().to_ascii_lowercase())
            .filter(|l| !l.is_empty() && (norm_type == "shader" || l != "vanilla"))
            .map(|l| format!("categories:{}", l))
            .collect();
        if !loader_facets.is_empty() {
            facets.push(loader_facets);
        }
    }

    // AND facets for each selected category / resolution / performance tier
    for cat in &params.categories {
        let clean = cat.trim().to_ascii_lowercase();
        if !clean.is_empty() {
            facets.push(vec![format!("categories:{}", clean)]);
        }
    }

    // Environment facets (client_side / server_side)
    match params
        .environment
        .as_deref()
        .map(str::trim)
        .unwrap_or("")
        .to_ascii_lowercase()
        .as_str()
    {
        "client" => {
            facets.push(vec![
                "client_side:required".to_string(),
                "client_side:optional".to_string(),
            ]);
        }
        "server" => {
            facets.push(vec![
                "server_side:required".to_string(),
                "server_side:optional".to_string(),
            ]);
        }
        "both" => {
            facets.push(vec![
                "client_side:required".to_string(),
                "client_side:optional".to_string(),
            ]);
            facets.push(vec![
                "server_side:required".to_string(),
                "server_side:optional".to_string(),
            ]);
        }
        _ => {}
    }

    facets
}

/// Searches Modrinth API v2 (`/v2/search`) with full faceted filters, sorting, and pagination.
pub async fn search_modrinth(params: &ModrinthSearchParams) -> AppResult<Vec<ContentItem>> {
    let client = api_client();
    let facets = build_modrinth_facets(params);
    let facets_json = serde_json::to_string(&facets)?;
    let clamped_limit = params.limit.clamp(1, 100).to_string();
    let offset_str = params.offset.to_string();
    let sort_index = normalize_sort_index(params.sort_by.as_deref());

    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client
            .get(format!("{}/search", MODRINTH_API_BASE))
            .query(&[
                ("query", params.query.trim()),
                ("index", sort_index),
                ("offset", offset_str.as_str()),
                ("limit", clamped_limit.as_str()),
                ("facets", facets_json.as_str()),
            ])
            .send(),
    )
    .await
    .map_err(|_| AppError::from("Modrinth search request timed out"))??;

    if !resp.status().is_success() {
        let err = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!("Modrinth search failed: {}", err)));
    }

    let parsed: ModrinthSearchResponse = resp.json().await?;
    Ok(parsed
        .hits
        .into_iter()
        .map(|h| {
            let ptype = h.project_type.clone();
            let raw_cats = h.categories.unwrap_or_default();
            let loaders: Vec<String> = raw_cats
                .iter()
                .filter(|c| is_loader_tag(c, &ptype))
                .cloned()
                .collect();
            let mut categories: Vec<String> = h
                .display_categories
                .unwrap_or_default()
                .into_iter()
                .filter(|c| !is_loader_tag(c, &ptype))
                .collect();
            if categories.is_empty() {
                categories = raw_cats
                    .into_iter()
                    .filter(|c| !is_loader_tag(c, &ptype))
                    .collect();
            }

            ContentItem {
                id: h.project_id,
                slug: h.slug,
                title: h.title,
                description: h.description,
                author: h.author,
                downloads: h.downloads,
                follows: h.follows.unwrap_or(0),
                updated_at: h.date_modified,
                client_side: h.client_side,
                server_side: h.server_side,
                icon_url: h.icon_url,
                project_type: ptype,
                source: "Modrinth".to_string(),
                latest_version_id: h.latest_version,
                categories,
                game_versions: h.versions.unwrap_or_default(),
                loaders,
                selected_version_id: None,
            }
        })
        .collect())
}

#[derive(Deserialize, Debug)]
struct ModrinthProjectResponse {
    id: String,
    slug: String,
    title: String,
    description: String,
    #[serde(default)]
    body: String,
    project_type: String,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    followers: u64,
    #[serde(default)]
    categories: Vec<String>,
    #[serde(default)]
    additional_categories: Vec<String>,
    #[serde(default)]
    loaders: Vec<String>,
    #[serde(default)]
    game_versions: Vec<String>,
    client_side: Option<String>,
    server_side: Option<String>,
    icon_url: Option<String>,
    published: Option<String>,
    updated: Option<String>,
    license: Option<ModrinthLicenseResponse>,
    source_url: Option<String>,
    issues_url: Option<String>,
    wiki_url: Option<String>,
    discord_url: Option<String>,
    #[serde(default)]
    gallery: Vec<ProjectGalleryImage>,
}

#[derive(Deserialize, Debug)]
struct ModrinthLicenseResponse {
    id: Option<String>,
    name: Option<String>,
}

#[derive(Deserialize, Debug)]
struct ModrinthVersionDetailResponse {
    id: String,
    #[serde(default)]
    project_id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    version_number: String,
    #[serde(default)]
    changelog: Option<String>,
    #[serde(default)]
    version_type: String,
    #[serde(default)]
    game_versions: Vec<String>,
    #[serde(default)]
    loaders: Vec<String>,
    #[serde(default)]
    date_published: String,
    #[serde(default)]
    downloads: u64,
    #[serde(default)]
    featured: bool,
    #[serde(default)]
    files: Vec<ModrinthFile>,
    #[serde(default)]
    dependencies: Vec<ModrinthDependency>,
}

fn validate_modrinth_id(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.len() > 128
        || !trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains("..")
    {
        return Err(AppError::from("Invalid Modrinth project or version ID"));
    }
    Ok(trimmed.to_string())
}

/// Fetches detailed Modrinth project metadata (`/v2/project/{id_or_slug}`) including full Markdown body and gallery.
pub async fn get_project_details(project_id_or_slug: &str) -> AppResult<ContentProjectDetails> {
    let safe_id = validate_modrinth_id(project_id_or_slug)?;
    let client = api_client();
    let url = format!("{}/project/{}", MODRINTH_API_BASE, safe_id);
    let resp = tokio::time::timeout(std::time::Duration::from_secs(20), client.get(&url).send())
        .await
        .map_err(|_| AppError::from("Modrinth project request timed out"))??;

    if !resp.status().is_success() {
        let err = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to fetch Modrinth project details: {}",
            err
        )));
    }

    let p: ModrinthProjectResponse = resp.json().await?;
    Ok(ContentProjectDetails {
        id: p.id,
        slug: p.slug,
        title: p.title,
        description: p.description,
        body: p.body,
        project_type: p.project_type,
        downloads: p.downloads,
        followers: p.followers,
        categories: p.categories,
        additional_categories: p.additional_categories,
        loaders: p.loaders,
        game_versions: p.game_versions,
        client_side: p.client_side,
        server_side: p.server_side,
        icon_url: p.icon_url,
        published: p.published,
        updated: p.updated,
        license_id: p.license.as_ref().and_then(|l| l.id.clone()),
        license_name: p.license.and_then(|l| l.name),
        source_url: p.source_url,
        issues_url: p.issues_url,
        wiki_url: p.wiki_url,
        discord_url: p.discord_url,
        gallery: p.gallery,
    })
}

/// Lists all published versions for a Modrinth project (`/v2/project/{id_or_slug}/version`).
pub async fn list_project_versions(
    project_id_or_slug: &str,
) -> AppResult<Vec<ContentProjectVersion>> {
    let safe_id = validate_modrinth_id(project_id_or_slug)?;
    let client = api_client();
    let url = format!("{}/project/{}/version", MODRINTH_API_BASE, safe_id);
    let resp = tokio::time::timeout(std::time::Duration::from_secs(25), client.get(&url).send())
        .await
        .map_err(|_| AppError::from("Modrinth versions request timed out"))??;

    if !resp.status().is_success() {
        let err = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to fetch Modrinth versions: {}",
            err
        )));
    }

    let raw_versions: Vec<ModrinthVersionDetailResponse> = resp.json().await?;
    Ok(raw_versions
        .into_iter()
        .map(|v| ContentProjectVersion {
            id: v.id,
            project_id: v.project_id,
            name: if v.name.trim().is_empty() {
                v.version_number.clone()
            } else {
                v.name
            },
            version_number: v.version_number,
            changelog: v.changelog,
            version_type: if v.version_type.trim().is_empty() {
                "release".to_string()
            } else {
                v.version_type
            },
            game_versions: v.game_versions,
            loaders: v.loaders,
            date_published: v.date_published,
            downloads: v.downloads,
            featured: v.featured,
            files: v
                .files
                .into_iter()
                .map(|f| ProjectVersionFile {
                    url: f.url,
                    filename: f.filename,
                    primary: f.primary.unwrap_or(false),
                    size: f.size.unwrap_or(0),
                })
                .collect(),
            dependencies: v
                .dependencies
                .into_iter()
                .map(|d| ProjectVersionDependency {
                    version_id: d.version_id,
                    project_id: d.project_id,
                    dependency_type: d.dependency_type.unwrap_or_else(|| "required".to_string()),
                })
                .collect(),
        })
        .collect())
}

fn pick_primary_file(version: &ModrinthVersion, is_modpack: bool) -> Option<&ModrinthFile> {
    if is_modpack {
        if let Some(mrpack) = version
            .files
            .iter()
            .find(|f| f.filename.to_ascii_lowercase().ends_with(".mrpack") && f.primary == Some(true))
            .or_else(|| {
                version
                    .files
                    .iter()
                    .find(|f| f.filename.to_ascii_lowercase().ends_with(".mrpack"))
            })
        {
            return Some(mrpack);
        }
    }

    version
        .files
        .iter()
        .find(|f| f.primary == Some(true))
        .or_else(|| version.files.first())
}

fn is_standard_release_mc_version(ver: &str) -> bool {
    let trimmed = ver.trim();
    let parts: Vec<&str> = trimmed.split('.').collect();
    parts.len() >= 2
        && parts
            .iter()
            .all(|seg| !seg.is_empty() && seg.chars().all(|c| c.is_ascii_digit()))
}

fn select_best_version(
    versions: Vec<ModrinthVersion>,
    preferred_loader: Option<&str>,
    strict_mc_version: bool,
    is_modpack: bool,
) -> Option<ModrinthVersion> {
    let candidates: Vec<ModrinthVersion> = versions
        .into_iter()
        .filter(|v| {
            if is_modpack {
                v.files
                    .iter()
                    .any(|f| f.filename.to_ascii_lowercase().ends_with(".mrpack"))
            } else {
                !v.files.is_empty()
            }
        })
        .collect();

    if candidates.is_empty() {
        return None;
    }

    candidates
        .into_iter()
        .enumerate()
        .max_by(|(idx_a, a), (idx_b, b)| {
            let rank = |v: &ModrinthVersion| {
                let (loader_match, conflict_free, fname_hint) = if let Some(loader) = preferred_loader {
                    let l_lower = loader.to_ascii_lowercase();
                    let lm = i32::from(v.loaders.iter().any(|x| x.eq_ignore_ascii_case(&l_lower)));
                    let (cf, fh) = if let Some(primary) = pick_primary_file(v, is_modpack) {
                        let fname = primary.filename.to_ascii_lowercase();
                        let fh = i32::from(fname.contains(&l_lower));
                        let conflicting = ["neoforge", "forge", "quilt", "fabric"]
                            .iter()
                            .any(|other| *other != l_lower && fname.contains(other));
                        (i32::from(!(conflicting && fh == 0)), fh)
                    } else {
                        (1, 0)
                    };
                    (lm, cf, fh)
                } else {
                    (1, 1, 0)
                };

                let channel_rank = match v.version_type.as_deref().map(|s| s.to_ascii_lowercase()).as_deref() {
                    Some("release") => 3,
                    Some("beta") => 2,
                    _ => 1,
                };

                let standard_mc_rank = i32::from(
                    !strict_mc_version
                        && v.game_versions
                            .iter()
                            .any(|gv| is_standard_release_mc_version(gv)),
                );

                (loader_match, conflict_free, channel_rank, standard_mc_rank, fname_hint)
            };

            let (lm_a, cf_a, ch_a, sm_a, fh_a) = rank(a);
            let (lm_b, cf_b, ch_b, sm_b, fh_b) = rank(b);
            let dt_a = a.date_published.as_deref().unwrap_or("");
            let dt_b = b.date_published.as_deref().unwrap_or("");

            if is_modpack {
                (lm_a, cf_a, ch_a, sm_a, dt_a, fh_a, std::cmp::Reverse(*idx_a))
                    .cmp(&(lm_b, cf_b, ch_b, sm_b, dt_b, fh_b, std::cmp::Reverse(*idx_b)))
            } else {
                (lm_a, cf_a, ch_a, sm_a, fh_a, dt_a, std::cmp::Reverse(*idx_a))
                    .cmp(&(lm_b, cf_b, ch_b, sm_b, fh_b, dt_b, std::cmp::Reverse(*idx_b)))
            }
        })
        .map(|(_, v)| v)
}

async fn fetch_compatible_version(
    client: &reqwest::Client,
    project_id: &str,
    mc_version: &str,
    loader: Option<&ModLoaderType>,
    is_mod_like: bool,
    is_modpack: bool,
) -> AppResult<ModrinthVersion> {
    let safe_project_id = validate_modrinth_id(project_id)?;
    let url = format!("{}/project/{}/version", MODRINTH_API_BASE, safe_project_id);
    let clean_mc = mc_version.trim();
    let loader_opt = if is_mod_like {
        loader.and_then(loader_slug)
    } else {
        None
    };

    // 1. Strict query: both game_versions + loaders when both are specified
    if !clean_mc.is_empty() {
        if let Some(l) = loader_opt {
            let loaders_param = serde_json::to_string(&[l])?;
            let gv_param = serde_json::to_string(&[clean_mc])?;
            if let Ok(resp) = tokio::time::timeout(
                std::time::Duration::from_secs(20),
                client
                    .get(&url)
                    .query(&[
                        ("loaders", loaders_param.as_str()),
                        ("game_versions", gv_param.as_str()),
                    ])
                    .send(),
            )
            .await
            {
                if let Ok(r) = resp {
                    if r.status().is_success() {
                        if let Ok(versions) = r.json::<Vec<ModrinthVersion>>().await {
                            if let Some(best) =
                                select_best_version(versions, Some(l), true, is_modpack)
                            {
                                return Ok(best);
                            }
                        }
                    }
                }
            }
        }

        // 2. Filter only by game_versions
        let gv_param = serde_json::to_string(&[clean_mc])?;
        if let Ok(resp) = tokio::time::timeout(
            std::time::Duration::from_secs(20),
            client
                .get(&url)
                .query(&[("game_versions", gv_param.as_str())])
                .send(),
        )
        .await
        {
            if let Ok(r) = resp {
                if r.status().is_success() {
                    if let Ok(versions) = r.json::<Vec<ModrinthVersion>>().await {
                        if let Some(best) =
                            select_best_version(versions, loader_opt, true, is_modpack)
                        {
                            return Ok(best);
                        }
                    }
                }
            }
        }

        if is_mod_like && !is_modpack {
            return Err(AppError::from(format!(
                "Modrinth project '{}' has no downloadable version matching Minecraft {}",
                project_id, clean_mc
            )));
        }
    }

    // 3. Filter only by loaders (important when browsing modpacks across any MC version)
    if let Some(l) = loader_opt {
        let loaders_param = serde_json::to_string(&[l])?;
        if let Ok(resp) = tokio::time::timeout(
            std::time::Duration::from_secs(25),
            client
                .get(&url)
                .query(&[("loaders", loaders_param.as_str())])
                .send(),
        )
        .await
        {
            if let Ok(r) = resp {
                if r.status().is_success() {
                    if let Ok(versions) = r.json::<Vec<ModrinthVersion>>().await {
                        if let Some(best) =
                            select_best_version(versions, Some(l), false, is_modpack)
                        {
                            return Ok(best);
                        }
                    }
                }
            }
        }
    }

    // 4. Fallback: fetch project versions without filter and pick the newest release
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(30),
        client.get(&url).send(),
    )
    .await
    .map_err(|_| AppError::from("Timed out fetching Modrinth project versions"))??
    .error_for_status()?;

    let all_versions: Vec<ModrinthVersion> = resp.json().await?;

    select_best_version(all_versions, loader_opt, false, is_modpack).ok_or_else(|| {
        AppError::from(format!(
            "No downloadable Modrinth version found for project '{}'",
            project_id
        ))
    })
}

async fn fetch_version_by_id(client: &reqwest::Client, version_id: &str) -> AppResult<ModrinthVersion> {
    let safe_vid = validate_modrinth_id(version_id)?;
    let url = format!("{}/version/{}", MODRINTH_API_BASE, safe_vid);
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client.get(&url).send(),
    )
    .await
    .map_err(|_| AppError::from("Timed out fetching Modrinth version details"))??
    .error_for_status()?;

    let version = resp.json::<ModrinthVersion>().await?;
    Ok(version)
}

fn sanitize_mod_filename(raw: &str, fallback: &str) -> AppResult<String> {
    let trimmed_raw = raw.trim();
    if trimmed_raw.contains("..")
        || trimmed_raw.contains('/')
        || trimmed_raw.contains('\\')
        || trimmed_raw.contains(':')
        || trimmed_raw.chars().any(|c| c.is_control())
    {
        return Err(AppError::from(format!("Unsafe Modrinth filename '{}'", raw)));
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
        return Err(AppError::from(format!("Unsafe Modrinth filename '{}'", raw)));
    }
    Ok(chosen.to_string())
}

fn is_disallowed_download_ip(ip: IpAddr) -> bool {
    if ip.is_loopback() || ip.is_unspecified() || ip.is_multicast() {
        return true;
    }
    match ip {
        IpAddr::V4(v4) => {
            let oct = v4.octets();
            let is_cgnat = oct[0] == 100 && (64..=127).contains(&oct[1]);
            v4.is_private() || v4.is_link_local() || v4.is_broadcast() || is_cgnat
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_disallowed_download_ip(IpAddr::V4(mapped));
            }
            let seg0 = v6.segments()[0];
            let is_link_local = (seg0 & 0xffc0) == 0xfe80;
            let is_unique_local = (seg0 & 0xfe00) == 0xfc00;
            is_link_local || is_unique_local
        }
    }
}

pub(crate) fn validate_modrinth_download_url(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(AppError::from("Invalid Modrinth download URL"));
    }
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| AppError::from(format!("Invalid Modrinth download URL: {}", e)))?;
    if parsed.scheme() != "https" {
        return Err(AppError::from("Modrinth download URL must use HTTPS"));
    }
    let Some(host) = parsed.host_str() else {
        return Err(AppError::from("Modrinth download URL must contain a valid host"));
    };
    if host.eq_ignore_ascii_case("localhost") {
        return Err(AppError::from("Modrinth download URL cannot target localhost"));
    }
    let clean_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        if is_disallowed_download_ip(ip) {
            return Err(AppError::from(
                "Modrinth download URL cannot target private, loopback, or link-local IP addresses",
            ));
        }
    }
    Ok(trimmed.to_string())
}

/// Downloads a Modrinth item (mod, resourcepack, shader, or modpack) and required dependencies
/// into the target instance directory. When installing a `.mrpack` modpack, `instance` is mutated
/// with the exact `mc_version`, `loader`, and `loader_version` declared by `modrinth.index.json`.
pub async fn install_modrinth_item(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let mc_owned = instance.mc_version.clone();
    let loader_owned = instance.loader.clone();
    install_modrinth_item_with_filter(
        app,
        data_root,
        instance,
        item,
        concurrency,
        Some(mc_owned.as_str()),
        Some(&loader_owned),
    )
    .await
}

pub async fn install_modrinth_item_with_filter(
    app: Option<&tauri::AppHandle>,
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
        let client = api_client();
        let project_type_lower = item.project_type.trim().to_ascii_lowercase();
    let is_modpack = project_type_lower == "modpack";
    let is_mod_like = matches!(project_type_lower.as_str(), "mod" | "modpack");

    let explicit_vid = item
        .selected_version_id
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());

    let primary_version = if let Some(vid) = explicit_vid {
        fetch_version_by_id(&client, vid).await?
    } else if let Ok(v) = fetch_compatible_version(
        &client,
        &item.id,
        filter_mc_owned.as_deref().unwrap_or(""),
        filter_loader_owned.as_ref(),
        is_mod_like,
        is_modpack,
    )
    .await
    {
        v
    } else {
        return Err(AppError::from(format!(
            "No compatible version found for '{}' (Minecraft {} / {:?})",
            item.title,
            filter_mc_owned.as_deref().unwrap_or("any"),
            filter_loader_owned
        )));
    };

    let primary_file = pick_primary_file(&primary_version, is_modpack)
        .ok_or_else(|| AppError::from("Selected Modrinth version has no files"))?
        .clone();

    let instance_dir = data_root.join("instances").join(&instance.id);
    let mc_dir = instance_dir.join(".minecraft");

    // If installing a modpack (.mrpack), download it via DownloadEngine and import it into `instance`.
    if is_modpack || primary_file.filename.to_ascii_lowercase().ends_with(".mrpack") {
        let safe_mrpack_name = sanitize_mod_filename(&primary_file.filename, "modpack.mrpack")?;
        let mrpack_url = validate_modrinth_download_url(&primary_file.url)?;
        let tmp_dir = instance_dir.join("tmp");
        std::fs::create_dir_all(&tmp_dir)?;
        let mrpack_dest = tmp_dir.join(&safe_mrpack_name);
        let dl_size = primary_file.size.unwrap_or(0);
        let task_id = format!("mrpack-dl-{}", item.slug);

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
        let downloaded_len = engine
            .download_file(
                &mrpack_url,
                &mrpack_dest,
                primary_file.hashes.sha1.as_deref(),
                None,
            )
            .await?;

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

        let import_res = crate::services::content::modpack::import_mrpack(
            app,
            data_root,
            instance,
            &mrpack_dest,
            concurrency,
        )
        .await;

        let _ = std::fs::remove_dir_all(&tmp_dir);
        import_res?;

        return Ok(InstalledModFile {
            file_name: safe_mrpack_name,
            enabled: true,
            size_bytes: primary_file.size.unwrap_or(downloaded_len),
            sha1: primary_file.hashes.sha1.unwrap_or_default(),
            update_available: false,
            latest_version_id: Some(primary_version.id),
            latest_file_url: Some(mrpack_url),
            display_name: Some(item.title.clone()),
            ..Default::default()
        });
    }

    let dest_folder = mc_dir.join(target_subdir_for_project_type(&project_type_lower));
    tokio::fs::create_dir_all(&dest_folder).await?;

    let mut download_items: Vec<DownloadItem> = Vec::new();
    let mut visited_projects: HashSet<String> = HashSet::new();
    visited_projects.insert(item.id.clone());

    let safe_primary_name = sanitize_mod_filename(&primary_file.filename, "mod.jar")?;
    let primary_url = validate_modrinth_download_url(&primary_file.url)?;
    let primary_dest = dest_folder.join(&safe_primary_name);
    download_items.push(DownloadItem {
        url: primary_url.clone(),
        dest: primary_dest.clone(),
        sha1: primary_file.hashes.sha1.clone(),
        size: primary_file.size,
    });

    // Resolve required dependencies (1 hop deep, best effort)
    if let Some(deps) = &primary_version.dependencies {
        for dep in deps {
            if dep.dependency_type.as_deref() != Some("required") {
                continue;
            }
            if let Some(ref pid) = dep.project_id {
                if !visited_projects.insert(pid.clone()) {
                    continue;
                }
            }

            let dep_ver = if let Some(ref vid) = dep.version_id {
                fetch_version_by_id(&client, vid).await.ok()
            } else if let Some(ref pid) = dep.project_id {
                fetch_compatible_version(
                    &client,
                    pid,
                    &instance.mc_version,
                    Some(&instance.loader),
                    true,
                    false,
                )
                .await
                .ok()
            } else {
                None
            };

            if let Some(dv) = dep_ver {
                if let Some(df) = pick_primary_file(&dv, false) {
                    if let (Ok(safe_dep_name), Ok(dep_url)) = (
                        sanitize_mod_filename(&df.filename, "dep.jar"),
                        validate_modrinth_download_url(&df.url),
                    ) {
                        let dep_dest = mc_dir.join("mods").join(&safe_dep_name);
                        if !dep_dest.exists() {
                            download_items.push(DownloadItem {
                                url: dep_url,
                                dest: dep_dest,
                                sha1: df.hashes.sha1.clone(),
                                size: df.size,
                            });
                        }
                    }
                }
            }
        }
    }

    let engine = DownloadEngine::new(concurrency);
    engine
        .download_all(
            download_items,
            app,
            &format!("modrinth-{}", item.slug),
            &format!("Installing {}", item.title),
        )
        .await?;

    let bytes = tokio::fs::read(&primary_dest).await.unwrap_or_default();
    let sha1 = if !bytes.is_empty() {
        compute_sha1(&bytes)
    } else {
        primary_file.hashes.sha1.unwrap_or_default()
    };

    Ok(InstalledModFile {
        file_name: safe_primary_name,
        enabled: true,
        size_bytes: bytes.len() as u64,
        sha1,
        update_available: false,
        latest_version_id: Some(primary_version.id),
        latest_file_url: Some(primary_url),
        display_name: Some(item.title.clone()),
        ..Default::default()
    })
    })
    .await
}

fn update_check_loaders(loader: &ModLoaderType) -> Vec<&'static str> {
    match loader_slug(loader) {
        Some("quilt") => vec!["quilt", "fabric"],
        Some(l) => vec![l],
        None => vec!["fabric", "forge", "neoforge", "quilt"],
    }
}

async fn check_modrinth_updates_internal(
    instance_dir: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
) -> AppResult<(Vec<InstalledModFile>, HashMap<String, Option<String>>)> {
    let mut mods = list_installed_mods(instance_dir)?;
    let mut expected_sha1_by_old_sha1: HashMap<String, Option<String>> = HashMap::new();
    if mods.is_empty() {
        return Ok((mods, expected_sha1_by_old_sha1));
    }

    let hashes: Vec<String> = mods
        .iter()
        .map(|m| m.sha1.clone())
        .filter(|h| !h.is_empty())
        .collect();
    if hashes.is_empty() {
        return Ok((mods, expected_sha1_by_old_sha1));
    }

    let loaders = update_check_loaders(loader);

    let body = serde_json::json!({
        "hashes": hashes,
        "algorithm": "sha1",
        "loaders": loaders,
        "game_versions": [mc_version],
    });

    let client = api_client();
    let resp = tokio::time::timeout(
        std::time::Duration::from_secs(20),
        client
            .post(format!("{}/version_files/update", MODRINTH_API_BASE))
            .json(&body)
            .send(),
    )
    .await
    .map_err(|_| AppError::from("Modrinth update check timed out"))??;

    if !resp.status().is_success() {
        let err_text = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Modrinth update check failed: {}",
            err_text
        )));
    }

    let raw_updates_map: HashMap<String, ModrinthVersion> = resp.json().await?;
    let updates_map: HashMap<String, ModrinthVersion> = raw_updates_map
        .into_iter()
        .map(|(k, v)| (k.to_ascii_lowercase(), v))
        .collect();

    for m in &mut mods {
        let sha_key = m.sha1.to_ascii_lowercase();
        if let Some(latest_ver) = updates_map.get(&sha_key) {
            if let Some(primary) = pick_primary_file(latest_ver, false) {
                let latest_sha1 = primary.hashes.sha1.as_deref().unwrap_or("");
                let has_newer = !latest_sha1.is_empty()
                    && !latest_sha1.eq_ignore_ascii_case(&m.sha1);
                m.update_available = has_newer;
                m.latest_version_id = Some(latest_ver.id.clone());
                m.latest_file_url = Some(primary.url.clone());
                if has_newer {
                    expected_sha1_by_old_sha1.insert(sha_key, primary.hashes.sha1.clone());
                }
            }
        }
    }

    Ok((mods, expected_sha1_by_old_sha1))
}

/// Checks for Modrinth updates across all installed `.jar` / `.jar.disabled` mods via `/v2/version_files/update`.
pub async fn check_modrinth_updates(
    instance_dir: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
) -> AppResult<Vec<InstalledModFile>> {
    let (mods, _) = check_modrinth_updates_internal(instance_dir, mc_version, loader).await?;
    Ok(mods)
}

fn filename_from_url(url: &str, fallback: &str) -> String {
    let raw = url
        .rsplit('/')
        .next()
        .unwrap_or(fallback)
        .split('?')
        .next()
        .unwrap_or(fallback);
    let decoded = raw
        .replace("%20", " ")
        .replace("%2B", "+")
        .replace("%2b", "+")
        .replace("%5B", "[")
        .replace("%5D", "]");
    sanitize_mod_filename(&decoded, fallback).unwrap_or_else(|_| {
        sanitize_mod_filename(fallback, "updated-mod.jar")
            .unwrap_or_else(|_| "updated-mod.jar".to_string())
    })
}

/// Checks and updates selected mods (or all outdated mods if `selected_files` is empty) on Modrinth.
pub async fn update_selected_mods(
    app: Option<&tauri::AppHandle>,
    instance_dir: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
    selected_files: &[String],
    concurrency: usize,
) -> AppResult<Vec<InstalledModFile>> {
    let (checked, expected_hashes) =
        check_modrinth_updates_internal(instance_dir, mc_version, loader).await?;
    let filter_set: HashSet<String> = selected_files.iter().cloned().collect();
    let mods_folder = instance_dir.join(".minecraft").join("mods");
    std::fs::create_dir_all(&mods_folder)?;

    let mut download_items = Vec::new();
    let mut old_new_pairs: Vec<(std::path::PathBuf, std::path::PathBuf)> = Vec::new();
    let mut skipped_errors = Vec::new();

    for m in &checked {
        if !m.update_available {
            continue;
        }
        if !filter_set.is_empty() && !filter_set.contains(&m.file_name) {
            continue;
        }
        let Some(ref url) = m.latest_file_url else {
            skipped_errors.push(format!("{}: thiếu URL bản cập nhật", m.file_name));
            continue;
        };
        let validated_url = match validate_modrinth_download_url(url) {
            Ok(valid) => valid,
            Err(e) => {
                skipped_errors.push(format!("{}: {}", m.file_name, e));
                continue;
            }
        };
        let base_new_name = filename_from_url(&validated_url, &m.file_name);
        let final_name = if !m.enabled && !base_new_name.to_ascii_lowercase().ends_with(".disabled") {
            format!("{}.disabled", base_new_name)
        } else {
            base_new_name
        };
        let dest = mods_folder.join(&final_name);
        let sha1 = expected_hashes
            .get(&m.sha1.to_ascii_lowercase())
            .cloned()
            .flatten();
        download_items.push(DownloadItem {
            url: validated_url,
            dest: dest.clone(),
            sha1,
            size: None,
        });
        if final_name != m.file_name {
            old_new_pairs.push((mods_folder.join(&m.file_name), dest));
        }
    }

    if download_items.is_empty() && !skipped_errors.is_empty() {
        return Err(AppError::from(format!(
            "Không thể chuẩn bị tải bản cập nhật mod: {}",
            skipped_errors.join("; ")
        )));
    }

    if !download_items.is_empty() {
        let engine = DownloadEngine::new(concurrency);
        engine
            .download_all(
                download_items,
                app,
                "modrinth-batch-update",
                &format!("Updating Mod(s) for {}", mc_version),
            )
            .await?;

        for (old_path, new_path) in old_new_pairs {
            if new_path.is_file() && old_path.is_file() && old_path != new_path {
                let _ = std::fs::remove_file(old_path);
            }
        }
    }

    list_installed_mods(instance_dir)
}

/// 1-Click Performance & Shader Preset: installs compatible FPS optimization mods from Modrinth
/// (Sodium/Embeddium, Lithium/Canary, Iris/Oculus, FerriteCore, EntityCulling, ImmediatelyFast).
pub async fn install_performance_preset(
    data_root: &Path,
    instance: &InstanceConfig,
    concurrency: usize,
) -> AppResult<Vec<InstalledModFile>> {
    let slugs: Vec<&str> = match instance.loader {
        ModLoaderType::Fabric | ModLoaderType::Quilt => vec![
            "fabric-api",
            "sodium",
            "lithium",
            "iris",
            "ferrite-core",
            "entityculling",
            "immediatelyfast",
        ],
        ModLoaderType::Forge | ModLoaderType::NeoForge => vec![
            "embeddium",
            "oculus",
            "ferrite-core",
            "entityculling",
            "immediatelyfast",
        ],
        ModLoaderType::Vanilla => {
            return Err(AppError::from(
                "1-Click FPS Preset requires Fabric, Quilt, Forge, or NeoForge",
            ));
        }
    };

    let mut installed = Vec::new();
    let mut inst_mut = instance.clone();
    for slug in slugs {
        let item = ContentItem {
            id: slug.to_string(),
            slug: slug.to_string(),
            title: slug.to_string(),
            description: String::new(),
            author: String::new(),
            downloads: 0,
            follows: 0,
            updated_at: None,
            client_side: None,
            server_side: None,
            icon_url: None,
            project_type: "mod".to_string(),
            source: "Modrinth".to_string(),
            latest_version_id: None,
            categories: Vec::new(),
            game_versions: vec![instance.mc_version.clone()],
            loaders: Vec::new(),
            selected_version_id: None,
        };

        if let Ok(res) = install_modrinth_item(None, data_root, &mut inst_mut, &item, concurrency).await {
            installed.push(res);
        }
    }

    Ok(installed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_modrinth_facets_full() {
        let params = ModrinthSearchParams {
            query: "sodium".to_string(),
            project_type: "mod".to_string(),
            mc_versions: vec!["1.21.4".to_string(), "1.21.1".to_string()],
            loaders: vec![
                "fabric".to_string(),
                "neoforge".to_string(),
                "vanilla".to_string(),
            ],
            categories: vec!["optimization".to_string(), "utility".to_string()],
            environment: Some("client".to_string()),
            sort_by: Some("downloads".to_string()),
            offset: 24,
            limit: 24,
        };

        let facets = build_modrinth_facets(&params);
        assert_eq!(
            facets,
            vec![
                vec!["project_type:mod".to_string()],
                vec!["versions:1.21.4".to_string(), "versions:1.21.1".to_string()],
                vec![
                    "categories:fabric".to_string(),
                    "categories:neoforge".to_string()
                ],
                vec!["categories:optimization".to_string()],
                vec!["categories:utility".to_string()],
                vec![
                    "client_side:required".to_string(),
                    "client_side:optional".to_string(),
                ],
            ]
        );
        assert_eq!(normalize_sort_index(params.sort_by.as_deref()), "downloads");
    }

    #[test]
    fn test_build_modrinth_facets_shader_allows_vanilla_and_both_env() {
        let params = ModrinthSearchParams {
            query: String::new(),
            project_type: "shader".to_string(),
            mc_versions: vec![],
            loaders: vec!["iris".to_string(), "vanilla".to_string()],
            categories: vec!["atmosphere".to_string(), "low".to_string()],
            environment: Some("both".to_string()),
            sort_by: Some("updated".to_string()),
            offset: 0,
            limit: 24,
        };

        let facets = build_modrinth_facets(&params);
        assert_eq!(
            facets,
            vec![
                vec!["project_type:shader".to_string()],
                vec![
                    "categories:iris".to_string(),
                    "categories:vanilla".to_string()
                ],
                vec!["categories:atmosphere".to_string()],
                vec!["categories:low".to_string()],
                vec![
                    "client_side:required".to_string(),
                    "client_side:optional".to_string(),
                ],
                vec![
                    "server_side:required".to_string(),
                    "server_side:optional".to_string(),
                ],
            ]
        );
        assert_eq!(normalize_sort_index(params.sort_by.as_deref()), "updated");
    }

    #[test]
    fn test_select_best_version_prefers_mrpack_and_standard_release() {
        let snapshot_26_3 = ModrinthVersion {
            id: "v263".to_string(),
            project_id: None,
            version_number: Some("15.0.0-beta.4".to_string()),
            date_published: Some("2026-04-01T00:00:00Z".to_string()),
            version_type: Some("beta".to_string()),
            game_versions: vec!["26.3".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/cosign.zip".to_string(),
                filename: "cosign-bundle.zip".to_string(),
                primary: Some(false),
                size: Some(100),
            }, ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/fo263.mrpack".to_string(),
                filename: "FO-26.3.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };
        let release_1214 = ModrinthVersion {
            id: "v1214".to_string(),
            project_id: None,
            version_number: Some("8.2.0".to_string()),
            date_published: Some("2025-02-01T00:00:00Z".to_string()),
            version_type: Some("release".to_string()),
            game_versions: vec!["1.21.4".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/fo1214.mrpack".to_string(),
                filename: "FO-1.21.4-fabric.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };

        let picked = select_best_version(
            vec![snapshot_26_3, release_1214],
            Some("fabric"),
            false,
            true,
        )
        .expect("should pick version");
        assert_eq!(picked.id, "v1214");
    }

    #[test]
    fn test_select_best_version_prefers_newest_date_on_tie() {
        let older_release = ModrinthVersion {
            id: "old".to_string(),
            project_id: None,
            version_number: Some("1.0.0".to_string()),
            date_published: Some("2024-06-01T10:00:00Z".to_string()),
            version_type: Some("release".to_string()),
            game_versions: vec!["1.21.1".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/pack-1.0.0.mrpack".to_string(),
                filename: "pack-1.0.0.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };
        let newest_release = ModrinthVersion {
            id: "newest".to_string(),
            project_id: None,
            version_number: Some("2.0.0".to_string()),
            date_published: Some("2025-11-15T12:00:00Z".to_string()),
            version_type: Some("release".to_string()),
            game_versions: vec!["1.21.4".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/pack-2.0.0.mrpack".to_string(),
                filename: "pack-2.0.0.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };

        // Regardless of list order (Modrinth newest-first or reverse), newest release must win
        let picked_first = select_best_version(
            vec![newest_release.clone(), older_release.clone()],
            None,
            false,
            true,
        )
        .expect("should pick version");
        assert_eq!(picked_first.id, "newest");

        let picked_second =
            select_best_version(vec![older_release, newest_release], None, false, true)
                .expect("should pick version");
        assert_eq!(picked_second.id, "newest");
    }

    #[test]
    fn test_modrinth_filename_and_url_validation() {
        assert!(sanitize_mod_filename("sodium-fabric-0.6.5.jar", "fallback.jar").is_ok());
        assert!(sanitize_mod_filename("../../evil.jar", "fallback.jar").is_err());
        assert!(sanitize_mod_filename("sub\\evil.jar", "fallback.jar").is_err());
        assert!(validate_modrinth_download_url("https://cdn.modrinth.com/data/x/mod.jar").is_ok());
        for bad_url in [
            "file:///C:/Windows/System32/calc.exe",
            "http://cdn.modrinth.com/data/x/mod.jar",
            "https://localhost/mod.jar",
            "https://127.0.0.1/mod.jar",
            "https://169.254.169.254/latest/meta-data/",
            "https://10.0.0.1/mod.jar",
            "https://192.168.1.50/mod.jar",
        ] {
            assert!(
                validate_modrinth_download_url(bad_url).is_err(),
                "expected URL rejection for {:?}",
                bad_url
            );
        }
        assert!(validate_modrinth_id("AANobbMI").is_ok());
        assert!(validate_modrinth_id("fabulously-optimized").is_ok());
        assert!(validate_modrinth_id("../etc/passwd").is_err());
        assert!(validate_modrinth_id("foo?admin=1").is_err());
    }

    #[test]
    fn test_update_check_loaders_includes_fabric_for_quilt() {
        assert_eq!(update_check_loaders(&ModLoaderType::Quilt), vec!["quilt", "fabric"]);
        assert_eq!(update_check_loaders(&ModLoaderType::Fabric), vec!["fabric"]);
        assert_eq!(update_check_loaders(&ModLoaderType::Forge), vec!["forge"]);
        assert_eq!(update_check_loaders(&ModLoaderType::NeoForge), vec!["neoforge"]);
        assert_eq!(
            update_check_loaders(&ModLoaderType::Vanilla),
            vec!["fabric", "forge", "neoforge", "quilt"]
        );
    }

    #[test]
    fn test_gallery_image_deserializes_raw_url() {
        let with_raw: ProjectGalleryImage = serde_json::from_str(
            r#"{"url":"https://cdn.modrinth.com/thumb.webp","raw_url":"https://cdn.modrinth.com/orig.png","title":"Shot"}"#,
        )
        .unwrap();
        assert_eq!(
            with_raw.raw_url.as_deref(),
            Some("https://cdn.modrinth.com/orig.png")
        );

        let without_raw: ProjectGalleryImage =
            serde_json::from_str(r#"{"url":"https://cdn.modrinth.com/thumb.webp"}"#).unwrap();
        assert!(without_raw.raw_url.is_none());
    }

    #[test]
    fn test_select_best_version_modpack_prefers_newest_release_over_newer_alpha() {
        let older_release = ModrinthVersion {
            id: "rel_old".to_string(),
            project_id: None,
            version_number: Some("1.0.0".to_string()),
            date_published: Some("2025-02-01T00:00:00Z".to_string()),
            version_type: Some("release".to_string()),
            game_versions: vec!["1.21.4".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/old.mrpack".to_string(),
                filename: "pack-1.0.0.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };
        let newest_release = ModrinthVersion {
            id: "rel_new".to_string(),
            project_id: None,
            version_number: Some("2.0.0".to_string()),
            date_published: Some("2026-04-10T00:00:00Z".to_string()),
            version_type: Some("release".to_string()),
            game_versions: vec!["26.1".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/new.mrpack".to_string(),
                filename: "pack-2.0.0.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };
        let newer_alpha = ModrinthVersion {
            id: "alpha_newer".to_string(),
            project_id: None,
            version_number: Some("3.0.0-alpha.1".to_string()),
            date_published: Some("2026-12-01T00:00:00Z".to_string()),
            version_type: Some("alpha".to_string()),
            game_versions: vec!["26.2".to_string()],
            loaders: vec!["fabric".to_string()],
            files: vec![ModrinthFile {
                hashes: ModrinthFileHashes::default(),
                url: "https://example.com/alpha.mrpack".to_string(),
                filename: "pack-fabric-3.0.0-alpha.1.mrpack".to_string(),
                primary: Some(true),
                size: Some(1000),
            }],
            dependencies: None,
        };

        let picked = select_best_version(
            vec![newer_alpha, older_release, newest_release],
            Some("fabric"),
            false,
            true,
        )
        .expect("should pick newest release");
        assert_eq!(picked.id, "rel_new");
    }
}
