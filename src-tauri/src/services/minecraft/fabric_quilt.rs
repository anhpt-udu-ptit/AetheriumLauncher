use std::path::Path;

use serde::Deserialize;
use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::models::instance::ModLoaderType;
use crate::models::manifest::LoaderVersionEntry;
use crate::services::downloader::{DownloadEngine, DownloadItem};
use crate::services::minecraft::vanilla::{collect_library_downloads, ensure_vanilla_installed};

#[derive(Deserialize, Debug)]
struct MetaLoaderEntry {
    loader: MetaLoaderVersion,
}

#[derive(Deserialize, Debug)]
struct MetaLoaderVersion {
    version: String,
    stable: Option<bool>,
}

fn build_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent("MC-Launcher/0.1.0")
        .timeout(std::time::Duration::from_secs(30))
        .build()?)
}

/// Fetches available Fabric or Quilt loader versions for a given Minecraft version.
pub async fn fetch_loader_versions(
    loader: &ModLoaderType,
    mc_version: &str,
) -> AppResult<Vec<LoaderVersionEntry>> {
    let url = match loader {
        ModLoaderType::Fabric => {
            format!("https://meta.fabricmc.net/v2/versions/loader/{}", mc_version)
        }
        ModLoaderType::Quilt => {
            format!("https://meta.quiltmc.org/v3/versions/loader/{}", mc_version)
        }
        _ => {
            return Err(AppError::from(
                "fetch_loader_versions only supports Fabric and Quilt",
            ));
        }
    };

    let client = build_client()?;
    let resp = client.get(&url).send().await?;
    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to fetch {:?} versions for {}: {}",
            loader, mc_version, body
        )));
    }

    let entries: Vec<MetaLoaderEntry> = resp.json().await?;
    Ok(entries
        .into_iter()
        .map(|e| {
            let ver = e.loader.version;
            let inferred_stable = !ver.contains("beta")
                && !ver.contains("alpha")
                && !ver.contains("pre");
            LoaderVersionEntry {
                stable: e.loader.stable.unwrap_or(inferred_stable),
                version: ver,
            }
        })
        .collect())
}

/// Downloads the Fabric or Quilt profile JSON, saves it under `shared/versions/{version_id}/`,
/// ensures the parent Vanilla version is installed, and downloads all loader Maven libraries.
pub async fn install_fabric_or_quilt(
    data_root: &Path,
    mc_version: &str,
    loader: &ModLoaderType,
    loader_version: &str,
) -> AppResult<String> {
    ensure_vanilla_installed(data_root, mc_version, 16).await?;

    let profile_url = match loader {
        ModLoaderType::Fabric => format!(
            "https://meta.fabricmc.net/v2/versions/loader/{}/{}/profile/json",
            mc_version, loader_version
        ),
        ModLoaderType::Quilt => format!(
            "https://meta.quiltmc.org/v3/versions/loader/{}/{}/profile/json",
            mc_version, loader_version
        ),
        _ => {
            return Err(AppError::from(
                "install_fabric_or_quilt only supports Fabric and Quilt",
            ));
        }
    };

    let client = build_client()?;
    let profile_json: Value = client
        .get(&profile_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let fallback_id = match loader {
        ModLoaderType::Fabric => format!("fabric-loader-{}-{}", loader_version, mc_version),
        ModLoaderType::Quilt => format!("quilt-loader-{}-{}", loader_version, mc_version),
        _ => mc_version.to_string(),
    };
    let version_id = profile_json
        .get("id")
        .and_then(|v| v.as_str())
        .unwrap_or(&fallback_id)
        .to_string();

    let shared_dir = data_root.join("shared");
    let version_dir = shared_dir.join("versions").join(&version_id);
    tokio::fs::create_dir_all(&version_dir).await?;
    let json_path = version_dir.join(format!("{}.json", version_id));
    tokio::fs::write(&json_path, serde_json::to_string_pretty(&profile_json)?).await?;

    let libraries_dir = shared_dir.join("libraries");
    let mut downloads: Vec<DownloadItem> = Vec::new();
    collect_library_downloads(profile_json.get("libraries"), &libraries_dir, &mut downloads);

    if !downloads.is_empty() {
        let engine = DownloadEngine::new(16);
        engine
            .download_all(
                downloads,
                None,
                &format!("loader-{}", version_id),
                &format!("Downloading {:?} {}", loader, loader_version),
            )
            .await?;
    }

    Ok(version_id)
}
