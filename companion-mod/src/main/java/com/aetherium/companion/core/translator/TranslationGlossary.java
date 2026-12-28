package com.aetherium.companion.core.translator;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Protects game-specific terms (HP, XP, SkyBlock, Coins, Bazaar...) using placeholders
 * before sending text to translation engines, and filters out non-translatable lines.
 */
public final class TranslationGlossary {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Pattern URL_PATTERN = Pattern.compile("https?://\\S+", Pattern.CASE_INSENSITIVE);
    private static final Pattern COORD_PATTERN = Pattern.compile("^[\\sXYZxyz:;,./\\-\\d()%+]+$");
    private static final Pattern VIETNAMESE_CHARS = Pattern.compile("[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđĐ]");
    private static final Pattern SLOT = Pattern.compile("⟦G(\\d{1,3})⟧");

    public static final List<String> DEFAULT_TERMS = List.of(
            "Auction House", "SkyBlock", "Catacombs", "Dungeon", "Slayer",
            "Bazaar", "Hypixel", "Coins", "Bits", "Mana", "NPC",
            "DPS", "CPS", "FPS", "Ping", "HP", "MP", "XP"
    );

    public record Protected(String text, List<String> terms) {
        public String restore(String translated) {
            if (translated == null || terms.isEmpty()) return translated;
            Matcher m = SLOT.matcher(translated);
            StringBuilder sb = new StringBuilder(translated.length() + 16);
            while (m.find()) {
                int idx;
                try { idx = Integer.parseInt(m.group(1)); } catch (NumberFormatException ignored) { idx = -1; }
                if (idx >= 0 && idx < terms.size()) {
                    m.appendReplacement(sb, Matcher.quoteReplacement(terms.get(idx)));
                }
            }
            m.appendTail(sb);
            return sb.toString();
        }
    }

    private final Path file;
    private volatile List<String> terms = new ArrayList<>(DEFAULT_TERMS);

    public TranslationGlossary(Path file) {
        this.file = file;
    }

    public Path file() {
        return file;
    }

    public synchronized void load() {
        try {
            if (Files.isRegularFile(file)) {
                String[] arr = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), String[].class);
                if (arr != null && arr.length > 0) {
                    List<String> loaded = new ArrayList<>(Arrays.asList(arr));
                    loaded.sort((a, b) -> Integer.compare(b.length(), a.length()));
                    this.terms = loaded;
                    return;
                }
            }
            Files.createDirectories(file.getParent());
            Files.writeString(file, GSON.toJson(DEFAULT_TERMS), StandardCharsets.UTF_8);
        } catch (Throwable ignored) {}
    }

    public Protected protect(String text) {
        if (text == null || text.isEmpty() || terms.isEmpty()) {
            return new Protected(text == null ? "" : text, List.of());
        }
        String cur = text;
        List<String> saved = new ArrayList<>();
        for (String term : terms) {
            if (term == null || term.isBlank()) continue;
            Pattern p = Pattern.compile("\\b" + Pattern.quote(term) + "\\b", Pattern.CASE_INSENSITIVE);
            Matcher m = p.matcher(cur);
            if (!m.find()) continue;
            m.reset();
            StringBuilder sb = new StringBuilder(cur.length() + 12);
            while (m.find()) {
                String token = "⟦G" + saved.size() + "⟧";
                saved.add(m.group());
                m.appendReplacement(sb, Matcher.quoteReplacement(token));
            }
            m.appendTail(sb);
            cur = sb.toString();
        }
        return new Protected(cur, saved);
    }

    public static boolean shouldSkip(String plain, String targetLang) {
        if (plain == null) return true;
        String s = plain.trim();
        if (s.length() < 2) return true;
        if (URL_PATTERN.matcher(s).matches()) return true;
        if (COORD_PATTERN.matcher(s).matches()) return true;
        int letters = 0;
        for (int i = 0; i < s.length(); i++) {
            char ch = s.charAt(i);
            // Skip strings containing Private Use Area glyphs (resource-pack HUD frames, icons, negative space)
            if (ch >= '\uE000' && ch <= '\uF8FF') return true;
            if (Character.isLetter(ch)) letters++;
        }
        if (letters < 2) return true;
        // Skip strings already in Vietnamese when translating to Vietnamese
        if (targetLang != null && targetLang.toLowerCase(Locale.ROOT).startsWith("vi")
                && VIETNAMESE_CHARS.matcher(s).find()) {
            return true;
        }
        return false;
    }
}
