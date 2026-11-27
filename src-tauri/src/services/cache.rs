use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize)]
struct DiskCacheEnvelope<T> {
    cached_at_unix: u64,
    data: T,
}

static MEMORY_CACHE: OnceLock<Mutex<HashMap<String, (u64, String)>>> = OnceLock::new();

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn mem_cache() -> &'static Mutex<HashMap<String, (u64, String)>> {
    MEMORY_CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn sanitize_key(key: &str) -> String {
    key.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

fn cache_file_path(data_root: &Path, key: &str) -> PathBuf {
    data_root
        .join("shared")
        .join("cache")
        .join(format!("{}.json", sanitize_key(key)))
}

/// Reads a cached JSON value from RAM or disk (`shared/cache/{key}.json`).
/// If `allow_stale` is true (offline fallback), returns expired cache entries too.
pub fn read_cached_json<T: DeserializeOwned + Serialize>(
    data_root: &Path,
    key: &str,
    ttl_secs: u64,
    allow_stale: bool,
) -> Option<T> {
    let now = now_unix();

    if let Ok(guard) = mem_cache().lock() {
        if let Some((ts, json)) = guard.get(key) {
            if allow_stale || now.saturating_sub(*ts) <= ttl_secs {
                if let Ok(parsed) = serde_json::from_str::<T>(json) {
                    return Some(parsed);
                }
            }
        }
    }

    let path = cache_file_path(data_root, key);
    if !path.is_file() {
        return None;
    }

    let raw = std::fs::read_to_string(&path).ok()?;
    let env: DiskCacheEnvelope<T> = serde_json::from_str(&raw).ok()?;
    if !allow_stale && now.saturating_sub(env.cached_at_unix) > ttl_secs {
        return None;
    }

    if let Ok(serialized) = serde_json::to_string(&env.data) {
        if let Ok(mut guard) = mem_cache().lock() {
            guard.insert(key.to_string(), (env.cached_at_unix, serialized));
        }
    }

    Some(env.data)
}

/// Writes a value to both the in-memory cache and `shared/cache/{key}.json`.
pub fn write_cached_json<T: Serialize>(data_root: &Path, key: &str, data: &T) {
    let now = now_unix();
    if let Ok(serialized) = serde_json::to_string(data) {
        if let Ok(mut guard) = mem_cache().lock() {
            guard.insert(key.to_string(), (now, serialized));
        }
    }

    let path = cache_file_path(data_root, key);
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let env = DiskCacheEnvelope {
        cached_at_unix: now,
        data,
    };
    if let Ok(raw) = serde_json::to_string(&env) {
        let _ = std::fs::write(&path, raw);
    }
}
