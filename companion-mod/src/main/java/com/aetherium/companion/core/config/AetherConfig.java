package com.aetherium.companion.core.config;

import com.aetherium.companion.core.hud.HudTransform;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Per-profile configuration holding built-in module state and intercepted external HUD layer transforms.
 */
public final class AetherConfig {
    public Map<String, ModuleConfig> modules = new LinkedHashMap<>();
    public Map<String, HudTransform> externalLayers = new LinkedHashMap<>();

    public static final class ModuleConfig {
        public boolean enabled;
        public float x;
        public float y;
        public float scale;
        public boolean showBackground;
        public boolean chromaText;
        public Map<String, String> params = new LinkedHashMap<>();

        public ModuleConfig() {
            this(true, 10f, 10f, 1f, false, false);
        }

        public ModuleConfig(boolean enabled, float x, float y, float scale, boolean showBackground, boolean chromaText) {
            this.enabled = enabled;
            this.x = x;
            this.y = y;
            this.scale = HudTransform.clampScale(scale);
            this.showBackground = showBackground;
            this.chromaText = chromaText;
        }

        public ModuleConfig copy() {
            ModuleConfig c = new ModuleConfig(enabled, x, y, scale, showBackground, chromaText);
            if (params != null) c.params.putAll(params);
            return c;
        }

        public String getParam(String key, String fallback) {
            if (params == null) return fallback;
            String v = params.get(key);
            return v != null ? v : fallback;
        }

        public float getFloatParam(String key, float fallback) {
            try {
                return Float.parseFloat(getParam(key, String.valueOf(fallback)));
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }

        public int getIntParam(String key, int fallback) {
            try {
                return Integer.parseInt(getParam(key, String.valueOf(fallback)));
            } catch (NumberFormatException ignored) {
                return fallback;
            }
        }

        public boolean getBoolParam(String key, boolean fallback) {
            String raw = params != null ? params.get(key) : null;
            if (raw == null) return fallback;
            return Boolean.parseBoolean(raw);
        }

        public void setParam(String key, Object value) {
            if (params == null) params = new LinkedHashMap<>();
            params.put(key, String.valueOf(value));
        }

        // Common Lunar-style HUD appearance helpers
        public int bgOpacity() {
            return Math.max(0, Math.min(100, getIntParam("bgOpacity", 78)));
        }

        public int cornerRadius() {
            return Math.max(0, Math.min(14, getIntParam("cornerRadius", 0)));
        }

        public String bgStyle() {
            if (params != null && params.containsKey("bgStyle")) {
                String s = params.get("bgStyle");
                if (s != null && !s.isBlank()) return s.toLowerCase(java.util.Locale.ROOT);
            }
            return showBackground ? "glass" : "none";
        }

        public void setBgStyle(String style) {
            String norm = (style == null || style.isBlank()) ? "glass" : style.toLowerCase(java.util.Locale.ROOT);
            setParam("bgStyle", norm);
            this.showBackground = !"none".equals(norm);
        }

        public boolean showBorder() {
            return getBoolParam("showBorder", true);
        }

        public int padding() {
            return Math.max(2, Math.min(12, getIntParam("padding", 6)));
        }

        public boolean textShadow() {
            return getBoolParam("textShadow", true);
        }

        public String textAlign() {
            String raw = getParam("textAlign", "left");
            if (raw == null) return "left";
            String low = raw.toLowerCase(java.util.Locale.ROOT);
            return ("center".equals(low) || "right".equals(low)) ? low : "left";
        }

        public String textColorHex() {
            return getParam("textColor", "#FFFFFF");
        }

        public int resolveTextColor(int themeDefault) {
            String hex = textColorHex();
            if (hex == null || hex.isBlank() || "auto".equalsIgnoreCase(hex)) {
                return themeDefault;
            }
            return com.aetherium.companion.core.theme.AetherTheme.parseCssColor(hex, (0xFF << 24) | (themeDefault & 0x00FFFFFF));
        }
    }

    public ModuleConfig module(String id, ModuleConfig defaults) {
        if (modules == null) modules = new LinkedHashMap<>();
        return modules.computeIfAbsent(id, k -> defaults.copy());
    }

    public HudTransform layer(String id) {
        if (externalLayers == null) externalLayers = new LinkedHashMap<>();
        return externalLayers.computeIfAbsent(id, k -> new HudTransform());
    }

    public AetherConfig copy() {
        AetherConfig out = new AetherConfig();
        if (modules != null) {
            for (Map.Entry<String, ModuleConfig> e : modules.entrySet()) {
                out.modules.put(e.getKey(), e.getValue().copy());
            }
        }
        if (externalLayers != null) {
            for (Map.Entry<String, HudTransform> e : externalLayers.entrySet()) {
                out.externalLayers.put(e.getKey(), e.getValue().copy());
            }
        }
        return out;
    }

    public static AetherConfig createDefaultProfile() {
        AetherConfig c = new AetherConfig();

        ModuleConfig fps = new ModuleConfig(true, 8f, 8f, 1.0f, false, false);
        fps.setParam("showFrametime", "false");
        fps.setParam("showOnePercentLow", "false");
        fps.setParam("labelStyle", "modern");
        c.modules.put("fps", fps);

        ModuleConfig ping = new ModuleConfig(true, 8f, 24f, 1.0f, false, false);
        ping.setParam("showServerIp", "false");
        ping.setParam("colorCodePing", "false");
        c.modules.put("ping", ping);

        ModuleConfig coords = new ModuleConfig(true, 8f, 40f, 1.0f, false, false);
        coords.setParam("showBiome", "false");
        coords.setParam("showFacing", "true");
        coords.setParam("compact", "false");
        coords.setParam("colorCodeXyz", "false");
        c.modules.put("coords", coords);

        ModuleConfig armor = new ModuleConfig(true, 8f, 118f, 1.0f, false, false);
        armor.setParam("durabilityMode", "number");
        armor.setParam("showHands", "true");
        armor.setParam("orientation", "vertical");
        c.modules.put("armor", armor);

        ModuleConfig potions = new ModuleConfig(false, 8f, 198f, 1.0f, false, false);
        potions.setParam("compact", "false");
        potions.setParam("showAmplifier", "true");
        c.modules.put("potions", potions);

        ModuleConfig keystrokes = new ModuleConfig(false, 8f, 250f, 1.0f, false, false);
        keystrokes.setParam("showMouse", "true");
        keystrokes.setParam("showCps", "true");
        keystrokes.setParam("showSpacebar", "true");
        keystrokes.setParam("keySize", "26");
        c.modules.put("keystrokes", keystrokes);

        ModuleConfig telemetry = new ModuleConfig(false, 220f, 8f, 1.0f, false, false);
        telemetry.setParam("showRam", "true");
        telemetry.setParam("showHudMicros", "true");
        c.modules.put("telemetry", telemetry);

        ModuleConfig zoom = new ModuleConfig(true, 0f, 0f, 1.0f, false, false);
        zoom.setParam("zoomFactor", "4.0");
        zoom.setParam("smoothness", "0.22");
        zoom.setParam("scrollZoom", "true");
        zoom.setParam("reduceSens", "true");
        c.modules.put("zoom", zoom);

        ModuleConfig fullbright = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        fullbright.setParam("strength", "100");
        fullbright.setParam("removeDarkness", "true");
        c.modules.put("fullbright", fullbright);

        ModuleConfig toggleSprint = new ModuleConfig(true, 8f, 96f, 1.0f, false, false);
        toggleSprint.setParam("toggleSneak", "false");
        toggleSprint.setParam("showHud", "true");
        toggleSprint.setParam("compactLabel", "false");
        c.modules.put("toggle_sprint", toggleSprint);

        ModuleConfig freelook = new ModuleConfig(true, 0f, 0f, 1.0f, false, false);
        freelook.setParam("invertPitch", "false");
        freelook.setParam("autoThirdPerson", "true");
        c.modules.put("freelook", freelook);

        ModuleConfig tw = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        tw.setParam("customTimeEnabled", "true");
        tw.setParam("customTime", "6000");
        tw.setParam("weatherMode", "server"); // server | clear | rain | thunder
        c.modules.put("time_weather", tw);

        // Extended Lunar HUD Modules (clean modern monochrome no-bg defaults)
        c.modules.put("cps", new ModuleConfig(false, 8f, 290f, 1.0f, false, false));
        ModuleConfig dir = new ModuleConfig(false, 220f, 8f, 1.0f, false, false);
        dir.setParam("width", "160");
        dir.setParam("showDegrees", "true");
        c.modules.put("direction", dir);
        c.modules.put("reach", new ModuleConfig(false, 8f, 316f, 1.0f, false, false));
        c.modules.put("combo", new ModuleConfig(false, 8f, 342f, 1.0f, false, false));
        c.modules.put("speed", new ModuleConfig(false, 120f, 8f, 1.0f, false, false));
        ModuleConfig ic = new ModuleConfig(false, 120f, 36f, 1.0f, false, false);
        ic.setParam("showTotems", "true");
        ic.setParam("showGapples", "true");
        ic.setParam("showPearls", "true");
        ic.setParam("showArrows", "false");
        c.modules.put("item_counter", ic);
        c.modules.put("day_counter", new ModuleConfig(false, 120f, 62f, 1.0f, false, false));
        ModuleConfig clk = new ModuleConfig(false, 120f, 88f, 1.0f, false, false);
        clk.setParam("format24h", "true");
        clk.setParam("showSeconds", "false");
        c.modules.put("clock", clk);
        c.modules.put("playtime", new ModuleConfig(false, 120f, 114f, 1.0f, false, false));
        c.modules.put("stopwatch", new ModuleConfig(false, 120f, 140f, 1.0f, false, false));
        c.modules.put("server_address", new ModuleConfig(false, 120f, 166f, 1.0f, false, false));
        c.modules.put("saturation", new ModuleConfig(false, 120f, 192f, 1.0f, false, false));
        c.modules.put("pack_display", new ModuleConfig(false, 120f, 218f, 1.0f, false, false));
        ModuleConfig wp = new ModuleConfig(false, 280f, 60f, 1.0f, false, false);
        wp.setParam("showArrow", "true");
        wp.setParam("maxShown", "4");
        c.modules.put("waypoints", wp);

        // Extended Visual / PvP / Mechanic Modules
        ModuleConfig xhair = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        xhair.setParam("crosshairStyle", "cross");
        xhair.setParam("length", "5");
        xhair.setParam("thickness", "1");
        xhair.setParam("gap", "2");
        xhair.setParam("centerDot", "false");
        xhair.setParam("outline", "true");
        xhair.setParam("textColor", "#FFFFFF");
        xhair.setParam("crosshairMirror", "true");
        xhair.setParam("customPixels", defaultCrosshairBitmap());
        c.modules.put("crosshair", xhair);

        ModuleConfig nhc = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        nhc.setParam("intensity", "0");
        c.modules.put("no_hurt_cam", nhc);

        ModuleConfig fov = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        fov.setParam("disableDynamicFov", "true");
        fov.setParam("staticFov", "90");
        fov.setParam("overrideFov", "false");
        c.modules.put("fov_changer", fov);

        c.modules.put("tnt_countdown", new ModuleConfig(true, 0f, 0f, 1.0f, false, false));

        ModuleConfig fog = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        fog.setParam("disableFog", "false");
        fog.setParam("fogScale", "2.00");
        c.modules.put("fog_customizer", fog);

        ModuleConfig lf = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        lf.setParam("fireOffset", "0.30");
        lf.setParam("hideWater", "false");
        c.modules.put("low_fire", lf);

        ModuleConfig nh = new ModuleConfig(false, 0f, 0f, 1.0f, false, false);
        nh.setParam("alias", "You");
        c.modules.put("nick_hider", nh);

        // Enforce unified clean monochrome no-bg style across all HUD modules
        for (ModuleConfig m : c.modules.values()) {
            m.setBgStyle("none");
            m.setParam("cornerRadius", "0");
            m.setParam("textShadow", "true");
            m.setParam("textColor", "#FFFFFF");
            m.chromaText = false;
        }
        ModuleConfig trans = new ModuleConfig(true, 0f, 0f, 1.0f, false, false);
        trans.setParam("translateChat", "true");
        trans.setParam("chatMode", "auto");
        trans.setParam("npcServerOnly", "false");
        trans.setParam("translateGui", "true");
        trans.setParam("translateTooltips", "true");
        trans.setParam("tooltipMode", "auto");
        trans.setParam("translateHud", "true");
        trans.setParam("targetLang", "auto");
        trans.setParam("customFontMode", "auto");
        trans.setParam("provider", "free");
        c.modules.put("server_translator", trans);
        return c;
    }

    public static String defaultCrosshairBitmap() {
        StringBuilder sb = new StringBuilder(225);
        for (int y = 0; y < 15; y++) {
            for (int x = 0; x < 15; x++) {
                boolean hArm = y == 7 && ((x >= 3 && x <= 5) || (x >= 9 && x <= 11));
                boolean vArm = x == 7 && ((y >= 3 && y <= 5) || (y >= 9 && y <= 11));
                sb.append((hArm || vArm) ? '1' : '0');
            }
        }
        return sb.toString();
    }

    /** Applies unified Lunar-style global HUD background & text appearance to every HUD module. */
    public void applyGlobalHudStyle(String bgStyle, int cornerRadius, int bgOpacity, boolean showBorder, boolean textShadow, String textColorHex) {
        if (modules == null) return;
        for (ModuleConfig m : modules.values()) {
            m.setBgStyle(bgStyle);
            m.setParam("cornerRadius", Math.max(0, Math.min(14, cornerRadius)));
            m.setParam("bgOpacity", Math.max(0, Math.min(100, bgOpacity)));
            m.setParam("showBorder", showBorder);
            m.setParam("textShadow", textShadow);
            m.setParam("textColor", textColorHex == null || textColorHex.isBlank() ? "auto" : textColorHex);
        }
    }

    public static AetherConfig createSkyBlockProfile() {
        AetherConfig c = createDefaultProfile();
        c.modules.get("fps").enabled = true;
        c.modules.get("ping").enabled = true;
        c.modules.get("coords").enabled = false;
        c.modules.get("armor").enabled = false;
        c.modules.get("keystrokes").enabled = false;
        c.modules.get("telemetry").enabled = true;
        c.modules.get("fullbright").enabled = true;
        return c;
    }

    public static AetherConfig createPvpProfile() {
        AetherConfig c = createDefaultProfile();
        c.modules.get("fps").enabled = true;
        c.modules.get("ping").enabled = true;
        c.modules.get("coords").enabled = false;
        c.modules.get("armor").enabled = true;
        c.modules.get("potions").enabled = true;
        c.modules.get("keystrokes").enabled = true;
        c.modules.get("fullbright").enabled = true;
        c.modules.get("toggle_sprint").enabled = true;
        return c;
    }
}
