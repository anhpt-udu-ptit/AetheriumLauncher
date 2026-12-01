use serde::{Deserialize, Serialize};

use crate::models::instance::JvmPreset;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JvmFlagValidationResult {
    pub flags: Vec<String>,
    pub warnings: Vec<String>,
    pub conflicts_resolved: Vec<String>,
}

/// Build safe minimal flags used when Safe Fallback Mode is triggered after a JVM/early crash.
pub fn build_safe_fallback_flags(ram_mb: u32) -> Vec<String> {
    let safe_ram = ram_mb.clamp(1024, 4096);
    let xms = safe_ram.min(1024).max(512);
    vec![
        format!("-Xms{}M", xms),
        format!("-Xmx{}M", safe_ram),
        "-XX:+UseG1GC".to_string(),
    ]
}

/// Build JVM arguments tailored to the selected GC preset, RAM allocation (MB),
/// target Java major version, and optional custom flags (legacy convenience wrapper).
pub fn build_jvm_flags(
    preset: &JvmPreset,
    ram_mb: u32,
    java_major: u32,
    custom_args: &[String],
) -> Vec<String> {
    validate_and_merge_jvm_flags(preset, ram_mb, java_major, custom_args, true).flags
}

/// Full Phase 2 JVM Optimization Matrix + Conflict Checker & Deduplicator.
pub fn validate_and_merge_jvm_flags(
    preset: &JvmPreset,
    ram_mb: u32,
    java_major: u32,
    custom_args: &[String],
    supports_shenandoah: bool,
) -> JvmFlagValidationResult {
    let ram = ram_mb.max(512);
    let mut warnings: Vec<String> = Vec::new();
    let mut conflicts_resolved: Vec<String> = Vec::new();

    // 1. Generate preset base flags according to Java major version & capabilities.
    let mut base_flags: Vec<String> = Vec::new();
    match preset {
        JvmPreset::PvpLowLatency => {
            base_flags.push(format!("-Xms{}M", ram));
            base_flags.push(format!("-Xmx{}M", ram));
            base_flags.extend(pvp_low_latency_flags(ram, java_major));
        }
        JvmPreset::AikarG1GC => {
            base_flags.push(format!("-Xms{}M", ram));
            base_flags.push(format!("-Xmx{}M", ram));
            base_flags.extend(aikar_g1gc_flags(ram));
        }
        JvmPreset::GenerationalZGC => {
            base_flags.push(format!("-Xms{}M", ram));
            base_flags.push(format!("-Xmx{}M", ram));
            if java_major >= 23 {
                // Java 23+ makes generational ZGC default; Java 24 removes -XX:+ZGenerational.
                base_flags.extend([
                    "-XX:+UseZGC".to_string(),
                    "-XX:+AlwaysPreTouch".to_string(),
                    "-XX:+DisableExplicitGC".to_string(),
                    "-XX:+PerfDisableSharedMem".to_string(),
                    "-XX:ReservedCodeCacheSize=256M".to_string(),
                    "-XX:+TieredCompilation".to_string(),
                ]);
            } else if java_major >= 21 {
                base_flags.extend([
                    "-XX:+UseZGC".to_string(),
                    "-XX:+ZGenerational".to_string(),
                    "-XX:+AlwaysPreTouch".to_string(),
                    "-XX:+DisableExplicitGC".to_string(),
                    "-XX:+PerfDisableSharedMem".to_string(),
                    "-XX:ReservedCodeCacheSize=256M".to_string(),
                    "-XX:+TieredCompilation".to_string(),
                ]);
            } else {
                warnings.push(format!(
                    "Generational ZGC requires Java 21+ (detected Java {}); falling back to PvP Low-Latency G1GC.",
                    java_major
                ));
                base_flags.extend(pvp_low_latency_flags(ram, java_major));
            }
        }
        JvmPreset::Shenandoah => {
            base_flags.push(format!("-Xms{}M", ram));
            base_flags.push(format!("-Xmx{}M", ram));
            if supports_shenandoah && java_major >= 17 {
                base_flags.extend([
                    "-XX:+UnlockExperimentalVMOptions".to_string(),
                    "-XX:+UseShenandoahGC".to_string(),
                    "-XX:ShenandoahGCHeuristics=adaptive".to_string(),
                    "-XX:+AlwaysPreTouch".to_string(),
                    "-XX:+DisableExplicitGC".to_string(),
                    "-XX:+PerfDisableSharedMem".to_string(),
                    "-XX:ReservedCodeCacheSize=256M".to_string(),
                ]);
            } else {
                warnings.push(format!(
                    "Selected Java {} runtime does not support Shenandoah GC; falling back to PvP Low-Latency G1GC.",
                    java_major
                ));
                base_flags.extend(pvp_low_latency_flags(ram, java_major));
            }
        }
        JvmPreset::Standard => {
            let xms = ram.min(1024).max(512);
            base_flags.push(format!("-Xms{}M", xms));
            base_flags.push(format!("-Xmx{}M", ram));
            base_flags.push("-XX:+UseG1GC".to_string());
        }
        JvmPreset::Custom => {
            let has_xms = custom_args.iter().any(|arg| arg.trim().starts_with("-Xms"));
            let has_xmx = custom_args.iter().any(|arg| arg.trim().starts_with("-Xmx"));
            if !has_xms {
                base_flags.push(format!("-Xms{}M", ram.min(1024).max(512)));
            }
            if !has_xmx {
                base_flags.push(format!("-Xmx{}M", ram));
            }
        }
    }

    // 2. Sanitize custom args and detect conflicts with preset flags.
    let cleaned_custom: Vec<String> = custom_args
        .iter()
        .map(|a| a.trim())
        .filter(|a| !a.is_empty())
        .map(|a| a.to_string())
        .collect();

    let custom_has_gc = cleaned_custom.iter().any(|a| is_gc_selector_flag(a));
    let custom_has_xmx = cleaned_custom.iter().any(|a| a.starts_with("-Xmx"));
    let custom_has_xms = cleaned_custom.iter().any(|a| a.starts_with("-Xms"));

    let mut merged: Vec<String> = Vec::new();
    for flag in base_flags {
        if custom_has_gc && (is_gc_selector_flag(&flag) || is_gc_specific_tuning(&flag)) {
            conflicts_resolved.push(format!(
                "Removed preset GC flag '{}' because custom args specify a GC.",
                flag
            ));
            continue;
        }
        if custom_has_xmx && flag.starts_with("-Xmx") {
            conflicts_resolved.push(format!(
                "Removed preset '{}' in favor of custom -Xmx.",
                flag
            ));
            continue;
        }
        if custom_has_xms && flag.starts_with("-Xms") {
            conflicts_resolved.push(format!(
                "Removed preset '{}' in favor of custom -Xms.",
                flag
            ));
            continue;
        }
        merged.push(flag);
    }

    // 3. Filter incompatible custom flags per Java version and append.
    let mut seen_gc_in_custom: Option<String> = None;
    for flag in cleaned_custom {
        if flag == "-XX:+ZGenerational" && (java_major < 21 || java_major >= 24) {
            conflicts_resolved.push(format!(
                "Stripped incompatible flag '{}' on Java {}.",
                flag, java_major
            ));
            continue;
        }
        if flag == "-XX:+UseZGC" && java_major < 17 {
            conflicts_resolved.push(format!(
                "Stripped incompatible flag '{}' on Java {}.",
                flag, java_major
            ));
            continue;
        }
        if flag == "-XX:+UseShenandoahGC" && !supports_shenandoah {
            warnings.push(
                "Custom flag '-XX:+UseShenandoahGC' may fail on this JVM build (Shenandoah unsupported)."
                    .to_string(),
            );
        }
        if is_gc_selector_flag(&flag) {
            if let Some(ref prev) = seen_gc_in_custom {
                if prev != &flag {
                    conflicts_resolved.push(format!(
                        "Conflicting GC flags '{}' and '{}' in custom args; keeping '{}'.",
                        prev, flag, prev
                    ));
                    continue;
                }
            } else {
                seen_gc_in_custom = Some(flag.clone());
            }
        }
        if !merged.contains(&flag) {
            merged.push(flag);
        }
    }

    // 4. Validate -Xms <= -Xmx.
    let mut xms_idx: Option<(usize, u32)> = None;
    let mut xmx_val: Option<u32> = None;
    for (idx, flag) in merged.iter().enumerate() {
        if let Some(mb) = parse_heap_flag_mb(flag, "-Xms") {
            xms_idx = Some((idx, mb));
        } else if let Some(mb) = parse_heap_flag_mb(flag, "-Xmx") {
            xmx_val = Some(mb);
        }
    }
    if let (Some((idx, xms)), Some(xmx)) = (xms_idx, xmx_val) {
        if xms > xmx {
            conflicts_resolved.push(format!(
                "Clamped -Xms{}M down to -Xmx{}M because initial heap exceeded max heap.",
                xms, xmx
            ));
            merged[idx] = format!("-Xms{}M", xmx);
        }
    }

    JvmFlagValidationResult {
        flags: merged,
        warnings,
        conflicts_resolved,
    }
}

fn is_gc_selector_flag(flag: &str) -> bool {
    matches!(
        flag,
        "-XX:+UseG1GC"
            | "-XX:+UseZGC"
            | "-XX:+UseShenandoahGC"
            | "-XX:+UseParallelGC"
            | "-XX:+UseSerialGC"
            | "-XX:+UseConcMarkSweepGC"
    )
}

fn is_gc_specific_tuning(flag: &str) -> bool {
    flag.starts_with("-XX:G1")
        || flag.starts_with("-XX:Shenandoah")
        || flag == "-XX:+ZGenerational"
        || flag.starts_with("-XX:MaxGCPauseMillis=")
        || flag.starts_with("-XX:InitiatingHeapOccupancyPercent=")
}

fn parse_heap_flag_mb(flag: &str, prefix: &str) -> Option<u32> {
    let rest = flag.strip_prefix(prefix)?;
    if rest.is_empty() {
        return None;
    }
    let last = rest.chars().last()?;
    if last.eq_ignore_ascii_case(&'g') {
        rest[..rest.len() - 1]
            .parse::<u32>()
            .ok()
            .map(|g| g.saturating_mul(1024))
    } else if last.eq_ignore_ascii_case(&'m') {
        rest[..rest.len() - 1].parse::<u32>().ok()
    } else {
        None
    }
}

/// Client-tuned Low-Latency G1GC flags targeting 35ms max pause (instead of Aikar's 200ms server target).
fn pvp_low_latency_flags(ram_mb: u32, java_major: u32) -> Vec<String> {
    let region_size = if ram_mb >= 8192 { "16M" } else { "8M" };
    let mut flags = vec![
        "-XX:+UseG1GC".to_string(),
        "-XX:+UnlockExperimentalVMOptions".to_string(),
        "-XX:MaxGCPauseMillis=35".to_string(),
        "-XX:G1NewSizePercent=25".to_string(),
        "-XX:G1ReservePercent=20".to_string(),
        format!("-XX:G1HeapRegionSize={}", region_size),
        "-XX:+ParallelRefProcEnabled".to_string(),
        "-XX:+DisableExplicitGC".to_string(),
        "-XX:+PerfDisableSharedMem".to_string(),
        "-XX:ReservedCodeCacheSize=256M".to_string(),
        "-XX:+TieredCompilation".to_string(),
    ];

    if java_major >= 17 {
        flags.extend([
            "-XX:G1MaxNewSizePercent=40".to_string(),
            "-XX:G1MixedGCCountTarget=4".to_string(),
            "-XX:InitiatingHeapOccupancyPercent=20".to_string(),
            "-XX:+AlwaysPreTouch".to_string(),
            "-XX:+UseStringDeduplication".to_string(),
        ]);
    }

    flags
}

/// Safe LWJGL fast-path properties that disable runtime JNI bounds/debug checks
/// on modern LWJGL3 Minecraft builds (1.13+ / Java 17+) without modifying mods or configs.
pub fn build_lwjgl_and_driver_args(java_major: u32, mc_version: &str) -> Vec<String> {
    let minor = mc_version
        .trim()
        .split(['-', '_', ' '])
        .next()
        .unwrap_or("")
        .split('.')
        .nth(1)
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(21);

    if minor >= 13 || java_major >= 17 {
        vec![
            "-Dorg.lwjgl.util.NoChecks=true".to_string(),
            "-Dorg.lwjgl.util.Debug=false".to_string(),
        ]
    } else {
        vec!["-Dorg.lwjgl.util.Debug=false".to_string()]
    }
}

/// Vendor-level OpenGL threaded driver and VBlank-unlock environment variables.
pub fn build_gpu_driver_env_vars() -> Vec<(&'static str, &'static str)> {
    vec![
        ("__GL_THREADED_OPTIMIZATIONS", "1"),
        ("__GL_SYNC_TO_VBLANK", "0"),
        ("MESA_GLTHREAD", "true"),
        ("vblank_mode", "0"),
    ]
}

fn aikar_g1gc_flags(ram_mb: u32) -> Vec<String> {
    let high_mem = ram_mb >= 12288;
    vec![
        "-XX:+UseG1GC".to_string(),
        "-XX:+ParallelRefProcEnabled".to_string(),
        "-XX:MaxGCPauseMillis=200".to_string(),
        "-XX:+UnlockExperimentalVMOptions".to_string(),
        "-XX:+DisableExplicitGC".to_string(),
        "-XX:+AlwaysPreTouch".to_string(),
        format!(
            "-XX:G1NewSizePercent={}",
            if high_mem { 40 } else { 30 }
        ),
        format!(
            "-XX:G1MaxNewSizePercent={}",
            if high_mem { 50 } else { 40 }
        ),
        format!(
            "-XX:G1HeapRegionSize={}",
            if high_mem { "16M" } else { "8M" }
        ),
        format!(
            "-XX:G1ReservePercent={}",
            if high_mem { 15 } else { 20 }
        ),
        "-XX:G1HeapWastePercent=5".to_string(),
        "-XX:G1MixedGCCountTarget=4".to_string(),
        format!(
            "-XX:InitiatingHeapOccupancyPercent={}",
            if high_mem { 20 } else { 15 }
        ),
        "-XX:G1MixedGCLiveThresholdPercent=90".to_string(),
        "-XX:G1RSetUpdatingPauseTimePercent=5".to_string(),
        "-XX:SurvivorRatio=32".to_string(),
        "-XX:+PerfDisableSharedMem".to_string(),
        "-XX:MaxTenuringThreshold=1".to_string(),
        "-Dusing.aikars.flags=https://mcflags.emc.gs".to_string(),
        "-Daikars.new.flags=true".to_string(),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_pvp_low_latency_java8_vs_java17() {
        let j8 = validate_and_merge_jvm_flags(&JvmPreset::PvpLowLatency, 4096, 8, &[], false);
        assert!(j8.flags.contains(&"-XX:MaxGCPauseMillis=35".to_string()));
        assert!(!j8.flags.contains(&"-XX:+AlwaysPreTouch".to_string()));

        let j17 = validate_and_merge_jvm_flags(&JvmPreset::PvpLowLatency, 4096, 17, &[], false);
        assert!(j17.flags.contains(&"-XX:MaxGCPauseMillis=35".to_string()));
        assert!(j17.flags.contains(&"-XX:+AlwaysPreTouch".to_string()));
    }

    #[test]
    fn test_generational_zgc_java21_vs_java24_and_fallback() {
        let j21 = validate_and_merge_jvm_flags(&JvmPreset::GenerationalZGC, 4096, 21, &[], false);
        assert!(j21.flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(j21.flags.contains(&"-XX:+ZGenerational".to_string()));

        let j24 = validate_and_merge_jvm_flags(&JvmPreset::GenerationalZGC, 4096, 24, &[], false);
        assert!(j24.flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(!j24.flags.contains(&"-XX:+ZGenerational".to_string()));

        let j17 = validate_and_merge_jvm_flags(&JvmPreset::GenerationalZGC, 4096, 17, &[], false);
        assert!(!j17.flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(j17.flags.contains(&"-XX:+UseG1GC".to_string()));
        assert!(!j17.warnings.is_empty());
    }

    #[test]
    fn test_conflict_checker_gc_and_heap_clamping() {
        let res = validate_and_merge_jvm_flags(
            &JvmPreset::PvpLowLatency,
            4096,
            21,
            &[
                "-XX:+UseZGC".to_string(),
                "-Xms8192M".to_string(),
                "-Xmx4096M".to_string(),
            ],
            false,
        );
        assert!(res.flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(!res.flags.contains(&"-XX:+UseG1GC".to_string()));
        assert!(res.flags.contains(&"-Xms4096M".to_string()));
        assert!(!res.conflicts_resolved.is_empty());
    }

    #[test]
    fn test_shenandoah_unsupported_fallback() {
        let res = validate_and_merge_jvm_flags(&JvmPreset::Shenandoah, 4096, 21, &[], false);
        assert!(!res.flags.contains(&"-XX:+UseShenandoahGC".to_string()));
        assert!(res.flags.contains(&"-XX:+UseG1GC".to_string()));
        assert!(!res.warnings.is_empty());
    }

    #[test]
    fn test_perf_disable_shared_mem_lwjgl_and_driver_envs() {
        let res = validate_and_merge_jvm_flags(&JvmPreset::PvpLowLatency, 6144, 21, &[], false);
        assert!(res.flags.contains(&"-XX:+PerfDisableSharedMem".to_string()));
        assert!(res.flags.contains(&"-XX:+UseStringDeduplication".to_string()));

        let modern_lwjgl = build_lwjgl_and_driver_args(21, "1.21.4");
        assert!(modern_lwjgl.contains(&"-Dorg.lwjgl.util.NoChecks=true".to_string()));
        assert!(modern_lwjgl.contains(&"-Dorg.lwjgl.util.Debug=false".to_string()));

        let legacy_lwjgl = build_lwjgl_and_driver_args(8, "1.7.10");
        assert!(!legacy_lwjgl.contains(&"-Dorg.lwjgl.util.NoChecks=true".to_string()));
        assert!(legacy_lwjgl.contains(&"-Dorg.lwjgl.util.Debug=false".to_string()));

        let envs = build_gpu_driver_env_vars();
        assert!(envs.contains(&("__GL_THREADED_OPTIMIZATIONS", "1")));
        assert!(envs.contains(&("MESA_GLTHREAD", "true")));
    }
}
