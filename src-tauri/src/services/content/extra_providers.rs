use std::time::Duration;
use std::path::Path;

use futures::future::join_all;
use serde_json::Value;
use tokio::sync::RwLock;

use crate::error::{AppError, AppResult};
use crate::models::instance::{InstanceConfig, ModLoaderType};
use crate::services::content::{
    ContentItem, ContentProjectDetails, ContentProjectVersion, InstalledModFile,
    ProjectVersionFile,
};
use crate::services::content::modrinth::validate_modrinth_download_url;
use crate::services::downloader::{shared_http_client, DownloadEngine, DownloadItem};

const FTB_API_BASE: &str = "https://api.feed-the-beast.com/v1/modpacks/public";
const TECHNIC_API_BASE: &str = "https://api.technicpack.net";
const ATLAUNCHER_ALL_PACKS_URL: &str = "https://api.atlauncher.com/v1/packs/full/all";

static ATLAUNCHER_CACHE: RwLock<Option<Vec<ContentItem>>> = RwLock::const_new(None);

fn percent_encode_query(s: &str) -> String {
    let mut out = String::with_capacity(s.len() * 2);
    for b in s.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub async fn search_ftb_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let capped = limit.clamp(1, 20);
    let list_url = if query.trim().is_empty() {
        format!("{}/modpack/popular/installs/{}", FTB_API_BASE, capped)
    } else {
        format!(
            "{}/modpack/search/{}?term={}",
            FTB_API_BASE,
            capped,
            percent_encode_query(query.trim())
        )
    };

    let resp = shared_http_client()
        .get(&list_url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;
    let val: Value = resp.json().await?;
    let ids: Vec<u64> = val
        .get("packs")
        .and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|n| n.as_u64()).take(12).collect())
        .unwrap_or_default();

    let client = shared_http_client();
    let futs = ids.into_iter().map(|id| async move {
        let detail_url = format!("{}/modpack/{}", FTB_API_BASE, id);
        let r = client
            .get(&detail_url)
            .timeout(Duration::from_secs(10))
            .send()
            .await
            .ok()?;
        if !r.status().is_success() {
            return None;
        }
        let d = r.json::<Value>().await.ok()?;
        let name = d.get("name").and_then(|v| v.as_str())?.to_string();
        let slug = name.to_ascii_lowercase().replace(' ', "-");
        let synopsis = d
            .get("synopsis")
            .or_else(|| d.get("description"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let author = d
            .get("authors")
            .and_then(|v| v.as_array())
            .and_then(|a| a.first())
            .and_then(|x| x.get("name"))
            .and_then(|v| v.as_str())
            .unwrap_or("FTB Team")
            .to_string();
        let installs = d.get("installs").and_then(|v| v.as_u64()).unwrap_or(0);
        let icon_url = d
            .get("art")
            .and_then(|v| v.as_array())
            .and_then(|arr| {
                arr.iter()
                    .find(|a| a.get("type").and_then(|t| t.as_str()) == Some("square"))
                    .or_else(|| arr.first())
            })
            .and_then(|a| a.get("url"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let tags: Vec<String> = d
            .get("tags")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                    .take(4)
                    .collect()
            })
            .unwrap_or_default();

        Some(ContentItem {
            id: id.to_string(),
            slug,
            title: name,
            description: synopsis,
            author,
            downloads: installs,
            follows: d.get("plays").and_then(|v| v.as_u64()).unwrap_or(0),
            updated_at: None,
            client_side: Some("required".to_string()),
            server_side: Some("optional".to_string()),
            icon_url,
            project_type: "modpack".to_string(),
            source: "FTB".to_string(),
            latest_version_id: d
                .get("versions")
                .and_then(|v| v.as_array())
                .and_then(|arr| {
                    arr.iter()
                        .rev()
                        .find(|ver| {
                            ver.get("type")
                                .and_then(|t| t.as_str())
                                .is_some_and(|t| t.eq_ignore_ascii_case("release"))
                        })
                        .or_else(|| arr.last())
                })
                .and_then(|ver| ver.get("id"))
                .and_then(|n| n.as_u64())
                .map(|n| n.to_string()),
            categories: tags,
            game_versions: Vec::new(),
            loaders: Vec::new(),
            selected_version_id: None,
        })
    });

    Ok(join_all(futs).await.into_iter().flatten().collect())
}

pub fn parse_technic_payload(raw: &str, limit: usize) -> Vec<ContentItem> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(arr) = val.get("modpacks").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    arr.iter()
        .take(limit.clamp(1, 30))
        .filter_map(|item| {
            let slug = item.get("slug")?.as_str()?.to_string();
            let title = item
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(&slug)
                .to_string();
            let url = item
                .get("url")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            Some(ContentItem {
                id: slug.clone(),
                slug,
                title,
                description: if url.is_empty() {
                    "Technic Platform Modpack".to_string()
                } else {
                    url
                },
                author: "Technic".to_string(),
                downloads: 0,
                follows: 0,
                updated_at: None,
                client_side: Some("required".to_string()),
                server_side: Some("optional".to_string()),
                icon_url: item
                    .get("iconUrl")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string()),
                project_type: "modpack".to_string(),
                source: "Technic".to_string(),
                latest_version_id: None,
                categories: vec!["modpack".to_string()],
                game_versions: Vec::new(),
                loaders: Vec::new(),
                selected_version_id: None,
            })
        })
        .collect()
}

pub async fn search_technic_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let url = if query.trim().is_empty() {
        format!("{}/trending?build=aetherium", TECHNIC_API_BASE)
    } else {
        format!(
            "{}/search?q={}&build=aetherium",
            TECHNIC_API_BASE,
            percent_encode_query(query.trim())
        )
    };
    let resp = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?;
    let raw = resp.text().await?;
    Ok(parse_technic_payload(&raw, limit))
}

pub fn parse_atlauncher_payload(raw: &str) -> Vec<ContentItem> {
    let Ok(val) = serde_json::from_str::<Value>(raw) else {
        return Vec::new();
    };
    let Some(arr) = val.get("data").and_then(|v| v.as_array()) else {
        return Vec::new();
    };

    arr.iter()
        .filter_map(|item| {
            let id = item.get("id").and_then(|v| v.as_u64())?;
            let title = item.get("name").and_then(|v| v.as_str())?.to_string();
            let slug = item
                .get("safeName")
                .and_then(|v| v.as_str())
                .unwrap_or(&title)
                .to_ascii_lowercase();
            let description = item
                .get("description")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let versions: Vec<String> = item
                .get("versions")
                .and_then(|v| v.as_array())
                .map(|vs| {
                    vs.iter()
                        .filter_map(|ver| {
                            ver.get("minecraft")
                                .and_then(|m| m.as_str())
                                .map(|s| s.to_string())
                        })
                        .take(3)
                        .collect()
                })
                .unwrap_or_default();

            Some(ContentItem {
                id: id.to_string(),
                slug,
                title,
                description,
                author: "ATLauncher".to_string(),
                downloads: 0,
                follows: 0,
                updated_at: None,
                client_side: Some("required".to_string()),
                server_side: Some("optional".to_string()),
                icon_url: None,
                project_type: "modpack".to_string(),
                source: "ATLauncher".to_string(),
                latest_version_id: None,
                categories: vec!["modpack".to_string()],
                game_versions: versions,
                loaders: Vec::new(),
                selected_version_id: None,
            })
        })
        .collect()
}

pub async fn search_atlauncher_modpacks(query: &str, limit: usize) -> AppResult<Vec<ContentItem>> {
    let cached = { ATLAUNCHER_CACHE.read().await.clone() };
    let all = match cached {
        Some(list) if !list.is_empty() => list,
        _ => {
            let resp = shared_http_client()
                .get(ATLAUNCHER_ALL_PACKS_URL)
                .timeout(Duration::from_secs(20))
                .send()
                .await?
                .error_for_status()?;
            let raw = resp.text().await?;
            let parsed = parse_atlauncher_payload(&raw);
            if !parsed.is_empty() {
                *ATLAUNCHER_CACHE.write().await = Some(parsed.clone());
            }
            parsed
        }
    };

    let q = query.trim().to_ascii_lowercase();
    let capped = limit.clamp(1, 30);
    let filtered: Vec<ContentItem> = all
        .iter()
        .filter(|p| {
            q.is_empty()
                || p.title.to_ascii_lowercase().contains(&q)
                || p.description.to_ascii_lowercase().contains(&q)
        })
        .take(capped)
        .cloned()
        .collect();
    Ok(filtered)
}

fn validate_safe_rel_path(raw: &str) -> AppResult<String> {
    let norm = raw.trim().replace('\\', "/");
    let stripped = norm.trim_start_matches("./").trim_start_matches('/');
    if stripped.is_empty()
        || stripped.contains('\0')
        || stripped.contains(':')
        || stripped.split('/').any(|s| s == ".." || s.is_empty())
    {
        return Err(AppError::from(format!("Unsafe relative path '{}'", raw)));
    }
    Ok(stripped.to_string())
}

pub async fn get_ftb_project_details(pack_id: &str) -> AppResult<ContentProjectDetails> {
    let clean_id = pack_id.trim();
    if !clean_id.chars().all(|c| c.is_ascii_digit()) || clean_id.is_empty() {
        return Err(AppError::from("Invalid FTB modpack ID"));
    }
    let url = format!("{}/modpack/{}", FTB_API_BASE, clean_id);
    let d: Value = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let title = d
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(clean_id)
        .to_string();
    let description = d
        .get("synopsis")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let body = d
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or(&description)
        .to_string();
    let icon_url = d
        .get("art")
        .and_then(|v| v.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|a| a.get("type").and_then(|t| t.as_str()) == Some("square"))
                .or_else(|| arr.first())
        })
        .and_then(|a| a.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());
    let categories = d
        .get("tags")
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|t| t.get("name").and_then(|n| n.as_str()).map(|s| s.to_string()))
                .collect()
        })
        .unwrap_or_default();
    let mut game_versions = Vec::new();
    let mut loaders = Vec::new();
    if let Some(vers) = d.get("versions").and_then(|v| v.as_array()) {
        for ver in vers {
            if let Some(targets) = ver.get("targets").and_then(|t| t.as_array()) {
                for t in targets {
                    let tname = t.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let tver = t.get("version").and_then(|n| n.as_str()).unwrap_or("");
                    if tname.eq_ignore_ascii_case("minecraft")
                        && !tver.is_empty()
                        && !game_versions.iter().any(|x| x == tver)
                    {
                        game_versions.push(tver.to_string());
                    } else if matches!(
                        tname.to_ascii_lowercase().as_str(),
                        "fabric" | "forge" | "neoforge" | "quilt"
                    ) && !loaders.iter().any(|x: &String| x.eq_ignore_ascii_case(tname))
                    {
                        loaders.push(tname.to_ascii_lowercase());
                    }
                }
            }
        }
    }
    Ok(ContentProjectDetails {
        id: clean_id.to_string(),
        slug: title.to_ascii_lowercase().replace(' ', "-"),
        title,
        description,
        body,
        project_type: "modpack".to_string(),
        downloads: d.get("installs").and_then(|v| v.as_u64()).unwrap_or(0),
        followers: d.get("plays").and_then(|v| v.as_u64()).unwrap_or(0),
        categories,
        loaders,
        game_versions,
        client_side: Some("required".to_string()),
        server_side: Some("optional".to_string()),
        icon_url,
        ..Default::default()
    })
}

pub async fn list_ftb_project_versions(pack_id: &str) -> AppResult<Vec<ContentProjectVersion>> {
    let clean_id = pack_id.trim();
    if !clean_id.chars().all(|c| c.is_ascii_digit()) || clean_id.is_empty() {
        return Err(AppError::from("Invalid FTB modpack ID"));
    }
    let url = format!("{}/modpack/{}", FTB_API_BASE, clean_id);
    let d: Value = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let mut out = Vec::new();
    if let Some(vers) = d.get("versions").and_then(|v| v.as_array()) {
        for ver in vers.iter().rev() {
            let vid = ver
                .get("id")
                .and_then(|v| v.as_u64())
                .map(|n| n.to_string())
                .unwrap_or_default();
            if vid.is_empty() {
                continue;
            }
            let name = ver
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or(&vid)
                .to_string();
            let vtype = ver
                .get("type")
                .and_then(|v| v.as_str())
                .unwrap_or("release")
                .to_ascii_lowercase();
            let updated = ver
                .get("updated")
                .and_then(|v| v.as_i64())
                .and_then(|ts| chrono::DateTime::from_timestamp(ts, 0))
                .map(|dt| dt.to_rfc3339())
                .unwrap_or_default();
            let mut game_versions = Vec::new();
            let mut loaders = Vec::new();
            if let Some(targets) = ver.get("targets").and_then(|t| t.as_array()) {
                for t in targets {
                    let tname = t.get("name").and_then(|n| n.as_str()).unwrap_or("");
                    let tver = t.get("version").and_then(|n| n.as_str()).unwrap_or("");
                    if tname.eq_ignore_ascii_case("minecraft") && !tver.is_empty() {
                        game_versions.push(tver.to_string());
                    } else if matches!(
                        tname.to_ascii_lowercase().as_str(),
                        "fabric" | "forge" | "neoforge" | "quilt"
                    ) {
                        loaders.push(tname.to_ascii_lowercase());
                    }
                }
            }
            out.push(ContentProjectVersion {
                id: vid,
                project_id: clean_id.to_string(),
                name: name.clone(),
                version_number: name,
                version_type: vtype,
                game_versions,
                loaders,
                date_published: updated,
                downloads: 0,
                featured: false,
                files: Vec::new(),
                dependencies: Vec::new(),
                changelog: None,
            });
        }
    }
    Ok(out)
}

pub async fn install_ftb_modpack(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let pack_id = item.id.trim();
    if !pack_id.chars().all(|c| c.is_ascii_digit()) || pack_id.is_empty() {
        return Err(AppError::from("Invalid FTB modpack ID"));
    }
    let version_id = item
        .selected_version_id
        .as_deref()
        .or(item.latest_version_id.as_deref())
        .map(str::trim)
        .filter(|s| !s.is_empty() && s.chars().all(|c| c.is_ascii_digit()))
        .ok_or_else(|| AppError::from("FTB modpack version ID is missing"))?;

    let url = format!("{}/modpack/{}/{}", FTB_API_BASE, pack_id, version_id);
    let manifest: Value = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(20))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    if let Some(targets) = manifest.get("targets").and_then(|t| t.as_array()) {
        for t in targets {
            let tname = t.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let tver = t.get("version").and_then(|n| n.as_str()).unwrap_or("");
            if tver.is_empty() {
                continue;
            }
            match tname.to_ascii_lowercase().as_str() {
                "minecraft" => instance.mc_version = tver.to_string(),
                "fabric" => {
                    instance.loader = ModLoaderType::Fabric;
                    instance.loader_version = Some(tver.to_string());
                }
                "quilt" => {
                    instance.loader = ModLoaderType::Quilt;
                    instance.loader_version = Some(tver.to_string());
                }
                "neoforge" => {
                    instance.loader = ModLoaderType::NeoForge;
                    instance.loader_version = Some(tver.to_string());
                }
                "forge" => {
                    instance.loader = ModLoaderType::Forge;
                    instance.loader_version = Some(tver.to_string());
                }
                _ => {}
            }
        }
    }

    let mc_dir = data_root.join("instances").join(&instance.id).join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;

    let mut downloads = Vec::new();
    if let Some(files) = manifest.get("files").and_then(|f| f.as_array()) {
        for f in files {
            if f.get("clientonly").and_then(|b| b.as_bool()) == Some(false)
                && f.get("serveronly").and_then(|b| b.as_bool()) == Some(true)
            {
                continue;
            }
            let Some(file_url) = f.get("url").and_then(|u| u.as_str()).filter(|u| !u.is_empty())
            else {
                continue;
            };
            let validated_url = validate_modrinth_download_url(file_url)?;
            let rel_dir = f.get("path").and_then(|p| p.as_str()).unwrap_or(".");
            let fname = f
                .get("name")
                .and_then(|n| n.as_str())
                .ok_or_else(|| AppError::from("FTB manifest entry missing file name"))?;
            let combined = if rel_dir == "." || rel_dir == "./" || rel_dir.is_empty() {
                fname.to_string()
            } else {
                format!("{}/{}", rel_dir.trim_end_matches('/'), fname)
            };
            let safe_rel = validate_safe_rel_path(&combined)?;
            let dest = mc_dir.join(safe_rel.replace('/', std::path::MAIN_SEPARATOR_STR));
            downloads.push(DownloadItem {
                url: validated_url,
                dest,
                sha1: f
                    .get("sha1")
                    .and_then(|s| s.as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| s.to_string()),
                size: f.get("size").and_then(|n| n.as_u64()),
            });
        }
    }

    if downloads.is_empty() {
        return Err(AppError::from(
            "FTB modpack version returned no downloadable client files.",
        ));
    }

    let engine = DownloadEngine::new(concurrency.clamp(1, 32));
    engine
        .download_all(
            downloads,
            app,
            &format!("ftb-pack-{}", pack_id),
            &format!("Installing FTB: {}", item.title),
        )
        .await?;

    Ok(InstalledModFile {
        file_name: format!("ftb-{}-{}.pack", pack_id, version_id),
        enabled: true,
        size_bytes: 0,
        sha1: String::new(),
        update_available: false,
        latest_version_id: Some(version_id.to_string()),
        latest_file_url: None,
        display_name: Some(item.title.clone()),
        ..Default::default()
    })
}

pub async fn get_technic_project_details(slug: &str) -> AppResult<ContentProjectDetails> {
    let clean = slug.trim();
    if clean.is_empty() || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::from("Invalid Technic modpack slug"));
    }
    let url = format!("{}/modpack/{}?build=aetherium", TECHNIC_API_BASE, clean);
    let d: Value = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let title = d
        .get("displayName")
        .or_else(|| d.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or(clean)
        .to_string();
    let description = d
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let mc_ver = d
        .get("minecraft")
        .and_then(|v| v.as_str())
        .map(|s| vec![s.to_string()])
        .unwrap_or_default();
    let icon_url = d
        .get("icon")
        .and_then(|v| v.get("url"))
        .and_then(|u| u.as_str())
        .map(|s| s.to_string());
    Ok(ContentProjectDetails {
        id: clean.to_string(),
        slug: clean.to_string(),
        title,
        description: description.clone(),
        body: description,
        project_type: "modpack".to_string(),
        downloads: d.get("installs").and_then(|v| v.as_u64()).unwrap_or(0),
        followers: d.get("ratings").and_then(|v| v.as_u64()).unwrap_or(0),
        categories: vec!["modpack".to_string()],
        loaders: vec!["forge".to_string()],
        game_versions: mc_ver,
        client_side: Some("required".to_string()),
        server_side: Some("optional".to_string()),
        icon_url,
        ..Default::default()
    })
}

pub async fn list_technic_project_versions(slug: &str) -> AppResult<Vec<ContentProjectVersion>> {
    let clean = slug.trim();
    if clean.is_empty() || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::from("Invalid Technic modpack slug"));
    }
    let url = format!("{}/modpack/{}?build=aetherium", TECHNIC_API_BASE, clean);
    let d: Value = shared_http_client()
        .get(&url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let ver = d
        .get("version")
        .and_then(|v| v.as_str())
        .unwrap_or("latest")
        .to_string();
    let mc_ver = d
        .get("minecraft")
        .and_then(|v| v.as_str())
        .map(|s| vec![s.to_string()])
        .unwrap_or_default();
    let files = d
        .get("url")
        .and_then(|v| v.as_str())
        .filter(|u| !u.is_empty())
        .map(|u| {
            vec![ProjectVersionFile {
                url: u.to_string(),
                filename: format!("{}-{}.zip", clean, ver),
                primary: true,
                size: 0,
            }]
        })
        .unwrap_or_default();
    Ok(vec![ContentProjectVersion {
        id: ver.clone(),
        project_id: clean.to_string(),
        name: format!("v{}", ver),
        version_number: ver,
        version_type: "release".to_string(),
        game_versions: mc_ver,
        loaders: vec!["forge".to_string()],
        date_published: String::new(),
        downloads: d.get("installs").and_then(|v| v.as_u64()).unwrap_or(0),
        featured: true,
        files,
        dependencies: Vec::new(),
        changelog: None,
    }])
}

pub async fn install_technic_modpack(
    app: Option<&tauri::AppHandle>,
    data_root: &Path,
    instance: &mut InstanceConfig,
    item: &ContentItem,
    concurrency: usize,
) -> AppResult<InstalledModFile> {
    let clean = item.slug.trim();
    if clean.is_empty() || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(AppError::from("Invalid Technic modpack slug"));
    }
    let meta_url = format!("{}/modpack/{}?build=aetherium", TECHNIC_API_BASE, clean);
    let d: Value = shared_http_client()
        .get(&meta_url)
        .timeout(Duration::from_secs(15))
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    let Some(zip_url_raw) = d.get("url").and_then(|v| v.as_str()).filter(|u| !u.is_empty()) else {
        return Err(AppError::from(
            "This Technic modpack uses a Solder server rather than a direct archive URL and cannot be auto-installed yet.",
        ));
    };
    let zip_url = validate_modrinth_download_url(zip_url_raw)?;
    if let Some(mc) = d.get("minecraft").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
        instance.mc_version = mc.to_string();
    }
    let instance_dir = data_root.join("instances").join(&instance.id);
    let tmp_dir = instance_dir.join("tmp");
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&tmp_dir)?;
    std::fs::create_dir_all(&mc_dir)?;
    let archive_path = tmp_dir.join(format!("technic-{}.zip", clean));
    let engine = DownloadEngine::new(concurrency.clamp(1, 8));
    engine
        .download_all(
            vec![DownloadItem {
                url: zip_url,
                dest: archive_path.clone(),
                sha1: None,
                size: None,
            }],
            app,
            &format!("technic-pack-{}", clean),
            &format!("Downloading Technic: {}", item.title),
        )
        .await?;

    // Extract safely on blocking thread with Zip Slip & Zip Bomb guards
    let mc_dir_clone = mc_dir.clone();
    let archive_clone = archive_path.clone();
    tokio::task::spawn_blocking(move || -> AppResult<()> {
        let res = extract_technic_zip(&archive_clone, &mc_dir_clone);
        let _ = std::fs::remove_file(&archive_clone);
        res
    })
    .await
    .map_err(|e| AppError::from(format!("Extraction join error: {}", e)))??;

    Ok(InstalledModFile {
        file_name: format!("technic-{}.zip", clean),
        enabled: true,
        size_bytes: 0,
        sha1: String::new(),
        update_available: false,
        latest_version_id: d.get("version").and_then(|v| v.as_str()).map(|s| s.to_string()),
        latest_file_url: None,
        display_name: Some(item.title.clone()),
        ..Default::default()
    })
}

pub async fn get_atlauncher_project_details(pack_id: &str) -> AppResult<ContentProjectDetails> {
    let list = search_atlauncher_modpacks("", 30).await?;
    let all_cached = ATLAUNCHER_CACHE.read().await.clone().unwrap_or(list);
    let found = all_cached
        .into_iter()
        .find(|p| p.id == pack_id.trim() || p.slug.eq_ignore_ascii_case(pack_id.trim()))
        .ok_or_else(|| AppError::from(format!("ATLauncher pack '{}' not found", pack_id)))?;
    Ok(ContentProjectDetails {
        id: found.id,
        slug: found.slug,
        title: found.title,
        description: found.description.clone(),
        body: found.description,
        project_type: "modpack".to_string(),
        downloads: 0,
        followers: 0,
        categories: found.categories,
        loaders: found.loaders,
        game_versions: found.game_versions,
        client_side: Some("required".to_string()),
        server_side: Some("optional".to_string()),
        ..Default::default()
    })
}

pub async fn list_atlauncher_project_versions(
    pack_id: &str,
) -> AppResult<Vec<ContentProjectVersion>> {
    let details = get_atlauncher_project_details(pack_id).await?;
    Ok(details
        .game_versions
        .into_iter()
        .enumerate()
        .map(|(idx, mc)| ContentProjectVersion {
            id: format!("{}-{}", details.id, idx),
            project_id: details.id.clone(),
            name: format!("Minecraft {}", mc),
            version_number: mc.clone(),
            version_type: "release".to_string(),
            game_versions: vec![mc],
            loaders: details.loaders.clone(),
            date_published: String::new(),
            downloads: 0,
            featured: idx == 0,
            files: Vec::new(),
            dependencies: Vec::new(),
            changelog: None,
        })
        .collect())
}

fn extract_technic_zip_bounded(
    archive_path: &Path,
    dest_dir: &Path,
    max_entries: usize,
    max_entry_bytes: u64,
    max_total_bytes: u64,
) -> AppResult<()> {
    use std::io::Read as _;
    let f = std::fs::File::open(archive_path)?;
    let mut zip = zip::ZipArchive::new(f)
        .map_err(|e| AppError::from(format!("Invalid Technic ZIP: {}", e)))?;
    if zip.len() > max_entries {
        return Err(AppError::from(format!(
            "Technic archive exceeds maximum entry count ({})",
            max_entries
        )));
    }
    let mut total_extracted: u64 = 0;
    for i in 0..zip.len() {
        let entry = zip
            .by_index(i)
            .map_err(|e| AppError::from(format!("ZIP read error: {}", e)))?;
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };
        let dest = dest_dir.join(enclosed);
        if entry.is_dir() {
            std::fs::create_dir_all(&dest)?;
        } else {
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut out = std::fs::File::create(&dest)?;
            let copied = std::io::copy(&mut entry.take(max_entry_bytes + 1), &mut out)?;
            if copied > max_entry_bytes {
                drop(out);
                let _ = std::fs::remove_file(&dest);
                return Err(AppError::from(format!(
                    "Technic archive entry exceeds maximum allowed size ({} bytes)",
                    max_entry_bytes
                )));
            }
            total_extracted = total_extracted.saturating_add(copied);
            if total_extracted > max_total_bytes {
                drop(out);
                let _ = std::fs::remove_file(&dest);
                return Err(AppError::from(format!(
                    "Technic archive exceeds maximum total extracted size ({} bytes)",
                    max_total_bytes
                )));
            }
        }
    }
    Ok(())
}

fn extract_technic_zip(archive_path: &Path, dest_dir: &Path) -> AppResult<()> {
    const MAX_TECHNIC_ENTRIES: usize = 10_000;
    const MAX_TECHNIC_ENTRY_BYTES: u64 = 256 * 1024 * 1024;
    const MAX_TECHNIC_TOTAL_BYTES: u64 = 2048 * 1024 * 1024;
    extract_technic_zip_bounded(
        archive_path,
        dest_dir,
        MAX_TECHNIC_ENTRIES,
        MAX_TECHNIC_ENTRY_BYTES,
        MAX_TECHNIC_TOTAL_BYTES,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_extract_technic_zip_bounded_blocks_zip_bomb_and_slip() {
        use std::io::Write as _;
        let tmp = std::env::temp_dir().join(format!("ae_technic_test_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&tmp).unwrap();
        let zip_path = tmp.join("pack.zip");
        let dest = tmp.join("out");

        let file = std::fs::File::create(&zip_path).unwrap();
        let mut zw = zip::ZipWriter::new(file);
        let opts = zip::write::SimpleFileOptions::default();
        zw.start_file("ok.txt", opts).unwrap();
        zw.write_all(b"hello world").unwrap();
        zw.start_file("../evil.txt", opts).unwrap();
        zw.write_all(b"escape").unwrap();
        zw.finish().unwrap();

        // Exceeding entry size limit must fail cleanly
        assert!(extract_technic_zip_bounded(&zip_path, &dest, 10, 5, 100).is_err());

        // Within limits: ok.txt extracted, ../evil.txt ignored
        assert!(extract_technic_zip_bounded(&zip_path, &dest, 10, 100, 100).is_ok());
        assert!(dest.join("ok.txt").is_file());
        assert!(!tmp.join("evil.txt").exists());

        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_parse_technic_and_atlauncher_payloads() {
        let technic_raw = r#"{
            "modpacks": [{ "slug": "tekkit-2", "name": "Tekkit 2", "url": "https://www.technicpack.net/modpack/tekkit-2" }]
        }"#;
        let t_items = parse_technic_payload(technic_raw, 10);
        assert_eq!(t_items.len(), 1);
        assert_eq!(t_items[0].source, "Technic");
        assert_eq!(t_items[0].title, "Tekkit 2");

        let atl_raw = r#"{
            "data": [{ "id": 42, "name": "SkyFactory 4", "safeName": "SkyFactory4", "description": "Skyblock", "versions": [{"minecraft": "1.12.2"}] }]
        }"#;
        let a_items = parse_atlauncher_payload(atl_raw);
        assert_eq!(a_items.len(), 1);
        assert_eq!(a_items[0].source, "ATLauncher");
        assert_eq!(a_items[0].game_versions, vec!["1.12.2".to_string()]);
    }
}
