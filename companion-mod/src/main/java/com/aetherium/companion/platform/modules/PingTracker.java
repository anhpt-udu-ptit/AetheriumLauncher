package com.aetherium.companion.platform.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;

/**
 * 100% passive client-side ping reader.
 * Never sends any custom or unsolicited packets to the server (Hypixel/Watchdog safe).
 */
public final class PingTracker {
    private PingTracker() {}

    public static int getCurrentPingMs(Minecraft mc) {
        if (mc == null || mc.player == null) return -1;
        if (mc.isLocalServer()) return 0;
        ClientPacketListener conn = mc.getConnection();
        if (conn != null) {
            PlayerInfo info = conn.getPlayerInfo(mc.player.getUUID());
            if (info != null && info.getLatency() > 0) {
                return info.getLatency();
            }
        }
        ServerData sd = mc.getCurrentServer();
        if (sd != null && sd.ping > 0L) {
            return (int) sd.ping;
        }
        return -1;
    }
}
