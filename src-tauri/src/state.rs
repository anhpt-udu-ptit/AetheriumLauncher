use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde_json::Value;

use crate::error::AppResult;
use crate::models::account::AccountProfile;
use crate::models::instance::InstanceConfig;
use crate::models::performance::HardwareProfile;
use crate::models::settings::LauncherSettings;

pub struct AppState {
    pub settings: Mutex<LauncherSettings>,
    pub accounts: Arc<Mutex<Vec<AccountProfile>>>,
    pub active_account_id: Mutex<Option<String>>,
    pub instances: Mutex<Vec<InstanceConfig>>,
    pub hardware_profile: Mutex<Option<HardwareProfile>>,
    pub active_game_pids: Mutex<HashSet<u32>>,
}

/// Writes `content` via a sibling `.tmp` file then atomically renames onto `path` so crashes cannot truncate live JSON.
fn atomic_write_str(path: &Path, content: &str) -> AppResult<()> {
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
        let (accounts, mut active_account_id): (Vec<AccountProfile>, Option<String>) =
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

        Self {
            settings: Mutex::new(settings),
            accounts: Arc::new(Mutex::new(accounts)),
            active_account_id: Mutex::new(active_account_id),
            instances: Mutex::new(instances),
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

        let accounts_payload = serde_json::json!({
            "active_account_id": active_account_id,
            "accounts": accounts,
        });
        atomic_write_str(
            &data_root.join("accounts.json"),
            &serde_json::to_string_pretty(&accounts_payload)?,
        )?;

        atomic_write_str(
            &data_root.join("instances.json"),
            &serde_json::to_string_pretty(&instances)?,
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
}
