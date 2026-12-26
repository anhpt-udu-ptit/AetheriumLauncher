package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.mojang.authlib.GameProfile;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.client.renderer.texture.AbstractTexture;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.resources.Identifier;
import net.minecraft.server.packs.resources.Resource;
import net.minecraft.world.entity.player.PlayerSkin;

import java.io.InputStream;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

/**
 * TitleScreen-safe local player skin lookup & true anti-aliased circular avatar renderer.
 */
public final class PlayerSkinHelper {
    private static final int AVATAR_SIZE = 64;
    private static final Identifier CIRCLE_AVATAR_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "avatar_circle_hd"
    );

    private static UUID cachedUuid = null;
    private static Supplier<PlayerSkin> cachedLookup = null;

    private static Identifier lastSkinTex = null;
    private static DynamicTexture circleTexture = null;
    private static long lastRetryMs = 0L;

    private PlayerSkinHelper() {}

    private static final class LinearDynamicTexture extends DynamicTexture {
        LinearDynamicTexture(Supplier<String> name, NativeImage image) {
            super(name, image);
            applyLinear();
        }

        @Override
        public void upload() {
            super.upload();
            applyLinear();
        }

        private void applyLinear() {
            try {
                this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
            } catch (Throwable ignored) {}
        }
    }

    public static PlayerSkin getLocalSkin(Minecraft mc) {
        if (mc == null) return DefaultPlayerSkin.getDefaultSkin();
        GameProfile profile = mc.getGameProfile();
        if (profile == null) return DefaultPlayerSkin.getDefaultSkin();
        UUID uuid = profile.id();
        if (cachedLookup == null || (uuid != null && !uuid.equals(cachedUuid))) {
            cachedUuid = uuid;
            try {
                cachedLookup = mc.getSkinManager().createLookup(profile, false);
            } catch (Throwable ignored) {
                cachedLookup = null;
            }
        }
        try {
            if (cachedLookup != null) {
                PlayerSkin skin = cachedLookup.get();
                if (skin != null) return skin;
            }
        } catch (Throwable ignored) {}
        return DefaultPlayerSkin.get(profile);
    }

    public static void drawPlayerHead(GuiGraphicsExtractor g, Minecraft mc, int x, int y, int size) {
        PlayerSkin skin = getLocalSkin(mc);
        if (skin == null || skin.body() == null) return;
        Identifier tex = skin.body().texturePath();
        if (tex == null) return;

        if (ensureCircleAvatar(mc, tex)) {
            g.blit(RenderPipelines.GUI_TEXTURED, CIRCLE_AVATAR_ID,
                    x, y, 0, 0, size, size, AVATAR_SIZE, AVATAR_SIZE, AVATAR_SIZE, AVATAR_SIZE, 0xFFFFFFFF);
            AetherUiRenderer.drawCircleRing(g, x, y, size, 0x3DFFFFFF);
            return;
        }
        // Fallback while resource/skin texture finishes downloading
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 8, 8, size, size, 8, 8, 64, 64, 0xFFFFFFFF);
        g.blit(RenderPipelines.GUI_TEXTURED, tex, x, y, 40, 8, size, size, 8, 8, 64, 64, 0xFFFFFFFF);
    }

    private static boolean ensureCircleAvatar(Minecraft mc, Identifier skinTex) {
        if (circleTexture != null && skinTex.equals(lastSkinTex)) {
            return true;
        }
        long now = System.currentTimeMillis();
        if (skinTex.equals(lastSkinTex) && (now - lastRetryMs) < 1000L) {
            return circleTexture != null;
        }
        lastRetryMs = now;

        NativeImage tempToClose = null;
        NativeImage src = null;
        try {
            AbstractTexture absTex = mc.getTextureManager().getTexture(skinTex);
            if (absTex instanceof DynamicTexture dt && dt.getPixels() != null) {
                src = dt.getPixels();
            } else {
                Optional<Resource> res = mc.getResourceManager().getResource(skinTex);
                if (res.isPresent()) {
                    try (InputStream in = res.get().open()) {
                        tempToClose = NativeImage.read(in);
                        src = tempToClose;
                    }
                }
            }
            if (src == null || src.getWidth() < 48 || src.getHeight() < 16) {
                return circleTexture != null;
            }

            NativeImage out = new NativeImage(NativeImage.Format.RGBA, AVATAR_SIZE, AVATAR_SIZE, true);
            boolean hasHat = src.getHeight() >= 32;
            float cx = AVATAR_SIZE * 0.5f;
            float cy = AVATAR_SIZE * 0.5f;
            float radius = 29.8f;
            float aa = 1.35f;

            for (int py = 0; py < AVATAR_SIZE; py++) {
                int sy = 8 + (py / 8);
                for (int px = 0; px < AVATAR_SIZE; px++) {
                    float dx = (px + 0.5f) - cx;
                    float dy = (py + 0.5f) - cy;
                    float dist = (float) Math.hypot(dx, dy) - radius;
                    float circleAlpha = smoothstep(aa, -aa, dist);
                    if (circleAlpha <= 0.001f) {
                        out.setPixel(px, py, 0);
                        continue;
                    }

                    int sx = 8 + (px / 8);
                    int base = src.getPixel(sx, sy);
                    int br = (base >>> 16) & 0xFF;
                    int bg = (base >>> 8) & 0xFF;
                    int bb = base & 0xFF;
                    int ba = (base >>> 24) & 0xFF;

                    if (hasHat) {
                        int hat = src.getPixel(40 + (px / 8), sy);
                        int ha = (hat >>> 24) & 0xFF;
                        if (ha > 0) {
                            float t = ha / 255.0f;
                            br = Math.round(br * (1f - t) + ((hat >>> 16) & 0xFF) * t);
                            bg = Math.round(bg * (1f - t) + ((hat >>> 8) & 0xFF) * t);
                            bb = Math.round(bb * (1f - t) + (hat & 0xFF) * t);
                            ba = Math.min(255, Math.max(ba, ha));
                        }
                    }
                    int finalA = Math.max(0, Math.min(255, Math.round(ba * circleAlpha)));
                    out.setPixel(px, py, (finalA << 24) | (br << 16) | (bg << 8) | bb);
                }
            }

            if (circleTexture != null) {
                try { mc.getTextureManager().release(CIRCLE_AVATAR_ID); } catch (Throwable ignored) {}
            }
            circleTexture = new LinearDynamicTexture(() -> "aetherium_avatar_circle_hd", out);
            circleTexture.upload();
            mc.getTextureManager().register(CIRCLE_AVATAR_ID, circleTexture);
            lastSkinTex = skinTex;
            return true;
        } catch (Throwable ignored) {
            return circleTexture != null;
        } finally {
            if (tempToClose != null) {
                try { tempToClose.close(); } catch (Throwable ignored) {}
            }
        }
    }

    private static float smoothstep(float e0, float e1, float x) {
        float t = Math.max(0f, Math.min(1f, (x - e0) / (e1 - e0)));
        return t * t * (3f - 2f * t);
    }
}
