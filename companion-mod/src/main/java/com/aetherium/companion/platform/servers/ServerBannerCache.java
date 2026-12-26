package com.aetherium.companion.platform.servers;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.servers.ServerDiscoverCatalog.DiscoverServer;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.texture.DynamicTexture;
import net.minecraft.resources.Identifier;

import javax.imageio.ImageIO;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Queue;
import java.util.Random;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;

/**
 * High-speed async server preview banner cache powered by:
 *  - MIT-licensed LunarClient/ServerMappings CDN (https://servermappings.lunarclientcdn.com/servers.json)
 *  - Instant procedural scenic Minecraft voxel landscape fallback with smooth rounded top corners
 *  - Disk cache under config/aetherium/cache/server-banners/ + max 2 GPU uploads per frame (zero stutter)
 */
public final class ServerBannerCache {
    public record BannerTex(Identifier id, int w, int h, boolean isRealArt) {}
    private record PendingUpload(String key, NativeImage image, int w, int h, boolean isRealArt) {}

    private static final int BANNER_W = 320;
    private static final int BANNER_H = 132;
    private static final int PROC_W = 256;
    private static final int PROC_H = 106;

    private static final ExecutorService POOL = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "aetherium-server-banners");
        t.setDaemon(true);
        return t;
    });
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(4))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private static final Map<String, String> MAPPINGS_BY_KEY = new ConcurrentHashMap<>();
    private static final Map<String, BannerTex> REAL_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, BannerTex> FALLBACK_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> IN_FLIGHT = new ConcurrentHashMap<>();
    private static final Queue<PendingUpload> UPLOAD_QUEUE = new ConcurrentLinkedQueue<>();

    private static volatile boolean mappingsStarted = false;
    private static volatile boolean mappingsReady = false;

    private ServerBannerCache() {}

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

    private static Path cacheDir() {
        return FabricLoader.getInstance().getConfigDir().resolve("aetherium").resolve("cache");
    }

    public static void ensureMappingsLoaded() {
        if (mappingsStarted) return;
        mappingsStarted = true;
        POOL.submit(() -> {
            try {
                Path dir = cacheDir();
                Files.createDirectories(dir);
                Path idxFile = dir.resolve("server-mappings.json");
                String json = null;
                boolean fresh = Files.isRegularFile(idxFile)
                        && (System.currentTimeMillis() - Files.getLastModifiedTime(idxFile).toMillis()) < 86_400_000L;
                if (fresh) {
                    json = Files.readString(idxFile, StandardCharsets.UTF_8);
                } else {
                    HttpRequest req = HttpRequest.newBuilder(URI.create("https://servermappings.lunarclientcdn.com/servers.json"))
                            .timeout(Duration.ofSeconds(6))
                            .header("User-Agent", "AetheriumCompanion/1.0")
                            .GET().build();
                    HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
                    if (resp.statusCode() == 200 && resp.body() != null && resp.body().startsWith("[")) {
                        json = resp.body();
                        Files.writeString(idxFile, json, StandardCharsets.UTF_8);
                    } else if (Files.isRegularFile(idxFile)) {
                        json = Files.readString(idxFile, StandardCharsets.UTF_8);
                    }
                }
                if (json != null) {
                    JsonArray arr = JsonParser.parseString(json).getAsJsonArray();
                    for (JsonElement el : arr) {
                        if (!el.isJsonObject()) continue;
                        JsonObject o = el.getAsJsonObject();
                        if (!o.has("images") || !o.get("images").isJsonObject()) continue;
                        JsonObject imgs = o.getAsJsonObject("images");
                        String bg = imgs.has("background-480") ? imgs.get("background-480").getAsString()
                                : (imgs.has("background") ? imgs.get("background").getAsString() : null);
                        if (bg == null || bg.isBlank()) continue;
                        String smallUrl = bg.replace("width=852,height=480,format=auto", "width=384,height=160,format=jpeg")
                                .replace("format=auto", "width=384,height=160,format=jpeg");
                        if (o.has("id")) MAPPINGS_BY_KEY.put(o.get("id").getAsString().toLowerCase(Locale.ROOT), smallUrl);
                        if (o.has("primaryAddress")) MAPPINGS_BY_KEY.put(o.get("primaryAddress").getAsString().toLowerCase(Locale.ROOT), smallUrl);
                        if (o.has("addresses") && o.get("addresses").isJsonArray()) {
                            for (JsonElement addr : o.getAsJsonArray("addresses")) {
                                MAPPINGS_BY_KEY.put(addr.getAsString().toLowerCase(Locale.ROOT), smallUrl);
                            }
                        }
                    }
                }
            } catch (Throwable ignored) {
                // Keep procedural voxel fallback banners cleanly if offline.
            } finally {
                mappingsReady = true;
            }
        });
    }

    /**
     * Drains at most 2 completed banner decodes onto the GPU per frame to guarantee 0ms UI stutter.
     */
    public static void pumpUploads(Minecraft mc) {
        for (int i = 0; i < 2; i++) {
            PendingUpload p = UPLOAD_QUEUE.poll();
            if (p == null) break;
            try {
                String safe = p.key().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
                Identifier id = Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, "srvban_" + safe);
                DynamicTexture tex = new LinearDynamicTexture(() -> id.toString(), p.image());
                tex.upload();
                mc.getTextureManager().register(id, tex);
                REAL_CACHE.put(p.key(), new BannerTex(id, p.w(), p.h(), p.isRealArt()));
            } catch (Throwable ignored) {
                try { p.image().close(); } catch (Throwable ignored2) {}
            }
        }
    }

    public static BannerTex getBannerTexture(DiscoverServer s) {
        ensureMappingsLoaded();
        String key = s.id().toLowerCase(Locale.ROOT);
        BannerTex real = REAL_CACHE.get(key);
        if (real != null) return real;

        if (mappingsReady && !IN_FLIGHT.containsKey(key)) {
            String url = findMappingUrl(s);
            if (url != null) {
                requestFetch(key, url);
            } else {
                IN_FLIGHT.put(key, Boolean.TRUE);
            }
        }
        return FALLBACK_CACHE.computeIfAbsent(key, k -> bakeProceduralFallback(s));
    }

    private static String findMappingUrl(DiscoverServer s) {
        String ip = s.ip().trim().toLowerCase(Locale.ROOT);
        String url = MAPPINGS_BY_KEY.get(ip);
        if (url != null) return url;
        url = MAPPINGS_BY_KEY.get(s.id().toLowerCase(Locale.ROOT));
        if (url != null) return url;
        String bare = ip.replaceFirst("^(play|mc|hub)\\.", "");
        return MAPPINGS_BY_KEY.get(bare);
    }

    private static void requestFetch(String key, String url) {
        if (IN_FLIGHT.putIfAbsent(key, Boolean.TRUE) != null) return;
        POOL.submit(() -> {
            try {
                Path bannersDir = cacheDir().resolve("server-banners");
                Files.createDirectories(bannersDir);
                String safe = key.replaceAll("[^a-z0-9_]", "_");
                Path diskFile = bannersDir.resolve(safe + ".png");
                byte[] bytes;
                if (Files.isRegularFile(diskFile)
                        && (System.currentTimeMillis() - Files.getLastModifiedTime(diskFile).toMillis()) < 604_800_000L) {
                    bytes = Files.readAllBytes(diskFile);
                } else {
                    HttpRequest req = HttpRequest.newBuilder(URI.create(url))
                            .timeout(Duration.ofSeconds(4))
                            .header("User-Agent", "AetheriumCompanion/1.0")
                            .GET().build();
                    HttpResponse<byte[]> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofByteArray());
                    if (resp.statusCode() != 200 || resp.body() == null || resp.body().length < 256) return;
                    bytes = resp.body();
                    Files.write(diskFile, bytes);
                }
                BufferedImage raw = ImageIO.read(new ByteArrayInputStream(bytes));
                if (raw == null) return;

                // Center-crop to 320x132 cleanly with bilinear scaling
                BufferedImage cropped = coverCrop(raw, BANNER_W, BANNER_H);
                NativeImage out = new NativeImage(NativeImage.Format.RGBA, BANNER_W, BANNER_H, true);
                applyRoundedTopAndScrim(cropped, out, BANNER_W, BANNER_H, 12.0f);
                UPLOAD_QUEUE.add(new PendingUpload(key, out, BANNER_W, BANNER_H, true));
            } catch (Throwable ignored) {}
        });
    }

    private static BufferedImage coverCrop(BufferedImage src, int targetW, int targetH) {
        float srcAspect = (float) src.getWidth() / Math.max(1f, src.getHeight());
        float dstAspect = (float) targetW / Math.max(1f, targetH);
        int sx = 0, sy = 0, sw = src.getWidth(), sh = src.getHeight();
        if (srcAspect > dstAspect) {
            sw = Math.round(src.getHeight() * dstAspect);
            sx = (src.getWidth() - sw) / 2;
        } else {
            sh = Math.round(src.getWidth() / dstAspect);
            sy = (src.getHeight() - sh) / 2;
        }
        BufferedImage dst = new BufferedImage(targetW, targetH, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g2 = dst.createGraphics();
        g2.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
        g2.drawImage(src, 0, 0, targetW, targetH, sx, sy, sx + sw, sy + sh, null);
        g2.dispose();
        return dst;
    }

    private static void applyRoundedTopAndScrim(BufferedImage src, NativeImage out, int w, int h, float r) {
        for (int y = 0; y < h; y++) {
            float botScrim = y > h * 0.55f ? ((y - h * 0.55f) / (h * 0.45f)) * 0.42f : 0f;
            for (int x = 0; x < w; x++) {
                float alpha = topCornerAlpha(x, y, w, r);
                if (alpha <= 0.001f) {
                    out.setPixel(x, y, 0);
                    continue;
                }
                int rgb = src.getRGB(x, y);
                int cr = Math.round(((rgb >>> 16) & 0xFF) * (1f - botScrim));
                int cg = Math.round(((rgb >>> 8) & 0xFF) * (1f - botScrim));
                int cb = Math.round((rgb & 0xFF) * (1f - botScrim));
                int a = Math.max(0, Math.min(255, Math.round(alpha * 255f)));
                out.setPixel(x, y, (a << 24) | (cr << 16) | (cg << 8) | cb);
            }
        }
    }

    private static BannerTex bakeProceduralFallback(DiscoverServer s) {
        NativeImage out = new NativeImage(NativeImage.Format.RGBA, PROC_W, PROC_H, true);
        int c1 = s.bannerColor1() | 0xFF000000;
        int c2 = s.bannerColor2() | 0xFF000000;
        int ac = s.accentColor() | 0xFF000000;
        long seed = s.id().hashCode() * 31L + 7L;
        Random rng = new Random(seed);
        float p1 = rng.nextFloat() * 6f, p2 = rng.nextFloat() * 6f;

        for (int y = 0; y < PROC_H; y++) {
            float v = y / (float) PROC_H;
            for (int x = 0; x < PROC_W; x++) {
                float alpha = topCornerAlpha(x, y, PROC_W, 10.0f);
                if (alpha <= 0.001f) {
                    out.setPixel(x, y, 0);
                    continue;
                }
                float u = x / (float) PROC_W;
                int col = lerp(c1, c2, v * 0.9f);
                // Soft horizon glow
                float gd = (float) Math.hypot((u - 0.5f) * 1.6f, (v - 0.58f) * 1.4f);
                if (gd < 0.7f) {
                    float k = (1f - gd / 0.7f);
                    col = lerp(col, ac, k * k * 0.30f);
                }
                // Stylized layered voxel hills (clean silhouette, zero flat 2-band bars)
                int qx = x / 6;
                float h1 = 0.68f - (float) (Math.sin(qx * 0.24 + p1) * 0.09 + Math.cos(qx * 0.51 + p2) * 0.04);
                float h2 = 0.80f - (float) (Math.sin(qx * 0.32 + p2) * 0.06);
                if (v > h1) col = lerp(c2, 0xFF080B12, 0.38f);
                if (v > h2) col = lerp(c2, 0xFF05070C, 0.68f);

                int a = Math.max(0, Math.min(255, Math.round(alpha * 255f)));
                out.setPixel(x, y, (a << 24) | (col & 0x00FFFFFF));
            }
        }
        // Subtle ambient sky particles
        for (int i = 0; i < 24; i++) {
            int sx = rng.nextInt(PROC_W);
            int sy = rng.nextInt((int) (PROC_H * 0.56f));
            int prev = out.getPixel(sx, sy);
            if ((prev >>> 24) > 200) {
                out.setPixel(sx, sy, (prev & 0xFF000000) | (lerp(prev, 0xFFFFFFFF, 0.45f) & 0x00FFFFFF));
            }
        }
        String safe = s.id().toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        Identifier id = Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, "srvfb_" + safe);
        DynamicTexture tex = new LinearDynamicTexture(() -> id.toString(), out);
        tex.upload();
        Minecraft.getInstance().getTextureManager().register(id, tex);
        return new BannerTex(id, PROC_W, PROC_H, false);
    }

    private static float topCornerAlpha(int x, int y, int w, float r) {
        if (y >= r) return 1f;
        float dx = 0f;
        if (x < r) dx = r - (x + 0.5f);
        else if (x >= w - r) dx = (x + 0.5f) - (w - r);
        if (dx <= 0f) return 1f;
        float dy = r - (y + 0.5f);
        float dist = (float) Math.hypot(dx, dy) - r;
        float t = Math.max(0f, Math.min(1f, (dist - 1.1f) / -2.2f));
        return t * t * (3f - 2f * t);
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
}
