package com.aetherium.companion.platform.ui;

import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.hud.HudTransform;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import java.util.function.Supplier;

/**
 * Declarative grouped per-module option definitions for the Lunar-style Options Inspector.
 */
public final class ModuleOptionsCatalog {
    public enum Kind { TOGGLE, SLIDER, COLOR, CHOICE }

    public record OptionDef(
            String key,
            String group,
            String labelEn,
            String labelVi,
            Kind kind,
            float min,
            float max,
            float step,
            String suffix,
            String[] choices,
            String[] labelsEn,
            String[] labelsVi,
            Supplier<Object> getter,
            Consumer<Object> setter
    ) {
        public String label(boolean vi) { return vi ? labelVi : labelEn; }

        public String choiceLabel(int idx, boolean vi) {
            String[] arr = vi ? labelsVi : labelsEn;
            if (arr != null && idx >= 0 && idx < arr.length) return arr[idx];
            return choices[idx];
        }
    }

    public static final String[] COLOR_SWATCHES = {
            "#FFFFFF", "#E2E8F0", "#94A3B8", "auto", "#38BDF8", "#A78BFA"
    };

    private ModuleOptionsCatalog() {}

    public static String groupTitle(String group, boolean vi) {
        return switch (group) {
            case "background" -> vi ? "NỀN & BO GÓC" : "BACKGROUND & SHAPE";
            case "text" -> vi ? "CHỮ & MÀU SẮC" : "TYPOGRAPHY & COLOR";
            default -> vi ? "TÙY CHỈNH MODULE" : "MODULE OPTIONS";
        };
    }

    public static String bgStyleLabel(String style, boolean vi) {
        return switch (style == null ? "glass" : style.toLowerCase(java.util.Locale.ROOT)) {
            case "solid" -> vi ? "Đậm" : "Solid";
            case "outline" -> vi ? "Chỉ viền" : "Outline";
            case "accent" -> vi ? "Viền nhấn" : "Accent";
            case "none" -> vi ? "Tắt nền" : "None";
            default -> vi ? "Kính mờ" : "Glass";
        };
    }

    public static List<OptionDef> forModule(String id, boolean isHud, AetherConfig.ModuleConfig cfg) {
        List<OptionDef> list = new ArrayList<>();

        // Module-specific options first
        switch (id) {
            case "fps" -> {
                list.add(choice("labelStyle", "module", "Label Style", "Kiểu hiển thị",
                        new String[]{"modern", "brackets", "minimal"},
                        new String[]{"Modern", "[Brackets]", "Minimal"},
                        new String[]{"Hiện đại", "[Khung]", "Tối giản"}, cfg, "modern"));
                list.add(boolParam("showFrametime", "module", "Show Frametime (ms)", "Hiện Frametime (ms)", cfg, true));
                list.add(boolParam("showOnePercentLow", "module", "Show 1% Low FPS", "Hiện 1% Low FPS", cfg, true));
            }
            case "ping" -> {
                list.add(boolParam("showServerIp", "module", "Show Server IP", "Hiện địa chỉ Server", cfg, true));
                list.add(boolParam("colorCodePing", "module", "Color-code by Latency", "Đổi màu theo Ping", cfg, true));
            }
            case "coords" -> {
                list.add(boolParam("compact", "module", "Compact Single-Line", "Gọn 1 dòng", cfg, false));
                list.add(boolParam("showBiome", "module", "Show Biome", "Hiện quần xã (Biome)", cfg, true));
                list.add(boolParam("showFacing", "module", "Show Facing Direction", "Hiện hướng nhìn", cfg, true));
                list.add(boolParam("colorCodeXyz", "module", "Color-code X/Y/Z", "Tô màu X/Y/Z", cfg, false));
            }
            case "armor" -> {
                list.add(choice("durabilityMode", "module", "Durability Style", "Kiểu độ bền",
                        new String[]{"number", "percent", "bar"},
                        new String[]{"Number", "%", "Bar"},
                        new String[]{"Số", "%", "Thanh"}, cfg, "number"));
                list.add(choice("orientation", "module", "Layout Direction", "Hướng sắp xếp",
                        new String[]{"vertical", "horizontal"},
                        new String[]{"Vertical", "Horizontal"},
                        new String[]{"Dọc", "Ngang"}, cfg, "vertical"));
                list.add(boolParam("showHands", "module", "Show Held Items", "Hiện vật phẩm trên tay", cfg, true));
            }
            case "potions" -> {
                list.add(boolParam("compact", "module", "Compact Names", "Tên rút gọn", cfg, false));
                list.add(boolParam("showAmplifier", "module", "Show Effect Level", "Hiện cấp độ hiệu ứng", cfg, true));
            }
            case "keystrokes" -> {
                list.add(intSlider("keySize", "module", "Key Size", "Cỡ phím", 18, 36, 1, "px", cfg, 26));
                list.add(boolParam("showMouse", "module", "Show LMB / RMB", "Hiện chuột trái / phải", cfg, true));
                list.add(boolParam("showCps", "module", "Show CPS Counter", "Hiện chỉ số CPS", cfg, true));
                list.add(boolParam("showSpacebar", "module", "Show Spacebar", "Hiện phím Space", cfg, true));
            }
            case "telemetry" -> {
                list.add(boolParam("showRam", "module", "Show JVM Heap RAM", "Hiện RAM JVM", cfg, true));
                list.add(boolParam("showHudMicros", "module", "Show HUD Cost (µs)", "Hiện chi phí HUD (µs)", cfg, true));
            }
            case "toggle_sprint" -> {
                list.add(boolParam("showHud", "module", "Show Status HUD", "Hiện nhãn trạng thái", cfg, true));
                list.add(boolParam("compactLabel", "module", "Compact Label", "Nhãn ngắn gọn", cfg, false));
                list.add(boolParam("toggleSneak", "module", "Toggle Sneak", "Tự giữ phím Sneak", cfg, false));
            }
            case "zoom" -> {
                list.add(floatSlider("zoomFactor", "module", "Zoom Level", "Độ phóng đại", 1.5f, 12.0f, 0.5f, "x", cfg, 4.0f));
                list.add(floatSlider("smoothness", "module", "Smoothness", "Độ mượt", 0.05f, 1.0f, 0.05f, "", cfg, 0.22f));
                list.add(boolParam("scrollZoom", "module", "Scroll Wheel Zoom", "Cuộn chuột chỉnh zoom", cfg, true));
                list.add(boolParam("reduceSens", "module", "Scale Mouse Sensitivity", "Giảm độ nhạy khi zoom", cfg, true));
            }
            case "fullbright" -> {
                list.add(intSlider("strength", "module", "Brightness Strength", "Cường độ sáng", 50, 100, 5, "%", cfg, 100));
                list.add(boolParam("removeDarkness", "module", "Remove Darkness Effect", "Xóa hiệu ứng Darkness", cfg, true));
            }
            case "freelook" -> {
                list.add(boolParam("autoThirdPerson", "module", "Auto Third-Person", "Tự chuyển góc nhìn thứ 3", cfg, true));
                list.add(boolParam("invertPitch", "module", "Invert Pitch", "Đảo trục dọc", cfg, false));
            }
            case "time_weather" -> {
                list.add(boolParam("customTimeEnabled", "module", "Override Client Time", "Khóa giờ phía client", cfg, true));
                list.add(new OptionDef("timePreset", "module", "Quick Time Preset", "Chọn nhanh buổi trong ngày", Kind.CHOICE,
                        0, 0, 0, "",
                        new String[]{"6000", "12500", "18000", "23200"},
                        new String[]{"Day", "Sunset", "Night", "Dawn"},
                        new String[]{"Trưa", "Hoàng hôn", "Đêm", "Bình minh"},
                        () -> String.valueOf(cfg.getIntParam("customTime", 6000)),
                        v -> {
                            cfg.setParam("customTime", v);
                            cfg.setParam("customTimeEnabled", true);
                        }));
                list.add(intSlider("customTime", "module", "Time of Day", "Thời gian", 0, 24000, 500, "t", cfg, 6000));
                list.add(choice("weatherMode", "module", "Weather Override", "Khóa thời tiết",
                        new String[]{"server", "clear", "rain", "thunder"},
                        new String[]{"Server", "Clear", "Rain", "Thunder"},
                        new String[]{"Server", "Nắng", "Mưa", "Bão"}, cfg, "server"));
            }
            case "direction" -> {
                list.add(intSlider("width", "module", "Compass Width", "Độ rộng la bàn", 110, 240, 10, "px", cfg, 160));
                list.add(boolParam("showDegrees", "module", "Show Degrees", "Hiện góc độ", cfg, true));
            }
            case "item_counter" -> {
                list.add(boolParam("showTotems", "module", "Count Totems", "Đếm Totem", cfg, true));
                list.add(boolParam("showGapples", "module", "Count Golden Apples", "Đếm Táo vàng", cfg, true));
                list.add(boolParam("showPearls", "module", "Count Ender Pearls", "Đếm Ngọc Ender", cfg, true));
                list.add(boolParam("showArrows", "module", "Count Arrows", "Đếm Mũi tên", cfg, false));
            }
            case "clock" -> {
                list.add(boolParam("format24h", "module", "24-Hour Format", "Định dạng 24 giờ", cfg, true));
                list.add(boolParam("showSeconds", "module", "Show Seconds", "Hiện giây", cfg, false));
            }
            case "waypoints" -> {
                list.add(boolParam("showArrow", "module", "Show Direction Arrow", "Hiện mũi tên hướng", cfg, true));
                list.add(intSlider("maxShown", "module", "Max Shown", "Số điểm tối đa", 1, 8, 1, "", cfg, 4));
            }
            case "crosshair" -> {
                list.add(choice("crosshairStyle", "module", "Style", "Kiểu tâm ngắm",
                        new String[]{"cross", "dot", "circle", "custom"},
                        new String[]{"Cross", "Dot", "Circle", "Draw"},
                        new String[]{"Chữ thập", "Chấm", "Tròn", "Tự vẽ"}, cfg, "cross"));
                list.add(intSlider("length", "module", "Arm Length", "Độ dài nhánh", 2, 14, 1, "px", cfg, 5));
                list.add(intSlider("thickness", "module", "Thickness", "Độ dày", 1, 4, 1, "px", cfg, 1));
                list.add(intSlider("gap", "module", "Center Gap", "Khoảng trống giữa", 0, 10, 1, "px", cfg, 2));
                list.add(boolParam("centerDot", "module", "Center Dot", "Chấm trung tâm", cfg, false));
                list.add(boolParam("outline", "module", "Outline", "Viền đen mảnh", cfg, true));
                list.add(new OptionDef("textColor", "text", "Crosshair Color", "Màu tâm ngắm", Kind.COLOR,
                        0, 0, 0, "", COLOR_SWATCHES, null, null,
                        cfg::textColorHex, v -> cfg.setParam("textColor", v)));
            }
            case "no_hurt_cam" -> list.add(intSlider("intensity", "module", "Shake Intensity", "Cường độ rung", 0, 100, 10, "%", cfg, 0));
            case "fov_changer" -> {
                list.add(boolParam("disableDynamicFov", "module", "Disable Dynamic FOV", "Tắt FOV động khi chạy", cfg, true));
                list.add(boolParam("overrideFov", "module", "Force Static FOV", "Ép cố định góc nhìn FOV", cfg, false));
                list.add(intSlider("staticFov", "module", "Static FOV", "Góc nhìn FOV", 40, 130, 1, "°", cfg, 90));
            }
            case "fog_customizer" -> {
                list.add(boolParam("disableFog", "module", "Disable Fog", "Tắt hoàn toàn sương mù", cfg, false));
                list.add(floatSlider("fogScale", "module", "Fog Distance Scale", "Hệ số tầm nhìn sương mù", 0.25f, 5.0f, 0.25f, "x", cfg, 2.0f));
            }
            case "low_fire" -> {
                list.add(floatSlider("fireOffset", "module", "Fire Lower Offset", "Hạ thấp lửa màn hình", 0.0f, 0.55f, 0.05f, "", cfg, 0.30f));
                list.add(boolParam("hideWater", "module", "Hide Underwater Overlay", "Ẩn lớp phủ dưới nước", cfg, false));
            }
            case "server_translator" -> {
                list.add(boolParam("translateChat", "module", "Translate Chat & NPC", "Dịch Chat & Hội thoại NPC", cfg, true));
                list.add(choice("chatMode", "module", "Chat Mode", "Chế độ Chat",
                        new String[]{"button", "auto"},
                        new String[]{"[TR] Button", "Auto"},
                        new String[]{"Nút [Dịch]", "Tự động"},
                        cfg, "auto"));
                list.add(boolParam("npcServerOnly", "module", "NPC / Server Only", "Chỉ dịch NPC/Server (bỏ chat người chơi)", cfg, false));
                list.add(boolParam("translateGui", "module", "Translate GUI Titles", "Dịch tiêu đề Menu / Rương / Shop", cfg, true));
                list.add(boolParam("translateTooltips", "module", "Translate Item Tooltips", "Dịch Tên & Lore vật phẩm", cfg, true));
                list.add(choice("tooltipMode", "module", "Tooltip Mode", "Chế độ Tooltip",
                        new String[]{"hotkey", "auto"},
                        new String[]{"Keys G/X/V", "Auto"},
                        new String[]{"Phím G/X/V", "Tự động"},
                        cfg, "auto"));
                list.add(boolParam("translateHud", "module", "Translate Title / ActionBar / Scoreboard", "Dịch Title, ActionBar, BossBar & Scoreboard", cfg, true));
                list.add(choice("targetLang", "module", "Target Language", "Ngôn ngữ đích",
                        new String[]{"auto", "vi", "en", "ja", "ko", "zh-CN"},
                        new String[]{"Auto", "VI", "EN", "JA", "KO", "ZH"},
                        new String[]{"Tự động", "VI", "EN", "JA", "KO", "ZH"},
                        cfg, "auto"));
                list.add(choice("provider", "module", "Translation Engine", "Động cơ dịch",
                        new String[]{"free", "gemini", "deepl", "openai", "ollama"},
                        new String[]{"Free GTX", "Gemini", "DeepL", "OpenAI", "Ollama"},
                        new String[]{"Miễn phí", "Gemini", "DeepL", "OpenAI", "Ollama"},
                        cfg, "free"));
            }
            default -> {}
        }

        // Grouped HUD appearance options
        if (isHud) {
            list.add(new OptionDef("bgStyle", "background", "Background Style", "Kiểu nền", Kind.CHOICE,
                    0, 0, 0, "",
                    new String[]{"glass", "solid", "outline", "accent", "none"},
                    new String[]{"Glass", "Solid", "Outline", "Accent", "None"},
                    new String[]{"Kính mờ", "Đậm", "Chỉ viền", "Viền nhấn", "Tắt nền"},
                    cfg::bgStyle, v -> cfg.setBgStyle(String.valueOf(v))));
            list.add(intSlider("cornerRadius", "background", "Corner Radius", "Bo góc nền", 0, 14, 1, "px", cfg, 0));
            list.add(intSlider("bgOpacity", "background", "Background Opacity", "Độ mờ nền", 0, 100, 2, "%", cfg, 78));
            list.add(boolParam("showBorder", "background", "Show Border", "Hiện viền mỏng", cfg, true));
            list.add(intSlider("padding", "background", "Padding", "Lề trong", 2, 12, 1, "px", cfg, 6));
            list.add(new OptionDef("scale", "background", "Scale", "Tỉ lệ kích thước", Kind.SLIDER, 0.5f, 2.5f, 0.05f, "x",
                    null, null, null,
                    () -> cfg.scale, v -> cfg.scale = HudTransform.clampScale(((Number) v).floatValue())));

            list.add(new OptionDef("textAlign", "text", "Text Alignment", "Căn lề", Kind.CHOICE,
                    0, 0, 0, "",
                    new String[]{"left", "center", "right"},
                    new String[]{"Left", "Center", "Right"},
                    new String[]{"Trái", "Giữa", "Phải"},
                    cfg::textAlign, v -> cfg.setParam("textAlign", v)));
            list.add(boolParam("textShadow", "text", "Text Shadow", "Đổ bóng chữ", cfg, true));
            list.add(new OptionDef("chromaText", "text", "Chroma RGB Text", "Chữ đổi màu Chroma", Kind.TOGGLE,
                    0, 1, 1, "", null, null, null,
                    () -> cfg.chromaText, v -> cfg.chromaText = (Boolean) v));
            list.add(new OptionDef("textColor", "text", "Text Color", "Màu chữ", Kind.COLOR,
                    0, 0, 0, "", COLOR_SWATCHES, null, null,
                    cfg::textColorHex, v -> cfg.setParam("textColor", v)));
        }

        return list;
    }

    private static OptionDef boolParam(String key, String group, String en, String vi, AetherConfig.ModuleConfig cfg, boolean def) {
        return new OptionDef(key, group, en, vi, Kind.TOGGLE, 0, 1, 1, "", null, null, null,
                () -> cfg.getBoolParam(key, def),
                v -> cfg.setParam(key, v));
    }

    private static OptionDef intSlider(String key, String group, String en, String vi, int min, int max, int step, String suffix,
                                       AetherConfig.ModuleConfig cfg, int def) {
        return new OptionDef(key, group, en, vi, Kind.SLIDER, min, max, step, suffix, null, null, null,
                () -> (float) cfg.getIntParam(key, def),
                v -> cfg.setParam(key, Math.round(((Number) v).floatValue())));
    }

    private static OptionDef floatSlider(String key, String group, String en, String vi, float min, float max, float step, String suffix,
                                         AetherConfig.ModuleConfig cfg, float def) {
        return new OptionDef(key, group, en, vi, Kind.SLIDER, min, max, step, suffix, null, null, null,
                () -> cfg.getFloatParam(key, def),
                v -> cfg.setParam(key, String.format(java.util.Locale.ROOT, "%.2f", ((Number) v).floatValue())));
    }

    private static OptionDef choice(String key, String group, String en, String vi,
                                    String[] choices, String[] labelsEn, String[] labelsVi,
                                    AetherConfig.ModuleConfig cfg, String def) {
        return new OptionDef(key, group, en, vi, Kind.CHOICE, 0, 0, 0, "", choices, labelsEn, labelsVi,
                () -> cfg.getParam(key, def),
                v -> cfg.setParam(key, v));
    }
}
