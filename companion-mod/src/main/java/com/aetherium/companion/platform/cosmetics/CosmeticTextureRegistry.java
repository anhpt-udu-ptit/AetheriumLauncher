package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticItem;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * Generates procedural 64x32 Minecraft cape textures and loads custom PNG capes from config/aetherium/capes/.
 * Also provides a solid white texture for 3D tinted cosmetic geometry.
 */
public final class CosmeticTextureRegistry {
    public static final Identifier WHITE_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "cosmetic_white"
    );
    public static final Identifier MANNEQUIN_SKIN_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "mannequin_skin"
    );
    public static final Identifier EMPTY_SKIN_ID = Identifier.fromNamespaceAndPath(
            AetheriumCompanionClient.MOD_ID, "empty_skin"
    );

    private static boolean whiteReady = false;
    private static boolean mannequinReady = false;
    private static boolean emptyReady = false;
    private static final Map<String, Identifier> CAPE_CACHE = new HashMap<>();

    private CosmeticTextureRegistry() {}

    public static void ensureMannequinSkin() {
        if (mannequinReady) return;
        mannequinReady = true;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;
        NativeImage img = new NativeImage(NativeImage.Format.RGBA, 64, 64, true);
        int base = 0xFF647084;
        int shade = 0xFF525D70;
        int light = 0xFF7B879B;
        int seam = 0xFF475163;
        // Fill head, torso, arms, legs regions cleanly
        for (int y = 0; y < 64; y++) {
            for (int x = 0; x < 64; x++) {
                boolean isBody = (x < 32 && y < 32) || (x < 56 && y >= 16 && y < 32) || (y >= 48 && x < 48);
                if (!isBody) {
                    img.setPixel(x, y, 0);
                    continue;
                }
                int col = ((x + y) % 16 == 0) ? seam : (y % 16 < 4 ? light : (x % 8 == 0 ? shade : base));
                img.setPixel(x, y, col);
            }
        }
        // Subtle minimalist matte visor band on front face (8..15, 11..12)
        for (int x = 9; x <= 14; x++) {
            img.setPixel(x, 11, 0xFF3E4756);
            img.setPixel(x, 12, 0xFF3E4756);
        }
        DynamicTexture tex = new DynamicTexture(() -> "aetherium_mannequin_skin", img);
        tex.upload();
        mc.getTextureManager().register(MANNEQUIN_SKIN_ID, tex);
    }

    public static void ensureEmptySkin() {
        if (emptyReady) return;
        emptyReady = true;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;
        NativeImage img = new NativeImage(NativeImage.Format.RGBA, 64, 64, true);
        // NativeImage is cleared to 0x00000000 by default (fully transparent mannequin for Pet-only cards)
        DynamicTexture tex = new DynamicTexture(() -> "aetherium_empty_skin", img);
        tex.upload();
        mc.getTextureManager().register(EMPTY_SKIN_ID, tex);
    }

    public static Identifier registerDynamicCapeBytes(String cacheKey, byte[] pngBytes) {
        if (cacheKey == null || pngBytes == null || pngBytes.length == 0) return null;
        Identifier existing = CAPE_CACHE.get(cacheKey);
        if (existing != null) return existing;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return null;
        try (InputStream in = new java.io.ByteArrayInputStream(pngBytes)) {
            NativeImage raw = NativeImage.read(in);
            NativeImage finalImg = raw;
            int w = raw.getWidth(), h = raw.getHeight();
            // Normalize OptiFine 46x22 / 92x44 capes into standard 64x32 / 128x64 layout
            if (w != h * 2) {
                int cw = w <= 64 ? 64 : (w <= 128 ? 128 : 256);
                int ch = cw / 2;
                NativeImage padded = new NativeImage(NativeImage.Format.RGBA, cw, ch, true);
                for (int y = 0; y < Math.min(h, ch); y++) {
                    for (int x = 0; x < Math.min(w, cw); x++) {
                        padded.setPixel(x, y, raw.getPixel(x, y));
                    }
                }
                raw.close();
                finalImg = padded;
            }
            Identifier id = Identifier.fromNamespaceAndPath(
                    AetheriumCompanionClient.MOD_ID,
                    "pubcape_" + cacheKey.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9_]", "_")
            );
            DynamicTexture tex = new DynamicTexture(() -> id.toString(), finalImg);
            tex.upload();
            mc.getTextureManager().register(id, tex);
            CAPE_CACHE.put(cacheKey, id);
            return id;
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static void ensureWhiteTexture() {
        if (whiteReady) return;
        whiteReady = true;
        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return;
        NativeImage img = new NativeImage(NativeImage.Format.RGBA, 16, 16, true);
        for (int y = 0; y < 16; y++) {
            for (int x = 0; x < 16; x++) {
                img.setPixel(x, y, 0xFFFFFFFF);
            }
        }
        DynamicTexture tex = new DynamicTexture(() -> "aetherium_cosmetic_white", img);
        tex.upload();
        mc.getTextureManager().register(WHITE_ID, tex);
    }

    public static void invalidateCustomCape(String itemId) {
        if (itemId == null) return;
        Identifier old;
        synchronized (CAPE_CACHE) {
            old = CAPE_CACHE.remove(itemId);
        }
        if (old == null) return;
        Minecraft mc = Minecraft.getInstance();
        if (mc != null) {
            mc.execute(() -> {
                try {
                    if (mc.getTextureManager() != null) {
                        mc.getTextureManager().release(old);
                    }
                } catch (Throwable ignored) {}
            });
        }
    }

    private static NativeImage normalizeCapeAspect(NativeImage raw) {
        int w = raw.getWidth(), h = raw.getHeight();
        if (w == h * 2) return raw;
        int cw = w <= 64 ? 64 : (w <= 128 ? 128 : 256);
        int ch = cw / 2;
        NativeImage padded = new NativeImage(NativeImage.Format.RGBA, cw, ch, true);
        for (int y = 0; y < Math.min(h, ch); y++) {
            for (int x = 0; x < Math.min(w, cw); x++) {
                padded.setPixel(x, y, raw.getPixel(x, y));
            }
        }
        raw.close();
        return padded;
    }

    public static Identifier getCapeTexture(CosmeticItem item) {
        if (item == null) return null;
        if (item.customFilePath() != null && item.customFilePath().startsWith("public:")) {
            String key = item.customFilePath().substring("public:".length());
            synchronized (CAPE_CACHE) {
                return CAPE_CACHE.get(key);
            }
        }
        Identifier cached;
        synchronized (CAPE_CACHE) {
            cached = CAPE_CACHE.get(item.id());
        }
        if (cached != null) return cached;

        Minecraft mc = Minecraft.getInstance();
        if (mc == null || mc.getTextureManager() == null) return null;

        NativeImage img = null;
        boolean customReadFailed = false;
        if (item.isCustomCape()) {
            try {
                Path p = Path.of(item.customFilePath());
                if (Files.isRegularFile(p)) {
                    try (InputStream in = Files.newInputStream(p)) {
                        img = normalizeCapeAspect(NativeImage.read(in));
                    }
                } else {
                    customReadFailed = true;
                }
            } catch (Throwable ignored) {
                img = null;
                customReadFailed = true;
            }
        }
        if (img == null) {
            // Do not permanently cache procedural fallback when a custom PNG is still being written
            if (customReadFailed) return null;
            img = bakeProceduralCape(item);
        }
        Identifier id = Identifier.fromNamespaceAndPath(
                AetheriumCompanionClient.MOD_ID, "cape_" + item.id().toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9_]", "_")
        );
        DynamicTexture tex = new DynamicTexture(() -> id.toString(), img);
        tex.upload();
        mc.getTextureManager().register(id, tex);
        synchronized (CAPE_CACHE) {
            CAPE_CACHE.put(item.id(), id);
        }
        return id;
    }

    private static NativeImage bakeProceduralCape(CosmeticItem item) {
        NativeImage img = new NativeImage(NativeImage.Format.RGBA, 64, 32, true);
        String style = item.styleKey();
        int c1 = item.primaryColor() | 0xFF000000;
        int c2 = item.secondaryColor() | 0xFF000000;

        // Fill base cape body area (back 1..10x1..16, front 12..21x1..16, top/bottom/sides)
        for (int y = 0; y < 17; y++) {
            for (int x = 0; x < 22; x++) {
                boolean isFace = (y >= 1 && y <= 16) && ((x >= 1 && x <= 10) || (x >= 12 && x <= 21));
                boolean isTrim = (y == 0 || y == 16 || x == 0 || x == 11 || x == 21);
                if (isFace) {
                    int lx = x >= 12 ? (x - 12) : (x - 1); // 0..9
                    int ly = y - 1; // 0..15
                    img.setPixel(x, y, sampleCapePixel(style, lx, ly, c1, c2));
                } else if (isTrim) {
                    img.setPixel(x, y, c2);
                } else {
                    img.setPixel(x, y, c2);
                }
            }
        }
        return img;
    }

    private static int sampleCapePixel(String style, int x, int y, int c1, int c2) {
        float t = y / 15.0f;
        int grad = lerp(c2, c1, t * t);
        boolean border = (x == 0 || x == 9 || y == 0 || y == 15);
        return switch (style) {
            case "prismatic" -> {
                if (border) yield lerp(c2, c1, 0.35f);
                // Crisp stylized 'A' / crest motif centered on cape
                boolean crest = (y >= 4 && y <= 11 && ((x == 4 || x == 5) && y == 4
                        || (x == 3 && (y >= 5 && y <= 11))
                        || (x == 6 && (y >= 5 && y <= 11))
                        || (y == 8 && x >= 3 && x <= 6)));
                if (crest) yield 0xFFF8FAFC;
                if (y <= 2) yield 0xFF38BDF8;
                yield lerp(0xFF0F172A, 0xFF1E3A5F, t * 0.85f);
            }
            case "starlight" -> {
                if ((x == 2 && y == 3) || (x == 7 && y == 5) || (x == 4 && y == 9) || (x == 8 && y == 12) || (x == 1 && y == 13)) {
                    yield 0xFFFFFFFF;
                }
                if ((x == 5 && y == 6) || (x == 3 && y == 11)) yield 0xFFC4B5FD;
                yield lerp(0xFF090D16, 0xFF312E81, t);
            }
            case "crimson" -> {
                if (y >= 11 && ((x + y) % 2 == 0)) yield 0xFFFBBF24;
                if (y >= 8) yield lerp(c1, 0xFFF97316, (y - 8) / 7f);
                yield border ? 0xFF7F1D1D : grad;
            }
            case "emerald" -> {
                if (border) yield 0xFF14532D;
                boolean diamond = Math.abs(x - 4.5f) + Math.abs(y - 7.5f) <= 2.6f;
                if (diamond) yield 0xFFB8FF01;
                yield lerp(0xFF052E16, 0xFF15803D, t);
            }
            case "gold" -> {
                if (border) yield 0xFFFEF08A;
                boolean crown = (y == 6 && (x == 2 || x == 4 || x == 5 || x == 7))
                        || (y == 7 && x >= 2 && x <= 7)
                        || (y == 8 && x >= 2 && x <= 7);
                if (crown) yield 0xFFFFFFFF;
                yield lerp(0xFF713F12, 0xFFEAB308, t * 0.9f);
            }
            case "chroma" -> {
                float hue = ((x * 0.08f + y * 0.05f) % 1.0f);
                yield java.awt.Color.HSBtoRGB(hue, 0.72f, border ? 1.0f : 0.92f) | 0xFF000000;
            }
            case "sakura" -> {
                boolean petal = (x == 2 && y == 4) || (x == 7 && y == 3) || (x == 5 && y == 8)
                        || (x == 3 && y == 11) || (x == 8 && y == 13);
                if (petal) yield 0xFFFCE7F3;
                if (border) yield 0xFFF472B6;
                yield lerp(0xFF4C1D45, 0xFFDB2777, t * 0.85f);
            }
            case "galaxy" -> {
                boolean star = (x == 1 && y == 2) || (x == 8 && y == 4) || (x == 4 && y == 6)
                        || (x == 2 && y == 10) || (x == 6 && y == 12) || (x == 7 && y == 9);
                if (star) yield 0xFFFFFFFF;
                float band = Math.max(0f, 1f - Math.abs((x / 9f) - (y / 15f)) * 2.4f);
                yield lerp(lerp(0xFF090D16, 0xFF4C1D95, t), 0xFF38BDF8, band * 0.45f);
            }
            case "circuit" -> {
                boolean trace = (x == 2 && y >= 2 && y <= 13) || (x == 7 && y >= 3 && y <= 12)
                        || (y == 6 && x >= 2 && x <= 7) || (y == 10 && x >= 4 && x <= 8);
                if (trace) yield (y == 6 && x == 4) || (y == 10 && x == 7) ? 0xFFFFFFFF : 0xFF22D3EE;
                yield border ? 0xFF0891B2 : 0xFF0F172A;
            }
            default -> border ? c1 : grad;
        };
    }

    private static int lerp(int a, int b, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int ar = (a >>> 16) & 0xFF, ag = (a >>> 8) & 0xFF, ab = a & 0xFF;
        int br = (b >>> 16) & 0xFF, bg = (b >>> 8) & 0xFF, bb = b & 0xFF;
        return 0xFF000000
                | (Math.round(ar + (br - ar) * t) << 16)
                | (Math.round(ag + (bg - ag) * t) << 8)
                | Math.round(ab + (bb - ab) * t);
    }

    public static void clearCache() {
        CAPE_CACHE.clear();
    }
}
