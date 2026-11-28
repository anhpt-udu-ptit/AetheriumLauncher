use std::collections::HashSet;
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::imageops::{flip_horizontal, FilterType};
use image::{DynamicImage, ImageFormat, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
use zip::write::SimpleFileOptions;
use zip::ZipArchive;

use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PaintingInput {
    pub slot_name: String, // e.g., "kebab", "aztec", "alban", "bomb", "plant", "wasteland", "wanderer", "graham", "pool", "courbet", "sunset", "sea", "creebet", "match", "bust", "stage", "void", "skull_and_roses", "wither", "fighters", "pointer", "pigscene", "burning_skull", "skeleton", "donkey_kong"
    pub image_base64: String,
}

fn decode_png_base64(raw: &str) -> AppResult<DynamicImage> {
    let payload = if let Some(idx) = raw.find("base64,") {
        &raw[idx + 7..]
    } else {
        raw
    };
    let compact: String = payload.chars().filter(|c| !c.is_whitespace()).collect();
    let bytes = STANDARD
        .decode(compact)
        .map_err(|e| AppError::from(format!("Invalid image base64: {}", e)))?;
    image::load_from_memory(&bytes)
        .map_err(|e| AppError::from(format!("Failed to decode image bytes: {}", e)))
}

fn validate_remote_skin_url(raw: &str) -> AppResult<reqwest::Url> {
    let parsed = reqwest::Url::parse(raw.trim())
        .map_err(|e| AppError::from(format!("Invalid skin URL: {}", e)))?;
    let scheme = parsed.scheme();
    let host = parsed
        .host_str()
        .map(|h| h.to_ascii_lowercase())
        .unwrap_or_default();

    let is_local = host == "127.0.0.1" || host == "localhost";
    let is_allowed_remote = host == "textures.minecraft.net"
        || host.ends_with(".minecraft.net")
        || host == "minotar.net";

    if is_local && (scheme == "http" || scheme == "https") {
        return Ok(parsed);
    }
    if is_allowed_remote && scheme == "https" {
        return Ok(parsed);
    }

    Err(AppError::from(format!(
        "Disallowed skin URL host or scheme: {}",
        raw.trim()
    )))
}

/// Loads a skin image from either base64/data-URL PNG data or an allowlisted HTTP(S) skin URL.
pub async fn load_skin_image_async(skin_input: &str) -> AppResult<DynamicImage> {
    let trimmed = skin_input.trim();
    if trimmed.is_empty() {
        return Err(AppError::from("Skin image input is empty"));
    }

    if trimmed.starts_with("http://") || trimmed.starts_with("https://") {
        let url = validate_remote_skin_url(trimmed)?;
        let client = reqwest::Client::builder()
            .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION")))
            .timeout(std::time::Duration::from_secs(15))
            .build()?;
        let resp = client.get(url).send().await?.error_for_status()?;
        if let Some(len) = resp.content_length() {
            if len > 6 * 1024 * 1024 {
                return Err(AppError::from("Remote skin image exceeds 6 MB size limit"));
            }
        }
        let bytes = resp.bytes().await?;
        if bytes.len() > 6 * 1024 * 1024 {
            return Err(AppError::from("Remote skin image exceeds 6 MB size limit"));
        }
        return image::load_from_memory(&bytes)
            .map_err(|e| AppError::from(format!("Failed to decode remote skin image: {}", e)));
    }

    decode_png_base64(trimmed)
}

fn normalize_skin_to_64(img: RgbaImage) -> AppResult<RgbaImage> {
    let w = img.width();
    let h = img.height();
    if w < 64 || h < 32 {
        return Err(AppError::from("Skin image must be at least 64x32 pixels"));
    }
    if w == h && w > 64 {
        return Ok(DynamicImage::ImageRgba8(img)
            .resize_exact(64, 64, FilterType::Nearest)
            .to_rgba8());
    }
    if w == h.saturating_mul(2) && w > 64 {
        return Ok(DynamicImage::ImageRgba8(img)
            .resize_exact(64, 32, FilterType::Nearest)
            .to_rgba8());
    }
    Ok(img)
}

fn encode_rgba_to_png_bytes(img: &RgbaImage) -> AppResult<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(img.clone())
        .write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| AppError::from(format!("Failed to encode PNG: {}", e)))?;
    Ok(buf.into_inner())
}

fn blend_pixel(dst: Rgba<u8>, src: Rgba<u8>) -> Rgba<u8> {
    let sa = src[3];
    if sa == 0 {
        return dst;
    }
    if sa == 255 || dst[3] == 0 {
        return src;
    }
    let sa_f = sa as f32 / 255.0;
    let da_f = dst[3] as f32 / 255.0;
    let out_a = sa_f + da_f * (1.0 - sa_f);
    if out_a <= 0.0 {
        return Rgba([0, 0, 0, 0]);
    }
    let blend_c = |sc: u8, dc: u8| -> u8 {
        (((sc as f32 * sa_f) + (dc as f32 * da_f * (1.0 - sa_f))) / out_a)
            .round()
            .clamp(0.0, 255.0) as u8
    };
    Rgba([
        blend_c(src[0], dst[0]),
        blend_c(src[1], dst[1]),
        blend_c(src[2], dst[2]),
        (out_a * 255.0).round().clamp(0.0, 255.0) as u8,
    ])
}

/// Blits a rectangle `(sx, sy, sw, sh)` from `src` onto `dst` at `(dx, dy)` using Porter-Duff `source-over` alpha compositing.
fn blit_region(
    src: &RgbaImage,
    dst: &mut RgbaImage,
    sx: u32,
    sy: u32,
    sw: u32,
    sh: u32,
    dx: u32,
    dy: u32,
) {
    for y in 0..sh {
        for x in 0..sw {
            if sx + x < src.width() && sy + y < src.height() && dx + x < dst.width() && dy + y < dst.height() {
                let p = *src.get_pixel(sx + x, sy + y);
                if p[3] > 0 {
                    let cur = *dst.get_pixel(dx + x, dy + y);
                    dst.put_pixel(dx + x, dy + y, blend_pixel(cur, p));
                }
            }
        }
    }
}

fn generate_avatar_from_image(img: RgbaImage, style: &str, size: u32) -> AppResult<String> {
    let norm = normalize_skin_to_64(img)?;

    let mut face = RgbaImage::new(8, 8);
    // Base head front: (8, 8, 8, 8)
    blit_region(&norm, &mut face, 8, 8, 8, 8, 0, 0);
    // Hat overlay: (40, 8, 8, 8)
    blit_region(&norm, &mut face, 40, 8, 8, 8, 0, 0);

    let out_size = size.clamp(32, 512);
    let mut canvas = DynamicImage::ImageRgba8(face)
        .resize_exact(out_size, out_size, FilterType::Nearest)
        .to_rgba8();

    if style == "framed" {
        for x in 0..out_size {
            canvas.put_pixel(x, 0, Rgba([20, 22, 30, 255]));
            canvas.put_pixel(x, out_size - 1, Rgba([20, 22, 30, 255]));
        }
        for y in 0..out_size {
            canvas.put_pixel(0, y, Rgba([20, 22, 30, 255]));
            canvas.put_pixel(out_size - 1, y, Rgba([20, 22, 30, 255]));
        }
    }

    let png_bytes = encode_rgba_to_png_bytes(&canvas)?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)))
}

/// Generates a 2D face or scaled head avatar PNG (`data:image/png;base64,...`) from base64 skin input.
pub fn generate_avatar_png(skin_base64: &str, style: &str, size: u32) -> AppResult<String> {
    let img = decode_png_base64(skin_base64)?.to_rgba8();
    generate_avatar_from_image(img, style, size)
}

/// Async variant of `generate_avatar_png` supporting both base64/data-URLs and allowlisted skin URLs.
pub async fn generate_avatar_png_async(
    skin_input: &str,
    style: &str,
    size: u32,
) -> AppResult<String> {
    let img = load_skin_image_async(skin_input).await?.to_rgba8();
    generate_avatar_from_image(img, style, size)
}

fn extract_skin_part(
    skin: &RgbaImage,
    bx: u32,
    by: u32,
    ox: u32,
    oy: u32,
    w: u32,
    h: u32,
    include_outer: bool,
) -> RgbaImage {
    let mut part = RgbaImage::new(w, h);
    blit_region(skin, &mut part, bx, by, w, h, 0, 0);
    if include_outer {
        blit_region(skin, &mut part, ox, oy, w, h, 0, 0);
    }
    part
}

/// Builds a 16x16 or genuine 32x32 Totem of Undying texture from a Minecraft skin image.
pub fn render_totem_texture_from_skin(skin: &RgbaImage, hd_32: bool, is_slim: bool) -> RgbaImage {
    let norm = normalize_skin_to_64(skin.clone()).unwrap_or_else(|_| skin.clone());
    let has_64 = norm.height() >= 64;
    let arm_w = if is_slim { 3 } else { 4 };

    let head = extract_skin_part(&norm, 8, 8, 40, 8, 8, 8, true);
    let torso = extract_skin_part(&norm, 20, 20, 20, 36, 8, 12, has_64);
    let right_arm = extract_skin_part(&norm, 44, 20, 44, 36, arm_w, 12, has_64);
    let left_arm = if has_64 {
        extract_skin_part(&norm, 36, 52, 52, 52, arm_w, 12, true)
    } else {
        flip_horizontal(&right_arm)
    };
    let right_leg = extract_skin_part(&norm, 4, 20, 4, 36, 4, 12, has_64);
    let left_leg = if has_64 {
        extract_skin_part(&norm, 20, 52, 4, 52, 4, 12, true)
    } else {
        flip_horizontal(&right_leg)
    };

    if hd_32 {
        let mut totem_32 = RgbaImage::new(32, 32);

        let head_scaled = DynamicImage::ImageRgba8(head)
            .resize_exact(16, 16, FilterType::Nearest)
            .to_rgba8();
        blit_region(&head_scaled, &mut totem_32, 0, 0, 16, 16, 8, 0);

        let torso_scaled = DynamicImage::ImageRgba8(torso)
            .resize_exact(10, 10, FilterType::Nearest)
            .to_rgba8();
        blit_region(&torso_scaled, &mut totem_32, 0, 0, 10, 10, 11, 16);

        let r_arm_scaled = DynamicImage::ImageRgba8(right_arm)
            .resize_exact(6, 8, FilterType::Nearest)
            .to_rgba8();
        blit_region(&r_arm_scaled, &mut totem_32, 0, 0, 6, 8, 5, 16);

        let l_arm_scaled = DynamicImage::ImageRgba8(left_arm)
            .resize_exact(6, 8, FilterType::Nearest)
            .to_rgba8();
        blit_region(&l_arm_scaled, &mut totem_32, 0, 0, 6, 8, 21, 16);

        let r_leg_scaled = DynamicImage::ImageRgba8(right_leg)
            .resize_exact(4, 6, FilterType::Nearest)
            .to_rgba8();
        blit_region(&r_leg_scaled, &mut totem_32, 0, 0, 4, 6, 11, 26);

        let l_leg_scaled = DynamicImage::ImageRgba8(left_leg)
            .resize_exact(4, 6, FilterType::Nearest)
            .to_rgba8();
        blit_region(&l_leg_scaled, &mut totem_32, 0, 0, 4, 6, 17, 26);

        totem_32
    } else {
        let mut totem_16 = RgbaImage::new(16, 16);
        blit_region(&head, &mut totem_16, 0, 0, 8, 8, 4, 0);

        let torso_small = DynamicImage::ImageRgba8(torso)
            .resize_exact(6, 5, FilterType::Nearest)
            .to_rgba8();
        blit_region(&torso_small, &mut totem_16, 0, 0, 6, 5, 5, 8);

        let r_arm_small = DynamicImage::ImageRgba8(right_arm)
            .resize_exact(3, 4, FilterType::Nearest)
            .to_rgba8();
        blit_region(&r_arm_small, &mut totem_16, 0, 0, 3, 4, 2, 8);

        let l_arm_small = DynamicImage::ImageRgba8(left_arm)
            .resize_exact(3, 4, FilterType::Nearest)
            .to_rgba8();
        blit_region(&l_arm_small, &mut totem_16, 0, 0, 3, 4, 11, 8);

        let r_leg_small = DynamicImage::ImageRgba8(right_leg)
            .resize_exact(2, 3, FilterType::Nearest)
            .to_rgba8();
        blit_region(&r_leg_small, &mut totem_16, 0, 0, 2, 3, 5, 13);

        let l_leg_small = DynamicImage::ImageRgba8(left_leg)
            .resize_exact(2, 3, FilterType::Nearest)
            .to_rgba8();
        blit_region(&l_leg_small, &mut totem_16, 0, 0, 2, 3, 9, 13);

        totem_16
    }
}

/// Generates a PNG preview (`data:image/png;base64,...`) of the Totem texture generated from a skin.
pub async fn generate_totem_preview_png_async(
    skin_input: &str,
    hd_32: bool,
    is_slim: bool,
) -> AppResult<String> {
    let raw_skin = load_skin_image_async(skin_input).await?.to_rgba8();
    let norm_skin = normalize_skin_to_64(raw_skin)?;
    let totem_img = render_totem_texture_from_skin(&norm_skin, hd_32, is_slim);
    let png_bytes = encode_rgba_to_png_bytes(&totem_img)?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(&png_bytes)))
}

fn build_custom_totem_pack_from_image(
    raw_skin: RgbaImage,
    pack_name: &str,
    pack_format: u32,
    hd_32: bool,
    is_slim: bool,
    output_zip_path: &Path,
) -> AppResult<String> {
    let skin = normalize_skin_to_64(raw_skin)?;
    let totem_img = render_totem_texture_from_skin(&skin, hd_32, is_slim);
    let totem_png = encode_rgba_to_png_bytes(&totem_img)?;

    // Also generate a crisp 64x64 pack.png from the skin face
    let mut face = RgbaImage::new(8, 8);
    blit_region(&skin, &mut face, 8, 8, 8, 8, 0, 0);
    blit_region(&skin, &mut face, 40, 8, 8, 8, 0, 0);
    let pack_icon = DynamicImage::ImageRgba8(face)
        .resize_exact(64, 64, FilterType::Nearest)
        .to_rgba8();
    let pack_icon_png = encode_rgba_to_png_bytes(&pack_icon)?;

    if let Some(parent) = output_zip_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let file = File::create(output_zip_path)?;
    let mut writer = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    let mcmeta = if pack_format >= 15 {
        serde_json::json!({
            "pack": {
                "pack_format": pack_format,
                "supported_formats": {
                    "min_inclusive": 15,
                    "max_inclusive": 99
                },
                "description": format!("{} — Custom Totem by MC Tools Studio", pack_name)
            }
        })
    } else {
        serde_json::json!({
            "pack": {
                "pack_format": pack_format,
                "description": format!("{} — Custom Totem by MC Tools Studio", pack_name)
            }
        })
    };
    writer.start_file("pack.mcmeta", opts)?;
    writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;

    writer.start_file("pack.png", opts)?;
    writer.write_all(&pack_icon_png)?;

    // Modern (1.13+) path
    writer.start_file("assets/minecraft/textures/item/totem_of_undying.png", opts)?;
    writer.write_all(&totem_png)?;

    // Legacy (1.11–1.12.2) path
    writer.start_file("assets/minecraft/textures/items/totem.png", opts)?;
    writer.write_all(&totem_png)?;

    writer.finish()?;
    Ok(output_zip_path.to_string_lossy().to_string())
}

/// Creates a Minecraft Resource Pack `.zip` containing a custom Totem of Undying generated from a base64 skin.
pub fn build_custom_totem_pack(
    skin_base64: &str,
    pack_name: &str,
    pack_format: u32,
    hd_32: bool,
    is_slim: bool,
    output_zip_path: &Path,
) -> AppResult<String> {
    let skin = decode_png_base64(skin_base64)?.to_rgba8();
    build_custom_totem_pack_from_image(skin, pack_name, pack_format, hd_32, is_slim, output_zip_path)
}

/// Async variant of `build_custom_totem_pack` supporting both base64/data-URLs and allowlisted skin URLs.
pub async fn build_custom_totem_pack_async(
    skin_input: &str,
    pack_name: &str,
    pack_format: u32,
    hd_32: bool,
    is_slim: bool,
    output_zip_path: &Path,
) -> AppResult<String> {
    let skin = load_skin_image_async(skin_input).await?.to_rgba8();
    build_custom_totem_pack_from_image(skin, pack_name, pack_format, hd_32, is_slim, output_zip_path)
}

/// Converts a Resource Pack `.zip` to a target `pack_format`, remapping `items<->item` and `blocks<->block`.
pub fn convert_resource_pack_format(
    input_zip_path: &Path,
    output_zip_path: &Path,
    target_pack_format: u32,
) -> AppResult<String> {
    if !input_zip_path.is_file() {
        return Err(AppError::from(format!(
            "Resource pack '{}' not found",
            input_zip_path.display()
        )));
    }
    if let Some(parent) = output_zip_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let in_file = File::open(input_zip_path)?;
    let mut archive = ZipArchive::new(in_file)?;

    let out_file = File::create(output_zip_path)?;
    let mut writer = zip::ZipWriter::new(out_file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    let to_modern = target_pack_format >= 4;
    let mut wrote_mcmeta = false;
    let mut total_bytes: u64 = 0;
    const MAX_PACK_ENTRY_BYTES: u64 = 32 * 1024 * 1024;
    const MAX_PACK_TOTAL_BYTES: u64 = 256 * 1024 * 1024;

    for i in 0..archive.len() {
        let entry = archive.by_index(i)?;
        if entry.is_dir() {
            continue;
        }
        let Some(enclosed) = entry.enclosed_name() else {
            continue;
        };
        let mut name = enclosed.to_string_lossy().replace('\\', "/");
        if name.trim().is_empty() || name.contains(':') {
            continue;
        }
        let mut bytes = Vec::new();
        let read_len = entry
            .take(MAX_PACK_ENTRY_BYTES + 1)
            .read_to_end(&mut bytes)?;
        if read_len as u64 > MAX_PACK_ENTRY_BYTES {
            return Err(AppError::from(format!(
                "Resource pack entry '{}' exceeds 32 MB safety limit",
                name
            )));
        }
        total_bytes = total_bytes.saturating_add(read_len as u64);
        if total_bytes > MAX_PACK_TOTAL_BYTES {
            return Err(AppError::from(
                "Resource pack exceeds 256 MB uncompressed safety limit",
            ));
        }

        if name == "pack.mcmeta" {
            let mut val: serde_json::Value = serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| serde_json::json!({"pack": {}}));
            if let Some(pack_obj) = val.get_mut("pack").and_then(|v| v.as_object_mut()) {
                pack_obj.insert("pack_format".to_string(), serde_json::json!(target_pack_format));
            }
            bytes = serde_json::to_vec_pretty(&val)?;
            wrote_mcmeta = true;
        } else if to_modern {
            name = name
                .replace("textures/items/", "textures/item/")
                .replace("textures/blocks/", "textures/block/");
        } else {
            name = name
                .replace("textures/item/", "textures/items/")
                .replace("textures/block/", "textures/blocks/");
        }

        writer.start_file(&name, opts)?;
        writer.write_all(&bytes)?;
    }

    if !wrote_mcmeta {
        let mcmeta = serde_json::json!({
            "pack": {
                "pack_format": target_pack_format,
                "description": "Converted by MC Tools Studio"
            }
        });
        writer.start_file("pack.mcmeta", opts)?;
        writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;
    }

    writer.finish()?;
    Ok(output_zip_path.to_string_lossy().to_string())
}

/// Merges multiple Resource Pack `.zip` files in priority order (first = highest priority).
pub fn merge_resource_packs(
    input_zips: &[PathBuf],
    output_zip_path: &Path,
    pack_name: &str,
    pack_format: u32,
) -> AppResult<String> {
    if input_zips.is_empty() {
        return Err(AppError::from("Select at least 1 resource pack to merge"));
    }
    if let Some(parent) = output_zip_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let out_file = File::create(output_zip_path)?;
    let mut writer = zip::ZipWriter::new(out_file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    let mcmeta = serde_json::json!({
        "pack": {
            "pack_format": pack_format,
            "description": format!("{} — Merged Pack ({} packs)", pack_name, input_zips.len())
        }
    });
    writer.start_file("pack.mcmeta", opts)?;
    writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;

    let mut seen_entries: HashSet<String> = HashSet::new();
    seen_entries.insert("pack.mcmeta".to_string());
    let mut total_bytes: u64 = 0;
    const MAX_PACK_ENTRY_BYTES: u64 = 32 * 1024 * 1024;
    const MAX_PACK_TOTAL_BYTES: u64 = 256 * 1024 * 1024;

    for zip_path in input_zips {
        if !zip_path.is_file() {
            continue;
        }
        let f = File::open(zip_path)?;
        let mut archive = ZipArchive::new(f)?;
        for i in 0..archive.len() {
            let entry = archive.by_index(i)?;
            if entry.is_dir() {
                continue;
            }
            let Some(enclosed) = entry.enclosed_name() else {
                continue;
            };
            let name = enclosed.to_string_lossy().replace('\\', "/");
            if name.trim().is_empty() || name.contains(':') {
                continue;
            }
            if !seen_entries.insert(name.clone()) {
                continue; // Higher priority pack already provided this file
            }
            let mut buf = Vec::new();
            let read_len = entry
                .take(MAX_PACK_ENTRY_BYTES + 1)
                .read_to_end(&mut buf)?;
            if read_len as u64 > MAX_PACK_ENTRY_BYTES {
                return Err(AppError::from(format!(
                    "Merged resource pack entry '{}' exceeds 32 MB safety limit",
                    name
                )));
            }
            total_bytes = total_bytes.saturating_add(read_len as u64);
            if total_bytes > MAX_PACK_TOTAL_BYTES {
                return Err(AppError::from(
                    "Merged resource pack exceeds 256 MB uncompressed safety limit",
                ));
            }
            writer.start_file(&name, opts)?;
            writer.write_all(&buf)?;
        }
    }

    writer.finish()?;
    Ok(output_zip_path.to_string_lossy().to_string())
}

/// Creates a Custom Paintings Resource Pack `.zip` for Minecraft 1.14+ (`assets/minecraft/textures/painting/{slot}.png`).
pub fn build_custom_paintings_pack(
    paintings: Vec<PaintingInput>,
    pack_name: &str,
    pack_format: u32,
    output_zip_path: &Path,
) -> AppResult<String> {
    if paintings.is_empty() {
        return Err(AppError::from("Provide at least 1 painting image"));
    }
    if let Some(parent) = output_zip_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let out_file = File::create(output_zip_path)?;
    let mut writer = zip::ZipWriter::new(out_file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);

    let mcmeta = serde_json::json!({
        "pack": {
            "pack_format": pack_format,
            "description": format!("{} — Custom Paintings by MC Tools Studio", pack_name)
        }
    });
    writer.start_file("pack.mcmeta", opts)?;
    writer.write_all(serde_json::to_string_pretty(&mcmeta)?.as_bytes())?;

    for item in paintings {
        let safe_slot: String = item
            .slot_name
            .trim()
            .to_ascii_lowercase()
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '_')
            .collect();
        if safe_slot.is_empty() {
            continue;
        }
        let img = decode_png_base64(&item.image_base64)?;
        let mut png_bytes = Cursor::new(Vec::new());
        img.write_to(&mut png_bytes, ImageFormat::Png)
            .map_err(|e| AppError::from(format!("Failed to encode painting PNG: {}", e)))?;

        writer.start_file(
            format!("assets/minecraft/textures/painting/{}.png", safe_slot),
            opts,
        )?;
        writer.write_all(&png_bytes.into_inner())?;
    }

    writer.finish()?;
    Ok(output_zip_path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_skin_b64() -> String {
        let mut img = RgbaImage::new(64, 64);
        for y in 0..64 {
            for x in 0..64 {
                img.put_pixel(x, y, Rgba([80, 180, 120, 255]));
            }
        }
        let bytes = encode_rgba_to_png_bytes(&img).unwrap();
        STANDARD.encode(&bytes)
    }

    #[test]
    fn test_build_custom_totem_pack_and_convert() {
        let root = std::env::temp_dir().join(format!("mc_tools_test_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&root).unwrap();

        let totem_zip = root.join("totem.zip");
        let converted_zip = root.join("totem_1_8_9.zip");
        let b64 = sample_skin_b64();

        build_custom_totem_pack(&b64, "TestTotem", 34, false, false, &totem_zip).unwrap();
        assert!(totem_zip.is_file());

        let f = File::open(&totem_zip).unwrap();
        let mut arch = ZipArchive::new(f).unwrap();
        {
            let mut mcmeta_entry = arch.by_name("pack.mcmeta").unwrap();
            let mut mcmeta_raw = String::new();
            mcmeta_entry.read_to_string(&mut mcmeta_raw).unwrap();
            assert!(mcmeta_raw.contains("supported_formats"));
        }
        assert!(arch.by_name("assets/minecraft/textures/item/totem_of_undying.png").is_ok());
        assert!(arch.by_name("assets/minecraft/textures/items/totem.png").is_ok());

        convert_resource_pack_format(&totem_zip, &converted_zip, 1).unwrap();
        let f2 = File::open(&converted_zip).unwrap();
        let mut arch2 = ZipArchive::new(f2).unwrap();
        assert!(arch2.by_name("assets/minecraft/textures/items/totem_of_undying.png").is_ok());

        // Zip-slip regression check: malicious ../ entry must be dropped safely
        let bad_zip = root.join("evil.zip");
        {
            let f = File::create(&bad_zip).unwrap();
            let mut w = zip::ZipWriter::new(f);
            w.start_file("../escape.txt", SimpleFileOptions::default()).unwrap();
            w.write_all(b"pwned").unwrap();
            w.start_file("assets/minecraft/textures/item/ok.png", SimpleFileOptions::default()).unwrap();
            w.write_all(&[1, 2, 3]).unwrap();
            w.finish().unwrap();
        }
        let converted_bad = root.join("converted_bad.zip");
        convert_resource_pack_format(&bad_zip, &converted_bad, 34).unwrap();
        let mut arch3 = ZipArchive::new(File::open(&converted_bad).unwrap()).unwrap();
        for i in 0..arch3.len() {
            let entry = arch3.by_index(i).unwrap();
            assert!(!entry.name().contains(".."), "zip-slip entry must not survive");
        }

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_totem_alpha_blending_slim_and_left_limbs() {
        let mut skin = RgbaImage::new(64, 64);
        // Opaque black base face + 50% translucent white hat overlay
        for y in 8..16 {
            for x in 8..16 {
                skin.put_pixel(x, y, Rgba([0, 0, 0, 255]));
            }
            for x in 40..48 {
                skin.put_pixel(x, y, Rgba([255, 255, 255, 128]));
            }
        }
        // Right Arm (Slim 3x12 at 44,20): red
        for y in 20..32 {
            for x in 44..47 {
                skin.put_pixel(x, y, Rgba([240, 20, 20, 255]));
            }
        }
        // Left Arm (Slim 3x12 at 36,52): blue
        for y in 52..64 {
            for x in 36..39 {
                skin.put_pixel(x, y, Rgba([20, 40, 245, 255]));
            }
        }

        let totem_16 = render_totem_texture_from_skin(&skin, false, true);
        let head_px = totem_16.get_pixel(4, 0);
        assert_eq!(head_px[3], 255, "alpha blending must remain opaque over opaque base");
        assert!(head_px[0] > 100 && head_px[0] < 160, "expected ~128 blended gray, got {:?}", head_px);

        let r_arm_px = totem_16.get_pixel(2, 8);
        assert_eq!(r_arm_px, &Rgba([240, 20, 20, 255]));
        let l_arm_px = totem_16.get_pixel(11, 8);
        assert_eq!(l_arm_px, &Rgba([20, 40, 245, 255]));
    }

    #[test]
    fn test_totem_hd32_and_128x128_skin() {
        let mut hd_skin = RgbaImage::new(128, 128);
        for y in 16..32 {
            for x in 16..32 {
                hd_skin.put_pixel(x, y, Rgba([30, 200, 120, 255]));
            }
        }
        for y in 40..64 {
            for x in 40..56 {
                hd_skin.put_pixel(x, y, Rgba([210, 160, 40, 255]));
            }
        }
        let png_b64 = STANDARD.encode(encode_rgba_to_png_bytes(&hd_skin).unwrap());
        let totem_32 = render_totem_texture_from_skin(&hd_skin, true, false);
        assert_eq!(totem_32.dimensions(), (32, 32));
        assert_eq!(totem_32.get_pixel(8, 0), &Rgba([30, 200, 120, 255]));
        assert_eq!(totem_32.get_pixel(11, 16), &Rgba([210, 160, 40, 255]));

        let root = std::env::temp_dir().join(format!("mc_tools_hd_{}", uuid::Uuid::new_v4().simple()));
        let out_zip = root.join("hd_totem.zip");
        build_custom_totem_pack(&png_b64, "HDPack", 69, true, false, &out_zip).unwrap();
        assert!(out_zip.is_file());
        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_remote_skin_url_ssrf_guard() {
        assert!(validate_remote_skin_url("https://evil.example.com/skin.png").is_err());
        assert!(validate_remote_skin_url("http://textures.minecraft.net/texture/abc").is_err());
        assert!(validate_remote_skin_url("file:///C:/Windows/win.ini").is_err());
        assert!(validate_remote_skin_url("https://textures.minecraft.net/texture/abc").is_ok());
        assert!(validate_remote_skin_url("https://minotar.net/skin/Notch").is_ok());
        assert!(validate_remote_skin_url("http://127.0.0.1:25585/textures/abc").is_ok());
    }
}
