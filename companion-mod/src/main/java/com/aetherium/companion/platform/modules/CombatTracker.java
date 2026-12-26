package com.aetherium.companion.platform.modules;

import net.minecraft.client.Minecraft;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;

/**
 * Tracks exact melee Reach distance (blocks) and active PvP hit Combo count.
 */
public final class CombatTracker {
    private static double lastReachBlocks = 0.0;
    private static long lastHitMs = 0L;
    private static int comboCount = 0;

    private CombatTracker() {}

    public static void onAttackEntity(Player player, Entity target) {
        if (player == null || target == null) return;
        Vec3 eye = player.getEyePosition();
        AABB box = target.getBoundingBox();
        double cx = Math.max(box.minX, Math.min(eye.x, box.maxX));
        double cy = Math.max(box.minY, Math.min(eye.y, box.maxY));
        double cz = Math.max(box.minZ, Math.min(eye.z, box.maxZ));
        lastReachBlocks = eye.distanceTo(new Vec3(cx, cy, cz));

        long now = System.currentTimeMillis();
        if (now - lastHitMs <= 3500L) {
            comboCount++;
        } else {
            comboCount = 1;
        }
        lastHitMs = now;
    }

    public static void tick(Minecraft mc) {
        if (mc.player == null) {
            comboCount = 0;
            lastReachBlocks = 0.0;
            return;
        }
        if (mc.player.hurtTime > 0 || (lastHitMs > 0L && System.currentTimeMillis() - lastHitMs > 4000L)) {
            comboCount = 0;
        }
    }

    public static double getLastReach() {
        return (System.currentTimeMillis() - lastHitMs <= 4000L) ? lastReachBlocks : 0.0;
    }

    public static int getCombo() {
        return comboCount;
    }
}
