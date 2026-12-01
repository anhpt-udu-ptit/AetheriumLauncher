use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::AppResult;
use crate::models::performance::ProcessPriorityLevel;

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct OsBoostBackup {
    /// Maps executable path -> previous `UserGpuPreferences` string (`None` if key did not exist).
    #[serde(default)]
    pub gpu_preferences: BTreeMap<String, Option<String>>,
    /// Power plan GUID saved before switching to High Performance.
    #[serde(default)]
    pub previous_power_plan_guid: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OsBoostStatus {
    pub game_mode_enabled: Option<bool>,
    pub gpu_pref_entries_backed_up: usize,
    pub active_power_plan_guid: Option<String>,
    pub pending_power_plan_restore: bool,
    #[serde(default)]
    pub background_fps_hogs: Vec<String>,
}

fn backup_file_path(data_root: &Path) -> PathBuf {
    data_root.join("os_boost_backup.json")
}

fn load_backup(data_root: &Path) -> OsBoostBackup {
    let p = backup_file_path(data_root);
    std::fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_backup(data_root: &Path, backup: &OsBoostBackup) -> AppResult<()> {
    std::fs::create_dir_all(data_root)?;
    let raw = serde_json::to_string_pretty(backup)?;
    std::fs::write(backup_file_path(data_root), raw)?;
    Ok(())
}

/// Collects both the launched Java binary (`java.exe`) and its sibling (`javaw.exe`)
/// so Windows DirectX GPU preference applies regardless of which binary is invoked.
fn collect_java_binary_targets(java_exe: &Path) -> Vec<String> {
    let mut targets = Vec::new();
    let canonical = std::fs::canonicalize(java_exe)
        .unwrap_or_else(|_| java_exe.to_path_buf())
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_string();
    if !canonical.is_empty() {
        targets.push(canonical);
    }

    if let Some(parent) = java_exe.parent() {
        for name in ["java.exe", "javaw.exe"] {
            let sibling = parent.join(name);
            if sibling.is_file() {
                let s = std::fs::canonicalize(&sibling)
                    .unwrap_or(sibling)
                    .to_string_lossy()
                    .trim_start_matches(r"\\?\")
                    .to_string();
                if !targets.iter().any(|t| t.eq_ignore_ascii_case(&s)) {
                    targets.push(s);
                }
            }
        }
    }
    targets
}

/// Sets HKCU `DirectX\UserGpuPreferences` to `GpuPreference=2;` (High Performance GPU)
/// without requiring Administrator privileges, backing up previous values first.
pub fn apply_gpu_preference_for_java(data_root: &Path, java_exe: &Path) -> AppResult<usize> {
    #[cfg(target_os = "windows")]
    {
        let targets = collect_java_binary_targets(java_exe);
        let mut backup = load_backup(data_root);
        let mut applied = 0usize;

        for exe_path in targets {
            if !backup.gpu_preferences.contains_key(&exe_path) {
                let prev = read_hkcu_string(
                    "Software\\Microsoft\\DirectX\\UserGpuPreferences",
                    &exe_path,
                );
                backup.gpu_preferences.insert(exe_path.clone(), prev);
            }
            if write_hkcu_string(
                "Software\\Microsoft\\DirectX\\UserGpuPreferences",
                &exe_path,
                "GpuPreference=2;",
            ) {
                applied += 1;
            }
        }

        let _ = save_backup(data_root, &backup);
        Ok(applied)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (data_root, java_exe);
        Ok(0)
    }
}

/// Restores all backed-up HKCU `UserGpuPreferences` entries to their original state.
pub fn restore_gpu_preferences(data_root: &Path) -> AppResult<usize> {
    #[cfg(target_os = "windows")]
    {
        let mut backup = load_backup(data_root);
        let mut restored = 0usize;
        for (exe_path, prev) in std::mem::take(&mut backup.gpu_preferences) {
            match prev {
                Some(val) => {
                    if write_hkcu_string(
                        "Software\\Microsoft\\DirectX\\UserGpuPreferences",
                        &exe_path,
                        &val,
                    ) {
                        restored += 1;
                    }
                }
                None => {
                    if delete_hkcu_value(
                        "Software\\Microsoft\\DirectX\\UserGpuPreferences",
                        &exe_path,
                    ) {
                        restored += 1;
                    }
                }
            }
        }
        save_backup(data_root, &backup)?;
        Ok(restored)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = data_root;
        Ok(0)
    }
}

/// Applies safe process priority (`Normal` / `AboveNormal` / `High`, never `Realtime`)
/// and optional P-Core affinity mask (only when >= 4 logical threads).
pub fn apply_process_priority_and_affinity(
    pid: u32,
    priority: ProcessPriorityLevel,
    p_core_mask: Option<u64>,
) -> Vec<String> {
    let mut notes = Vec::new();
    if pid == 0 {
        return notes;
    }

    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::Threading::{
            OpenProcess, SetPriorityClass, SetProcessAffinityMask, ABOVE_NORMAL_PRIORITY_CLASS,
            HIGH_PRIORITY_CLASS, NORMAL_PRIORITY_CLASS, PROCESS_QUERY_LIMITED_INFORMATION,
            PROCESS_SET_INFORMATION,
        };

        let Ok(handle) = (unsafe {
            OpenProcess(
                PROCESS_SET_INFORMATION | PROCESS_QUERY_LIMITED_INFORMATION,
                false,
                pid,
            )
        }) else {
            return notes;
        };

        let class = match priority {
            ProcessPriorityLevel::Normal => NORMAL_PRIORITY_CLASS,
            ProcessPriorityLevel::AboveNormal => ABOVE_NORMAL_PRIORITY_CLASS,
            ProcessPriorityLevel::High => HIGH_PRIORITY_CLASS,
        };

        if unsafe { SetPriorityClass(handle, class) }.is_ok() {
            notes.push(format!("Process priority set to {:?} (PID {}).", priority, pid));
        }

        if let Some(mask) = p_core_mask {
            if mask.count_ones() >= 4 {
                if unsafe { SetProcessAffinityMask(handle, mask as usize) }.is_ok() {
                    notes.push(format!(
                        "Pinned to {} P-Core logical threads (mask 0x{:X}).",
                        mask.count_ones(),
                        mask
                    ));
                }
            }
        }

        unsafe {
            let _ = CloseHandle(handle);
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = (priority, p_core_mask);
    }

    notes
}

/// Switches to Windows High Performance Power Plan (`GUID_MIN_POWER_SAVINGS`) if available,
/// storing the previous active GUID in `os_boost_backup.json` for safe automatic restoration.
pub fn activate_high_perf_power_plan(data_root: &Path) -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        use windows::core::GUID;
        use windows::Win32::System::Power::PowerSetActiveScheme;

        let current_guid = get_active_power_plan_guid()?;
        let high_perf = GUID::from_u128(0x8c5e7fda_e8bf_4a96_9a85_a6e23a8c635c);
        let high_perf_str = format_guid(&high_perf);

        if current_guid.eq_ignore_ascii_case(&high_perf_str) {
            return None;
        }

        let mut backup = load_backup(data_root);
        if backup.previous_power_plan_guid.is_none() {
            backup.previous_power_plan_guid = Some(current_guid.clone());
            let _ = save_backup(data_root, &backup);
        }

        let res = unsafe { PowerSetActiveScheme(None, Some(&high_perf)) };
        if res.0 == 0 {
            Some(high_perf_str)
        } else {
            // High Performance plan may not exist on Modern Standby laptops; clear pending restore.
            backup.previous_power_plan_guid = None;
            let _ = save_backup(data_root, &backup);
            None
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = data_root;
        None
    }
}

/// Restores the previously active Windows Power Plan if one was saved before game launch.
pub fn restore_power_plan(data_root: &Path) -> bool {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::Power::PowerSetActiveScheme;

        let mut backup = load_backup(data_root);
        let Some(prev_str) = backup.previous_power_plan_guid.take() else {
            return false;
        };
        let _ = save_backup(data_root, &backup);

        if let Some(guid) = parse_guid_str(&prev_str) {
            let res = unsafe { PowerSetActiveScheme(None, Some(&guid)) };
            return res.0 == 0;
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = data_root;
        false
    }
}

/// Asks Windows to trim unused pages from the Launcher's own working set during Hibernation.
pub fn trim_launcher_working_set() {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::ProcessStatus::K32EmptyWorkingSet;
        use windows::Win32::System::Threading::GetCurrentProcess;

        unsafe {
            let _ = K32EmptyWorkingSet(GetCurrentProcess());
        }
    }
}

#[cfg(target_os = "windows")]
#[link(name = "winmm")]
extern "system" {
    fn timeBeginPeriod(uPeriod: u32) -> u32;
    fn timeEndPeriod(uPeriod: u32) -> u32;
}

/// Requests Windows 1ms multimedia timer resolution while Minecraft runs to stabilize frametimes.
pub fn begin_high_res_timer() -> bool {
    #[cfg(target_os = "windows")]
    {
        unsafe { timeBeginPeriod(1) == 0 }
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

/// Restores Windows default timer resolution after Minecraft exits.
pub fn end_high_res_timer() {
    #[cfg(target_os = "windows")]
    {
        unsafe {
            let _ = timeEndPeriod(1);
        }
    }
}

/// Pure classifier mapping running process image names to human-readable FPS-hogging apps.
pub fn classify_background_fps_hogs(process_names: &[&str]) -> Vec<String> {
    let mut found: Vec<&'static str> = Vec::new();
    for raw in process_names {
        let lower = raw.trim().to_ascii_lowercase();
        let label = match lower.as_str() {
            "wallpaper32.exe" | "wallpaper64.exe" => Some("Wallpaper Engine"),
            "obs64.exe" | "obs32.exe" => Some("OBS Studio"),
            "overwolf.exe" | "overwolfbrowser.exe" => Some("Overwolf"),
            "discord.exe" => Some("Discord (Hardware Accel/Overlay)"),
            "chrome.exe" | "msedge.exe" | "brave.exe" | "opera.exe" => Some("Browser (Chrome/Edge)"),
            _ => None,
        };
        if let Some(name) = label {
            if !found.contains(&name) {
                found.push(name);
            }
        }
    }
    found.into_iter().map(|s| s.to_string()).collect()
}

/// Detects running background applications on Windows that commonly consume GPU/frametime budget.
pub fn detect_background_fps_hogs() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        let Ok(output) = std::process::Command::new("tasklist")
            .args(["/FO", "CSV", "/NH"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        else {
            return Vec::new();
        };
        if !output.status.success() {
            return Vec::new();
        }
        let stdout = String::from_utf8_lossy(&output.stdout);
        let mut names: Vec<String> = Vec::new();
        for line in stdout.lines() {
            let trimmed = line.trim();
            if let Some(stripped) = trimmed.strip_prefix('"') {
                if let Some(end_q) = stripped.find('"') {
                    names.push(stripped[..end_q].to_string());
                }
            }
        }
        let refs: Vec<&str> = names.iter().map(|s| s.as_str()).collect();
        classify_background_fps_hogs(&refs)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

pub fn get_os_boost_status(data_root: &Path) -> OsBoostStatus {
    let backup = load_backup(data_root);
    let background_fps_hogs = detect_background_fps_hogs();
    #[cfg(target_os = "windows")]
    {
        let game_mode = read_hkcu_dword("Software\\Microsoft\\GameBar", "AllowAutoGameMode")
            .map(|v| v != 0);
        let active_plan = get_active_power_plan_guid();
        OsBoostStatus {
            game_mode_enabled: game_mode,
            gpu_pref_entries_backed_up: backup.gpu_preferences.len(),
            active_power_plan_guid: active_plan,
            pending_power_plan_restore: backup.previous_power_plan_guid.is_some(),
            background_fps_hogs,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        OsBoostStatus {
            game_mode_enabled: None,
            gpu_pref_entries_backed_up: backup.gpu_preferences.len(),
            active_power_plan_guid: None,
            pending_power_plan_restore: backup.previous_power_plan_guid.is_some(),
            background_fps_hogs,
        }
    }
}

#[cfg(target_os = "windows")]
fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(target_os = "windows")]
fn read_hkcu_string(subkey: &str, value_name: &str) -> Option<String> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
        REG_VALUE_TYPE,
    };

    let sub_w = to_wide(subkey);
    let val_w = to_wide(value_name);
    let mut hkey = HKEY::default();

    unsafe {
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
        .is_err()
        {
            return None;
        }
        let mut len: u32 = 0;
        let mut kind = REG_VALUE_TYPE::default();
        let res = RegQueryValueExW(
            hkey,
            PCWSTR(val_w.as_ptr()),
            None,
            Some(&mut kind),
            None,
            Some(&mut len),
        );
        if res.is_err() || len == 0 {
            let _ = RegCloseKey(hkey);
            return None;
        }
        let mut buf = vec![0u8; len as usize];
        let res2 = RegQueryValueExW(
            hkey,
            PCWSTR(val_w.as_ptr()),
            None,
            Some(&mut kind),
            Some(buf.as_mut_ptr()),
            Some(&mut len),
        );
        let _ = RegCloseKey(hkey);
        if res2.is_err() {
            return None;
        }
        let u16s: Vec<u16> = buf
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        let end = u16s.iter().position(|&c| c == 0).unwrap_or(u16s.len());
        Some(String::from_utf16_lossy(&u16s[..end]))
    }
}

#[cfg(target_os = "windows")]
fn read_hkcu_dword(subkey: &str, value_name: &str) -> Option<u32> {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
        REG_VALUE_TYPE,
    };

    let sub_w = to_wide(subkey);
    let val_w = to_wide(value_name);
    let mut hkey = HKEY::default();
    unsafe {
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
        .is_err()
        {
            return None;
        }
        let mut val: u32 = 0;
        let mut len: u32 = 4;
        let mut kind = REG_VALUE_TYPE::default();
        let res = RegQueryValueExW(
            hkey,
            PCWSTR(val_w.as_ptr()),
            None,
            Some(&mut kind),
            Some(&mut val as *mut u32 as *mut u8),
            Some(&mut len),
        );
        let _ = RegCloseKey(hkey);
        if res.is_ok() {
            Some(val)
        } else {
            None
        }
    }
}

#[cfg(target_os = "windows")]
fn write_hkcu_string(subkey: &str, value_name: &str, data: &str) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegCreateKeyExW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
        REG_OPTION_NON_VOLATILE, REG_SZ,
    };

    let sub_w = to_wide(subkey);
    let val_w = to_wide(value_name);
    let data_w = to_wide(data);
    let data_bytes: Vec<u8> = data_w.iter().flat_map(|c| c.to_le_bytes()).collect();
    let mut hkey = HKEY::default();

    unsafe {
        if RegCreateKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            Some(0),
            None,
            REG_OPTION_NON_VOLATILE,
            KEY_WRITE,
            None,
            &mut hkey,
            None,
        )
        .is_err()
        {
            return false;
        }
        let ok = RegSetValueExW(
            hkey,
            PCWSTR(val_w.as_ptr()),
            Some(0),
            REG_SZ,
            Some(&data_bytes),
        )
        .is_ok();
        let _ = RegCloseKey(hkey);
        ok
    }
}

#[cfg(target_os = "windows")]
fn delete_hkcu_value(subkey: &str, value_name: &str) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegDeleteValueW, RegOpenKeyExW, HKEY, HKEY_CURRENT_USER, KEY_WRITE,
    };

    let sub_w = to_wide(subkey);
    let val_w = to_wide(value_name);
    let mut hkey = HKEY::default();

    unsafe {
        if RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(sub_w.as_ptr()),
            Some(0),
            KEY_WRITE,
            &mut hkey,
        )
        .is_err()
        {
            return false;
        }
        let ok = RegDeleteValueW(hkey, PCWSTR(val_w.as_ptr())).is_ok();
        let _ = RegCloseKey(hkey);
        ok
    }
}

#[cfg(target_os = "windows")]
fn format_guid(g: &windows::core::GUID) -> String {
    format!(
        "{:08x}-{:04x}-{:04x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        g.data1,
        g.data2,
        g.data3,
        g.data4[0],
        g.data4[1],
        g.data4[2],
        g.data4[3],
        g.data4[4],
        g.data4[5],
        g.data4[6],
        g.data4[7],
    )
}

#[cfg(target_os = "windows")]
fn parse_guid_str(s: &str) -> Option<windows::core::GUID> {
    let hex_only: String = s.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if hex_only.len() != 32 {
        return None;
    }
    let val = u128::from_str_radix(&hex_only, 16).ok()?;
    Some(windows::core::GUID::from_u128(val))
}

#[cfg(target_os = "windows")]
fn get_active_power_plan_guid() -> Option<String> {
    use windows::core::GUID;
    use windows::Win32::Foundation::{HLOCAL, LocalFree};
    use windows::Win32::System::Power::PowerGetActiveScheme;

    let mut ptr: *mut GUID = std::ptr::null_mut();
    unsafe {
        let res = PowerGetActiveScheme(None, &mut ptr);
        if res.0 != 0 || ptr.is_null() {
            return None;
        }
        let formatted = format_guid(&*ptr);
        let _ = LocalFree(Some(HLOCAL(ptr as *mut std::ffi::c_void)));
        Some(formatted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_collect_java_binary_targets_covers_java_and_javaw() {
        let root = std::env::temp_dir().join(format!(
            "mc_osboost_test_{}",
            uuid::Uuid::new_v4().simple()
        ));
        let bin = root.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        let java_exe = bin.join("java.exe");
        let javaw_exe = bin.join("javaw.exe");
        std::fs::write(&java_exe, b"stub").unwrap();
        std::fs::write(&javaw_exe, b"stub").unwrap();

        let targets = collect_java_binary_targets(&java_exe);
        assert_eq!(targets.len(), 2);
        assert!(targets.iter().any(|t| t.to_ascii_lowercase().ends_with("java.exe")));
        assert!(targets.iter().any(|t| t.to_ascii_lowercase().ends_with("javaw.exe")));

        let status = get_os_boost_status(&root);
        assert_eq!(status.gpu_pref_entries_backed_up, 0);
        assert!(!status.pending_power_plan_restore);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_classify_background_fps_hogs_dedups_and_ignores_benign() {
        let hogs = classify_background_fps_hogs(&[
            "explorer.exe",
            "wallpaper64.exe",
            "wallpaper32.exe",
            "obs64.exe",
            "chrome.exe",
            "msedge.exe",
            "notepad.exe",
        ]);
        assert_eq!(
            hogs,
            vec![
                "Wallpaper Engine".to_string(),
                "OBS Studio".to_string(),
                "Browser (Chrome/Edge)".to_string(),
            ]
        );
    }
}
