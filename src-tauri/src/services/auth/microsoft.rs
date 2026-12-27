use serde::{Deserialize, Serialize};
use std::time::Duration;

use crate::error::{AppError, AppResult};
use crate::models::account::{
    AccountProfile, AccountType, DeviceCodeResponse, MojangCapeInfo, MojangCosmeticsProfile,
    MojangSkinLookupResult, SkinVariant,
};

/// Public OAuth2 client ID fallback supporting Microsoft `consumers` Device Code Flow.
const DEFAULT_MICROSOFT_CLIENT_ID: &str = "c36a9fb6-4f2a-41ff-90bd-ae7cc92031eb";

const MS_DEVICE_CODE_URL: &str =
    "https://login.microsoftonline.com/consumers/oauth2/v2.0/devicecode";
const MS_TOKEN_URL: &str = "https://login.microsoftonline.com/consumers/oauth2/v2.0/token";

pub const MS_LIVE_DESKTOP_CLIENT_ID: &str = "00000000402b5328";
pub const MS_LIVE_DESKTOP_REDIRECT_URI: &str = "https://login.live.com/oauth20_desktop.srf";
pub const MS_LIVE_DESKTOP_AUTH_URL: &str = "https://login.live.com/oauth20_authorize.srf?client_id=00000000402b5328&response_type=code&scope=service%3A%3Auser.auth.xboxlive.com%3A%3AMBI_SSL&redirect_uri=https%3A%2F%2Flogin.live.com%2Foauth20_desktop.srf&prompt=select_account";
const MS_LIVE_TOKEN_URL: &str = "https://login.live.com/oauth20_token.srf";

const XBL_AUTH_URL: &str = "https://user.auth.xboxlive.com/user/authenticate";
const XSTS_AUTH_URL: &str = "https://xsts.auth.xboxlive.com/xsts/authorize";
const MC_XBOX_LOGIN_URL: &str = "https://api.minecraftservices.com/authentication/login_with_xbox";
const MC_PROFILE_URL: &str = "https://api.minecraftservices.com/minecraft/profile";

#[derive(Deserialize, Debug)]
struct MsDeviceCodeApiResp {
    user_code: String,
    device_code: String,
    verification_uri: String,
    expires_in: u64,
    interval: Option<u64>,
}

#[derive(Deserialize, Debug)]
struct MsTokenApiResp {
    access_token: String,
    refresh_token: Option<String>,
    #[allow(dead_code)]
    expires_in: Option<i64>,
}

#[derive(Deserialize, Debug)]
struct MsOAuthErrorResp {
    error: String,
    error_description: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct XblAuthRequest<'a> {
    properties: XblProperties<'a>,
    relying_party: &'a str,
    token_type: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct XblProperties<'a> {
    auth_method: &'a str,
    site_name: &'a str,
    rps_ticket: String,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct XstsAuthRequest<'a> {
    properties: XstsProperties<'a>,
    relying_party: &'a str,
    token_type: &'a str,
}

#[derive(Serialize)]
#[serde(rename_all = "PascalCase")]
struct XstsProperties<'a> {
    sandbox_id: &'a str,
    user_tokens: Vec<&'a str>,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "PascalCase")]
struct XboxTokenResponse {
    token: String,
    display_claims: XboxDisplayClaims,
}

#[derive(Deserialize, Debug)]
struct XboxDisplayClaims {
    xui: Vec<XboxXuiClaim>,
}

#[derive(Deserialize, Debug)]
struct XboxXuiClaim {
    uhs: String,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "PascalCase")]
struct XstsErrorResponse {
    x_err: Option<u64>,
    message: Option<String>,
}

#[derive(Deserialize, Debug)]
struct McLoginResponse {
    access_token: String,
    expires_in: Option<i64>,
}

#[derive(Deserialize, Debug)]
struct McProfileTexture {
    #[serde(default)]
    id: Option<String>,
    state: Option<String>,
    url: String,
    variant: Option<String>,
    #[serde(default)]
    alias: Option<String>,
}

#[derive(Deserialize, Debug)]
struct McProfileResponse {
    id: String,
    name: String,
    skins: Option<Vec<McProfileTexture>>,
    capes: Option<Vec<McProfileTexture>>,
}

fn resolve_client_id(custom_client_id: Option<&str>) -> &str {
    custom_client_id
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(DEFAULT_MICROSOFT_CLIENT_ID)
}

fn build_client() -> AppResult<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .build()?)
}

fn format_hyphenated_uuid(raw: &str) -> String {
    uuid::Uuid::parse_str(raw.trim())
        .map(|u| u.hyphenated().to_string())
        .unwrap_or_else(|_| raw.trim().to_string())
}

/// Starts Microsoft OAuth 2.0 Device Code Flow for Minecraft Xbox Live authentication.
pub async fn request_device_code(client_id: Option<&str>) -> AppResult<DeviceCodeResponse> {
    let cid = resolve_client_id(client_id);
    let client = build_client()?;

    let resp = client
        .post(MS_DEVICE_CODE_URL)
        .form(&[
            ("client_id", cid),
            ("scope", "XboxLive.signin offline_access"),
        ])
        .send()
        .await?;

    if !resp.status().is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to request Microsoft device code: {}",
            body
        )));
    }

    let data: MsDeviceCodeApiResp = resp.json().await?;
    Ok(DeviceCodeResponse {
        user_code: data.user_code,
        device_code: data.device_code,
        verification_uri: data.verification_uri,
        expires_in: data.expires_in,
        interval: data.interval.unwrap_or(5).max(1),
    })
}

const PNG_MAGIC: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

pub(crate) fn normalize_mojang_texture_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Ok(mut parsed) = reqwest::Url::parse(trimmed) {
        if parsed.scheme() == "http" {
            if let Some(host) = parsed.host_str() {
                let h = host.to_ascii_lowercase();
                if h == "textures.minecraft.net" || h.ends_with(".minecraft.net") {
                    let _ = parsed.set_scheme("https");
                    return parsed.to_string();
                }
            }
        }
    }
    trimmed.to_string()
}

async fn fetch_texture_as_data_url(client: &reqwest::Client, raw_url: &str) -> String {
    use base64::Engine as _;
    let normalized = normalize_mojang_texture_url(raw_url);
    if let Ok(resp) = client.get(&normalized).send().await {
        if resp.status().is_success() {
            if let Ok(bytes) = resp.bytes().await {
                if bytes.len() <= 4 * 1024 * 1024 && bytes.starts_with(&PNG_MAGIC) {
                    return format!(
                        "data:image/png;base64,{}",
                        base64::engine::general_purpose::STANDARD.encode(&bytes)
                    );
                }
            }
        }
    }
    normalized
}

pub fn parse_live_desktop_callback(url_str: &str) -> Option<Result<String, String>> {
    let parsed = reqwest::Url::parse(url_str).ok()?;
    if parsed.scheme() != "https"
        || !parsed
            .host_str()
            .is_some_and(|h| h.eq_ignore_ascii_case("login.live.com"))
        || parsed.path() != "/oauth20_desktop.srf"
    {
        return None;
    }
    let mut code: Option<String> = None;
    let mut err: Option<String> = None;
    let mut err_desc: Option<String> = None;
    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" if !v.is_empty() => code = Some(v.into_owned()),
            "error" if !v.is_empty() => err = Some(v.into_owned()),
            "error_description" if !v.is_empty() => err_desc = Some(v.into_owned()),
            _ => {}
        }
    }
    if let Some(c) = code {
        return Some(Ok(c));
    }
    if let Some(desc) = err_desc {
        return Some(Err(desc));
    }
    if let Some(e) = err {
        return Some(Err(e));
    }
    None
}

/// Exchanges a Microsoft OAuth access token through Xbox Live -> XSTS -> Minecraft Services -> Profile.
async fn complete_auth_from_ms_tokens(
    client: &reqwest::Client,
    ms_access_token: &str,
    ms_refresh_token: Option<String>,
    existing_profile_id: Option<String>,
    use_d_prefix: bool,
    auth_flow: Option<String>,
) -> AppResult<AccountProfile> {
    // 1. Xbox Live (XBL) authentication
    let rps_ticket = if use_d_prefix {
        format!("d={}", ms_access_token)
    } else {
        ms_access_token.to_string()
    };
    let xbl_payload = XblAuthRequest {
        properties: XblProperties {
            auth_method: "RPS",
            site_name: "user.auth.xboxlive.com",
            rps_ticket,
        },
        relying_party: "http://auth.xboxlive.com",
        token_type: "JWT",
    };

    let xbl_resp = client
        .post(XBL_AUTH_URL)
        .header("Accept", "application/json")
        .json(&xbl_payload)
        .send()
        .await?;

    if !xbl_resp.status().is_success() {
        let err_body = xbl_resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Xbox Live authentication failed: {}",
            err_body
        )));
    }

    let xbl_data: XboxTokenResponse = xbl_resp.json().await?;
    let xbl_uhs = xbl_data
        .display_claims
        .xui
        .first()
        .map(|x| x.uhs.clone())
        .ok_or_else(|| AppError::from("Xbox Live response missing user hash (uhs)"))?;

    // 2. XSTS token exchange for Minecraft Services
    let xsts_payload = XstsAuthRequest {
        properties: XstsProperties {
            sandbox_id: "RETAIL",
            user_tokens: vec![&xbl_data.token],
        },
        relying_party: "rp://api.minecraftservices.com/",
        token_type: "JWT",
    };

    let xsts_resp = client
        .post(XSTS_AUTH_URL)
        .header("Accept", "application/json")
        .json(&xsts_payload)
        .send()
        .await?;

    if !xsts_resp.status().is_success() {
        let err_body = xsts_resp.text().await.unwrap_or_default();
        if let Ok(xerr) = serde_json::from_str::<XstsErrorResponse>(&err_body) {
            let reason = match xerr.x_err {
                Some(2148916233) => "This Microsoft account does not have an Xbox account. Please sign in to xbox.com once to create one.",
                Some(2148916235) => "Xbox Live is unavailable in your region.",
                Some(2148916236) | Some(2148916237) => "Adult verification is required on the Xbox account.",
                Some(2148916238) => "Child account must be added to a Microsoft Family by an adult.",
                _ => xerr.message.as_deref().unwrap_or("XSTS authorization rejected"),
            };
            return Err(AppError::from(format!("XSTS error: {}", reason)));
        }
        return Err(AppError::from(format!("XSTS error: {}", err_body)));
    }

    let xsts_data: XboxTokenResponse = xsts_resp.json().await?;
    let xsts_uhs = xsts_data
        .display_claims
        .xui
        .first()
        .map(|x| x.uhs.as_str())
        .unwrap_or(&xbl_uhs);

    // 3. Minecraft Services authentication
    let mc_login_payload = serde_json::json!({
        "identityToken": format!("XBL3.0 x={};{}", xsts_uhs, xsts_data.token)
    });

    let mc_login_resp = client
        .post(MC_XBOX_LOGIN_URL)
        .json(&mc_login_payload)
        .send()
        .await?;

    if !mc_login_resp.status().is_success() {
        let err_body = mc_login_resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Minecraft Services login failed: {}",
            err_body
        )));
    }

    let mc_login: McLoginResponse = mc_login_resp.json().await?;
    let expires_at = mc_login
        .expires_in
        .map(|secs| chrono::Utc::now().timestamp() + secs);

    // 4. Fetch Minecraft Profile (UUID, username, active skin & cape)
    let profile_resp = client
        .get(MC_PROFILE_URL)
        .bearer_auth(&mc_login.access_token)
        .send()
        .await?;

    if profile_resp.status() == reqwest::StatusCode::NOT_FOUND {
        return Err(AppError::from(
            "This Microsoft account does not own Minecraft: Java Edition or has no profile created.",
        ));
    }

    if !profile_resp.status().is_success() {
        let err_body = profile_resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to fetch Minecraft profile: {}",
            err_body
        )));
    }

    let profile: McProfileResponse = profile_resp.json().await?;

    let active_skin = profile.skins.as_ref().and_then(|skins| {
        skins
            .iter()
            .find(|s| s.state.as_deref() == Some("ACTIVE"))
            .or_else(|| skins.first())
    });

    let skin_url = match active_skin {
        Some(s) => Some(fetch_texture_as_data_url(client, &s.url).await),
        None => None,
    };
    let skin_variant = match active_skin
        .and_then(|s| s.variant.as_deref())
        .map(|v| v.to_ascii_uppercase())
        .as_deref()
    {
        Some("SLIM") => SkinVariant::Slim,
        _ => SkinVariant::Classic,
    };

    let active_cape = profile.capes.as_ref().and_then(|capes| {
        capes
            .iter()
            .find(|c| c.state.as_deref() == Some("ACTIVE"))
    });
    let cape_url = match active_cape {
        Some(c) => Some(fetch_texture_as_data_url(client, &c.url).await),
        None => None,
    };

    Ok(AccountProfile {
        id: existing_profile_id.unwrap_or_else(|| uuid::Uuid::new_v4().to_string()),
        username: profile.name,
        uuid: format_hyphenated_uuid(&profile.id),
        account_type: AccountType::Microsoft,
        access_token: mc_login.access_token,
        refresh_token: ms_refresh_token,
        expires_at,
        skin_url,
        cape_url,
        skin_variant,
        auth_flow,
    })
}

/// Exchanges a Microsoft Live Desktop authorization code (from embedded popup) for a Minecraft account.
pub async fn exchange_live_desktop_code(code: &str) -> AppResult<AccountProfile> {
    let client = build_client()?;
    let resp = client
        .post(MS_LIVE_TOKEN_URL)
        .form(&[
            ("client_id", MS_LIVE_DESKTOP_CLIENT_ID),
            ("code", code),
            ("grant_type", "authorization_code"),
            ("redirect_uri", MS_LIVE_DESKTOP_REDIRECT_URI),
            ("scope", "service::user.auth.xboxlive.com::MBI_SSL"),
        ])
        .send()
        .await?;

    if !resp.status().is_success() {
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Microsoft authorization code exchange failed: {}",
            err_body
        )));
    }

    let token_data: MsTokenApiResp = resp.json().await?;
    complete_auth_from_ms_tokens(
        &client,
        &token_data.access_token,
        token_data.refresh_token,
        None,
        false,
        Some("live_desktop".to_string()),
    )
    .await
}

/// Polls Microsoft OAuth token endpoint for the device code and completes Minecraft authentication.
pub async fn poll_and_complete_microsoft_auth(
    client_id: Option<&str>,
    device_code: &str,
) -> AppResult<AccountProfile> {
    let cid = resolve_client_id(client_id);
    let client = build_client()?;

    let mut poll_interval_secs = 5u64;
    let deadline = tokio::time::Instant::now() + Duration::from_secs(300);

    loop {
        let resp = client
            .post(MS_TOKEN_URL)
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:device_code"),
                ("client_id", cid),
                ("device_code", device_code),
            ])
            .send()
            .await?;

        if resp.status().is_success() {
            let token_data: MsTokenApiResp = resp.json().await?;
            return complete_auth_from_ms_tokens(
                &client,
                &token_data.access_token,
                token_data.refresh_token,
                None,
                true,
                None,
            )
            .await;
        }

        let err_text = resp.text().await.unwrap_or_default();
        if let Ok(err_json) = serde_json::from_str::<MsOAuthErrorResp>(&err_text) {
            match err_json.error.as_str() {
                "authorization_pending" => {}
                "slow_down" => {
                    poll_interval_secs = poll_interval_secs.saturating_add(5);
                }
                "expired_token" => {
                    return Err(AppError::from(
                        "Microsoft device code expired. Please start login again.",
                    ));
                }
                "authorization_declined" | "access_denied" => {
                    return Err(AppError::from("Microsoft login was declined by the user."));
                }
                other => {
                    let desc = err_json.error_description.unwrap_or_default();
                    return Err(AppError::from(format!(
                        "Microsoft OAuth error ({}): {}",
                        other, desc
                    )));
                }
            }
        } else {
            return Err(AppError::from(format!(
                "Unexpected Microsoft token error: {}",
                err_text
            )));
        }

        if tokio::time::Instant::now() >= deadline {
            return Err(AppError::from("Microsoft login timed out waiting for approval."));
        }

        tokio::time::sleep(Duration::from_secs(poll_interval_secs)).await;
    }
}

/// Refreshes an existing Microsoft account using its stored OAuth refresh token.
pub async fn refresh_microsoft_account(
    client_id: Option<&str>,
    profile: &AccountProfile,
) -> AppResult<AccountProfile> {
    let refresh_token = profile
        .refresh_token
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .ok_or_else(|| {
            AppError::from("No refresh token stored on this Microsoft account; please re-login.")
        })?;

    let is_live_desktop = profile.auth_flow.as_deref() == Some("live_desktop");
    let client = build_client()?;

    let resp = if is_live_desktop {
        client
            .post(MS_LIVE_TOKEN_URL)
            .form(&[
                ("client_id", MS_LIVE_DESKTOP_CLIENT_ID),
                ("grant_type", "refresh_token"),
                ("refresh_token", refresh_token),
                ("redirect_uri", MS_LIVE_DESKTOP_REDIRECT_URI),
                ("scope", "service::user.auth.xboxlive.com::MBI_SSL"),
            ])
            .send()
            .await?
    } else {
        let cid = resolve_client_id(client_id);
        client
            .post(MS_TOKEN_URL)
            .form(&[
                ("grant_type", "refresh_token"),
                ("client_id", cid),
                ("refresh_token", refresh_token),
                ("scope", "XboxLive.signin offline_access"),
            ])
            .send()
            .await?
    };

    if !resp.status().is_success() {
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to refresh Microsoft token: {}",
            err_body
        )));
    }

    let token_data: MsTokenApiResp = resp.json().await?;
    let next_refresh = token_data
        .refresh_token
        .or_else(|| profile.refresh_token.clone());

    complete_auth_from_ms_tokens(
        &client,
        &token_data.access_token,
        next_refresh,
        Some(profile.id.clone()),
        !is_live_desktop,
        if is_live_desktop {
            Some("live_desktop".to_string())
        } else {
            None
        },
    )
    .await
}

/// Uploads a custom skin PNG to Minecraft Services for a Microsoft account so it also applies in-game.
pub async fn upload_microsoft_skin(
    access_token: &str,
    png_bytes: &[u8],
    variant: &SkinVariant,
) -> AppResult<()> {
    let token = access_token.trim();
    if token.is_empty() || token == "0" {
        return Err(AppError::from("Microsoft access token is missing; please re-login."));
    }
    if png_bytes.len() > 4 * 1024 * 1024 || !png_bytes.starts_with(&PNG_MAGIC) {
        return Err(AppError::from("Invalid PNG bytes for Microsoft skin upload."));
    }

    let variant_str = match variant {
        SkinVariant::Slim => "slim",
        SkinVariant::Classic => "classic",
    };

    let part = reqwest::multipart::Part::bytes(png_bytes.to_vec())
        .file_name("skin.png")
        .mime_str("image/png")
        .map_err(|e| AppError::from(format!("Invalid multipart mime type: {}", e)))?;

    let form = reqwest::multipart::Form::new()
        .text("variant", variant_str)
        .part("file", part);

    let client = build_client()?;
    let resp = client
        .post("https://api.minecraftservices.com/minecraft/profile/skins")
        .bearer_auth(token)
        .multipart(form)
        .send()
        .await?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Minecraft Services skin upload failed (HTTP {}): {}",
            status.as_u16(),
            err_body
        )));
    }

    Ok(())
}

/// Fetches the authenticated player's live skin and owned capes directly from Mojang.
pub async fn fetch_mojang_cosmetics(access_token: &str) -> AppResult<MojangCosmeticsProfile> {
    let token = access_token.trim();
    if token.is_empty() || token == "0" {
        return Err(AppError::from("Microsoft access token is missing; please re-login."));
    }

    let client = build_client()?;
    let resp = client
        .get(MC_PROFILE_URL)
        .bearer_auth(token)
        .send()
        .await?;

    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to load Mojang profile (HTTP {}): {}",
            status.as_u16(),
            err_body
        )));
    }

    let profile: McProfileResponse = resp.json().await?;
    let active_skin = profile
        .skins
        .as_deref()
        .and_then(|skins| {
            skins
                .iter()
                .find(|s| s.state.as_deref() == Some("ACTIVE"))
                .or_else(|| skins.first())
        });

    let skin_url = active_skin.map(|s| normalize_mojang_texture_url(&s.url));
    let skin_variant = match active_skin
        .and_then(|s| s.variant.as_deref())
        .map(|v| v.to_ascii_uppercase())
        .as_deref()
    {
        Some("SLIM") => SkinVariant::Slim,
        _ => SkinVariant::Classic,
    };

    let mut active_cape_id: Option<String> = None;
    let capes: Vec<MojangCapeInfo> = profile
        .capes
        .unwrap_or_default()
        .into_iter()
        .map(|c| {
            let id = c.id.unwrap_or_default();
            let state = c.state.unwrap_or_else(|| "INACTIVE".to_string());
            if state.eq_ignore_ascii_case("ACTIVE") && !id.is_empty() {
                active_cape_id = Some(id.clone());
            }
            MojangCapeInfo {
                id,
                state,
                url: normalize_mojang_texture_url(&c.url),
                alias: c.alias.unwrap_or_else(|| "Cape".to_string()),
            }
        })
        .collect();

    Ok(MojangCosmeticsProfile {
        skin_url,
        skin_variant,
        capes,
        active_cape_id,
    })
}

/// Downloads a skin PNG from any URL (including default skins or Mojang textures) and uploads it to Mojang.
pub async fn apply_microsoft_skin_url(
    access_token: &str,
    skin_url: &str,
    variant: &SkinVariant,
) -> AppResult<Vec<u8>> {
    use futures::StreamExt;
    const MAX_SKIN_BYTES: usize = 4 * 1024 * 1024;
    let validated = crate::services::content::modrinth::validate_modrinth_download_url(skin_url)?;

    let client = reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(30))
        .redirect(reqwest::redirect::Policy::none())
        .build()?;
    let resp = client.get(&validated).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::from(format!(
            "Could not download skin texture (HTTP {})",
            resp.status().as_u16()
        )));
    }
    if resp.content_length().is_some_and(|len| len > MAX_SKIN_BYTES as u64) {
        return Err(AppError::from("Skin file exceeds maximum allowed size (4MB)."));
    }
    let mut bytes = Vec::new();
    let mut stream = resp.bytes_stream();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk?;
        if bytes.len().saturating_add(chunk.len()) > MAX_SKIN_BYTES {
            return Err(AppError::from("Skin file exceeds maximum allowed size (4MB)."));
        }
        bytes.extend_from_slice(&chunk);
    }
    if !bytes.starts_with(&PNG_MAGIC) {
        return Err(AppError::from("Downloaded skin file is not a valid PNG (max 4MB)."));
    }

    upload_microsoft_skin(access_token, &bytes, variant).await?;
    Ok(bytes)
}

/// Resets the authenticated player's active skin on Mojang Services.
pub async fn reset_microsoft_skin(access_token: &str) -> AppResult<()> {
    let token = access_token.trim();
    if token.is_empty() || token == "0" {
        return Err(AppError::from("Microsoft access token is missing; please re-login."));
    }
    let client = build_client()?;
    let resp = client
        .delete("https://api.minecraftservices.com/minecraft/profile/skins/active")
        .bearer_auth(token)
        .send()
        .await?;
    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to reset Mojang skin (HTTP {}): {}",
            status.as_u16(),
            err_body
        )));
    }
    Ok(())
}

/// Equips or hides the authenticated player's Minecraft cape on Mojang Services.
pub async fn set_microsoft_cape(access_token: &str, cape_id: Option<&str>) -> AppResult<()> {
    let token = access_token.trim();
    if token.is_empty() || token == "0" {
        return Err(AppError::from("Microsoft access token is missing; please re-login."));
    }
    let client = build_client()?;
    let endpoint = "https://api.minecraftservices.com/minecraft/profile/capes/active";
    let resp = match cape_id.map(str::trim).filter(|s| !s.is_empty()) {
        Some(id) => {
            client
                .put(endpoint)
                .bearer_auth(token)
                .json(&serde_json::json!({ "capeId": id }))
                .send()
                .await?
        }
        None => client.delete(endpoint).bearer_auth(token).send().await?,
    };
    if !resp.status().is_success() {
        let status = resp.status();
        let err_body = resp.text().await.unwrap_or_default();
        return Err(AppError::from(format!(
            "Failed to update Mojang cape (HTTP {}): {}",
            status.as_u16(),
            err_body
        )));
    }
    Ok(())
}

/// Looks up a player's current Mojang skin URL and arm variant by Minecraft username.
pub async fn lookup_mojang_skin_by_username(username: &str) -> AppResult<MojangSkinLookupResult> {
    use base64::Engine as _;
    let clean = username.trim();
    if clean.is_empty() || clean.len() > 24 || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return Err(AppError::from("Invalid Minecraft username."));
    }

    let client = build_client()?;
    let profile_resp = client
        .get(format!(
            "https://api.mojang.com/users/profiles/minecraft/{}",
            clean
        ))
        .send()
        .await?;
    if !profile_resp.status().is_success() {
        return Err(AppError::from(format!("Player '{}' not found on Mojang.", clean)));
    }
    let profile_json: serde_json::Value = profile_resp.json().await?;
    let uuid_raw = profile_json
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::from("Mojang profile missing UUID."))?;
    let actual_name = profile_json
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(clean)
        .to_string();

    let sess_resp = client
        .get(format!(
            "https://sessionserver.mojang.com/session/minecraft/profile/{}",
            uuid_raw
        ))
        .send()
        .await?;
    if !sess_resp.status().is_success() {
        return Err(AppError::from("Could not fetch skin properties from Mojang session server."));
    }
    let sess_json: serde_json::Value = sess_resp.json().await?;
    let b64 = sess_json
        .get("properties")
        .and_then(|v| v.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|p| p.get("name").and_then(|n| n.as_str()) == Some("textures"))
        })
        .and_then(|p| p.get("value").and_then(|v| v.as_str()))
        .ok_or_else(|| AppError::from("No texture property found for this player."))?;

    let decoded_bytes = base64::engine::general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| AppError::from(format!("Invalid texture base64: {}", e)))?;
    let decoded: serde_json::Value = serde_json::from_slice(&decoded_bytes)?;
    let skin_obj = decoded
        .get("textures")
        .and_then(|t| t.get("SKIN"))
        .ok_or_else(|| AppError::from("Player does not have a custom skin texture."))?;

    let raw_url = skin_obj
        .get("url")
        .and_then(|u| u.as_str())
        .ok_or_else(|| AppError::from("Skin texture URL missing."))?;
    let is_slim = skin_obj
        .get("metadata")
        .and_then(|m| m.get("model"))
        .and_then(|m| m.as_str())
        .map(|s| s.eq_ignore_ascii_case("slim"))
        .unwrap_or(false);

    Ok(MojangSkinLookupResult {
        username: actual_name,
        uuid: format_hyphenated_uuid(uuid_raw),
        skin_url: normalize_mojang_texture_url(raw_url),
        variant: if is_slim {
            SkinVariant::Slim
        } else {
            SkinVariant::Classic
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_normalize_mojang_texture_url_upgrades_http_to_https() {
        assert_eq!(
            normalize_mojang_texture_url("http://textures.minecraft.net/texture/abc123"),
            "https://textures.minecraft.net/texture/abc123"
        );
        assert_eq!(
            normalize_mojang_texture_url("https://textures.minecraft.net/texture/abc123"),
            "https://textures.minecraft.net/texture/abc123"
        );
        assert_eq!(
            normalize_mojang_texture_url("data:image/png;base64,AAA"),
            "data:image/png;base64,AAA"
        );
    }

    #[test]
    fn test_parse_live_desktop_callback() {
        assert_eq!(
            parse_live_desktop_callback(
                "https://login.live.com/oauth20_desktop.srf?code=M.C512_BAY.2.U.abc123&lc=1033"
            ),
            Some(Ok("M.C512_BAY.2.U.abc123".to_string()))
        );
        assert_eq!(
            parse_live_desktop_callback(
                "https://login.live.com/oauth20_desktop.srf?error=access_denied&error_description=User%20canceled"
            ),
            Some(Err("User canceled".to_string()))
        );
        assert_eq!(
            parse_live_desktop_callback("https://login.live.com/oauth20_authorize.srf?foo=bar"),
            None
        );
    }
}
