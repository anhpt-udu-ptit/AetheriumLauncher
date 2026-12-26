package com.aetherium.companion.core.servers;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;

import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Atomic JSON store for recently joined server IPs & timestamps.
 */
public final class RecentServersStore {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Type MAP_TYPE = new TypeToken<Map<String, Long>>() {}.getType();

    private final Path file;
    private Map<String, Long> timestamps = new LinkedHashMap<>();

    public RecentServersStore(Path file) {
        this.file = file;
    }

    public void load() {
        try {
            if (Files.isRegularFile(file)) {
                Map<String, Long> loaded = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), MAP_TYPE);
                if (loaded != null) {
                    timestamps = new LinkedHashMap<>(loaded);
                }
            }
        } catch (Exception ignored) {
            timestamps = new LinkedHashMap<>();
        }
    }

    public void recordJoin(String ip) {
        if (ip == null || ip.isBlank()) return;
        String key = ip.trim().toLowerCase(Locale.ROOT);
        timestamps.put(key, System.currentTimeMillis());
        save();
    }

    public long lastJoined(String ip) {
        if (ip == null || ip.isBlank()) return 0L;
        return timestamps.getOrDefault(ip.trim().toLowerCase(Locale.ROOT), 0L);
    }

    public List<String> getRecentIps(int limit) {
        List<Map.Entry<String, Long>> entries = new ArrayList<>(timestamps.entrySet());
        entries.sort(Comparator.comparingLong((Map.Entry<String, Long> e) -> e.getValue()).reversed());
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, Long> e : entries) {
            out.add(e.getKey());
            if (out.size() >= limit) break;
        }
        return out;
    }

    public void save() {
        try {
            if (file.getParent() != null) Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling(file.getFileName().toString() + ".tmp");
            Files.writeString(tmp, GSON.toJson(timestamps), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ignored) {}
    }

    public static String formatAgo(long epochMs, boolean vi) {
        if (epochMs <= 0L) return "";
        long diffSec = Math.max(0L, (System.currentTimeMillis() - epochMs) / 1000L);
        if (diffSec < 60L) return vi ? "Vừa xong" : "Just now";
        long mins = diffSec / 60L;
        if (mins < 60L) return vi ? (mins + " phút trước") : (mins + "m ago");
        long hours = mins / 60L;
        if (hours < 24L) return vi ? (hours + " giờ trước") : (hours + "h ago");
        long days = hours / 24L;
        return vi ? (days + " ngày trước") : (days + "d ago");
    }
}
