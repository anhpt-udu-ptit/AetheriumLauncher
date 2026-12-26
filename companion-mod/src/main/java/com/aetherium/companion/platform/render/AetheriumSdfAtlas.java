package com.aetherium.companion.platform.render;

import com.aetherium.companion.AetheriumCompanionClient;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.io.InputStream;
import java.util.function.Supplier;

/**
 * 4x Hi-DPI procedural SDF texture atlas (1024x1024, logical 256x256) with native
 * bilinear LINEAR filtering so rounded corners, hairline borders, pills, toggles,
 * sliders, circles, and glows render razor-sharp like vector graphics.
 */
public final class AetheriumSdfAtlas {
    public static final int SCALE = 4;
    public static final int LOGICAL_SIZE = 256;
    public static final int ATLAS_SIZE = LOGICAL_SIZE * SCALE; // 1024

    public static final Identifier ATLAS_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "ui_atlas_hd"
    );
    public static final Identifier LAUNCHER_LOGO_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "launcher_logo_hd"
    );

    /** Logical (1x) atlas region coordinates; multiplied by SCALE when sampling. */
    public record Region(int u, int v, int w, int h, int corner) {}

    // Row 0 (y = 0, h = 48): standard panels & controls (all satisfy w/h > corner*2)
    public static final Region PANEL_FILL = new Region(0, 0, 48, 48, 14);
    public static final Region PANEL_BORDER = new Region(52, 0, 48, 48, 14);
    public static final Region CONTROL_FILL = new Region(104, 0, 48, 48, 10);
    public static final Region CONTROL_BORDER = new Region(156, 0, 48, 48, 10);
    public static final Region SOFT_SHADOW = new Region(208, 0, 48, 48, 16);

    // Row 1 (y = 52, h = 36): multi-radius tiers for HUD cornerRadius (0px-14px)
    public static final Region R3_FILL = new Region(0, 52, 32, 32, 5);
    public static final Region R3_BORDER = new Region(36, 52, 32, 32, 5);
    public static final Region R6_FILL = new Region(72, 52, 32, 32, 8);
    public static final Region R6_BORDER = new Region(108, 52, 32, 32, 8);
    public static final Region R14_FILL = new Region(144, 52, 48, 36, 16);
    public static final Region R14_BORDER = new Region(196, 52, 48, 36, 16);

    // Aliases for legacy callers
    public static final Region SHARP_FILL = R3_FILL;
    public static final Region SHARP_BORDER = R3_BORDER;

    // Row 2 (y = 92, h = 24): exact 1:1 controls (zero distortion)
    public static final Region PILL_FILL = new Region(0, 92, 48, 24, 11);
    public static final Region PILL_BORDER = new Region(52, 92, 48, 24, 11);
    public static final Region CIRCLE = new Region(104, 92, 24, 24, 0);
    public static final Region CIRCLE_RING = new Region(132, 92, 24, 24, 0);
    public static final Region TOGGLE_TRACK = new Region(160, 92, 36, 20, 0);
    public static final Region TOGGLE_BORDER = new Region(200, 92, 36, 20, 0);

    // Row 3 (y = 124, h = 32): slider capsule, logo, radial glow
    public static final Region SLIDER_TRACK = new Region(0, 124, 48, 8, 3);
    public static final Region LOGO = new Region(52, 124, 32, 32, 0);
    public static final Region GLOW_RADIAL = new Region(88, 124, 32, 32, 0);

    private static boolean initialized = false;
    private static DynamicTexture texture = null;
    private static DynamicTexture logoTexture = null;
    private static boolean hasLauncherLogo = false;

    public static boolean hasLauncherLogo() {
        return hasLauncherLogo;
    }

    private AetheriumSdfAtlas() {}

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
            } catch (Throwable ignored) {
                // Keep default sampler if cache is unavailable during teardown.
            }
        }
    }

    public static void ensureInitialized() {
        if (initialized) return;
        initialized = true;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;

        NativeImage img = new NativeImage(NativeImage.Format.RGBA, ATLAS_SIZE, ATLAS_SIZE, true);

        // Row 0: panels & controls
        bakeRoundedBox(img, PANEL_FILL, 12.0f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, PANEL_BORDER, 12.0f * SCALE, 2.0f, true, 0.0f, 2.0f);
        bakeRoundedBox(img, CONTROL_FILL, 8.0f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, CONTROL_BORDER, 8.0f * SCALE, 2.0f, true, 0.0f, 2.0f);
        bakeRoundedBox(img, SOFT_SHADOW, 12.0f * SCALE, 0.0f, false, 7.0f * SCALE, 2.0f);

        // Row 1: multi-radius tiers (3px, 6px, 14px)
        bakeRoundedBox(img, R3_FILL, 3.0f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, R3_BORDER, 3.0f * SCALE, 2.0f, true, 0.0f, 2.0f);
        bakeRoundedBox(img, R6_FILL, 6.0f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, R6_BORDER, 6.0f * SCALE, 2.0f, true, 0.0f, 2.0f);
        bakeRoundedBox(img, R14_FILL, 14.0f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, R14_BORDER, 14.0f * SCALE, 2.0f, true, 0.0f, 2.0f);

        // Row 2: exact 1:1 controls
        bakeRoundedBox(img, PILL_FILL, 10.5f * SCALE, 0.0f, false, 0.0f, 2.0f);
        bakeRoundedBox(img, PILL_BORDER, 10.5f * SCALE, 2.0f, true, 0.0f, 2.0f);
        bakeRoundedBox(img, CIRCLE, 10.0f * SCALE, 0.0f, false, 0.0f, 2.0f * SCALE);
        bakeRoundedBox(img, CIRCLE_RING, 10.0f * SCALE, 3.5f, true, 0.0f, 2.0f * SCALE);
        bakeRoundedBox(img, TOGGLE_TRACK, 8.5f * SCALE, 0.0f, false, 0.0f, 1.5f * SCALE);
        bakeRoundedBox(img, TOGGLE_BORDER, 8.5f * SCALE, 2.0f, true, 0.0f, 1.5f * SCALE);

        // Row 3: slider track capsule, isometric logo, soft radial glow
        bakeRoundedBox(img, SLIDER_TRACK, 2.5f * SCALE, 0.0f, false, 0.0f, 1.5f * SCALE);
        bakeAetherLogo(img, LOGO);
        bakeRadialGlow(img, GLOW_RADIAL);

        texture = new LinearDynamicTexture(() -> "aetherium_ui_atlas_hd", img);
        texture.upload();
        mc.getTextureManager().register(ATLAS_ID, texture);

        try (InputStream in = AetheriumSdfAtlas.class.getResourceAsStream(
                "/assets/aetherium_companion/textures/gui/launcher_logo.png")) {
            if (in != null) {
                NativeImage logoImg = NativeImage.read(in);
                logoTexture = new LinearDynamicTexture(() -> "aetherium_launcher_logo_hd", logoImg);
                logoTexture.upload();
                mc.getTextureManager().register(LAUNCHER_LOGO_ID, logoTexture);
                hasLauncherLogo = true;
            }
        } catch (Throwable ignored) {
            hasLauncherLogo = false;
        }
    }

    public static void release() {
        if (texture != null) {
            try {
                Minecraft.getInstance().getTextureManager().release(ATLAS_ID);
            } catch (Throwable ignored) {}
            texture = null;
        }
        if (logoTexture != null) {
            try {
                Minecraft.getInstance().getTextureManager().release(LAUNCHER_LOGO_ID);
            } catch (Throwable ignored) {}
            logoTexture = null;
        }
        hasLauncherLogo = false;
        initialized = false;
    }

    private static void bakeRoundedBox(
            NativeImage img,
            Region r,
            float radiusPx,
            float strokePx,
            boolean borderOnly,
            float shadowBlurPx,
            float baseInsetPx) {
        int ru = r.u() * SCALE;
        int rv = r.v() * SCALE;
        int rw = r.w() * SCALE;
        int rh = r.h() * SCALE;

        float inset = shadowBlurPx > 0f ? (shadowBlurPx + 2.0f) : baseInsetPx;
        float halfW = Math.max(1.0f, (rw * 0.5f) - inset);
        float halfH = Math.max(1.0f, (rh * 0.5f) - inset);
        float clampedR = Math.min(radiusPx, Math.min(halfW, halfH));
        float cx = rw * 0.5f;
        float cy = rh * 0.5f;
        float aa = 1.25f;

        for (int py = 0; py < rh; py++) {
            for (int px = 0; px < rw; px++) {
                // Keep 1px transparent safety border so bilinear filtering never bleeds between tiles
                if (px == 0 || py == 0 || px == rw - 1 || py == rh - 1) {
                    img.setPixel(ru + px, rv + py, 0);
                    continue;
                }
                float dx = Math.abs((px + 0.5f) - cx) - (halfW - clampedR);
                float dy = Math.abs((py + 0.5f) - cy) - (halfH - clampedR);
                float ox = Math.max(dx, 0f);
                float oy = Math.max(dy, 0f);
                float dist = (float) Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0f) - clampedR;

                float alpha;
                if (shadowBlurPx > 0f) {
                    if (dist <= 0f) {
                        alpha = 1.0f;
                    } else {
                        float t = 1.0f - Math.min(1.0f, dist / shadowBlurPx);
                        alpha = t * t * (3f - 2f * t);
                    }
                    alpha *= 0.48f;
                } else if (borderOnly) {
                    float outer = smoothstep(aa, -aa, dist);
                    float inner = smoothstep(aa, -aa, dist + strokePx);
                    alpha = Math.max(0f, outer - inner);
                } else {
                    alpha = smoothstep(aa, -aa, dist);
                }

                int a = Math.max(0, Math.min(255, Math.round(alpha * 255f)));
                img.setPixel(ru + px, rv + py, a == 0 ? 0 : ((a << 24) | 0x00FFFFFF));
            }
        }
    }

    private static void bakeRadialGlow(NativeImage img, Region r) {
        int ru = r.u() * SCALE;
        int rv = r.v() * SCALE;
        int rw = r.w() * SCALE;
        int rh = r.h() * SCALE;
        for (int py = 0; py < rh; py++) {
            for (int px = 0; px < rw; px++) {
                if (px == 0 || py == 0 || px == rw - 1 || py == rh - 1) {
                    img.setPixel(ru + px, rv + py, 0);
                    continue;
                }
                float nx = (px + 0.5f) / rw * 2f - 1f;
                float ny = (py + 0.5f) / rh * 2f - 1f;
                float dist = (float) Math.hypot(nx, ny);
                float t = Math.max(0f, Math.min(1f, 1f - dist));
                float alpha = t * t * t * 0.65f;
                int a = Math.max(0, Math.min(255, Math.round(alpha * 255f)));
                img.setPixel(ru + px, rv + py, a == 0 ? 0 : ((a << 24) | 0x00FFFFFF));
            }
        }
    }

    /**
     * Rasterizes the Aetherium Isometric Tesseract Cube with crisp anti-aliased 'A' stencil at 128x128.
     */
    private static void bakeAetherLogo(NativeImage img, Region r) {
        int ru = r.u() * SCALE;
        int rv = r.v() * SCALE;
        int rw = r.w() * SCALE;
        int rh = r.h() * SCALE;
        for (int py = 0; py < rh; py++) {
            for (int px = 0; px < rw; px++) {
                float nx = (px + 0.5f) / rw * 2f - 1f;
                float ny = (py + 0.5f) / rh * 2f - 1f;
                float ax = Math.abs(nx);
                float ay = Math.abs(ny);
                float hexDist = Math.max(ax * 0.92f, ax * 0.46f + ay * 0.80f) - 0.72f;
                float bgAlpha = smoothstep(0.03f, -0.02f, hexDist);
                if (bgAlpha <= 0.01f) {
                    img.setPixel(ru + px, rv + py, 0);
                    continue;
                }
                float legL = Math.abs((ny - (-0.42f)) - (-2.15f * nx));
                float legR = Math.abs((ny - (-0.42f)) - (2.15f * nx));
                boolean inLegs = ny >= -0.45f && ny <= 0.48f && (legL < 0.19f || legR < 0.19f);
                boolean inBar = ny >= 0.06f && ny <= 0.21f && Math.abs(nx) < 0.29f;

                int rgb;
                if (inLegs || inBar) {
                    rgb = 0xFFFFFF;
                } else if (ny < -0.18f && ny + ax * 0.48f < -0.02f) {
                    rgb = 0x38BDF8;
                } else if (nx < 0f) {
                    rgb = 0x222834;
                } else {
                    rgb = 0x141923;
                }
                int a = Math.max(0, Math.min(255, Math.round(bgAlpha * 255f)));
                img.setPixel(ru + px, rv + py, (a << 24) | rgb);
            }
        }
    }

    private static float smoothstep(float edge0, float edge1, float x) {
        float t = Math.max(0f, Math.min(1f, (x - edge0) / (edge1 - edge0)));
        return t * t * (3f - 2f * t);
    }
}
