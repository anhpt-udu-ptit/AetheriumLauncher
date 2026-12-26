package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;

public final class ZoomModule {
    private static boolean zooming = false;
    private static float currentMultiplier = 1.0f;
    private static float scrollBoost = 1.0f;
    private static long lastNs = 0L;

    private ZoomModule() {}

    public static void setKeyHeld(boolean held) {
        if (held != zooming) {
            zooming = held;
            if (!held) {
                scrollBoost = 1.0f;
            }
        }
    }

    public static boolean isZooming() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        return zooming && c != null && c.profiles().active().module("zoom", new AetherConfig.ModuleConfig()).enabled;
    }

    public static boolean isActiveOrTransitioning() {
        return isZooming() || Math.abs(currentMultiplier - 1.0f) > 0.005f;
    }

    public static void onScroll(double yOffset) {
        if (!isZooming()) return;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c != null && !c.profiles().active().module("zoom", new AetherConfig.ModuleConfig()).getBoolParam("scrollZoom", true)) {
            return;
        }
        if (yOffset > 0) {
            scrollBoost = Math.min(3.5f, scrollBoost * 1.15f);
        } else {
            scrollBoost = Math.max(0.45f, scrollBoost / 1.15f);
        }
    }

    public static float modifyFov(float baseFov) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return baseFov;
        AetherConfig.ModuleConfig cfg = c.profiles().active().module("zoom", new AetherConfig.ModuleConfig());
        float baseFactor = Math.max(1.5f, Math.min(12.0f, cfg.getFloatParam("zoomFactor", 4.0f)));
        float smooth = Math.max(0.05f, Math.min(1.0f, cfg.getFloatParam("smoothness", 0.22f)));

        float target = (zooming && cfg.enabled) ? Math.max(1.5f, Math.min(14.0f, baseFactor * scrollBoost)) : 1.0f;
        long now = System.nanoTime();
        float dt = lastNs == 0L ? 0.016f : Math.min(0.1f, (now - lastNs) / 1_000_000_000f);
        lastNs = now;

        float k = 1.0f - (float) Math.pow(1.0 - smooth, dt * 60.0);
        currentMultiplier += (target - currentMultiplier) * k;
        if (Math.abs(currentMultiplier - target) < 0.002f) {
            currentMultiplier = target;
        }
        return baseFov / currentMultiplier;
    }

    public static double getSensitivityMultiplier() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c != null && !c.profiles().active().module("zoom", new AetherConfig.ModuleConfig()).getBoolParam("reduceSens", true)) {
            return 1.0;
        }
        return 1.0 / Math.max(1.0f, currentMultiplier);
    }
}
