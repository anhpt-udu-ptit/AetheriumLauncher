use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use futures::future::join_all;
use sha1::{Digest as Sha1Digest, Sha1};
use sha2::Sha256;
use tauri::Emitter;
use tokio::sync::Semaphore;

use crate::error::{AppError, AppResult};
use crate::models::manifest::DownloadTaskProgress;

#[derive(Debug, Clone)]
pub struct DownloadItem {
    pub url: String,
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
    if !path.exists() {
        return Ok(false);
    }
    let bytes = tokio::fs::read(path).await?;
    Ok(compute_sha1(&bytes).eq_ignore_ascii_case(expected))
}

pub async fn verify_file_sha256(path: &Path, expected: &str) -> AppResult<bool> {
    if !path.exists() {
        return Ok(false);
    }
    let bytes = tokio::fs::read(path).await?;
    Ok(compute_sha256(&bytes).eq_ignore_ascii_case(expected))
}

#[derive(Clone)]
pub struct DownloadEngine {
    client: reqwest::Client,
    concurrency: usize,
}

impl DownloadEngine {
    pub fn new(concurrency: usize) -> Self {
        let client = reqwest::Client::builder()
            .user_agent("MC-Launcher/0.1.0 (Uiverse-Edition)")
            .connect_timeout(Duration::from_secs(20))
            .timeout(Duration::from_secs(120))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());

        Self {
            client,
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
        for attempt in 0..3 {
            match self
                .fetch_and_verify(url, dest, expected_sha1, expected_sha256)
                .await
            {
                Ok(len) => return Ok(len),
                Err(err) => {
                    last_err = Some(err);
                    if attempt < 2 {
                        tokio::time::sleep(Duration::from_millis(300 * (attempt + 1) as u64)).await;
                    }
                }
            }
        }

        Err(last_err.unwrap_or_else(|| AppError::Message(format!("Failed to download {}", url))))
    }

    async fn fetch_and_verify(
        &self,
        url: &str,
        dest: &Path,
        expected_sha1: Option<&str>,
        expected_sha256: Option<&str>,
    ) -> AppResult<u64> {
        let resp = self.client.get(url).send().await?;
        if !resp.status().is_success() {
            return Err(AppError::Message(format!(
                "HTTP {} downloading {}",
                resp.status(),
                url
            )));
        }
        let bytes = resp.bytes().await?;

        if let Some(expected) = expected_sha1 {
            let actual = compute_sha1(&bytes);
            if !actual.eq_ignore_ascii_case(expected) {
                return Err(AppError::Message(format!(
                    "SHA-1 mismatch for {}: expected {}, got {}",
                    url, expected, actual
                )));
            }
        }

        if let Some(expected) = expected_sha256 {
            let actual = compute_sha256(&bytes);
            if !actual.eq_ignore_ascii_case(expected) {
                return Err(AppError::Message(format!(
                    "SHA-256 mismatch for {}: expected {}, got {}",
                    url, expected, actual
                )));
            }
        }

        let tmp_path = dest.with_extension("tmp_part");
        tokio::fs::write(&tmp_path, &bytes).await?;
        if let Err(_) = tokio::fs::rename(&tmp_path, dest).await {
            tokio::fs::write(dest, &bytes).await?;
            let _ = tokio::fs::remove_file(&tmp_path).await;
        }

        Ok(bytes.len() as u64)
    }

    pub async fn download_all(
        &self,
        items: Vec<DownloadItem>,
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
                        .download_file(&item.url, &item.dest, item.sha1.as_deref(), None)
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
