package com.aetherium.companion.core.translator;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;

import java.lang.reflect.Type;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Thread-safe persistent LRU cache for server translations (max 10,000 templates).
 * Key format: "<targetLang>|<template>".
 */
public final class TranslationCache {
    public static final int MAX_ENTRIES = 10_000;
    private static final Gson GSON = new GsonBuilder().create();
    private static final Type MAP_TYPE = new TypeToken<LinkedHashMap<String, String>>() {}.getType();

    private final Path file;
    private final Map<String, String> map;
    private volatile boolean dirty = false;

    public TranslationCache(Path file) {
        this(file, MAX_ENTRIES);
    }

    public TranslationCache(Path file, int maxEntries) {
        this.file = file;
        this.map = Collections.synchronizedMap(new LinkedHashMap<>(256, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, String> eldest) {
                return size() > maxEntries;
            }
        });
    }

    public static String makeKey(String targetLang, String template) {
        return (targetLang == null ? "vi" : targetLang) + "|" + template;
    }

    public String get(String targetLang, String template) {
        return map.get(makeKey(targetLang, template));
    }

    public void put(String targetLang, String template, String translatedTemplate) {
        if (template == null || translatedTemplate == null) return;
        map.put(makeKey(targetLang, template), translatedTemplate);
        dirty = true;
    }

    public int size() {
        return map.size();
    }

    public void clear() {
        map.clear();
        dirty = true;
        saveIfDirty();
    }

    public synchronized void load() {
        try {
            if (!Files.isRegularFile(file)) return;
            Map<String, String> loaded = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), MAP_TYPE);
            if (loaded != null) {
                synchronized (map) {
                    map.putAll(loaded);
                }
            }
            dirty = false;
        } catch (Throwable ignored) {}
    }

    public synchronized void saveIfDirty() {
        if (!dirty) return;
        try {
            Files.createDirectories(file.getParent());
            Map<String, String> snapshot;
            synchronized (map) {
                snapshot = new LinkedHashMap<>(map);
            }
            Path tmp = file.resolveSibling(file.getFileName().toString() + ".tmp");
            Files.writeString(tmp, GSON.toJson(snapshot), StandardCharsets.UTF_8);
            try {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException ignored) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
            dirty = false;
        } catch (Throwable ignored) {}
    }
}
