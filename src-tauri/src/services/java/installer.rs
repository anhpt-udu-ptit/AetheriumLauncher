use serde::Deserialize;
use sha2::{Digest, Sha256};
use std::fs::File;
use std::io;
use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};
use crate::models::performance::JavaVendorSource;
use crate::models::settings::JavaInstallation;
use crate::services::java::detector::inspect_java_executable;

#[derive(Deserialize, Debug)]
struct AdoptiumAsset {
    release_name: Option<String>,
    binary: Option<AdoptiumBinary>,
}

#[derive(Deserialize, Debug)]
struct AdoptiumBinary {
    package: Option<AdoptiumPackage>,
}

#[derive(Deserialize, Debug)]
struct AdoptiumPackage {
    name: Option<String>,
    link: String,
    checksum: Option<String>,
}

fn find_javaw_recursive(dir: &Path, depth: usize) -> Option<PathBuf> {
    if depth > 4 || !dir.is_dir() {
        return None;
    }

    let direct_javaw = dir.join("javaw.exe");
    if direct_javaw.is_file() {
        return Some(direct_javaw);
    }

    let bin_javaw = dir.join("bin").join("javaw.exe");
    if bin_javaw.is_file() {
        return Some(bin_javaw);
    }

    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if let Some(found) = find_javaw_recursive(&p, depth + 1) {
                    return Some(found);
                }
            }
        }
    }

    None
}

fn extract_jre_zip(zip_path: &Path, dest_dir: &Path) -> AppResult<()> {
    let file = File::open(zip_path)?;
    let mut archive = zip::ZipArchive::new(file)?;

    // Detect if all archive entries share a single top-level folder (e.g. `jdk-21.0.5+11-jre/`).
    let mut common_root: Option<String> = None;
    let mut has_single_root = true;

    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        let Some(rel) = entry.enclosed_name() else {
            continue;
        };
        let mut comps = rel.components();
        if let Some(first) = comps.next() {
            let first_str = first.as_os_str().to_string_lossy().to_string();
            match &common_root {
                None => common_root = Some(first_str),
                Some(existing) if existing != &first_str => {
                    has_single_root = false;
                    break;
                }
                _ => {}
            }
        }
    }

    if dest_dir.exists() {
        std::fs::remove_dir_all(dest_dir)?;
    }
    std::fs::create_dir_all(dest_dir)?;

    let strip_prefix = if has_single_root { common_root } else { None };

    for i in 0..archive.len() {
        let mut entry = archive.by_index(i)?;
        let Some(enclosed) = entry.enclosed_name().map(|p| p.to_path_buf()) else {
            continue;
        };

        let rel_path = if let Some(ref prefix) = strip_prefix {
            enclosed.strip_prefix(prefix).unwrap_or(&enclosed).to_path_buf()
        } else {
            enclosed
        };

        if rel_path.as_os_str().is_empty() {
            continue;
        }

        let out_path = dest_dir.join(&rel_path);
        if entry.is_dir() {
            std::fs::create_dir_all(&out_path)?;
        } else {
            if let Some(parent) = out_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut outfile = File::create(&out_path)?;
            io::copy(&mut entry, &mut outfile)?;
        }
    }

    Ok(())
}

/// Downloads and installs an Eclipse Adoptium Temurin JRE (`major_version`) into
/// `data_root/shared/runtimes/java-{major_version}`.
pub async fn download_adoptium_jre(
    data_root: &Path,
    major_version: u32,
) -> AppResult<JavaInstallation> {
    let api_url = format!(
        "https://api.adoptium.net/v3/assets/latest/{}/hotspot?architecture=x64&image_type=jre&os=windows",
        major_version
    );

    let client = reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(300))
        .build()?;

    let assets: Vec<AdoptiumAsset> = client
        .get(&api_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let asset = assets
        .into_iter()
        .find(|a| {
            a.binary
                .as_ref()
                .and_then(|b| b.package.as_ref())
                .is_some()
        })
        .ok_or_else(|| {
            AppError::from(format!(
                "No Adoptium Windows x64 JRE found for Java {}",
                major_version
            ))
        })?;

    let release_name = asset
        .release_name
        .unwrap_or_else(|| format!("java-{}", major_version));
    let pkg = asset
        .binary
        .and_then(|b| b.package)
        .ok_or_else(|| AppError::from("Adoptium asset missing package metadata"))?;

    let runtimes_dir = data_root.join("shared").join("runtimes");
    std::fs::create_dir_all(&runtimes_dir)?;

    let install_dir = runtimes_dir.join(format!("java-{}", major_version));
    let zip_name = pkg
        .name
        .unwrap_or_else(|| format!("adoptium-jre-{}.zip", major_version));
    let tmp_zip = runtimes_dir.join(format!("{}.tmp.zip", zip_name));

    let bytes = client
        .get(&pkg.link)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;

    if let Some(expected_sha256) = pkg.checksum {
        let actual = hex::encode(Sha256::digest(&bytes));
        if !actual.eq_ignore_ascii_case(expected_sha256.trim()) {
            return Err(AppError::from(format!(
                "Adoptium JRE SHA-256 mismatch: expected {}, got {}",
                expected_sha256, actual
            )));
        }
    }

    std::fs::write(&tmp_zip, &bytes)?;

    let zip_clone = tmp_zip.clone();
    let dest_clone = install_dir.clone();
    let extract_res = tokio::task::spawn_blocking(move || extract_jre_zip(&zip_clone, &dest_clone))
        .await
        .map_err(|e| AppError::from(format!("JRE extraction task panicked: {}", e)))?;

    let _ = std::fs::remove_file(&tmp_zip);
    extract_res?;

    let javaw_path = find_javaw_recursive(&install_dir, 0).ok_or_else(|| {
        AppError::from(format!(
            "Extracted Adoptium JRE to {:?} but could not locate javaw.exe",
            install_dir
        ))
    })?;

    if let Some(info) = inspect_java_executable(&javaw_path, true) {
        return Ok(info);
    }

    Ok(JavaInstallation {
        path: javaw_path.to_string_lossy().to_string(),
        version: release_name,
        major_version,
        arch: "x64".to_string(),
        vendor: "Eclipse Adoptium".to_string(),
        is_managed: true,
        supports_zgc: major_version >= 21,
        supports_shenandoah: false,
    })
}

#[derive(Deserialize, Debug)]
struct ZuluPackage {
    name: Option<String>,
    download_url: String,
    sha256_hash: Option<String>,
}

/// Downloads a managed JRE from the requested vendor (`Adoptium` or `AzulZulu`),
/// falling back cleanly to Adoptium if Zulu has no matching Windows x64 package.
pub async fn download_jre_for_vendor(
    data_root: &Path,
    major_version: u32,
    vendor: JavaVendorSource,
) -> AppResult<JavaInstallation> {
    if vendor == JavaVendorSource::Adoptium {
        return download_adoptium_jre(data_root, major_version).await;
    }

    match download_zulu_jre(data_root, major_version).await {
        Ok(inst) => Ok(inst),
        Err(_) => download_adoptium_jre(data_root, major_version).await,
    }
}

async fn download_zulu_jre(data_root: &Path, major_version: u32) -> AppResult<JavaInstallation> {
    let api_url = format!(
        "https://api.azul.com/metadata/v1/zulu/packages/?java_version={}&os=windows&arch=x86&hw_bitness=64&archive_type=zip&java_package_type=jre&latest=true&release_status=ga&availability_types=CA",
        major_version
    );

    let client = reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(300))
        .build()?;

    let packages: Vec<ZuluPackage> = client
        .get(&api_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let pkg = packages
        .into_iter()
        .find(|p| !p.download_url.trim().is_empty())
        .ok_or_else(|| {
            AppError::from(format!(
                "No Azul Zulu Windows x64 JRE found for Java {}",
                major_version
            ))
        })?;

    let runtimes_dir = data_root.join("shared").join("runtimes");
    std::fs::create_dir_all(&runtimes_dir)?;
    let install_dir = runtimes_dir.join(format!("zulu-java-{}", major_version));
    let zip_name = pkg
        .name
        .unwrap_or_else(|| format!("zulu-jre-{}.zip", major_version));
    let tmp_zip = runtimes_dir.join(format!("{}.tmp.zip", zip_name));

    let bytes = client
        .get(&pkg.download_url)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;

    if let Some(expected_sha256) = pkg.sha256_hash {
        let actual = hex::encode(Sha256::digest(&bytes));
        if !actual.eq_ignore_ascii_case(expected_sha256.trim()) {
            return Err(AppError::from(format!(
                "Azul Zulu JRE SHA-256 mismatch: expected {}, got {}",
                expected_sha256, actual
            )));
        }
    }

    std::fs::write(&tmp_zip, &bytes)?;
    let zip_clone = tmp_zip.clone();
    let dest_clone = install_dir.clone();
    let extract_res = tokio::task::spawn_blocking(move || extract_jre_zip(&zip_clone, &dest_clone))
        .await
        .map_err(|e| AppError::from(format!("Zulu JRE extraction task panicked: {}", e)))?;
    let _ = std::fs::remove_file(&tmp_zip);
    extract_res?;

    let javaw_path = find_javaw_recursive(&install_dir, 0).ok_or_else(|| {
        AppError::from(format!(
            "Extracted Azul Zulu JRE to {:?} but could not locate javaw.exe",
            install_dir
        ))
    })?;

    if let Some(info) = inspect_java_executable(&javaw_path, true) {
        return Ok(info);
    }

    Ok(JavaInstallation {
        path: javaw_path.to_string_lossy().to_string(),
        version: format!("{}.0", major_version),
        major_version,
        arch: "x64".to_string(),
        vendor: "Azul Zulu".to_string(),
        is_managed: true,
        supports_zgc: major_version >= 21,
        supports_shenandoah: major_version >= 17,
    })
}
