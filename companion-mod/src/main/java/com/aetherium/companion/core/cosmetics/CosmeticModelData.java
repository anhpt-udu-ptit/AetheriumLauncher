package com.aetherium.companion.core.cosmetics;

import com.google.gson.Gson;
import com.google.gson.annotations.SerializedName;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Pure-Java representation of a compiled textured 3D cosmetic model
 * stored at /assets/aetherium_companion/cosmetics/models/<id>.json.
 */
public final class CosmeticModelData {
    private static final Gson GSON = new Gson();

    public String attachment = "head";
    public float scale = 1.0f;
    public float offsetX = 0.0f;
    public float offsetY = 0.0f;
    public float offsetZ = 0.0f;
    public float rotY = 0.0f;
    public List<Cube> cubes = List.of();

    public static final class Cube {
        public float[] from = {0f, 0f, 0f};
        public float[] to = {0f, 0f, 0f};
        public float[] origin = {0f, 0f, 0f};
        public float[] rot = {0f, 0f, 0f};
        public Map<String, float[]> faces = Map.of();
    }

    public static final class CatalogEntry {
        public String id;
        public String nameEn;
        public String nameVi;
        public String category;
        public String attachment;
        public String primaryColor;
        public String secondaryColor;
        public boolean animated;
    }

    public static CosmeticModelData loadFromResource(String modelId) {
        if (modelId == null || modelId.isBlank()) return null;
        String path = "/assets/aetherium_companion/cosmetics/models/" + modelId + ".json";
        try (InputStream in = CosmeticModelData.class.getResourceAsStream(path)) {
            if (in == null) return null;
            return GSON.fromJson(new InputStreamReader(in, StandardCharsets.UTF_8), CosmeticModelData.class);
        } catch (Throwable ignored) {
            return null;
        }
    }

    public static List<CatalogEntry> loadCatalog() {
        String path = "/assets/aetherium_companion/cosmetics/catalog.json";
        try (InputStream in = CosmeticModelData.class.getResourceAsStream(path)) {
            if (in == null) return List.of();
            CatalogEntry[] arr = GSON.fromJson(new InputStreamReader(in, StandardCharsets.UTF_8), CatalogEntry[].class);
            return arr != null ? List.of(arr) : List.of();
        } catch (Throwable ignored) {
            return List.of();
        }
    }

    public static int parseHexColor(String hex, int fallback) {
        if (hex == null || hex.isBlank()) return fallback;
        try {
            String clean = hex.trim();
            if (clean.startsWith("0x") || clean.startsWith("0X")) clean = clean.substring(2);
            else if (clean.startsWith("#")) clean = clean.substring(1);
            return (int) Long.parseLong(clean, 16);
        } catch (NumberFormatException ignored) {
            return fallback;
        }
    }
}
