use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::models::settings::JavaInstallation;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Determines the minimum recommended Java major version for a given Minecraft version.
///
/// - `<= 1.16.5` -> Java 8
/// - `1.17 ..= 1.20.4` -> Java 17
/// - `1.20.5 ..= 1.21.x` -> Java 21
/// - `>= 26.0` (2026+ releases) -> Java 25
pub fn required_java_major(mc_version: &str) -> u32 {
    let trimmed = mc_version.trim();
    if trimmed.is_empty() {
        return 17;
    }

    // Handle Mojang snapshot identifiers such as "26w..." (Java 25), "24w14a" (Java 21), "23w51b" (Java 17).
    let lower = trimmed.to_ascii_lowercase();
    if let Some((yy_str, rest)) = lower.split_once('w') {
        if yy_str.len() == 2
            && yy_str.chars().all(|c| c.is_ascii_digit())
            && rest.chars().next().is_some_and(|c| c.is_ascii_digit())
        {
            if let Ok(yy) = yy_str.parse::<u32>() {
                if yy >= 26 {
                    return 25;
                }
                if yy >= 24 {
                    return 21;
                }
                if yy >= 21 {
                    return 17;
                }
                return 8;
            }
        }
    }

    // Strip pre-release / rc / loader suffixes (e.g., "1.20.5-pre1", "1.21-rc1").
    let core = lower
        .split(['-', '_', ' '])
        .next()
        .unwrap_or(&lower)
        .trim();

    let parts: Vec<u32> = core
        .split('.')
        .filter_map(|p| p.parse::<u32>().ok())
        .collect();

    if parts.is_empty() {
        return 17;
    }

    let major = parts[0];
    let minor = parts.get(1).copied().unwrap_or(0);
    let patch = parts.get(2).copied().unwrap_or(0);

    if major == 0 {
        return 8;
    }
    if major >= 26 {
        return 25;
    }
    if major >= 2 {
        return 21;
    }

    // Minecraft 1.x
    if minor <= 16 {
        8
    } else if minor <= 19 {
        17
    } else if minor == 20 {
        if patch >= 5 {
            21
        } else {
            17
        }
    } else {
        21
    }
}

/// Parses a Java version string such as `"1.8.0_412"`, `"17.0.12"`, or `"21"` into its major version.
pub(crate) fn parse_java_major(version: &str) -> u32 {
    let cleaned = version
        .trim()
        .trim_matches('"')
        .split(['-', '+', '_'])
        .next()
        .unwrap_or("");
    let mut nums = cleaned.split('.').filter_map(|s| s.parse::<u32>().ok());
    match (nums.next(), nums.next()) {
        (Some(1), Some(minor)) => minor,
        (Some(major), _) => major,
        _ => 0,
    }
}

/// Reads optional `release` file in the JDK/JRE root directory (`{bin_parent}/release`).
fn read_release_metadata(bin_dir: &Path) -> (Option<String>, Option<String>, Option<String>) {
    let Some(home_dir) = bin_dir.parent() else {
        return (None, None, None);
    };
    let release_path = home_dir.join("release");
    let Ok(contents) = std::fs::read_to_string(release_path) else {
        return (None, None, None);
    };

    let mut version = None;
    let mut vendor = None;
    let mut arch = None;

    for line in contents.lines() {
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let val = v.trim().trim_matches('"').to_string();
        match k.trim() {
            "JAVA_VERSION" => version = Some(val),
            "IMPLEMENTOR" => vendor = Some(val),
            "OS_ARCH" => arch = Some(val),
            _ => {}
        }
    }

    (version, vendor, arch)
}

fn normalize_arch(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    if lower.contains("aarch64") || lower.contains("arm64") {
        "arm64".to_string()
    } else if lower.contains("64") || lower.contains("amd64") || lower.contains("x86_64") {
        "x64".to_string()
    } else if lower.contains("86") || lower.contains("32") {
        "x86".to_string()
    } else {
        "x64".to_string()
    }
}

fn detect_vendor_from_output(output: &str) -> String {
    let lower = output.to_ascii_lowercase();
    if lower.contains("temurin") || lower.contains("adoptium") {
        "Eclipse Adoptium".to_string()
    } else if lower.contains("microsoft") {
        "Microsoft".to_string()
    } else if lower.contains("zulu") || lower.contains("azul") {
        "Azul Zulu".to_string()
    } else if lower.contains("corretto") || lower.contains("amazon") {
        "Amazon Corretto".to_string()
    } else if lower.contains("liberica") || lower.contains("bellsoft") {
        "BellSoft Liberica".to_string()
    } else if lower.contains("hotspot") && lower.contains("java(tm)") {
        "Oracle".to_string()
    } else {
        "OpenJDK".to_string()
    }
}

/// Inspects a candidate `javaw.exe` or `java.exe` binary and returns `JavaInstallation` metadata.
pub(crate) fn inspect_java_executable(
    exe_path: &Path,
    is_managed: bool,
) -> Option<JavaInstallation> {
    if !exe_path.is_file() {
        return None;
    }

    let bin_dir = exe_path.parent()?;
    // Prefer `javaw.exe` as launch target on Windows to avoid spawning a console window,
    // while using `java.exe` to capture `-version` output (since `javaw.exe` emits no console text).
    let preferred_launch = if exe_path
        .file_name()
        .and_then(|n| n.to_str())
        .is_some_and(|n| n.eq_ignore_ascii_case("java.exe"))
    {
        let sibling_javaw = bin_dir.join("javaw.exe");
        if sibling_javaw.is_file() {
            sibling_javaw
        } else {
            exe_path.to_path_buf()
        }
    } else {
        exe_path.to_path_buf()
    };

    let probe_exe = {
        let sibling_java = bin_dir.join("java.exe");
        if sibling_java.is_file() {
            sibling_java
        } else {
            exe_path.to_path_buf()
        }
    };

    let (rel_ver, rel_vendor, rel_arch) = read_release_metadata(bin_dir);

    let mut cmd = Command::new(&probe_exe);
    cmd.arg("-version");
    #[cfg(windows)]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut parsed_version = rel_ver.clone();
    let mut parsed_arch = rel_arch.as_deref().map(normalize_arch);
    let mut parsed_vendor = rel_vendor;

    if let Ok(output) = cmd.output() {
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stderr),
            String::from_utf8_lossy(&output.stdout)
        );

        // Extract first quoted version token from e.g. `openjdk version "21.0.4" 2024-07-16`
        if let Some(first_quote) = combined.find('"') {
            let after = &combined[first_quote + 1..];
            if let Some(end_quote) = after.find('"') {
                let ver_token = after[..end_quote].trim();
                if !ver_token.is_empty() {
                    parsed_version = Some(ver_token.to_string());
                }
            }
        }

        if parsed_arch.is_none() {
            parsed_arch = Some(normalize_arch(&combined));
        }
        if parsed_vendor.is_none() {
            parsed_vendor = Some(detect_vendor_from_output(&combined));
        }
    }

    let version = parsed_version?;
    let major_version = parse_java_major(&version);
    if major_version == 0 {
        return None;
    }

    let arch_str = parsed_arch.unwrap_or_else(|| "x64".to_string());
    let vendor_str = parsed_vendor.unwrap_or_else(|| "OpenJDK".to_string());
    let vendor_lower = vendor_str.to_ascii_lowercase();
    let supports_zgc = major_version >= 21 && arch_str == "x64";
    // Eclipse Adoptium Windows builds typically exclude Shenandoah; Zulu/Corretto/Liberica/RedHat include it on 17+.
    let supports_shenandoah = major_version >= 17
        && arch_str == "x64"
        && (vendor_lower.contains("zulu")
            || vendor_lower.contains("azul")
            || vendor_lower.contains("corretto")
            || vendor_lower.contains("amazon")
            || vendor_lower.contains("liberica")
            || vendor_lower.contains("red hat"));

    Some(JavaInstallation {
        path: preferred_launch.to_string_lossy().to_string(),
        version,
        major_version,
        arch: arch_str,
        vendor: vendor_str,
        is_managed,
        supports_zgc,
        supports_shenandoah,
    })
}

/// Recursively finds `javaw.exe` / `java.exe` binaries under a root folder up to `max_depth`.
fn collect_java_bins_recursive(dir: &Path, depth: usize, max_depth: usize, out: &mut Vec<PathBuf>) {
    if depth > max_depth || !dir.is_dir() {
        return;
    }

    let javaw = dir.join("javaw.exe");
    let java = dir.join("java.exe");
    if javaw.is_file() {
        out.push(javaw);
        return;
    }
    if java.is_file() {
        out.push(java);
        return;
    }

    let bin_javaw = dir.join("bin").join("javaw.exe");
    let bin_java = dir.join("bin").join("java.exe");
    if bin_javaw.is_file() {
        out.push(bin_javaw);
        return;
    }
    if bin_java.is_file() {
        out.push(bin_java);
        return;
    }

    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                collect_java_bins_recursive(&path, depth + 1, max_depth, out);
            }
        }
    }
}

/// Scans managed launcher runtimes, `JAVA_HOME`, `PATH`, and common Windows JDK/JRE locations.
pub fn scan_all_java(data_root: &Path) -> Vec<JavaInstallation> {
    let mut candidates: Vec<(PathBuf, bool)> = Vec::new();

    // 1. Launcher-managed runtimes: data_root/shared/runtimes
    let managed_root = data_root.join("shared").join("runtimes");
    let mut managed_bins = Vec::new();
    collect_java_bins_recursive(&managed_root, 0, 4, &mut managed_bins);
    for p in managed_bins {
        candidates.push((p, true));
    }

    // 2. JAVA_HOME
    if let Ok(java_home) = std::env::var("JAVA_HOME") {
        let base = PathBuf::from(java_home.trim());
        candidates.push((base.join("bin").join("javaw.exe"), false));
        candidates.push((base.join("bin").join("java.exe"), false));
    }

    // 3. PATH entries
    if let Ok(path_var) = std::env::var("PATH") {
        for entry in std::env::split_paths(&path_var) {
            let javaw = entry.join("javaw.exe");
            let java = entry.join("java.exe");
            if javaw.is_file() {
                candidates.push((javaw, false));
            } else if java.is_file() {
                candidates.push((java, false));
            }
        }
    }

    // 4. Standard Windows JDK/JRE & Mojang runtime directories
    let mut system_roots: Vec<PathBuf> = vec![
        PathBuf::from(r"C:\Program Files\Eclipse Adoptium"),
        PathBuf::from(r"C:\Program Files (x86)\Eclipse Adoptium"),
        PathBuf::from(r"C:\Program Files\Java"),
        PathBuf::from(r"C:\Program Files (x86)\Java"),
        PathBuf::from(r"C:\Program Files\Microsoft"),
        PathBuf::from(r"C:\Program Files\Zulu"),
        PathBuf::from(r"C:\Program Files\Amazon Corretto"),
        PathBuf::from(r"C:\Program Files\BellSoft"),
        PathBuf::from(r"C:\Program Files\AdoptOpenJDK"),
        PathBuf::from(r"C:\Program Files (x86)\Minecraft Launcher\runtime"),
    ];

    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        system_roots.push(
            PathBuf::from(local_app_data)
                .join("Packages")
                .join("Microsoft.4297127D64EC6_8wekyb3d8bbwe")
                .join("LocalCache")
                .join("Local")
                .join("runtime"),
        );
    }
    if let Ok(app_data) = std::env::var("APPDATA") {
        system_roots.push(PathBuf::from(app_data).join(".minecraft").join("runtime"));
    }

    for root in system_roots {
        let mut found = Vec::new();
        collect_java_bins_recursive(&root, 0, 5, &mut found);
        for p in found {
            candidates.push((p, false));
        }
    }

    let mut seen: HashSet<String> = HashSet::new();
    let mut results: Vec<JavaInstallation> = Vec::new();

    for (cand_path, is_managed) in candidates {
        if let Some(info) = inspect_java_executable(&cand_path, is_managed) {
            let dedup_key = std::fs::canonicalize(&info.path)
                .unwrap_or_else(|_| PathBuf::from(&info.path))
                .to_string_lossy()
                .to_ascii_lowercase();

            if seen.insert(dedup_key) {
                results.push(info);
            }
        }
    }

    results.sort_by(|a, b| {
        b.is_managed
            .cmp(&a.is_managed)
            .then_with(|| b.major_version.cmp(&a.major_version))
            .then_with(|| a.path.cmp(&b.path))
    });

    results
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_required_java_major() {
        assert_eq!(required_java_major("1.12.2"), 8);
        assert_eq!(required_java_major("1.16.5"), 8);
        assert_eq!(required_java_major("1.20.1"), 17);
        assert_eq!(required_java_major("1.20.6"), 21);
        assert_eq!(required_java_major("1.21.4"), 21);

        // Additional boundary checks
        assert_eq!(required_java_major("1.8.9"), 8);
        assert_eq!(required_java_major("1.17.1"), 17);
        assert_eq!(required_java_major("1.20.4"), 17);
        assert_eq!(required_java_major("1.20.5"), 21);
        assert_eq!(required_java_major("24w14a"), 21);
        assert_eq!(required_java_major("26.3"), 25);
        assert_eq!(required_java_major("26w02a"), 25);
    }

    #[test]
    fn test_parse_java_major() {
        assert_eq!(parse_java_major("1.8.0_412"), 8);
        assert_eq!(parse_java_major("17.0.12"), 17);
        assert_eq!(parse_java_major("21.0.5"), 21);
        assert_eq!(parse_java_major("21"), 21);
    }
}
