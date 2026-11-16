use crate::models::instance::JvmPreset;

/// Build JVM arguments tailored to the selected GC preset, RAM allocation (MB),
/// target Java major version, and optional custom flags.
pub fn build_jvm_flags(
    preset: &JvmPreset,
    ram_mb: u32,
    java_major: u32,
    custom_args: &[String],
) -> Vec<String> {
    let ram = ram_mb.max(512);
    let mut flags: Vec<String> = Vec::new();

    match preset {
        JvmPreset::AikarG1GC => {
            flags.push(format!("-Xms{}M", ram));
            flags.push(format!("-Xmx{}M", ram));
            flags.extend(aikar_g1gc_flags(ram));
        }
        JvmPreset::GenerationalZGC => {
            flags.push(format!("-Xms{}M", ram));
            flags.push(format!("-Xmx{}M", ram));
            if java_major >= 21 {
                flags.extend([
                    "-XX:+UseZGC".to_string(),
                    "-XX:+ZGenerational".to_string(),
                    "-XX:+AlwaysPreTouch".to_string(),
                    "-XX:+DisableExplicitGC".to_string(),
                ]);
            } else {
                // Fallback cleanly to tuned G1GC when running on Java < 21.
                flags.extend([
                    "-XX:+UseG1GC".to_string(),
                    "-XX:+ParallelRefProcEnabled".to_string(),
                    "-XX:MaxGCPauseMillis=200".to_string(),
                    "-XX:+UnlockExperimentalVMOptions".to_string(),
                    "-XX:+DisableExplicitGC".to_string(),
                    "-XX:+AlwaysPreTouch".to_string(),
                ]);
            }
        }
        JvmPreset::Shenandoah => {
            flags.push(format!("-Xms{}M", ram));
            flags.push(format!("-Xmx{}M", ram));
            flags.extend([
                "-XX:+UnlockExperimentalVMOptions".to_string(),
                "-XX:+UseShenandoahGC".to_string(),
                "-XX:ShenandoahGCHeuristics=adaptive".to_string(),
                "-XX:+AlwaysPreTouch".to_string(),
                "-XX:+DisableExplicitGC".to_string(),
            ]);
        }
        JvmPreset::Standard => {
            let xms = ram.min(1024).max(512);
            flags.push(format!("-Xms{}M", xms));
            flags.push(format!("-Xmx{}M", ram));
            flags.push("-XX:+UseG1GC".to_string());
        }
        JvmPreset::Custom => {
            let has_xmx = custom_args.iter().any(|arg| arg.trim().starts_with("-Xmx"));
            let has_xms = custom_args.iter().any(|arg| arg.trim().starts_with("-Xms"));
            if !has_xms {
                flags.push(format!("-Xms{}M", ram.min(1024).max(512)));
            }
            if !has_xmx {
                flags.push(format!("-Xmx{}M", ram));
            }
        }
    }

    for arg in custom_args {
        let trimmed = arg.trim();
        if !trimmed.is_empty() {
            flags.push(trimmed.to_string());
        }
    }

    flags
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
    fn test_aikar_g1gc_flags() {
        let flags = build_jvm_flags(&JvmPreset::AikarG1GC, 4096, 21, &[]);
        assert!(flags.contains(&"-Xms4096M".to_string()));
        assert!(flags.contains(&"-Xmx4096M".to_string()));
        assert!(flags.contains(&"-XX:+UseG1GC".to_string()));
        assert!(flags.contains(&"-XX:+ParallelRefProcEnabled".to_string()));
        assert!(flags.contains(&"-XX:MaxGCPauseMillis=200".to_string()));
        assert!(flags.contains(&"-XX:+UnlockExperimentalVMOptions".to_string()));
        assert!(flags.contains(&"-XX:+DisableExplicitGC".to_string()));
        assert!(flags.contains(&"-XX:+AlwaysPreTouch".to_string()));
        assert!(flags.contains(&"-XX:G1HeapRegionSize=8M".to_string()));

        let high_flags = build_jvm_flags(&JvmPreset::AikarG1GC, 16384, 21, &[]);
        assert!(high_flags.contains(&"-XX:G1HeapRegionSize=16M".to_string()));
    }

    #[test]
    fn test_generational_zgc_java21_and_fallback() {
        let zgc_flags = build_jvm_flags(&JvmPreset::GenerationalZGC, 8192, 21, &[]);
        assert!(zgc_flags.contains(&"-Xms8192M".to_string()));
        assert!(zgc_flags.contains(&"-Xmx8192M".to_string()));
        assert!(zgc_flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(zgc_flags.contains(&"-XX:+ZGenerational".to_string()));

        let fallback_flags = build_jvm_flags(&JvmPreset::GenerationalZGC, 8192, 17, &[]);
        assert!(!fallback_flags.contains(&"-XX:+UseZGC".to_string()));
        assert!(fallback_flags.contains(&"-XX:+UseG1GC".to_string()));
    }

    #[test]
    fn test_shenandoah_and_custom_flags() {
        let shenandoah = build_jvm_flags(&JvmPreset::Shenandoah, 6144, 17, &[]);
        assert!(shenandoah.contains(&"-XX:+UseShenandoahGC".to_string()));

        let custom = build_jvm_flags(
            &JvmPreset::Custom,
            4096,
            21,
            &["-XX:+UseSerialGC".to_string(), "  ".to_string()],
        );
        assert!(custom.contains(&"-Xmx4096M".to_string()));
        assert!(custom.contains(&"-XX:+UseSerialGC".to_string()));
        assert_eq!(custom.iter().filter(|f| f.trim().is_empty()).count(), 0);
    }
}
