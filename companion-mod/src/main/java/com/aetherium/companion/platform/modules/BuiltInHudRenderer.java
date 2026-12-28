package com.aetherium.companion.platform.modules;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.config.WaypointManager;
import com.aetherium.companion.core.hud.HudLayoutMath;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.perf.TurboPerformanceEngine;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.multiplayer.ClientPacketListener;
import net.minecraft.client.multiplayer.PlayerInfo;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.core.BlockPos;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.joml.Matrix3x2fStack;

import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Locale;

/**
 * Single batched render pass for all built-in Aetherium HUD modules.
 * Dirty-flag string caches prevent String/StringBuilder allocations in the hot loop.
 */
public final class BuiltInHudRenderer {
    public record HudModuleMeta(String id, String name, String desc, String category, boolean isHud) {}

    public static final List<HudModuleMeta> ALL_MODULES = List.of(
            // Core HUD
            new HudModuleMeta("fps", "FPS Counter", "FPS, Frametime & 1% Low", "HUD", true),
            new HudModuleMeta("ping", "Ping & Server", "Live RTT ms & Server IP", "HUD", true),
            new HudModuleMeta("cps", "CPS Counter", "Left & Right Clicks/sec", "HUD", true),
            new HudModuleMeta("coords", "Coordinates", "X/Y/Z, Facing & Biome", "HUD", true),
            new HudModuleMeta("direction", "Direction HUD", "Scrolling compass bar", "HUD", true),
            new HudModuleMeta("armor", "Armor Status", "Slots, Durability & Hands", "HUD", true),
            new HudModuleMeta("potions", "Potion Effects", "Active buffs & timers", "HUD", true),
            new HudModuleMeta("keystrokes", "Keystrokes", "WASD, Space & LMB/RMB CPS", "HUD", true),
            new HudModuleMeta("speed", "Speed / Momentum", "Movement speed (b/s)", "HUD", true),
            new HudModuleMeta("item_counter", "Item Counter", "Totems, Gapples & Pearls", "HUD", true),
            new HudModuleMeta("day_counter", "Day Counter", "Current world day count", "HUD", true),
            new HudModuleMeta("clock", "Clock", "Real-world system clock", "HUD", true),
            new HudModuleMeta("playtime", "Playtime", "Current session timer", "HUD", true),
            new HudModuleMeta("stopwatch", "Stopwatch", "Manual timer (Key K)", "HUD", true),
            new HudModuleMeta("server_address", "Server Address", "Current server IP badge", "HUD", true),
            new HudModuleMeta("saturation", "Saturation", "Food & saturation readout", "HUD", true),
            new HudModuleMeta("pack_display", "Pack Display", "Active resource pack name", "HUD", true),
            new HudModuleMeta("waypoints", "Waypoints", "Directional saved markers (N)", "HUD", true),
            new HudModuleMeta("telemetry", "Perf Telemetry", "RAM, HUD µs & Turbo Cull", "HUD", true),

            // PvP
            new HudModuleMeta("toggle_sprint", "ToggleSprint", "Auto-sprint & status HUD", "PvP", true),
            new HudModuleMeta("reach", "Reach Display", "Last melee hit distance", "PvP", true),
            new HudModuleMeta("combo", "Combo Counter", "Consecutive PvP hits", "PvP", true),
            new HudModuleMeta("freelook", "Freelook 360°", "Hold Alt to orbit camera", "PvP", false),
            new HudModuleMeta("tnt_countdown", "TNT Countdown", "Fuse timer above primed TNT", "PvP", false),

            // Visual
            new HudModuleMeta("crosshair", "Custom Crosshair", "Cross, Dot & Circle reticle", "Visual", false),
            new HudModuleMeta("no_hurt_cam", "No Hurt Cam", "Disable damage screen shake", "Visual", false),
            new HudModuleMeta("fov_changer", "FOV Changer", "Static FOV & no sprint warp", "Visual", false),
            new HudModuleMeta("fog_customizer", "Fog Customizer", "Extend or disable world fog", "Visual", false),
            new HudModuleMeta("low_fire", "Low Fire & Water", "Lower fire & clear water view", "Visual", false),

            // QoL
            new HudModuleMeta("zoom", "Smooth Zoom", "Hold C + scroll zoom", "QoL", false),
            new HudModuleMeta("fullbright", "Fullbright", "Lightmap brightness boost", "QoL", false),
            new HudModuleMeta("time_weather", "Time & Weather", "Client-side sky override", "QoL", false),
            new HudModuleMeta("nick_hider", "Nick Hider", "Privacy alias placeholder", "QoL", false),
            new HudModuleMeta("server_translator", "Server Translator", "Live NPC, Chat, GUI & Tooltip translation", "QoL", false)
    );

    private static final long SESSION_START_MS = System.currentTimeMillis();
    private static final DateTimeFormatter FMT_24 = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter FMT_24S = DateTimeFormatter.ofPattern("HH:mm:ss");
    private static final DateTimeFormatter FMT_12 = DateTimeFormatter.ofPattern("hh:mm a");
    private static final DateTimeFormatter FMT_12S = DateTimeFormatter.ofPattern("hh:mm:ss a");

    private static final EquipmentSlot[] ARMOR_ONLY_SLOTS = {
            EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };
    private static final EquipmentSlot[] ARMOR_AND_HAND_SLOTS = {
            EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET,
            EquipmentSlot.MAINHAND, EquipmentSlot.OFFHAND
    };

    // Cached strings (zero alloc per frame)
    private long lastCacheNs = 0L;
    private String fpsText = "FPS 0";
    private String pingText = "Ping -- ms";
    private int lastPingValue = -1;
    private String coordsLine1 = "0 / 0 / 0 [N]";
    private String coordsX = "X: 0", coordsY = "Y: 0", coordsZ = "Z: 0";
    private String facingText = "N";
    private String biomeText = "plains";
    private int lastBx = Integer.MIN_VALUE, lastBy = Integer.MIN_VALUE, lastBz = Integer.MIN_VALUE;
    private String telemetryText = "RAM 0/0MB | HUD 0µs";
    private String cpsText = "0 | 0 CPS";
    private String speedText = "0.00 b/s";
    private String dayText = "Day 0";
    private String clockText = "00:00";
    private String playtimeText = "00:00";
    private String serverAddrText = "Singleplayer";
    private String saturationText = "Food 20 · Sat 5.0";
    private String packText = "Vanilla";
    private String itemCounterText = "T:0 G:0 P:0";

    // Cached bounding boxes for HUD Editor hit-testing
    private final List<HudLayoutMath.Rect> editorRects = new ArrayList<>();
    private final BlockPos.MutableBlockPos scratchPos = new BlockPos.MutableBlockPos();

    private static boolean isOn(AetherConfig cfg, String id) {
        AetherConfig.ModuleConfig m = cfg.modules.get(id);
        return m != null && m.enabled;
    }

    private static int effectivePadX(AetherConfig.ModuleConfig m) {
        return (!m.showBackground || "none".equalsIgnoreCase(m.bgStyle())) ? 1 : m.padding();
    }

    private static int effectivePadY(AetherConfig.ModuleConfig m) {
        return (!m.showBackground || "none".equalsIgnoreCase(m.bgStyle())) ? 0 : Math.max(2, m.padding() / 2 + 1);
    }

    private static int alignedX(String align, int pad, int boxW, int contentW) {
        if ("center".equals(align)) return Math.max(pad, (boxW - contentW) / 2);
        if ("right".equals(align)) return Math.max(pad, boxW - pad - contentW);
        return pad;
    }

    private static boolean useShadow(AetherTheme theme, AetherConfig.ModuleConfig m) {
        boolean noBg = !m.showBackground || "none".equalsIgnoreCase(m.bgStyle());
        return m.textShadow() && (noBg || !theme.isLight);
    }

    public void invalidateCaches() {
        lastCacheNs = 0L;
        lastBx = Integer.MIN_VALUE;
    }

    public void extractHud(GuiGraphicsExtractor g, Minecraft mc, AetheriumCompanionClient client) {
        if (mc.gui.screen() instanceof com.aetherium.companion.platform.ui.AetheriumHudEditorScreen) return;
        if (mc.player == null || mc.gui.hud.isHidden()) return;
        long startNs = System.nanoTime();
        client.frameTracker().recordFrame(startNs);

        AetherConfig cfg = client.profiles().active();
        if (startNs - lastCacheNs >= 250_000_000L) {
            refreshSlowCaches(mc, client, cfg);
            lastCacheNs = startNs;
        }
        refreshCoordsIfMoved(mc, cfg);

        AetherTheme theme = client.activeTheme();
        Font font = com.aetherium.companion.platform.render.AetheriumFontManager.hudFont(mc);
        if (font == null) font = mc.font;
        editorRects.clear();

        drawTextModule(g, font, theme, cfg, "fps", fpsText, 0);
        int pingColorOverride = 0;
        var pingCfg = cfg.modules.get("ping");
        if (pingCfg != null && pingCfg.getBoolParam("colorCodePing", false) && lastPingValue >= 0) {
            pingColorOverride = lastPingValue < 60 ? theme.success : (lastPingValue < 140 ? theme.warning : theme.danger);
        }
        drawTextModule(g, font, theme, cfg, "ping", pingText, pingColorOverride);
        drawCoordsModule(g, font, theme, cfg);
        drawToggleSprintModule(g, font, theme, cfg);
        drawArmorModule(g, mc, font, theme, cfg);
        drawPotionsModule(g, mc, font, theme, cfg);
        drawKeystrokesModule(g, mc, font, theme, cfg, startNs);
        drawTextModule(g, font, theme, cfg, "telemetry", telemetryText, 0);
        drawExtendedHudModules(g, mc, font, theme, client, cfg);
        drawCustomCrosshair(g, theme, cfg, thisScreenCenter(mc, 0), thisScreenCenter(mc, 1));

        client.frameTracker().recordHudExtractDuration(System.nanoTime() - startNs);
    }

    private static int thisScreenCenter(Minecraft mc, int axis) {
        if (mc == null || mc.getWindow() == null) return 0;
        return axis == 0 ? mc.getWindow().getGuiScaledWidth() / 2 : mc.getWindow().getGuiScaledHeight() / 2;
    }

    private void drawExtendedHudModules(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme,
                                        AetheriumCompanionClient client, AetherConfig cfg) {
        drawTextModule(g, font, theme, cfg, "cps", cpsText, 0);
        drawDirectionModule(g, mc, font, theme, cfg);
        double reach = CombatTracker.getLastReach();
        drawTextModule(g, font, theme, cfg, "reach", reach > 0.01 ? String.format(Locale.ROOT, "%.2f blocks", reach) : "0.00 blocks", 0);
        int combo = CombatTracker.getCombo();
        drawTextModule(g, font, theme, cfg, "combo", combo > 0 ? (combo + " Combo") : "No Combo", combo > 0 ? theme.accent : 0);
        drawTextModule(g, font, theme, cfg, "speed", speedText, 0);
        drawTextModule(g, font, theme, cfg, "item_counter", itemCounterText, 0);
        drawTextModule(g, font, theme, cfg, "day_counter", dayText, 0);
        drawTextModule(g, font, theme, cfg, "clock", clockText, 0);
        drawTextModule(g, font, theme, cfg, "playtime", playtimeText, 0);
        drawTextModule(g, font, theme, cfg, "stopwatch", StopwatchModule.formatElapsed(), StopwatchModule.isRunning() ? theme.success : 0);
        drawTextModule(g, font, theme, cfg, "server_address", serverAddrText, 0);
        drawTextModule(g, font, theme, cfg, "saturation", saturationText, 0);
        drawTextModule(g, font, theme, cfg, "pack_display", packText, 0);
        drawWaypointsModule(g, mc, font, theme, client, cfg);
    }

    private void drawDirectionModule(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("direction");
        if (m == null || !m.enabled) return;
        int w = Math.max(110, Math.min(240, m.getIntParam("width", 160)));
        boolean showDeg = m.getBoolParam("showDegrees", true);
        int h = showDeg ? 24 : 16;
        pushModuleTransform(g, m);
        drawModuleBox(g, theme, m, w, h);
        float yaw = mc.player != null ? mc.player.getYRot() : 0f;
        drawDirectionBody(g, font, theme, m, yaw, w, h, showDeg);
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect("direction", m.x, m.y, w * m.scale, h * m.scale));
    }

    private static void drawDirectionBody(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig.ModuleConfig m,
                                          float rawYaw, int w, int h, boolean showDeg) {
        float norm = ((rawYaw % 360f) + 360f) % 360f;
        String[] dirs = {"S", "SW", "W", "NW", "N", "NE", "E", "SE"};
        int textCol = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(0xFFFFFFFF);
        boolean sh = useShadow(theme, m);
        int cx = w / 2;
        g.fill(cx, 1, cx + 1, 4, theme.accent);
        for (int i = 0; i < dirs.length; i++) {
            float dirYaw = i * 45f;
            float diff = dirYaw - norm;
            while (diff > 180f) diff -= 360f;
            while (diff < -180f) diff += 360f;
            if (Math.abs(diff) <= 85f) {
                int px = cx + Math.round(diff * (w / 170f));
                String lbl = dirs[i];
                int lw = font.width(lbl);
                if (px - lw / 2 >= 4 && px + lw / 2 <= w - 4) {
                    int col = Math.abs(diff) < 12f ? theme.accent : textCol;
                    g.text(font, lbl, px - lw / 2, 5, col, sh);
                }
            }
        }
        if (showDeg) {
            String deg = Math.round(norm) + "°";
            g.text(font, deg, cx - font.width(deg) / 2, 14, 0xFFCBD5E1, sh);
        }
    }

    private void drawWaypointsModule(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme,
                                     AetheriumCompanionClient client, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("waypoints");
        if (m == null || !m.enabled) return;
        List<String> lines = buildWaypointLines(mc, client, m);
        int pad = m.padding();
        int padY = Math.max(2, pad / 2 + 1);
        int lineH = font.lineHeight + 2;
        int maxW = 0;
        for (String s : lines) maxW = Math.max(maxW, font.width(s));
        int w = maxW + pad * 2;
        int h = lines.size() * lineH + padY * 2 - 2;
        pushModuleTransform(g, m);
        drawModuleBox(g, theme, m, w, h);
        int col = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(theme.textPrimary);
        String align = m.textAlign();
        int cy = padY;
        for (String s : lines) {
            g.text(font, s, alignedX(align, pad, w, font.width(s)), cy, col, m.textShadow() && !theme.isLight);
            cy += lineH;
        }
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect("waypoints", m.x, m.y, w * m.scale, h * m.scale));
    }

    private static List<String> buildWaypointLines(Minecraft mc, AetheriumCompanionClient client, AetherConfig.ModuleConfig m) {
        List<String> lines = new ArrayList<>();
        if (mc.player != null && mc.level != null && client != null) {
            String dim = mc.level.dimension().identifier().toString();
            List<WaypointManager.Waypoint> wps = client.waypoints().listForDimension(dim);
            int maxShown = Math.max(1, Math.min(8, m.getIntParam("maxShown", 4)));
            boolean showArrow = m.getBoolParam("showArrow", true);
            for (int i = 0; i < Math.min(maxShown, wps.size()); i++) {
                WaypointManager.Waypoint wp = wps.get(i);
                double dx = wp.x - mc.player.getX();
                double dz = wp.z - mc.player.getZ();
                int dist = (int) Math.round(Math.hypot(dx, dz));
                String arrow = showArrow ? (relativeArrow(mc.player.getYRot(), dx, dz) + " ") : "";
                lines.add(arrow + wp.name + " · " + dist + "m");
            }
        }
        if (lines.isEmpty()) lines.add("Waypoints (Press N)");
        return lines;
    }

    private static String relativeArrow(float playerYaw, double dx, double dz) {
        double targetAngle = Math.toDegrees(Math.atan2(-dx, dz));
        double diff = targetAngle - playerYaw;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        if (Math.abs(diff) < 22.5) return "↑";
        if (diff >= 22.5 && diff < 67.5) return "↗";
        if (diff >= 67.5 && diff < 112.5) return "→";
        if (diff >= 112.5 && diff < 157.5) return "↘";
        if (diff <= -22.5 && diff > -67.5) return "↖";
        if (diff <= -67.5 && diff > -112.5) return "←";
        if (diff <= -112.5 && diff > -157.5) return "↙";
        return "↓";
    }

    public static final int CUSTOM_CROSSHAIR_GRID = 15;

    public static void drawCustomCrosshair(GuiGraphicsExtractor g, AetherTheme theme, AetherConfig cfg, int cx, int cy) {
        AetherConfig.ModuleConfig m = cfg.modules.get("crosshair");
        if (m == null || !m.enabled) return;
        renderCrosshair(g, theme, m, cx, cy, 1);
    }

    /**
     * Renders a Cross, Dot, Circle, or 15x15 Custom-drawn crosshair at any scale (1x in-game, 2x preview).
     */
    public static void renderCrosshair(GuiGraphicsExtractor g, AetherTheme theme, AetherConfig.ModuleConfig m, int cx, int cy, int pixelScale) {
        if (m == null) return;
        int ps = Math.max(1, pixelScale);
        String style = m.getParam("crosshairStyle", "cross");
        int len = Math.max(2, Math.min(14, m.getIntParam("length", 5))) * ps;
        int th = Math.max(1, Math.min(4, m.getIntParam("thickness", 1))) * ps;
        int gap = Math.max(0, Math.min(10, m.getIntParam("gap", 2))) * ps;
        boolean dot = m.getBoolParam("centerDot", false);
        boolean outline = m.getBoolParam("outline", true);
        int col = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(0xFFFFFFFF);
        int outCol = 0xCC000000;

        if ("custom".equals(style)) {
            String bits = m.getParam("customPixels", AetherConfig.defaultCrosshairBitmap());
            int halfG = CUSTOM_CROSSHAIR_GRID / 2; // 7
            int pad = Math.max(1, ps);
            if (outline) {
                for (int gy = 0; gy < CUSTOM_CROSSHAIR_GRID; gy++) {
                    for (int gx = 0; gx < CUSTOM_CROSSHAIR_GRID; gx++) {
                        int idx = gy * CUSTOM_CROSSHAIR_GRID + gx;
                        if (idx < bits.length() && bits.charAt(idx) == '1') {
                            int px = cx + (gx - halfG) * ps;
                            int py = cy + (gy - halfG) * ps;
                            g.fill(px - pad, py - pad, px + ps + pad, py + ps + pad, outCol);
                        }
                    }
                }
            }
            for (int gy = 0; gy < CUSTOM_CROSSHAIR_GRID; gy++) {
                for (int gx = 0; gx < CUSTOM_CROSSHAIR_GRID; gx++) {
                    int idx = gy * CUSTOM_CROSSHAIR_GRID + gx;
                    if (idx < bits.length() && bits.charAt(idx) == '1') {
                        int px = cx + (gx - halfG) * ps;
                        int py = cy + (gy - halfG) * ps;
                        g.fill(px, py, px + ps, py + ps, col);
                    }
                }
            }
            return;
        }
        if ("dot".equals(style)) {
            int s = Math.max(2 * ps, th + ps);
            if (outline) g.fill(cx - s / 2 - 1, cy - s / 2 - 1, cx + s / 2 + 2, cy + s / 2 + 2, outCol);
            g.fill(cx - s / 2, cy - s / 2, cx + s / 2 + 1, cy + s / 2 + 1, col);
            return;
        }
        if ("circle".equals(style)) {
            int r = Math.max(6 * ps, (len + gap) * 2);
            AetherUiRenderer.drawCircleRing(g, cx - r / 2, cy - r / 2, r, col);
            if (dot) g.fill(cx - ps, cy - ps, cx + ps, cy + ps, col);
            return;
        }
        int half = th / 2;
        if (outline) {
            g.fill(cx - gap - len - 1, cy - half - 1, cx - gap + 1, cy - half + th + 1, outCol);
            g.fill(cx + gap, cy - half - 1, cx + gap + len + 2, cy - half + th + 1, outCol);
            g.fill(cx - half - 1, cy - gap - len - 1, cx - half + th + 1, cy - gap + 1, outCol);
            g.fill(cx - half - 1, cy + gap, cx - half + th + 1, cy + gap + len + 2, outCol);
        }
        g.fill(cx - gap - len, cy - half, cx - gap, cy - half + th, col);
        g.fill(cx + gap + ps, cy - half, cx + gap + len + ps, cy - half + th, col);
        g.fill(cx - half, cy - gap - len, cx - half + th, cy - gap, col);
        g.fill(cx - half, cy + gap + ps, cx - half + th, cy + gap + len + ps, col);
        if (dot) {
            g.fill(cx - half, cy - half, cx - half + th, cy - half + th, col);
        }
    }

    /**
     * Renders every enabled built-in HUD module on top of the HUD Editor blur scrim,
     * including clean sample previews when mc.player == null (TitleScreen) or armor/potions are empty,
     * and fills editorRects with exact 1:1 rendered bounds for dragging.
     */
    public void extractEditorPreviews(GuiGraphicsExtractor g, Minecraft mc, AetheriumCompanionClient client) {
        long nowNs = System.nanoTime();
        AetherConfig cfg = client.profiles().active();
        if (nowNs - lastCacheNs >= 250_000_000L) {
            refreshSlowCaches(mc, client, cfg);
            lastCacheNs = nowNs;
        }
        if (mc.player != null) {
            refreshCoordsIfMoved(mc, cfg);
        }
        AetherTheme theme = client.activeTheme();
        Font font = com.aetherium.companion.platform.render.AetheriumFontManager.hudFont(mc);
        if (font == null) font = mc.font;
        editorRects.clear();

        drawTextModule(g, font, theme, cfg, "fps", fpsText, 0);
        drawTextModule(g, font, theme, cfg, "ping", pingText, 0);
        drawCoordsModule(g, font, theme, cfg);
        drawToggleSprintModule(g, font, theme, cfg);

        int beforeArmor = editorRects.size();
        drawArmorModule(g, mc, font, theme, cfg);
        if (editorRects.size() == beforeArmor) {
            AetherConfig.ModuleConfig arm = cfg.modules.get("armor");
            if (arm != null && arm.enabled) {
                drawTextModule(g, font, theme, cfg, "armor", "Armor Status", 0);
            }
        }

        int beforePotions = editorRects.size();
        drawPotionsModule(g, mc, font, theme, cfg);
        if (editorRects.size() == beforePotions) {
            AetherConfig.ModuleConfig pot = cfg.modules.get("potions");
            if (pot != null && pot.enabled) {
                drawTextModule(g, font, theme, cfg, "potions", "Speed II  1:30", 0);
            }
        }

        drawKeystrokesModule(g, mc, font, theme, cfg, nowNs);
        drawTextModule(g, font, theme, cfg, "telemetry", telemetryText, 0);
        drawExtendedHudModules(g, mc, font, theme, client, cfg);
    }

    public List<HudLayoutMath.Rect> getLastEditorRects() {
        return editorRects;
    }

    public List<HudLayoutMath.Rect> computePreviewRects(Minecraft mc, AetheriumCompanionClient client) {
        List<HudLayoutMath.Rect> list = new ArrayList<>();
        Font font = mc.font;
        AetherConfig cfg = client.profiles().active();
        addTextPreview(list, font, cfg, "fps", fpsText);
        addTextPreview(list, font, cfg, "ping", pingText);
        addCoordsPreview(list, font, cfg);
        addTextPreview(list, font, cfg, "toggle_sprint", ToggleSprintModule.statusLabel());
        addArmorPreview(list, cfg);
        addPreview(list, cfg, "potions", 110, 42);
        addKeystrokesPreview(list, cfg);
        addTextPreview(list, font, cfg, "telemetry", telemetryText);
        return list;
    }

    private void addTextPreview(List<HudLayoutMath.Rect> list, Font font, AetherConfig cfg, String id, String txt) {
        AetherConfig.ModuleConfig m = cfg.modules.get(id);
        if (m == null || !m.enabled) return;
        int padX = effectivePadX(m);
        int padY = effectivePadY(m);
        addPreview(list, cfg, id, font.width(txt) + padX * 2, font.lineHeight + padY * 2);
    }

    private void addCoordsPreview(List<HudLayoutMath.Rect> list, Font font, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("coords");
        if (m == null || !m.enabled) return;
        int pad = m.padding();
        boolean compact = m.getBoolParam("compact", false);
        boolean showBiome = m.getBoolParam("showBiome", true);
        if (compact) {
            int w = font.width(coordsLine1) + pad * 2;
            int h = font.lineHeight + (showBiome && !biomeText.isEmpty() ? font.lineHeight + 2 : 0) + pad;
            addPreview(list, cfg, "coords", w, h);
        } else {
            int maxW = Math.max(font.width(coordsX), Math.max(font.width(coordsY), font.width(coordsZ)));
            if (showBiome && !biomeText.isEmpty()) maxW = Math.max(maxW, font.width(biomeText));
            int lines = 3 + (showBiome && !biomeText.isEmpty() ? 1 : 0);
            addPreview(list, cfg, "coords", maxW + pad * 2 + 12, lines * (font.lineHeight + 1) + pad);
        }
    }

    private void addArmorPreview(List<HudLayoutMath.Rect> list, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("armor");
        if (m == null || !m.enabled) return;
        boolean horiz = "horizontal".equalsIgnoreCase(m.getParam("orientation", "vertical"));
        int count = m.getBoolParam("showHands", true) ? 6 : 4;
        int pad = m.padding();
        int apad = Math.max(3, pad / 2 + 2);
        if (horiz) addPreview(list, cfg, "armor", count * 20 + apad * 2, 26 + apad * 2);
        else addPreview(list, cfg, "armor", 44 + apad * 2, count * 18 + apad * 2);
    }

    private void addKeystrokesPreview(List<HudLayoutMath.Rect> list, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("keystrokes");
        if (m == null || !m.enabled) return;
        int ks = Math.max(18, Math.min(36, m.getIntParam("keySize", 26)));
        int gap = 3;
        int w = ks * 3 + gap * 2;
        int h = (ks + gap) * 2
                + (m.getBoolParam("showMouse", true) ? 23 : 0)
                + (m.getBoolParam("showSpacebar", true) ? 12 : 0);
        addPreview(list, cfg, "keystrokes", w, h);
    }

    private void addPreview(List<HudLayoutMath.Rect> list, AetherConfig cfg, String id, float baseW, float baseH) {
        AetherConfig.ModuleConfig m = cfg.modules.get(id);
        if (m == null || !m.enabled) return;
        list.add(new HudLayoutMath.Rect(id, m.x, m.y, baseW * m.scale, baseH * m.scale));
    }

    private void refreshSlowCaches(Minecraft mc, AetheriumCompanionClient client, AetherConfig cfg) {
        var ft = client.frameTracker();
        int fps = mc.getFps();

        // FPS cache
        if (isOn(cfg, "fps")) {
            AetherConfig.ModuleConfig fpsCfg = cfg.modules.get("fps");
            boolean showFt = fpsCfg != null && fpsCfg.getBoolParam("showFrametime", false);
            boolean showLow = fpsCfg != null && fpsCfg.getBoolParam("showOnePercentLow", false);
            String style = fpsCfg != null ? fpsCfg.getParam("labelStyle", "modern") : "modern";
            StringBuilder fb = new StringBuilder(32);
            if ("brackets".equalsIgnoreCase(style)) {
                fb.append('[').append(fps).append(" FPS]");
            } else if ("minimal".equalsIgnoreCase(style)) {
                fb.append(fps).append(" fps");
            } else {
                fb.append("FPS ").append(fps);
            }
            if (showFt) fb.append(String.format(" | %.1fms", ft.getAvgFrametimeMs()));
            if (showLow) fb.append(" | 1% ").append(Math.round(ft.getOnePercentLowFps()));
            fpsText = fb.toString();
        }

        // Ping cache (passive client-side read)
        if (isOn(cfg, "ping")) {
            AetherConfig.ModuleConfig pingCfg = cfg.modules.get("ping");
            boolean showIp = pingCfg != null && pingCfg.getBoolParam("showServerIp", false);
            int ping = PingTracker.getCurrentPingMs(mc);
            lastPingValue = ping;
            String srvLabel;
            if (mc.isLocalServer()) {
                srvLabel = "Local";
            } else {
                ServerData sd = mc.getCurrentServer();
                if (sd != null && sd.ip != null && !sd.ip.isBlank()) {
                    srvLabel = sd.ip.length() > 18 ? sd.ip.substring(0, 18) : sd.ip;
                } else {
                    srvLabel = "Server";
                }
            }
            if (ping >= 0) {
                pingText = showIp ? (ping + "ms · " + srvLabel) : (ping + " ms");
            } else {
                pingText = showIp ? ("--ms · " + srvLabel) : "-- ms";
            }
        }

        // Telemetry cache
        if (isOn(cfg, "telemetry")) {
            AetherConfig.ModuleConfig telCfg = cfg.modules.get("telemetry");
            boolean showRam = telCfg == null || telCfg.getBoolParam("showRam", true);
            boolean showUs = telCfg == null || telCfg.getBoolParam("showHudMicros", true);
            Runtime rt = Runtime.getRuntime();
            long usedMb = (rt.totalMemory() - rt.freeMemory()) / (1024L * 1024L);
            long maxMb = rt.maxMemory() / (1024L * 1024L);
            StringBuilder tb = new StringBuilder(32);
            if (showRam) tb.append("RAM ").append(usedMb).append('/').append(maxMb).append("MB");
            if (showRam && showUs) tb.append(" | ");
            if (showUs) tb.append("HUD ").append(ft.getAvgHudExtractMicros()).append("µs");
            int culled = TurboPerformanceEngine.getTotalCulledPerSec();
            if (culled > 0) tb.append(" | Cull ").append(culled);
            telemetryText = tb.isEmpty() ? "Aetherium OK" : tb.toString();
        }

        // Extended caches (strictly gated by enabled state to save CPU)
        if (isOn(cfg, "cps")) {
            long nowNs = System.nanoTime();
            cpsText = client.cps().getLeftCps(nowNs) + " | " + client.cps().getRightCps(nowNs) + " CPS";
        }

        if (mc.player != null) {
            if (isOn(cfg, "speed")) {
                double vx = mc.player.getX() - mc.player.xo;
                double vz = mc.player.getZ() - mc.player.zo;
                speedText = String.format(Locale.ROOT, "%.2f b/s", Math.hypot(vx, vz) * 20.0);
            }
            if (isOn(cfg, "saturation")) {
                var food = mc.player.getFoodData();
                saturationText = String.format(Locale.ROOT, "Food %d · Sat %.1f", food.getFoodLevel(), food.getSaturationLevel());
            }
            if (isOn(cfg, "item_counter")) {
                int totems = 0, gapples = 0, pearls = 0, arrows = 0;
                var inv = mc.player.getInventory();
                for (int i = 0; i < inv.getContainerSize(); i++) {
                    ItemStack st = inv.getItem(i);
                    if (st.isEmpty()) continue;
                    Item it = st.getItem();
                    if (it == Items.TOTEM_OF_UNDYING) totems += st.getCount();
                    else if (it == Items.GOLDEN_APPLE || it == Items.ENCHANTED_GOLDEN_APPLE) gapples += st.getCount();
                    else if (it == Items.ENDER_PEARL) pearls += st.getCount();
                    else if (it == Items.ARROW || it == Items.SPECTRAL_ARROW || it == Items.TIPPED_ARROW) arrows += st.getCount();
                }
                AetherConfig.ModuleConfig ic = cfg.modules.get("item_counter");
                StringBuilder ib = new StringBuilder();
                if (ic == null || ic.getBoolParam("showTotems", true)) ib.append("T:").append(totems).append(' ');
                if (ic == null || ic.getBoolParam("showGapples", true)) ib.append("G:").append(gapples).append(' ');
                if (ic == null || ic.getBoolParam("showPearls", true)) ib.append("P:").append(pearls).append(' ');
                if (ic != null && ic.getBoolParam("showArrows", false)) ib.append("A:").append(arrows);
                itemCounterText = ib.isEmpty() ? "Items: 0" : ib.toString().trim();
            }
        }
        if (isOn(cfg, "day_counter") && mc.level != null) {
            dayText = "Day " + (mc.level.getOverworldClockTime() / 24000L);
        }
        if (isOn(cfg, "clock")) {
            AetherConfig.ModuleConfig clk = cfg.modules.get("clock");
            boolean f24 = clk == null || clk.getBoolParam("format24h", true);
            boolean showSec = clk != null && clk.getBoolParam("showSeconds", false);
            clockText = LocalTime.now().format(f24 ? (showSec ? FMT_24S : FMT_24) : (showSec ? FMT_12S : FMT_12));
        }
        if (isOn(cfg, "playtime")) {
            long playSec = Math.max(0L, (System.currentTimeMillis() - SESSION_START_MS) / 1000L);
            long ph = playSec / 3600L, pm = (playSec / 60L) % 60L, ps = playSec % 60L;
            playtimeText = ph > 0 ? String.format(Locale.ROOT, "%d:%02d:%02d", ph, pm, ps) : String.format(Locale.ROOT, "%02d:%02d", pm, ps);
        }
        if (isOn(cfg, "server_address")) {
            ServerData sd = mc.getCurrentServer();
            serverAddrText = (sd != null && sd.ip != null && !sd.ip.isBlank()) ? sd.ip : "Singleplayer";
        }
        if (isOn(cfg, "pack_display")) {
            try {
                var packs = mc.getResourcePackRepository().getSelectedPacks();
                String lastPack = "Vanilla";
                for (var p : packs) {
                    String title = p.getTitle().getString();
                    if (title != null && !title.isBlank() && !"Default".equalsIgnoreCase(title)) lastPack = title;
                }
                packText = lastPack.length() > 20 ? lastPack.substring(0, 19) + "…" : lastPack;
            } catch (Throwable ignored) {
                packText = "Vanilla";
            }
        }
    }

    private void refreshCoordsIfMoved(Minecraft mc, AetherConfig cfg) {
        if (!isOn(cfg, "coords") || mc.player == null || mc.level == null) return;
        int bx = mc.player.getBlockX();
        int by = mc.player.getBlockY();
        int bz = mc.player.getBlockZ();
        String dir = facingCardinal(mc.player.getYRot());
        if (bx != lastBx || by != lastBy || bz != lastBz || !dir.equals(facingText)) {
            lastBx = bx; lastBy = by; lastBz = bz;
            facingText = dir;
            AetherConfig.ModuleConfig cCfg = cfg.modules.get("coords");
            boolean showFacing = cCfg == null || cCfg.getBoolParam("showFacing", true);
            boolean showBiome = cCfg != null && cCfg.getBoolParam("showBiome", false);
            coordsLine1 = bx + " / " + by + " / " + bz + (showFacing ? (" [" + dir + "]") : "");
            coordsX = "X: " + bx;
            coordsY = "Y: " + by;
            coordsZ = "Z: " + bz;
            if (showBiome) {
                try {
                    var holder = mc.level.getBiome(scratchPos.set(bx, by, bz));
                    String key = holder.unwrapKey().map(k -> k.identifier().getPath()).orElse("unknown");
                    biomeText = key.replace('_', ' ');
                } catch (Throwable ignored) {
                    biomeText = "";
                }
            } else {
                biomeText = "";
            }
        }
    }

    private static String facingCardinal(float yaw) {
        float n = (yaw % 360f + 360f) % 360f;
        if (n < 22.5f || n >= 337.5f) return "S";
        if (n < 67.5f) return "SW";
        if (n < 112.5f) return "W";
        if (n < 157.5f) return "NW";
        if (n < 202.5f) return "N";
        if (n < 247.5f) return "NE";
        if (n < 292.5f) return "E";
        return "SE";
    }

    private static void drawModuleBox(GuiGraphicsExtractor g, AetherTheme theme, AetherConfig.ModuleConfig m, int w, int h) {
        String style = m.bgStyle();
        if ("none".equalsIgnoreCase(style) || !m.showBackground) return;
        int radius = m.cornerRadius();
        int opacityAlpha = Math.round(m.bgOpacity() * 2.55f);
        int bg;
        int border;
        switch (style) {
            case "solid" -> {
                bg = AetherTheme.withAlpha(theme.isLight ? 0xFFF8FAFC : 0xFF0A0C12, Math.max(opacityAlpha, 0xCC));
                border = m.showBorder() ? theme.borderStrong : 0;
            }
            case "outline" -> {
                bg = AetherTheme.withAlpha(theme.surface, Math.min(opacityAlpha / 5, 0x26));
                border = theme.borderStrong;
            }
            case "accent" -> {
                bg = AetherTheme.withAlpha(theme.surface, opacityAlpha);
                border = AetherTheme.withAlpha(theme.accent, 0xCC);
            }
            default -> {
                bg = AetherTheme.withAlpha(theme.surface, opacityAlpha);
                border = m.showBorder() ? theme.borderStrong : 0;
            }
        }
        AetherUiRenderer.drawRoundedBox(g, 0, 0, w, h, radius, bg, border);
        if (("glass".equals(style) || "accent".equals(style)) && w > 12 && opacityAlpha > 30) {
            int inset = Math.max(2, radius / 2);
            if (w - inset > inset) {
                g.fill(inset, 1, w - inset, 2, theme.isLight ? 0x44FFFFFF : 0x16FFFFFF);
            }
        }
    }

    /**
     * Renders a single module centered inside the Inspector Live Preview viewport
     * without mutating the module's saved position or editorRects.
     */
    public void extractSingleModulePreview(
            GuiGraphicsExtractor g,
            Minecraft mc,
            AetheriumCompanionClient client,
            String moduleId,
            int centerX,
            int centerY,
            int maxW,
            int maxH) {
        if (mc == null || moduleId == null) return;
        long nowNs = System.nanoTime();
        AetherConfig cfg = client.profiles().active();
        if (nowNs - lastCacheNs >= 250_000_000L) {
            refreshSlowCaches(mc, client, cfg);
            lastCacheNs = nowNs;
        }
        if (mc.player != null) {
            refreshCoordsIfMoved(mc, cfg);
        }
        AetherConfig.ModuleConfig live = cfg.modules.get(moduleId);
        if (live == null) return;

        AetherTheme theme = client.activeTheme();
        Font font = com.aetherium.companion.platform.render.AetheriumFontManager.hudFont(mc);
        if (font == null) font = mc.font;

        int[] size = measurePreviewSize(mc, font, live, moduleId);
        int baseW = Math.max(12, size[0]);
        int baseH = Math.max(12, size[1]);

        float fitScale = Math.min(live.scale, Math.min((float) Math.max(16, maxW) / baseW, (float) Math.max(16, maxH) / baseH));
        fitScale = Math.max(0.45f, fitScale);

        Matrix3x2fStack pose = g.pose();
        pose.pushMatrix();
        pose.translate(Math.round(centerX - baseW * fitScale * 0.5f), Math.round(centerY - baseH * fitScale * 0.5f));
        if (Math.abs(fitScale - 1f) > 0.005f) {
            pose.scale(fitScale, fitScale);
        }

        try {
            switch (moduleId) {
                case "fps" -> renderTextPreviewBody(g, font, theme, live, fpsText, 0);
                case "ping" -> {
                    int override = 0;
                    if (live.getBoolParam("colorCodePing", true) && lastPingValue >= 0) {
                        override = lastPingValue < 60 ? theme.success : (lastPingValue < 140 ? theme.warning : theme.danger);
                    }
                    renderTextPreviewBody(g, font, theme, live, pingText, override);
                }
                case "coords" -> renderCoordsPreviewBody(g, font, theme, live);
                case "toggle_sprint" -> renderTextPreviewBody(g, font, theme, live, ToggleSprintModule.statusLabel(), 0);
                case "armor" -> renderArmorPreviewBody(g, mc, font, theme, live);
                case "potions" -> renderPotionsPreviewBody(g, mc, font, theme, live);
                case "keystrokes" -> renderKeystrokesPreviewBody(g, mc, font, theme, live, nowNs);
                case "telemetry" -> renderTextPreviewBody(g, font, theme, live, telemetryText, 0);
                case "cps" -> renderTextPreviewBody(g, font, theme, live, cpsText, 0);
                case "direction" -> {
                    int w = Math.max(110, Math.min(240, live.getIntParam("width", 160)));
                    boolean showDeg = live.getBoolParam("showDegrees", true);
                    int h = showDeg ? 24 : 16;
                    drawModuleBox(g, theme, live, w, h);
                    drawDirectionBody(g, font, theme, live, mc.player != null ? mc.player.getYRot() : 180f, w, h, showDeg);
                }
                case "reach" -> renderTextPreviewBody(g, font, theme, live, "2.84 blocks", 0);
                case "combo" -> renderTextPreviewBody(g, font, theme, live, "4 Combo", theme.accent);
                case "speed" -> renderTextPreviewBody(g, font, theme, live, speedText, 0);
                case "item_counter" -> renderTextPreviewBody(g, font, theme, live, itemCounterText, 0);
                case "day_counter" -> renderTextPreviewBody(g, font, theme, live, dayText, 0);
                case "clock" -> renderTextPreviewBody(g, font, theme, live, clockText, 0);
                case "playtime" -> renderTextPreviewBody(g, font, theme, live, playtimeText, 0);
                case "stopwatch" -> renderTextPreviewBody(g, font, theme, live, StopwatchModule.formatElapsed(), 0);
                case "server_address" -> renderTextPreviewBody(g, font, theme, live, serverAddrText, 0);
                case "saturation" -> renderTextPreviewBody(g, font, theme, live, saturationText, 0);
                case "pack_display" -> renderTextPreviewBody(g, font, theme, live, packText, 0);
                case "waypoints" -> renderTextPreviewBody(g, font, theme, live, "↑ Home · 142m", 0);
                case "crosshair" -> drawCustomCrosshair(g, theme, cfg, 24, 24);
                default -> renderTextPreviewBody(g, font, theme, live, moduleId, 0);
            }
        } finally {
            pose.popMatrix();
        }
    }

    private int[] measurePreviewSize(Minecraft mc, Font font, AetherConfig.ModuleConfig m, String id) {
        int pad = m.padding();
        int padY = Math.max(2, pad / 2 + 1);
        return switch (id) {
            case "fps" -> new int[]{font.width(fpsText) + pad * 2, font.lineHeight + padY * 2};
            case "ping" -> new int[]{font.width(pingText) + pad * 2, font.lineHeight + padY * 2};
            case "toggle_sprint" -> {
                String lbl = ToggleSprintModule.statusLabel();
                yield new int[]{font.width(lbl) + pad * 2, font.lineHeight + padY * 2};
            }
            case "telemetry" -> new int[]{font.width(telemetryText) + pad * 2, font.lineHeight + padY * 2};
            case "cps" -> new int[]{font.width(cpsText) + pad * 2, font.lineHeight + padY * 2};
            case "direction" -> new int[]{Math.max(110, Math.min(240, m.getIntParam("width", 160))), m.getBoolParam("showDegrees", true) ? 24 : 16};
            case "reach" -> new int[]{font.width("2.84 blocks") + pad * 2, font.lineHeight + padY * 2};
            case "combo" -> new int[]{font.width("4 Combo") + pad * 2, font.lineHeight + padY * 2};
            case "speed" -> new int[]{font.width(speedText) + pad * 2, font.lineHeight + padY * 2};
            case "item_counter" -> new int[]{font.width(itemCounterText) + pad * 2, font.lineHeight + padY * 2};
            case "day_counter" -> new int[]{font.width(dayText) + pad * 2, font.lineHeight + padY * 2};
            case "clock" -> new int[]{font.width(clockText) + pad * 2, font.lineHeight + padY * 2};
            case "playtime" -> new int[]{font.width(playtimeText) + pad * 2, font.lineHeight + padY * 2};
            case "stopwatch" -> new int[]{font.width(StopwatchModule.formatElapsed()) + pad * 2, font.lineHeight + padY * 2};
            case "server_address" -> new int[]{font.width(serverAddrText) + pad * 2, font.lineHeight + padY * 2};
            case "saturation" -> new int[]{font.width(saturationText) + pad * 2, font.lineHeight + padY * 2};
            case "pack_display" -> new int[]{font.width(packText) + pad * 2, font.lineHeight + padY * 2};
            case "waypoints" -> new int[]{font.width("↑ Home · 142m") + pad * 2, font.lineHeight + padY * 2};
            case "crosshair" -> new int[]{48, 48};
            case "coords" -> {
                boolean compact = m.getBoolParam("compact", false);
                boolean showBiome = m.getBoolParam("showBiome", true) && !biomeText.isEmpty();
                boolean showFacing = m.getBoolParam("showFacing", true);
                if (compact) {
                    int w = Math.max(font.width(coordsLine1), showBiome ? font.width(biomeText) : 0) + pad * 2;
                    int h = font.lineHeight + (showBiome ? font.lineHeight + 2 : 0) + padY * 2;
                    yield new int[]{w, h};
                }
                int maxW = Math.max(font.width(coordsX), Math.max(font.width(coordsY), font.width(coordsZ)));
                if (showBiome) maxW = Math.max(maxW, font.width(biomeText));
                int extraFacing = showFacing ? (font.width(facingText) + 8) : 0;
                int lineH = font.lineHeight + 2;
                yield new int[]{maxW + extraFacing + pad * 2, (showBiome ? 4 : 3) * lineH + padY * 2 - 2};
            }
            case "armor" -> {
                boolean horiz = "horizontal".equalsIgnoreCase(m.getParam("orientation", "vertical"));
                int apad = Math.max(3, pad / 2 + 2);
                int count = countArmorPreviewSlots(mc, m);
                int maxLbl = "bar".equalsIgnoreCase(m.getParam("durabilityMode", "number")) ? 36 : font.width("999");
                yield horiz ? new int[]{count * 20 + apad * 2, 26 + apad * 2} : new int[]{16 + 4 + maxLbl + apad * 2, count * 18 + apad * 2};
            }
            case "potions" -> {
                List<String> lines = buildPotionPreviewLines(mc, m);
                boolean compact = m.getBoolParam("compact", false);
                int lineH = font.lineHeight + (compact ? 1 : 3);
                int maxW = 0;
                for (String s : lines) maxW = Math.max(maxW, font.width(s));
                yield new int[]{maxW + pad * 2, lines.size() * lineH + padY * 2};
            }
            case "keystrokes" -> {
                int ks = Math.max(18, Math.min(36, m.getIntParam("keySize", 26)));
                int gap = 3;
                boolean showMouse = m.getBoolParam("showMouse", true);
                boolean showCps = m.getBoolParam("showCps", true);
                boolean showSpace = m.getBoolParam("showSpacebar", true);
                int h = (ks + gap) * 2 + (showMouse ? (showCps ? 23 : 19) : 0) + (showSpace ? 12 : 0);
                yield new int[]{ks * 3 + gap * 2, h};
            }
            default -> new int[]{80, 20};
        };
    }

    private void renderTextPreviewBody(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig.ModuleConfig m, String text, int colorOverride) {
        int padX = m.padding();
        int padY = Math.max(2, padX / 2 + 1);
        int w = font.width(text) + padX * 2;
        int h = font.lineHeight + padY * 2;
        drawModuleBox(g, theme, m, w, h);
        int baseColor = colorOverride != 0 ? colorOverride : m.resolveTextColor(0xFFFFFFFF);
        int color = m.chromaText ? AetherUiRenderer.chromaColor() : baseColor;
        boolean noBg = !m.showBackground || "none".equalsIgnoreCase(m.bgStyle());
        String align = m.textAlign();
        int tx = alignedX(align, padX, w, font.width(text));
        g.text(font, text, tx, padY, color, m.textShadow() && (noBg || !theme.isLight));
    }

    private void renderCoordsPreviewBody(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig.ModuleConfig m) {
        int pad = m.padding();
        int padY = Math.max(2, pad / 2 + 1);
        boolean compact = m.getBoolParam("compact", false);
        boolean showBiome = m.getBoolParam("showBiome", true) && !biomeText.isEmpty();
        boolean showFacing = m.getBoolParam("showFacing", true);
        boolean colorXyz = m.getBoolParam("colorCodeXyz", false);
        boolean shadow = m.textShadow() && !theme.isLight;
        int textColor = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(theme.textPrimary);
        if (compact) {
            int w = Math.max(font.width(coordsLine1), showBiome ? font.width(biomeText) : 0) + pad * 2;
            int h = font.lineHeight + (showBiome ? font.lineHeight + 2 : 0) + padY * 2;
            drawModuleBox(g, theme, m, w, h);
            g.text(font, coordsLine1, pad, padY, textColor, shadow);
            if (showBiome) g.text(font, biomeText, pad, padY + font.lineHeight + 2, theme.accent, shadow);
        } else {
            int maxW = Math.max(font.width(coordsX), Math.max(font.width(coordsY), font.width(coordsZ)));
            if (showBiome) maxW = Math.max(maxW, font.width(biomeText));
            int extraFacing = showFacing ? (font.width(facingText) + 8) : 0;
            int w = maxW + extraFacing + pad * 2;
            int lineH = font.lineHeight + 2;
            int h = (showBiome ? 4 : 3) * lineH + padY * 2 - 2;
            drawModuleBox(g, theme, m, w, h);
            g.text(font, coordsX, pad, padY, colorXyz ? 0xFFF87171 : textColor, shadow);
            g.text(font, coordsY, pad, padY + lineH, colorXyz ? 0xFF4ADE80 : textColor, shadow);
            g.text(font, coordsZ, pad, padY + lineH * 2, colorXyz ? 0xFF60A5FA : textColor, shadow);
            if (showFacing) g.text(font, facingText, w - pad - font.width(facingText), padY + lineH, theme.accent, shadow);
            if (showBiome) g.text(font, biomeText, pad, padY + lineH * 3, theme.accent, shadow);
        }
    }

    private int countArmorPreviewSlots(Minecraft mc, AetherConfig.ModuleConfig m) {
        if (mc.player != null) {
            EquipmentSlot[] slots = m.getBoolParam("showHands", true) ? ARMOR_AND_HAND_SLOTS : ARMOR_ONLY_SLOTS;
            int drawn = 0;
            for (EquipmentSlot s : slots) if (!mc.player.getItemBySlot(s).isEmpty()) drawn++;
            if (drawn > 0) return drawn;
        }
        return 4;
    }

    private void renderArmorPreviewBody(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig.ModuleConfig m) {
        boolean horiz = "horizontal".equalsIgnoreCase(m.getParam("orientation", "vertical"));
        String durMode = m.getParam("durabilityMode", "number");
        int pad = Math.max(3, m.padding() / 2 + 2);
        boolean shadow = m.textShadow() && !theme.isLight;

        List<ItemStack> stacks = new ArrayList<>();
        if (mc.player != null) {
            EquipmentSlot[] slots = m.getBoolParam("showHands", true) ? ARMOR_AND_HAND_SLOTS : ARMOR_ONLY_SLOTS;
            for (EquipmentSlot s : slots) {
                ItemStack st = mc.player.getItemBySlot(s);
                if (!st.isEmpty()) stacks.add(st);
            }
        }
        boolean isSample = stacks.isEmpty();
        if (isSample && mc.level != null) {
            try {
                stacks.add(new ItemStack(Items.DIAMOND_HELMET));
                stacks.add(new ItemStack(Items.DIAMOND_CHESTPLATE));
                stacks.add(new ItemStack(Items.DIAMOND_LEGGINGS));
                stacks.add(new ItemStack(Items.DIAMOND_BOOTS));
            } catch (RuntimeException ignored) {
                stacks.clear();
            }
        }

        // TitleScreen / unbound components fallback: draw crisp vector armor icons without constructing ItemStack
        if (stacks.isEmpty()) {
            int[] sampleRem = {363, 528, 495, 429};
            float[] samplePct = {0.92f, 0.88f, 0.94f, 0.90f};
            int drawn = 4;
            int w = horiz ? (drawn * 22 + pad * 2) : (78 + pad);
            int h = horiz ? (28 + pad * 2) : (drawn * 18 + pad * 2);
            drawModuleBox(g, theme, m, w, h);
            for (int i = 0; i < drawn; i++) {
                int ix = horiz ? (pad + i * 22 + 2) : pad;
                int iy = horiz ? pad : (pad + i * 18);
                drawSampleArmorPiece(g, ix, iy, i);
                float pct = samplePct[i];
                int color = pct > 0.5f ? theme.success : (pct > 0.2f ? theme.warning : theme.danger);
                if ("bar".equalsIgnoreCase(durMode)) {
                    int bx = horiz ? ix : (ix + 20);
                    int by = horiz ? (iy + 18) : (iy + 6);
                    int bw = horiz ? 16 : 44;
                    g.fill(bx, by, bx + bw, by + 4, 0x88000000);
                    g.fill(bx, by, bx + Math.max(1, Math.round(bw * pct)), by + 4, color);
                } else {
                    String info = "percent".equalsIgnoreCase(durMode) ? (Math.round(pct * 100f) + "%") : String.valueOf(sampleRem[i]);
                    if (horiz) g.text(font, info, ix + 8 - font.width(info) / 2, iy + 17, color, shadow);
                    else g.text(font, info, ix + 20, iy + 4, color, shadow);
                }
            }
            return;
        }

        int drawn = stacks.size();
        int maxLabelW = 0;
        if (drawn > 0) {
            for (ItemStack st : stacks) {
                if (st.isDamageableItem()) {
                    if ("bar".equalsIgnoreCase(durMode)) {
                        maxLabelW = Math.max(maxLabelW, 36);
                    } else {
                        int max = st.getMaxDamage();
                        int rem = isSample ? Math.round(max * 0.92f) : Math.max(0, max - st.getDamageValue());
                        float pct = max > 0 ? (float) rem / max : 1f;
                        String info = "percent".equalsIgnoreCase(durMode) ? (Math.round(pct * 100f) + "%") : String.valueOf(rem);
                        maxLabelW = Math.max(maxLabelW, font.width(info));
                    }
                } else {
                    maxLabelW = Math.max(maxLabelW, font.width("x" + st.getCount()));
                }
            }
        }
        String align = m.textAlign();
        int w = horiz ? (drawn * 20 + pad * 2) : (16 + (maxLabelW > 0 ? 4 + maxLabelW : 0) + pad * 2);
        int h = horiz ? (26 + pad * 2) : (drawn * 18 + pad * 2);
        drawModuleBox(g, theme, m, w, h);

        for (int i = 0; i < drawn; i++) {
            ItemStack stack = stacks.get(i);
            int ix = horiz ? (pad + i * 20 + 2) : ("right".equals(align) ? (w - pad - 16) : pad);
            int iy = horiz ? pad : (pad + i * 18);
            g.item(stack, ix, iy);

            if (stack.isDamageableItem()) {
                int max = stack.getMaxDamage();
                int rem = isSample ? Math.round(max * 0.92f) : Math.max(0, max - stack.getDamageValue());
                float pct = max > 0 ? (float) rem / max : 1f;
                int color = pct > 0.25f ? 0xFFFFFFFF : 0xFFCBD5E1;
                if ("bar".equalsIgnoreCase(durMode)) {
                    int bx = horiz ? ix : ("right".equals(align) ? (ix - 4 - 36) : (ix + 20));
                    int by = horiz ? (iy + 17) : (iy + 6);
                    int bw = horiz ? 16 : 36;
                    g.fill(bx, by, bx + bw, by + 4, 0x88000000);
                    g.fill(bx, by, bx + Math.max(1, Math.round(bw * pct)), by + 4, color);
                } else {
                    String info = "percent".equalsIgnoreCase(durMode) ? (Math.round(pct * 100f) + "%") : String.valueOf(rem);
                    if (horiz) g.text(font, info, ix + 8 - font.width(info) / 2, iy + 17, color, shadow);
                    else {
                        int tx = "right".equals(align) ? (ix - 4 - font.width(info)) : (ix + 20);
                        g.text(font, info, tx, iy + 4, color, shadow);
                    }
                }
            } else {
                String cnt = "x" + stack.getCount();
                if (horiz) g.text(font, cnt, ix + 8 - font.width(cnt) / 2, iy + 17, theme.textPrimary, shadow);
                else {
                    int tx = "right".equals(align) ? (ix - 4 - font.width(cnt)) : (ix + 20);
                    g.text(font, cnt, tx, iy + 4, theme.textPrimary, shadow);
                }
            }
        }
    }

    private static void drawSampleArmorPiece(GuiGraphicsExtractor g, int x, int y, int slot) {
        int base = 0xFF38BDF8;
        int hi = 0xFF7DD3FC;
        int sh = 0xFF0284C7;
        switch (slot) {
            case 0 -> { // Helmet
                g.fill(x + 3, y + 2, x + 13, y + 4, hi);
                g.fill(x + 2, y + 4, x + 14, y + 10, base);
                g.fill(x + 2, y + 10, x + 5, y + 12, sh);
                g.fill(x + 11, y + 10, x + 14, y + 12, sh);
            }
            case 1 -> { // Chestplate
                g.fill(x + 2, y + 2, x + 6, y + 5, hi);
                g.fill(x + 10, y + 2, x + 14, y + 5, hi);
                g.fill(x + 2, y + 5, x + 14, y + 8, base);
                g.fill(x + 4, y + 8, x + 12, y + 13, base);
                g.fill(x + 4, y + 12, x + 12, y + 14, sh);
            }
            case 2 -> { // Leggings
                g.fill(x + 3, y + 2, x + 13, y + 6, hi);
                g.fill(x + 3, y + 6, x + 7, y + 14, base);
                g.fill(x + 9, y + 6, x + 13, y + 14, base);
                g.fill(x + 3, y + 12, x + 7, y + 14, sh);
                g.fill(x + 9, y + 12, x + 13, y + 14, sh);
            }
            default -> { // Boots
                g.fill(x + 2, y + 6, x + 7, y + 13, base);
                g.fill(x + 9, y + 6, x + 14, y + 13, base);
                g.fill(x + 1, y + 11, x + 7, y + 14, sh);
                g.fill(x + 9, y + 11, x + 15, y + 14, sh);
                g.fill(x + 2, y + 6, x + 7, y + 8, hi);
                g.fill(x + 9, y + 6, x + 14, y + 8, hi);
            }
        }
    }

    private List<String> buildPotionPreviewLines(Minecraft mc, AetherConfig.ModuleConfig m) {
        boolean compact = m.getBoolParam("compact", false);
        boolean showAmp = m.getBoolParam("showAmplifier", true);
        List<String> lines = new ArrayList<>();
        if (mc.player != null && !mc.player.getActiveEffects().isEmpty()) {
            for (MobEffectInstance eff : mc.player.getActiveEffects()) {
                String name = eff.getEffect().value().getDisplayName().getString();
                if (compact && name.length() > 10) name = name.substring(0, 10) + "…";
                int amp = eff.getAmplifier();
                int secs = Math.max(0, eff.getDuration() / 20);
                String time = eff.isInfiniteDuration() ? "∞" : String.format("%d:%02d", secs / 60, secs % 60);
                lines.add(name + (showAmp && amp > 0 ? " " + (amp + 1) : "") + "  " + time);
            }
        } else {
            lines.add((compact ? "Speed" : "Speed") + (showAmp ? " 2" : "") + "  1:45");
            lines.add((compact ? "Strength" : "Strength") + "  2:10");
        }
        return lines;
    }

    private void renderPotionsPreviewBody(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig.ModuleConfig m) {
        List<String> lines = buildPotionPreviewLines(mc, m);
        boolean compact = m.getBoolParam("compact", false);
        int pad = m.padding();
        int padY = Math.max(2, pad / 2 + 1);
        int lineH = font.lineHeight + (compact ? 1 : 3);
        int maxW = 60;
        for (String line : lines) maxW = Math.max(maxW, font.width(line));
        int w = maxW + pad * 2;
        int h = lines.size() * lineH + padY * 2;
        drawModuleBox(g, theme, m, w, h);
        int color = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(theme.textPrimary);
        int cy = padY;
        for (String line : lines) {
            g.text(font, line, pad, cy, color, m.textShadow() && !theme.isLight);
            cy += lineH;
        }
    }

    private void renderKeystrokesPreviewBody(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig.ModuleConfig m, long nowNs) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        int lCps = client != null ? client.cps().getLeftCps(nowNs) : 0;
        int rCps = client != null ? client.cps().getRightCps(nowNs) : 0;
        int ks = Math.max(18, Math.min(36, m.getIntParam("keySize", 26)));
        int gap = 3;
        boolean showMouse = m.getBoolParam("showMouse", true);
        boolean showCps = m.getBoolParam("showCps", true);
        boolean showSpace = m.getBoolParam("showSpacebar", true);
        boolean pulseW = mc.options.keyUp.isDown() || ((System.currentTimeMillis() / 900L) % 2L == 0L);

        drawKey(g, font, theme, m, ks + gap, 0, ks, ks, "W", pulseW, null);
        drawKey(g, font, theme, m, 0, ks + gap, ks, ks, "A", mc.options.keyLeft.isDown(), null);
        drawKey(g, font, theme, m, ks + gap, ks + gap, ks, ks, "S", mc.options.keyDown.isDown(), null);
        drawKey(g, font, theme, m, (ks + gap) * 2, ks + gap, ks, ks, "D", mc.options.keyRight.isDown(), null);

        int cy = (ks + gap) * 2;
        if (showMouse) {
            int mbW = (ks * 3 + gap * 2 - gap) / 2;
            drawKey(g, font, theme, m, 0, cy, mbW, showCps ? 20 : 16, "LMB", mc.options.keyAttack.isDown(), showCps ? (lCps + " CPS") : null);
            drawKey(g, font, theme, m, mbW + gap, cy, mbW, showCps ? 20 : 16, "RMB", mc.options.keyUse.isDown(), showCps ? (rCps + " CPS") : null);
            cy += (showCps ? 23 : 19);
        }
        if (showSpace) {
            drawKey(g, font, theme, m, 0, cy, ks * 3 + gap * 2, 12, "───", mc.options.keyJump.isDown(), null);
        }
    }

    private void drawTextModule(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig cfg, String id, String text, int colorOverride) {
        AetherConfig.ModuleConfig m = cfg.modules.get(id);
        if (m == null || !m.enabled) return;
        int padX = effectivePadX(m);
        int padY = effectivePadY(m);
        int w = font.width(text) + padX * 2;
        int h = font.lineHeight + padY * 2;
        pushModuleTransform(g, m);
        drawModuleBox(g, theme, m, w, h);
        int baseColor = colorOverride != 0 ? colorOverride : m.resolveTextColor(0xFFFFFFFF);
        int color = m.chromaText ? AetherUiRenderer.chromaColor() : baseColor;
        boolean noBg = !m.showBackground || "none".equalsIgnoreCase(m.bgStyle());
        String align = m.textAlign();
        int tx = alignedX(align, padX, w, font.width(text));
        g.text(font, text, tx, padY, color, m.textShadow() && (noBg || !theme.isLight));
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect(id, m.x, m.y, w * m.scale, h * m.scale));
    }

    private void drawCoordsModule(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("coords");
        if (m == null || !m.enabled) return;
        int pad = effectivePadX(m);
        int padY = effectivePadY(m);
        boolean compact = m.getBoolParam("compact", false);
        boolean showBiome = m.getBoolParam("showBiome", true) && !biomeText.isEmpty();
        boolean showFacing = m.getBoolParam("showFacing", true);
        boolean colorXyz = m.getBoolParam("colorCodeXyz", false);
        boolean shadow = useShadow(theme, m);
        int textColor = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(0xFFFFFFFF);

        pushModuleTransform(g, m);
        if (compact) {
            int w = Math.max(font.width(coordsLine1), showBiome ? font.width(biomeText) : 0) + pad * 2;
            int h = font.lineHeight + (showBiome ? font.lineHeight + 2 : 0) + padY * 2;
            drawModuleBox(g, theme, m, w, h);
            g.text(font, coordsLine1, pad, padY, textColor, shadow);
            if (showBiome) {
                g.text(font, biomeText, pad, padY + font.lineHeight + 2, 0xFFCBD5E1, shadow);
            }
            g.pose().popMatrix();
            editorRects.add(new HudLayoutMath.Rect("coords", m.x, m.y, w * m.scale, h * m.scale));
        } else {
            int maxW = Math.max(font.width(coordsX), Math.max(font.width(coordsY), font.width(coordsZ)));
            if (showBiome) maxW = Math.max(maxW, font.width(biomeText));
            int extraFacing = showFacing ? (font.width(facingText) + 8) : 0;
            int w = maxW + extraFacing + pad * 2;
            int lineH = font.lineHeight + 2;
            int h = (showBiome ? 4 : 3) * lineH + padY * 2 - 2;
            drawModuleBox(g, theme, m, w, h);
            g.text(font, coordsX, pad, padY, colorXyz ? 0xFFF87171 : textColor, shadow);
            g.text(font, coordsY, pad, padY + lineH, colorXyz ? 0xFF4ADE80 : textColor, shadow);
            g.text(font, coordsZ, pad, padY + lineH * 2, colorXyz ? 0xFF60A5FA : textColor, shadow);
            if (showFacing) {
                g.text(font, facingText, w - pad - font.width(facingText), padY + lineH, 0xFFCBD5E1, shadow);
            }
            if (showBiome) {
                g.text(font, biomeText, pad, padY + lineH * 3, 0xFFCBD5E1, shadow);
            }
            g.pose().popMatrix();
            editorRects.add(new HudLayoutMath.Rect("coords", m.x, m.y, w * m.scale, h * m.scale));
        }
    }

    private void drawToggleSprintModule(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("toggle_sprint");
        if (m == null || !m.enabled || !m.getBoolParam("showHud", true)) return;
        drawTextModule(g, font, theme, cfg, "toggle_sprint", ToggleSprintModule.statusLabel(), 0);
    }

    private void drawArmorModule(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("armor");
        if (m == null || !m.enabled || mc.player == null) return;
        EquipmentSlot[] slots = m.getBoolParam("showHands", true) ? ARMOR_AND_HAND_SLOTS : ARMOR_ONLY_SLOTS;
        boolean horiz = "horizontal".equalsIgnoreCase(m.getParam("orientation", "vertical"));
        String durMode = m.getParam("durabilityMode", "number");
        int pad = Math.max(3, m.padding() / 2 + 2);
        boolean shadow = m.textShadow() && !theme.isLight;

        int drawn = 0;
        int maxLabelW = 0;
        for (EquipmentSlot slot : slots) {
            ItemStack st = mc.player.getItemBySlot(slot);
            if (st.isEmpty()) continue;
            drawn++;
            if (st.isDamageableItem()) {
                if ("bar".equalsIgnoreCase(durMode)) {
                    maxLabelW = Math.max(maxLabelW, 36);
                } else {
                    int max = st.getMaxDamage();
                    int rem = Math.max(0, max - st.getDamageValue());
                    float pct = max > 0 ? (float) rem / max : 1f;
                    String info = "percent".equalsIgnoreCase(durMode) ? (Math.round(pct * 100f) + "%") : String.valueOf(rem);
                    maxLabelW = Math.max(maxLabelW, font.width(info));
                }
            } else {
                maxLabelW = Math.max(maxLabelW, font.width("x" + st.getCount()));
            }
        }
        if (drawn == 0) return;

        String align = m.textAlign();
        int w = horiz ? (drawn * 20 + pad * 2) : (16 + (maxLabelW > 0 ? 4 + maxLabelW : 0) + pad * 2);
        int h = horiz ? (26 + pad * 2) : (drawn * 18 + pad * 2);
        pushModuleTransform(g, m);
        drawModuleBox(g, theme, m, w, h);

        int i = 0;
        for (EquipmentSlot slot : slots) {
            ItemStack stack = mc.player.getItemBySlot(slot);
            if (stack.isEmpty()) continue;
            int ix = horiz ? (pad + i * 20 + 2) : ("right".equals(align) ? (w - pad - 16) : pad);
            int iy = horiz ? pad : (pad + i * 18);
            g.item(stack, ix, iy);

            if (stack.isDamageableItem()) {
                int max = stack.getMaxDamage();
                int rem = Math.max(0, max - stack.getDamageValue());
                float pct = max > 0 ? (float) rem / max : 1f;
                int color = pct > 0.25f ? 0xFFFFFFFF : 0xFFCBD5E1;
                if ("bar".equalsIgnoreCase(durMode)) {
                    int bx = horiz ? ix : ("right".equals(align) ? (ix - 4 - 36) : (ix + 20));
                    int by = horiz ? (iy + 17) : (iy + 6);
                    int bw = horiz ? 16 : 36;
                    g.fill(bx, by, bx + bw, by + 4, 0x88000000);
                    g.fill(bx, by, bx + Math.max(1, Math.round(bw * pct)), by + 4, color);
                } else {
                    String info = "percent".equalsIgnoreCase(durMode) ? (Math.round(pct * 100f) + "%") : String.valueOf(rem);
                    if (horiz) {
                        g.text(font, info, ix + 8 - font.width(info) / 2, iy + 17, color, shadow);
                    } else {
                        int tx = "right".equals(align) ? (ix - 4 - font.width(info)) : (ix + 20);
                        g.text(font, info, tx, iy + 4, color, shadow);
                    }
                }
            } else {
                String cnt = "x" + stack.getCount();
                if (horiz) {
                    g.text(font, cnt, ix + 8 - font.width(cnt) / 2, iy + 17, theme.textPrimary, shadow);
                } else {
                    int tx = "right".equals(align) ? (ix - 4 - font.width(cnt)) : (ix + 20);
                    g.text(font, cnt, tx, iy + 4, theme.textPrimary, shadow);
                }
            }
            i++;
        }
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect("armor", m.x, m.y, w * m.scale, h * m.scale));
    }

    private void drawPotionsModule(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig cfg) {
        AetherConfig.ModuleConfig m = cfg.modules.get("potions");
        if (m == null || !m.enabled || mc.player == null) return;
        Collection<MobEffectInstance> effects = mc.player.getActiveEffects();
        if (effects.isEmpty()) return;

        boolean compact = m.getBoolParam("compact", false);
        boolean showAmp = m.getBoolParam("showAmplifier", true);
        int pad = m.padding();
        int padY = Math.max(2, pad / 2 + 1);
        int lineH = font.lineHeight + (compact ? 1 : 3);
        int maxW = 0;
        List<String> lines = new ArrayList<>();
        for (MobEffectInstance eff : effects) {
            String name = eff.getEffect().value().getDisplayName().getString();
            if (compact && name.length() > 10) name = name.substring(0, 10) + "…";
            int amp = eff.getAmplifier();
            int secs = Math.max(0, eff.getDuration() / 20);
            String time = eff.isInfiniteDuration() ? "∞" : String.format("%d:%02d", secs / 60, secs % 60);
            String line = name + (showAmp && amp > 0 ? " " + (amp + 1) : "") + "  " + time;
            lines.add(line);
            int lw = font.width(line);
            if (lw > maxW) maxW = lw;
        }
        int w = maxW + pad * 2;
        int h = lines.size() * lineH + padY * 2;
        pushModuleTransform(g, m);
        drawModuleBox(g, theme, m, w, h);
        int color = m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(theme.textPrimary);
        String align = m.textAlign();
        int cy = padY;
        for (String line : lines) {
            g.text(font, line, alignedX(align, pad, w, font.width(line)), cy, color, m.textShadow() && !theme.isLight);
            cy += lineH;
        }
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect("potions", m.x, m.y, w * m.scale, h * m.scale));
    }

    private void drawKeystrokesModule(GuiGraphicsExtractor g, Minecraft mc, Font font, AetherTheme theme, AetherConfig cfg, long nowNs) {
        AetherConfig.ModuleConfig m = cfg.modules.get("keystrokes");
        if (m == null || !m.enabled) return;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        int lCps = client != null ? client.cps().getLeftCps(nowNs) : 0;
        int rCps = client != null ? client.cps().getRightCps(nowNs) : 0;

        int ks = Math.max(18, Math.min(36, m.getIntParam("keySize", 26)));
        int gap = 3;
        boolean showMouse = m.getBoolParam("showMouse", true);
        boolean showCps = m.getBoolParam("showCps", true);
        boolean showSpace = m.getBoolParam("showSpacebar", true);

        pushModuleTransform(g, m);
        drawKey(g, font, theme, m, ks + gap, 0, ks, ks, "W", mc.options.keyUp.isDown(), null);
        drawKey(g, font, theme, m, 0, ks + gap, ks, ks, "A", mc.options.keyLeft.isDown(), null);
        drawKey(g, font, theme, m, ks + gap, ks + gap, ks, ks, "S", mc.options.keyDown.isDown(), null);
        drawKey(g, font, theme, m, (ks + gap) * 2, ks + gap, ks, ks, "D", mc.options.keyRight.isDown(), null);

        int cy = (ks + gap) * 2;
        if (showMouse) {
            int mbW = (ks * 3 + gap * 2 - gap) / 2;
            drawKey(g, font, theme, m, 0, cy, mbW, showCps ? 20 : 16, "LMB", mc.options.keyAttack.isDown(), showCps ? (lCps + " CPS") : null);
            drawKey(g, font, theme, m, mbW + gap, cy, mbW, showCps ? 20 : 16, "RMB", mc.options.keyUse.isDown(), showCps ? (rCps + " CPS") : null);
            cy += (showCps ? 23 : 19);
        }
        if (showSpace) {
            drawKey(g, font, theme, m, 0, cy, ks * 3 + gap * 2, 12, "───", mc.options.keyJump.isDown(), null);
            cy += 12;
        }
        g.pose().popMatrix();
        editorRects.add(new HudLayoutMath.Rect("keystrokes", m.x, m.y, (ks * 3 + gap * 2) * m.scale, cy * m.scale));
    }

    private void drawKey(GuiGraphicsExtractor g, Font font, AetherTheme theme, AetherConfig.ModuleConfig m,
                         int x, int y, int w, int h, String label, boolean down, String sub) {
        String style = m.bgStyle();
        boolean hasBg = m.showBackground && !"none".equalsIgnoreCase(style);
        int opacityAlpha = Math.round(m.bgOpacity() * 2.55f);
        int bg;
        int border;
        if (down) {
            bg = theme.accent;
            border = theme.accent;
        } else if (!hasBg) {
            bg = 0;
            border = 0;
        } else if ("solid".equals(style)) {
            bg = AetherTheme.withAlpha(theme.isLight ? 0xFFF8FAFC : 0xFF0A0C12, Math.max(opacityAlpha, 0xCC));
            border = m.showBorder() ? theme.borderStrong : 0;
        } else if ("outline".equals(style)) {
            bg = AetherTheme.withAlpha(theme.surface, Math.min(opacityAlpha / 5, 0x26));
            border = theme.borderStrong;
        } else if ("accent".equals(style)) {
            bg = AetherTheme.withAlpha(theme.surface, opacityAlpha);
            border = AetherTheme.withAlpha(theme.accent, 0xCC);
        } else {
            bg = AetherTheme.withAlpha(theme.surface, opacityAlpha);
            border = m.showBorder() ? theme.borderStrong : 0;
        }
        int fg = down ? theme.accentContrast : (m.chromaText ? AetherUiRenderer.chromaColor() : m.resolveTextColor(theme.textPrimary));
        if ((bg >>> 24) > 0 || (border >>> 24) > 0) {
            AetherUiRenderer.drawSharpBox(g, x, y, w, h, bg, border);
        }
        boolean sh = !down && m.textShadow() && !theme.isLight;
        if (sub == null) {
            g.text(font, label, x + (w - font.width(label)) / 2, y + (h - font.lineHeight) / 2, fg, sh);
        } else {
            g.text(font, label, x + (w - font.width(label)) / 2, y + 2, fg, sh);
            g.text(font, sub, x + (w - font.width(sub)) / 2, y + h - font.lineHeight - 1,
                    down ? theme.accentContrast : theme.textSecondary, false);
        }
    }

    private static void pushModuleTransform(GuiGraphicsExtractor g, AetherConfig.ModuleConfig m) {
        Matrix3x2fStack pose = g.pose();
        pose.pushMatrix();
        pose.translate(m.x, m.y);
        if (Math.abs(m.scale - 1f) > 0.005f) {
            pose.scale(m.scale, m.scale);
        }
    }
}
