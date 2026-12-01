use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::codecs::png::PngEncoder;
use image::{ExtendedColorType, ImageEncoder};
use rsa::pkcs8::{EncodePublicKey, LineEnding};
use rsa::{Pkcs1v15Sign, RsaPrivateKey, RsaPublicKey};
use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use tiny_http::{Header, Method, Response, Server, StatusCode};

use crate::error::{AppError, AppResult};
use crate::models::account::{AccountProfile, SkinVariant};
use crate::services::auth::offline::{generate_offline_uuid, normalize_uuid};

/// Handle returned after starting the local Yggdrasil Skin & Session Server.
#[derive(Debug, Clone)]
pub struct LocalSkinServerHandle {
    pub port: u16,
}

/// ASN.1 DER DigestInfo prefix for SHA-1 used in EMSA-PKCS1-v1_5 (`SHA1withRSA`).
const SHA1_DIGEST_INFO_PREFIX: [u8; 15] = [
    0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2b, 0x0e, 0x03, 0x02, 0x1a, 0x05, 0x00, 0x04, 0x14,
];

const PNG_MAGIC: [u8; 8] = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

#[derive(Deserialize)]
struct MojangProfileLookup {
    id: String,
    #[allow(dead_code)]
    name: String,
}

#[derive(Deserialize)]
struct MojangSessionProperty {
    name: String,
    value: String,
}

#[derive(Deserialize)]
struct MojangSessionProfile {
    properties: Option<Vec<MojangSessionProperty>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct YggdrasilPropertyOut {
    name: String,
    value: String,
    signature: String,
}

#[derive(Serialize)]
struct YggdrasilProfileOut {
    id: String,
    name: String,
    properties: Vec<YggdrasilPropertyOut>,
}

struct SkinServerContext {
    data_root: PathBuf,
    port: u16,
    private_key: RsaPrivateKey,
    public_key_pem: String,
    accounts: Option<Arc<Mutex<Vec<AccountProfile>>>>,
}

fn is_allowed_cors_origin(origin: &str) -> bool {
    let trimmed = origin.trim().to_ascii_lowercase();
    trimmed.starts_with("http://localhost:")
        || trimmed == "http://localhost"
        || trimmed.starts_with("http://127.0.0.1:")
        || trimmed == "http://127.0.0.1"
        || trimmed == "tauri://localhost"
        || trimmed == "https://tauri.localhost"
        || trimmed == "http://tauri.localhost"
}

fn request_origin(request: &tiny_http::Request) -> Option<String> {
    request
        .headers()
        .iter()
        .find(|h| h.field.equiv("Origin"))
        .map(|h| h.value.as_str().to_string())
}

fn cors_headers(content_type: Option<&str>, origin: Option<&str>) -> Vec<Header> {
    let mut headers = Vec::new();
    if let Some(ct) = content_type {
        if let Ok(h) = Header::from_bytes(&b"Content-Type"[..], ct.as_bytes()) {
            headers.push(h);
        }
    }
    if let Some(orig) = origin.filter(|o| is_allowed_cors_origin(o)) {
        if let Ok(h) = Header::from_bytes(&b"Access-Control-Allow-Origin"[..], orig.trim().as_bytes()) {
            headers.push(h);
        }
        if let Ok(h) = Header::from_bytes(&b"Vary"[..], &b"Origin"[..]) {
            headers.push(h);
        }
    }
    if let Ok(h) = Header::from_bytes(
        &b"Access-Control-Allow-Methods"[..],
        &b"GET, POST, OPTIONS"[..],
    ) {
        headers.push(h);
    }
    if let Ok(h) = Header::from_bytes(
        &b"Access-Control-Allow-Headers"[..],
        &b"Content-Type, Authorization"[..],
    ) {
        headers.push(h);
    }
    headers
}

fn respond_bytes(
    request: tiny_http::Request,
    status: u16,
    content_type: &str,
    body: Vec<u8>,
) {
    let orig = request_origin(&request);
    let mut resp = Response::from_data(body).with_status_code(StatusCode(status));
    for h in cors_headers(Some(content_type), orig.as_deref()) {
        resp.add_header(h);
    }
    let _ = request.respond(resp);
}

fn respond_empty(request: tiny_http::Request, status: u16) {
    let orig = request_origin(&request);
    let mut resp = Response::empty(StatusCode(status));
    for h in cors_headers(None, orig.as_deref()) {
        resp.add_header(h);
    }
    let _ = request.respond(resp);
}

/// Computes SHA1withRSA PKCS#1 v1.5 signature over `data` and encodes it as standard Base64.
fn sign_sha1_rsa_base64(private_key: &RsaPrivateKey, data: &[u8]) -> AppResult<String> {
    let sha1_hash = Sha1::digest(data);
    let scheme = Pkcs1v15Sign {
        hash_len: Some(20),
        prefix: Box::new(SHA1_DIGEST_INFO_PREFIX),
    };

    let sig = private_key
        .sign(scheme, &sha1_hash)
        .map_err(|e| AppError::from(format!("RSA signing failed: {}", e)))?;
    Ok(STANDARD.encode(&sig))
}

/// Builds the base64-encoded Yggdrasil `textures` property payload.
pub fn build_textures_payload_base64(
    profile_id_nodash: &str,
    profile_name: &str,
    skin_url: Option<&str>,
    cape_url: Option<&str>,
    skin_variant: &SkinVariant,
) -> AppResult<String> {
    let mut textures_map = serde_json::Map::new();

    if let Some(url) = skin_url {
        let mut skin_obj = serde_json::Map::new();
        skin_obj.insert("url".to_string(), serde_json::Value::String(url.to_string()));
        if *skin_variant == SkinVariant::Slim {
            skin_obj.insert(
                "metadata".to_string(),
                serde_json::json!({ "model": "slim" }),
            );
        }
        textures_map.insert("SKIN".to_string(), serde_json::Value::Object(skin_obj));
    }

    if let Some(url) = cape_url {
        textures_map.insert(
            "CAPE".to_string(),
            serde_json::json!({ "url": url }),
        );
    }

    let payload = serde_json::json!({
        "timestamp": chrono::Utc::now().timestamp_millis(),
        "profileId": profile_id_nodash,
        "profileName": profile_name,
        "signatureRequired": true,
        "textures": serde_json::Value::Object(textures_map),
    });

    let json_str = serde_json::to_string(&payload)?;
    Ok(STANDARD.encode(json_str.as_bytes()))
}

fn load_accounts_from_disk(data_root: &Path) -> Vec<AccountProfile> {
    let accounts_path = data_root.join("accounts.json");
    let Ok(raw) = std::fs::read_to_string(accounts_path) else {
        return Vec::new();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) else {
        return Vec::new();
    };

    match val {
        serde_json::Value::Object(map) => map
            .get("accounts")
            .and_then(|v| serde_json::from_value::<Vec<AccountProfile>>(v.clone()).ok())
            .unwrap_or_default(),
        arr @ serde_json::Value::Array(_) => {
            serde_json::from_value::<Vec<AccountProfile>>(arr).unwrap_or_default()
        }
        _ => Vec::new(),
    }
}

fn find_account_by_uuid(
    data_root: &Path,
    accounts_cache: Option<&Arc<Mutex<Vec<AccountProfile>>>>,
    uuid_nodash: &str,
) -> Option<AccountProfile> {
    if let Some(cache) = accounts_cache {
        return cache
            .lock()
            .unwrap()
            .iter()
            .find(|a| normalize_uuid(&a.uuid) == uuid_nodash)
            .cloned();
    }
    load_accounts_from_disk(data_root)
        .into_iter()
        .find(|a| normalize_uuid(&a.uuid) == uuid_nodash)
}

fn find_account_by_username(
    data_root: &Path,
    accounts_cache: Option<&Arc<Mutex<Vec<AccountProfile>>>>,
    username: &str,
) -> Option<AccountProfile> {
    if let Some(cache) = accounts_cache {
        return cache
            .lock()
            .unwrap()
            .iter()
            .find(|a| a.username.eq_ignore_ascii_case(username))
            .cloned();
    }
    load_accounts_from_disk(data_root)
        .into_iter()
        .find(|a| a.username.eq_ignore_ascii_case(username))
}

fn skins_dir(data_root: &Path) -> PathBuf {
    data_root.join("shared").join("skins")
}

fn has_cape_for_uuid(data_root: &Path, uuid_nodash: &str, account: Option<&AccountProfile>) -> bool {
    let cape_file = skins_dir(data_root).join(format!("{}_cape.png", uuid_nodash));
    if cape_file.is_file() {
        return true;
    }
    account
        .and_then(|a| a.cape_url.as_deref())
        .is_some_and(|u| !u.trim().is_empty())
}

fn strip_hash_suffix(id: &str) -> &str {
    if let Some((prefix, suffix)) = id.rsplit_once('_') {
        if suffix.len() == 8 && suffix.bytes().all(|b| b.is_ascii_hexdigit()) {
            return prefix;
        }
    }
    id
}

fn short_sha1_hex(bytes: &[u8]) -> String {
    let digest = Sha1::digest(bytes);
    hex::encode(&digest[..4])
}

fn build_signed_profile_json(
    ctx: &SkinServerContext,
    uuid_nodash: &str,
    username: &str,
    skin_variant: &SkinVariant,
    include_cape: bool,
) -> AppResult<Vec<u8>> {
    let skin_bytes = resolve_texture_bytes_with_cache(&ctx.data_root, ctx.accounts.as_ref(), uuid_nodash);
    let skin_hash = short_sha1_hex(&skin_bytes);
    let skin_url = format!(
        "http://127.0.0.1:{}/textures/{}_{}",
        ctx.port, uuid_nodash, skin_hash
    );
    let cape_url_owned = if include_cape {
        let cape_id = format!("{}_cape", uuid_nodash);
        let cape_bytes =
            resolve_texture_bytes_with_cache(&ctx.data_root, ctx.accounts.as_ref(), &cape_id);
        let cape_hash = short_sha1_hex(&cape_bytes);
        Some(format!(
            "http://127.0.0.1:{}/textures/{}_cape_{}",
            ctx.port, uuid_nodash, cape_hash
        ))
    } else {
        None
    };

    let textures_b64 = build_textures_payload_base64(
        uuid_nodash,
        username,
        Some(&skin_url),
        cape_url_owned.as_deref(),
        skin_variant,
    )?;

    let signature = sign_sha1_rsa_base64(&ctx.private_key, textures_b64.as_bytes())?;

    let profile = YggdrasilProfileOut {
        id: uuid_nodash.to_string(),
        name: username.to_string(),
        properties: vec![YggdrasilPropertyOut {
            name: "textures".to_string(),
            value: textures_b64,
            signature,
        }],
    };

    Ok(serde_json::to_vec(&profile)?)
}

fn parse_query_params(query: &str) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            map.insert(k.to_string(), url_decode_simple(v));
        }
    }
    map
}

fn url_decode_simple(s: &str) -> String {
    let replaced = s.replace('+', " ");
    let bytes = replaced.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex_str) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(b) = u8::from_str_radix(hex_str, 16) {
                    out.push(b);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Generates a valid 64x64 RGBA PNG default Steve-inspired skin fallback in pure Rust
/// with authentic per-pixel Minecraft 1.8+ UV detailing across all 6 faces of every limb.
pub fn generate_fallback_skin_png() -> Vec<u8> {
    const W: usize = 64;
    const H: usize = 64;
    let mut pixels = vec![0u8; W * H * 4];

    fn set_px(pixels: &mut [u8], x: usize, y: usize, rgba: [u8; 4]) {
        if x < W && y < H {
            let idx = (y * W + x) * 4;
            pixels[idx..idx + 4].copy_from_slice(&rgba);
        }
    }

    fn fill_rect(pixels: &mut [u8], x0: usize, y0: usize, w: usize, h: usize, rgba: [u8; 4]) {
        for y in y0..(y0 + h).min(H) {
            for x in x0..(x0 + w).min(W) {
                set_px(pixels, x, y, rgba);
            }
        }
    }

    fn paint_box_noise(
        pixels: &mut [u8],
        u: usize,
        v: usize,
        w: usize,
        h: usize,
        d: usize,
        palette: &[[u8; 4]],
        seed: usize,
    ) {
        let faces = [
            (u + d, v, w, d),
            (u + w + d, v, w, d),
            (u, v + d, d, h),
            (u + d, v + d, w, h),
            (u + w + d, v + d, d, h),
            (u + w + d * 2, v + d, w, h),
        ];
        for (fx, fy, fw, fh) in faces {
            for yy in 0..fh {
                for xx in 0..fw {
                    let hash = ((fx + xx) * 73 + (fy + yy) * 139 + seed * 31) & 0xff;
                    set_px(pixels, fx + xx, fy + yy, palette[hash % palette.len()]);
                }
            }
        }
    }

    let skin_palette = [
        [224, 172, 132, 255],
        [219, 164, 123, 255],
        [213, 156, 114, 255],
        [229, 180, 142, 255],
    ];
    let skin_shadow = [190, 130, 90, 255];
    let hair_palette = [
        [59, 36, 22, 255],
        [70, 44, 28, 255],
        [49, 29, 17, 255],
        [78, 50, 32, 255],
    ];
    let shirt_palette = [
        [21, 164, 182, 255],
        [19, 153, 170, 255],
        [25, 178, 197, 255],
        [17, 142, 158, 255],
    ];
    let shirt_dark = [13, 113, 126, 255];
    let shirt_light = [44, 196, 214, 255];
    let pants_palette = [
        [46, 57, 146, 255],
        [40, 51, 132, 255],
        [52, 65, 162, 255],
        [35, 44, 117, 255],
    ];
    let boot_palette = [
        [84, 87, 100, 255],
        [75, 78, 90, 255],
        [94, 97, 112, 255],
    ];
    let boot_sole = [53, 55, 64, 255];

    // 1. Head (u=0, v=0, 8x8x8)
    paint_box_noise(&mut pixels, 0, 0, 8, 8, 8, &skin_palette, 1);
    for y in 0..8 {
        for x in 0..8 {
            set_px(&mut pixels, 8 + x, y, hair_palette[(x * 3 + y * 5) % hair_palette.len()]);
            set_px(&mut pixels, 24 + x, 8 + y, hair_palette[(x * 7 + y * 2) % hair_palette.len()]);
        }
    }
    for x in 0..8 {
        let hair_depth = if x < 5 { 4 } else if x < 7 { 3 } else { 2 };
        for y in 0..hair_depth {
            set_px(&mut pixels, x, 8 + y, hair_palette[(x + y) % hair_palette.len()]);
            set_px(&mut pixels, 23 - x, 8 + y, hair_palette[(x + y + 1) % hair_palette.len()]);
        }
    }
    set_px(&mut pixels, 6, 11, hair_palette[0]);
    set_px(&mut pixels, 7, 11, hair_palette[0]);
    set_px(&mut pixels, 16, 11, hair_palette[0]);
    set_px(&mut pixels, 17, 11, hair_palette[0]);

    // Front face (8..15, 8..15)
    fill_rect(&mut pixels, 8, 8, 8, 2, hair_palette[0]);
    set_px(&mut pixels, 8, 10, hair_palette[1]);
    set_px(&mut pixels, 15, 10, hair_palette[1]);
    fill_rect(&mut pixels, 9, 11, 2, 1, [74, 47, 29, 255]);
    fill_rect(&mut pixels, 13, 11, 2, 1, [74, 47, 29, 255]);
    set_px(&mut pixels, 9, 12, [255, 255, 255, 255]);
    set_px(&mut pixels, 10, 12, [60, 94, 196, 255]);
    set_px(&mut pixels, 13, 12, [60, 94, 196, 255]);
    set_px(&mut pixels, 14, 12, [255, 255, 255, 255]);
    set_px(&mut pixels, 11, 13, [186, 125, 89, 255]);
    set_px(&mut pixels, 12, 13, [174, 113, 78, 255]);
    set_px(&mut pixels, 10, 14, [91, 52, 33, 255]);
    set_px(&mut pixels, 11, 14, [158, 92, 66, 255]);
    set_px(&mut pixels, 12, 14, [158, 92, 66, 255]);
    set_px(&mut pixels, 13, 14, [91, 52, 33, 255]);
    fill_rect(&mut pixels, 10, 15, 4, 1, [75, 43, 27, 255]);

    // 2. Torso (u=16, v=16, 8x12x4)
    paint_box_noise(&mut pixels, 16, 16, 8, 12, 4, &shirt_palette, 3);
    fill_rect(&mut pixels, 22, 20, 4, 1, [217, 161, 120, 255]);
    fill_rect(&mut pixels, 23, 21, 2, 1, [201, 143, 103, 255]);
    set_px(&mut pixels, 21, 20, shirt_dark);
    set_px(&mut pixels, 26, 20, shirt_dark);
    set_px(&mut pixels, 22, 21, shirt_dark);
    set_px(&mut pixels, 25, 21, shirt_dark);
    set_px(&mut pixels, 21, 23, shirt_light);
    set_px(&mut pixels, 22, 24, shirt_light);
    fill_rect(&mut pixels, 20, 30, 8, 1, shirt_dark);
    fill_rect(&mut pixels, 20, 31, 8, 1, [43, 53, 136, 255]);
    fill_rect(&mut pixels, 32, 31, 8, 1, [43, 53, 136, 255]);

    // 3. Arms (Right Arm u=40, v=16; Left Arm u=32, v=48, 4x12x4)
    for (u, v, seed) in [(40usize, 16usize, 4usize), (32usize, 48usize, 5usize)] {
        paint_box_noise(&mut pixels, u, v, 4, 12, 4, &skin_palette, seed);
        let sleeve_faces = [
            (u + 4, v, 4, 4),
            (u, v + 4, 4, 4),
            (u + 4, v + 4, 4, 4),
            (u + 8, v + 4, 4, 4),
            (u + 12, v + 4, 4, 4),
        ];
        for (fx, fy, fw, fh) in sleeve_faces {
            for yy in 0..fh {
                for xx in 0..fw {
                    let color = if fy != v && yy == fh - 1 {
                        shirt_dark
                    } else {
                        shirt_palette[(fx + xx + yy) % shirt_palette.len()]
                    };
                    set_px(&mut pixels, fx + xx, fy + yy, color);
                }
            }
        }
        for (fx, fy, fw) in [
            (u, v + 4, 4),
            (u + 4, v + 4, 4),
            (u + 8, v + 4, 4),
            (u + 12, v + 4, 4),
        ] {
            fill_rect(&mut pixels, fx, fy + 10, fw, 1, skin_shadow);
        }
    }

    // 4. Legs (Right Leg u=0, v=16; Left Leg u=16, v=48, 4x12x4)
    for (u, v, seed) in [(0usize, 16usize, 6usize), (16usize, 48usize, 7usize)] {
        paint_box_noise(&mut pixels, u, v, 4, 12, 4, &pants_palette, seed);
        for (fx, fy, fw) in [
            (u, v + 4, 4),
            (u + 4, v + 4, 4),
            (u + 8, v + 4, 4),
            (u + 12, v + 4, 4),
        ] {
            set_px(&mut pixels, fx + 1, fy + 4, [61, 76, 181, 255]);
            set_px(&mut pixels, fx + 2, fy + 7, [34, 42, 110, 255]);
            for yy in 9..=10 {
                for xx in 0..fw {
                    set_px(&mut pixels, fx + xx, fy + yy, boot_palette[(xx + yy) % boot_palette.len()]);
                }
            }
            fill_rect(&mut pixels, fx, fy + 11, fw, 1, boot_sole);
        }
        fill_rect(&mut pixels, u + 8, v, 4, 4, boot_sole);
    }

    let mut png = Vec::with_capacity(4096);
    let _ = PngEncoder::new(&mut png).write_image(
        &pixels,
        W as u32,
        H as u32,
        ExtendedColorType::Rgba8,
    );
    png
}

fn decode_data_url_or_b64_png(input: &str) -> Option<Vec<u8>> {
    let cleaned = if let Some(idx) = input.find("base64,") {
        &input[idx + 7..]
    } else {
        input
    };
    let compact: String = cleaned.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD.decode(compact).ok()?;
    if bytes.starts_with(&PNG_MAGIC) {
        Some(bytes)
    } else {
        None
    }
}

fn resolve_texture_bytes_with_cache(
    data_root: &Path,
    accounts_cache: Option<&Arc<Mutex<Vec<AccountProfile>>>>,
    texture_id: &str,
) -> Vec<u8> {
    let stripped = texture_id.strip_suffix(".png").unwrap_or(texture_id);
    let base_id = strip_hash_suffix(stripped);
    let safe_id: String = base_id
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();

    if !safe_id.is_empty() {
        let candidate = skins_dir(data_root).join(format!("{}.png", safe_id));
        if let Ok(bytes) = std::fs::read(&candidate) {
            if bytes.starts_with(&PNG_MAGIC) {
                return bytes;
            }
        }

        // Check if accounts store an inline data URL or file path for this account UUID.
        let is_cape = safe_id.ends_with("_cape");
        let lookup_uuid = safe_id.strip_suffix("_cape").unwrap_or(&safe_id);
        if let Some(acc) = find_account_by_uuid(data_root, accounts_cache, lookup_uuid) {
            let source = if is_cape { acc.cape_url } else { acc.skin_url };
            if let Some(src) = source {
                if src.starts_with("data:") {
                    if let Some(bytes) = decode_data_url_or_b64_png(&src) {
                        return bytes;
                    }
                } else {
                    let sdir = skins_dir(data_root);
                    let as_path = PathBuf::from(&src);
                    if let (Ok(canon_dir), Ok(canon_file)) =
                        (std::fs::canonicalize(&sdir), std::fs::canonicalize(&as_path))
                    {
                        if canon_file.starts_with(&canon_dir) && canon_file.is_file() {
                            if let Ok(bytes) = std::fs::read(&canon_file) {
                                if bytes.starts_with(&PNG_MAGIC) {
                                    return bytes;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    generate_fallback_skin_png()
}

#[cfg(test)]
fn resolve_texture_bytes(data_root: &Path, texture_id: &str) -> Vec<u8> {
    resolve_texture_bytes_with_cache(data_root, None, texture_id)
}

fn handle_request(ctx: &SkinServerContext, mut request: tiny_http::Request) {
    if *request.method() == Method::Options {
        respond_empty(request, 204);
        return;
    }

    let full_url = request.url().to_string();
    let (raw_path, query) = full_url.split_once('?').unwrap_or((&full_url, ""));
    let path = if raw_path.len() > 1 {
        raw_path.trim_end_matches('/')
    } else {
        raw_path
    };

    // 1. GET / -> Authlib-Injector server metadata
    if *request.method() == Method::Get && path == "/" {
        let meta = serde_json::json!({
            "meta": {
                "serverName": "MC Launcher Local Skin Server",
                "implementationName": "mclauncher-yggdrasil",
                "implementationVersion": "1.0.0",
                "feature": {
                    "non_email_login": true
                }
            },
            "skinDomains": ["127.0.0.1", "localhost", ".minecraft.net", ".mojang.com"],
            "signaturePublickey": ctx.public_key_pem
        });
        let body = serde_json::to_vec(&meta).unwrap_or_default();
        respond_bytes(request, 200, "application/json", body);
        return;
    }

    // 2. POST /sessionserver/session/minecraft/join -> 204 No Content
    if *request.method() == Method::Post && path == "/sessionserver/session/minecraft/join" {
        let mut sink = Vec::new();
        let _ = request.as_reader().take(64 * 1024).read_to_end(&mut sink);
        respond_empty(request, 204);
        return;
    }

    // 3. GET /sessionserver/session/minecraft/hasJoined
    if *request.method() == Method::Get && path == "/sessionserver/session/minecraft/hasJoined" {
        let params = parse_query_params(query);
        let username: String = params
            .get("username")
            .map(|u| {
                u.trim()
                    .chars()
                    .filter(|c| !c.is_control())
                    .take(64)
                    .collect::<String>()
            })
            .filter(|u| !u.is_empty())
            .unwrap_or_else(|| "Player".to_string());

        let account = find_account_by_username(&ctx.data_root, ctx.accounts.as_ref(), &username);
        let (uuid_nodash, display_name, skin_variant, include_cape) = match &account {
            Some(acc) => {
                let u = normalize_uuid(&acc.uuid);
                let has_cape = has_cape_for_uuid(&ctx.data_root, &u, Some(acc));
                (u, acc.username.clone(), acc.skin_variant.clone(), has_cape)
            }
            None => {
                let u = normalize_uuid(&generate_offline_uuid(&username));
                let has_cape = has_cape_for_uuid(&ctx.data_root, &u, None);
                (u, username, SkinVariant::Classic, has_cape)
            }
        };

        match build_signed_profile_json(ctx, &uuid_nodash, &display_name, &skin_variant, include_cape)
        {
            Ok(body) => respond_bytes(request, 200, "application/json", body),
            Err(_) => respond_empty(request, 500),
        }
        return;
    }

    // 4. GET /sessionserver/session/minecraft/profile/<uuid>
    if *request.method() == Method::Get {
        if let Some(raw_id) = path.strip_prefix("/sessionserver/session/minecraft/profile/") {
            let uuid_nodash = normalize_uuid(raw_id);
            if uuid_nodash.is_empty() {
                respond_empty(request, 404);
                return;
            }

            let account = find_account_by_uuid(&ctx.data_root, ctx.accounts.as_ref(), &uuid_nodash);
            let (display_name, skin_variant, include_cape) = match &account {
                Some(acc) => (
                    acc.username.clone(),
                    acc.skin_variant.clone(),
                    has_cape_for_uuid(&ctx.data_root, &uuid_nodash, Some(acc)),
                ),
                None => (
                    "Player".to_string(),
                    SkinVariant::Classic,
                    has_cape_for_uuid(&ctx.data_root, &uuid_nodash, None),
                ),
            };

            match build_signed_profile_json(
                ctx,
                &uuid_nodash,
                &display_name,
                &skin_variant,
                include_cape,
            ) {
                Ok(body) => respond_bytes(request, 200, "application/json", body),
                Err(_) => respond_empty(request, 500),
            }
            return;
        }

        // 5. GET /textures/<id>
        if let Some(tex_id) = path.strip_prefix("/textures/") {
            let png_bytes =
                resolve_texture_bytes_with_cache(&ctx.data_root, ctx.accounts.as_ref(), tex_id);
            respond_bytes(request, 200, "image/png", png_bytes);
            return;
        }

        // 6. GET /api/users/profiles/minecraft/<username> & /minecraftservices/minecraft/profile/lookup/name/<username>
        let lookup_name = path
            .strip_prefix("/api/users/profiles/minecraft/")
            .or_else(|| path.strip_prefix("/minecraftservices/minecraft/profile/lookup/name/"));
        if let Some(raw_name) = lookup_name {
            let clean_name: String = url_decode_simple(raw_name)
                .trim()
                .chars()
                .filter(|c| !c.is_control())
                .take(64)
                .collect();
            if clean_name.is_empty() {
                respond_empty(request, 404);
                return;
            }
            let (uuid_nodash, display_name) =
                match find_account_by_username(&ctx.data_root, ctx.accounts.as_ref(), &clean_name)
                {
                    Some(acc) => (normalize_uuid(&acc.uuid), acc.username),
                    None => (normalize_uuid(&generate_offline_uuid(&clean_name)), clean_name),
                };
            let body = serde_json::to_vec(&serde_json::json!({
                "id": uuid_nodash,
                "name": display_name,
            }))
            .unwrap_or_default();
            respond_bytes(request, 200, "application/json", body);
            return;
        }
    }

    // 7. POST /api/profiles/minecraft & /minecraftservices/minecraft/profile/lookup/bulk/byname
    if *request.method() == Method::Post
        && (path == "/api/profiles/minecraft"
            || path == "/minecraftservices/minecraft/profile/lookup/bulk/byname")
    {
        let mut raw_body = Vec::new();
        let _ = request.as_reader().take(64 * 1024).read_to_end(&mut raw_body);
        let names = serde_json::from_slice::<Vec<String>>(&raw_body).unwrap_or_default();
        let mut profiles = Vec::new();
        for raw_name in names.into_iter().take(64) {
            let clean_name: String = raw_name
                .trim()
                .chars()
                .filter(|c| !c.is_control())
                .take(64)
                .collect();
            if clean_name.is_empty() {
                continue;
            }
            let (uuid_nodash, display_name) =
                match find_account_by_username(&ctx.data_root, ctx.accounts.as_ref(), &clean_name)
                {
                    Some(acc) => (normalize_uuid(&acc.uuid), acc.username),
                    None => (normalize_uuid(&generate_offline_uuid(&clean_name)), clean_name),
                };
            profiles.push(serde_json::json!({
                "id": uuid_nodash,
                "name": display_name,
            }));
        }
        let body = serde_json::to_vec(&profiles).unwrap_or_default();
        respond_bytes(request, 200, "application/json", body);
        return;
    }

    respond_empty(request, 404);
}

/// Starts the built-in Local Yggdrasil Skin & Session Server on `127.0.0.1:0` in a background thread.
pub fn start_local_skin_server(data_root: PathBuf) -> AppResult<LocalSkinServerHandle> {
    start_local_skin_server_with_accounts(data_root, None)
}

/// Starts the local skin server backed directly by in-memory `accounts` state (avoids re-reading `accounts.json` per request).
pub fn start_local_skin_server_with_accounts(
    data_root: PathBuf,
    accounts: Option<Arc<Mutex<Vec<AccountProfile>>>>,
) -> AppResult<LocalSkinServerHandle> {
    std::fs::create_dir_all(skins_dir(&data_root))?;

    let mut rng = rand::thread_rng();
    let private_key = RsaPrivateKey::new(&mut rng, 2048)
        .map_err(|e| AppError::from(format!("Failed to generate RSA keypair: {}", e)))?;
    let public_key = RsaPublicKey::from(&private_key);
    let public_key_pem = public_key
        .to_public_key_pem(LineEnding::LF)
        .map_err(|e| AppError::from(format!("Failed to encode RSA public key PEM: {}", e)))?;

    let server = Server::http("127.0.0.1:0")
        .map_err(|e| AppError::from(format!("Failed to bind local skin server: {}", e)))?;

    let port = server
        .server_addr()
        .to_ip()
        .map(|addr| addr.port())
        .ok_or_else(|| AppError::from("Local skin server bound to non-IP address"))?;

    let ctx = Arc::new(SkinServerContext {
        data_root,
        port,
        private_key,
        public_key_pem,
        accounts,
    });

    std::thread::Builder::new()
        .name("local-skin-server".to_string())
        .spawn(move || {
            for request in server.incoming_requests() {
                handle_request(&ctx, request);
            }
        })?;

    Ok(LocalSkinServerHandle { port })
}

/// Decodes a Base64-encoded PNG (raw or `data:image/png;base64,...`) and saves it to
/// `data_root/shared/skins/{norm_uuid}[_cape].png`, returning a `data:image/png;base64,...` URL
/// usable directly in SkinViewer3D and stored on `AccountProfile`.
pub fn save_custom_skin_base64(
    data_root: &Path,
    account_uuid: &str,
    png_base64: &str,
    is_cape: bool,
) -> AppResult<String> {
    let dir = skins_dir(data_root);
    std::fs::create_dir_all(&dir)?;

    let cleaned_b64 = if let Some(idx) = png_base64.find("base64,") {
        &png_base64[idx + 7..]
    } else {
        png_base64
    };
    let compact_b64: String = cleaned_b64.chars().filter(|c| !c.is_whitespace()).collect();
    if compact_b64.len() > 8 * 1024 * 1024 {
        return Err(AppError::from("Uploaded skin/cape exceeds 6 MB PNG safety limit"));
    }
    let bytes = STANDARD
        .decode(&compact_b64)
        .map_err(|e| AppError::from(format!("Invalid base64 PNG data: {}", e)))?;

    if !bytes.starts_with(&PNG_MAGIC)
        || image::load_from_memory_with_format(&bytes, image::ImageFormat::Png).is_err()
    {
        return Err(AppError::from(
            "Uploaded skin/cape file is not a valid PNG image",
        ));
    }

    let norm_uuid = normalize_uuid(account_uuid);
    if norm_uuid.is_empty() {
        return Err(AppError::from("Account UUID cannot be empty"));
    }

    let file_name = if is_cape {
        format!("{}_cape.png", norm_uuid)
    } else {
        format!("{}.png", norm_uuid)
    };
    let dest = dir.join(file_name);
    std::fs::write(&dest, &bytes)?;

    Ok(format!("data:image/png;base64,{}", compact_b64))
}

fn validate_mojang_texture_url(raw: &str) -> Option<String> {
    let parsed = reqwest::Url::parse(raw.trim()).ok()?;
    let host = parsed.host_str()?.to_ascii_lowercase();
    if !matches!(parsed.scheme(), "https" | "http") {
        return None;
    }
    if host != "textures.minecraft.net" && !host.ends_with(".minecraft.net") {
        return None;
    }
    let mut secure = parsed;
    let _ = secure.set_scheme("https");
    Some(secure.to_string())
}

/// Fetches a premium Mojang player's skin, cape, and arm variant by username, caches the PNGs
/// under `data_root/shared/skins/`, and returns `(skin_url, cape_url, skin_variant)`.
pub async fn clone_skin_from_mojang_username(
    data_root: &Path,
    target_username: &str,
) -> AppResult<(Option<String>, Option<String>, SkinVariant)> {
    let clean_name = target_username.trim();
    if clean_name.is_empty()
        || clean_name.len() > 24
        || !clean_name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
    {
        return Err(AppError::from(
            "Mojang username must contain 1-24 letters, digits, or underscores",
        ));
    }

    let client = reqwest::Client::builder()
        .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(20))
        .build()?;

    let lookup_url = format!(
        "https://api.mojang.com/users/profiles/minecraft/{}",
        clean_name
    );
    let lookup_resp = client.get(&lookup_url).send().await?;
    if lookup_resp.status() == reqwest::StatusCode::NOT_FOUND
        || lookup_resp.status() == reqwest::StatusCode::NO_CONTENT
    {
        return Err(AppError::from(format!(
            "Mojang player '{}' not found",
            clean_name
        )));
    }
    let lookup: MojangProfileLookup = lookup_resp.error_for_status()?.json().await?;

    let session_url = format!(
        "https://sessionserver.mojang.com/session/minecraft/profile/{}",
        lookup.id
    );
    let session: MojangSessionProfile = client
        .get(&session_url)
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;

    let props = session.properties.unwrap_or_default();
    let tex_prop = props
        .into_iter()
        .find(|p| p.name == "textures")
        .ok_or_else(|| AppError::from("Mojang profile has no textures property"))?;

    let decoded = STANDARD
        .decode(tex_prop.value.trim())
        .map_err(|e| AppError::from(format!("Failed to decode Mojang textures: {}", e)))?;
    let tex_json: serde_json::Value = serde_json::from_slice(&decoded)?;

    let skin_obj = tex_json.get("textures").and_then(|t| t.get("SKIN"));
    let raw_skin_url = skin_obj
        .and_then(|s| s.get("url"))
        .and_then(|u| u.as_str())
        .and_then(validate_mojang_texture_url);

    let is_slim = skin_obj
        .and_then(|s| s.get("metadata"))
        .and_then(|m| m.get("model"))
        .and_then(|v| v.as_str())
        == Some("slim");
    let variant = if is_slim {
        SkinVariant::Slim
    } else {
        SkinVariant::Classic
    };

    let raw_cape_url = tex_json
        .get("textures")
        .and_then(|t| t.get("CAPE"))
        .and_then(|c| c.get("url"))
        .and_then(|u| u.as_str())
        .and_then(validate_mojang_texture_url);

    let dir = skins_dir(data_root);
    std::fs::create_dir_all(&dir)?;

    let skin_out = match raw_skin_url {
        Some(url) => {
            let bytes = client.get(&url).send().await?.error_for_status()?.bytes().await?;
            if bytes.len() > 4 * 1024 * 1024 || !bytes.starts_with(&PNG_MAGIC) {
                return Err(AppError::from("Downloaded Mojang skin PNG is invalid or too large"));
            }
            let cache_path = dir.join(format!("mojang_{}.png", normalize_uuid(&lookup.id)));
            std::fs::write(&cache_path, &bytes)?;
            Some(format!("data:image/png;base64,{}", STANDARD.encode(&bytes)))
        }
        None => None,
    };

    let cape_out = match raw_cape_url {
        Some(url) => {
            if let Ok(resp) = client.get(&url).send().await {
                if let Ok(ok_resp) = resp.error_for_status() {
                    if let Ok(bytes) = ok_resp.bytes().await {
                        if bytes.len() <= 4 * 1024 * 1024 && bytes.starts_with(&PNG_MAGIC) {
                            let cache_path =
                                dir.join(format!("mojang_{}_cape.png", normalize_uuid(&lookup.id)));
                            let _ = std::fs::write(&cache_path, &bytes);
                            Some(format!("data:image/png;base64,{}", STANDARD.encode(&bytes)))
                        } else {
                            None
                        }
                    } else {
                        None
                    }
                } else {
                    None
                }
            } else {
                None
            }
        }
        None => None,
    };

    Ok((skin_out, cape_out, variant))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_textures_base64_payload_encoding() {
        let b64 = build_textures_payload_base64(
            "8667ba71b85a4004af54457a9734eed7",
            "Steve",
            Some("http://127.0.0.1:25555/textures/8667ba71b85a4004af54457a9734eed7"),
            Some("http://127.0.0.1:25555/textures/8667ba71b85a4004af54457a9734eed7_cape"),
            &SkinVariant::Slim,
        )
        .expect("textures payload encoding should succeed");

        let decoded_bytes = STANDARD.decode(&b64).expect("payload must be valid base64");
        let parsed: serde_json::Value =
            serde_json::from_slice(&decoded_bytes).expect("payload must be valid JSON");

        assert_eq!(
            parsed["profileId"].as_str(),
            Some("8667ba71b85a4004af54457a9734eed7")
        );
        assert_eq!(parsed["profileName"].as_str(), Some("Steve"));
        assert_eq!(parsed["signatureRequired"].as_bool(), Some(true));
        assert_eq!(
            parsed["textures"]["SKIN"]["url"].as_str(),
            Some("http://127.0.0.1:25555/textures/8667ba71b85a4004af54457a9734eed7")
        );
        assert_eq!(
            parsed["textures"]["SKIN"]["metadata"]["model"].as_str(),
            Some("slim")
        );
        assert_eq!(
            parsed["textures"]["CAPE"]["url"].as_str(),
            Some("http://127.0.0.1:25555/textures/8667ba71b85a4004af54457a9734eed7_cape")
        );

        // Verify Classic omits slim metadata and omits CAPE when None.
        let classic_b64 = build_textures_payload_base64(
            "abcdef0123456789abcdef0123456789",
            "Alex",
            Some("http://127.0.0.1:25555/textures/abcdef0123456789abcdef0123456789"),
            None,
            &SkinVariant::Classic,
        )
        .expect("classic payload encoding should succeed");
        let classic_json: serde_json::Value =
            serde_json::from_slice(&STANDARD.decode(&classic_b64).unwrap()).unwrap();
        assert!(classic_json["textures"]["SKIN"].get("metadata").is_none());
        assert!(classic_json["textures"].get("CAPE").is_none());
    }

    #[test]
    fn test_fallback_skin_png_is_valid_64x64() {
        let png = generate_fallback_skin_png();
        assert!(png.starts_with(&PNG_MAGIC));
        assert_eq!(&png[12..16], b"IHDR");
        let width = u32::from_be_bytes([png[16], png[17], png[18], png[19]]);
        let height = u32::from_be_bytes([png[20], png[21], png[22], png[23]]);
        assert_eq!(width, 64);
        assert_eq!(height, 64);
        assert!(png.ends_with(b"IEND\xAE\x42\x60\x82"));
    }

    #[test]
    fn test_save_custom_skin_base64_and_sign() {
        let png = generate_fallback_skin_png();
        let b64 = STANDARD.encode(&png);
        let temp_dir = std::env::temp_dir().join(format!(
            "mc_launcher_skin_test_{}",
            uuid::Uuid::new_v4().simple()
        ));

        let saved_url = save_custom_skin_base64(
            &temp_dir,
            "8667ba71-b85a-4004-af54-457a9734eed7",
            &format!("data:image/png;base64,{}", b64),
            false,
        )
        .expect("saving custom skin PNG should succeed");

        assert!(saved_url.starts_with("data:image/png;base64,"));
        let expected_file = temp_dir
            .join("shared")
            .join("skins")
            .join("8667ba71b85a4004af54457a9734eed7.png");
        assert!(expected_file.is_file());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_rsa_sha1_signature_roundtrip() {
        let mut rng = rand::thread_rng();
        let priv_key = RsaPrivateKey::new(&mut rng, 1024).expect("keypair generation");
        let pub_key = RsaPublicKey::from(&priv_key);
        let pem = pub_key
            .to_public_key_pem(LineEnding::LF)
            .expect("PEM export");
        assert!(pem.starts_with("-----BEGIN PUBLIC KEY-----"));

        let data = b"eyJ0ZXh0dXJlcyI6e319";
        let sig_b64 = sign_sha1_rsa_base64(&priv_key, data).expect("signing");
        let sig_bytes = STANDARD.decode(&sig_b64).expect("base64 signature");

        let sha1_hash = Sha1::digest(data);
        let verify_scheme = Pkcs1v15Sign {
            hash_len: Some(20),
            prefix: Box::new(SHA1_DIGEST_INFO_PREFIX),
        };
        pub_key
            .verify(verify_scheme, &sha1_hash, &sig_bytes)
            .expect("SHA1withRSA signature must verify");
    }

    #[tokio::test]
    async fn test_local_skin_server_http_endpoints() {
        let temp_dir = std::env::temp_dir().join(format!(
            "mc_launcher_http_test_{}",
            uuid::Uuid::new_v4().simple()
        ));
        let handle = start_local_skin_server(temp_dir.clone()).expect("server should start");
        assert!(handle.port > 0);

        let base = format!("http://127.0.0.1:{}", handle.port);
        let client = reqwest::Client::new();

        // 1. GET /
        let root_json: serde_json::Value = client
            .get(format!("{}/", base))
            .send()
            .await
            .expect("GET /")
            .json()
            .await
            .expect("root JSON");
        assert_eq!(
            root_json["meta"]["implementationName"].as_str(),
            Some("mclauncher-yggdrasil")
        );
        assert_eq!(
            root_json["meta"]["feature"]["non_email_login"].as_bool(),
            Some(true)
        );
        assert!(root_json["signaturePublickey"]
            .as_str()
            .unwrap_or("")
            .contains("BEGIN PUBLIC KEY"));

        // 2. POST /sessionserver/session/minecraft/join
        let join_status = client
            .post(format!("{}/sessionserver/session/minecraft/join", base))
            .json(&serde_json::json!({}))
            .send()
            .await
            .expect("POST join")
            .status();
        assert_eq!(join_status, reqwest::StatusCode::NO_CONTENT);

        // 3. GET /sessionserver/session/minecraft/profile/<uuid>
        let prof_json: serde_json::Value = client
            .get(format!(
                "{}/sessionserver/session/minecraft/profile/8667ba71b85a4004af54457a9734eed7",
                base
            ))
            .send()
            .await
            .expect("GET profile")
            .json()
            .await
            .expect("profile JSON");
        assert_eq!(
            prof_json["id"].as_str(),
            Some("8667ba71b85a4004af54457a9734eed7")
        );
        let tex_b64 = prof_json["properties"][0]["value"]
            .as_str()
            .expect("textures value");
        let sig_b64 = prof_json["properties"][0]["signature"]
            .as_str()
            .expect("textures signature");
        assert!(!tex_b64.is_empty());
        assert!(!sig_b64.is_empty());

        // 4. GET /textures/<id> and hashed texture URL from profile
        let tex_url = serde_json::from_slice::<serde_json::Value>(
            &STANDARD.decode(tex_b64).expect("decode textures base64"),
        )
        .expect("textures json")["textures"]["SKIN"]["url"]
            .as_str()
            .expect("skin url")
            .to_string();
        let hashed_png_bytes = client
            .get(&tex_url)
            .send()
            .await
            .expect("GET hashed texture")
            .bytes()
            .await
            .expect("hashed png bytes");
        assert!(hashed_png_bytes.starts_with(&PNG_MAGIC));

        let png_bytes = client
            .get(format!(
                "{}/textures/8667ba71b85a4004af54457a9734eed7",
                base
            ))
            .send()
            .await
            .expect("GET texture")
            .bytes()
            .await
            .expect("png bytes");
        assert!(png_bytes.starts_with(&PNG_MAGIC));

        // 5. GET /api/users/profiles/minecraft/<username> and POST /api/profiles/minecraft
        let lookup_res = client
            .get(format!("{}/api/users/profiles/minecraft/Steve", base))
            .send()
            .await
            .expect("GET username lookup");
        assert_eq!(lookup_res.status().as_u16(), 200);
        let lookup_json: serde_json::Value = lookup_res.json().await.expect("lookup json");
        assert_eq!(lookup_json["name"].as_str(), Some("Steve"));
        assert!(!lookup_json["id"].as_str().unwrap_or("").is_empty());

        let bulk_res = client
            .post(format!("{}/api/profiles/minecraft", base))
            .json(&vec!["Steve"])
            .send()
            .await
            .expect("POST bulk lookup");
        assert_eq!(bulk_res.status().as_u16(), 200);
        let bulk_json: serde_json::Value = bulk_res.json().await.expect("bulk json");
        assert_eq!(bulk_json.as_array().map(|a| a.len()), Some(1));
        assert_eq!(bulk_json[0]["name"].as_str(), Some("Steve"));

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn test_skin_server_security_guards() {
        assert!(is_allowed_cors_origin("http://localhost:1420"));
        assert!(is_allowed_cors_origin("https://tauri.localhost"));
        assert!(!is_allowed_cors_origin("https://evil.example.com"));

        assert!(validate_mojang_texture_url("http://textures.minecraft.net/texture/abc").is_some());
        assert!(validate_mojang_texture_url("https://evil.example.com/texture/abc").is_none());

        let temp_dir = std::env::temp_dir().join(format!("mc_skin_sec_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(skins_dir(&temp_dir)).unwrap();
        let outside_file = temp_dir.join("secret.png");
        let fallback = generate_fallback_skin_png();
        std::fs::write(&outside_file, &fallback).unwrap();
        let secret_marker = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0xDE, 0xAD, 0xBE, 0xEF];
        std::fs::write(&outside_file, &secret_marker).unwrap();

        let acc = AccountProfile {
            id: "1".into(),
            username: "Test".into(),
            uuid: "8667ba71b85a4004af54457a9734eed7".into(),
            account_type: crate::models::account::AccountType::Offline,
            access_token: "tok".into(),
            refresh_token: None,
            expires_at: None,
            skin_url: Some(outside_file.to_string_lossy().to_string()),
            cape_url: None,
            skin_variant: SkinVariant::Classic,
            yggdrasil_auth_url: None,
            local_skin_enabled: true,
        };
        save_test_accounts_json(&temp_dir, &acc);
        let resolved = resolve_texture_bytes(&temp_dir, "8667ba71b85a4004af54457a9734eed7");
        assert_ne!(resolved, secret_marker, "outside path must not be served");

        assert!(save_custom_skin_base64(&temp_dir, "8667ba71b85a4004af54457a9734eed7", "not-base64-png", false).is_err());

        // In-memory accounts cache avoids disk read when Some
        let mem = Arc::new(Mutex::new(vec![acc.clone()]));
        let hit = find_account_by_username(&temp_dir, Some(&mem), "test");
        assert!(hit.is_some());

        let _ = std::fs::remove_dir_all(&temp_dir);
    }

    fn save_test_accounts_json(root: &Path, acc: &AccountProfile) {
        let payload = serde_json::json!({
            "active_account_id": acc.id,
            "accounts": [acc],
        });
        std::fs::write(root.join("accounts.json"), serde_json::to_string(&payload).unwrap()).unwrap();
    }
}
