package com.aetherium.companion.core.cosmetics;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;

import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.FileSystems;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardWatchEventKinds;
import java.nio.file.WatchEvent;
import java.nio.file.WatchKey;
import java.nio.file.WatchService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.stream.Stream;

/**
 * Manages persisted local cosmetic loadout, outfits, and custom user PNG capes
 * with live filesystem hot-reload (WatchService + pollCustomCapesIfChanged).
 */
public final class CosmeticManager implements CosmeticSyncProvider {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();

    private final Path configFile;
    private final Path capesDir;
    private CosmeticLoadout loadout = CosmeticLoadout.createDefault();
    private final List<CosmeticItem> allItems = new ArrayList<>();
    private final List<CosmeticItem> publicItems = new ArrayList<>();
    private final Map<String, String> customCapeSignatures = new HashMap<>();

    private volatile Consumer<String> onCustomCapeChanged;
    private volatile boolean watching = false;
    private Thread watchThread;
    private WatchService watchService;

    public CosmeticManager(Path configRootDir) {
        this.configFile = configRootDir.resolve("cosmetics.json");
        this.capesDir = configRootDir.resolve("capes");
    }

    public Path capesDir() {
        return capesDir;
    }

    public void setOnCustomCapeChanged(Consumer<String> cb) {
        this.onCustomCapeChanged = cb;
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
        startCapeWatcher();
    }

    private static String customCapeId(String fileName) {
        String base = fileName.substring(0, fileName.length() - 4);
        return "custom_cape_" + base.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_]", "_");
    }

    private Map<String, String> scanCapeSignatures() {
        Map<String, String> sigs = new HashMap<>();
        try {
            Files.createDirectories(capesDir);
            try (Stream<Path> s = Files.list(capesDir)) {
                s.filter(p -> Files.isRegularFile(p) && p.getFileName().toString().toLowerCase(Locale.ROOT).endsWith(".png"))
                        .sorted()
                        .forEach(p -> {
                            try {
                                String id = customCapeId(p.getFileName().toString());
                                long size = Files.size(p);
                                long mtime = Files.getLastModifiedTime(p).toMillis();
                                sigs.put(id, size + ":" + mtime);
                            } catch (Exception ignored) {}
                        });
            }
        } catch (Exception ignored) {}
        return sigs;
    }

    public void rescanCustomCapes() {
        Map<String, String> sigs = new HashMap<>();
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
                                String id = customCapeId(fn);
                                allItems.add(new CosmeticItem(
                                        id, base, base, CosmeticCategory.CLOAK, "custom",
                                        0xFF38BDF8, 0xFF1E293B, false, p.toAbsolutePath().toString()
                                ));
                                try {
                                    sigs.put(id, Files.size(p) + ":" + Files.getLastModifiedTime(p).toMillis());
                                } catch (Exception ignored) {}
                            });
                }
            } catch (Exception ignored) {}
            customCapeSignatures.clear();
            customCapeSignatures.putAll(sigs);
        }
    }

    /**
     * Checks config/aetherium/capes/ for added, modified, or deleted PNG files.
     * If any changed, rescans immediately and notifies onCustomCapeChanged for each affected ID.
     */
    public boolean pollCustomCapesIfChanged() {
        Map<String, String> current = scanCapeSignatures();
        Set<String> changedIds = new HashSet<>();
        synchronized (allItems) {
            for (var e : current.entrySet()) {
                String old = customCapeSignatures.get(e.getKey());
                if (old == null || !old.equals(e.getValue())) {
                    changedIds.add(e.getKey());
                }
            }
            for (String oldId : customCapeSignatures.keySet()) {
                if (!current.containsKey(oldId)) {
                    changedIds.add(oldId);
                }
            }
        }
        if (changedIds.isEmpty()) return false;
        rescanCustomCapes();
        Consumer<String> cb = onCustomCapeChanged;
        if (cb != null) {
            for (String id : changedIds) {
                try { cb.accept(id); } catch (Throwable ignored) {}
            }
        }
        return true;
    }

    public synchronized void startCapeWatcher() {
        if (watching) return;
        try {
            Files.createDirectories(capesDir);
            WatchService ws = FileSystems.getDefault().newWatchService();
            capesDir.register(ws,
                    StandardWatchEventKinds.ENTRY_CREATE,
                    StandardWatchEventKinds.ENTRY_MODIFY,
                    StandardWatchEventKinds.ENTRY_DELETE);
            this.watchService = ws;
            this.watching = true;
            Thread t = new Thread(() -> {
                while (watching) {
                    WatchKey key;
                    try {
                        key = ws.take();
                    } catch (Throwable ignored) {
                        break;
                    }
                    boolean relevant = false;
                    for (WatchEvent<?> ev : key.pollEvents()) {
                        Object ctx = ev.context();
                        if (ctx != null && ctx.toString().toLowerCase(Locale.ROOT).endsWith(".png")) {
                            relevant = true;
                        }
                    }
                    key.reset();
                    if (relevant) {
                        // Brief debounce so Windows finishes flushing copied/saved PNG bytes
                        try { Thread.sleep(150L); } catch (InterruptedException ignored) { break; }
                        pollCustomCapesIfChanged();
                    }
                }
            }, "aetherium-cape-watcher");
            t.setDaemon(true);
            t.start();
            this.watchThread = t;
        } catch (Throwable ignored) {
            watching = false;
        }
    }

    public synchronized void stopCapeWatcher() {
        watching = false;
        if (watchService != null) {
            try { watchService.close(); } catch (Throwable ignored) {}
            watchService = null;
        }
        if (watchThread != null) {
            watchThread.interrupt();
            watchThread = null;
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
