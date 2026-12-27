package com.aetherium.companion.platform.render;

import com.aetherium.companion.AetheriumCompanionClient;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.util.Map;
import java.util.function.Supplier;

/**
 * 4x Hi-DPI SDF vector icon atlas (512x256, 8x4 grid of 64x64 anti-aliased tiles).
 * Pure white RGB + smooth SDF alpha so icons tint cleanly to any theme color in 1 blit.
 */
public final class AetheriumIconAtlas {
    public static final int GRID_COLS = 8;
    public static final int GRID_ROWS = 8;
    public static final int TILE = 64;
    public static final int ATLAS_W = GRID_COLS * TILE; // 512
    public static final int ATLAS_H = GRID_ROWS * TILE; // 512

    public static final Identifier ICONS_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "ui_icons_hd_v4"
    );

    private static final Map<String, Integer> INDEX_MAP = Map.ofEntries(
            Map.entry("fps", 0),
            Map.entry("ping", 1),
            Map.entry("coords", 2),
            Map.entry("armor", 3),
            Map.entry("potions", 4),
            Map.entry("keystrokes", 5),
            Map.entry("telemetry", 6),
            Map.entry("toggle_sprint", 7),
            Map.entry("zoom", 8),
            Map.entry("fullbright", 9),
            Map.entry("freelook", 10),
            Map.entry("time_weather", 11),
            Map.entry("cps", 12),
            Map.entry("direction", 13),
            Map.entry("reach", 14),
            Map.entry("combo", 15),
            Map.entry("speed", 16),
            Map.entry("item_counter", 17),
            Map.entry("day_counter", 18),
            Map.entry("clock", 19),
            Map.entry("playtime", 20),
            Map.entry("stopwatch", 21),
            Map.entry("server_address", 22),
            Map.entry("saturation", 23),
            Map.entry("pack_display", 24),
            Map.entry("waypoints", 25),
            Map.entry("crosshair", 26),
            Map.entry("no_hurt_cam", 27),
            Map.entry("fov_changer", 28),
            Map.entry("tnt_countdown", 29),
            Map.entry("fog_customizer", 30),
            Map.entry("low_fire", 31),
            Map.entry("nick_hider", 2),
            // Crisp 4x SDF UI Icons (zero pixel g.fill icons anywhere)
            Map.entry("ui_person", 32),
            Map.entry("ui_users", 33),
            Map.entry("ui_shirt", 34),
            Map.entry("ui_discover", 35),
            Map.entry("ui_grid", 36),
            Map.entry("ui_gear", 37),
            Map.entry("ui_lang", 38),
            Map.entry("ui_exit", 39),
            Map.entry("ui_palette", 40),
            Map.entry("ui_close", 41),
            Map.entry("ui_eye", 42),
            Map.entry("ui_play", 43),
            Map.entry("ui_flip", 44),
            Map.entry("ui_sliders", 45),
            Map.entry("ui_bookmark", 46),
            Map.entry("ui_more", 47),
            Map.entry("ui_check", 48),
            Map.entry("ui_plus", 49),
            Map.entry("ui_info", 50),
            Map.entry("ui_back", 51),
            Map.entry("ui_search", 52),
            Map.entry("ui_folder", 53),
            Map.entry("ui_font", 54),
            Map.entry("ui_image", 55),
            Map.entry("ui_trash", 56),
            Map.entry("ui_refresh", 57),
            Map.entry("ui_arrow_up", 58)
    );

    private static boolean initialized = false;
    private static DynamicTexture texture = null;

    private AetheriumIconAtlas() {}

    private static final class LinearDynamicTexture extends DynamicTexture {
        LinearDynamicTexture(Supplier<String> name, NativeImage image) {
            super(name, image);
            applyLinearSampler();
        }

        @Override
        public void upload() {
            super.upload();
            applyLinearSampler();
        }

        private void applyLinearSampler() {
            try {
                this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
            } catch (Throwable ignored) {}
        }
    }

    public static void ensureInitialized() {
        if (initialized) return;
        initialized = true;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;

        NativeImage img = new NativeImage(NativeImage.Format.RGBA, ATLAS_W, ATLAS_H, true);
        for (int idx = 0; idx < GRID_COLS * GRID_ROWS; idx++) {
            bakeTile(img, idx);
        }
        texture = new LinearDynamicTexture(() -> "aetherium_ui_icons_hd_v3", img);
        texture.upload();
        mc.getTextureManager().register(ICONS_ID, texture);
    }

    public static void release() {
        if (texture != null) {
            try {
                Minecraft.getInstance().getTextureManager().release(ICONS_ID);
            } catch (Throwable ignored) {}
            texture = null;
        }
        initialized = false;
    }

    public static void drawIcon(GuiGraphicsExtractor g, String moduleId, int x, int y, int size, int argb) {
        if (size <= 0 || (argb >>> 24) == 0) return;
        ensureInitialized();
        int idx = INDEX_MAP.getOrDefault(moduleId, 2);
        int col = idx % GRID_COLS;
        int row = idx / GRID_COLS;
        g.blit(RenderPipelines.GUI_TEXTURED, ICONS_ID,
                x, y,
                col * TILE, row * TILE,
                size, size,
                TILE, TILE,
                ATLAS_W, ATLAS_H,
                argb);
    }

    private static void bakeTile(NativeImage img, int idx) {
        int ox = (idx % GRID_COLS) * TILE;
        int oy = (idx / GRID_COLS) * TILE;
        float pad = 6.0f;
        float span = TILE - pad * 2.0f;
        float aa = 0.05f;

        for (int py = 0; py < TILE; py++) {
            for (int px = 0; px < TILE; px++) {
                if (px == 0 || py == 0 || px == TILE - 1 || py == TILE - 1) {
                    img.setPixel(ox + px, oy + py, 0);
                    continue;
                }
                float x = ((px + 0.5f - pad) / span) * 2.0f - 1.0f;
                float y = ((py + 0.5f - pad) / span) * 2.0f - 1.0f;
                float d = evalIcon(idx, x, y);
                float alpha = smoothstep(aa, -aa, d);
                int a = Math.max(0, Math.min(255, Math.round(alpha * 255f)));
                img.setPixel(ox + px, oy + py, a == 0 ? 0 : ((a << 24) | 0x00FFFFFF));
            }
        }
    }

    private static float evalIcon(int idx, float x, float y) {
        return switch (idx) {
            case 0 -> iconFpsGauge(x, y);
            case 1 -> iconPingWaves(x, y);
            case 2 -> iconCompass(x, y);
            case 3 -> iconShield(x, y);
            case 4 -> iconFlask(x, y);
            case 5 -> iconKeycaps(x, y);
            case 6 -> iconPulse(x, y);
            case 7 -> iconChevrons(x, y);
            case 8 -> iconZoom(x, y);
            case 9 -> iconSun(x, y);
            case 10 -> iconEye(x, y);
            case 11 -> iconMoonStar(x, y);
            case 12 -> iconMouse(x, y);          // cps
            case 13 -> iconDirectionBar(x, y);   // direction
            case 14 -> iconRuler(x, y);          // reach
            case 15 -> iconCrossedSwords(x, y);  // combo
            case 16 -> iconWind(x, y);           // speed
            case 17 -> iconGridBoxes(x, y);      // item_counter
            case 18 -> iconSunrise(x, y);        // day_counter
            case 19 -> iconClock(x, y);          // clock
            case 20 -> iconHourglass(x, y);      // playtime
            case 21 -> iconStopwatch(x, y);      // stopwatch
            case 22 -> iconGlobe(x, y);          // server_address
            case 23 -> iconDrop(x, y);           // saturation
            case 24 -> iconLayers(x, y);         // pack_display
            case 25 -> iconPin(x, y);            // waypoints
            case 26 -> iconCrosshair(x, y);      // crosshair
            case 27 -> iconSlashCircle(x, y);    // no_hurt_cam
            case 28 -> iconFovCone(x, y);        // fov_changer
            case 29 -> iconBomb(x, y);           // tnt_countdown
            case 30 -> iconFog(x, y);            // fog_customizer
            case 31 -> iconFlame(x, y);          // low_fire
            // Crisp UI icons
            case 32 -> uiPerson(x, y);
            case 33 -> uiUsers(x, y);
            case 34 -> uiShirt(x, y);
            case 35 -> uiDiscover(x, y);
            case 36 -> uiGrid(x, y);
            case 37 -> uiGear(x, y);
            case 38 -> uiLang(x, y);
            case 39 -> uiExit(x, y);
            case 40 -> uiPalette(x, y);
            case 41 -> uiClose(x, y);
            case 42 -> uiEye(x, y);
            case 43 -> uiPlay(x, y);
            case 44 -> uiFlip(x, y);
            case 45 -> uiSliders(x, y);
            case 46 -> uiBookmark(x, y);
            case 47 -> uiMore(x, y);
            case 48 -> uiCheck(x, y);
            case 49 -> uiPlus(x, y);
            case 50 -> uiInfo(x, y);
            case 51 -> uiBack(x, y);
            case 52 -> uiSearch(x, y);
            case 53 -> uiFolder(x, y);
            case 54 -> uiFont(x, y);
            case 55 -> uiImage(x, y);
            case 56 -> uiTrash(x, y);
            case 57 -> uiRefresh(x, y);
            case 58 -> uiArrowUp(x, y);
            default -> sdRing(x, y, 0f, 0f, 0.55f, 0.10f);
        };
    }

    private static float iconFpsGauge(float x, float y) {
        float d = sdArc(x, y - 0.10f, 0.68f, (float) Math.toRadians(-205), (float) Math.toRadians(25), 0.10f);
        d = min(d, sdCircle(x, y - 0.10f, 0.12f));
        d = min(d, sdSegment(x, y, 0f, 0.10f, 0.40f, -0.26f, 0.095f));
        d = min(d, sdSegment(x, y, -0.44f, 0.10f, -0.56f, 0.10f, 0.06f));
        return min(d, sdSegment(x, y, 0f, -0.34f, 0f, -0.46f, 0.06f));
    }

    private static float iconPingWaves(float x, float y) {
        float oy = 0.52f;
        float d = sdCircle(x, y - oy, 0.12f);
        float a0 = (float) Math.toRadians(-132), a1 = (float) Math.toRadians(-48);
        d = min(d, sdArc(x, y - oy, 0.38f, a0, a1, 0.09f));
        d = min(d, sdArc(x, y - oy, 0.66f, a0, a1, 0.09f));
        return min(d, sdArc(x, y - oy, 0.94f, a0, a1, 0.09f));
    }

    private static float iconCompass(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.70f, 0.09f);
        d = min(d, sdSegment(x, y, 0f, -0.70f, 0f, -0.54f, 0.06f));
        d = min(d, sdSegment(x, y, 0f, 0.54f, 0f, 0.70f, 0.06f));
        d = min(d, sdSegment(x, y, -0.70f, 0f, -0.54f, 0f, 0.06f));
        d = min(d, sdSegment(x, y, 0.54f, 0f, 0.70f, 0f, 0.06f));
        float diamond = (Math.abs(x) / 0.22f + Math.abs(y) / 0.44f - 1.0f) * 0.20f;
        return min(d, diamond);
    }

    private static float iconShield(float x, float y) {
        float ax = Math.abs(x);
        float d = sdSegment(ax, y, 0f, -0.60f, 0.56f, -0.46f, 0.095f);
        d = min(d, sdSegment(ax, y, 0.56f, -0.46f, 0.56f, -0.02f, 0.095f));
        d = min(d, sdSegment(ax, y, 0.56f, -0.02f, 0.34f, 0.42f, 0.095f));
        d = min(d, sdSegment(ax, y, 0.34f, 0.42f, 0f, 0.70f, 0.095f));
        return min(d, sdSegment(x, y, 0f, -0.34f, 0f, 0.36f, 0.065f));
    }

    private static float iconFlask(float x, float y) {
        float ax = Math.abs(x);
        float d = sdSegment(x, y, -0.26f, -0.66f, 0.26f, -0.66f, 0.09f);
        d = min(d, sdSegment(ax, y, 0.16f, -0.66f, 0.16f, -0.24f, 0.09f));
        float bulb = Math.abs((float) Math.hypot(x, y - 0.22f) - 0.48f) - 0.09f;
        if (y < -0.18f && ax < 0.24f) bulb = 1f;
        return min(min(d, bulb), sdSegment(x, y, -0.30f, 0.24f, 0.30f, 0.24f, 0.065f));
    }

    private static float iconKeycaps(float x, float y) {
        float d = sdRoundedBoxOutline(x, y + 0.34f, 0.20f, 0.20f, 0.07f, 0.07f);
        d = min(d, sdRoundedBoxOutline(x + 0.50f, y - 0.24f, 0.20f, 0.20f, 0.07f, 0.07f));
        d = min(d, sdRoundedBoxOutline(x, y - 0.24f, 0.20f, 0.20f, 0.07f, 0.07f));
        return min(d, sdRoundedBoxOutline(x - 0.50f, y - 0.24f, 0.20f, 0.20f, 0.07f, 0.07f));
    }

    private static float iconPulse(float x, float y) {
        float d = sdSegment(x, y, -0.76f, 0.08f, -0.38f, 0.08f, 0.095f);
        d = min(d, sdSegment(x, y, -0.38f, 0.08f, -0.18f, -0.52f, 0.095f));
        d = min(d, sdSegment(x, y, -0.18f, -0.52f, 0.08f, 0.48f, 0.095f));
        d = min(d, sdSegment(x, y, 0.08f, 0.48f, 0.30f, -0.14f, 0.095f));
        d = min(d, sdSegment(x, y, 0.30f, -0.14f, 0.48f, 0.08f, 0.095f));
        return min(d, sdSegment(x, y, 0.48f, 0.08f, 0.76f, 0.08f, 0.095f));
    }

    private static float iconChevrons(float x, float y) {
        float ay = Math.abs(y);
        return min(sdSegment(x, ay, -0.50f, 0.46f, -0.06f, 0f, 0.11f),
                sdSegment(x, ay, 0.04f, 0.46f, 0.48f, 0f, 0.11f));
    }

    private static float iconZoom(float x, float y) {
        return min(sdRing(x, y, -0.14f, -0.14f, 0.44f, 0.095f),
                sdSegment(x, y, 0.18f, 0.18f, 0.66f, 0.66f, 0.11f));
    }

    private static float iconSun(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.30f, 0.09f);
        for (int i = 0; i < 8; i++) {
            double ang = i * Math.PI / 4.0;
            float cx = (float) Math.cos(ang), cy = (float) Math.sin(ang);
            d = min(d, sdSegment(x, y, cx * 0.50f, cy * 0.50f, cx * 0.72f, cy * 0.72f, 0.08f));
        }
        return d;
    }

    private static float iconEye(float x, float y) {
        float ay = Math.abs(y);
        float d = sdArc(x, ay + 0.52f, 0.90f, (float) Math.toRadians(36), (float) Math.toRadians(144), 0.085f);
        return min(min(d, sdRing(x, y, 0f, 0f, 0.25f, 0.08f)), sdCircle(x, y, 0.10f));
    }

    private static float iconMoonStar(float x, float y) {
        float moon = Math.max(sdCircle(x + 0.06f, y - 0.04f, 0.56f), -sdCircle(x - 0.20f, y + 0.16f, 0.46f));
        float star = min(sdSegment(x, y, 0.44f, -0.58f, 0.44f, -0.18f, 0.055f),
                sdSegment(x, y, 0.24f, -0.38f, 0.64f, -0.38f, 0.055f));
        return min(moon, star);
    }

    private static float iconMouse(float x, float y) {
        float d = sdRoundedBoxOutline(x, y, 0.42f, 0.64f, 0.40f, 0.09f);
        return min(d, sdSegment(x, y, 0f, -0.58f, 0f, -0.10f, 0.08f));
    }

    private static float iconDirectionBar(float x, float y) {
        float d = sdSegment(x, y, -0.74f, 0f, 0.74f, 0f, 0.08f);
        d = min(d, sdSegment(x, y, -0.45f, -0.18f, -0.45f, 0.18f, 0.07f));
        d = min(d, sdSegment(x, y, 0f, -0.34f, 0f, 0.28f, 0.09f));
        return min(d, sdSegment(x, y, 0.45f, -0.18f, 0.45f, 0.18f, 0.07f));
    }

    private static float iconRuler(float x, float y) {
        float d = sdSegment(x, y, -0.70f, 0f, 0.70f, 0f, 0.085f);
        d = min(d, sdSegment(x, y, -0.70f, -0.28f, -0.70f, 0.28f, 0.085f));
        return min(d, sdSegment(x, y, 0.70f, -0.28f, 0.70f, 0.28f, 0.085f));
    }

    private static float iconCrossedSwords(float x, float y) {
        float ax = Math.abs(x);
        float d = sdSegment(ax, y, 0f, 0f, 0.56f, -0.56f, 0.095f);
        d = min(d, sdSegment(ax, y, 0f, 0f, 0.56f, 0.56f, 0.095f));
        return min(d, sdSegment(ax, y, 0.26f, 0.44f, 0.44f, 0.26f, 0.07f));
    }

    private static float iconWind(float x, float y) {
        float d = sdSegment(x, y, -0.72f, -0.30f, 0.42f, -0.30f, 0.085f);
        d = min(d, sdSegment(x, y, -0.52f, 0f, 0.72f, 0f, 0.085f));
        return min(d, sdSegment(x, y, -0.72f, 0.30f, 0.24f, 0.30f, 0.085f));
    }

    private static float iconGridBoxes(float x, float y) {
        float d = sdRoundedBoxOutline(x + 0.34f, y + 0.34f, 0.22f, 0.22f, 0.06f, 0.075f);
        d = min(d, sdRoundedBoxOutline(x - 0.34f, y + 0.34f, 0.22f, 0.22f, 0.06f, 0.075f));
        d = min(d, sdRoundedBoxOutline(x + 0.34f, y - 0.34f, 0.22f, 0.22f, 0.06f, 0.075f));
        return min(d, sdRoundedBoxOutline(x - 0.34f, y - 0.34f, 0.22f, 0.22f, 0.06f, 0.075f));
    }

    private static float iconSunrise(float x, float y) {
        float d = sdArc(x, y - 0.26f, 0.44f, (float) Math.PI, 0f + (float) (Math.PI * 2.0), 0.09f);
        if (y > 0.26f) d = 1f;
        return min(d, sdSegment(x, y, -0.72f, 0.30f, 0.72f, 0.30f, 0.09f));
    }

    private static float iconClock(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.66f, 0.09f);
        d = min(d, sdSegment(x, y, 0f, 0f, 0f, -0.40f, 0.085f));
        return min(d, sdSegment(x, y, 0f, 0f, 0.32f, 0.16f, 0.085f));
    }

    private static float iconHourglass(float x, float y) {
        float ay = Math.abs(y);
        float d = sdSegment(x, ay, -0.48f, 0.62f, 0.48f, 0.62f, 0.09f);
        return min(d, sdSegment(Math.abs(x), ay, 0f, 0f, 0.42f, 0.62f, 0.09f));
    }

    private static float iconStopwatch(float x, float y) {
        float d = sdRing(x, y - 0.10f, 0f, 0f, 0.56f, 0.09f);
        d = min(d, sdSegment(x, y, -0.20f, -0.68f, 0.20f, -0.68f, 0.085f));
        return min(d, sdSegment(x, y, 0f, 0.10f, 0.28f, -0.20f, 0.085f));
    }

    private static float iconGlobe(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.66f, 0.09f);
        d = min(d, sdSegment(x, y, -0.64f, 0f, 0.64f, 0f, 0.07f));
        return min(d, sdSegment(x, y, 0f, -0.64f, 0f, 0.64f, 0.07f));
    }

    private static float iconDrop(float x, float y) {
        float ax = Math.abs(x);
        float d = sdArc(x, y - 0.22f, 0.42f, 0f, (float) Math.PI, 0.09f);
        return min(d, sdSegment(ax, y, 0.42f, 0.22f, 0f, -0.62f, 0.09f));
    }

    private static float iconLayers(float x, float y) {
        float d = sdSegment(x, y, -0.62f, -0.34f, 0.62f, -0.34f, 0.09f);
        d = min(d, sdSegment(x, y, -0.62f, 0f, 0.62f, 0f, 0.09f));
        return min(d, sdSegment(x, y, -0.62f, 0.34f, 0.62f, 0.34f, 0.09f));
    }

    private static float iconPin(float x, float y) {
        float d = sdRing(x, y + 0.16f, 0f, 0f, 0.38f, 0.09f);
        return min(d, sdSegment(Math.abs(x), y, 0.34f, 0.06f, 0f, 0.68f, 0.09f));
    }

    private static float iconCrosshair(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.48f, 0.085f);
        d = min(d, sdSegment(Math.abs(x), y, 0.30f, 0f, 0.72f, 0f, 0.08f));
        d = min(d, sdSegment(x, Math.abs(y), 0f, 0.30f, 0f, 0.72f, 0.08f));
        return min(d, sdCircle(x, y, 0.10f));
    }

    private static float iconSlashCircle(float x, float y) {
        return min(sdRing(x, y, 0f, 0f, 0.64f, 0.09f),
                sdSegment(x, y, -0.45f, -0.45f, 0.45f, 0.45f, 0.09f));
    }

    private static float iconFovCone(float x, float y) {
        float ay = Math.abs(y);
        float d = sdSegment(x, ay, -0.64f, 0f, 0.56f, 0.56f, 0.095f);
        return min(d, sdArc(x + 0.64f, y, 1.18f, (float) Math.toRadians(-26), (float) Math.toRadians(26), 0.08f));
    }

    private static float iconBomb(float x, float y) {
        float d = sdRing(x, y - 0.14f, 0f, 0f, 0.48f, 0.095f);
        d = min(d, sdSegment(x, y, 0.24f, -0.26f, 0.46f, -0.52f, 0.08f));
        return min(d, sdCircle(x - 0.52f, y + 0.56f, 0.10f));
    }

    private static float iconFog(float x, float y) {
        float d = sdSegment(x, y, -0.68f, -0.28f, 0.46f, -0.28f, 0.085f);
        d = min(d, sdSegment(x, y, -0.46f, 0.02f, 0.68f, 0.02f, 0.085f));
        return min(d, sdSegment(x, y, -0.68f, 0.32f, 0.52f, 0.32f, 0.085f));
    }

    private static float iconFlame(float x, float y) {
        float ax = Math.abs(x);
        float d = sdArc(x, y - 0.20f, 0.44f, 0f, (float) Math.PI, 0.095f);
        d = min(d, sdSegment(ax, y, 0.44f, 0.20f, 0f, -0.64f, 0.095f));
        return min(d, sdCircle(x, y - 0.20f, 0.16f));
    }

    // --- Smooth 4x Hi-DPI SDF UI Icons (tiles 32..46) ---

    private static float uiPerson(float x, float y) {
        float head = sdCircle(x, y + 0.34f, 0.30f);
        float body = sdArc(x, y - 0.72f, 0.62f, (float) Math.toRadians(-152), (float) Math.toRadians(-28), 0.13f);
        float fillBody = Math.max(sdCircle(x, y - 0.66f, 0.62f), 0.10f - y);
        return min(min(head, body), y > 0.06f && y < 0.72f ? fillBody : 1f);
    }

    private static float uiUsers(float x, float y) {
        // Front person (left-center)
        float h1 = sdCircle(x + 0.20f, y + 0.30f, 0.25f);
        float b1 = sdArc(x + 0.20f, y - 0.68f, 0.52f, (float) Math.toRadians(-155), (float) Math.toRadians(-25), 0.11f);
        // Back person (right, slightly higher & softer silhouette)
        float h2 = sdCircle(x - 0.38f, y + 0.36f, 0.20f);
        float b2 = sdArc(x - 0.38f, y - 0.52f, 0.42f, (float) Math.toRadians(-118), (float) Math.toRadians(-30), 0.095f);
        return min(min(h1, b1), min(h2, b2));
    }

    private static float uiShirt(float x, float y) {
        float ax = Math.abs(x);
        // Collar dip
        float d = sdArc(x, y + 0.70f, 0.24f, (float) Math.toRadians(22), (float) Math.toRadians(158), 0.08f);
        // Shoulders
        d = min(d, sdSegment(ax, y, 0.22f, -0.60f, 0.52f, -0.50f, 0.085f));
        // Outer sleeves
        d = min(d, sdSegment(ax, y, 0.52f, -0.50f, 0.78f, -0.14f, 0.085f));
        d = min(d, sdSegment(ax, y, 0.78f, -0.14f, 0.58f, 0.04f, 0.085f));
        d = min(d, sdSegment(ax, y, 0.58f, 0.04f, 0.44f, -0.10f, 0.085f));
        // Side torso & hem
        d = min(d, sdSegment(ax, y, 0.44f, -0.10f, 0.44f, 0.62f, 0.085f));
        return min(d, sdSegment(x, y, -0.44f, 0.62f, 0.44f, 0.62f, 0.085f));
    }

    private static float uiDiscover(float x, float y) {
        float ring = sdRing(x, y, 0f, 0f, 0.68f, 0.085f);
        // Equator
        float eq = sdSegment(x, y, -0.66f, 0f, 0.66f, 0f, 0.07f);
        // Stylized elliptical meridian
        float mer = Math.abs((float) Math.hypot(x * 2.0f, y) - 0.68f) / 1.65f - 0.065f;
        return min(min(ring, eq), mer);
    }

    private static float uiGrid(float x, float y) {
        float d = sdRoundedBoxFilled(x + 0.36f, y + 0.36f, 0.24f, 0.24f, 0.09f);
        d = min(d, sdRoundedBoxFilled(x - 0.36f, y + 0.36f, 0.24f, 0.24f, 0.09f));
        d = min(d, sdRoundedBoxFilled(x + 0.36f, y - 0.36f, 0.24f, 0.24f, 0.09f));
        return min(d, sdRoundedBoxFilled(x - 0.36f, y - 0.36f, 0.24f, 0.24f, 0.09f));
    }

    private static float uiGear(float x, float y) {
        float d = sdRing(x, y, 0f, 0f, 0.44f, 0.135f);
        for (int i = 0; i < 8; i++) {
            double ang = i * (Math.PI / 4.0);
            float cx = (float) Math.cos(ang), cy = (float) Math.sin(ang);
            d = min(d, sdSegment(x, y, cx * 0.46f, cy * 0.46f, cx * 0.66f, cy * 0.66f, 0.125f));
        }
        return Math.max(d, -sdCircle(x, y, 0.24f));
    }

    private static float uiLang(float x, float y) {
        // Sleek A/translate glyph
        float ax = Math.abs(x + 0.16f);
        float d = sdSegment(ax, y, 0f, -0.56f, 0.36f, 0.34f, 0.085f);
        d = min(d, sdSegment(x + 0.16f, y, -0.22f, 0.04f, 0.22f, 0.04f, 0.08f));
        // Secondary small accent bar & dot
        d = min(d, sdSegment(x - 0.44f, y, -0.20f, -0.18f, 0.20f, -0.18f, 0.075f));
        d = min(d, sdSegment(x - 0.44f, y, 0f, -0.18f, 0f, 0.28f, 0.075f));
        return min(d, sdSegment(x, y, -0.60f, 0.60f, 0.60f, 0.60f, 0.07f));
    }

    private static float uiExit(float x, float y) {
        // Right door frame
        float d = sdSegment(x, y, 0.04f, -0.60f, 0.62f, -0.60f, 0.085f);
        d = min(d, sdSegment(x, y, 0.62f, -0.60f, 0.62f, 0.60f, 0.085f));
        d = min(d, sdSegment(x, y, 0.04f, 0.60f, 0.62f, 0.60f, 0.085f));
        // Left exit arrow
        d = min(d, sdSegment(x, y, -0.60f, 0f, 0.24f, 0f, 0.09f));
        d = min(d, sdSegment(x, y, -0.60f, 0f, -0.26f, -0.32f, 0.09f));
        return min(d, sdSegment(x, y, -0.60f, 0f, -0.26f, 0.32f, 0.09f));
    }

    private static float uiPalette(float x, float y) {
        // Sleek diagonal paintbrush
        float handle = sdSegment(x, y, 0.56f, -0.56f, -0.04f, 0.04f, 0.11f);
        float ferrule = sdSegment(x, y, -0.04f, 0.04f, -0.20f, 0.20f, 0.14f);
        float tip = sdCircle(x + 0.38f, y - 0.38f, 0.22f);
        float taper = sdSegment(x, y, -0.38f, 0.38f, -0.62f, 0.60f, 0.08f);
        return min(min(handle, ferrule), min(tip, taper));
    }

    private static float uiClose(float x, float y) {
        return min(sdSegment(x, y, -0.48f, -0.48f, 0.48f, 0.48f, 0.105f),
                sdSegment(x, y, 0.48f, -0.48f, -0.48f, 0.48f, 0.105f));
    }

    private static float uiEye(float x, float y) {
        float ay = Math.abs(y);
        float lid = sdArc(x, ay + 0.52f, 0.90f, (float) Math.toRadians(36), (float) Math.toRadians(144), 0.085f);
        float iris = sdRing(x, y, 0f, 0f, 0.27f, 0.08f);
        float pupil = sdCircle(x, y, 0.11f);
        return min(min(lid, iris), pupil);
    }

    private static float uiPlay(float x, float y) {
        // Pointing strictly RIGHT (+X), optically centered
        return sdEquilateralTriangleRounded(x + 0.12f, y, 0.58f, 0.08f);
    }

    public static float evalPlaySdfForTest(float x, float y) {
        return uiPlay(x, y);
    }

    public static float evalEyeSdfForTest(float x, float y) {
        return uiEye(x, y);
    }

    private static float uiMore(float x, float y) {
        float d = sdCircle(x + 0.52f, y, 0.14f);
        d = min(d, sdCircle(x, y, 0.14f));
        return min(d, sdCircle(x - 0.52f, y, 0.14f));
    }

    private static float uiCheck(float x, float y) {
        return min(sdSegment(x, y, -0.58f, 0.04f, -0.14f, 0.46f, 0.11f),
                sdSegment(x, y, -0.14f, 0.46f, 0.62f, -0.44f, 0.11f));
    }

    private static float uiPlus(float x, float y) {
        return min(sdSegment(x, y, -0.54f, 0f, 0.54f, 0f, 0.105f),
                sdSegment(x, y, 0f, -0.54f, 0f, 0.54f, 0.105f));
    }

    private static float uiInfo(float x, float y) {
        float ring = sdRing(x, y, 0f, 0f, 0.68f, 0.085f);
        float dot = sdCircle(x, y + 0.30f, 0.095f);
        float stem = sdSegment(x, y, 0f, -0.02f, 0f, 0.40f, 0.09f);
        return min(ring, min(dot, stem));
    }

    private static float uiBack(float x, float y) {
        float shaft = sdSegment(x, y, -0.56f, 0f, 0.58f, 0f, 0.095f);
        float top = sdSegment(x, y, -0.56f, 0f, -0.08f, -0.42f, 0.095f);
        float bot = sdSegment(x, y, -0.56f, 0f, -0.08f, 0.42f, 0.095f);
        return min(shaft, min(top, bot));
    }

    private static float uiSearch(float x, float y) {
        return iconZoom(x, y);
    }

    private static float uiFolder(float x, float y) {
        float d = sdSegment(x, y, -0.64f, -0.44f, -0.18f, -0.44f, 0.085f);
        d = min(d, sdSegment(x, y, -0.18f, -0.44f, -0.02f, -0.24f, 0.085f));
        d = min(d, sdSegment(x, y, -0.02f, -0.24f, 0.64f, -0.24f, 0.085f));
        d = min(d, sdSegment(x, y, 0.64f, -0.24f, 0.64f, 0.50f, 0.085f));
        d = min(d, sdSegment(x, y, 0.64f, 0.50f, -0.64f, 0.50f, 0.085f));
        return min(d, sdSegment(x, y, -0.64f, 0.50f, -0.64f, -0.44f, 0.085f));
    }

    private static float uiFont(float x, float y) {
        float ax = Math.abs(x);
        float d = sdSegment(ax, y, 0f, -0.62f, 0.52f, 0.60f, 0.095f);
        return min(d, sdSegment(x, y, -0.32f, 0.14f, 0.32f, 0.14f, 0.09f));
    }

    private static float uiImage(float x, float y) {
        float frame = sdRoundedBoxOutline(x, y, 0.64f, 0.52f, 0.02f, 0.08f);
        float sun = sdCircle(x - 0.28f, y + 0.18f, 0.13f);
        float m1 = sdSegment(x, y, -0.54f, 0.38f, -0.12f, -0.12f, 0.085f);
        float m2 = sdSegment(x, y, -0.12f, -0.12f, 0.18f, 0.22f, 0.085f);
        float m3 = sdSegment(x, y, 0.18f, 0.22f, 0.54f, -0.02f, 0.085f);
        return min(min(frame, sun), min(m1, min(m2, m3)));
    }

    private static float uiTrash(float x, float y) {
        float d = sdSegment(x, y, -0.58f, -0.36f, 0.58f, -0.36f, 0.085f);
        d = min(d, sdSegment(x, y, -0.22f, -0.58f, 0.22f, -0.58f, 0.085f));
        d = min(d, sdSegment(x, y, -0.42f, -0.36f, -0.34f, 0.60f, 0.085f));
        d = min(d, sdSegment(x, y, 0.42f, -0.36f, 0.34f, 0.60f, 0.085f));
        d = min(d, sdSegment(x, y, -0.34f, 0.60f, 0.34f, 0.60f, 0.085f));
        return min(d, sdSegment(x, y, 0f, -0.12f, 0f, 0.36f, 0.075f));
    }

    private static float uiRefresh(float x, float y) {
        float arc = sdArc(x, y, 0.54f, (float) Math.toRadians(20), (float) Math.toRadians(315), 0.09f);
        float h1 = sdSegment(x, y, 0.40f, -0.38f, 0.58f, -0.08f, 0.085f);
        float h2 = sdSegment(x, y, 0.40f, -0.38f, 0.14f, -0.28f, 0.085f);
        return min(arc, min(h1, h2));
    }

    private static float uiArrowUp(float x, float y) {
        float shaft = sdSegment(x, y, 0f, -0.56f, 0f, 0.58f, 0.095f);
        float l = sdSegment(x, y, 0f, -0.56f, -0.42f, -0.08f, 0.095f);
        float r = sdSegment(x, y, 0f, -0.56f, 0.42f, -0.08f, 0.095f);
        return min(shaft, min(l, r));
    }

    private static float uiFlip(float x, float y) {
        float arc = sdArc(x, y, 0.54f, (float) Math.toRadians(-35), (float) Math.toRadians(245), 0.095f);
        float head1 = sdSegment(x, y, 0.44f, -0.30f, 0.46f, -0.64f, 0.085f);
        float head2 = sdSegment(x, y, 0.44f, -0.30f, 0.14f, -0.28f, 0.085f);
        return min(arc, min(head1, head2));
    }

    private static float uiSliders(float x, float y) {
        float d = sdSegment(x, y, -0.68f, -0.42f, 0.68f, -0.42f, 0.07f);
        d = min(d, sdSegment(x, y, -0.68f, 0f, 0.68f, 0f, 0.07f));
        d = min(d, sdSegment(x, y, -0.68f, 0.42f, 0.68f, 0.42f, 0.07f));
        d = min(d, sdCircle(x + 0.26f, y + 0.42f, 0.17f));
        d = min(d, sdCircle(x - 0.30f, y, 0.17f));
        return min(d, sdCircle(x + 0.08f, y - 0.42f, 0.17f));
    }

    private static float uiBookmark(float x, float y) {
        float ax = Math.abs(x);
        float d = sdSegment(x, y, -0.44f, -0.62f, 0.44f, -0.62f, 0.085f);
        d = min(d, sdSegment(ax, y, 0.44f, -0.62f, 0.44f, 0.58f, 0.085f));
        return min(d, sdSegment(ax, y, 0.44f, 0.58f, 0f, 0.24f, 0.085f));
    }

    private static float sdRoundedBoxFilled(float x, float y, float bx, float by, float r) {
        float dx = Math.abs(x) - (bx - r), dy = Math.abs(y) - (by - r);
        return (float) Math.hypot(Math.max(dx, 0f), Math.max(dy, 0f)) + Math.min(Math.max(dx, dy), 0f) - r;
    }

    private static float sdEquilateralTriangleRounded(float px, float py, float r, float cornerR) {
        // Pointing strictly RIGHT (+X): rotate coordinates by +90 deg (x = py, y = px)
        float x = py;
        float y = px;
        float k = 1.7320508f; // sqrt(3)
        x = Math.abs(x) - r;
        y = y + r / k;
        if (x + k * y > 0f) {
            float nx = (x - k * y) * 0.5f;
            float ny = (-k * x - y) * 0.5f;
            x = nx;
            y = ny;
        }
        x -= Math.max(-2f * r, Math.min(0f, x));
        float dist = -(float) Math.hypot(x, y) * Math.signum(y);
        return dist - cornerR;
    }

    private static float sdCircle(float x, float y, float r) { return (float) Math.hypot(x, y) - r; }
    private static float sdRing(float x, float y, float cx, float cy, float r, float hs) {
        return Math.abs((float) Math.hypot(x - cx, y - cy) - r) - hs;
    }
    private static float sdRoundedBoxOutline(float x, float y, float bx, float by, float r, float hs) {
        float dx = Math.abs(x) - (bx - r), dy = Math.abs(y) - (by - r);
        float box = (float) Math.hypot(Math.max(dx, 0f), Math.max(dy, 0f)) + Math.min(Math.max(dx, dy), 0f) - r;
        return Math.abs(box) - hs;
    }
    private static float sdSegment(float px, float py, float ax, float ay, float bx, float by, float hs) {
        float pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
        float denom = bax * bax + bay * bay;
        float h = denom > 1e-6f ? Math.max(0f, Math.min(1f, (pax * bax + pay * bay) / denom)) : 0f;
        return (float) Math.hypot(pax - bax * h, pay - bay * h) - hs;
    }
    private static float sdArc(float px, float py, float r, float start, float end, float hs) {
        float ang = (float) Math.atan2(py, px);
        float span = end - start;
        while (span < 0f) span += (float) (Math.PI * 2.0);
        float rel = ang - start;
        while (rel < 0f) rel += (float) (Math.PI * 2.0);
        while (rel >= Math.PI * 2.0) rel -= (float) (Math.PI * 2.0);
        if (rel <= span) return Math.abs((float) Math.hypot(px, py) - r) - hs;
        float d1 = (float) Math.hypot(px - Math.cos(start) * r, py - Math.sin(start) * r);
        float d2 = (float) Math.hypot(px - Math.cos(end) * r, py - Math.sin(end) * r);
        return Math.min(d1, d2) - hs;
    }
    private static float min(float a, float b) { return Math.min(a, b); }
    private static float smoothstep(float e0, float e1, float x) {
        float t = Math.max(0f, Math.min(1f, (x - e0) / (e1 - e0)));
        return t * t * (3f - 2f * t);
    }
}
