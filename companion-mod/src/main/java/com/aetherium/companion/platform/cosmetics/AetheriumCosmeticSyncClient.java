package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticCategory;
import com.aetherium.companion.core.cosmetics.CosmeticLoadout;
import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.minecraft.client.Minecraft;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/**
 * 100% pure client-side out-of-band cosmetic & pet sync between Aetherium users.
 * Zero Minecraft server packets are sent (safe on Hypixel / anti-cheat servers).
 * Supports:
 *  - Zero-config LAN / Local-VPN (Radmin, ZeroTier) UDP broadcast on port 38471
 *  - Optional HTTPS relay configured via GlobalState.cosmeticSyncUrl
 */
public final class AetheriumCosmeticSyncClient {
    public static final int UDP_PORT = 38471;
    private static final long PEER_TTL_MS = 60_000L;
    private static final Gson GSON = new Gson();

    public record PeerLoadout(String head, String body, String aura, String pet, String cloak, long updatedMs) {
        public boolean isExpired(long nowMs) {
            return nowMs - updatedMs > PEER_TTL_MS;
        }
    }

    private static final Map<UUID, PeerLoadout> PEERS = new ConcurrentHashMap<>();
    private static final Map<UUID, Long> LAST_HTTP_FETCH = new ConcurrentHashMap<>();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private static volatile boolean running = false;
    private static DatagramSocket listenSocket = null;
    private static Thread listenerThread = null;
    private static ScheduledExecutorService heartbeatExec = null;
    private static ExecutorService httpExec = null;

    private AetheriumCosmeticSyncClient() {}

    public static void start() {
        if (running) return;
        running = true;
        httpExec = Executors.newSingleThreadExecutor(r -> {
            Thread t = new Thread(r, "aetherium-cosmetic-relay");
            t.setDaemon(true);
            return t;
        });

        // LAN UDP listener (fails silently if port occupied or blocked by firewall)
        listenerThread = new Thread(AetheriumCosmeticSyncClient::runUdpListener, "aetherium-cosmetic-lan");
        listenerThread.setDaemon(true);
        listenerThread.start();

        heartbeatExec = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "aetherium-cosmetic-heartbeat");
            t.setDaemon(true);
            return t;
        });
        heartbeatExec.scheduleAtFixedRate(() -> {
            try {
                Minecraft mc = Minecraft.getInstance();
                AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
                if (mc != null && mc.player != null && client != null
                        && client.profiles().state().syncMultiplayerCosmetics) {
                    broadcastUdp(mc, client.cosmetics().loadout());
                }
            } catch (Throwable ignored) {}
        }, 3, 5, TimeUnit.SECONDS);
    }

    public static void stop() {
        running = false;
        if (listenSocket != null) {
            try { listenSocket.close(); } catch (Throwable ignored) {}
            listenSocket = null;
        }
        if (heartbeatExec != null) {
            heartbeatExec.shutdownNow();
            heartbeatExec = null;
        }
        if (httpExec != null) {
            httpExec.shutdownNow();
            httpExec = null;
        }
    }

    public static void publishLocalLoadout(Minecraft mc, CosmeticLoadout loadout) {
        if (mc == null || loadout == null) return;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || !client.profiles().state().syncMultiplayerCosmetics) return;
        UUID uuid = mc.getGameProfile() != null ? mc.getGameProfile().id() : null;
        if (uuid == null) return;

        String payload = serializeLoadout(uuid, loadout);
        if (payload == null) return;

        // 1. Immediate LAN UDP broadcast
        ExecutorService ex = httpExec;
        if (ex != null && !ex.isShutdown()) {
            ex.submit(() -> sendUdpBytes(payload.getBytes(StandardCharsets.UTF_8)));
            String relayUrl = normalizeRelayUrl(client.profiles().state().cosmeticSyncUrl);
            if (relayUrl != null) {
                ex.submit(() -> putRelay(relayUrl, uuid, payload));
            }
        }
    }

    public static PeerLoadout getOrRequestPeerLoadout(UUID uuid) {
        if (uuid == null) return null;
        long now = System.currentTimeMillis();
        PeerLoadout cached = PEERS.get(uuid);
        if (cached != null && !cached.isExpired(now)) {
            return cached;
        }
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || !client.profiles().state().syncMultiplayerCosmetics) return null;
        String relayUrl = normalizeRelayUrl(client.profiles().state().cosmeticSyncUrl);
        if (relayUrl != null && httpExec != null && !httpExec.isShutdown()) {
            Long last = LAST_HTTP_FETCH.get(uuid);
            if (last == null || now - last > 15_000L) {
                LAST_HTTP_FETCH.put(uuid, now);
                httpExec.submit(() -> fetchRelay(relayUrl, uuid));
            }
        }
        return cached;
    }

    public static String serializeLoadout(UUID uuid, CosmeticLoadout loadout) {
        if (uuid == null || loadout == null) return null;
        JsonObject o = new JsonObject();
        o.addProperty("u", uuid.toString());
        if (loadout.cosmeticsEnabled) {
            putOpt(o, "h", loadout.getEquipped(CosmeticCategory.HEADWEAR));
            putOpt(o, "b", loadout.getEquipped(CosmeticCategory.BODYWEAR));
            putOpt(o, "a", loadout.getEquipped(CosmeticCategory.AURA));
            putOpt(o, "p", loadout.getEquipped(CosmeticCategory.PET));
            putOpt(o, "c", loadout.getEquipped(CosmeticCategory.CLOAK));
        }
        return GSON.toJson(o);
    }

    public static UUID parseAndStoreJson(String json, long nowMs) {
        if (json == null || json.isBlank() || json.length() > 512) return null;
        try {
            JsonObject o = JsonParser.parseString(json).getAsJsonObject();
            if (!o.has("u")) return null;
            UUID uuid = UUID.fromString(o.get("u").getAsString());
            PeerLoadout pl = new PeerLoadout(
                    getOpt(o, "h"), getOpt(o, "b"), getOpt(o, "a"), getOpt(o, "p"), getOpt(o, "c"), nowMs
            );
            PEERS.put(uuid, pl);
            return uuid;
        } catch (Throwable ignored) {
            return null;
        }
    }

    private static void putOpt(JsonObject o, String k, String v) {
        if (v != null && !v.isBlank()) o.addProperty(k, v);
    }

    private static String getOpt(JsonObject o, String k) {
        return o.has(k) && !o.get(k).isJsonNull() ? o.get(k).getAsString() : null;
    }

    private static String normalizeRelayUrl(String raw) {
        if (raw == null || raw.isBlank()) return null;
        String u = raw.trim();
        if (!u.startsWith("https://") && !u.startsWith("http://")) return null;
        return u.endsWith("/") ? u.substring(0, u.length() - 1) : u;
    }

    private static void runUdpListener() {
        try (DatagramSocket sock = new DatagramSocket(null)) {
            sock.setReuseAddress(true);
            sock.bind(new java.net.InetSocketAddress(UDP_PORT));
            listenSocket = sock;
            byte[] buf = new byte[512];
            while (running && !sock.isClosed()) {
                DatagramPacket pkt = new DatagramPacket(buf, buf.length);
                sock.receive(pkt);
                String msg = new String(pkt.getData(), pkt.getOffset(), pkt.getLength(), StandardCharsets.UTF_8);
                parseAndStoreJson(msg, System.currentTimeMillis());
            }
        } catch (Throwable ignored) {
            // Silently ignore if firewall blocks or another instance owns the port
        }
    }

    private static void broadcastUdp(Minecraft mc, CosmeticLoadout loadout) {
        UUID uuid = mc.getGameProfile() != null ? mc.getGameProfile().id() : null;
        String payload = serializeLoadout(uuid, loadout);
        if (payload != null) sendUdpBytes(payload.getBytes(StandardCharsets.UTF_8));
    }

    private static void sendUdpBytes(byte[] bytes) {
        if (bytes == null || bytes.length > 512) return;
        try (DatagramSocket s = new DatagramSocket()) {
            s.setBroadcast(true);
            InetAddress bcast = InetAddress.getByName("255.255.255.255");
            s.send(new DatagramPacket(bytes, bytes.length, bcast, UDP_PORT));
        } catch (Throwable ignored) {}
    }

    private static void putRelay(String baseUrl, UUID uuid, String json) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/loadout/" + uuid))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(json, StandardCharsets.UTF_8))
                    .build();
            HTTP.send(req, HttpResponse.BodyHandlers.discarding());
        } catch (Throwable ignored) {}
    }

    private static void fetchRelay(String baseUrl, UUID uuid) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + "/loadout/" + uuid))
                    .timeout(Duration.ofSeconds(2))
                    .GET().build();
            HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (resp.statusCode() == 200 && resp.body() != null) {
                parseAndStoreJson(resp.body(), System.currentTimeMillis());
            }
        } catch (Throwable ignored) {}
    }
}
