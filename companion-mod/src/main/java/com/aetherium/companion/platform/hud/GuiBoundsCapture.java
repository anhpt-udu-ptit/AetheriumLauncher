package com.aetherium.companion.platform.hud;

import net.minecraft.client.gui.navigation.ScreenRectangle;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Zero-cost bounds capture while gameplay runs (single static boolean guard).
 * Active strictly while AetheriumHudEditorScreen is open.
 */
public final class GuiBoundsCapture {
    private static volatile boolean capturing = false;
    private static String currentLayerId = null;

    private static int minX, minY, maxX, maxY;
    private static boolean hasBounds;

    private static final Map<String, ScreenRectangle> LAST_BOUNDS = new LinkedHashMap<>();

    private GuiBoundsCapture() {}

    public static boolean isCapturing() {
        return capturing;
    }

    public static void setCapturing(boolean active) {
        capturing = active;
        if (!active) {
            currentLayerId = null;
        }
    }

    public static void beginLayer(String id) {
        currentLayerId = id;
        hasBounds = false;
        minX = Integer.MAX_VALUE;
        minY = Integer.MAX_VALUE;
        maxX = Integer.MIN_VALUE;
        maxY = Integer.MIN_VALUE;
    }

    public static void record(ScreenRectangle rect) {
        if (!capturing || currentLayerId == null || rect == null) return;
        if (rect.width() <= 0 || rect.height() <= 0) return;
        if (rect.left() < minX) minX = rect.left();
        if (rect.top() < minY) minY = rect.top();
        if (rect.right() > maxX) maxX = rect.right();
        if (rect.bottom() > maxY) maxY = rect.bottom();
        hasBounds = true;
    }

    public static void endLayer(String id) {
        if (capturing && hasBounds && id.equals(currentLayerId)) {
            int w = maxX - minX;
            int h = maxY - minY;
            if (w >= 4 && h >= 4 && w <= 4096 && h <= 4096) {
                LAST_BOUNDS.put(id, new ScreenRectangle(minX, minY, w, h));
            }
        }
        currentLayerId = null;
        hasBounds = false;
    }

    public static ScreenRectangle getBounds(String id) {
        return LAST_BOUNDS.get(id);
    }

    public static Map<String, ScreenRectangle> snapshot() {
        return Collections.unmodifiableMap(new LinkedHashMap<>(LAST_BOUNDS));
    }

    public static void clear() {
        LAST_BOUNDS.clear();
    }
}
