package com.aetherium.companion.platform.perf;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.ProfileManager;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.ExperienceOrb;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.boss.wither.WitherBoss;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.entity.item.PrimedTnt;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.Projectile;
import net.minecraft.world.level.block.entity.BeaconBlockEntity;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.TheEndGatewayBlockEntity;
import net.minecraft.world.level.block.entity.TheEndPortalBlockEntity;
import net.minecraft.world.phys.Vec3;

/**
 * Central Aetherium Turbo Engine: zero-allocation distance culling for entities, block entities,
 * distant shadows, and particle budget throttling — safely stacking with Sodium/Iris/Lithium/EntityCulling.
 * Uses primitive volatile caches updated once per tick (zero map/state lookups or syscalls in render hot paths).
 */
public final class TurboPerformanceEngine {
    private static int tickCounter = 0;
    private static int curEntitiesCulled = 0;
    private static int curBlockEntitiesCulled = 0;
    private static int curShadowsSkipped = 0;
    private static int curParticlesCulled = 0;
    private static int curParticlesTicked = 0;

    private static volatile int entitiesCulledPerSec = 0;
    private static volatile int blockEntitiesCulledPerSec = 0;
    private static volatile int shadowsSkippedPerSec = 0;
    private static volatile int particlesCulledPerSec = 0;

    // Pre-computed hot-path caches (refreshed once per client tick)
    private static volatile boolean turboEnabled = true;
    private static volatile boolean cullEntities = true;
    private static volatile boolean cullBlockEntities = true;
    private static volatile boolean fastShadows = true;
    private static volatile boolean fastParticles = true;
    private static volatile double entityMaxDistSq = 64.0 * 64.0;
    private static volatile double itemMaxDistSq = (64.0 * 0.55) * (64.0 * 0.55);
    private static volatile double beMaxDistSq = 48.0 * 48.0;
    private static volatile int maxParticlesBudget = 1500;

    private TurboPerformanceEngine() {}

    public static void tickWindow(ProfileManager.GlobalState st) {
        if (st != null) {
            turboEnabled = st.turboBoost;
            cullEntities = st.turboBoost && st.turboEntities;
            cullBlockEntities = st.turboBoost && st.turboBlockEntities;
            fastShadows = st.turboBoost && st.fastEntityShadows;
            fastParticles = st.turboBoost && st.fastParticles;
            double ed = Math.max(24, Math.min(128, st.entityCullDistance));
            entityMaxDistSq = ed * ed;
            double id = ed * 0.55;
            itemMaxDistSq = id * id;
            double bd = Math.max(24, Math.min(128, st.blockEntityCullDistance));
            beMaxDistSq = bd * bd;
            maxParticlesBudget = Math.max(300, Math.min(4000, st.maxParticles));
        }
        if (++tickCounter >= 20) {
            tickCounter = 0;
            entitiesCulledPerSec = curEntitiesCulled;
            blockEntitiesCulledPerSec = curBlockEntitiesCulled;
            shadowsSkippedPerSec = curShadowsSkipped;
            particlesCulledPerSec = curParticlesCulled;
            curEntitiesCulled = 0;
            curBlockEntitiesCulled = 0;
            curShadowsSkipped = 0;
            curParticlesCulled = 0;
            curParticlesTicked = 0;
        }
    }

    public static void tickSecondWindow() {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        tickWindow(c != null ? c.profiles().state() : null);
    }

    public static int getEntitiesCulledPerSec() { return entitiesCulledPerSec; }
    public static int getBlockEntitiesCulledPerSec() { return blockEntitiesCulledPerSec; }
    public static int getShadowsSkippedPerSec() { return shadowsSkippedPerSec; }
    public static int getParticlesCulledPerSec() { return particlesCulledPerSec; }

    public static int getTotalCulledPerSec() {
        return entitiesCulledPerSec + blockEntitiesCulledPerSec + shadowsSkippedPerSec + particlesCulledPerSec;
    }

    public static boolean shouldCullEntity(Entity e, double camX, double camY, double camZ) {
        if (!cullEntities || e == null) return false;
        // Never cull players, projectiles, TNT, bosses, glowing, named NPCs/holograms, vehicles or passengers
        if (e instanceof Player || e instanceof Projectile || e instanceof PrimedTnt
                || e instanceof WitherBoss || e instanceof EnderDragon
                || e.isCurrentlyGlowing() || e.hasCustomName() || e.isVehicle() || e.isPassenger()) {
            return false;
        }
        double dx = e.getX() - camX;
        double dy = e.getY() - camY;
        double dz = e.getZ() - camZ;
        double distSq = dx * dx + dy * dy + dz * dz;
        double limitSq = (e instanceof ItemEntity || e instanceof ExperienceOrb) ? itemMaxDistSq : entityMaxDistSq;
        if (distSq > limitSq) {
            curEntitiesCulled++;
            return true;
        }
        return false;
    }

    public static boolean shouldCullBlockEntity(BlockEntity be, Vec3 camPos) {
        if (!cullBlockEntities || be == null || camPos == null) return false;
        if (be instanceof BeaconBlockEntity || be instanceof TheEndGatewayBlockEntity || be instanceof TheEndPortalBlockEntity) {
            return false;
        }
        if (be.getBlockPos().distToCenterSqr(camPos) > beMaxDistSq) {
            curBlockEntitiesCulled++;
            return true;
        }
        return false;
    }

    public static boolean shouldSkipEntityShadow(double distToCameraSq) {
        if (!fastShadows) return false;
        if (distToCameraSq > 576.0) { // > 24 blocks
            curShadowsSkipped++;
            return true;
        }
        return false;
    }

    public static boolean shouldDisableParticlePhysics() {
        return fastParticles;
    }

    public static boolean allowParticleAdd() {
        if (!fastParticles) return true;
        if (curParticlesTicked >= maxParticlesBudget) {
            curParticlesCulled++;
            return false;
        }
        curParticlesTicked++;
        return true;
    }
}
