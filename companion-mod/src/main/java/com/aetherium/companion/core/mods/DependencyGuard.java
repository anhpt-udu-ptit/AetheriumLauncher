package com.aetherium.companion.core.mods;

import com.google.gson.Gson;
import com.google.gson.JsonObject;

import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Scans .minecraft/mods/*.jar and *.jar.disabled and builds a reverse dependency graph
 * so users cannot accidentally break their modpack when toggling mods in-game.
 */
public final class DependencyGuard {
    private static final Gson GSON = new Gson();
    private static final Set<String> BUILTIN_DEPS = Set.of(
            "minecraft", "java", "fabricloader", "fabric-loader", "fabric", "quilt_loader", "mixinextras"
    );
    private static final Set<String> PROTECTED_MOD_IDS = Set.of(
            "fabric-api", "fabricloader", "fabric-language-kotlin", "aetherium_companion"
    );

    private DependencyGuard() {}

    public static List<ModEntryInfo> scanModsDir(Path modsDir) {
        List<ModEntryInfo> list = new ArrayList<>();
        if (modsDir == null || !Files.isDirectory(modsDir)) {
            return list;
        }
        try (Stream<Path> stream = Files.list(modsDir)) {
            stream.filter(Files::isRegularFile).forEach(p -> {
                String fn = p.getFileName().toString();
                boolean enabled;
                if (fn.endsWith(".jar")) {
                    enabled = true;
                } else if (fn.endsWith(".jar.disabled")) {
                    enabled = false;
                } else {
                    return;
                }
                ModEntryInfo info = readFabricMod(p, fn, enabled);
                if (info != null) {
                    list.add(info);
                }
            });
        } catch (Exception ignored) {
            // Return whatever we could read.
        }
        computeReverseDependencies(list);
        list.sort(Comparator.comparing(m -> m.displayName.toLowerCase()));
        return list;
    }

    public static void computeReverseDependencies(List<ModEntryInfo> mods) {
        Map<String, ModEntryInfo> byId = new HashMap<>();
        for (ModEntryInfo m : mods) {
            m.requiredBy.clear();
            m.protectedCore = PROTECTED_MOD_IDS.contains(m.modId);
            if (m.enabled) {
                byId.putIfAbsent(m.modId, m);
            }
        }
        for (ModEntryInfo m : mods) {
            if (!m.enabled) continue;
            for (String dep : m.depends) {
                if (BUILTIN_DEPS.contains(dep)) continue;
                ModEntryInfo target = byId.get(dep);
                if (target != null && !target.modId.equals(m.modId)) {
                    target.requiredBy.add(m.displayName);
                }
            }
        }
    }

    private static ModEntryInfo readFabricMod(Path jarPath, String fileName, boolean enabled) {
        try (ZipFile zip = new ZipFile(jarPath.toFile())) {
            ZipEntry entry = zip.getEntry("fabric.mod.json");
            if (entry == null) {
                String fallbackId = fileName.replace(".jar.disabled", "").replace(".jar", "");
                return new ModEntryInfo(fileName, fallbackId, fallbackId, "?", enabled, List.of());
            }
            try (InputStreamReader reader = new InputStreamReader(zip.getInputStream(entry), StandardCharsets.UTF_8)) {
                JsonObject obj = GSON.fromJson(reader, JsonObject.class);
                if (obj == null || !obj.has("id")) return null;
                String id = obj.get("id").getAsString();
                String name = obj.has("name") && !obj.get("name").isJsonNull() ? obj.get("name").getAsString() : id;
                String version = obj.has("version") && !obj.get("version").isJsonNull() ? obj.get("version").getAsString() : "0.0.0";
                List<String> depends = new ArrayList<>();
                if (obj.has("depends") && obj.get("depends").isJsonObject()) {
                    JsonObject depObj = obj.getAsJsonObject("depends");
                    for (String k : depObj.keySet()) {
                        if (!BUILTIN_DEPS.contains(k)) {
                            depends.add(k);
                        }
                    }
                }
                return new ModEntryInfo(fileName, id, name, version, enabled, depends);
            }
        } catch (Exception ignored) {
            return null;
        }
    }
}
