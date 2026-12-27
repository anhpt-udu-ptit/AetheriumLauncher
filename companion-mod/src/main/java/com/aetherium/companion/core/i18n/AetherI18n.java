package com.aetherium.companion.core.i18n;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.Function;

/**
 * Pure-Java localization helper supporting all 145 Minecraft 26.3 languages.
 * Delegates to Minecraft's I18n when languageOverride is empty/"auto", or reads
 * the exact bundled JSON override file when explicitly overridden.
 */
public final class AetherI18n {
    private static final Gson GSON = new Gson();
    private static final Type MAP_TYPE = new TypeToken<Map<String, String>>() {}.getType();

    private static volatile Function<String, String> mcTranslator = null;
    private static volatile String activeOverrideCode = "";
    private static volatile Map<String, String> overrideMap = Collections.emptyMap();
    private static volatile Map<String, String> englishFallback = null;

    private AetherI18n() {}

    public static void setMcTranslator(Function<String, String> translator) {
        mcTranslator = translator;
    }

    public static void setOverride(String code) {
        String normalized = normalizeCode(code);
        if (normalized.equals(activeOverrideCode)) return;
        activeOverrideCode = normalized;
        if (normalized.isEmpty()) {
            overrideMap = Collections.emptyMap();
            return;
        }
        Map<String, String> loaded = loadJsonBundle(normalized);
        if (loaded.isEmpty() && normalized.equals("vi")) {
            loaded = loadJsonBundle("vi_vn");
        } else if (loaded.isEmpty() && normalized.equals("en")) {
            loaded = loadJsonBundle("en_us");
        }
        overrideMap = loaded;
    }

    public static String getOverrideCode() {
        return activeOverrideCode;
    }

    public static String tr(String key) {
        if (key == null || key.isEmpty()) return "";
        if (!activeOverrideCode.isEmpty()) {
            String ov = overrideMap.get(key);
            if (ov != null && !ov.isEmpty()) return ov;
        } else {
            Function<String, String> mc = mcTranslator;
            if (mc != null) {
                try {
                    String val = mc.apply(key);
                    if (val != null && !val.equals(key)) return val;
                } catch (Throwable ignored) {}
            }
        }
        Map<String, String> en = getEnglishFallback();
        String fb = en.get(key);
        return fb != null ? fb : key;
    }

    public static String tr(String key, Object... args) {
        String fmt = tr(key);
        if (args == null || args.length == 0) return fmt;
        try {
            return String.format(Locale.ROOT, fmt, args);
        } catch (Exception ignored) {
            return fmt;
        }
    }

    public static String normalizeCode(String raw) {
        if (raw == null) return "";
        String s = raw.trim().toLowerCase(Locale.ROOT).replace('-', '_');
        if (s.isEmpty() || s.equals("auto")) return "";
        return s;
    }

    private static Map<String, String> getEnglishFallback() {
        Map<String, String> cached = englishFallback;
        if (cached != null) return cached;
        Map<String, String> loaded = loadJsonBundle("en_us");
        englishFallback = loaded;
        return loaded;
    }

    private static Map<String, String> loadJsonBundle(String code) {
        String path = "/assets/aetherium_companion/lang/" + code + ".json";
        try (InputStream in = AetherI18n.class.getResourceAsStream(path)) {
            if (in == null) return Collections.emptyMap();
            try (InputStreamReader reader = new InputStreamReader(in, StandardCharsets.UTF_8)) {
                Map<String, String> map = GSON.fromJson(reader, MAP_TYPE);
                return map != null ? new HashMap<>(map) : Collections.emptyMap();
            }
        } catch (Throwable ignored) {
            return Collections.emptyMap();
        }
    }
}
