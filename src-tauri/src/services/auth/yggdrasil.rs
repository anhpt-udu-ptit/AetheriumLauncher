use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::net::IpAddr;
use std::path::{Path, PathBuf};

use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, AccountType, SkinVariant};

pub const ELY_BY_AUTH_URL: &str = "https://authserver.ely.by";
pub const LITTLESKIN_AUTH_URL: &str = "https://littleskin.cn/api/yggdrasil";
const AUTHLIB_INJECTOR_LATEST_URL: &str = "https://authlib-injector.yushi.moe/artifact/latest.json";

#[derive(Serialize)]
struct YggdrasilAgent<'a> {
    name: &'a str,
    version: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct YggdrasilAuthRequest<'a> {
    agent: YggdrasilAgent<'a>,
    username: &'a str,
    password: &'a str,
    client_token: &'a str,
    request_user: bool,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct YggdrasilProfileDto {
    id: String,
    name: String,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct YggdrasilAuthResponse {
    access_token: String,
    #[allow(dead_code)]
    client_token: Option<String>,
    selected_profile: Option<YggdrasilProfileDto>,
    available_profiles: Option<Vec<YggdrasilProfileDto>>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct YggdrasilErrorResponse {
    error: Option<String>,
    error_message: Option<String>,
}

#[derive(Deserialize, Debug)]
struct SessionProfileProperty {
    name: String,
    value: String,
}

#[derive(Deserialize, Debug)]
struct SessionProfileDto {
    properties: Option<Vec<SessionProfileProperty>>,
}

#[derive(Deserialize, Debug)]
struct AuthlibInjectorLatest {
    download_url: String,
    checksums: Option<AuthlibChecksums>,
}

#[derive(Deserialize, Debug)]
struct AuthlibChecksums {
    sha256: Option<String>,
}

fn build_http_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(30))
        .build()?)
}

fn format_hyphenated_uuid(raw: &str) -> String {
    uuid::Uuid::parse_str(raw.trim())
        .map(|u| u.hyphenated().to_string())
        .unwrap_or_else(|_| raw.trim().to_string())
}

fn is_loopback_host(host: &str) -> bool {
    if host.eq_ignore_ascii_case("localhost") {
        return true;
    }
    let clean = host.trim_start_matches('[').trim_end_matches(']');
    clean
        .parse::<IpAddr>()
        .map(|ip| ip.is_loopback())
        .unwrap_or(false)
}

fn is_disallowed_ip(ip: IpAddr, allow_loopback: bool) -> bool {
    if ip.is_loopback() {
        return !allow_loopback;
    }
    if ip.is_unspecified() {
        return true;
    }
    match ip {
        IpAddr::V4(v4) => {
            v4.is_link_local() || (!allow_loopback && v4.is_private())
        }
        IpAddr::V6(v6) => {
            let seg0 = v6.segments()[0];
            let is_link_local = (seg0 & 0xffc0) == 0xfe80;
            let is_unique_local = (seg0 & 0xfe00) == 0xfc00;
            is_link_local || (!allow_loopback && is_unique_local)
        }
    }
}

/// Validates a Yggdrasil server base URL: requires HTTPS for public hosts, allows HTTP only for loopback,
/// and blocks link-local / cloud metadata / unspecified IP targets.
pub(crate) fn validate_yggdrasil_url(raw: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(AppError::from("Invalid Yggdrasil URL"));
    }
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| AppError::from(format!("Invalid Yggdrasil URL: {}", e)))?;
    let Some(host) = parsed.host_str() else {
        return Err(AppError::from("Yggdrasil URL must contain a valid host"));
    };
    let loopback = is_loopback_host(host);
    match parsed.scheme() {
        "https" => {}
        "http" if loopback => {}
        _ => {
            return Err(AppError::from(
                "Yggdrasil URL must use https:// (http:// is only allowed for localhost/127.0.0.1)",
            ));
        }
    }
    let clean_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        if is_disallowed_ip(ip, true) {
            return Err(AppError::from(
                "Yggdrasil URL cannot target link-local or unspecified IP addresses",
            ));
        }
    }
    Ok(parsed.as_str().trim_end_matches('/').to_string())
}

fn validate_public_https_url(raw: &str, label: &str) -> AppResult<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty()
        || trimmed.chars().any(|c| c.is_control() || c.is_whitespace())
    {
        return Err(AppError::from(format!("Invalid {}", label)));
    }
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|e| AppError::from(format!("Invalid {}: {}", label, e)))?;
    if parsed.scheme() != "https" {
        return Err(AppError::from(format!("{} must use https://", label)));
    }
    let Some(host) = parsed.host_str() else {
        return Err(AppError::from(format!("{} must have a valid host", label)));
    };
    if host.eq_ignore_ascii_case("localhost") {
        return Err(AppError::from(format!("{} cannot target localhost", label)));
    }
    let clean_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        if is_disallowed_ip(ip, false) {
            return Err(AppError::from(format!(
                "{} cannot target private, loopback, or link-local IP addresses",
                label
            )));
        }
    }
    Ok(parsed.as_str().to_string())
}

fn sanitize_texture_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let mut parsed = reqwest::Url::parse(trimmed).ok()?;
    if !matches!(parsed.scheme(), "https" | "http") {
        return None;
    }
    let host = parsed.host_str()?.to_ascii_lowercase();
    let clean_host = host.trim_start_matches('[').trim_end_matches(']');
    if let Ok(ip) = clean_host.parse::<IpAddr>() {
        if is_disallowed_ip(ip, true) {
            return None;
        }
    }
    if parsed.scheme() == "http"
        && (host == "textures.minecraft.net" || host.ends_with(".minecraft.net"))
    {
        let _ = parsed.set_scheme("https");
    }
    Some(parsed.as_str().to_string())
}

async fn download_png_as_data_url(client: &reqwest::Client, url: &str) -> String {
    const PNG_MAGIC: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    if let Ok(resp) = client.get(url).send().await {
        if resp.status().is_success() {
            if let Ok(bytes) = resp.bytes().await {
                if bytes.len() <= 4 * 1024 * 1024 && bytes.starts_with(&PNG_MAGIC) {
                    return format!("data:image/png;base64,{}", STANDARD.encode(&bytes));
                }
            }
        }
    }
    url.to_string()
}

/// Resolves the Authlib Injector root URL (following `X-Authlib-Injector-API-Location` if advertised).
async fn resolve_ali_root(client: &reqwest::Client, base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if let Ok(resp) = client.get(trimmed).send().await {
        if let Some(ali_loc) = resp.headers().get("x-authlib-injector-api-location") {
            if let Ok(loc_str) = ali_loc.to_str() {
                let loc = loc_str.trim();
                let candidate = if loc.starts_with("http://") || loc.starts_with("https://") {
                    Some(loc.to_string())
                } else if let Ok(parsed) = reqwest::Url::parse(trimmed) {
                    parsed.join(loc).ok().map(|u| u.as_str().to_string())
                } else {
                    None
                };
                if let Some(cand) = candidate {
                    if let Ok(safe) = validate_yggdrasil_url(&cand) {
                        return safe;
                    }
                }
            }
        }
    }
    trimmed.to_string()
}

/// Best-effort lookup of skin, cape, and arm variant from a Yggdrasil sessionserver profile endpoint.
async fn fetch_yggdrasil_textures(
    client: &reqwest::Client,
    session_base: &str,
    profile_id_nodash: &str,
) -> (Option<String>, Option<String>, SkinVariant) {
    let url = format!(
        "{}/sessionserver/session/minecraft/profile/{}",
        session_base.trim_end_matches('/'),
        profile_id_nodash
    );

    let Ok(resp) = client.get(&url).send().await else {
        return (None, None, SkinVariant::Classic);
    };
    if !resp.status().is_success() {
        return (None, None, SkinVariant::Classic);
    }
    let Ok(profile) = resp.json::<SessionProfileDto>().await else {
        return (None, None, SkinVariant::Classic);
    };

    let Some(props) = profile.properties else {
        return (None, None, SkinVariant::Classic);
    };

    for prop in props {
        if prop.name == "textures" {
            if let Ok(decoded) = STANDARD.decode(prop.value.trim()) {
                if let Ok(val) = serde_json::from_slice::<serde_json::Value>(&decoded) {
                    let skin_obj = val.get("textures").and_then(|t| t.get("SKIN"));
                    let raw_skin_url = skin_obj
                        .and_then(|s| s.get("url"))
                        .and_then(|u| u.as_str())
                        .and_then(sanitize_texture_url);
                    let is_slim = skin_obj
                        .and_then(|s| s.get("metadata"))
                        .and_then(|m| m.get("model"))
                        .and_then(|v| v.as_str())
                        == Some("slim");
                    let raw_cape_url = val
                        .get("textures")
                        .and_then(|t| t.get("CAPE"))
                        .and_then(|c| c.get("url"))
                        .and_then(|u| u.as_str())
                        .and_then(sanitize_texture_url);
                    let skin_url = match raw_skin_url {
                        Some(u) => Some(download_png_as_data_url(client, &u).await),
                        None => None,
                    };
                    let cape_url = match raw_cape_url {
                        Some(u) => Some(download_png_as_data_url(client, &u).await),
                        None => None,
                    };
                    return (
                        skin_url,
                        cape_url,
                        if is_slim {
                            SkinVariant::Slim
                        } else {
                            SkinVariant::Classic
                        },
                    );
                }
            }
        }
    }

    (None, None, SkinVariant::Classic)
}

/// Authenticates against Ely.by, LittleSkin, or a custom Yggdrasil server.
pub async fn authenticate_yggdrasil(
    provider: AccountType,
    custom_url: Option<String>,
    username_or_email: &str,
    password: &str,
) -> AppResult<AccountProfile> {
    let user = username_or_email.trim();
    if user.is_empty() {
        return Err(AppError::from("Username or email cannot be empty"));
    }
    if password.is_empty() {
        return Err(AppError::from("Password cannot be empty"));
    }

    let client = build_http_client()?;

    let (auth_root, auth_endpoint, session_base) = match provider {
        AccountType::ElyBy => (
            ELY_BY_AUTH_URL.to_string(),
            format!("{}/auth/authenticate", ELY_BY_AUTH_URL),
            format!("{}/api/authlib-injector", ELY_BY_AUTH_URL),
        ),
        AccountType::LittleSkin => (
            LITTLESKIN_AUTH_URL.to_string(),
            format!("{}/authserver/authenticate", LITTLESKIN_AUTH_URL),
            LITTLESKIN_AUTH_URL.to_string(),
        ),
        AccountType::CustomYggdrasil => {
            let raw = custom_url
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .ok_or_else(|| {
                    AppError::from("Custom Yggdrasil URL is required for CustomYggdrasil provider")
                })?;

            let validated = validate_yggdrasil_url(raw)?;
            let trimmed = validated.trim_end_matches('/');
            if let Some(root) = trimmed.strip_suffix("/authserver/authenticate") {
                (
                    root.to_string(),
                    trimmed.to_string(),
                    root.to_string(),
                )
            } else if let Some(root) = trimmed.strip_suffix("/authenticate") {
                (
                    root.to_string(),
                    trimmed.to_string(),
                    root.to_string(),
                )
            } else {
                let ali_root = resolve_ali_root(&client, trimmed).await;
                let endpoint = format!("{}/authserver/authenticate", ali_root);
                (ali_root.clone(), endpoint, ali_root)
            }
        }
        _ => {
            return Err(AppError::from(
                "Invalid account type for Yggdrasil authentication",
            ));
        }
    };

    let client_token = uuid::Uuid::new_v4().simple().to_string();
    let payload = YggdrasilAuthRequest {
        agent: YggdrasilAgent {
            name: "Minecraft",
            version: 1,
        },
        username: user,
        password,
        client_token: &client_token,
        request_user: true,
    };

    let resp = client.post(&auth_endpoint).json(&payload).send().await?;
    let status = resp.status();
    if !status.is_success() {
        let body_text = resp.text().await.unwrap_or_default();
        if let Ok(err_json) = serde_json::from_str::<YggdrasilErrorResponse>(&body_text) {
            let msg = err_json
                .error_message
                .or(err_json.error)
                .unwrap_or_else(|| format!("HTTP {}", status));
            return Err(AppError::from(format!("Yggdrasil auth failed: {}", msg)));
        }
        return Err(AppError::from(format!(
            "Yggdrasil auth failed ({}): {}",
            status, body_text
        )));
    }

    let auth_data: YggdrasilAuthResponse = resp.json().await?;
    let selected = auth_data
        .selected_profile
        .or_else(|| {
            auth_data
                .available_profiles
                .as_ref()
                .and_then(|list| list.first())
                .map(|p| YggdrasilProfileDto {
                    id: p.id.clone(),
                    name: p.name.clone(),
                })
        })
        .ok_or_else(|| {
            AppError::from("No selected Minecraft profile returned by Yggdrasil server")
        })?;

    let raw_id_nodash = selected.id.replace('-', "").to_lowercase();
    let (skin_url, cape_url, skin_variant) =
        fetch_yggdrasil_textures(&client, &session_base, &raw_id_nodash).await;

    Ok(AccountProfile {
        id: uuid::Uuid::new_v4().to_string(),
        username: selected.name,
        uuid: format_hyphenated_uuid(&selected.id),
        account_type: provider,
        access_token: auth_data.access_token,
        refresh_token: Some(client_token),
        expires_at: None,
        skin_url,
        cape_url,
        skin_variant,
        yggdrasil_auth_url: Some(auth_root),
        local_skin_enabled: false,
    })
}

/// Ensures `shared/tools/authlib-injector.jar` exists, downloading the latest release if absent.
pub async fn ensure_authlib_injector(data_root: &Path) -> AppResult<PathBuf> {
    let tools_dir = data_root.join("shared").join("tools");
    std::fs::create_dir_all(&tools_dir)?;

    let target_jar = tools_dir.join("authlib-injector.jar");
    if target_jar.exists() {
        if let Ok(meta) = std::fs::metadata(&target_jar) {
            if meta.len() > 0 {
                return Ok(target_jar);
            }
        }
    }

    let client = build_http_client()?;
    let meta: AuthlibInjectorLatest = client
        .get(AUTHLIB_INJECTOR_LATEST_URL)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let safe_download_url = validate_public_https_url(&meta.download_url, "authlib-injector download URL")?;
    let jar_bytes = client
        .get(&safe_download_url)
        .send()
        .await?
        .error_for_status()?
        .bytes()
        .await?;

    if let Some(expected_sha256) = meta.checksums.and_then(|c| c.sha256) {
        let actual = hex::encode(Sha256::digest(&jar_bytes));
        if !actual.eq_ignore_ascii_case(expected_sha256.trim()) {
            return Err(AppError::from(format!(
                "authlib-injector.jar SHA-256 mismatch: expected {}, got {}",
                expected_sha256, actual
            )));
        }
    }

    let tmp_path = tools_dir.join("authlib-injector.jar.tmp");
    std::fs::write(&tmp_path, &jar_bytes)?;
    std::fs::rename(&tmp_path, &target_jar)?;

    Ok(target_jar)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_yggdrasil_url_guards() {
        assert_eq!(
            validate_yggdrasil_url("https://auth.example.com/api/").unwrap(),
            "https://auth.example.com/api"
        );
        assert_eq!(
            validate_yggdrasil_url("http://127.0.0.1:8080/yggdrasil").unwrap(),
            "http://127.0.0.1:8080/yggdrasil"
        );
        assert_eq!(
            validate_yggdrasil_url("http://localhost:8080").unwrap(),
            "http://localhost:8080"
        );

        for bad in [
            "",
            "http://evil.com/yggdrasil",
            "http://169.254.169.254/latest/meta-data/",
            "https://169.254.169.254/latest/meta-data/",
            "https://0.0.0.0/api",
            "file:///etc/passwd",
            "javascript:alert(1)",
            "https://example.com/a\nb",
        ] {
            assert!(
                validate_yggdrasil_url(bad).is_err(),
                "expected validate_yggdrasil_url rejection for {:?}",
                bad
            );
        }
    }

    #[test]
    fn test_validate_public_https_url_blocks_private_and_http() {
        assert!(validate_public_https_url("https://authlib-injector.yushi.moe/artifact.jar", "url").is_ok());
        for bad in [
            "http://authlib-injector.yushi.moe/artifact.jar",
            "https://localhost/artifact.jar",
            "https://127.0.0.1/artifact.jar",
            "https://10.0.0.5/artifact.jar",
            "https://192.168.1.1/artifact.jar",
            "https://169.254.169.254/meta",
        ] {
            assert!(
                validate_public_https_url(bad, "url").is_err(),
                "expected validate_public_https_url rejection for {:?}",
                bad
            );
        }
    }
}
