use std::collections::HashMap;
use std::fs::File;
use std::io::{self, Read};
use std::path::Path;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use serde::Deserialize;
use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::models::instance::ModLoaderType;
use crate::models::manifest::LoaderVersionEntry;
use crate::services::downloader::{DownloadEngine, DownloadItem};
use crate::services::minecraft::vanilla::{
    collect_library_downloads, ensure_vanilla_installed, maven_coord_to_path,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const NEOFORGE_VERSIONS_API: &str =
    "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge";
const NEOFORGE_LEGACY_1201_API: &str =
    "https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/forge";
const FORGE_METADATA_XML_URL: &str =
    "https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml";
const FORGE_PROMOTIONS_URL: &str =
    "https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json";

#[derive(Deserialize, Debug)]
struct NeoForgeVersionsResp {
    versions: Vec<String>,
}

#[derive(Deserialize, Debug)]
struct ForgePromotionsResp {
    promos: Option<HashMap<String, String>>,
}

fn build_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(60))
        .build()?)
}

fn neoforge_prefix_for_mc(mc_version: &str) -> Option<String> {
    let clean = mc_version.split(['-', '_']).next().unwrap_or(mc_version);
    let mut parts = clean.split('.').filter_map(|p| p.parse::<u32>().ok());
    let major = parts.next()?;
    let minor = parts.next()?;
    let patch = parts.next().unwrap_or(0);
    if major >= 26 {
        return Some(format!("{}.{}.", major, minor));
    }
    if major != 1 || minor < 20 {
        return None;
    }
    Some(format!("{}.{}.", minor, patch))
}

fn extract_xml_versions(xml: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = xml;
    while let Some(start) = rest.find("<version>") {
        let after_open = &rest[start + "<version>".len()..];
        if let Some(end) = after_open.find("</version>") {
            let ver = after_open[..end].trim();
            if !ver.is_empty() {
                out.push(ver.to_string());
            }
            rest = &after_open[end + "</version>".len()..];
        } else {
            break;
        }
    }
    out
}

/// Fetches Forge or NeoForge loader versions compatible with `mc_version`.
pub async fn fetch_forge_neoforge_versions(
    loader: &ModLoaderType,
    mc_version: &str,
) -> AppResult<Vec<LoaderVersionEntry>> {
    let client = build_client()?;

    match loader {
        ModLoaderType::NeoForge => {
            if mc_version == "1.20.1" {
                let resp: NeoForgeVersionsResp = client
                    .get(NEOFORGE_LEGACY_1201_API)
                    .send()
                    .await?
                    .error_for_status()?
                    .json()
                    .await?;
                let prefix = "1.20.1-";
                let mut list: Vec<LoaderVersionEntry> = resp
                    .versions
                    .into_iter()
                    .filter(|v| v.starts_with(prefix))
                    .map(|v| {
                        let stable = !v.contains("beta") && !v.contains("alpha");
                        LoaderVersionEntry { version: v, stable }
                    })
                    .collect();
                list.reverse();
                return Ok(list);
            }

            let Some(prefix) = neoforge_prefix_for_mc(mc_version) else {
                return Ok(Vec::new());
            };

            let resp: NeoForgeVersionsResp = client
                .get(NEOFORGE_VERSIONS_API)
                .send()
                .await?
                .error_for_status()?
                .json()
                .await?;

            let mut list: Vec<LoaderVersionEntry> = resp
                .versions
                .into_iter()
                .filter(|v| v.starts_with(&prefix))
                .map(|v| {
                    let stable = !v.contains("beta") && !v.contains("alpha");
                    LoaderVersionEntry { version: v, stable }
                })
                .collect();
            list.reverse();
            Ok(list)
        }
        ModLoaderType::Forge => {
            let xml = client
                .get(FORGE_METADATA_XML_URL)
                .send()
                .await?
                .error_for_status()?
                .text()
                .await?;

            let promos: HashMap<String, String> = match client.get(FORGE_PROMOTIONS_URL).send().await
            {
                Ok(r) => r
                    .json::<ForgePromotionsResp>()
                    .await
                    .ok()
                    .and_then(|p| p.promos)
                    .unwrap_or_default(),
                Err(_) => HashMap::new(),
            };

            let rec_ver = promos.get(&format!("{}-recommended", mc_version)).cloned();
            let latest_ver = promos.get(&format!("{}-latest", mc_version)).cloned();
            let prefix = format!("{}-", mc_version);

            let mut list: Vec<LoaderVersionEntry> = extract_xml_versions(&xml)
                .into_iter()
                .filter(|v| v.starts_with(&prefix))
                .map(|v| {
                    let short = v.strip_prefix(&prefix).unwrap_or(&v);
                    let is_promo = rec_ver.as_deref() == Some(short)
                        || latest_ver.as_deref() == Some(short);
                    let stable = is_promo || (!v.contains("beta") && !v.contains("alpha"));
                    LoaderVersionEntry { version: v, stable }
                })
                .collect();
            list.reverse();
            Ok(list)
        }
        _ => Err(AppError::from(
            "fetch_forge_neoforge_versions only supports Forge and NeoForge",
        )),
    }
}

fn read_zip_entry_string(
    archive: &mut zip::ZipArchive<File>,
    name: &str,
) -> Option<String> {
    const MAX_JSON_BYTES: u64 = 16 * 1024 * 1024;
    let entry = archive.by_name(name).ok()?;
    if entry.size() > MAX_JSON_BYTES {
        return None;
    }
    let mut buf = String::new();
    let n = entry.take(MAX_JSON_BYTES + 1).read_to_string(&mut buf).ok()?;
    if n as u64 > MAX_JSON_BYTES {
        return None;
    }
    Some(buf)
}

fn extract_embedded_maven_jars(
    installer_path: &Path,
    libraries_dir: &Path,
    extra_data_dir: &Path,
) -> AppResult<()> {
    let file = File::open(installer_path)?;
    let mut archive = zip::ZipArchive::new(file)?;

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };

        if let Ok(rel_maven) = enclosed.strip_prefix("maven") {
            if !rel_maven.as_os_str().is_empty() {
                let dest = libraries_dir.join(rel_maven);
                if !dest.exists() {
                    if let Some(parent) = dest.parent() {
                        std::fs::create_dir_all(parent)?;
                    }
                    let mut out = File::create(&dest)?;
                    io::copy(&mut entry, &mut out)?;
                }
            }
        } else if let Ok(rel_data) = enclosed.strip_prefix("data") {
            if !rel_data.as_os_str().is_empty() {
                let dest = extra_data_dir.join("data").join(rel_data);
                if let Some(parent) = dest.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                let mut out = File::create(&dest)?;
                io::copy(&mut entry, &mut out)?;
            }
        }
    }

    Ok(())
}

fn read_jar_main_class(jar_path: &Path) -> AppResult<String> {
    let file = File::open(jar_path)?;
    let mut archive = zip::ZipArchive::new(file)?;
    let manifest = read_zip_entry_string(&mut archive, "META-INF/MANIFEST.MF")
        .ok_or_else(|| AppError::from(format!("Missing MANIFEST.MF in {}", jar_path.display())))?;

    for line in manifest.lines() {
        if let Some(rest) = line.strip_prefix("Main-Class:") {
            let mc = rest.trim().to_string();
            if !mc.is_empty() {
                return Ok(mc);
            }
        }
    }

    Err(AppError::from(format!(
        "No Main-Class in MANIFEST.MF for {}",
        jar_path.display()
    )))
}

fn resolve_processor_token(
    token: &str,
    data_map: &HashMap<String, String>,
    libraries_dir: &Path,
) -> String {
    let trimmed = token.trim();
    if trimmed.starts_with('[') && trimmed.ends_with(']') && trimmed.len() > 2 {
        let coord = &trimmed[1..trimmed.len() - 1];
        if let Some(rel) = maven_coord_to_path(coord) {
            return libraries_dir
                .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
                .to_string_lossy()
                .to_string();
        }
    }

    let mut out = trimmed.to_string();
    for (k, v) in data_map {
        let placeholder = format!("{{{}}}", k);
        if out.contains(&placeholder) {
            out = out.replace(&placeholder, v);
        }
    }
    out
}

fn run_install_profile_processors(
    install_profile: &Value,
    installer_path: &Path,
    data_root: &Path,
    mc_version: &str,
    extra_data_dir: &Path,
    java_bin: &str,
) -> AppResult<()> {
    let shared_dir = data_root.join("shared");
    let libraries_dir = shared_dir.join("libraries");
    let minecraft_jar = shared_dir
        .join("versions")
        .join(mc_version)
        .join(format!("{}.jar", mc_version));

    let mut data_map: HashMap<String, String> = HashMap::new();
    data_map.insert("SIDE".to_string(), "client".to_string());
    data_map.insert(
        "MINECRAFT_JAR".to_string(),
        minecraft_jar.to_string_lossy().to_string(),
    );
    data_map.insert("ROOT".to_string(), shared_dir.to_string_lossy().to_string());
    data_map.insert(
        "INSTALLER".to_string(),
        installer_path.to_string_lossy().to_string(),
    );
    data_map.insert(
        "LIBRARY_DIR".to_string(),
        libraries_dir.to_string_lossy().to_string(),
    );

    if let Some(Value::Object(data_obj)) = install_profile.get("data") {
        for (key, entry) in data_obj {
            if let Some(raw_val) = entry.get("client").and_then(|v| v.as_str()) {
                let resolved = if raw_val.starts_with('[') && raw_val.ends_with(']') {
                    let coord = &raw_val[1..raw_val.len() - 1];
                    maven_coord_to_path(coord)
                        .map(|rel| {
                            libraries_dir
                                .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR))
                                .to_string_lossy()
                                .to_string()
                        })
                        .unwrap_or_else(|| raw_val.to_string())
                } else if let Some(stripped) = raw_val.strip_prefix('/') {
                    extra_data_dir
                        .join(stripped.replace('/', std::path::MAIN_SEPARATOR_STR))
                        .to_string_lossy()
                        .to_string()
                } else {
                    raw_val.to_string()
                };
                data_map.insert(key.clone(), resolved);
            }
        }
    }

    let Some(Value::Array(processors)) = install_profile.get("processors") else {
        return Ok(());
    };

    let sep = if cfg!(windows) { ";" } else { ":" };

    for proc_obj in processors {
        if let Some(Value::Array(sides)) = proc_obj.get("sides") {
            let is_client = sides.iter().any(|s| s.as_str() == Some("client"));
            if !is_client {
                continue;
            }
        }

        let Some(jar_coord) = proc_obj.get("jar").and_then(|v| v.as_str()) else {
            continue;
        };
        let Some(jar_rel) = maven_coord_to_path(jar_coord) else {
            continue;
        };
        let jar_path = libraries_dir.join(jar_rel.replace('/', std::path::MAIN_SEPARATOR_STR));
        if !jar_path.is_file() {
            return Err(AppError::from(format!(
                "Forge/NeoForge processor jar missing: {}",
                jar_path.display()
            )));
        }

        let main_class = read_jar_main_class(&jar_path)?;

        let mut cp_entries: Vec<String> = vec![jar_path.to_string_lossy().to_string()];
        if let Some(Value::Array(cp_arr)) = proc_obj.get("classpath") {
            for item in cp_arr {
                if let Some(coord) = item.as_str() {
                    if let Some(rel) = maven_coord_to_path(coord) {
                        let p = libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                        cp_entries.push(p.to_string_lossy().to_string());
                    }
                }
            }
        }

        let mut args: Vec<String> = Vec::new();
        if let Some(Value::Array(raw_args)) = proc_obj.get("args") {
            for arg in raw_args {
                if let Some(s) = arg.as_str() {
                    args.push(resolve_processor_token(s, &data_map, &libraries_dir));
                }
            }
        }

        let mut cmd = Command::new(java_bin);
        cmd.arg("-cp")
            .arg(cp_entries.join(sep))
            .arg(&main_class)
            .args(&args);
        #[cfg(windows)]
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd.output().map_err(|e| {
            AppError::from(format!(
                "Failed to execute Forge/NeoForge processor {}: {}",
                main_class, e
            ))
        })?;
        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let stdout = String::from_utf8_lossy(&output.stdout);
            return Err(AppError::from(format!(
                "Forge/NeoForge processor '{}' exited with {:?}: {}\n{}",
                main_class,
                output.status.code(),
                stderr,
                stdout
            )));
        }
    }

    Ok(())
}

fn forge_installer_entry(maven_ver: &str) -> (String, String) {
    (
        format!(
            "https://maven.minecraftforge.net/net/minecraftforge/forge/{}/forge-{}-installer.jar",
            maven_ver, maven_ver
        ),
        format!("forge-{}-installer.jar", maven_ver),
    )
}

fn build_forge_installer_candidates(mc_version: &str, loader_version: &str) -> Vec<(String, String)> {
    let trimmed = loader_version.trim();
    let prefix = format!("{}-", mc_version);
    let full_ver = if trimmed.starts_with(&prefix) {
        trimmed.to_string()
    } else {
        format!("{}-{}", mc_version, trimmed)
    };
    let mut candidates = vec![forge_installer_entry(&full_ver)];
    let branch_suffix = format!("-{}", mc_version);
    if !full_ver.ends_with(&branch_suffix) {
        candidates.push(forge_installer_entry(&format!(
            "{}{}",
            full_ver, branch_suffix
        )));
    }
    candidates
}

fn find_matching_forge_maven_version(xml: &str, full_ver: &str) -> Option<String> {
    let prefix = format!("{}-", full_ver);
    let versions = extract_xml_versions(xml);
    versions
        .iter()
        .find(|v| v.as_str() == full_ver)
        .cloned()
        .or_else(|| versions.into_iter().find(|v| v.starts_with(&prefix)))
}

fn build_mirrored_library_downloads(
    pending: Vec<DownloadItem>,
    libraries_dir: &Path,
) -> Vec<crate::services::downloader::MirroredDownloadItem> {
    pending
        .into_iter()
        .map(|d| {
            let mut urls = Vec::with_capacity(4);
            if !d.url.is_empty() {
                urls.push(d.url);
            }
            if let Ok(rel_path) = d.dest.strip_prefix(libraries_dir) {
                let rel = rel_path.to_string_lossy().replace('\\', "/");
                if !rel.is_empty() {
                    for mirror in [
                        format!("https://maven.minecraftforge.net/{}", rel),
                        format!("https://libraries.minecraft.net/{}", rel),
                        format!("https://repo1.maven.org/maven2/{}", rel),
                    ] {
                        if !urls.contains(&mirror) {
                            urls.push(mirror);
                        }
                    }
                }
            }
            crate::services::downloader::MirroredDownloadItem {
                urls,
                dest: d.dest,
                sha1: d.sha1,
                size: d.size,
            }
        })
        .collect()
}

/// Downloads the Forge or NeoForge installer `.jar`, extracts `version.json` & `install_profile.json`,
/// downloads all required libraries, and executes installer processor steps.
pub async fn install_forge_or_neoforge(
    data_root: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
    loader_version: &str,
    java_bin: &str,
) -> AppResult<String> {
    ensure_vanilla_installed(data_root, mc_version, 16).await?;

    let trimmed_ver = loader_version.trim();
    if trimmed_ver.is_empty() {
        return Err(AppError::from("Loader version cannot be empty"));
    }

    let (candidates, full_forge_ver, fallback_version_id) = match loader {
        ModLoaderType::NeoForge => {
            if mc_version == "1.20.1" && trimmed_ver.starts_with("1.20.1-") {
                let short = trimmed_ver.strip_prefix("1.20.1-").unwrap_or(trimmed_ver);
                (
                    vec![(
                        format!(
                            "https://maven.neoforged.net/releases/net/neoforged/forge/{}/forge-{}-installer.jar",
                            trimmed_ver, trimmed_ver
                        ),
                        format!("neoforge-{}-installer.jar", trimmed_ver),
                    )],
                    None,
                    format!("1.20.1-forge-{}", short),
                )
            } else {
                (
                    vec![(
                        format!(
                            "https://maven.neoforged.net/releases/net/neoforged/neoforge/{}/neoforge-{}-installer.jar",
                            trimmed_ver, trimmed_ver
                        ),
                        format!("neoforge-{}-installer.jar", trimmed_ver),
                    )],
                    None,
                    format!("neoforge-{}", trimmed_ver),
                )
            }
        }
        ModLoaderType::Forge => {
            let full_ver = if trimmed_ver.starts_with(&format!("{}-", mc_version)) {
                trimmed_ver.to_string()
            } else {
                format!("{}-{}", mc_version, trimmed_ver)
            };
            let short = full_ver
                .strip_prefix(&format!("{}-", mc_version))
                .unwrap_or(&full_ver)
                .to_string();
            (
                build_forge_installer_candidates(mc_version, trimmed_ver),
                Some(full_ver),
                format!("{}-forge-{}", mc_version, short),
            )
        }
        _ => {
            return Err(AppError::from(
                "install_forge_or_neoforge only supports Forge and NeoForge",
            ));
        }
    };

    let shared_dir = data_root.join("shared");
    let tools_dir = shared_dir.join("tools");
    tokio::fs::create_dir_all(&tools_dir).await?;

    let engine = DownloadEngine::new(16);
    let installer_path = if let Some((_, cached_name)) = candidates
        .iter()
        .find(|(_, fname)| tools_dir.join(fname).is_file())
    {
        tools_dir.join(cached_name)
    } else {
        let mut resolved_path = None;
        let mut last_err: Option<AppError> = None;

        for (url, fname) in &candidates {
            let dest = tools_dir.join(fname);
            match engine.download_file(url, &dest, None, None).await {
                Ok(_) => {
                    resolved_path = Some(dest);
                    break;
                }
                Err(e) => {
                    let _ = tokio::fs::remove_file(&dest).await;
                    last_err = Some(e);
                }
            }
        }

        if resolved_path.is_none() {
            if let Some(ref full_ver) = full_forge_ver {
                if let Ok(client) = build_client() {
                    if let Ok(resp) = client.get(FORGE_METADATA_XML_URL).send().await {
                        if let Ok(xml) = resp.text().await {
                            if let Some(matched_ver) = find_matching_forge_maven_version(&xml, full_ver) {
                                let (meta_url, meta_fname) = forge_installer_entry(&matched_ver);
                                let meta_dest = tools_dir.join(&meta_fname);
                                if meta_dest.is_file() {
                                    resolved_path = Some(meta_dest);
                                } else {
                                    match engine.download_file(&meta_url, &meta_dest, None, None).await {
                                        Ok(_) => resolved_path = Some(meta_dest),
                                        Err(e) => {
                                            let _ = tokio::fs::remove_file(&meta_dest).await;
                                            last_err = Some(e);
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        match resolved_path {
            Some(p) => p,
            None => {
                return Err(last_err.unwrap_or_else(|| {
                    AppError::from("Failed to download Forge/NeoForge installer jar")
                }));
            }
        }
    };

    let inst_clone = installer_path.clone();
    let (version_json, install_profile) = tokio::task::spawn_blocking(
        move || -> AppResult<(Option<Value>, Option<Value>)> {
            let file = File::open(&inst_clone)?;
            let mut archive = zip::ZipArchive::new(file)?;
            let ver_json = read_zip_entry_string(&mut archive, "version.json")
                .and_then(|s| serde_json::from_str::<Value>(&s).ok());
            let prof_json = read_zip_entry_string(&mut archive, "install_profile.json")
                .and_then(|s| serde_json::from_str::<Value>(&s).ok());
            Ok((ver_json, prof_json))
        },
    )
    .await
    .map_err(|e| AppError::from(format!("Installer zip inspect panicked: {}", e)))??;

    // Legacy Forge (<= 1.12.2) embeds `versionInfo` inside `install_profile.json`
    let resolved_version_json = version_json
        .or_else(|| {
            install_profile
                .as_ref()
                .and_then(|p| p.get("versionInfo").cloned())
        })
        .ok_or_else(|| {
            AppError::from("Forge/NeoForge installer jar missing version.json and versionInfo")
        })?;

    let version_id = resolved_version_json
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or(&fallback_version_id)
        .to_string();

    let version_dir = shared_dir.join("versions").join(&version_id);
    tokio::fs::create_dir_all(&version_dir).await?;
    let version_json_path = version_dir.join(format!("{}.json", version_id));
    tokio::fs::write(
        &version_json_path,
        serde_json::to_string_pretty(&resolved_version_json)?,
    )
    .await?;

    let libraries_dir = shared_dir.join("libraries");
    let extra_data_dir = tools_dir.join(format!("data_{}", version_id));
    tokio::fs::create_dir_all(&extra_data_dir).await?;

    let inst_clone2 = installer_path.clone();
    let libs_clone = libraries_dir.clone();
    let extra_clone = extra_data_dir.clone();
    tokio::task::spawn_blocking(move || {
        extract_embedded_maven_jars(&inst_clone2, &libs_clone, &extra_clone)
    })
    .await
    .map_err(|e| AppError::from(format!("Installer maven extraction panicked: {}", e)))??;

    // Legacy Forge universal jar extraction
    if let Some(ref prof) = install_profile {
        if let (Some(coord), Some(file_path)) = (
            prof.get("install")
                .and_then(|i| i.get("path"))
                .and_then(|v| v.as_str()),
            prof.get("install")
                .and_then(|i| i.get("filePath"))
                .and_then(|v| v.as_str()),
        ) {
            if let Some(rel) = maven_coord_to_path(coord) {
                let dest = libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                if !dest.exists() {
                    let inst_clone3 = installer_path.clone();
                    let inner_name = file_path.to_string();
                    tokio::task::spawn_blocking(move || -> AppResult<()> {
                        let file = File::open(&inst_clone3)?;
                        let mut archive = zip::ZipArchive::new(file)?;
                        if let Ok(mut entry) = archive.by_name(&inner_name) {
                            if let Some(parent) = dest.parent() {
                                std::fs::create_dir_all(parent)?;
                            }
                            let mut out = File::create(&dest)?;
                            io::copy(&mut entry, &mut out)?;
                        }
                        Ok(())
                    })
                    .await
                    .map_err(|e| AppError::from(format!("Legacy jar extraction panicked: {}", e)))??;
                }
            }
        }
    }

    let mut downloads: Vec<DownloadItem> = Vec::new();
    collect_library_downloads(
        resolved_version_json.get("libraries"),
        &libraries_dir,
        &mut downloads,
    );
    if let Some(ref prof) = install_profile {
        collect_library_downloads(prof.get("libraries"), &libraries_dir, &mut downloads);
    }

    // Filter out files already extracted locally from installer `maven/` (which may have empty or non-existent remote URLs)
    let pending_downloads: Vec<DownloadItem> = downloads
        .into_iter()
        .filter(|d| !d.dest.is_file() && !d.url.is_empty())
        .collect();

    if !pending_downloads.is_empty() {
        let mirrored_downloads = build_mirrored_library_downloads(pending_downloads, &libraries_dir);
        engine
            .download_all_mirrored(
                mirrored_downloads,
                None,
                &format!("loader-{}", version_id),
                &format!("Downloading {:?} libraries", loader),
            )
            .await?;
    }

    let marker_path = version_dir.join(".processors_done");
    if !marker_path.is_file() {
        if let Some(prof) = install_profile {
            if prof.get("processors").is_some() {
                let inst_clone4 = installer_path.clone();
                let root_clone = data_root.to_path_buf();
                let mc_ver_owned = mc_version.to_string();
                let extra_clone2 = extra_data_dir.clone();
                let java_owned = java_bin.to_string();
                tokio::task::spawn_blocking(move || {
                    run_install_profile_processors(
                        &prof,
                        &inst_clone4,
                        &root_clone,
                        &mc_ver_owned,
                        &extra_clone2,
                        &java_owned,
                    )
                })
                .await
                .map_err(|e| AppError::from(format!("Processor execution panicked: {}", e)))??;
            }
        }
        let _ = tokio::fs::write(&marker_path, b"ok").await;
    }

    Ok(version_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_build_forge_installer_candidates_handles_legacy_suffixes() {
        let cands = build_forge_installer_candidates("1.7.10", "10.13.4.1614");
        assert_eq!(cands.len(), 2);
        assert_eq!(
            cands[0].0,
            "https://maven.minecraftforge.net/net/minecraftforge/forge/1.7.10-10.13.4.1614/forge-1.7.10-10.13.4.1614-installer.jar"
        );
        assert_eq!(
            cands[1].0,
            "https://maven.minecraftforge.net/net/minecraftforge/forge/1.7.10-10.13.4.1614-1.7.10/forge-1.7.10-10.13.4.1614-1.7.10-installer.jar"
        );
        assert_eq!(
            cands[1].1,
            "forge-1.7.10-10.13.4.1614-1.7.10-installer.jar"
        );

        let already_suffixed =
            build_forge_installer_candidates("1.7.10", "1.7.10-10.13.4.1614-1.7.10");
        assert_eq!(already_suffixed.len(), 1);
    }

    #[test]
    fn test_find_matching_forge_maven_version() {
        let xml = r#"
            <metadata><versioning><versions>
                <version>1.7.10-10.13.4.1614-1.7.10</version>
                <version>1.10.2-12.18.3.2511-1.10.0</version>
                <version>1.20.1-47.3.0</version>
            </versions></versioning></metadata>
        "#;
        assert_eq!(
            find_matching_forge_maven_version(xml, "1.7.10-10.13.4.1614").as_deref(),
            Some("1.7.10-10.13.4.1614-1.7.10")
        );
        assert_eq!(
            find_matching_forge_maven_version(xml, "1.10.2-12.18.3.2511").as_deref(),
            Some("1.10.2-12.18.3.2511-1.10.0")
        );
        assert_eq!(
            find_matching_forge_maven_version(xml, "1.20.1-47.3.0").as_deref(),
            Some("1.20.1-47.3.0")
        );
        assert!(find_matching_forge_maven_version(xml, "1.12.2-99.99.99").is_none());
    }
}
