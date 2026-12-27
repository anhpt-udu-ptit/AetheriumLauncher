package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticModelData;
import net.minecraft.resources.Identifier;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Lazy in-memory cache for compiled 3D cosmetic models and their packed atlas textures.
 */
public final class CosmeticModelRegistry {
    private static final Map<String, CosmeticModelData> MODEL_CACHE = new ConcurrentHashMap<>();
    private static final Map<String, Identifier> TEX_CACHE = new ConcurrentHashMap<>();
    private static final CosmeticModelData MISSING = new CosmeticModelData();

    private CosmeticModelRegistry() {}

    public static CosmeticModelData getModel(String modelId) {
        if (modelId == null || modelId.isBlank()) return null;
        CosmeticModelData cached = MODEL_CACHE.computeIfAbsent(modelId, id -> {
            CosmeticModelData loaded = CosmeticModelData.loadFromResource(id);
            return loaded != null ? loaded : MISSING;
        });
        return cached == MISSING ? null : cached;
    }

    public static Identifier getTexture(String modelId) {
        return TEX_CACHE.computeIfAbsent(modelId,
                id -> Identifier.fromNamespaceAndPath(AetheriumCompanionClient.MOD_ID, "cosmetics/textures/" + id + ".png"));
    }
}
