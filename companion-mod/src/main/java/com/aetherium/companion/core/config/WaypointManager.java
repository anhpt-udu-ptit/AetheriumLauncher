package com.aetherium.companion.core.config;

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
import java.util.Collections;
import java.util.List;
import java.util.UUID;

/**
 * Pure-Java Waypoint storage with atomic JSON persistence.
 */
public final class WaypointManager {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final Type LIST_TYPE = new TypeToken<List<Waypoint>>() {}.getType();

    public static final class Waypoint {
        public String id;
        public String name;
        public String dimension;
        public int x;
        public int y;
        public int z;
        public int color;
        public boolean enabled;

        public Waypoint() {}

        public Waypoint(String id, String name, String dimension, int x, int y, int z, int color, boolean enabled) {
            this.id = id;
            this.name = name;
            this.dimension = dimension;
            this.x = x;
            this.y = y;
            this.z = z;
            this.color = color;
            this.enabled = enabled;
        }
    }

    private final Path file;
    private List<Waypoint> waypoints = new ArrayList<>();

    public WaypointManager(Path file) {
        this.file = file;
    }

    public void load() {
        try {
            if (Files.isRegularFile(file)) {
                List<Waypoint> loaded = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), LIST_TYPE);
                if (loaded != null) waypoints = new ArrayList<>(loaded);
            }
        } catch (Exception ignored) {
            waypoints = new ArrayList<>();
        }
    }

    public List<Waypoint> all() {
        return Collections.unmodifiableList(waypoints);
    }

    public List<Waypoint> listForDimension(String dim) {
        if (dim == null) return List.of();
        List<Waypoint> out = new ArrayList<>();
        for (Waypoint wp : waypoints) {
            if (wp != null && wp.enabled && dim.equalsIgnoreCase(wp.dimension)) {
                out.add(wp);
            }
        }
        return out;
    }

    public Waypoint add(String name, String dim, int x, int y, int z, int color) {
        String id = UUID.randomUUID().toString().substring(0, 8);
        String label = (name == null || name.isBlank()) ? ("WP #" + (waypoints.size() + 1)) : name.trim();
        Waypoint wp = new Waypoint(id, label, dim, x, y, z, color, true);
        waypoints.add(wp);
        save();
        return wp;
    }

    public boolean toggle(String id) {
        for (Waypoint wp : waypoints) {
            if (wp.id.equals(id)) {
                wp.enabled = !wp.enabled;
                save();
                return true;
            }
        }
        return false;
    }

    public boolean remove(String id) {
        boolean removed = waypoints.removeIf(w -> w.id.equals(id));
        if (removed) save();
        return removed;
    }

    public void save() {
        try {
            if (file.getParent() != null) Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling(file.getFileName().toString() + ".tmp");
            Files.writeString(tmp, GSON.toJson(waypoints), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ex) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception ignored) {}
    }
}
