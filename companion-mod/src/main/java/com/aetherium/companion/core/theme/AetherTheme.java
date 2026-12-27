package com.aetherium.companion.core.theme;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Color and geometry tokens mirroring src/styles/system.css and docs/DESIGN.md.
 * Pure Java, zero Minecraft/Fabric imports.
 */
public final class AetherTheme {
    public final String id;
    public final String displayName;
    public final boolean isLight;
    public final boolean hardShadow;
    public final int canvas;
    public final int rail;
    public final int surface;
    public final int elevated;
    public final int hover;
    public final int textPrimary;
    public final int textSecondary;
    public final int textMuted;
    public final int accent;
    public final int accentHover;
    public final int accentSoft;
    public final int accentSecondary;
    public final int accentContrast;
    public final int success;
    public final int warning;
    public final int danger;
    public final int border;
    public final int borderStrong;
    public final int radiusCard;
    public final int radiusControl;

    public AetherTheme(
            String id,
            String displayName,
            boolean isLight,
            boolean hardShadow,
            int canvas,
            int rail,
            int surface,
            int elevated,
            int hover,
            int textPrimary,
            int textSecondary,
            int textMuted,
            int accent,
            int accentHover,
            int accentSoft,
            int accentSecondary,
            int accentContrast,
            int success,
            int warning,
            int danger,
            int border,
            int borderStrong,
            int radiusCard,
            int radiusControl) {
        this.id = id;
        this.displayName = displayName;
        this.isLight = isLight;
        this.hardShadow = hardShadow;
        this.canvas = canvas;
        this.rail = rail;
        this.surface = surface;
        this.elevated = elevated;
        this.hover = hover;
        this.textPrimary = textPrimary;
        this.textSecondary = textSecondary;
        this.textMuted = textMuted;
        this.accent = accent;
        this.accentHover = accentHover;
        this.accentSoft = accentSoft;
        this.accentSecondary = accentSecondary;
        this.accentContrast = accentContrast;
        this.success = success;
        this.warning = warning;
        this.danger = danger;
        this.border = border;
        this.borderStrong = borderStrong;
        this.radiusCard = radiusCard;
        this.radiusControl = radiusControl;
    }

    public static final Map<String, AetherTheme> PRESETS;

    static {
        Map<String, AetherTheme> map = new LinkedHashMap<>();
        map.put("aether-prismatic", new AetherTheme(
                "aether-prismatic", "Aether Prismatic", false, false,
                0x80090A0E, 0x990B0C11, 0xA611131A, 0x8A181B24, 0xB8232836,
                0xFFF3F5F8, 0xFFA6AEBF, 0xFF6B7387,
                0xFF38BDF8, 0xFF7DD3FC, 0x2E38BDF8, 0xFF818CF8, 0xFF06131C,
                0xFF22C55E, 0xFFF59E0B, 0xFFEF4444,
                0x28FFFFFF, 0x46FFFFFF, 0, 0
        ));
        map.put("aether-pearl", new AetherTheme(
                "aether-pearl", "Aether Pearl", true, false,
                0x88E2E8F0, 0xA0D5DEEA, 0xB8FFFFFF, 0xA6EBF0F7, 0xD0D4DFEE,
                0xFF0F172A, 0xFF334155, 0xFF475569,
                0xFF0284C7, 0xFF0369A1, 0x240284C7, 0xFF4F46E5, 0xFFFFFFFF,
                0xFF16A34A, 0xFFD97706, 0xFFDC2626,
                0x360F172A, 0x550F172A, 0, 0
        ));
        map.put("overworld-rpg", new AetherTheme(
                "overworld-rpg", "Overworld RPG", false, true,
                0xEB161B26, 0xF5111620, 0xF21E2534, 0xF2273044, 0xF5333E57,
                0xFFF4F6FA, 0xFFB0BACD, 0xFF7B879E,
                0xFF46D94C, 0xFF7EEB82, 0x2846D94C, 0xFFFACC15, 0xFF0B1C0D,
                0xFF46D94C, 0xFFFACC15, 0xFFF87171,
                0xFF0E121A, 0xFF4B5975, 0, 0
        ));
        map.put("overworld-parchment", new AetherTheme(
                "overworld-parchment", "Warm Parchment", true, true,
                0xEBF3E3C3, 0xF5E7D2AA, 0xF5FAF0DB, 0xF5EFE0C1, 0xF5E2CCA2,
                0xFF2B2118, 0xFF5A4634, 0xFF7C6650,
                0xFFB57F42, 0xFF9E682B, 0x26B57F42, 0xFF26A835, 0xFFFFFFFF,
                0xFF26A835, 0xFFD97706, 0xFFDC2626,
                0xFF8A6F4A, 0xFF5A4634, 0, 0
        ));
        map.put("tessera-isometric", new AetherTheme(
                "tessera-isometric", "Tessera Forest", false, false,
                0x8009130F, 0x990B1813, 0xAB0F2019, 0x94152B22, 0xC41C392D,
                0xFFEDF7F2, 0xFF9EBBA9, 0xFF628070,
                0xFFB8FF01, 0xFFD1FF55, 0x28B8FF01, 0xFF34D399, 0xFF08140C,
                0xFFB8FF01, 0xFFFACC15, 0xFFEF4444,
                0x2BB8FF01, 0x52B8FF01, 0, 0
        ));
        map.put("savepoint-obsidian", new AetherTheme(
                "savepoint-obsidian", "Savepoint OLED", false, false,
                0x88050507, 0xA007080B, 0xA60B0C10, 0x8A12141B, 0xB81B1F29,
                0xFFF5F7FA, 0xFF9AA3B2, 0xFF5E6676,
                0xFF38BDF8, 0xFF7DD3FC, 0x2838BDF8, 0xFF22C55E, 0xFF04131D,
                0xFF22C55E, 0xFFF59E0B, 0xFFEF4444,
                0x28FFFFFF, 0x46FFFFFF, 0, 0
        ));
        PRESETS = Collections.unmodifiableMap(map);
    }

    public static AetherTheme byId(String id) {
        if (id == null || id.isBlank()) {
            return PRESETS.get("aether-prismatic");
        }
        return PRESETS.getOrDefault(id, PRESETS.get("aether-prismatic"));
    }

    public AetherTheme withWallpaperPalette(int wpAccent, int wpAccentHover, int wpCanvasRgb, int wpSurfaceRgb) {
        int r = (wpAccent >>> 16) & 0xFF;
        int g = (wpAccent >>> 8) & 0xFF;
        int b = wpAccent & 0xFF;
        int luma = Math.round(0.299f * r + 0.587f * g + 0.114f * b);
        int contrast = luma > 160 ? 0xFF090C12 : 0xFFFFFFFF;
        int newCanvas = withAlpha(wpCanvasRgb, (canvas >>> 24) & 0xFF);
        int newRail = withAlpha(lerpColor(wpCanvasRgb, wpSurfaceRgb, 0.35f), (rail >>> 24) & 0xFF);
        int newSurface = withAlpha(wpSurfaceRgb, Math.max(0xCC, (surface >>> 24) & 0xFF));
        int newElevated = withAlpha(lerpColor(wpSurfaceRgb, 0xFFFFFFFF, isLight ? 0.08f : 0.07f), Math.max(0xD8, (elevated >>> 24) & 0xFF));
        int newHover = withAlpha(lerpColor(wpSurfaceRgb, wpAccent, 0.18f), Math.max(0xE0, (hover >>> 24) & 0xFF));
        int newBorder = withAlpha(lerpColor(0xFFFFFFFF, wpAccent, 0.38f), isLight ? 0x40 : 0x36);
        int newBorderStrong = withAlpha(lerpColor(0xFFFFFFFF, wpAccent, 0.55f), isLight ? 0x64 : 0x60);
        return new AetherTheme(
                id, displayName, isLight, hardShadow,
                newCanvas, newRail, newSurface, newElevated, newHover,
                textPrimary, textSecondary, textMuted,
                wpAccent | 0xFF000000, wpAccentHover | 0xFF000000, withAlpha(wpAccent, 0x2E), accentSecondary, contrast,
                success, warning, danger,
                newBorder, newBorderStrong, 0, 0
        );
    }

    public AetherTheme withTokenOverrides(Map<String, String> overrides) {
        if (overrides == null || overrides.isEmpty()) {
            return this;
        }
        int newAccent = parseCssColor(overrides.get("--ui-accent"), accent);
        int newAccentSec = parseCssColor(overrides.get("--ui-accent-secondary"), accentSecondary);
        int newSurface = parseCssColor(overrides.get("--ui-bg-surface"), surface);
        int newText = parseCssColor(overrides.get("--ui-text-primary"), textPrimary);
        int newCanvas = parseCssColor(overrides.get("--ui-bg-canvas"), canvas);
        return new AetherTheme(
                id, displayName, isLight, hardShadow,
                newCanvas, rail, newSurface, elevated, hover,
                newText, textSecondary, textMuted,
                newAccent, accentHover, withAlpha(newAccent, 0x26), newAccentSec, accentContrast,
                success, warning, danger,
                border, borderStrong, radiusCard, radiusControl
        );
    }

    public static int parseCssColor(String raw, int fallback) {
        if (raw == null) return fallback;
        String s = raw.trim();
        if (s.startsWith("#")) {
            String hex = s.substring(1);
            try {
                if (hex.length() == 6) {
                    int rgb = Integer.parseInt(hex, 16);
                    int alpha = (fallback >>> 24) & 0xFF;
                    return (alpha << 24) | rgb;
                } else if (hex.length() == 8) {
                    long rgba = Long.parseLong(hex, 16);
                    int r = (int) ((rgba >>> 24) & 0xFF);
                    int g = (int) ((rgba >>> 16) & 0xFF);
                    int b = (int) ((rgba >>> 8) & 0xFF);
                    int a = (int) (rgba & 0xFF);
                    return (a << 24) | (r << 16) | (g << 8) | b;
                }
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }
        return fallback;
    }

    public static int withAlpha(int argb, int alpha) {
        return ((alpha & 0xFF) << 24) | (argb & 0x00FFFFFF);
    }

    public static int lerpColor(int a, int b, float t) {
        t = Math.max(0f, Math.min(1f, t));
        int aa = (a >>> 24) & 0xFF, ar = (a >>> 16) & 0xFF, ag = (a >>> 8) & 0xFF, ab = a & 0xFF;
        int ba = (b >>> 24) & 0xFF, br = (b >>> 16) & 0xFF, bg = (b >>> 8) & 0xFF, bb = b & 0xFF;
        return (Math.round(aa + (ba - aa) * t) << 24)
                | (Math.round(ar + (br - ar) * t) << 16)
                | (Math.round(ag + (bg - ag) * t) << 8)
                | Math.round(ab + (bb - ab) * t);
    }
}
