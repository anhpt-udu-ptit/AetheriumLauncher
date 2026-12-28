package com.aetherium.companion.core;

import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.config.ProfileManager;
import com.aetherium.companion.core.hud.HudLayoutMath;
import com.aetherium.companion.core.hud.HudTransform;
import com.aetherium.companion.core.mods.DependencyGuard;
import com.aetherium.companion.core.mods.ModEntryInfo;
import com.aetherium.companion.core.perf.CpsCounter;
import com.aetherium.companion.core.perf.FrameTimeTracker;
import com.aetherium.companion.core.theme.AetherTheme;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class CoreUnitTest {

    @Test
    void testThemePresetsAndOverride() {
        assertEquals(6, AetherTheme.PRESETS.size());
        AetherTheme dark = AetherTheme.byId("aether-prismatic");
        assertFalse(dark.isLight);
        AetherTheme overridden = dark.withTokenOverrides(Map.of("--ui-accent", "#FF5500"));
        assertEquals(0xFFFF5500, overridden.accent);
        assertEquals(dark.textPrimary, overridden.textPrimary);
    }

    @Test
    void testHudSnapAndClamp() {
        HudLayoutMath.Rect neighbor = new HudLayoutMath.Rect("b", 100f, 50f, 80f, 20f);
        // Drag near neighbor right edge (180)
        HudLayoutMath.SnapResult res = HudLayoutMath.snap(182f, 51f, 60f, 20f, 640f, 360f, List.of(neighbor), "a", 4f);
        assertTrue(res.snappedX());
        assertEquals(180f, res.x(), 0.01f);
        assertTrue(res.snappedY());
        assertEquals(50f, res.y(), 0.01f);

        // Clamp negative coords
        HudLayoutMath.Rect clamped = HudLayoutMath.clampToScreen(new HudLayoutMath.Rect("a", -50f, 999f, 40f, 20f), 640f, 360f);
        assertEquals(0f, clamped.x(), 0.01f);
        assertEquals(340f, clamped.y(), 0.01f);
    }

    @Test
    void testUndoStackBounded() {
        HudLayoutMath.UndoStack<Integer> stack = new HudLayoutMath.UndoStack<>(3);
        stack.push(1);
        stack.push(2);
        stack.push(3);
        stack.push(4);
        assertEquals(3, stack.size());
        assertEquals(4, stack.pop());
        assertEquals(3, stack.pop());
        assertEquals(2, stack.pop());
        assertNull(stack.pop());
    }

    @Test
    void testZeroAllocCpsAndFrameTime() {
        CpsCounter cps = new CpsCounter();
        long base = 10_000_000_000L;
        cps.recordLeftClick(base - 1_500_000_000L); // expired
        cps.recordLeftClick(base - 200_000_000L);
        cps.recordLeftClick(base - 50_000_000L);
        assertEquals(2, cps.getLeftCps(base));
        assertEquals(0, cps.getRightCps(base));

        FrameTimeTracker ft = new FrameTimeTracker();
        long t = 1_000_000_000L;
        for (int i = 0; i <= 100; i++) {
            ft.recordFrame(t);
            t += (i == 99) ? 20_000_000L : 8_333_333L; // ~120fps with 1 slow 50fps frame
        }
        ft.recompute();
        assertTrue(ft.getAvgFps() > 100f && ft.getAvgFps() < 125f);
        assertTrue(ft.getOnePercentLowFps() < 60f);
    }

    @Test
    void testDependencyGuardReverseGraph() {
        ModEntryInfo api = new ModEntryInfo("fabric-api.jar", "fabric-api", "Fabric API", "1.0", true, List.of());
        ModEntryInfo lib = new ModEntryInfo("mylib.jar", "mylib", "MyLib", "1.0", true, List.of("fabric-api"));
        ModEntryInfo app = new ModEntryInfo("myapp.jar", "myapp", "MyApp", "1.0", true, List.of("mylib"));
        List<ModEntryInfo> mods = List.of(api, lib, app);
        DependencyGuard.computeReverseDependencies(mods);
        assertFalse(api.canDisableSafely());
        assertTrue(api.protectedCore);
        assertFalse(lib.canDisableSafely());
        assertEquals(List.of("MyApp"), lib.requiredBy);
        assertTrue(app.canDisableSafely());
    }

    @Test
    void testProfileManagerPersistence(@TempDir Path tempDir) {
        ProfileManager pm = new ProfileManager(tempDir);
        pm.load();
        assertEquals("Default", pm.state().activeProfile);
        assertTrue(pm.listProfiles().containsAll(List.of("Default", "SkyBlock", "PvP")));

        AetherConfig.ModuleConfig fps = pm.active().modules.get("fps");
        fps.x = 42f;
        pm.active().externalLayers.put("minecraft:scoreboard", new HudTransform(-10f, 12f, 0.9f, false));
        pm.save();

        ProfileManager pm2 = new ProfileManager(tempDir);
        pm2.load();
        assertEquals(42f, pm2.active().modules.get("fps").x, 0.01f);
        assertEquals(0.9f, pm2.active().layer("minecraft:scoreboard").scale, 0.01f);
    }

    @Test
    void testModuleAppearanceHelpers() {
        AetherConfig.ModuleConfig m = new AetherConfig.ModuleConfig();
        assertEquals(78, m.bgOpacity());
        assertEquals(6, m.padding());
        assertEquals(0, m.cornerRadius());
        assertEquals("none", m.bgStyle());
        assertTrue(m.showBorder());
        assertTrue(m.textShadow());
        assertEquals("#FFFFFF", m.textColorHex());
        assertEquals(0xFFFFFFFF, m.resolveTextColor(0xFF123456));
        m.setParam("textColor", "#38BDF8");
        assertEquals(0xFF38BDF8, m.resolveTextColor(0xFF123456));
        m.setParam("bgOpacity", "150");
        assertEquals(100, m.bgOpacity());

        m.setParam("cornerRadius", "-3");
        assertEquals(0, m.cornerRadius());
        m.setParam("cornerRadius", "25");
        assertEquals(14, m.cornerRadius());

        m.setBgStyle("none");
        assertFalse(m.showBackground);
        assertEquals("none", m.bgStyle());
        m.setBgStyle("accent");
        assertTrue(m.showBackground);
        assertEquals("accent", m.bgStyle());

        AetherConfig.ModuleConfig legacy = new AetherConfig.ModuleConfig(true, 0f, 0f, 1f, false, false);
        assertEquals("none", legacy.bgStyle());
        assertEquals(225, AetherConfig.defaultCrosshairBitmap().length());
    }

    @Test
    void testCosmeticsAndServerCatalog(@TempDir Path tempDir) {
        var catalog = com.aetherium.companion.core.cosmetics.CosmeticCatalog.BUILT_IN;
        assertTrue(catalog.size() >= 34);
        for (var item : catalog) {
            assertFalse(item.id().isBlank());
            assertFalse(item.nameEn().isBlank());
            assertFalse(item.nameVi().isBlank());
            assertFalse(item.styleKey().isBlank());
        }
        for (var cat : com.aetherium.companion.core.cosmetics.CosmeticCategory.values()) {
            assertTrue(catalog.stream().anyMatch(i -> i.category() == cat), "Missing category: " + cat);
        }

        var loadout = com.aetherium.companion.core.cosmetics.CosmeticLoadout.createDefault();
        assertTrue(loadout.hasAnyEquipped());
        assertFalse(loadout.syncPublicCapes);
        loadout.toggleEquip(com.aetherium.companion.core.cosmetics.CosmeticCategory.BODYWEAR, "wings_crystal_emerald");
        assertEquals("wings_crystal_emerald", loadout.getEquipped(com.aetherium.companion.core.cosmetics.CosmeticCategory.BODYWEAR));
        loadout.saveCurrentToOutfit("PvP Fit");
        loadout.unequipAll();
        assertFalse(loadout.hasAnyEquipped());
        assertTrue(loadout.loadOutfit("PvP Fit"));
        assertTrue(loadout.isEquipped("wings_crystal_emerald"));

        assertTrue(com.aetherium.companion.core.servers.ServerDiscoverCatalog.ALL_SERVERS.size() >= 40);
        var recent = new com.aetherium.companion.core.servers.RecentServersStore(tempDir.resolve("recent.json"));
        recent.recordJoin("mc.hypixel.net");
        var recent2 = new com.aetherium.companion.core.servers.RecentServersStore(tempDir.resolve("recent.json"));
        recent2.load();
        assertEquals(List.of("mc.hypixel.net"), recent2.getRecentIps(5));
        assertTrue(recent2.lastJoined("mc.hypixel.net") > 0L);
    }

    @Test
    void testGlobalHudStyleAndWaypoints(@TempDir Path tempDir) {
        AetherConfig cfg = AetherConfig.createDefaultProfile();
        assertTrue(cfg.modules.size() >= 30);
        cfg.applyGlobalHudStyle("accent", 10, 85, true, false, "#38BDF8");
        assertEquals("accent", cfg.modules.get("fps").bgStyle());
        assertEquals(10, cfg.modules.get("ping").cornerRadius());
        assertEquals(85, cfg.modules.get("coords").bgOpacity());
        assertEquals("#38BDF8", cfg.modules.get("armor").textColorHex());

        var wp = new com.aetherium.companion.core.config.WaypointManager(tempDir.resolve("waypoints.json"));
        wp.add("Base", "minecraft:overworld", 100, 64, -50, 0xFF38BDF8);
        wp.add("Nether Hub", "minecraft:the_nether", 12, 120, -6, 0xFFEF4444);
        var wp2 = new com.aetherium.companion.core.config.WaypointManager(tempDir.resolve("waypoints.json"));
        wp2.load();
        assertEquals(2, wp2.all().size());
        assertEquals(1, wp2.listForDimension("minecraft:overworld").size());
        assertEquals("Base", wp2.listForDimension("minecraft:overworld").get(0).name);

        var st = new ProfileManager.GlobalState();
        assertTrue(st.turboBoost);
        assertTrue(st.turboEntities);
        assertTrue(st.fastReloadScreen);
        assertEquals("cobalt_wave", st.wallpaperId);
        assertFalse(st.blurTitleWallpaper);
        assertTrue(st.syncThemeWithWallpaper);
        assertEquals("false", cfg.modules.get("fps").getParam("showFrametime", "true"));
        assertEquals("false", cfg.modules.get("fps").getParam("showOnePercentLow", "true"));
    }

    @Test
    void testUiRevampMigration(@TempDir Path tempDir) throws Exception {
        java.nio.file.Files.writeString(tempDir.resolve("state.json"),
                "{\"activeProfile\":\"Default\",\"customTitleScreen\":false,\"wallpaperId\":\"anime_night\",\"blurTitleWallpaper\":true,\"uiRevampVersion\":0}");
        ProfileManager pm = new ProfileManager(tempDir);
        pm.load();
        assertTrue(pm.state().customTitleScreen);
        assertFalse(pm.state().blurTitleWallpaper);
        assertTrue(pm.state().syncThemeWithWallpaper);
        assertEquals("", pm.state().languageOverride);
        assertEquals("cobalt_wave", pm.state().wallpaperId);
        assertEquals(4, pm.state().uiRevampVersion);
        assertFalse(pm.state().showVanillaHudBoxes);
        assertEquals("minecraft", pm.state().hudFontId);
        assertEquals("minecraft", pm.state().uiFontId);
    }

    @Test
    void testIconAtlasPlayAndEyeOrientation() {
        // ui_play must point strictly RIGHT (+X): right tip near x=+0.45 is inside, far left tip is outside
        float insideCenter = com.aetherium.companion.platform.render.AetheriumIconAtlas.evalPlaySdfForTest(0.10f, 0.0f);
        float rightTip = com.aetherium.companion.platform.render.AetheriumIconAtlas.evalPlaySdfForTest(0.45f, 0.0f);
        float leftOutside = com.aetherium.companion.platform.render.AetheriumIconAtlas.evalPlaySdfForTest(-0.62f, 0.0f);
        assertTrue(insideCenter < 0f, "Play center should be inside triangle");
        assertTrue(rightTip < 0f, "Play triangle MUST point RIGHT (+X)");
        assertTrue(leftOutside > 0f, "Play triangle MUST NOT point LEFT (-X)");

        // ui_eye must have visible eyelids at top/bottom center (0, ±0.38)
        float upperLid = com.aetherium.companion.platform.render.AetheriumIconAtlas.evalEyeSdfForTest(0.0f, -0.38f);
        float lowerLid = com.aetherium.companion.platform.render.AetheriumIconAtlas.evalEyeSdfForTest(0.0f, 0.38f);
        assertTrue(upperLid < 0.06f, "Upper eyelid should be near (0, -0.38), got " + upperLid);
        assertTrue(lowerLid < 0.06f, "Lower eyelid should be near (0, +0.38), got " + lowerLid);
    }

    @Test
    void testSharpThemeAndWallpaperPaletteSync() {
        for (AetherTheme t : AetherTheme.PRESETS.values()) {
            assertEquals(0, t.radiusCard, "Theme must be sharp square: " + t.id);
            assertEquals(0, t.radiusControl, "Theme controls must be sharp square: " + t.id);
        }
        AetherTheme base = AetherTheme.byId("aether-prismatic");
        AetherTheme syncedDark = base.withWallpaperPalette(0xFF4F8CFF, 0xFF7FA9FF, 0x050A1F, 0x0A1230);
        assertEquals(0xFF4F8CFF, syncedDark.accent);
        assertEquals(0, syncedDark.radiusCard);
        AetherTheme syncedLight = base.withWallpaperPalette(0xFFF8FAFC, 0xFFFFFFFF, 0x06080C, 0x0E1219);
        assertEquals(0xFF090C12, syncedLight.accentContrast, "Bright accent must use dark text contrast");
    }

    @Test
    void testAll145LanguageFilesValidAndComplete() throws Exception {
        Path langDir = Path.of("src/main/resources/assets/aetherium_companion/lang");
        assertTrue(java.nio.file.Files.isDirectory(langDir));
        var gson = new com.google.gson.Gson();
        var type = new com.google.gson.reflect.TypeToken<Map<String, String>>() {}.getType();
        Map<String, String> enMap = gson.fromJson(java.nio.file.Files.readString(langDir.resolve("en_us.json")), type);
        assertTrue(enMap.size() >= 100);

        List<Path> files;
        try (var s = java.nio.file.Files.list(langDir)) {
            files = s.filter(p -> p.toString().endsWith(".json")).toList();
        }
        assertTrue(files.size() >= 144, "Expected >=144 MC language files, found " + files.size());
        for (Path f : files) {
            Map<String, String> m = gson.fromJson(java.nio.file.Files.readString(f), type);
            assertNotNull(m, "Failed to parse " + f.getFileName());
            for (String key : enMap.keySet()) {
                assertTrue(m.containsKey(key), "Missing key " + key + " in " + f.getFileName());
            }
        }
    }

    @Test
    void testBundledWallpapersPresent() {
        Path wpDir = Path.of("src/main/resources/assets/aetherium_companion/textures/wallpapers");
        for (String name : List.of(
                "cobalt_wave.jpg", "spider_neon.jpg", "mist_blade.jpg", "ultra_instinct.jpg",
                "straw_hat.jpg", "fuji_maple.jpg", "ice_cavern.jpg", "crimson_curtain.jpg")) {
            assertTrue(java.nio.file.Files.isRegularFile(wpDir.resolve(name)), "Missing wallpaper: " + name);
        }
    }

    @Test
    void testMixinStaticSafetyAndNoDirectImports() throws Exception {
        Path srcRoot = Path.of("src/main/java/com/aetherium/companion");
        Path mixinDir = srcRoot.resolve("platform/mixin");
        assertTrue(java.nio.file.Files.isDirectory(mixinDir), "Mixin directory missing: " + mixinDir);

        try (var stream = java.nio.file.Files.walk(mixinDir)) {
            for (Path file : stream.filter(p -> p.toString().endsWith(".java")).toList()) {
                for (String raw : java.nio.file.Files.readAllLines(file)) {
                    String line = raw.trim();
                    assertFalse(
                            line.matches("^(public|protected)\\s+static\\b.*") || line.startsWith("static "),
                            "Non-private static member in Mixin " + file.getFileName() + ": " + line
                    );
                }
            }
        }

        try (var stream = java.nio.file.Files.walk(srcRoot)) {
            for (Path file : stream.filter(p -> p.toString().endsWith(".java") && !p.startsWith(mixinDir)).toList()) {
                String content = java.nio.file.Files.readString(file);
                assertFalse(
                        content.contains("com.aetherium.companion.platform.mixin."),
                        "Direct import/reference to platform.mixin in non-Mixin class: " + file.getFileName()
                );
            }
        }
    }

    @Test
    void testFontStitcherUsesUniqueGenerationPrefixes() throws Exception {
        Path fontManager = Path.of("src/main/java/com/aetherium/companion/platform/render/AetheriumFontManager.java");
        String src = java.nio.file.Files.readString(fontManager);
        assertTrue(src.contains("int gen = ++stitchGeneration;"),
                "AetheriumFontManager must increment stitchGeneration on each reload");
        assertFalse(src.contains("buildFontSet(tm, HUD_FONT_ID,"),
                "HUD FontSet stitch prefix must not reuse fixed HUD_FONT_ID");
        assertFalse(src.contains("buildFontSet(tm, UI_FONT_ID,"),
                "UI FontSet stitch prefix must not reuse fixed UI_FONT_ID");
        assertTrue(src.contains("stitchPath(\"hud_font\", gen)")
                && src.contains("stitchPath(\"ui_font\", gen)")
                && src.contains("stitchPath(\"mc_override_font\", gen)"),
                "All three FontSet scopes must use generation-scoped stitch prefixes");
    }

    @Test
    void testFontTextureMixinRegisteredAndUsesLinear() throws Exception {
        String mixinJson = java.nio.file.Files.readString(Path.of("src/main/resources/aetherium_companion.mixins.json"));
        assertTrue(mixinJson.contains("\"FontTextureMixin\""), "FontTextureMixin must be registered in mixins.json");
        String src = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/mixin/FontTextureMixin.java"));
        assertTrue(src.contains("FilterMode.LINEAR"), "FontTextureMixin must enable FilterMode.LINEAR");
        assertTrue(src.contains("aetherium_companion:"), "FontTextureMixin must only affect aetherium_companion font atlases");
    }

    @Test
    void testGlyphRenderStateMixinRegisteredAndUsesLinear() throws Exception {
        String mixinJson = java.nio.file.Files.readString(Path.of("src/main/resources/aetherium_companion.mixins.json"));
        assertTrue(mixinJson.contains("\"GlyphRenderStateMixin\""), "GlyphRenderStateMixin must be registered in mixins.json");
        String src = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/mixin/GlyphRenderStateMixin.java"));
        assertTrue(src.contains("method = \"textureSetup\""), "GlyphRenderStateMixin must hook textureSetup");
        assertTrue(src.contains("FilterMode.LINEAR"), "GlyphRenderStateMixin must override NEAREST with FilterMode.LINEAR");
        assertTrue(src.contains("aetherium_companion:"), "GlyphRenderStateMixin must only affect aetherium_companion font atlases");
    }

    @Test
    void testDashboardFontSearchAndSourceFilterWired() throws Exception {
        String src = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/ui/AetheriumDashboardScreen.java"));
        assertTrue(src.contains("private String fontSourceFilter = \"all\";"), "fontSourceFilter state missing");
        int start = src.indexOf("private boolean clickSettingsFonts");
        assertTrue(start > 0, "clickSettingsFonts missing");
        int end = src.indexOf("private void applyFontToScope", start);
        String body = src.substring(start, end);
        assertTrue(body.contains("fontSearchFocused = true;\n            searchFocused = false;\n            return true;")
                || body.contains("fontSearchFocused = true;\r\n            searchFocused = false;\r\n            return true;"),
                "Clicking font search box must consume click and return true");
        assertTrue(body.contains("fontSourceFilter = srcIds[i];"), "Source filter pills must update fontSourceFilter");
    }

    @Test
    void testUiScaleScissorDoesNotDoubleScale() throws Exception {
        String src = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/render/AetherUiRenderer.java"));
        int start = src.indexOf("public static void enableScaledScissor");
        assertTrue(start > 0, "enableScaledScissor method missing");
        int end = src.indexOf('}', start);
        String body = src.substring(start, end);
        assertFalse(body.contains("* s"), "enableScaledScissor must not re-multiply by uiScale");
        assertTrue(body.contains("g.enableScissor(x1, y1, x2, y2);"), "enableScaledScissor must delegate directly");
    }

    @Test
    void testCustomCapeHotReloadDetectsAddModifyDelete() throws Exception {
        Path tmp = java.nio.file.Files.createTempDirectory("aetherium-cape-test");
        com.aetherium.companion.core.cosmetics.CosmeticManager mgr =
                new com.aetherium.companion.core.cosmetics.CosmeticManager(tmp);
        List<String> changed = new java.util.ArrayList<>();
        mgr.setOnCustomCapeChanged(changed::add);
        mgr.load();
        try {
            assertFalse(mgr.pollCustomCapesIfChanged(), "No changes expected initially");

            Path capeFile = mgr.capesDir().resolve("live_test.png");
            java.nio.file.Files.write(capeFile, new byte[]{1, 2, 3, 4});
            assertTrue(mgr.pollCustomCapesIfChanged(), "Adding a cape must trigger hot-reload");
            assertNotNull(mgr.findById("custom_cape_live_test"), "Added cape must appear in allItems");
            assertTrue(changed.contains("custom_cape_live_test"), "Callback must receive added cape ID");

            changed.clear();
            java.nio.file.Files.write(capeFile, new byte[]{1, 2, 3, 4, 5, 6, 7, 8});
            assertTrue(mgr.pollCustomCapesIfChanged(), "Modifying a cape must trigger hot-reload");
            assertTrue(changed.contains("custom_cape_live_test"), "Callback must receive modified cape ID");

            changed.clear();
            java.nio.file.Files.delete(capeFile);
            assertTrue(mgr.pollCustomCapesIfChanged(), "Deleting a cape must trigger hot-reload");
            assertNull(mgr.findById("custom_cape_live_test"), "Deleted cape must be removed from allItems");
            assertTrue(changed.contains("custom_cape_live_test"), "Callback must receive deleted cape ID");
        } finally {
            mgr.stopCapeWatcher();
            try (var s = java.nio.file.Files.walk(tmp)) {
                s.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                    try { java.nio.file.Files.deleteIfExists(p); } catch (Exception ignored) {}
                });
            }
        }
    }

    @Test
    void testVietnameseDFallbackAndLockerPreviewScaling() throws Exception {
        String fontSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/render/AetheriumFontManager.java"));
        assertTrue(fontSrc.contains("\"be_vietnam_pro.ttf\", \"noto_sans.ttf\""),
                "be_vietnam_pro.ttf must be first in BUNDLED_FALLBACKS for clean Vietnamese Đ/diacritics");
        assertTrue(fontSrc.contains("skipBrokenDStroke"),
                "AetheriumFontManager must detect and skip broken U+0110 glyphs whose bar floats above D");
        String lockerSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/ui/AetheriumLockerScreen.java"));
        assertTrue(lockerSrc.contains("Math.round((viewX + 2) * uiScale)"),
                "Locker 3D player preview bounds must be scaled by uiScale so model stays centered");
    }

    private static int countAllCubes(com.aetherium.companion.core.cosmetics.CosmeticModelData.Bone b) {
        int n = b.cubes != null ? b.cubes.size() : 0;
        if (b.children != null) {
            for (var ch : b.children) n += countAllCubes(ch);
        }
        return n;
    }

    private static void validateCubesRecursive(String id, List<com.aetherium.companion.core.cosmetics.CosmeticModelData.Cube> cubes) {
        if (cubes == null) return;
        for (var c : cubes) {
            assertTrue(c.from[0] <= c.to[0] + 1e-4f && c.from[1] <= c.to[1] + 1e-4f && c.from[2] <= c.to[2] + 1e-4f,
                    id + " has inverted cube");
            if (c.faces != null) {
                for (var uv : c.faces.values()) {
                    assertTrue(uv.length >= 4, id + " has short UV array");
                    for (int i = 0; i < 4; i++) {
                        assertTrue(uv[i] >= -1e-4f && uv[i] <= 1.0001f, id + " UV out of [0..1]: " + uv[i]);
                    }
                }
            }
        }
    }

    private static void validateBoneRecursive(String id, com.aetherium.companion.core.cosmetics.CosmeticModelData.Bone b) {
        validateCubesRecursive(id, b.cubes);
        if (b.children != null) {
            for (var ch : b.children) validateBoneRecursive(id, ch);
        }
    }

    @Test
    void testCompiled3DCosmeticModelsValid() {
        var catalog = com.aetherium.companion.core.cosmetics.CosmeticModelData.loadCatalog();
        assertTrue(catalog.size() >= 185, "Expected >=185 compiled 3D cosmetic models, found " + catalog.size());
        Path base = Path.of("src/main/resources/assets/aetherium_companion/cosmetics");
        assertTrue(java.nio.file.Files.isRegularFile(base.resolve("LICENSES.md")), "LICENSES.md must be bundled for attribution");
        int animModels = 0;
        for (var entry : catalog) {
            var model = com.aetherium.companion.core.cosmetics.CosmeticModelData.loadFromResource(entry.id);
            assertNotNull(model, "Missing model JSON for " + entry.id);
            int totalCubes = model.cubes != null ? model.cubes.size() : 0;
            if (model.bones != null) {
                for (var b : model.bones) {
                    totalCubes += countAllCubes(b);
                    validateBoneRecursive(entry.id, b);
                }
            }
            validateCubesRecursive(entry.id, model.cubes);
            assertTrue(totalCubes > 0, "Model has no cubes (flat or boned): " + entry.id);
            assertTrue(java.nio.file.Files.isRegularFile(base.resolve("textures").resolve(entry.id + ".png")),
                    "Missing packed atlas PNG for " + entry.id);
            if (model.animations != null && !model.animations.isEmpty()) {
                animModels++;
                for (var ae : model.animations.entrySet()) {
                    var clip = ae.getValue();
                    assertTrue(clip.length > 0f && Float.isFinite(clip.length), entry.id + " invalid clip length: " + ae.getKey());
                    if (clip.tracks != null) {
                        for (var tr : clip.tracks.values()) {
                            for (var kfs : List.of(tr.rot, tr.pos, tr.scale)) {
                                if (kfs == null) continue;
                                for (var kf : kfs) {
                                    assertTrue(Float.isFinite(kf.t), entry.id + " non-finite keyframe time");
                                    for (float v : kf.v) assertTrue(Float.isFinite(v), entry.id + " non-finite keyframe val");
                                }
                            }
                        }
                    }
                }
            }
            if ("pet_clank".equals(entry.id) || "pet_kit".equals(entry.id)) {
                assertEquals(9, totalCubes, "ModelEngine hitbox cube must be stripped from " + entry.id);
                assertTrue(model.animations != null && model.animations.containsKey("idle"), entry.id + " must include idle animation");
            }
            if ("chicken_hat".equals(entry.id) || "frankenstein_mask".equals(entry.id) || "pumpkin_hat".equals(entry.id)) {
                assertTrue(model.useDisplayHead, entry.id + " must use exact Vanilla display.head transform");
            }
            if ("heart_hat".equals(entry.id)) {
                assertEquals(16, model.frameCount, "heart_hat must preserve 16-frame animated strip");
            }
            if ("angel_wings".equals(entry.id)) {
                assertTrue(model.cubes.stream().anyMatch(c -> c.wingSide != 0),
                        "angel_wings must tag cubes with wingSide for dual-wing flapping");
            }
            if ("ff1_cat_tail".equals(entry.id)) {
                assertEquals("body_tail", model.attachment, "ff1_cat_tail must attach to body_tail");
            }
            assertNotNull(entry.collection, entry.id + " must have collection metadata");
            assertFalse(entry.collection.isBlank(), entry.id + " collection must not be blank");
            assertNotNull(entry.author, entry.id + " must have author metadata");
            assertFalse(entry.author.isBlank(), entry.id + " author must not be blank");
        }
        assertTrue(animModels >= 30, "Expected >=30 models with original keyframe animations, found " + animModels);
        assertTrue(com.aetherium.companion.core.cosmetics.CosmeticCatalog.BUILT_IN.stream()
                        .anyMatch(i -> "cloak_mojang_original".equals(i.id()) && i.isMojangOriginalCape()),
                "Catalog must include Microsoft Account Original Cape");
        for (String removed : List.of("pet_baby_dragon", "pet_mini_bee", "pet_ghost",
                "m3d_pet_nm_figure_endermite_unboxed", "m3d_pet_nm_figure_snow_golem_unboxed",
                "m3d_pet_nm_figure_elder_guardian_unboxed", "m3d_pet_nm_figure_zombie_horse_unboxed")) {
            assertFalse(com.aetherium.companion.core.cosmetics.CosmeticCatalog.BUILT_IN.stream()
                    .anyMatch(i -> removed.equals(i.id())), "Removed pet must not be present: " + removed);
        }
    }

    @Test
    void testTitleScreenModMenuAndSyncClient() throws Exception {
        String titleSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/ui/AetheriumTitleScreen.java"));
        assertFalse(titleSrc.contains("\"title.dock.vanilla\""), "Title screen must remove Vanilla menu button");
        assertTrue(titleSrc.contains("com.terraformersmc.modmenu.gui.ModsScreen"), "Title screen must support Mod Menu");
        assertTrue(titleSrc.contains("new AetheriumXboxFriendsScreen(this)"), "Profile button must open Xbox Friends screen");

        String mixinSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/mixin/TitleScreenMixin.java"));
        assertTrue(mixinSrc.contains("languageSetupDone") && mixinSrc.contains("LanguageSelectScreen"),
                "First launch must open LanguageSelectScreen before AetheriumTitleScreen");

        String layerSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/cosmetics/AetheriumCosmeticLayer.java"));
        assertTrue(layerSrc.contains("-cube.wingSide * flapDeg"), "Wing flap must sweep backward (-wingSide)");

        String hudEdSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/ui/AetheriumHudEditorScreen.java"));
        assertTrue(hudEdSrc.contains("Quick-disable") || hudEdSrc.contains("quick-disable"), "HUD Editor must include quick-disable × button");

        var loadout = new com.aetherium.companion.core.cosmetics.CosmeticLoadout();
        loadout.toggleEquip(com.aetherium.companion.core.cosmetics.CosmeticCategory.PET, "m3d_pet_cubee_tnt");
        java.util.UUID u = java.util.UUID.randomUUID();
        String json = com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.serializeLoadout(u, loadout);
        assertNotNull(json);
        assertTrue(json.contains("m3d_pet_cubee_tnt"));
        assertEquals(u, com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.parseAndStoreJson(json, System.currentTimeMillis()));
    }

    @Test
    void testOutwardCcwWinding() {
        float x1 = 0f, y1 = 0f, z1 = 0f, x2 = 1f, y2 = 1f, z2 = 1f;
        float[][][] faces = {
                {{x2, y2, z1}, {x2, y1, z1}, {x1, y1, z1}, {0f, 0f, -1f}}, // north
                {{x1, y2, z2}, {x1, y1, z2}, {x2, y1, z2}, {0f, 0f, 1f}},  // south
                {{x2, y2, z2}, {x2, y1, z2}, {x2, y1, z1}, {1f, 0f, 0f}},  // east
                {{x1, y2, z1}, {x1, y1, z1}, {x1, y1, z2}, {-1f, 0f, 0f}}, // west
                {{x1, y2, z1}, {x1, y2, z2}, {x2, y2, z2}, {0f, 1f, 0f}},  // up
                {{x1, y1, z2}, {x1, y1, z1}, {x2, y1, z1}, {0f, -1f, 0f}}, // down
        };
        for (float[][] f : faces) {
            float[] e1 = {f[1][0] - f[0][0], f[1][1] - f[0][1], f[1][2] - f[0][2]};
            float[] e2 = {f[2][0] - f[0][0], f[2][1] - f[0][1], f[2][2] - f[0][2]};
            float cx = e1[1] * e2[2] - e1[2] * e2[1];
            float cy = e1[2] * e2[0] - e1[0] * e2[2];
            float cz = e1[0] * e2[1] - e1[1] * e2[0];
            float dot = cx * f[3][0] + cy * f[3][1] + cz * f[3][2];
            assertTrue(dot > 0f, "Face winding must be outward CCW, got dot=" + dot);
        }
    }

    @Test
    void testNumberTemplateAndGlossary() throws Exception {
        var t1 = com.aetherium.companion.core.translator.NumberTemplate.of("Buy price: 1,204 coins");
        var t2 = com.aetherium.companion.core.translator.NumberTemplate.of("Buy price: 1,310 coins");
        assertEquals(t1.template(), t2.template(), "Dynamic numbers must share 1 cache template");
        assertEquals("Giá mua: 1,310 xu", t2.restore("Giá mua: ⟦N0⟧ xu"));

        var colored = com.aetherium.companion.core.translator.NumberTemplate.of("§6HP: 540/1000");
        assertTrue(colored.template().startsWith("§6"), "Color code §6 must not be stripped as a number");

        assertTrue(com.aetherium.companion.core.translator.TranslationGlossary.shouldSkip("X: 120 Y: 64", "vi"));
        assertTrue(com.aetherium.companion.core.translator.TranslationGlossary.shouldSkip("Xin chào người chơi", "vi"));
        assertFalse(com.aetherium.companion.core.translator.TranslationGlossary.shouldSkip("Hello adventurer!", "vi"));

        Path tmp = java.nio.file.Files.createTempDirectory("aetherium-glossary-test");
        try {
            var glossary = new com.aetherium.companion.core.translator.TranslationGlossary(tmp.resolve("glossary.json"));
            glossary.load();
            var prot = glossary.protect("Welcome to SkyBlock, earn Coins and HP!");
            assertFalse(prot.text().contains("SkyBlock"));
            assertEquals("Welcome to SkyBlock, earn Coins and HP!", prot.restore(prot.text()));
        } finally {
            try (var s = java.nio.file.Files.walk(tmp)) {
                s.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                    try { java.nio.file.Files.deleteIfExists(p); } catch (Exception ignored) {}
                });
            }
        }
    }

    @Test
    void testTranslationCacheAndAllowance() throws Exception {
        Path tmp = java.nio.file.Files.createTempDirectory("aetherium-cache-test");
        try {
            Path cacheFile = tmp.resolve("cache.json");
            var cache = new com.aetherium.companion.core.translator.TranslationCache(cacheFile, 2);
            cache.put("vi", "Hello", "Xin chào");
            cache.put("vi", "Bye", "Tạm biệt");
            cache.saveIfDirty();
            assertTrue(java.nio.file.Files.isRegularFile(cacheFile));

            var reloaded = new com.aetherium.companion.core.translator.TranslationCache(cacheFile, 2);
            reloaded.load();
            assertEquals("Xin chào", reloaded.get("vi", "Hello"));
            assertEquals("Tạm biệt", reloaded.get("vi", "Bye"));

            var allowance = new com.aetherium.companion.core.translator.TranslationAllowance(3);
            long now = 1_000_000L;
            assertTrue(allowance.take(10, now));
            assertTrue(allowance.take(10, now + 10));
            assertTrue(allowance.take(10, now + 20));
            assertFalse(allowance.take(10, now + 30), "Rate limiter must block 4th request inside same minute");
            assertTrue(allowance.take(10, now + 61_000L), "Rate limiter must reset after 60s");
        } finally {
            try (var s = java.nio.file.Files.walk(tmp)) {
                s.sorted(java.util.Comparator.reverseOrder()).forEach(p -> {
                    try { java.nio.file.Files.deleteIfExists(p); } catch (Exception ignored) {}
                });
            }
        }
    }

    @Test
    void testServerTranslatorRegisteredAndMixins() throws Exception {
        var cfg = AetherConfig.createDefaultProfile();
        var tr = cfg.modules.get("server_translator");
        assertNotNull(tr, "server_translator must exist in default profile");
        assertTrue(tr.enabled, "server_translator must be enabled by default");
        assertEquals("auto", tr.getParam("chatMode", ""), "Default chatMode must be auto");
        assertEquals("auto", tr.getParam("tooltipMode", ""), "Default tooltipMode must be auto");
        String mixinJson = java.nio.file.Files.readString(Path.of("src/main/resources/aetherium_companion.mixins.json"));
        for (String m : List.of("ChatComponentMixin", "AbstractContainerScreenMixin", "HudTranslatorMixin", "BossHealthOverlayMixin")) {
            assertTrue(mixinJson.contains("\"" + m + "\""), "Missing mixin registration: " + m);
        }
        String chatMixin = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/mixin/ChatComponentMixin.java"));
        assertTrue(chatMixin.contains("buildChatWithButton"), "ChatComponentMixin must append [Dịch]/[TR] button");
        String containerMixin = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/platform/mixin/AbstractContainerScreenMixin.java"));
        assertTrue(containerMixin.contains("keyPressed") && containerMixin.contains("requestTooltipTranslation"),
                "AbstractContainerScreenMixin must handle G/X/V tooltip hotkeys");
        String clientSrc = java.nio.file.Files.readString(Path.of("src/main/java/com/aetherium/companion/AetheriumCompanionClient.java"));
        // Verify Hypixel player-chat detection for npcServerOnly mode
        assertTrue(com.aetherium.companion.platform.translator.ServerTranslatorService.isLikelyPlayerChat("[198] [MVP+] Avegeorge013785: hello"));
        assertTrue(com.aetherium.companion.platform.translator.ServerTranslatorService.isLikelyPlayerChat("[380] ✿ ♻ [VIP+] Look550: hi"));
        assertTrue(com.aetherium.companion.platform.translator.ServerTranslatorService.isLikelyPlayerChat("Party > [VIP] Bob: go"));
        assertFalse(com.aetherium.companion.platform.translator.ServerTranslatorService.isLikelyPlayerChat("[NPC] Villager: Hello traveler!"));
        assertFalse(com.aetherium.companion.platform.translator.ServerTranslatorService.isLikelyPlayerChat("You found a Fairy Soul!"));
        assertTrue(clientSrc.contains("translate_msg") && clientSrc.contains("keyTranslateGoogle")
                && clientSrc.contains("keyTranslateAi") && clientSrc.contains("keyRevertTranslation"),
                "AetheriumCompanionClient must register translate_msg command and G/X/V keybinds");
    }
}
