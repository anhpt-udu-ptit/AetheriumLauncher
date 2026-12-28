package com.aetherium.companion.core.cosmetics;

import com.google.gson.Gson;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Pure-Java representation of a compiled textured 3D cosmetic model
 * stored at /assets/aetherium_companion/cosmetics/models/<id>.json.
 * Supports flat cubes (static models), hierarchical bone trees,
 * original Blockbench keyframe animations, and vertical texture strip animations.
 */
public final class CosmeticModelData {
    private static final Gson GSON = new Gson();

    public String attachment = "head";
    public boolean useDisplayHead = false;
    public float scale = 1.0f;
    public float scaleX = 1.0f;
    public float scaleY = 1.0f;
    public float scaleZ = 1.0f;
    public float offsetX = 0.0f;
    public float offsetY = 0.0f;
    public float offsetZ = 0.0f;
    public float rotX = 0.0f;
    public float rotY = 0.0f;
    public float rotZ = 0.0f;
    public int frameCount = 1;
    public int frameTimeTicks = 2;
    public List<Cube> cubes = List.of();
    public List<Bone> bones = List.of();
    public Map<String, AnimClip> animations = Map.of();

    public static final class Cube {
        public float[] from = {0f, 0f, 0f};
        public float[] to = {0f, 0f, 0f};
        public float[] origin = {0f, 0f, 0f};
        public float[] rot = {0f, 0f, 0f};
        public int wingSide = 0;
        public Map<String, float[]> faces = Map.of();
    }

    public static final class Bone {
        public String name = "";
        public float[] origin = {0f, 0f, 0f};
        public float[] rot = {0f, 0f, 0f};
        public List<Cube> cubes = List.of();
        public List<Bone> children = List.of();
    }

    public static final class AnimClip {
        public float length = 1.0f;
        public boolean loop = true;
        public Map<String, BoneTrack> tracks = Map.of();
    }

    public static final class BoneTrack {
        public List<Keyframe> rot = List.of();
        public List<Keyframe> pos = List.of();
        public List<Keyframe> scale = List.of();
    }

    public static final class Keyframe {
        public float t = 0f;
        public float[] v = {0f, 0f, 0f};
        /** 0 = linear, 1 = catmullrom, 2 = step */
        public int interp = 0;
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
        public String collection;
        public String author;
        public String source;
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
