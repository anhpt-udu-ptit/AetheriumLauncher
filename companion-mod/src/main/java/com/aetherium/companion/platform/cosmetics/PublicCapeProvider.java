package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.core.cosmetics.CosmeticManager;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Base64;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Non-blocking async lookup for free, permissively licensed / public Minecraft cape APIs:
 *  1. MinecraftCapes (LGPL-2.1) — https://api.minecraftcapes.net/profile/<uuidNoDashes>
 *  2. Cosmetica (Apache-2.0) — https://api.cosmetica.cc/get/info?uuid=<uuid>
 *  3. OptiFine (public cape PNG) — http://s.optifine.net/capes/<username>.png
 */
public final class PublicCapeProvider {
    private record CapeResult(Identifier textureId, String sourceName, String cacheKey) {}

    private static final CapeResult MISS = new CapeResult(null, null, null);
    private static final Map<String, CapeResult> CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Boolean> IN_FLIGHT = new ConcurrentHashMap<>();

    private static final ExecutorService POOL = Executors.newFixedThreadPool(2, r -> {
        Thread t = new Thread(r, "aetherium-public-capes");
        t.setDaemon(true);
        return t;
    });

    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private PublicCapeProvider() {}

    public static void requestLocalPlayerCape(Minecraft mc, CosmeticManager mgr) {
        if (mc == null || mgr == null || !mgr.loadout().syncPublicCapes) return;
        if (mc.getGameProfile() == null) return;
        UUID uuid = mc.getGameProfile().id();
        String name = mc.getGameProfile().name();
        if (uuid == null && (name == null || name.isBlank())) return;

        String key = keyFor(uuid, name);
        CapeResult existing = CACHE.get(key);
        if (existing != null) {
            if (existing != MISS && existing.sourceName() != null) {
                mgr.registerPublicCape(existing.sourceName(), existing.cacheKey());
            }
            return;
        }
        fetchAsync(mc, key, uuid, name, mgr);
    }

    public static Identifier getOrRequestPlayerCape(UUID uuid, String username) {
        if (uuid == null && (username == null || username.isBlank())) return null;
        String key = keyFor(uuid, username);
        CapeResult cached = CACHE.get(key);
        if (cached != null) {
            return cached.textureId();
        }
        Minecraft mc = Minecraft.getInstance();
        if (mc != null) {
            fetchAsync(mc, key, uuid, username, null);
        }
        return null;
    }

    private static String keyFor(UUID uuid, String username) {
        if (uuid != null) return uuid.toString().replace("-", "").toLowerCase(Locale.ROOT);
        return username.trim().toLowerCase(Locale.ROOT);
    }

    private static void fetchAsync(Minecraft mc, String key, UUID uuid, String username, CosmeticManager localMgr) {
        if (IN_FLIGHT.putIfAbsent(key, Boolean.TRUE) != null) return;
        POOL.submit(() -> {
            try {
                byte[] foundBytes = null;
                String foundSource = null;

                // 1. MinecraftCapes (LGPL-2.1)
                if (uuid != null) {
                    String uuidNoDash = uuid.toString().replace("-", "");
                    byte[] mcCapes = fetchMinecraftCapes(uuidNoDash);
                    if (mcCapes != null) {
                        foundBytes = mcCapes;
                        foundSource = "MinecraftCapes";
                    }
                }
                // 2. Cosmetica (Apache-2.0)
                if (foundBytes == null && uuid != null) {
                    byte[] cosmetica = fetchCosmetica(uuid.toString());
                    if (cosmetica != null) {
                        foundBytes = cosmetica;
                        foundSource = "Cosmetica";
                    }
                }
                // 3. OptiFine public cape PNG
                if (foundBytes == null && username != null && !username.isBlank()) {
                    byte[] optifine = fetchOptiFine(username);
                    if (optifine != null) {
                        foundBytes = optifine;
                        foundSource = "OptiFine";
                    }
                }

                if (foundBytes == null) {
                    CACHE.put(key, MISS);
                    return;
                }
                final byte[] bytes = foundBytes;
                final String source = foundSource;
                mc.execute(() -> {
                    Identifier texId = CosmeticTextureRegistry.registerDynamicCapeBytes(key, bytes);
                    if (texId != null) {
                        CACHE.put(key, new CapeResult(texId, source, key));
                        if (localMgr != null) {
                            localMgr.registerPublicCape(source, key);
                        }
                    } else {
                        CACHE.put(key, MISS);
                    }
                });
            } catch (Throwable ignored) {
                CACHE.put(key, MISS);
            } finally {
                IN_FLIGHT.remove(key);
            }
        });
    }

    private static byte[] fetchMinecraftCapes(String uuidNoDash) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.minecraftcapes.net/profile/" + uuidNoDash))
                    .timeout(Duration.ofSeconds(3))
                    .header("User-Agent", "AetheriumCompanion/1.0")
                    .GET().build();
            HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            if (!root.has("textures") || !root.get("textures").isJsonObject()) return null;
            JsonElement cape = root.getAsJsonObject("textures").get("cape");
            if (cape == null || cape.isJsonNull()) return null;
            String b64 = cape.getAsString();
            return (b64 != null && !b64.isBlank()) ? Base64.getDecoder().decode(b64) : null;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static byte[] fetchCosmetica(String uuid) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create("https://api.cosmetica.cc/get/info?uuid=" + uuid))
                    .timeout(Duration.ofSeconds(3))
                    .header("User-Agent", "AetheriumCompanion/1.0")
                    .GET().build();
            HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString());
            if (resp.statusCode() != 200) return null;
            JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
            if (!root.has("cape") || !root.get("cape").isJsonObject()) return null;
            JsonElement img = root.getAsJsonObject("cape").get("image");
            if (img == null || img.isJsonNull()) return null;
            String raw = img.getAsString();
            int comma = raw.indexOf(',');
            if (comma >= 0) raw = raw.substring(comma + 1);
            return Base64.getDecoder().decode(raw);
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static byte[] fetchOptiFine(String username) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create("http://s.optifine.net/capes/" + username.trim() + ".png"))
                    .timeout(Duration.ofSeconds(3))
                    .header("User-Agent", "AetheriumCompanion/1.0")
                    .GET().build();
            HttpResponse<byte[]> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofByteArray());
            if (resp.statusCode() != 200) return null;
            String ct = resp.headers().firstValue("Content-Type").orElse("");
            if (!ct.toLowerCase(Locale.ROOT).startsWith("image/")) return null;
            byte[] body = resp.body();
            return (body != null && body.length > 64) ? body : null;
        } catch (Throwable ignored) {
            return null;
        }
    }
}
