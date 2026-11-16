use std::path::Path;

use base64::{engine::general_purpose::STANDARD, Engine as _};

use crate::error::AppResult;
use crate::models::instance::ScreenshotInfo;

const MAX_INLINE_SCREENSHOT_BYTES: u64 = 10 * 1024 * 1024;

/// Lists `.png` screenshots in `instances/{id}/.minecraft/screenshots` with base64 thumbnails.
pub fn list_screenshots(instance_dir: &Path) -> AppResult<Vec<ScreenshotInfo>> {
    let dir = instance_dir.join(".minecraft").join("screenshots");
    if !dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut items = Vec::new();
    for entry in std::fs::read_dir(&dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() {
            continue;
        }

        let is_png = path
            .extension()
            .and_then(|e| e.to_str())
            .is_some_and(|ext| ext.eq_ignore_ascii_case("png"));
        if !is_png {
            continue;
        }

        let file_name = entry.file_name().to_string_lossy().to_string();
        let meta = entry.metadata()?;
        let size_bytes = meta.len();
        let modified = meta
            .modified()
            .or_else(|_| meta.created())
            .unwrap_or_else(|_| std::time::SystemTime::now());
        let created_at: chrono::DateTime<chrono::Utc> = modified.into();

        let data_url = if size_bytes <= MAX_INLINE_SCREENSHOT_BYTES {
            std::fs::read(&path)
                .ok()
                .map(|bytes| format!("data:image/png;base64,{}", STANDARD.encode(&bytes)))
        } else {
            None
        };

        items.push(ScreenshotInfo {
            file_name,
            file_path: path.to_string_lossy().to_string(),
            created_at: created_at.to_rfc3339(),
            size_bytes,
            data_url,
        });
    }

    items.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(items)
}
