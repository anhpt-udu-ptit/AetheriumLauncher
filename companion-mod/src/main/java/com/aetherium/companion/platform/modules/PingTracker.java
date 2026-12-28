package com.aetherium.companion.platform.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.protocol.ping.ServerboundPingRequestPacket;
import net.minecraft.util.Util;
import net.minecraft.util.debugchart.LocalSampleLogger;

/**
 * Reads true end-to-end game-server latency using Minecraft's standard PingRequest/PongResponse
 * mechanism (the exact packet F3+3 sends). Never uses raw TCP probes that only measure edge CDN proxies.
 */
public final class PingTracker {
    private static final long PING_INTERVAL_MS = 5_000L;
    private static long lastPingSentMs = 0L;

    private PingTracker() {}

    public static int getCurrentPingMs(Minecraft mc) {
        if (mc == null || mc.player == null) return -1;
        if (mc.isLocalServer()) return 0;

        ClientPacketListener conn = mc.getConnection();
        if (conn == null) return -1;

        // Periodically trigger a standard vanilla PingRequest (same as F3+3 debug chart)
        long now = Util.getMillis();
        if (now - lastPingSentMs >= PING_INTERVAL_MS) {
            lastPingSentMs = now;
            try {
                conn.send(new ServerboundPingRequestPacket(now));
            } catch (Throwable ignored) {}
        }

        // Prefer exact end-to-end RTT recorded by ClientPacketListener.handlePongResponse
        try {
            if (mc.getDebugOverlay() != null) {
                LocalSampleLogger pingLog = mc.getDebugOverlay().getPingLogger();
                if (pingLog != null && pingLog.size() > 0) {
                    long sample = pingLog.get(pingLog.size() - 1);
                    if (sample > 0L && sample < 60_000L) {
                        return (int) sample;
                    }
                }
            }
        } catch (Throwable ignored) {}

        // Fallback to player tablist latency if valid (> 2ms; Hypixel proxy often spoofs 0-1ms)
        PlayerInfo info = conn.getPlayerInfo(mc.player.getUUID());
        if (info != null && info.getLatency() > 2) {
            return info.getLatency();
        }

        ServerData sd = mc.getCurrentServer();
        if (sd != null && sd.ping > 2L) {
            return (int) sd.ping;
        }
        return -1;
    }
}
