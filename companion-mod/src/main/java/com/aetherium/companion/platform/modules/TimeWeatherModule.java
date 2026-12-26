package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;

public final class TimeWeatherModule {
    private TimeWeatherModule() {}

    public static boolean isCustomTimeEnabled() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return false;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("time_weather");
        return cfg != null && cfg.enabled && cfg.getBoolParam("customTimeEnabled", true);
    }

    public static int getStateHash() {
        return isCustomTimeEnabled() ? (int) (getCustomTime() + 1L) : 0;
    }

    public static long getCustomTime() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return 6000L;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("time_weather");
        return cfg != null ? Math.max(0L, Math.min(24000L, cfg.getIntParam("customTime", 6000))) : 6000L;
    }

    public static boolean isCustomWeatherEnabled() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return false;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("time_weather");
        if (cfg == null || !cfg.enabled) return false;
        return !"server".equalsIgnoreCase(cfg.getParam("weatherMode", "server"));
    }

    public static float getRainLevel() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return 0f;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("time_weather");
        String mode = cfg != null ? cfg.getParam("weatherMode", "server") : "server";
        return ("rain".equalsIgnoreCase(mode) || "thunder".equalsIgnoreCase(mode)) ? 1.0f : 0.0f;
    }

    public static float getThunderLevel() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return 0f;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("time_weather");
        String mode = cfg != null ? cfg.getParam("weatherMode", "server") : "server";
        return "thunder".equalsIgnoreCase(mode) ? 1.0f : 0.0f;
    }
}
