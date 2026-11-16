use std::collections::{HashMap, HashSet};
use std::path::Path;

use serde::Deserialize;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::content::modpack::list_installed_mods;
use crate::services::content::{ContentItem, InstalledModFile};
use crate::services::downloader::{compute_sha1, DownloadEngine, DownloadItem};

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
    files: Vec<ModrinthFile>,
    dependencies: Option<Vec<ModrinthDependency>>,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthFile {
    hashes: ModrinthFileHashes,
    url: String,
    filename: String,
    primary: Option<bool>,
    size: Option<u64>,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthFileHashes {
    sha1: Option<String>,
}

#[derive(Deserialize, Debug, Clone)]
struct ModrinthDependency {
    version_id: Option<String>,
    project_id: Option<String>,
    dependency_type: String,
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

fn build_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("MC-Launcher/0.1.0 (https://github.com/mc-launcher)")
        .timeout(std::time::Duration::from_secs(30))
        .build()?)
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
    match sort_by.map(str::trim).unwrap_or("relevance").to_ascii_lowercase().as_str() {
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
    let client = build_client()?;
    let facets = build_modrinth_facets(params);
    let facets_json = serde_json::to_string(&facets)?;
    let clamped_limit = params.limit.clamp(1, 100).to_string();
    let offset_str = params.offset.to_string();
    let sort_index = normalize_sort_index(params.sort_by.as_deref());

    let resp = client
        .get(format!("{}/search", MODRINTH_API_BASE))
        .query(&[
            ("query", params.query.trim()),
            ("index", sort_index),
            ("offset", offset_str.as_str()),
            ("limit", clamped_limit.as_str()),
            ("facets", facets_json.as_str()),
        ])
        .send()
        .await?;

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
            }
        })
        .collect())
}

async fn fetch_compatible_version(
    client: &reqwest::Client,
    project_id: &str,
    mc_version: &str,
    loader: &ModLoaderType,
    is_mod_like: bool,
) -> AppResult<ModrinthVersion> {
    let url = format!("{}/project/{}/version", MODRINTH_API_BASE, project_id);

    // First attempt with strict game_versions + loaders filter for mod/modpack
    if is_mod_like {
        if let Some(l) = loader_slug(loader) {
            let loaders_param = serde_json::to_string(&[l])?;
            let gv_param = serde_json::to_string(&[mc_version])?;
            let resp = client
                .get(&url)
                .query(&[
                    ("loaders", loaders_param.as_str()),
                    ("game_versions", gv_param.as_str()),
                ])
                .send()
                .await?;
            if resp.status().is_success() {
                if let Ok(versions) = resp.json::<Vec<ModrinthVersion>>().await {
                    if let Some(v) = versions.into_iter().find(|v| !v.files.is_empty()) {
                        return Ok(v);
                    }
                }
            }
        }
    }

    // Second attempt filtered only by game_versions
    let gv_param = serde_json::to_string(&[mc_version])?;
    let resp = client
        .get(&url)
        .query(&[("game_versions", gv_param.as_str())])
        .send()
        .await?;
    if resp.status().is_success() {
        if let Ok(versions) = resp.json::<Vec<ModrinthVersion>>().await {
            if let Some(v) = versions.into_iter().find(|v| !v.files.is_empty()) {
                return Ok(v);
            }
        }
    }

    // Fallback: latest available version
    let all_versions: Vec<ModrinthVersion> = client
        .get(&url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    all_versions
        .into_iter()
        .find(|v| !v.files.is_empty())
        .ok_or_else(|| {
            AppError::from(format!(
                "No downloadable Modrinth version found for project '{}'",
                project_id
            ))
        })
}

async fn fetch_version_by_id(client: &reqwest::Client, version_id: &str) -> AppResult<ModrinthVersion> {
    let url = format!("{}/version/{}", MODRINTH_API_BASE, version_id);
    let version = client
        .get(&url)
        .send()
        .await?
        .error_for_status()?
        .json::<ModrinthVersion>()
        .await?;
    Ok(version)
}

fn pick_primary_file(version: &ModrinthVersion) -> Option<&ModrinthFile> {
    version
        .files
        .iter()
        .find(|f| f.primary == Some(true))
        .or_else(|| version.files.first())
}

/// Downloads a Modrinth item (mod, resourcepack, shader, or modpack) and required dependencies
/// into the target instance directory.
pub async fn install_modrinth_item(
    data_root: &Path,
    instance: &InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let client = build_client()?;
    let project_type_lower = item.project_type.trim().to_ascii_lowercase();
    let is_mod_like = matches!(project_type_lower.as_str(), "mod" | "modpack");

    let primary_version = if let Ok(v) = fetch_compatible_version(
        &client,
        &item.id,
        &instance.mc_version,
        &instance.loader,
        is_mod_like,
    )
    .await
    {
        v
    } else if let Some(ref vid) = item.latest_version_id {
        fetch_version_by_id(&client, vid).await?
    } else {
        return Err(AppError::from(format!(
            "Could not resolve a compatible version for '{}'",
            item.title
        )));
    };

    let primary_file = pick_primary_file(&primary_version)
        .ok_or_else(|| AppError::from("Selected Modrinth version has no files"))?
        .clone();

    let instance_dir = data_root.join("instances").join(&instance.id);
    let mc_dir = instance_dir.join(".minecraft");

    // If installing a modpack (.mrpack), download it to backups/downloads temp and import it.
    if project_type_lower == "modpack" || primary_file.filename.ends_with(".mrpack") {
        let tmp_dir = instance_dir.join("tmp");
        std::fs::create_dir_all(&tmp_dir)?;
        let mrpack_dest = tmp_dir.join(&primary_file.filename);
        let engine = DownloadEngine::new(concurrency);
        engine
            .download_file(
                &primary_file.url,
                &mrpack_dest,
                primary_file.hashes.sha1.as_deref(),
                None,
            )
            .await?;

        let mut cloned_inst = instance.clone();
        crate::services::content::modpack::import_mrpack(
            data_root,
            &mut cloned_inst,
            &mrpack_dest,
            concurrency,
        )
        .await?;
        let _ = std::fs::remove_file(&mrpack_dest);

        return Ok(InstalledModFile {
            file_name: primary_file.filename,
            enabled: true,
            size_bytes: primary_file.size.unwrap_or(0),
            sha1: primary_file.hashes.sha1.unwrap_or_default(),
            update_available: false,
            latest_version_id: Some(primary_version.id),
            latest_file_url: Some(primary_file.url),
        });
    }

    let dest_folder = mc_dir.join(target_subdir_for_project_type(&project_type_lower));
    tokio::fs::create_dir_all(&dest_folder).await?;

    let mut download_items: Vec<DownloadItem> = Vec::new();
    let mut visited_projects: HashSet<String> = HashSet::new();
    visited_projects.insert(item.id.clone());

    let primary_dest = dest_folder.join(&primary_file.filename);
    download_items.push(DownloadItem {
        url: primary_file.url.clone(),
        dest: primary_dest.clone(),
        sha1: primary_file.hashes.sha1.clone(),
        size: primary_file.size,
    });

    // Resolve required dependencies (1 hop deep, best effort)
    if let Some(deps) = &primary_version.dependencies {
        for dep in deps {
            if dep.dependency_type != "required" {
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
                fetch_compatible_version(&client, pid, &instance.mc_version, &instance.loader, true)
                    .await
                    .ok()
            } else {
                None
            };

            if let Some(dv) = dep_ver {
                if let Some(df) = pick_primary_file(&dv) {
                    let dep_dest = mc_dir.join("mods").join(&df.filename);
                    if !dep_dest.exists() {
                        download_items.push(DownloadItem {
                            url: df.url.clone(),
                            dest: dep_dest,
                            sha1: df.hashes.sha1.clone(),
                            size: df.size,
                        });
                    }
                }
            }
        }
    }

    let engine = DownloadEngine::new(concurrency);
    engine
        .download_all(
            download_items,
            None,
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
        file_name: primary_file.filename,
        enabled: true,
        size_bytes: bytes.len() as u64,
        sha1,
        update_available: false,
        latest_version_id: Some(primary_version.id),
        latest_file_url: Some(primary_file.url),
    })
}

/// Checks for Modrinth updates across all installed `.jar` / `.jar.disabled` mods via `/v2/version_files/update`.
pub async fn check_modrinth_updates(
    instance_dir: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
) -> AppResult<Vec<InstalledModFile>> {
    let mut mods = list_installed_mods(instance_dir)?;
    if mods.is_empty() {
        return Ok(mods);
    }

    let hashes: Vec<String> = mods
        .iter()
        .map(|m| m.sha1.clone())
        .filter(|h| !h.is_empty())
        .collect();
    if hashes.is_empty() {
        return Ok(mods);
    }

    let loaders: Vec<&str> = match loader_slug(loader) {
        Some(l) => vec![l],
        None => vec!["fabric", "forge", "neoforge", "quilt"],
    };

    let body = serde_json::json!({
        "hashes": hashes,
        "algorithm": "sha1",
        "loaders": loaders,
        "game_versions": [mc_version],
    });

    let client = build_client()?;
    let resp = client
        .post(format!("{}/version_files/update", MODRINTH_API_BASE))
        .json(&body)
        .send()
        .await?;

    if !resp.status().is_success() {
        let err_text = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Modrinth update check failed: {}",
            err_text
        )));
    }

    let updates_map: HashMap<String, ModrinthVersion> = resp.json().await?;

    for m in &mut mods {
        if let Some(latest_ver) = updates_map.get(&m.sha1) {
            if let Some(primary) = pick_primary_file(latest_ver) {
                let latest_sha1 = primary.hashes.sha1.as_deref().unwrap_or("");
                let has_newer = !latest_sha1.is_empty()
                    && !latest_sha1.eq_ignore_ascii_case(&m.sha1);
                m.update_available = has_newer;
                m.latest_version_id = Some(latest_ver.id.clone());
                m.latest_file_url = Some(primary.url.clone());
            }
        }
    }

    Ok(mods)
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
            loaders: vec!["fabric".to_string(), "neoforge".to_string(), "vanilla".to_string()],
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
                vec!["categories:fabric".to_string(), "categories:neoforge".to_string()],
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
                vec!["categories:iris".to_string(), "categories:vanilla".to_string()],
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
}
