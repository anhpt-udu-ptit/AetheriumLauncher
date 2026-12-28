package com.aetherium.companion.core.config;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;

/**
 * Manages named profiles and global companion state with atomic JSON writes.
 */
public final class ProfileManager {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    public static final class GlobalState {
        public String activeProfile = "Default";
        public String themeOverride = ""; // empty = follow launcher_bridge.json
        public boolean enableBlur = true;
        public boolean enableAnimations = true;
        public boolean snapGrid = true;
        public boolean showVanillaHudBoxes = false;
        public boolean customTitleScreen = true;
        public boolean blurTitleWallpaper = false;
        public boolean syncThemeWithWallpaper = true;
        public int wallpaperDim = 28;
        public String wallpaperFit = "cover";
        public int titleWallpaper = 0;
        public String wallpaperId = "cobalt_wave";
        public String hudFontId = "minecraft";
        public String uiFontId = "minecraft";
        public String minecraftFontId = "minecraft";
        public float fontSize = 10.5f;
        public float uiScale = 1.0f;
        public int hudDefaultsVersion = 0;
        public int uiRevampVersion = 0;
        public String languageOverride = ""; // empty = follow Minecraft language (145 langs)
        public boolean languageSetupDone = false;
        public boolean syncMultiplayerCosmetics = true;
        public String cosmeticSyncUrl = "";

        // Aetherium Turbo Performance Engine
        public boolean turboBoost = true;
        public boolean turboEntities = true;
        public int entityCullDistance = 64;
        public boolean turboBlockEntities = true;
        public int blockEntityCullDistance = 48;
        public boolean fastEntityShadows = true;
        public boolean fastParticles = true;
        public int maxParticles = 1500;
        public boolean fastReloadScreen = true;
        public boolean limitUnfocusedFps = true;
        public int unfocusedFpsLimit = 30;
        public boolean limitMenuFps = false;
        public int menuFpsLimit = 120;

        // General QoL notifications
        public boolean hideTutorialToasts = true;
        public boolean hideAdvancementToasts = false;
    }

    private final Path rootDir;
    private final Path profilesDir;
    private final Path stateFile;
    private GlobalState state = new GlobalState();
    private AetherConfig activeConfig = AetherConfig.createDefaultProfile();

    public ProfileManager(Path configRootDir) {
        this.rootDir = configRootDir;
        this.profilesDir = configRootDir.resolve("profiles");
        this.stateFile = configRootDir.resolve("state.json");
    }

    public void load() {
        try {
            Files.createDirectories(profilesDir);
            if (Files.isRegularFile(stateFile)) {
                GlobalState loaded = GSON.fromJson(Files.readString(stateFile, StandardCharsets.UTF_8), GlobalState.class);
                if (loaded != null) {
                    state = loaded;
                }
            }
            ensureSeedProfile("Default", AetherConfig.createDefaultProfile());
            ensureSeedProfile("SkyBlock", AetherConfig.createSkyBlockProfile());
            ensureSeedProfile("PvP", AetherConfig.createPvpProfile());

            if (state.activeProfile == null || state.activeProfile.isBlank()) {
                state.activeProfile = "Default";
            }
            if (state.wallpaperId == null || state.wallpaperId.isBlank()) {
                state.wallpaperId = "cobalt_wave";
            }
            if (state.wallpaperFit == null || state.wallpaperFit.isBlank()) {
                state.wallpaperFit = "cover";
            }
            if (state.hudFontId == null || state.hudFontId.isBlank()) state.hudFontId = "minecraft";
            if (state.uiFontId == null || state.uiFontId.isBlank()) state.uiFontId = "minecraft";
            if (state.minecraftFontId == null || state.minecraftFontId.isBlank()) state.minecraftFontId = "minecraft";
            if (state.fontSize < 8.5f || state.fontSize > 14.0f) state.fontSize = 10.5f;
            if (state.uiScale < 0.75f || state.uiScale > 1.30f) state.uiScale = 1.0f;

            if (state.uiRevampVersion < 2) {
                state.customTitleScreen = true;
                state.blurTitleWallpaper = false;
                state.syncThemeWithWallpaper = true;
                state.languageOverride = "";
                state.wallpaperId = switch (state.wallpaperId) {
                    case "anime_night", "anime_starlight", "anime_sunset", "anime_sakura",
                         "aether_aurora", "cyber_horizon", "emerald_mist", "lunar_citadel", "cyber_aurora" -> "cobalt_wave";
                    default -> state.wallpaperId;
                };
                state.uiRevampVersion = 2;
                saveState();
            }
            activeConfig = loadProfile(state.activeProfile);
            // One-time migration to clean modern monochrome no-bg HUD defaults
            if (state.hudDefaultsVersion < 2) {
                for (String pName : listProfiles()) {
                    AetherConfig cfg = loadProfile(pName);
                    applyCleanMonochromeDefaults(cfg);
                    writeAtomic(profilePath(pName), GSON.toJson(cfg));
                }
                applyCleanMonochromeDefaults(activeConfig);
                state.hudDefaultsVersion = 2;
                saveState();
            }
            // One-time migration v3: Minecraft default font + auto-translate chat/NPC/tooltips
            if (state.uiRevampVersion < 3) {
                if ("noto_sans".equals(state.hudFontId)) state.hudFontId = "minecraft";
                if ("noto_sans".equals(state.uiFontId)) state.uiFontId = "minecraft";
                for (String pName : listProfiles()) {
                    AetherConfig cfg = loadProfile(pName);
                    AetherConfig.ModuleConfig tr = cfg.modules != null ? cfg.modules.get("server_translator") : null;
                    if (tr != null) {
                        tr.setParam("chatMode", "auto");
                        tr.setParam("tooltipMode", "auto");
                        writeAtomic(profilePath(pName), GSON.toJson(cfg));
                    }
                }
                AetherConfig.ModuleConfig tr = activeConfig.modules != null ? activeConfig.modules.get("server_translator") : null;
                if (tr != null) {
                    tr.setParam("chatMode", "auto");
                    tr.setParam("tooltipMode", "auto");
                }
                state.uiRevampVersion = 3;
                saveState();
            }
            // One-time migration v4: hide vanilla ghost boxes & clear misaligned externalLayer offsets
            if (state.uiRevampVersion < 4) {
                state.showVanillaHudBoxes = false;
                for (String pName : listProfiles()) {
                    AetherConfig cfg = loadProfile(pName);
                    if (cfg.externalLayers != null && !cfg.externalLayers.isEmpty()) {
                        cfg.externalLayers.clear();
                        writeAtomic(profilePath(pName), GSON.toJson(cfg));
                    }
                }
                if (activeConfig.externalLayers != null) {
                    activeConfig.externalLayers.clear();
                }
                state.uiRevampVersion = 4;
                saveState();
            }
        } catch (Exception ignored) {
            activeConfig = AetherConfig.createDefaultProfile();
        }
    }

    private static void applyCleanMonochromeDefaults(AetherConfig cfg) {
        if (cfg == null || cfg.modules == null) return;
        for (AetherConfig.ModuleConfig m : cfg.modules.values()) {
            m.setBgStyle("none");
            m.setParam("cornerRadius", 0);
            m.setParam("textShadow", true);
            m.setParam("textColor", "#FFFFFF");
            m.chromaText = false;
        }
        AetherConfig.ModuleConfig fps = cfg.modules.get("fps");
        if (fps != null) {
            fps.setParam("labelStyle", "modern");
            fps.setParam("showFrametime", false);
            fps.setParam("showOnePercentLow", false);
        }
        AetherConfig.ModuleConfig ping = cfg.modules.get("ping");
        if (ping != null) ping.setParam("colorCodePing", false);
        AetherConfig.ModuleConfig coords = cfg.modules.get("coords");
        if (coords != null) coords.setParam("colorCodeXyz", false);
    }

    private void ensureSeedProfile(String name, AetherConfig template) {
        Path p = profilePath(name);
        if (!Files.isRegularFile(p)) {
            writeAtomic(p, GSON.toJson(template));
        }
    }

    public GlobalState state() {
        return state;
    }

    public AetherConfig active() {
        return activeConfig;
    }

    public List<String> listProfiles() {
        List<String> names = new ArrayList<>();
        try (Stream<Path> s = Files.list(profilesDir)) {
            s.filter(p -> p.getFileName().toString().endsWith(".json"))
                    .map(p -> {
                        String fn = p.getFileName().toString();
                        return fn.substring(0, fn.length() - 5);
                    })
                    .sorted()
                    .forEach(names::add);
        } catch (Exception ignored) {
            // return fallback
        }
        if (names.isEmpty()) names.add("Default");
        return names;
    }

    public void switchProfile(String name) {
        String safe = sanitizeName(name);
        if (safe.isEmpty()) return;
        save();
        state.activeProfile = safe;
        activeConfig = loadProfile(safe);
        saveState();
    }

    public void createProfile(String name, boolean cloneCurrent) {
        String safe = sanitizeName(name);
        if (safe.isEmpty()) return;
        save();
        AetherConfig next = cloneCurrent ? activeConfig.copy() : AetherConfig.createDefaultProfile();
        state.activeProfile = safe;
        activeConfig = next;
        save();
    }

    public boolean deleteProfile(String name) {
        String safe = sanitizeName(name);
        if (safe.isEmpty() || "Default".equalsIgnoreCase(safe)) return false;
        try {
            Files.deleteIfExists(profilePath(safe));
            if (safe.equals(state.activeProfile)) {
                state.activeProfile = "Default";
                activeConfig = loadProfile("Default");
                saveState();
            }
            return true;
        } catch (Exception ignored) {
            return false;
        }
    }

    public void save() {
        saveState();
        writeAtomic(profilePath(state.activeProfile), GSON.toJson(activeConfig));
    }

    public void saveState() {
        writeAtomic(stateFile, GSON.toJson(state));
    }

    private AetherConfig loadProfile(String name) {
        Path p = profilePath(name);
        if (Files.isRegularFile(p)) {
            try {
                AetherConfig loaded = GSON.fromJson(Files.readString(p, StandardCharsets.UTF_8), AetherConfig.class);
                if (loaded != null) {
                    // Merge missing defaults so newly added modules always exist
                    AetherConfig def = AetherConfig.createDefaultProfile();
                    if (loaded.modules == null) loaded.modules = def.modules;
                    else {
                        for (var e : def.modules.entrySet()) {
                            loaded.modules.putIfAbsent(e.getKey(), e.getValue());
                        }
                    }
                    if (loaded.externalLayers == null) loaded.externalLayers = new java.util.LinkedHashMap<>();
                    return loaded;
                }
            } catch (Exception ignored) {
                // fall through to default
            }
        }
        return AetherConfig.createDefaultProfile();
    }

    private Path profilePath(String name) {
        return profilesDir.resolve(sanitizeName(name) + ".json");
    }

    public static String sanitizeName(String raw) {
        if (raw == null) return "";
        String cleaned = raw.trim().replaceAll("[^a-zA-Z0-9_\\- ]", "");
        if (cleaned.isEmpty() || cleaned.equals(".") || cleaned.equals("..")) return "Default";
        return cleaned;
    }

    private static void writeAtomic(Path target, String content) {
        try {
            if (target.getParent() != null) {
                Files.createDirectories(target.getParent());
            }
            Path tmp = target.resolveSibling(target.getFileName().toString() + ".tmp");
            Files.writeString(tmp, content, StandardCharsets.UTF_8);
            try {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(tmp, target, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ignored) {
            // Avoid crashing game loop on transient filesystem errors.
        }
    }
}
