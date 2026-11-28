use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use futures::future::join_all;
use futures::{FutureExt, StreamExt};
use sha1::{Digest as Sha1Digest, Sha1};
use sha2::Sha256;
use tauri::Emitter;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::sync::Semaphore;

use crate::error::{AppError, AppResult};
use crate::models::manifest::DownloadTaskProgress;

static SHARED_HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

/// Returns a process-wide pooled HTTP client (`OnceLock`) for fast connection reuse.
/// Note: No whole-request timeout is set here so large modpacks/mods (100MB-500MB+)
/// never abort while bytes are actively streaming; per-chunk read timeouts are enforced instead.
pub fn shared_http_client() -> &'static reqwest::Client {
    SHARED_HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .user_agent(concat!("MC-Launcher/", env!("CARGO_PKG_VERSION"), " (Uiverse-Edition)"))
            .pool_max_idle_per_host(16)
            .tcp_nodelay(true)
            .connect_timeout(Duration::from_secs(20))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new())
    })
}

#[derive(Debug, Clone)]
pub struct DownloadItem {
    pub url: String,
    pub dest: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}

#[derive(Debug, Clone)]
pub struct MirroredDownloadItem {
    pub urls: Vec<String>,
    pub dest: PathBuf,
    pub sha1: Option<String>,
    pub size: Option<u64>,
}

pub fn compute_sha1(data: &[u8]) -> String {
    let mut hasher = Sha1::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

pub fn compute_sha256(data: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data);
    hex::encode(hasher.finalize())
}

pub async fn verify_file_sha1(path: &Path, expected: &str) -> AppResult<bool> {
    if !path.is_file() {
        return Ok(false);
    }
    let mut file = tokio::fs::File::open(path).await?;
    let mut hasher = Sha1::new();
    let mut buf = vec![0u8; 32_768];
    loop {
        let n = file.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual = hex::encode(hasher.finalize());
    Ok(actual.eq_ignore_ascii_case(expected))
}

pub async fn verify_file_sha256(path: &Path, expected: &str) -> AppResult<bool> {
    if !path.is_file() {
        return Ok(false);
    }
    let mut file = tokio::fs::File::open(path).await?;
    let mut hasher = Sha256::new();
    let mut buf = vec![0u8; 32_768];
    loop {
        let n = file.read(&mut buf).await?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let actual = hex::encode(hasher.finalize());
    Ok(actual.eq_ignore_ascii_case(expected))
}

#[derive(Clone)]
pub struct DownloadEngine {
    client: reqwest::Client,
    concurrency: usize,
}

impl DownloadEngine {
    pub fn new(concurrency: usize) -> Self {
        Self {
            client: shared_http_client().clone(),
            concurrency: concurrency.clamp(1, 64),
        }
    }

    pub fn client(&self) -> &reqwest::Client {
        &self.client
    }

    pub async fn download_file(
        &self,
        url: &str,
        dest: &Path,
        expected_sha1: Option<&str>,
        expected_sha256: Option<&str>,
    ) -> AppResult<u64> {
        let urls = [url.to_string()];
        self.download_file_with_mirrors(&urls, dest, expected_sha1, expected_sha256)
            .await
    }

    pub async fn download_file_with_mirrors(
        &self,
        urls: &[String],
        dest: &Path,
        expected_sha1: Option<&str>,
        expected_sha256: Option<&str>,
    ) -> AppResult<u64> {
        if urls.is_empty() {
            return Err(AppError::Message(format!(
                "No download URLs provided for {}",
                dest.display()
            )));
        }

        if dest.exists() {
            if let Some(sha1) = expected_sha1 {
                if verify_file_sha1(dest, sha1).await.unwrap_or(false) {
                    let meta = tokio::fs::metadata(dest).await?;
                    return Ok(meta.len());
                }
            } else if let Some(sha256) = expected_sha256 {
                if verify_file_sha256(dest, sha256).await.unwrap_or(false) {
                    let meta = tokio::fs::metadata(dest).await?;
                    return Ok(meta.len());
                }
            }
        }

        if let Some(parent) = dest.parent() {
            tokio::fs::create_dir_all(parent).await?;
        }

        let mut last_err: Option<AppError> = None;
        for url in urls {
            let trimmed = url.trim();
            if trimmed.is_empty() {
                continue;
            }
            for attempt in 0..3 {
                match self
                    .fetch_and_verify(trimmed, dest, expected_sha1, expected_sha256)
                    .await
                {
                    Ok(len) => return Ok(len),
                    Err(err) => {
                        last_err = Some(err);
                        if attempt < 2 {
                            tokio::time::sleep(Duration::from_millis(300 * (attempt + 1) as u64))
                                .await;
                        }
                    }
                }
            }
        }

        Err(last_err.unwrap_or_else(|| {
            AppError::Message(format!("Failed to download {}", urls[0]))
        }))
    }

    async fn fetch_and_verify(
        &self,
        url: &str,
        dest: &Path,
        expected_sha1: Option<&str>,
        expected_sha256: Option<&str>,
    ) -> AppResult<u64> {
        let resp = tokio::time::timeout(Duration::from_secs(30), self.client.get(url).send())
            .await
            .map_err(|_| AppError::Message(format!("Connection timed out for {}", url)))??;

        if !resp.status().is_success() {
            return Err(AppError::Message(format!(
                "HTTP {} downloading {}",
                resp.status(),
                url
            )));
        }

        let base_name = dest
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("download");
        let tmp_path = dest.with_file_name(format!(
            "{}.{}.tmp_part",
            base_name,
            uuid::Uuid::new_v4().simple()
        ));

        let mut file = tokio::fs::File::create(&tmp_path).await?;
        let mut sha1_hasher = expected_sha1.map(|_| Sha1::new());
        let mut sha256_hasher = expected_sha256.map(|_| Sha256::new());
        let mut total_written: u64 = 0;

        let mut stream = resp.bytes_stream();
        while let Some(chunk_step) = tokio::time::timeout(Duration::from_secs(45), stream.next())
            .await
            .map_err(|_| {
                let _ = std::fs::remove_file(&tmp_path);
                AppError::Message(format!("Stream read timed out while downloading {}", url))
            })?
        {
            let chunk = match chunk_step {
                Ok(c) => c,
                Err(e) => {
                    drop(file);
                    let _ = tokio::fs::remove_file(&tmp_path).await;
                    return Err(AppError::Message(format!(
                        "Stream error downloading {}: {}",
                        url, e
                    )));
                }
            };

            if let Err(e) = file.write_all(&chunk).await {
                drop(file);
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(AppError::from(e));
            }
            if let Some(ref mut h) = sha1_hasher {
                h.update(&chunk);
            }
            if let Some(ref mut h) = sha256_hasher {
                h.update(&chunk);
            }
            total_written += chunk.len() as u64;
        }

        file.flush().await?;
        drop(file);

        if let (Some(expected), Some(hasher)) = (expected_sha1, sha1_hasher) {
            let actual = hex::encode(hasher.finalize());
            if !actual.eq_ignore_ascii_case(expected) {
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(AppError::Message(format!(
                    "SHA-1 mismatch for {}: expected {}, got {}",
                    url, expected, actual
                )));
            }
        }

        if let (Some(expected), Some(hasher)) = (expected_sha256, sha256_hasher) {
            let actual = hex::encode(hasher.finalize());
            if !actual.eq_ignore_ascii_case(expected) {
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(AppError::Message(format!(
                    "SHA-256 mismatch for {}: expected {}, got {}",
                    url, expected, actual
                )));
            }
        }

        if tokio::fs::rename(&tmp_path, dest).await.is_err() {
            if let Err(copy_err) = tokio::fs::copy(&tmp_path, dest).await {
                let _ = tokio::fs::remove_file(&tmp_path).await;
                return Err(AppError::from(copy_err));
            }
            let _ = tokio::fs::remove_file(&tmp_path).await;
        }

        Ok(total_written)
    }

    pub async fn download_all(
        &self,
        items: Vec<DownloadItem>,
        app: Option<&tauri::AppHandle>,
        task_id: &str,
        title: &str,
    ) -> AppResult<()> {
        let mirrored: Vec<MirroredDownloadItem> = items
            .into_iter()
            .map(|item| MirroredDownloadItem {
                urls: vec![item.url],
                dest: item.dest,
                sha1: item.sha1,
                size: item.size,
            })
            .collect();
        self.download_all_mirrored(mirrored, app, task_id, title)
            .await
    }

    pub async fn download_all_mirrored(
        &self,
        items: Vec<MirroredDownloadItem>,
        app: Option<&tauri::AppHandle>,
        task_id: &str,
        title: &str,
    ) -> AppResult<()> {
        let total_files = items.len();
        if total_files == 0 {
            if let Some(app_handle) = app {
                let _ = app_handle.emit(
                    "download-progress",
                    DownloadTaskProgress {
                        task_id: task_id.to_string(),
                        title: title.to_string(),
                        completed_files: 0,
                        total_files: 0,
                        bytes_downloaded: 0,
                        total_bytes: 0,
                        speed_bps: 0,
                        status: "completed".to_string(),
                    },
                );
            }
            return Ok(());
        }

        let total_bytes: u64 = items.iter().filter_map(|i| i.size).sum();
        let completed_files = Arc::new(AtomicUsize::new(0));
        let bytes_downloaded = Arc::new(AtomicU64::new(0));
        let semaphore = Arc::new(Semaphore::new(self.concurrency.max(1)));
        let started_at = Instant::now();
        let last_emit_ms = Arc::new(AtomicU64::new(0));

        if let Some(app_handle) = app {
            let _ = app_handle.emit(
                "download-progress",
                DownloadTaskProgress {
                    task_id: task_id.to_string(),
                    title: title.to_string(),
                    completed_files: 0,
                    total_files,
                    bytes_downloaded: 0,
                    total_bytes,
                    speed_bps: 0,
                    status: "downloading".to_string(),
                },
            );
        }

        let futures = items.into_iter().map(|item| {
            let sem = semaphore.clone();
            let engine = self.clone();
            let completed_ref = completed_files.clone();
            let bytes_ref = bytes_downloaded.clone();
            let last_emit_ref = last_emit_ms.clone();
            let app_cloned = app.cloned();
            let task_id_owned = task_id.to_string();
            let title_owned = title.to_string();

            async move {
                let _permit = sem
                    .acquire()
                    .await
                    .map_err(|e| AppError::Message(format!("Semaphore closed: {}", e)))?;

                // Fast skip if file exists and matches sha1 or expected size
                let already_ok = if item.dest.exists() {
                    if let Some(ref sha1) = item.sha1 {
                        verify_file_sha1(&item.dest, sha1).await.unwrap_or(false)
                    } else if let Some(sz) = item.size {
                        tokio::fs::metadata(&item.dest)
                            .await
                            .map(|m| m.len() == sz && sz > 0)
                            .unwrap_or(false)
                    } else {
                        false
                    }
                } else {
                    false
                };

                let downloaded_len = if already_ok {
                    tokio::fs::metadata(&item.dest)
                        .await
                        .map(|m| m.len())
                        .unwrap_or(item.size.unwrap_or(0))
                } else {
                    engine
                        .download_file_with_mirrors(&item.urls, &item.dest, item.sha1.as_deref(), None)
                        .await?
                };

                let done = completed_ref.fetch_add(1, Ordering::SeqCst) + 1;
                let total_dl = bytes_ref.fetch_add(downloaded_len, Ordering::SeqCst) + downloaded_len;

                if let Some(ref app_handle) = app_cloned {
                    let elapsed_ms = started_at.elapsed().as_millis() as u64;
                    let prev_ms = last_emit_ref.load(Ordering::Relaxed);
                    if done == total_files || elapsed_ms.saturating_sub(prev_ms) >= 150 {
                        last_emit_ref.store(elapsed_ms, Ordering::Relaxed);
                        let speed_bps = if elapsed_ms > 0 {
                            total_dl.saturating_mul(1000) / elapsed_ms
                        } else {
                            0
                        };
                        let _ = app_handle.emit(
                            "download-progress",
                            DownloadTaskProgress {
                                task_id: task_id_owned,
                                title: title_owned,
                                completed_files: done,
                                total_files,
                                bytes_downloaded: total_dl,
                                total_bytes: total_bytes.max(total_dl),
                                speed_bps,
                                status: "downloading".to_string(),
                            },
                        );
                    }
                }

                Ok::<(), AppError>(())
            }
            .boxed()
        });

        let results = join_all(futures).await;
        for res in results {
            if let Err(err) = res {
                if let Some(app_handle) = app {
                    let _ = app_handle.emit(
                        "download-progress",
                        DownloadTaskProgress {
                            task_id: task_id.to_string(),
                            title: title.to_string(),
                            completed_files: completed_files.load(Ordering::Relaxed),
                            total_files,
                            bytes_downloaded: bytes_downloaded.load(Ordering::Relaxed),
                            total_bytes,
                            speed_bps: 0,
                            status: "error".to_string(),
                        },
                    );
                }
                return Err(err);
            }
        }

        if let Some(app_handle) = app {
            let total_dl = bytes_downloaded.load(Ordering::Relaxed);
            let elapsed_ms = started_at.elapsed().as_millis().max(1) as u64;
            let _ = app_handle.emit(
                "download-progress",
                DownloadTaskProgress {
                    task_id: task_id.to_string(),
                    title: title.to_string(),
                    completed_files: total_files,
                    total_files,
                    bytes_downloaded: total_dl,
                    total_bytes: total_bytes.max(total_dl),
                    speed_bps: total_dl.saturating_mul(1000) / elapsed_ms,
                    status: "completed".to_string(),
                },
            );
        }

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hash_helpers() {
        let data = b"minecraft-launcher";
        let s1 = compute_sha1(data);
        let s256 = compute_sha256(data);
        assert_eq!(s1.len(), 40);
        assert_eq!(s256.len(), 64);
        assert_eq!(compute_sha1(b"hello"), "aaf4c61ddcc5e8a2dabede0f3b482cd9aea9434d");
    }
}
