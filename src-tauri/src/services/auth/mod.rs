pub mod microsoft;

use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine as _};

use crate::error::{AppError, AppResult};
use crate::models::account::SkinVariant;
use crate::services::downloader::shared_http_client;

pub use microsoft::{
    poll_and_complete_microsoft_auth, refresh_microsoft_account, request_device_code,
};

const PNG_MAGIC: [u8; 8] = [0x89, b'P', b'N', b'G', 0x0D, 0x0A, 0x1A, 0x0A];

pub fn normalize_uuid(raw: &str) -> String {
    raw.trim()
        .chars()
        .filter(|c| c.is_ascii_hexdigit())
        .collect::<String>()
        .to_ascii_lowercase()
}

pub fn save_custom_skin_base64(
    data_root: &Path,
    uuid: &str,
    png_base64: &str,
    is_cape: bool,
) -> AppResult<String> {
    let norm = normalize_uuid(uuid);
    if norm.is_empty() {
        return Err(AppError::from("Invalid account UUID"));
    }
    let payload = if let Some(idx) = png_base64.find("base64,") {
        &png_base64[idx + 7..]
    } else {
        png_base64
    };
    let compact: String = payload.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD
        .decode(compact)
        .map_err(|e| AppError::from(format!("Invalid PNG base64: {}", e)))?;
    if !bytes.starts_with(&PNG_MAGIC) {
        return Err(AppError::from("Uploaded file is not a valid PNG image"));
    }
    if bytes.len() > 4 * 1024 * 1024 {
        return Err(AppError::from("PNG image exceeds 4 MB limit"));
    }

    let skins_dir = data_root.join("shared").join("skins");
    std::fs::create_dir_all(&skins_dir)?;
    let filename = if is_cape {
        format!("{}_cape.png", norm)
    } else {
        format!("{}.png", norm)
    };
    std::fs::write(skins_dir.join(filename), &bytes)?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(&bytes)))
}

pub async fn clone_skin_from_mojang_username(
    username: &str,
) -> AppResult<(Option<String>, Option<String>, SkinVariant)> {
    let clean = username.trim();
    if clean.is_empty()
        || clean.len() > 16
        || !clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return Err(AppError::from("Invalid Mojang username"));
    }

    let client = shared_http_client();
    let profile_url = format!("https://api.mojang.com/users/profiles/minecraft/{}", clean);
    let resp = client.get(&profile_url).send().await?;
    if !resp.status().is_success() {
        return Err(AppError::from(format!("Mojang user '{}' not found", clean)));
    }
    let profile_json: serde_json::Value = resp.json().await?;
    let id = profile_json
        .get("id")
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::from("Mojang profile missing UUID"))?;

    let session_url = format!("https://sessionserver.mojang.com/session/minecraft/profile/{}", id);
    let sresp = client.get(&session_url).send().await?.error_for_status()?;
    let sjson: serde_json::Value = sresp.json().await?;
    let tex_b64 = sjson
        .get("properties")
        .and_then(|p| p.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|prop| prop.get("name").and_then(|n| n.as_str()) == Some("textures"))
        })
        .and_then(|prop| prop.get("value"))
        .and_then(|v| v.as_str())
        .ok_or_else(|| AppError::from("Mojang profile has no textures property"))?;

    let decoded = STANDARD
        .decode(tex_b64)
        .map_err(|e| AppError::from(format!("Invalid textures base64: {}", e)))?;
    let tex_val: serde_json::Value = serde_json::from_slice(&decoded)?;
    let textures = tex_val.get("textures");

    let mut variant = SkinVariant::Classic;
    let mut skin_data_url = None;
    if let Some(skin_obj) = textures.and_then(|t| t.get("SKIN")) {
        if skin_obj
            .get("metadata")
            .and_then(|m| m.get("model"))
            .and_then(|v| v.as_str())
            == Some("slim")
        {
            variant = SkinVariant::Slim;
        }
        if let Some(raw_url) = skin_obj.get("url").and_then(|v| v.as_str()) {
            let safe_url = microsoft::normalize_mojang_texture_url(raw_url);
            if let Ok(r) = client.get(&safe_url).send().await {
                if let Ok(bytes) = r.bytes().await {
                    if bytes.starts_with(&PNG_MAGIC) {
                        skin_data_url = Some(format!(
                            "data:image/png;base64,{}",
                            STANDARD.encode(&bytes)
                        ));
                    }
                }
            }
        }
    }

    let mut cape_data_url = None;
    if let Some(cape_url) = textures
        .and_then(|t| t.get("CAPE"))
        .and_then(|c| c.get("url"))
        .and_then(|v| v.as_str())
    {
        let safe_url = microsoft::normalize_mojang_texture_url(cape_url);
        if let Ok(r) = client.get(&safe_url).send().await {
            if let Ok(bytes) = r.bytes().await {
                if bytes.starts_with(&PNG_MAGIC) {
                    cape_data_url = Some(format!(
                        "data:image/png;base64,{}",
                        STANDARD.encode(&bytes)
                    ));
                }
            }
        }
    }

    Ok((skin_data_url, cape_data_url, variant))
}
