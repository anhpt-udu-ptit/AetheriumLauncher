package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import net.minecraft.client.CameraType;
import net.minecraft.client.Minecraft;

public final class FreelookModule {
    private static boolean active = false;
    private static float yaw = 0f;
    private static float pitch = 0f;
    private static CameraType previousCamera = CameraType.FIRST_PERSON;

    private FreelookModule() {}

    public static boolean isActive() {
        return active;
    }

    public static float getYaw() {
        return yaw;
    }

    public static float getPitch() {
        return pitch;
    }

    public static void setKeyHeld(Minecraft mc, boolean held) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || mc.player == null) {
            active = false;
            return;
        }
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("freelook");
        if (cfg == null || !cfg.enabled) {
            if (active) deactivate(mc);
            return;
        }
        if (held && !active) {
            active = true;
            previousCamera = mc.options.getCameraType();
            yaw = mc.player.getYRot();
            pitch = mc.player.getXRot();
            if (cfg.getBoolParam("autoThirdPerson", true) && previousCamera == CameraType.FIRST_PERSON) {
                mc.options.setCameraType(CameraType.THIRD_PERSON_BACK);
            }
        } else if (!held && active) {
            deactivate(mc);
        }
    }

    private static void deactivate(Minecraft mc) {
        active = false;
        if (mc.options != null) {
            mc.options.setCameraType(previousCamera);
        }
    }

    public static void addRotation(float dYaw, float dPitch) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        boolean invert = c != null && c.profiles().active()
                .module("freelook", new AetherConfig.ModuleConfig())
                .getBoolParam("invertPitch", false);
        yaw += dYaw;
        pitch += invert ? -dPitch : dPitch;
        if (pitch > 90f) pitch = 90f;
        if (pitch < -90f) pitch = -90f;
    }
}
