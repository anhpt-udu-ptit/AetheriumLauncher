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
        assertEquals(2, pm.state().uiRevampVersion);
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

    @Test
    void testCompiled3DCosmeticModelsValid() {
        var catalog = com.aetherium.companion.core.cosmetics.CosmeticModelData.loadCatalog();
        assertTrue(catalog.size() >= 30, "Expected >=30 compiled 3D cosmetic models, found " + catalog.size());
        Path base = Path.of("src/main/resources/assets/aetherium_companion/cosmetics");
        assertTrue(java.nio.file.Files.isRegularFile(base.resolve("LICENSES.md")), "LICENSES.md must be bundled for attribution");
        for (var entry : catalog) {
            var model = com.aetherium.companion.core.cosmetics.CosmeticModelData.loadFromResource(entry.id);
            assertNotNull(model, "Missing model JSON for " + entry.id);
            assertFalse(model.cubes.isEmpty(), "Model has no cubes: " + entry.id);
            assertTrue(java.nio.file.Files.isRegularFile(base.resolve("textures").resolve(entry.id + ".png")),
                    "Missing packed atlas PNG for " + entry.id);
        }
    }
}
