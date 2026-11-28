use std::path::{Path, PathBuf};

use serde::Deserialize;
use serde_json::Value;

use crate::error::{AppError, AppResult};
use crate::models::manifest::McVersionEntry;
use crate::services::cache;
use crate::services::downloader::{shared_http_client, DownloadEngine, DownloadItem};

const MOJANG_MANIFEST_V2_URL: &str =
    "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct MojangManifestV2 {
    versions: Vec<MojangVersionRaw>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct MojangVersionRaw {
    id: String,
    #[serde(rename = "type")]
    version_type: String,
    url: String,
    release_time: String,
}

/// Fetches Minecraft version manifest v2 from Mojang Piston Meta with RAM/disk caching.
pub async fn fetch_vanilla_versions_cached(
    data_root: &Path,
    include_snapshots: bool,
) -> AppResult<Vec<McVersionEntry>> {
    let cache_key = "mojang_version_manifest_v2";
    if let Some(cached) = cache::read_cached_json::<Vec<McVersionEntry>>(data_root, cache_key, 1800, false) {
        return Ok(cached
            .into_iter()
            .filter(|v| include_snapshots || v.version_type == "release")
            .collect());
    }

    let client = shared_http_client();
    let resp = client.get(MOJANG_MANIFEST_V2_URL).send().await;
    match resp {
        Ok(r) => {
            let manifest: MojangManifestV2 = r.error_for_status()?.json().await?;
            let all: Vec<McVersionEntry> = manifest
                .versions
                .into_iter()
                .map(|v| McVersionEntry {
                    id: v.id,
                    version_type: v.version_type,
                    url: v.url,
                    release_time: v.release_time,
                })
                .collect();
            cache::write_cached_json(data_root, cache_key, &all);
            Ok(all
                .into_iter()
                .filter(|v| include_snapshots || v.version_type == "release")
                .collect())
        }
        Err(e) => {
            if let Some(stale) = cache::read_cached_json::<Vec<McVersionEntry>>(data_root, cache_key, 1800, true) {
                return Ok(stale
                    .into_iter()
                    .filter(|v| include_snapshots || v.version_type == "release")
                    .collect());
            }
            Err(AppError::from(e))
        }
    }
}

/// Fetches Minecraft version manifest v2 from Mojang Piston Meta.
pub async fn fetch_vanilla_versions(include_snapshots: bool) -> AppResult<Vec<McVersionEntry>> {
    let client = shared_http_client();
    let manifest: MojangManifestV2 = client
        .get(MOJANG_MANIFEST_V2_URL)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    Ok(manifest
        .versions
        .into_iter()
        .filter(|v| include_snapshots || v.version_type == "release")
        .map(|v| McVersionEntry {
            id: v.id,
            version_type: v.version_type,
            url: v.url,
            release_time: v.release_time,
        })
        .collect())
}

/// Returns the normalized Windows architecture label of the launcher host (`"x64"`, `"arm64"`, or `"x86"`).
pub(crate) fn host_windows_arch() -> &'static str {
    if cfg!(target_arch = "aarch64") {
        "arm64"
    } else if cfg!(target_arch = "x86") {
        "x86"
    } else {
        "x64"
    }
}

fn os_arch_matches(rule_arch: &str, target_arch: &str) -> bool {
    let al = rule_arch.trim().to_ascii_lowercase();
    match target_arch {
        "arm64" => al == "arm64" || al == "aarch64",
        "x86" => al == "x86" || al == "i386" || al == "i686" || al == "32",
        _ => al == "x86_64" || al == "amd64" || al == "x64",
    }
}

/// Evaluates Mojang/Loader `rules` array for a Windows runtime with the requested architecture.
pub(crate) fn rules_allow_windows_for_arch(rules: Option<&Value>, target_arch: &str) -> bool {
    let Some(Value::Array(arr)) = rules else {
        return true;
    };
    if arr.is_empty() {
        return true;
    }

    let mut allowed = false;
    for rule in arr {
        // Feature-gated rules are handled separately during argument assembly; skip for library selection.
        if rule.get("features").is_some() {
            continue;
        }

        let action = rule
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("allow");

        let os_matches = match rule.get("os") {
            None => true,
            Some(os_obj) => {
                let name_ok = os_obj
                    .get("name")
                    .and_then(|v| v.as_str())
                    .map(|n| n.eq_ignore_ascii_case("windows"))
                    .unwrap_or(true);
                let arch_ok = os_obj
                    .get("arch")
                    .and_then(|v| v.as_str())
                    .map(|a| os_arch_matches(a, target_arch))
                    .unwrap_or(true);
                name_ok && arch_ok
            }
        };

        if os_matches {
            allowed = action == "allow";
        }
    }

    allowed
}

/// Evaluates Mojang/Loader `rules` array for the current Windows host runtime environment.
pub(crate) fn rules_allow_windows(rules: Option<&Value>) -> bool {
    rules_allow_windows_for_arch(rules, host_windows_arch())
}

fn token_matches_windows_native_arch(raw: &str, target_arch: &str) -> bool {
    let mut s = raw.trim().to_ascii_lowercase();
    if let Some((base, _)) = s.split_once('@') {
        s = base.to_string();
    }
    if let Some(stripped) = s.strip_suffix(".jar").or_else(|| s.strip_suffix(".zip")) {
        s = stripped.to_string();
    }
    if !s.contains("natives-windows") {
        return true;
    }

    if s.ends_with("natives-windows-arm64") || s.ends_with("natives-windows-aarch64") {
        target_arch == "arm64"
    } else if s.ends_with("natives-windows-x86") || s.ends_with("natives-windows-32") {
        target_arch == "x86"
    } else if s.ends_with("natives-windows-x64")
        || s.ends_with("natives-windows-amd64")
        || s.ends_with("natives-windows-x86_64")
        || s.ends_with("natives-windows-64")
    {
        target_arch == "x64"
    } else if s.ends_with(":natives-windows") || s.ends_with("-natives-windows") {
        target_arch == "x64"
    } else {
        true
    }
}

/// Filters out Windows native library entries targeting a different CPU architecture
/// (e.g., Mojang 1.19+/26.x manifests ship `:natives-windows`, `:natives-windows-arm64`,
/// and `:natives-windows-x86` all with `os.name == "windows"` and no `os.arch` rule).
pub(crate) fn library_matches_windows_arch(lib: &Value, target_arch: &str) -> bool {
    if let Some(name) = lib.get("name").and_then(|v| v.as_str()) {
        if !token_matches_windows_native_arch(name, target_arch) {
            return false;
        }
    }
    if let Some(path) = lib
        .get("downloads")
        .and_then(|d| d.get("artifact"))
        .and_then(|a| a.get("path"))
        .and_then(|v| v.as_str())
    {
        if !token_matches_windows_native_arch(path, target_arch) {
            return false;
        }
    }
    true
}

/// Converts a Maven coordinate (`group:artifact:version[:classifier][@ext]`) to a relative repository path.
pub(crate) fn maven_coord_to_path(coord: &str) -> Option<String> {
    let (base_coord, ext) = match coord.trim().split_once('@') {
        Some((c, e)) => (c, e),
        None => (coord.trim(), "jar"),
    };

    let parts: Vec<&str> = base_coord.split(':').collect();
    if parts.len() < 3 {
        return None;
    }

    let group = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let file_name = if parts.len() >= 4 && !parts[3].is_empty() {
        format!("{}-{}-{}.{}", artifact, version, parts[3], ext)
    } else {
        format!("{}-{}.{}", artifact, version, ext)
    };

    Some(format!("{}/{}/{}/{}", group, artifact, version, file_name))
}

/// Collects library download items from a version/profile JSON array into `shared/libraries/`.
pub(crate) fn collect_library_downloads(
    libraries_val: Option<&Value>,
    libraries_dir: &Path,
    out: &mut Vec<DownloadItem>,
) {
    let Some(Value::Array(libs)) = libraries_val else {
        return;
    };
    let target_arch = host_windows_arch();
    let arch_bits = if target_arch == "x86" { "32" } else { "64" };

    for lib in libs {
        if lib.get("clientreq").and_then(|v| v.as_bool()) == Some(false) {
            continue;
        }
        if !rules_allow_windows_for_arch(lib.get("rules"), target_arch)
            || !library_matches_windows_arch(lib, target_arch)
        {
            continue;
        }

        if let Some(downloads) = lib.get("downloads") {
            if let Some(artifact) = downloads.get("artifact") {
                if let Some(url) = artifact.get("url").and_then(|v| v.as_str()) {
                    if !url.is_empty() {
                        let clean_url = url
                            .replace("http://files.minecraftforge.net/maven/", "https://maven.minecraftforge.net/")
                            .replace("https://files.minecraftforge.net/maven/", "https://maven.minecraftforge.net/");
                        let rel_path = artifact
                            .get("path")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string())
                            .or_else(|| {
                                lib.get("name")
                                    .and_then(|v| v.as_str())
                                    .and_then(maven_coord_to_path)
                            });

                        if let Some(rel) = rel_path {
                            out.push(DownloadItem {
                                url: clean_url,
                                dest: libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR)),
                                sha1: artifact
                                    .get("sha1")
                                    .and_then(|v| v.as_str())
                                    .map(|s| s.to_string()),
                                size: artifact.get("size").and_then(|v| v.as_u64()),
                            });
                        }
                    }
                }
            }

            // Legacy natives classifier for Minecraft <= 1.18.2
            if let Some(win_key_raw) = lib
                .get("natives")
                .and_then(|n| n.get("windows"))
                .and_then(|v| v.as_str())
            {
                let win_key = win_key_raw.replace("${arch}", arch_bits);
                if let Some(classifier) = downloads.get("classifiers").and_then(|c| {
                    c.get(&win_key)
                        .or_else(|| c.get("natives-windows"))
                }) {
                    if let Some(url) = classifier.get("url").and_then(|v| v.as_str()) {
                        if !url.is_empty() {
                            if let Some(rel) = classifier.get("path").and_then(|v| v.as_str()) {
                                out.push(DownloadItem {
                                    url: url.to_string(),
                                    dest: libraries_dir
                                        .join(rel.replace('/', std::path::MAIN_SEPARATOR_STR)),
                                    sha1: classifier
                                        .get("sha1")
                                        .and_then(|v| v.as_str())
                                        .map(|s| s.to_string()),
                                    size: classifier.get("size").and_then(|v| v.as_u64()),
                                });
                            }
                        }
                    }
                }
            }
        } else if let Some(name) = lib.get("name").and_then(|v| v.as_str()) {
            // Standard Maven library object (used by Fabric / Quilt / some Forge entries)
            if let Some(rel) = maven_coord_to_path(name) {
                let base_url = lib
                    .get("url")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.trim().is_empty())
                    .unwrap_or("https://libraries.minecraft.net/");
                let clean_base = base_url
                    .replace("http://files.minecraftforge.net/maven/", "https://maven.minecraftforge.net/")
                    .replace("https://files.minecraftforge.net/maven/", "https://maven.minecraftforge.net/");
                let norm_base = if clean_base.ends_with('/') {
                    clean_base
                } else {
                    format!("{}/", clean_base)
                };
                out.push(DownloadItem {
                    url: format!("{}{}", norm_base, rel),
                    dest: libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR)),
                    sha1: lib
                        .get("sha1")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string()),
                    size: lib.get("size").and_then(|v| v.as_u64()),
                });
            }
        }
    }
}

/// Ensures the requested Vanilla Minecraft version JSON, client `.jar`, Windows libraries,
/// asset index, and all asset objects are downloaded under `data_root/shared/`.
pub async fn ensure_vanilla_installed(
    data_root: &Path,
    mc_version: &str,
    concurrency: usize,
) -> AppResult<Value> {
    let shared_dir = data_root.join("shared");
    let version_dir = shared_dir.join("versions").join(mc_version);
    let version_json_path = version_dir.join(format!("{}.json", mc_version));
    let client = shared_http_client();

    let version_json: Value = if version_json_path.is_file() {
        let raw = tokio::fs::read_to_string(&version_json_path).await?;
        serde_json::from_str(&raw)?
    } else {
        tokio::fs::create_dir_all(&version_dir).await?;
        let versions = fetch_vanilla_versions(true).await?;
        let entry = versions
            .into_iter()
            .find(|v| v.id == mc_version)
            .ok_or_else(|| {
                AppError::from(format!("Minecraft version '{}' not found in Mojang manifest", mc_version))
            })?;

        let json_val: Value = client
            .get(&entry.url)
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;

        let pretty = serde_json::to_string_pretty(&json_val)?;
        tokio::fs::write(&version_json_path, pretty).await?;
        json_val
    };

    let engine = DownloadEngine::new(concurrency);
    let mut downloads: Vec<DownloadItem> = Vec::new();

    // 1. Client JAR
    if let Some(client_dl) = version_json.get("downloads").and_then(|d| d.get("client")) {
        if let Some(url) = client_dl.get("url").and_then(|v| v.as_str()) {
            downloads.push(DownloadItem {
                url: url.to_string(),
                dest: version_dir.join(format!("{}.jar", mc_version)),
                sha1: client_dl
                    .get("sha1")
                    .and_then(|v| v.as_str())
                    .map(|s| s.to_string()),
                size: client_dl.get("size").and_then(|v| v.as_u64()),
            });
        }
    }

    // 2. Libraries
    let libraries_dir = shared_dir.join("libraries");
    collect_library_downloads(version_json.get("libraries"), &libraries_dir, &mut downloads);

    // 3. Asset Index + Asset Objects
    let assets_dir = shared_dir.join("assets");
    if let Some(asset_index) = version_json.get("assetIndex") {
        let index_id = asset_index
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or(mc_version);
        if let Some(index_url) = asset_index.get("url").and_then(|v| v.as_str()) {
            let index_dest = assets_dir.join("indexes").join(format!("{}.json", index_id));
            let index_sha1 = asset_index.get("sha1").and_then(|v| v.as_str());
            engine
                .download_file(index_url, &index_dest, index_sha1, None)
                .await?;

            if let Ok(index_raw) = tokio::fs::read_to_string(&index_dest).await {
                if let Ok(index_json) = serde_json::from_str::<Value>(&index_raw) {
                    if let Some(Value::Object(objects)) = index_json.get("objects") {
                        let objects_dir = assets_dir.join("objects");
                        for (_name, obj_meta) in objects {
                            if let Some(hash) = obj_meta.get("hash").and_then(|v| v.as_str()) {
                                if hash.len() >= 2 {
                                    let prefix = &hash[..2];
                                    let obj_url = format!(
                                        "https://resources.download.minecraft.net/{}/{}",
                                        prefix, hash
                                    );
                                    let obj_dest: PathBuf = objects_dir.join(prefix).join(hash);
                                    downloads.push(DownloadItem {
                                        url: obj_url,
                                        dest: obj_dest,
                                        sha1: Some(hash.to_string()),
                                        size: obj_meta.get("size").and_then(|v| v.as_u64()),
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if !downloads.is_empty() {
        engine
            .download_all(
                downloads,
                None,
                &format!("vanilla-{}", mc_version),
                &format!("Downloading Minecraft {}", mc_version),
            )
            .await?;
    }

    Ok(version_json)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn test_library_matches_windows_arch_filters_arm64_and_x86_on_x64() {
        let win_x64 = json!({
            "name": "org.lwjgl:lwjgl:3.4.3:natives-windows",
            "rules": [{"action": "allow", "os": {"name": "windows"}}],
            "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows.jar", "url": "https://example.com/x64.jar"}}
        });
        let win_arm64 = json!({
            "name": "org.lwjgl:lwjgl:3.4.3:natives-windows-arm64",
            "rules": [{"action": "allow", "os": {"name": "windows"}}],
            "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.4.3/lwjgl-3.4.3-natives-windows-arm64.jar", "url": "https://example.com/arm64.jar"}}
        });
        let win_x86 = json!({
            "name": "org.lwjgl:lwjgl:3.3.3:natives-windows-x86",
            "rules": [{"action": "allow", "os": {"name": "windows"}}],
            "downloads": {"artifact": {"path": "org/lwjgl/lwjgl/3.3.3/lwjgl-3.3.3-natives-windows-x86.jar", "url": "https://example.com/x86.jar"}}
        });

        assert!(library_matches_windows_arch(&win_x64, "x64"));
        assert!(!library_matches_windows_arch(&win_arm64, "x64"));
        assert!(!library_matches_windows_arch(&win_x86, "x64"));

        assert!(!library_matches_windows_arch(&win_x64, "arm64"));
        assert!(library_matches_windows_arch(&win_arm64, "arm64"));
        assert!(!library_matches_windows_arch(&win_x86, "arm64"));

        assert!(!library_matches_windows_arch(&win_x64, "x86"));
        assert!(library_matches_windows_arch(&win_x86, "x86"));

        let mut out = Vec::new();
        let libs = json!([win_x64, win_arm64, win_x86]);
        collect_library_downloads(Some(&libs), Path::new("libs"), &mut out);
        assert_eq!(out.len(), 1);
        assert!(out[0].dest.to_string_lossy().contains("natives-windows.jar"));
    }
}
