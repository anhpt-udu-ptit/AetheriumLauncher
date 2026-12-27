use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::Value;

use crate::error::AppResult;
use crate::models::account::AccountProfile;
use crate::models::instance::InstanceConfig;
use crate::models::performance::HardwareProfile;
use crate::models::settings::LauncherSettings;
use crate::services::player_stats::{normalize_account_activity_key, AccountPlayActivity};

pub struct AppState {
    pub settings: Mutex<LauncherSettings>,
    pub accounts: Arc<Mutex<Vec<AccountProfile>>>,
    pub active_account_id: Mutex<Option<String>>,
    pub instances: Mutex<Vec<InstanceConfig>>,
    pub account_activity: Mutex<HashMap<String, AccountPlayActivity>>,
    pub hardware_profile: Mutex<Option<HardwareProfile>>,
    pub active_game_pids: Mutex<HashSet<u32>>,
}

const DPAPI_PREFIX: &str = "dpapi:";

#[cfg(windows)]
fn dpapi_protect(plaintext: &str) -> Option<String> {
    use base64::Engine as _;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let mut data = plaintext.as_bytes().to_vec();
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    let ok = unsafe {
        CryptProtectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok.is_err() || out_blob.pbData.is_null() {
        return None;
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let encoded = base64::engine::general_purpose::STANDARD.encode(slice);
    unsafe {
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut _)));
    }
    Some(format!("{}{}", DPAPI_PREFIX, encoded))
}

#[cfg(windows)]
fn dpapi_unprotect(stored: &str) -> Option<String> {
    use base64::Engine as _;
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let b64 = stored.strip_prefix(DPAPI_PREFIX)?;
    let mut cipher = base64::engine::general_purpose::STANDARD.decode(b64).ok()?;
    let in_blob = CRYPT_INTEGER_BLOB {
        cbData: cipher.len() as u32,
        pbData: cipher.as_mut_ptr(),
    };
    let mut out_blob = CRYPT_INTEGER_BLOB::default();
    let ok = unsafe {
        CryptUnprotectData(
            &in_blob,
            None,
            None,
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut out_blob,
        )
    };
    if ok.is_err() || out_blob.pbData.is_null() {
        return None;
    }
    let slice = unsafe { std::slice::from_raw_parts(out_blob.pbData, out_blob.cbData as usize) };
    let plain = String::from_utf8(slice.to_vec()).ok();
    unsafe {
        let _ = LocalFree(Some(HLOCAL(out_blob.pbData as *mut _)));
    }
    plain
}

#[cfg(not(windows))]
fn dpapi_protect(_plaintext: &str) -> Option<String> {
    None
}

#[cfg(not(windows))]
fn dpapi_unprotect(_stored: &str) -> Option<String> {
    None
}

fn protect_account_tokens(acc: &AccountProfile) -> AccountProfile {
    let mut out = acc.clone();
    if !out.access_token.is_empty()
        && out.access_token != "0"
        && !out.access_token.starts_with(DPAPI_PREFIX)
    {
        if let Some(enc) = dpapi_protect(&out.access_token) {
            out.access_token = enc;
        }
    }
    if let Some(ref rt) = out.refresh_token {
        if !rt.is_empty() && !rt.starts_with(DPAPI_PREFIX) {
            if let Some(enc) = dpapi_protect(rt) {
                out.refresh_token = Some(enc);
            }
        }
    }
    out
}

fn unprotect_account_tokens(mut acc: AccountProfile) -> AccountProfile {
    if acc.access_token.starts_with(DPAPI_PREFIX) {
        if let Some(plain) = dpapi_unprotect(&acc.access_token) {
            acc.access_token = plain;
        } else {
            acc.access_token.clear();
        }
    }
    if let Some(ref rt) = acc.refresh_token {
        if rt.starts_with(DPAPI_PREFIX) {
            acc.refresh_token = dpapi_unprotect(rt);
        }
    }
    acc
}

/// Writes `content` via a sibling `.tmp` file then atomically renames onto `path` so crashes cannot truncate live JSON.
pub(crate) fn atomic_write_str(path: &Path, content: &str) -> AppResult<()> {
    let tmp = path.with_extension(format!("tmp.{}", uuid::Uuid::new_v4().simple()));
    std::fs::write(&tmp, content)?;
    if std::fs::rename(&tmp, path).is_err() {
        std::fs::copy(&tmp, path)?;
        let _ = std::fs::remove_file(&tmp);
    }
    Ok(())
}

impl AppState {
    pub fn default_config_dir() -> PathBuf {
        dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("mc-launcher")
    }

    pub fn load_or_init() -> Self {
        let default_dir = Self::default_config_dir();
        let _ = std::fs::create_dir_all(&default_dir);

        let settings_path = default_dir.join("settings.json");
        let settings: LauncherSettings = std::fs::read_to_string(&settings_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let data_root = PathBuf::from(&settings.data_root);
        let _ = std::fs::create_dir_all(&data_root);
        let _ = std::fs::create_dir_all(data_root.join("shared").join("skins"));
        let _ = std::fs::create_dir_all(data_root.join("shared").join("runtimes"));
        let _ = std::fs::create_dir_all(data_root.join("shared").join("tools"));
        let _ = std::fs::create_dir_all(data_root.join("instances"));

        let accounts_path = data_root.join("accounts.json");
        let (raw_accounts, mut active_account_id): (Vec<AccountProfile>, Option<String>) =
            match std::fs::read_to_string(&accounts_path)
                .ok()
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
            {
                Some(Value::Object(map)) => {
                    let accs = map
                        .get("accounts")
                        .and_then(|v| v.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|item| {
                                    serde_json::from_value::<AccountProfile>(item.clone()).ok()
                                })
                                .collect::<Vec<_>>()
                        })
                        .unwrap_or_default();
                    let active = map
                        .get("active_account_id")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string());
                    (accs, active)
                }
                Some(Value::Array(arr)) => {
                    let accs = arr
                        .into_iter()
                        .filter_map(|item| serde_json::from_value::<AccountProfile>(item).ok())
                        .collect::<Vec<_>>();
                    (accs, None)
                }
                _ => (Vec::new(), None),
            };
        let needs_token_migration = raw_accounts.iter().any(|a| {
            (!a.access_token.is_empty()
                && a.access_token != "0"
                && !a.access_token.starts_with(DPAPI_PREFIX))
                || a.refresh_token
                    .as_deref()
                    .is_some_and(|rt| !rt.is_empty() && !rt.starts_with(DPAPI_PREFIX))
        });
        let accounts: Vec<AccountProfile> = raw_accounts
            .into_iter()
            .map(unprotect_account_tokens)
            .collect();
        if cfg!(windows) && needs_token_migration && accounts_path.is_file() {
            let protected: Vec<AccountProfile> =
                accounts.iter().map(protect_account_tokens).collect();
            if let Ok(json) = serde_json::to_string_pretty(&serde_json::json!({
                "active_account_id": active_account_id,
                "accounts": protected,
            })) {
                let _ = atomic_write_str(&accounts_path, &json);
            }
        }

        if active_account_id
            .as_deref()
            .is_none_or(|id| !accounts.iter().any(|a| a.id == id))
        {
            active_account_id = accounts.first().map(|a| a.id.clone());
        }

        let instances_path = data_root.join("instances.json");
        let instances: Vec<InstanceConfig> = std::fs::read_to_string(&instances_path)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        let activity_path = data_root.join("account_activity.json");
        let mut account_activity: HashMap<String, AccountPlayActivity> =
            std::fs::read_to_string(&activity_path)
                .ok()
                .and_then(|s| serde_json::from_str(&s).ok())
                .unwrap_or_default();

        // Migrate legacy global play_dates/total_sessions onto the active account once
        if account_activity.is_empty()
            && (!settings.play_dates.is_empty() || settings.total_sessions > 0)
        {
            let active_acc = active_account_id
                .as_deref()
                .and_then(|id| accounts.iter().find(|a| a.id == id))
                .or_else(|| accounts.first());
            let key = normalize_account_activity_key(
                active_acc.map(|a| a.uuid.as_str()),
                active_acc.map(|a| a.username.as_str()),
            );
            let mut migrated = AccountPlayActivity {
                total_sessions: settings.total_sessions,
                ..AccountPlayActivity::default()
            };
            for d in &settings.play_dates {
                migrated.daily_sessions.entry(d.trim().to_string()).or_insert(1);
            }
            account_activity.insert(key, migrated);
        }

        Self {
            settings: Mutex::new(settings),
            accounts: Arc::new(Mutex::new(accounts)),
            active_account_id: Mutex::new(active_account_id),
            instances: Mutex::new(instances),
            account_activity: Mutex::new(account_activity),
            hardware_profile: Mutex::new(None),
            active_game_pids: Mutex::new(HashSet::new()),
        }
    }

    pub fn load_accounts_and_instances_if_present(&self, new_root: &Path) {
        let _ = std::fs::create_dir_all(new_root);
        let _ = std::fs::create_dir_all(new_root.join("shared").join("skins"));
        let _ = std::fs::create_dir_all(new_root.join("shared").join("runtimes"));
        let _ = std::fs::create_dir_all(new_root.join("shared").join("tools"));
        let _ = std::fs::create_dir_all(new_root.join("instances"));

        let accounts_path = new_root.join("accounts.json");
        if accounts_path.is_file() {
            let (accounts, mut active_id): (Vec<AccountProfile>, Option<String>) =
                match std::fs::read_to_string(&accounts_path)
                    .ok()
                    .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                {
                    Some(Value::Object(map)) => {
                        let accs = map
                            .get("accounts")
                            .and_then(|v| v.as_array())
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|item| {
                                        serde_json::from_value::<AccountProfile>(item.clone()).ok()
                                    })
                                    .collect::<Vec<_>>()
                            })
                            .unwrap_or_default();
                        let active = map
                            .get("active_account_id")
                            .and_then(|v| v.as_str())
                            .map(|s| s.to_string());
                        (accs, active)
                    }
                    Some(Value::Array(arr)) => {
                        let accs = arr
                            .into_iter()
                            .filter_map(|item| serde_json::from_value::<AccountProfile>(item).ok())
                            .collect::<Vec<_>>();
                        (accs, None)
                    }
                    _ => (Vec::new(), None),
                };
            if active_id
                .as_deref()
                .is_none_or(|id| !accounts.iter().any(|a| a.id == id))
            {
                active_id = accounts.first().map(|a| a.id.clone());
            }
            let accounts: Vec<AccountProfile> = accounts
                .into_iter()
                .map(unprotect_account_tokens)
                .collect();
            *self.accounts.lock().unwrap() = accounts;
            *self.active_account_id.lock().unwrap() = active_id;
        }

        let instances_path = new_root.join("instances.json");
        if instances_path.is_file() {
            if let Ok(raw) = std::fs::read_to_string(&instances_path) {
                if let Ok(loaded) = serde_json::from_str::<Vec<InstanceConfig>>(&raw) {
                    *self.instances.lock().unwrap() = loaded;
                }
            }
        }

        let activity_path = new_root.join("account_activity.json");
        if activity_path.is_file() {
            if let Ok(raw) = std::fs::read_to_string(&activity_path) {
                if let Ok(loaded) = serde_json::from_str::<HashMap<String, AccountPlayActivity>>(&raw)
                {
                    *self.account_activity.lock().unwrap() = loaded;
                }
            }
        }
    }

    pub fn data_root(&self) -> PathBuf {
        let settings = self.settings.lock().unwrap();
        PathBuf::from(&settings.data_root)
    }

    pub fn get_active_account(&self) -> Option<AccountProfile> {
        let active_id = self.active_account_id.lock().unwrap().clone();
        let accounts = self.accounts.lock().unwrap();
        if let Some(id) = active_id {
            if let Some(found) = accounts.iter().find(|a| a.id == id) {
                return Some(found.clone());
            }
        }
        accounts.first().cloned()
    }

    pub fn get_instance(&self, instance_id: &str) -> AppResult<InstanceConfig> {
        let instances = self.instances.lock().unwrap();
        instances
            .iter()
            .find(|i| i.id == instance_id)
            .cloned()
            .ok_or_else(|| format!("Instance '{}' not found", instance_id).into())
    }

    pub fn save_all(&self) -> AppResult<()> {
        let settings = self.settings.lock().unwrap().clone();
        let accounts = self.accounts.lock().unwrap().clone();
        let active_account_id = self.active_account_id.lock().unwrap().clone();
        let instances = self.instances.lock().unwrap().clone();
        let account_activity = self.account_activity.lock().unwrap().clone();

        let default_dir = Self::default_config_dir();
        let data_root = PathBuf::from(&settings.data_root);
        std::fs::create_dir_all(&default_dir)?;
        std::fs::create_dir_all(&data_root)?;
        std::fs::create_dir_all(data_root.join("instances"))?;

        let settings_json = serde_json::to_string_pretty(&settings)?;
        atomic_write_str(&data_root.join("settings.json"), &settings_json)?;
        if data_root != default_dir {
            atomic_write_str(&default_dir.join("settings.json"), &settings_json)?;
        }

        let protected_accounts: Vec<AccountProfile> = accounts
            .iter()
            .map(protect_account_tokens)
            .collect();
        let accounts_payload = serde_json::json!({
            "active_account_id": active_account_id,
            "accounts": protected_accounts,
        });
        atomic_write_str(
            &data_root.join("accounts.json"),
            &serde_json::to_string_pretty(&accounts_payload)?,
        )?;

        atomic_write_str(
            &data_root.join("instances.json"),
            &serde_json::to_string_pretty(&instances)?,
        )?;

        atomic_write_str(
            &data_root.join("account_activity.json"),
            &serde_json::to_string_pretty(&account_activity)?,
        )?;

        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_atomic_write_str_replaces_without_leftover_tmp() {
        let dir = std::env::temp_dir().join(format!(
            "mc_state_atomic_{}",
            uuid::Uuid::new_v4().simple()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let target = dir.join("accounts.json");
        atomic_write_str(&target, "{\"v\":1}").unwrap();
        atomic_write_str(&target, "{\"v\":2}").unwrap();

        assert_eq!(std::fs::read_to_string(&target).unwrap(), "{\"v\":2}");
        let leftover = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .filter(|e| e.file_name().to_string_lossy().contains(".tmp."))
            .count();
        assert_eq!(leftover, 0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(windows)]
    #[test]
    fn test_dpapi_roundtrip() {
        let secret = "test-oauth-token-12345";
        let encrypted = dpapi_protect(secret).expect("dpapi_protect should succeed on Windows");
        assert!(encrypted.starts_with(DPAPI_PREFIX));
        assert!(!encrypted.contains(secret));
        let decrypted = dpapi_unprotect(&encrypted).expect("dpapi_unprotect should succeed");
        assert_eq!(decrypted, secret);
    }
}
