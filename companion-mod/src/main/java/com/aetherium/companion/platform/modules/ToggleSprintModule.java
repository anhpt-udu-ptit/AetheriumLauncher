package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;

public final class ToggleSprintModule {
    private static boolean sprintToggled = true;
    private static boolean sneakToggled = false;
    private static boolean prevSprintPhysDown = false;
    private static boolean prevShiftPhysDown = false;
    private static boolean forcingSprint = false;
    private static boolean forcingSneak = false;

    private ToggleSprintModule() {}

    public static boolean isSprintToggled() {
        return sprintToggled;
    }

    public static void toggleSprint() {
        sprintToggled = !sprintToggled;
    }

    public static boolean isSneakToggled() {
        return sneakToggled;
    }

    public static void tick(Minecraft mc) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        AetherConfig.ModuleConfig cfg = c != null ? c.profiles().active().modules.get("toggle_sprint") : null;
        boolean enabled = cfg != null && cfg.enabled;

        if (!enabled || mc.player == null || mc.gui.screen() != null) {
            if (forcingSprint && mc.options != null) {
                mc.options.keySprint.setDown(false);
                forcingSprint = false;
            }
            if (forcingSneak && mc.options != null) {
                mc.options.keyShift.setDown(false);
                forcingSneak = false;
            }
            prevSprintPhysDown = false;
            prevShiftPhysDown = false;
            return;
        }

        // Physical Sprint key rising-edge toggle
        boolean sprintNow = isPhysicallyDown(mc.options.keySprint);
        if (sprintNow && !prevSprintPhysDown) {
            sprintToggled = !sprintToggled;
        }
        prevSprintPhysDown = sprintNow;

        if (sprintToggled) {
            mc.options.keySprint.setDown(true);
            forcingSprint = true;
        } else if (forcingSprint) {
            mc.options.keySprint.setDown(false);
            forcingSprint = false;
        }

        // Optional Toggle Sneak via physical Shift key rising edge
        if (cfg.getBoolParam("toggleSneak", false)) {
            boolean shiftNow = isPhysicallyDown(mc.options.keyShift);
            if (shiftNow && !prevShiftPhysDown) {
                sneakToggled = !sneakToggled;
            }
            prevShiftPhysDown = shiftNow;
            mc.options.keyShift.setDown(sneakToggled);
            forcingSneak = sneakToggled;
        } else {
            prevShiftPhysDown = false;
            if (forcingSneak) {
                sneakToggled = false;
                mc.options.keyShift.setDown(false);
                forcingSneak = false;
            }
        }
    }

    private static boolean isPhysicallyDown(KeyMapping km) {
        try {
            InputConstants.Key k = KeyMappingHelper.getBoundKeyOf(km);
            if (k != null && k.getType() == InputConstants.Type.KEYBOARD && k.getValue() > 0) {
                return InputConstants.isKeyDown(k.getValue());
            }
        } catch (Throwable ignored) {}
        return km.isDown();
    }

    public static String statusLabel() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        boolean compact = c != null && c.profiles().active()
                .module("toggle_sprint", new AetherConfig.ModuleConfig())
                .getBoolParam("compactLabel", false);
        if (compact) {
            if (sneakToggled) return "Sneak: ON";
            if (sprintToggled) return "Sprint: ON";
            return "Sprint: OFF";
        }
        if (sneakToggled) return "[Sneaking (Toggled)]";
        if (sprintToggled) return "[Sprinting (Toggled)]";
        return "[Walking]";
    }
}
