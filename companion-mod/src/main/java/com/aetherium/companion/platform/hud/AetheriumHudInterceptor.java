package com.aetherium.companion.platform.hud;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.hud.HudTransform;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElement;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.fabric.impl.client.rendering.hud.HudElementRegistryImpl;
import net.fabricmc.fabric.impl.client.rendering.hud.HudLayer;
import net.minecraft.resources.Identifier;
import org.joml.Matrix3x2fStack;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Intercepts all Fabric API HudElementRegistry layers (including Vanilla HUD layers)
 * using HudElementRegistry.replaceElement so Gnetum's @WrapMethod on RootLayer stays 100% intact.
 */
public final class AetheriumHudInterceptor {
    private static final Set<Identifier> KNOWN_LAYERS = new LinkedHashSet<>();
    private static final Set<Identifier> WRAPPED_LAYERS = new LinkedHashSet<>();

    private AetheriumHudInterceptor() {}

    public static void recordLayerId(Identifier id) {
        if (id == null) return;
        if (AetheriumCompanionClient.MOD_ID.equals(id.getNamespace())) return;
        KNOWN_LAYERS.add(id);
    }

    public static Set<String> getKnownLayerIdStrings() {
        Set<String> out = new LinkedHashSet<>();
        for (Identifier id : KNOWN_LAYERS) {
            out.add(id.toString());
        }
        return Collections.unmodifiableSet(out);
    }

    public static List<Identifier> getLayersForNamespace(String namespace) {
        List<Identifier> out = new ArrayList<>();
        for (Identifier id : KNOWN_LAYERS) {
            if (id.getNamespace().equals(namespace)) {
                out.add(id);
            }
        }
        return out;
    }

    public static boolean isVanillaLayer(String idStr) {
        return idStr != null && idStr.startsWith("minecraft:");
    }

    public static void wrapAllDiscoveredLayers() {
        collectFromRegistryImpl();
        for (Identifier id : new ArrayList<>(KNOWN_LAYERS)) {
            if (WRAPPED_LAYERS.contains(id)) continue;
            if (AetheriumCompanionClient.MOD_ID.equals(id.getNamespace())) continue;
            try {
                final String idStr = id.toString();
                HudElementRegistry.replaceElement(id, original -> wrapElement(idStr, original));
                WRAPPED_LAYERS.add(id);
            } catch (Throwable ignored) {
                // Skip layers that were removed or cannot be wrapped.
            }
        }
    }

    private static HudElement wrapElement(String idStr, HudElement original) {
        return (graphics, deltaTracker) -> {
            AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
            if (client == null) {
                original.extractRenderState(graphics, deltaTracker);
                return;
            }
            // Suppress Vanilla crosshair when Aetherium Custom Crosshair is enabled
            if ("minecraft:crosshair".equals(idStr)) {
                var xh = client.profiles().active().modules.get("crosshair");
                if (xh != null && xh.enabled) return;
            }
            HudTransform tf = client.profiles().active().externalLayers.get(idStr);
            if (tf != null && tf.muted) {
                return;
            }
            boolean capture = GuiBoundsCapture.isCapturing();
            if (capture) {
                GuiBoundsCapture.beginLayer(idStr);
            }
            boolean pushed = false;
            if (tf != null && tf.hasOffsetOrScale()) {
                Matrix3x2fStack pose = graphics.pose();
                pose.pushMatrix();
                pose.translate(tf.dx, tf.dy);
                if (Math.abs(tf.scale - 1f) > 0.005f) {
                    pose.scale(tf.scale, tf.scale);
                }
                pushed = true;
            }
            try {
                original.extractRenderState(graphics, deltaTracker);
            } finally {
                if (pushed) {
                    graphics.pose().popMatrix();
                }
                if (capture) {
                    GuiBoundsCapture.endLayer(idStr);
                }
            }
        };
    }

    private static void collectFromRegistryImpl() {
        try {
            for (HudElementRegistryImpl.RootLayer root : HudElementRegistryImpl.ROOT_ELEMENTS.values()) {
                for (HudLayer layer : root.layers()) {
                    recordLayerId(layer.id());
                }
            }
            for (String fieldName : new String[]{"FIRST", "LAST"}) {
                try {
                    Field f = HudElementRegistryImpl.class.getDeclaredField(fieldName);
                    f.setAccessible(true);
                    Object obj = f.get(null);
                    if (obj instanceof HudElementRegistryImpl.RootLayer rl) {
                        for (HudLayer layer : rl.layers()) {
                            recordLayerId(layer.id());
                        }
                    }
                } catch (Throwable ignored) {}
            }
        } catch (Throwable ignored) {}
    }
}
