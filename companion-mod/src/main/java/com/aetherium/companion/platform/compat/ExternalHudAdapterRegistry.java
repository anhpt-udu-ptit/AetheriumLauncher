package com.aetherium.companion.platform.compat;

import com.aetherium.companion.platform.hud.AetheriumHudInterceptor;
import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.resources.Identifier;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Registry of soft adapters for popular SkyBlock/Fabric GUI mods plus a dynamic catch-all
 * surfacing every other installed mod that registers a HUD layer or ModMenu config screen.
 */
public final class ExternalHudAdapterRegistry {
    private static final List<ExternalHudAdapter> ADAPTERS = new ArrayList<>();
    private static boolean initialized = false;

    private ExternalHudAdapterRegistry() {}

    public static void ensureInitialized() {
        if (initialized) return;
        initialized = true;
        ADAPTERS.clear();

        // SkyBlock & popular GUI mods (soft command / reflection / ModConfigBridge / intercepted layers)
        register(soft("skyblocker", "Skyblocker", "SkyBlock", "skyblocker hud"));
        register(skyblockerBarsAdapter());
        register(skyHanniAdapter());
        register(soft("customscoreboard", "CustomScoreboard", "SkyBlock", null));
        register(soft("odin", "Odin", "SkyBlock", "odin"));
        register(soft("skyocean", "SkyOcean", "SkyBlock", null));
        register(soft("feesh", "Feesh", "SkyBlock", null));
        register(soft("sbo", "SBO", "SkyBlock", null));
        register(soft("oneconfig", "OneConfig", "Client Suite", "oneconfig"));

        // General Fabric HUD / rendering mods
        register(soft("jade", "Jade", "HUD", null));
        register(soft("xaerominimap", "Xaero's Minimap", "HUD", null));
        register(soft("minihud", "MiniHUD", "HUD", null));
        register(soft("betterf3", "BetterF3", "HUD", null));
        register(soft("appleskin", "AppleSkin", "HUD", null));
        register(soft("sodium", "Sodium", "Performance", null));
        register(soft("iris", "Iris Shaders", "Performance", null));
        register(soft("gnetum", "Gnetum", "Performance", null));
    }

    public static void register(ExternalHudAdapter adapter) {
        ADAPTERS.add(adapter);
    }

    /**
     * Returns all known loaded adapters PLUS dynamic catch-all entries for any other mod
     * that either registers a HudElementRegistry layer or provides a ModMenu config screen.
     */
    public static List<ExternalHudAdapter> getAllLoadedWithCatchAll() {
        ensureInitialized();
        ModConfigBridge.ensureScanned();

        Map<String, ExternalHudAdapter> byId = new LinkedHashMap<>();
        for (ExternalHudAdapter a : ADAPTERS) {
            if (a.isLoaded()) {
                byId.put(a.modId(), a);
            }
        }

        // Dynamic catch-all: any mod with intercepted HUD layers
        for (String layerId : AetheriumHudInterceptor.getKnownLayerIdStrings()) {
            if (AetheriumHudInterceptor.isVanillaLayer(layerId)) continue;
            int colon = layerId.indexOf(':');
            if (colon <= 0) continue;
            String ns = layerId.substring(0, colon);
            if (!byId.containsKey(ns) && FabricLoader.getInstance().isModLoaded(ns)) {
                byId.put(ns, dynamicForMod(ns, "HUD (Auto)"));
            }
        }

        // Dynamic catch-all: any mod with a ModMenuApi config screen
        for (String modId : ModConfigBridge.getConfigModIds()) {
            if (!byId.containsKey(modId) && FabricLoader.getInstance().isModLoaded(modId)) {
                byId.put(modId, dynamicForMod(modId, "Config GUI"));
            }
        }

        return new ArrayList<>(byId.values());
    }

    private static ExternalHudAdapter dynamicForMod(String modId, String category) {
        String name = FabricLoader.getInstance().getModContainer(modId)
                .map(ModContainer::getMetadata)
                .map(m -> m.getName())
                .orElse(modId);
        return soft(modId, name, category, null);
    }

    private static ExternalHudAdapter soft(String modId, String displayName, String category, String nativeHudCommand) {
        return new ExternalHudAdapter() {
            @Override public String modId() { return modId; }
            @Override public String displayName() { return displayName; }
            @Override public String category() { return category; }
            @Override public boolean isLoaded() { return FabricLoader.getInstance().isModLoaded(modId); }
            @Override public boolean hasNativeHudEditor() { return nativeHudCommand != null && !nativeHudCommand.isBlank(); }

            @Override
            public boolean openNativeHudEditor(Screen parent) {
                if (!hasNativeHudEditor()) return false;
                Minecraft mc = Minecraft.getInstance();
                if (mc.player != null && mc.player.connection != null) {
                    mc.gui.setScreen(null);
                    mc.player.connection.sendCommand(nativeHudCommand);
                    return true;
                }
                return false;
            }

            @Override
            public boolean openConfig(Screen parent) {
                return ModConfigBridge.openConfig(modId, parent);
            }

            @Override
            public List<Identifier> getInterceptedHudLayers() {
                return AetheriumHudInterceptor.getLayersForNamespace(modId);
            }
        };
    }

    private static ExternalHudAdapter skyblockerBarsAdapter() {
        return new ExternalHudAdapter() {
            @Override public String modId() { return "skyblocker_bars"; }
            @Override public String displayName() { return "Skyblocker Bars"; }
            @Override public String category() { return "SkyBlock"; }
            @Override public boolean isLoaded() { return FabricLoader.getInstance().isModLoaded("skyblocker"); }
            @Override public boolean hasNativeHudEditor() { return true; }

            @Override
            public boolean openNativeHudEditor(Screen parent) {
                Minecraft mc = Minecraft.getInstance();
                try {
                    Class<?> fsbCls = Class.forName("de.hysky.skyblocker.skyblock.fancybars.FancyStatusBars");
                    Object fsbInst = fsbCls.getField("INSTANCE").get(null);
                    Class<?> scrCls = Class.forName("de.hysky.skyblocker.skyblock.fancybars.StatusBarsConfigScreen");
                    Screen scr = (Screen) scrCls.getConstructor(fsbCls).newInstance(fsbInst);
                    mc.gui.setScreen(scr);
                    return true;
                } catch (Throwable ignored) {
                    if (mc.player != null && mc.player.connection != null) {
                        mc.gui.setScreen(null);
                        mc.player.connection.sendCommand("skyblocker bars");
                        return true;
                    }
                    return false;
                }
            }

            @Override
            public boolean openConfig(Screen parent) {
                return ModConfigBridge.openConfig("skyblocker", parent);
            }

            @Override
            public List<Identifier> getInterceptedHudLayers() {
                return List.of();
            }
        };
    }

    private static ExternalHudAdapter skyHanniAdapter() {
        return new ExternalHudAdapter() {
            @Override public String modId() { return "skyhanni"; }
            @Override public String displayName() { return "SkyHanni"; }
            @Override public String category() { return "SkyBlock"; }
            @Override public boolean isLoaded() { return FabricLoader.getInstance().isModLoaded("skyhanni"); }
            @Override public boolean hasNativeHudEditor() { return true; }

            @Override
            public boolean openNativeHudEditor(Screen parent) {
                Minecraft mc = Minecraft.getInstance();
                try {
                    Class<?> cls = Class.forName("at.hannibal2.skyhanni.data.GuiEditManager");
                    java.lang.reflect.Method m = cls.getMethod("openGuiPositionEditor", boolean.class);
                    mc.execute(() -> {
                        try {
                            m.invoke(null, false);
                        } catch (Throwable ignored) {}
                    });
                    return true;
                } catch (Throwable ignored) {
                    if (mc.player != null && mc.player.connection != null) {
                        mc.gui.setScreen(null);
                        mc.player.connection.sendCommand("sh gui");
                        return true;
                    }
                    return false;
                }
            }

            @Override
            public boolean openConfig(Screen parent) {
                return ModConfigBridge.openConfig("skyhanni", parent);
            }

            @Override
            public List<Identifier> getInterceptedHudLayers() {
                return AetheriumHudInterceptor.getLayersForNamespace("skyhanni");
            }
        };
    }
}
