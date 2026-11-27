use std::collections::HashSet;
use std::fs::File;
use std::io::{Cursor, Read, Write};
use std::path::{Path, PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use image::imageops::FilterType;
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

fn encode_rgba_to_png_bytes(img: &RgbaImage) -> AppResult<Vec<u8>> {
    let mut buf = Cursor::new(Vec::new());
    DynamicImage::ImageRgba8(img.clone())
        .write_to(&mut buf, ImageFormat::Png)
        .map_err(|e| AppError::from(format!("Failed to encode PNG: {}", e)))?;
    Ok(buf.into_inner())
}

/// Blits a rectangle `(sx, sy, sw, sh)` from `src` onto `dst` at `(dx, dy)` with optional alpha compositing.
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
                    dst.put_pixel(dx + x, dy + y, p);
                }
            }
        }
    }
}

/// Generates a 2D face or scaled head avatar PNG (`data:image/png;base64,...`) from a 64x64/64x32 skin.
pub fn generate_avatar_png(skin_base64: &str, style: &str, size: u32) -> AppResult<String> {
    let img = decode_png_base64(skin_base64)?.to_rgba8();
    if img.width() < 64 || img.height() < 32 {
        return Err(AppError::from("Skin image must be at least 64x32 pixels"));
    }

    let mut face = RgbaImage::new(8, 8);
    // Base head front: (8, 8, 8, 8)
    blit_region(&img, &mut face, 8, 8, 8, 8, 0, 0);
    // Hat overlay: (40, 8, 8, 8)
    blit_region(&img, &mut face, 40, 8, 8, 8, 0, 0);

    let out_size = size.clamp(32, 512);
    let mut canvas = DynamicImage::ImageRgba8(face)
        .resize_exact(out_size, out_size, FilterType::Nearest)
        .to_rgba8();

    if style == "framed" {
        // Add subtle 2px dark border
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

/// Builds a 16x16 or 32x32 Totem of Undying texture from a Minecraft skin image.
pub fn render_totem_texture_from_skin(skin: &RgbaImage, hd_32: bool) -> RgbaImage {
    let mut totem_16 = RgbaImage::new(16, 16);

    // Head (8x8) -> centered at (4, 0)
    blit_region(skin, &mut totem_16, 8, 8, 8, 8, 4, 0);
    blit_region(skin, &mut totem_16, 40, 8, 8, 8, 4, 0);

    // Torso (8x12 -> compressed to 6x5 at (5, 8))
    let mut torso = RgbaImage::new(8, 12);
    blit_region(skin, &mut torso, 20, 20, 8, 12, 0, 0);
    if skin.height() >= 64 {
        blit_region(skin, &mut torso, 20, 36, 8, 12, 0, 0);
    }
    let torso_small = DynamicImage::ImageRgba8(torso)
        .resize_exact(6, 5, FilterType::Nearest)
        .to_rgba8();
    blit_region(&torso_small, &mut totem_16, 0, 0, 6, 5, 5, 8);

    // Right arm (4x12 -> 3x4 at (2, 8))
    let mut r_arm = RgbaImage::new(4, 12);
    blit_region(skin, &mut r_arm, 44, 20, 4, 12, 0, 0);
    let r_arm_small = DynamicImage::ImageRgba8(r_arm)
        .resize_exact(3, 4, FilterType::Nearest)
        .to_rgba8();
    blit_region(&r_arm_small, &mut totem_16, 0, 0, 3, 4, 2, 8);

    // Left arm (3x4 at (11, 8))
    blit_region(&r_arm_small, &mut totem_16, 0, 0, 3, 4, 11, 8);

    // Legs (2x3 each at (5, 13) and (9, 13))
    let mut r_leg = RgbaImage::new(4, 12);
    blit_region(skin, &mut r_leg, 4, 20, 4, 12, 0, 0);
    let leg_small = DynamicImage::ImageRgba8(r_leg)
        .resize_exact(2, 3, FilterType::Nearest)
        .to_rgba8();
    blit_region(&leg_small, &mut totem_16, 0, 0, 2, 3, 5, 13);
    blit_region(&leg_small, &mut totem_16, 0, 0, 2, 3, 9, 13);

    if hd_32 {
        DynamicImage::ImageRgba8(totem_16)
            .resize_exact(32, 32, FilterType::Nearest)
            .to_rgba8()
    } else {
        totem_16
    }
}

/// Creates a Minecraft Resource Pack `.zip` containing a custom Totem of Undying generated from a skin.
pub fn build_custom_totem_pack(
    skin_base64: &str,
    pack_name: &str,
    pack_format: u32,
    hd_32: bool,
    output_zip_path: &Path,
) -> AppResult<String> {
    let skin = decode_png_base64(skin_base64)?.to_rgba8();
    let totem_img = render_totem_texture_from_skin(&skin, hd_32);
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

    let mcmeta = serde_json::json!({
        "pack": {
            "pack_format": pack_format,
            "description": format!("{} — Custom Totem by MC Tools Studio", pack_name)
        }
    });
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

        build_custom_totem_pack(&b64, "TestTotem", 34, false, &totem_zip).unwrap();
        assert!(totem_zip.is_file());

        let f = File::open(&totem_zip).unwrap();
        let mut arch = ZipArchive::new(f).unwrap();
        assert!(arch.by_name("pack.mcmeta").is_ok());
        assert!(arch.by_name("assets/minecraft/textures/item/totem_of_undying.png").is_ok());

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
}
