package com.aetherium.companion.platform.compat;

import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.entrypoint.EntrypointContainer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;

import java.lang.reflect.Method;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

/**
 * Universal zero-dependency config & ModToggle bridge.
 * Discovers every mod's ModMenuApi entrypoint and OneConfig ModToggle via soft reflection.
 */
public final class ModConfigBridge {
    private static boolean scanned = false;
    private static final Map<String, Function<Screen, Screen>> CONFIG_FACTORIES = new HashMap<>();
    private static final Map<String, Object> MOD_TOGGLES = new HashMap<>();

    private ModConfigBridge() {}

    public static void ensureScanned() {
        if (scanned) return;
        scanned = true;
        scanModMenuEntrypoints();
        scanOneConfigModToggles();
    }

    public static boolean hasConfig(String modId) {
        ensureScanned();
        return CONFIG_FACTORIES.containsKey(modId);
    }

    public static Set<String> getConfigModIds() {
        ensureScanned();
        return CONFIG_FACTORIES.keySet();
    }

    public static boolean openConfig(String modId, Screen parent) {
        ensureScanned();
        Function<Screen, Screen> factory = CONFIG_FACTORIES.get(modId);
        if (factory == null) return false;
        try {
            Screen target = factory.apply(parent);
            if (target != null) {
                Minecraft.getInstance().gui.setScreen(target);
                return true;
            }
        } catch (Throwable ignored) {
            return false;
        }
        return false;
    }

    public static boolean supportsModToggle(String modId) {
        ensureScanned();
        return MOD_TOGGLES.containsKey(modId);
    }

    public static boolean isModToggleEnabled(String modId) {
        ensureScanned();
        Object toggle = MOD_TOGGLES.get(modId);
        if (toggle == null) return true;
        try {
            Method m = toggle.getClass().getMethod("isEnabled");
            return Boolean.TRUE.equals(m.invoke(toggle));
        } catch (Throwable ignored) {
            return true;
        }
    }

    public static boolean setModToggleEnabled(String modId, boolean enabled) {
        ensureScanned();
        Object toggle = MOD_TOGGLES.get(modId);
        if (toggle == null) return false;
        try {
            Method m = toggle.getClass().getMethod("setEnabled", boolean.class);
            m.invoke(toggle, enabled);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static void scanModMenuEntrypoints() {
        try {
            var containers = FabricLoader.getInstance().getEntrypointContainers("modmenu", Object.class);
            for (EntrypointContainer<Object> container : containers) {
                String modId = container.getProvider().getMetadata().getId();
                Object api;
                try {
                    api = container.getEntrypoint();
                } catch (Throwable ignored) {
                    continue;
                }
                if (api == null) continue;
                try {
                    Method getFactory = api.getClass().getMethod("getModConfigScreenFactory");
                    Object factory = getFactory.invoke(api);
                    if (factory != null) {
                        CONFIG_FACTORIES.putIfAbsent(modId, wrapFactory(factory));
                    }
                } catch (Throwable ignored) {}

                try {
                    Method getProvided = api.getClass().getMethod("getProvidedConfigScreenFactories");
                    Object mapObj = getProvided.invoke(api);
                    if (mapObj instanceof Map<?, ?> map) {
                        for (Map.Entry<?, ?> e : map.entrySet()) {
                            if (e.getKey() instanceof String k && e.getValue() != null) {
                                CONFIG_FACTORIES.putIfAbsent(k, wrapFactory(e.getValue()));
                            }
                        }
                    }
                } catch (Throwable ignored) {}
            }
        } catch (Throwable ignored) {}
    }

    private static Function<Screen, Screen> wrapFactory(Object factory) {
        return parent -> {
            try {
                Method create = factory.getClass().getMethod("create", Screen.class);
                Object res = create.invoke(factory, parent);
                return res instanceof Screen s ? s : null;
            } catch (Throwable ignored) {
                return null;
            }
        };
    }

    private static void scanOneConfigModToggles() {
        for (String epName : new String[]{"oneconfig-mod-toggle", "oneconfig:mod_toggle"}) {
            try {
                var containers = FabricLoader.getInstance().getEntrypointContainers(epName, Object.class);
                for (EntrypointContainer<Object> container : containers) {
                    String modId = container.getProvider().getMetadata().getId();
                    try {
                        Object entry = container.getEntrypoint();
                        if (entry != null) {
                            MOD_TOGGLES.putIfAbsent(modId, entry);
                        }
                    } catch (Throwable ignored) {}
                }
            } catch (Throwable ignored) {}
        }
    }
}
