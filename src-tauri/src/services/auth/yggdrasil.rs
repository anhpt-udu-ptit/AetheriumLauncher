use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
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

/// Resolves the Authlib Injector root URL (following `X-Authlib-Injector-API-Location` if advertised).
async fn resolve_ali_root(client: &reqwest::Client, base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    if let Ok(resp) = client.get(trimmed).send().await {
        if let Some(ali_loc) = resp.headers().get("x-authlib-injector-api-location") {
            if let Ok(loc_str) = ali_loc.to_str() {
                let loc = loc_str.trim();
                if loc.starts_with("http://") || loc.starts_with("https://") {
                    return loc.trim_end_matches('/').to_string();
                }
                if let Ok(parsed) = reqwest::Url::parse(trimmed) {
                    if let Ok(joined) = parsed.join(loc) {
                        return joined.as_str().trim_end_matches('/').to_string();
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
                    let skin_url = skin_obj
                        .and_then(|s| s.get("url"))
                        .and_then(|u| u.as_str())
                        .map(|s| s.to_string());
                    let is_slim = skin_obj
                        .and_then(|s| s.get("metadata"))
                        .and_then(|m| m.get("model"))
                        .and_then(|v| v.as_str())
                        == Some("slim");
                    let cape_url = val
                        .get("textures")
                        .and_then(|t| t.get("CAPE"))
                        .and_then(|c| c.get("url"))
                        .and_then(|u| u.as_str())
                        .map(|s| s.to_string());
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

            let trimmed = raw.trim_end_matches('/');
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

    let jar_bytes = client
        .get(&meta.download_url)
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
