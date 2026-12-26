package com.aetherium.companion.core.cosmetics;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * Manages persisted local cosmetic loadout, outfits, and custom user PNG capes.
 */
public final class CosmeticManager implements CosmeticSyncProvider {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private final Path configFile;
    private final Path capesDir;
    private CosmeticLoadout loadout = CosmeticLoadout.createDefault();
    private final List<CosmeticItem> allItems = new ArrayList<>();
    private final List<CosmeticItem> publicItems = new ArrayList<>();

    public CosmeticManager(Path configRootDir) {
        this.configFile = configRootDir.resolve("cosmetics.json");
        this.capesDir = configRootDir.resolve("capes");
    }

    public Path capesDir() {
        return capesDir;
    }

    public void load() {
        try {
            Files.createDirectories(capesDir);
            if (Files.isRegularFile(configFile)) {
                CosmeticLoadout loaded = GSON.fromJson(Files.readString(configFile, StandardCharsets.UTF_8), CosmeticLoadout.class);
                if (loaded != null) {
                    if (loaded.equipped == null) loaded.equipped = new java.util.LinkedHashMap<>();
                    if (loaded.outfits == null || loaded.outfits.isEmpty()) loaded.saveCurrentToOutfit("Outfit #1");
                    this.loadout = loaded;
                }
            } else {
                this.loadout = CosmeticLoadout.createDefault();
                save();
            }
        } catch (Exception ignored) {
            this.loadout = CosmeticLoadout.createDefault();
        }
        rescanCustomCapes();
    }

    public void rescanCustomCapes() {
        synchronized (allItems) {
            allItems.clear();
            allItems.addAll(CosmeticCatalog.BUILT_IN);
            allItems.addAll(publicItems);
            try {
                Files.createDirectories(capesDir);
                try (Stream<Path> s = Files.list(capesDir)) {
                    s.filter(p -> Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".png"))
                            .sorted()
                            .forEach(p -> {
                                String fn = p.getFileName().toString();
                                String base = fn.substring(0, fn.length() - 4);
                                String id = "custom_cape_" + base.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
                                allItems.add(new CosmeticItem(
                                        id, base, base, CosmeticCategory.CLOAK, "custom",
                                        0xFF38BDF8, 0xFF1E293B, false, p.toAbsolutePath().toString()
                                ));
                            });
                }
            } catch (Exception ignored) {}
        }
    }

    public void registerPublicCape(String sourceName, String capeCacheKey) {
        if (sourceName == null || capeCacheKey == null) return;
        String id = "public_cape_" + capeCacheKey.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
        synchronized (allItems) {
            if (publicItems.stream().anyMatch(i -> i.id().equals(id))) return;
            CosmeticItem item = new CosmeticItem(
                    id,
                    "Cape (" + sourceName + ")",
                    "Cape (" + sourceName + ")",
                    CosmeticCategory.CLOAK,
                    "public",
                    0xFF38BDF8, 0xFF1E293B,
                    false,
                    "public:" + capeCacheKey
            );
            publicItems.add(item);
            allItems.add(item);
        }
    }

    public List<CosmeticItem> allItems() {
        synchronized (allItems) {
            return List.copyOf(allItems);
        }
    }

    public List<CosmeticItem> itemsByCategory(CosmeticCategory cat) {
        if (cat == null) return allItems();
        List<CosmeticItem> out = new ArrayList<>();
        synchronized (allItems) {
            for (CosmeticItem item : allItems) {
                if (item.category() == cat) out.add(item);
            }
        }
        return out;
    }

    public CosmeticItem findById(String id) {
        if (id == null) return null;
        synchronized (allItems) {
            for (CosmeticItem item : allItems) {
                if (item.id().equals(id)) return item;
            }
        }
        return null;
    }

    public CosmeticLoadout loadout() {
        return loadout;
    }

    @Override
    public CosmeticLoadout getLoadout(UUID playerUuid) {
        // Local single-user provider; remote backend provider can override later.
        return loadout;
    }

    public void save() {
        try {
            if (configFile.getParent() != null) Files.createDirectories(configFile.getParent());
            Path tmp = configFile.resolveSibling(configFile.getFileName().toString() + ".tmp");
            Files.writeString(tmp, GSON.toJson(loadout), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, configFile, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(tmp, configFile, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ignored) {}
    }
}
