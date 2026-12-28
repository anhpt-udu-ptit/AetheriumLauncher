use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};
use crate::models::performance::PerfPresetId;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MinecraftOptionsSummary {
    pub fov: f32,
    pub gamma: f32,
    pub render_distance: u32,
    pub simulation_distance: u32,
    pub max_fps: u32,
    pub gui_scale: u32,
    pub vsync: bool,
    pub master_volume: f32,
    pub keybind_count: usize,
    #[serde(default = "default_entity_dist")]
    pub entity_distance_scaling: f32,
    #[serde(default)]
    pub particles: u32,
    #[serde(default)]
    pub mipmap_levels: u32,
    #[serde(default)]
    pub biome_blend_radius: u32,
    #[serde(default)]
    pub graphics_mode: String,
    #[serde(default)]
    pub render_clouds: String,
    #[serde(default = "default_true")]
    pub entity_shadows: bool,
    #[serde(default)]
    pub has_backup: bool,
    pub raw_entries: BTreeMap<String, String>,
}

fn default_entity_dist() -> f32 {
    1.0
}

fn default_true() -> bool {
    true
}

fn parse_options_map(raw: &str) -> BTreeMap<String, String> {
    let mut map = BTreeMap::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once(':') {
            map.insert(k.trim().to_string(), v.trim().to_string());
        }
    }
    map
}

fn serialize_options_map(map: &BTreeMap<String, String>) -> String {
    let mut out = String::new();
    for (k, v) in map {
        out.push_str(k);
        out.push(':');
        out.push_str(v);
        out.push('\n');
    }
    out
}

fn parse_mc_minor(mc_version: &str) -> u32 {
    let core = mc_version.split(['-', '_', ' ']).next().unwrap_or(mc_version);
    let parts: Vec<u32> = core.split('.').filter_map(|p| p.parse::<u32>().ok()).collect();
    if parts.len() >= 2 && parts[0] == 1 {
        parts[1]
    } else if parts.first().copied().unwrap_or(0) >= 2 {
        21
    } else {
        21
    }
}

fn original_backup_path(instance_dir: &Path) -> PathBuf {
    instance_dir.join("backups").join("options.original.txt")
}

fn latest_backup_path(instance_dir: &Path) -> PathBuf {
    instance_dir.join("backups").join("options.pre_tune.bak")
}

/// Automatically creates a non-destructive backup of `.minecraft/options.txt` before FPS tuning.
/// Preserves `options.original.txt` from the very first tune, and updates `options.pre_tune.bak`.
pub fn backup_instance_options(instance_dir: &Path) -> AppResult<Option<PathBuf>> {
    let options_path = instance_dir.join(".minecraft").join("options.txt");
    if !options_path.is_file() {
        return Ok(None);
    }
    let backups_dir = instance_dir.join("backups");
    std::fs::create_dir_all(&backups_dir)?;

    let orig = original_backup_path(instance_dir);
    if !orig.is_file() {
        std::fs::copy(&options_path, &orig)?;
    }
    let latest = latest_backup_path(instance_dir);
    std::fs::copy(&options_path, &latest)?;
    Ok(Some(latest))
}

/// Restores `.minecraft/options.txt` from `"original"` or `"latest"` backup byte-for-byte.
pub fn restore_instance_options(
    instance_dir: &Path,
    target: &str,
) -> AppResult<MinecraftOptionsSummary> {
    let backup_file = if target.eq_ignore_ascii_case("latest") {
        let p = latest_backup_path(instance_dir);
        if p.is_file() {
            p
        } else {
            original_backup_path(instance_dir)
        }
    } else {
        let p = original_backup_path(instance_dir);
        if p.is_file() {
            p
        } else {
            latest_backup_path(instance_dir)
        }
    };

    if !backup_file.is_file() {
        return Err(AppError::from(
            "No options.txt backup found for this instance.",
        ));
    }

    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    std::fs::copy(&backup_file, mc_dir.join("options.txt"))?;
    read_instance_options(instance_dir)
}

/// Applies non-destructive FPS/PvP tuning keys to `.minecraft/options.txt`.
/// Never modifies `fov`, `gamma`, `mouseSensitivity`, `key_*`, `resourcePacks`, or audio settings.
pub fn apply_options_fps_preset(
    instance_dir: &Path,
    mc_version: &str,
    preset: PerfPresetId,
) -> AppResult<MinecraftOptionsSummary> {
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    let path = mc_dir.join("options.txt");

    let _ = backup_instance_options(instance_dir)?;

    let mut map = if path.is_file() {
        let raw = std::fs::read_to_string(&path)?;
        parse_options_map(&raw)
    } else {
        BTreeMap::new()
    };

    let minor = parse_mc_minor(mc_version);

    let (rd, sim, entity_dist, particles, mipmap, biome_blend, fast_graphics, clouds, shadows) =
        match preset {
            PerfPresetId::Potato => (6, 5, 0.50f32, 2, 0, 0, true, "\"false\"", false),
            PerfPresetId::Balanced => (10, 8, 1.00f32, 1, 2, 2, false, "\"fast\"", true),
            PerfPresetId::CompetitivePvp => (8, 5, 0.75f32, 1, 0, 0, true, "\"false\"", false),
        };

    map.insert("renderDistance".to_string(), rd.to_string());
    map.insert("maxFps".to_string(), "260".to_string());
    map.insert("enableVsync".to_string(), "false".to_string());
    map.insert("particles".to_string(), particles.to_string());
    map.insert("mipmapLevels".to_string(), mipmap.to_string());
    map.insert("biomeBlendRadius".to_string(), biome_blend.to_string());
    map.insert(
        "entityShadows".to_string(),
        if shadows { "true" } else { "false" }.to_string(),
    );

    if minor >= 18 {
        map.insert("simulationDistance".to_string(), sim.to_string());
    }
    if minor >= 16 {
        map.insert(
            "entityDistanceScaling".to_string(),
            format!("{:.2}", entity_dist),
        );
        map.insert(
            "graphicsMode".to_string(),
            if fast_graphics { "0" } else { "1" }.to_string(),
        );
        map.insert("renderClouds".to_string(), clouds.to_string());
    } else {
        map.insert(
            "fancyGraphics".to_string(),
            if fast_graphics { "false" } else { "true" }.to_string(),
        );
        map.insert(
            "renderClouds".to_string(),
            if fast_graphics { "false" } else { "fast" }.to_string(),
        );
    }

    std::fs::write(&path, serialize_options_map(&map))?;
    read_instance_options(instance_dir)
}

/// Reads `.minecraft/options.txt` into a structured `MinecraftOptionsSummary`.
/// Ensures `.minecraft/options.txt` defaults `guiScale` to `default_scale` (e.g. `2`)
/// when missing or set to Minecraft's Auto (`0`), without overriding an explicit user choice.
pub fn ensure_default_gui_scale(instance_dir: &Path, default_scale: u32) -> AppResult<bool> {
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    let path = mc_dir.join("options.txt");
    let mut map = if path.is_file() {
        let raw = std::fs::read_to_string(&path).unwrap_or_default();
        parse_options_map(&raw)
    } else {
        BTreeMap::new()
    };

    let current = map
        .get("guiScale")
        .and_then(|v| v.trim().parse::<u32>().ok())
        .unwrap_or(0);
    if current != 0 {
        return Ok(false);
    }

    map.insert("guiScale".to_string(), default_scale.to_string());
    std::fs::write(&path, serialize_options_map(&map))?;
    Ok(true)
}

pub fn read_instance_options(instance_dir: &Path) -> AppResult<MinecraftOptionsSummary> {
    let path = instance_dir.join(".minecraft").join("options.txt");
    let map = if path.is_file() {
        let raw = std::fs::read_to_string(&path)?;
        parse_options_map(&raw)
    } else {
        BTreeMap::new()
    };

    let fov_raw = map
        .get("fov")
        .and_then(|v| v.parse::<f32>().ok())
        .unwrap_or(0.0);
    // In Minecraft options.txt, fov is stored as normalized offset: (degrees - 70) / 40
    let fov_degrees = (fov_raw * 40.0 + 70.0).round().clamp(30.0, 110.0);

    let gamma = map
        .get("gamma")
        .and_then(|v| v.parse::<f32>().ok())
        .unwrap_or(0.5);
    let render_distance = map
        .get("renderDistance")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(12);
    let simulation_distance = map
        .get("simulationDistance")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(12);
    let max_fps = map
        .get("maxFps")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(120);
    let gui_scale = map
        .get("guiScale")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(0);
    let vsync = map
        .get("enableVsync")
        .map(|v| v.eq_ignore_ascii_case("true"))
        .unwrap_or(true);
    let master_volume = map
        .get("soundCategory_master")
        .and_then(|v| v.parse::<f32>().ok())
        .unwrap_or(1.0);
    let keybind_count = map.keys().filter(|k| k.starts_with("key_")).count();

    let entity_distance_scaling = map
        .get("entityDistanceScaling")
        .and_then(|v| v.parse::<f32>().ok())
        .unwrap_or(1.0);
    let particles = map
        .get("particles")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(0);
    let mipmap_levels = map
        .get("mipmapLevels")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(4);
    let biome_blend_radius = map
        .get("biomeBlendRadius")
        .and_then(|v| v.parse::<u32>().ok())
        .unwrap_or(2);
    let graphics_mode = map
        .get("graphicsMode")
        .cloned()
        .or_else(|| map.get("fancyGraphics").cloned())
        .unwrap_or_else(|| "1".to_string());
    let render_clouds = map
        .get("renderClouds")
        .map(|s| s.trim_matches('"').to_string())
        .unwrap_or_else(|| "true".to_string());
    let entity_shadows = map
        .get("entityShadows")
        .map(|v| v.eq_ignore_ascii_case("true"))
        .unwrap_or(true);
    let has_backup =
        original_backup_path(instance_dir).is_file() || latest_backup_path(instance_dir).is_file();

    Ok(MinecraftOptionsSummary {
        fov: fov_degrees,
        gamma,
        render_distance,
        simulation_distance,
        max_fps,
        gui_scale,
        vsync,
        master_volume,
        keybind_count,
        entity_distance_scaling,
        particles,
        mipmap_levels,
        biome_blend_radius,
        graphics_mode,
        render_clouds,
        entity_shadows,
        has_backup,
        raw_entries: map,
    })
}

/// Updates core visual/audio settings in `.minecraft/options.txt` while preserving all other keys.
pub fn write_instance_options(
    instance_dir: &Path,
    fov_degrees: f32,
    gamma: f32,
    render_distance: u32,
    simulation_distance: u32,
    max_fps: u32,
    gui_scale: u32,
    vsync: bool,
    master_volume: f32,
) -> AppResult<MinecraftOptionsSummary> {
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    let path = mc_dir.join("options.txt");

    let mut map = if path.is_file() {
        let raw = std::fs::read_to_string(&path)?;
        parse_options_map(&raw)
    } else {
        BTreeMap::new()
    };

    let normalized_fov = (fov_degrees.clamp(30.0, 110.0) - 70.0) / 40.0;
    map.insert("fov".to_string(), format!("{:.4}", normalized_fov));
    map.insert("gamma".to_string(), format!("{:.2}", gamma.clamp(0.0, 15.0)));
    map.insert(
        "renderDistance".to_string(),
        render_distance.clamp(2, 64).to_string(),
    );
    map.insert(
        "simulationDistance".to_string(),
        simulation_distance.clamp(5, 32).to_string(),
    );
    map.insert("maxFps".to_string(), max_fps.clamp(10, 260).to_string());
    map.insert("guiScale".to_string(), gui_scale.clamp(0, 6).to_string());
    map.insert(
        "enableVsync".to_string(),
        if vsync { "true" } else { "false" }.to_string(),
    );
    map.insert(
        "soundCategory_master".to_string(),
        format!("{:.2}", master_volume.clamp(0.0, 1.0)),
    );

    std::fs::write(&path, serialize_options_map(&map))?;
    read_instance_options(instance_dir)
}

/// Merges arbitrary key/value entries into `.minecraft/options.txt` while preserving untouched keys.
pub fn write_instance_options_entries(
    instance_dir: &Path,
    entries: BTreeMap<String, String>,
) -> AppResult<MinecraftOptionsSummary> {
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    let path = mc_dir.join("options.txt");

    let mut map = if path.is_file() {
        let raw = std::fs::read_to_string(&path)?;
        parse_options_map(&raw)
    } else {
        BTreeMap::new()
    };

    for (raw_k, raw_v) in entries {
        let key = raw_k.trim();
        if key.is_empty() || key.contains(':') || key.contains('\r') || key.contains('\n') {
            continue;
        }
        let val = raw_v.replace(['\r', '\n'], " ");
        map.insert(key.to_string(), val.trim().to_string());
    }

    std::fs::write(&path, serialize_options_map(&map))?;
    read_instance_options(instance_dir)
}

/// Copies all `key_*` entries from `source_instance_dir/.minecraft/options.txt` into `target_instance_dir`.
pub fn copy_instance_keybinds(
    source_instance_dir: &Path,
    target_instance_dir: &Path,
) -> AppResult<usize> {
    let src_path = source_instance_dir.join(".minecraft").join("options.txt");
    if !src_path.is_file() {
        return Ok(0);
    }
    let src_map = parse_options_map(&std::fs::read_to_string(&src_path)?);

    let target_mc = target_instance_dir.join(".minecraft");
    std::fs::create_dir_all(&target_mc)?;
    let dst_path = target_mc.join("options.txt");
    let mut dst_map = if dst_path.is_file() {
        parse_options_map(&std::fs::read_to_string(&dst_path)?)
    } else {
        BTreeMap::new()
    };

    let mut copied = 0usize;
    for (k, v) in src_map {
        if k.starts_with("key_") {
            dst_map.insert(k, v);
            copied += 1;
        }
    }

    std::fs::write(&dst_path, serialize_options_map(&dst_map))?;
    Ok(copied)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_options_txt_roundtrip_and_keybind_copy() {
        let root = std::env::temp_dir().join(format!(
            "mc_opts_test_{}",
            uuid::Uuid::new_v4().simple()
        ));
        let src = root.join("src");
        let dst = root.join("dst");
        std::fs::create_dir_all(src.join(".minecraft")).unwrap();
        std::fs::write(
            src.join(".minecraft").join("options.txt"),
            "fov:0.5\ngamma:1.0\nkey_key.jump:key.keyboard.space\nkey_key.sprint:key.keyboard.left.control\n",
        )
        .unwrap();

        let summary = read_instance_options(&src).unwrap();
        assert_eq!(summary.fov, 90.0);
        assert_eq!(summary.keybind_count, 2);

        let updated = write_instance_options(&dst, 100.0, 10.0, 16, 12, 165, 3, false, 0.8).unwrap();
        assert_eq!(updated.fov, 100.0);
        assert_eq!(updated.gamma, 10.0);
        assert_eq!(updated.render_distance, 16);
        assert!(!updated.vsync);

        let copied = copy_instance_keybinds(&src, &dst).unwrap();
        assert_eq!(copied, 2);
        let after_copy = read_instance_options(&dst).unwrap();
        assert_eq!(after_copy.keybind_count, 2);

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_fps_preset_backup_and_restore_preserves_keybinds() {
        let root = std::env::temp_dir().join(format!(
            "mc_opts_pvp_{}",
            uuid::Uuid::new_v4().simple()
        ));
        let inst = root.join("pvp");
        std::fs::create_dir_all(inst.join(".minecraft")).unwrap();
        let orig_content = "fov:0.5\ngamma:5.0\nrenderDistance:16\nenableVsync:true\nkey_key.attack:key.mouse.left\n";
        std::fs::write(inst.join(".minecraft").join("options.txt"), orig_content).unwrap();

        let tuned = apply_options_fps_preset(&inst, "1.21.4", PerfPresetId::CompetitivePvp).unwrap();
        assert!(tuned.has_backup);
        assert_eq!(tuned.render_distance, 8);
        assert_eq!(tuned.simulation_distance, 5);
        assert!(!tuned.vsync);
        assert_eq!(tuned.fov, 90.0);
        assert_eq!(tuned.gamma, 5.0);
        assert_eq!(tuned.keybind_count, 1);
        assert_eq!(tuned.raw_entries.get("graphicsMode").map(|s| s.as_str()), Some("0"));

        let restored = restore_instance_options(&inst, "original").unwrap();
        assert_eq!(restored.render_distance, 16);
        assert!(restored.vsync);
        assert_eq!(restored.keybind_count, 1);

        // Legacy 1.8.9 check
        let legacy = apply_options_fps_preset(&inst, "1.8.9", PerfPresetId::Potato).unwrap();
        assert_eq!(legacy.raw_entries.get("fancyGraphics").map(|s| s.as_str()), Some("false"));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_write_instance_options_entries_merges_and_sanitizes() {
        let root = std::env::temp_dir().join(format!(
            "mc_opts_entries_{}",
            uuid::Uuid::new_v4().simple()
        ));
        let inst = root.join("custom");
        std::fs::create_dir_all(inst.join(".minecraft")).unwrap();
        std::fs::write(
            inst.join(".minecraft").join("options.txt"),
            "fov:0.5\ngamma:1.0\nuntouchedKey:keepMe\n",
        )
        .unwrap();

        let mut updates = BTreeMap::new();
        updates.insert("fovEffectScale".to_string(), "0.50".to_string());
        updates.insert("fullscreen".to_string(), "true".to_string());
        updates.insert("entityShadows".to_string(), "false".to_string());
        updates.insert("key_key.sprint".to_string(), "key.keyboard.left.control".to_string());
        updates.insert("soundCategory_music".to_string(), "0.25\ninjected".to_string());
        updates.insert("bad:key".to_string(), "ignored".to_string());
        updates.insert("bad\nkey".to_string(), "ignored".to_string());

        let summary = write_instance_options_entries(&inst, updates).unwrap();
        assert_eq!(summary.raw_entries.get("untouchedKey").map(|s| s.as_str()), Some("keepMe"));
        assert_eq!(summary.raw_entries.get("fovEffectScale").map(|s| s.as_str()), Some("0.50"));
        assert_eq!(summary.raw_entries.get("fullscreen").map(|s| s.as_str()), Some("true"));
        assert!(!summary.entity_shadows);
        assert_eq!(
            summary.raw_entries.get("key_key.sprint").map(|s| s.as_str()),
            Some("key.keyboard.left.control")
        );
        assert_eq!(
            summary.raw_entries.get("soundCategory_music").map(|s| s.as_str()),
            Some("0.25 injected")
        );
        assert!(!summary.raw_entries.contains_key("bad:key"));
        assert!(!summary.raw_entries.contains_key("bad\nkey"));

        let _ = std::fs::remove_dir_all(&root);
    }

    #[test]
    fn test_ensure_default_gui_scale() {
        let root = std::env::temp_dir().join(format!("ae_guiscale_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&root).unwrap();

        // 1. Missing options.txt -> creates with guiScale:2
        assert!(ensure_default_gui_scale(&root, 2).unwrap());
        let raw1 = std::fs::read_to_string(root.join(".minecraft").join("options.txt")).unwrap();
        assert!(raw1.contains("guiScale:2"));

        // 2. Existing guiScale:0 (Auto) -> updates to guiScale:2
        std::fs::write(root.join(".minecraft").join("options.txt"), "fov:0.5\nguiScale:0\n").unwrap();
        assert!(ensure_default_gui_scale(&root, 2).unwrap());
        let raw2 = std::fs::read_to_string(root.join(".minecraft").join("options.txt")).unwrap();
        assert!(raw2.contains("guiScale:2"));
        assert!(raw2.contains("fov:0.5"));

        // 3. Explicit guiScale:3 -> preserved unchanged
        std::fs::write(root.join(".minecraft").join("options.txt"), "guiScale:3\n").unwrap();
        assert!(!ensure_default_gui_scale(&root, 2).unwrap());
        let raw3 = std::fs::read_to_string(root.join(".minecraft").join("options.txt")).unwrap();
        assert!(raw3.contains("guiScale:3"));

        let _ = std::fs::remove_dir_all(&root);
    }
}
