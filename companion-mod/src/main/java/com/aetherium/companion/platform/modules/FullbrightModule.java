package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;

public final class FullbrightModule {
    private FullbrightModule() {}

    public static boolean isEnabled() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return false;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("fullbright");
        return cfg != null && cfg.enabled;
    }

    public static void toggle() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().module("fullbright", new AetherConfig.ModuleConfig(false, 0, 0, 1, false, false));
        cfg.enabled = !cfg.enabled;
        c.profiles().save();
    }

    public static float getStrengthRatio() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return 1.0f;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("fullbright");
        int strength = cfg != null ? cfg.getIntParam("strength", 100) : 100;
        return Math.max(0.5f, Math.min(1.0f, strength / 100.0f));
    }

    public static boolean shouldRemoveDarkness() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return true;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("fullbright");
        return cfg == null || cfg.getBoolParam("removeDarkness", true);
    }
}
