package com.aetherium.companion.core.translator;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Keeps optional user-provided API keys isolated from shareable profile configs.
 * Stored at config/aetherium/translator_secrets.json. Never logged.
 */
public final class TranslatorSecrets {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    public String apiKey = "";
    public String endpoint = "";
    public String model = "";

    public static TranslatorSecrets load(Path file) {
        try {
            if (Files.isRegularFile(file)) {
                TranslatorSecrets s = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), TranslatorSecrets.class);
                if (s != null) return s;
            }
        } catch (Throwable ignored) {}
        return new TranslatorSecrets();
    }

    public void save(Path file) {
        try {
            Files.createDirectories(file.getParent());
            Files.writeString(file, GSON.toJson(this), StandardCharsets.UTF_8);
        } catch (Throwable ignored) {}
    }

    public String maskedKey() {
        if (apiKey == null || apiKey.isBlank()) return "";
        if (apiKey.length() <= 6) return "••••••";
        return apiKey.substring(0, 3) + "••••" + apiKey.substring(apiKey.length() - 3);
    }
}
