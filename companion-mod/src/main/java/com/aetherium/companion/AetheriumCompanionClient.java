package com.aetherium.companion;

import com.aetherium.companion.core.config.ProfileManager;
import com.aetherium.companion.core.config.WaypointManager;
import com.aetherium.companion.core.cosmetics.CosmeticManager;
import com.aetherium.companion.core.ipc.LauncherIpcClient;
import com.aetherium.companion.core.perf.CpsCounter;
import com.aetherium.companion.core.perf.FrameTimeTracker;
import com.aetherium.companion.core.servers.RecentServersStore;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.core.theme.LauncherBridgeConfig;
import com.aetherium.companion.platform.compat.ExternalHudAdapterRegistry;
import com.aetherium.companion.platform.hud.AetheriumHudInterceptor;
import com.aetherium.companion.platform.modules.BuiltInHudRenderer;
import com.aetherium.companion.platform.modules.CombatTracker;
import com.aetherium.companion.platform.modules.FreelookModule;
import com.aetherium.companion.platform.modules.FullbrightModule;
import com.aetherium.companion.platform.modules.StopwatchModule;
import com.aetherium.companion.platform.modules.ToggleSprintModule;
import com.aetherium.companion.platform.modules.ZoomModule;
import com.aetherium.companion.platform.perf.TurboPerformanceEngine;
import com.aetherium.companion.platform.ui.AetheriumDashboardScreen;
import com.aetherium.companion.platform.ui.AetheriumHudEditorScreen;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommands;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientLifecycleEvents;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElementRegistry;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.resources.Identifier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.nio.file.Path;

public final class AetheriumCompanionClient implements ClientModInitializer {
    public static final String MOD_ID = "aetherium_companion";
    public static final Logger LOGGER = LoggerFactory.getLogger(MOD_ID);

    private static AetheriumCompanionClient INSTANCE;

    private LauncherBridgeConfig bridge;
    private ProfileManager profiles;
    private CosmeticManager cosmetics;
    private RecentServersStore recentServers;
    private WaypointManager waypoints;
    private LauncherIpcClient ipcClient;
    private final CpsCounter cpsCounter = new CpsCounter();
    private final FrameTimeTracker frameTracker = new FrameTimeTracker();
    private final BuiltInHudRenderer hudRenderer = new BuiltInHudRenderer();

    private KeyMapping keyDashboard;
    private KeyMapping keyHudEditor;
    private KeyMapping keyZoom;
    private KeyMapping keyFreelook;
    private KeyMapping keyFullbright;
    private KeyMapping keyToggleSprint;
    private KeyMapping keyStopwatch;
    private KeyMapping keyQuickWaypoint;
    private KeyMapping keyToggleTranslator;
    private KeyMapping keyTranslateGoogle;
    private KeyMapping keyTranslateAi;
    private KeyMapping keyRevertTranslation;
    private com.aetherium.companion.platform.translator.ServerTranslatorService translator;

    public static AetheriumCompanionClient getInstance() {
        return INSTANCE;
    }

    public ProfileManager profiles() { return profiles; }
    public CosmeticManager cosmetics() { return cosmetics; }
    public RecentServersStore recentServers() { return recentServers; }
    public WaypointManager waypoints() { return waypoints; }
    public LauncherBridgeConfig bridge() { return bridge; }
    public LauncherIpcClient ipcClient() { return ipcClient; }
    public CpsCounter cps() { return cpsCounter; }
    public FrameTimeTracker frameTracker() { return frameTracker; }
    public BuiltInHudRenderer hudRenderer() { return hudRenderer; }
    public com.aetherium.companion.platform.translator.ServerTranslatorService translator() { return translator; }
    public KeyMapping keyTranslateGoogle() { return keyTranslateGoogle; }
    public KeyMapping keyTranslateAi() { return keyTranslateAi; }
    public KeyMapping keyRevertTranslation() { return keyRevertTranslation; }

    public java.util.List<KeyMapping> getAllKeyMappings() {
        return java.util.List.of(keyDashboard, keyHudEditor, keyZoom, keyFreelook, keyFullbright, keyToggleSprint,
                keyStopwatch, keyQuickWaypoint, keyToggleTranslator, keyTranslateGoogle, keyTranslateAi, keyRevertTranslation);
    }

    public static int getKeyCode(KeyMapping km) {
        if (km == null) return -1;
        try {
            InputConstants.Key bound = KeyMappingHelper.getBoundKeyOf(km);
            return bound != null && bound.getType() == InputConstants.Type.KEYBOARD ? bound.getValue() : -1;
        } catch (Throwable ignored) {
            return -1;
        }
    }

    public static String getKeyLabel(KeyMapping km, String fallback) {
        if (km == null) return fallback;
        try {
            String s = km.getTranslatedKeyMessage().getString();
            return (s == null || s.isBlank()) ? fallback : s.toUpperCase(java.util.Locale.ROOT);
        } catch (Throwable ignored) {
            return fallback;
        }
    }

    public boolean isVietnamese() {
        String code = profiles.state().languageOverride;
        if (code == null || code.isBlank()) {
            Minecraft mc = Minecraft.getInstance();
            if (mc != null && mc.getLanguageManager() != null) {
                code = mc.getLanguageManager().getSelected();
            }
        }
        if (code == null || code.isBlank()) {
            code = bridge != null ? bridge.language : "en_us";
        }
        return code != null && code.toLowerCase(java.util.Locale.ROOT).startsWith("vi");
    }

    public AetherTheme activeTheme() {
        String override = profiles.state().themeOverride;
        AetherTheme base = (override != null && !override.isBlank())
                ? AetherTheme.byId(override)
                : bridge.resolveTheme();
        if (profiles.state().syncThemeWithWallpaper) {
            return com.aetherium.companion.platform.render.AetheriumWallpaperManager
                    .applyWallpaperColors(base, profiles.state().wallpaperId);
        }
        return base;
    }

    @Override
    public void onInitializeClient() {
        INSTANCE = this;
        Path configDir = FabricLoader.getInstance().getConfigDir().resolve("aetherium");
        bridge = LauncherBridgeConfig.load(configDir.resolve("launcher_bridge.json"));
        profiles = new ProfileManager(configDir);
        profiles.load();
        com.aetherium.companion.core.i18n.AetherI18n.setMcTranslator(
                key -> net.minecraft.locale.Language.getInstance().getOrDefault(key)
        );
        com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.start();
        translator = new com.aetherium.companion.platform.translator.ServerTranslatorService(configDir);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            if (translator != null) translator.flushAndShutdown();
        }, "aetherium-translator-flush"));
        com.aetherium.companion.core.i18n.AetherI18n.setOverride(profiles.state().languageOverride);
        cosmetics = new CosmeticManager(configDir);
        cosmetics.setOnCustomCapeChanged(com.aetherium.companion.platform.cosmetics.CosmeticTextureRegistry::invalidateCustomCape);
        cosmetics.load();
        recentServers = new RecentServersStore(configDir.resolve("recent_servers.json"));
        recentServers.load();
        waypoints = new WaypointManager(configDir.resolve("waypoints.json"));
        waypoints.load();
        ipcClient = new LauncherIpcClient(bridge);

        registerKeybinds();
        registerCommands();

        // Single batched HUD render pass for all built-in Aetherium modules
        HudElementRegistry.addLast(
                Identifier.fromNamespaceAndPath(MOD_ID, "hud_root"),
                (graphics, deltaTracker) -> hudRenderer.extractHud(graphics, Minecraft.getInstance(), this)
        );

        ClientLifecycleEvents.CLIENT_STARTED.register(mc -> {
            AetheriumHudInterceptor.wrapAllDiscoveredLayers();
            ExternalHudAdapterRegistry.ensureInitialized();
            com.aetherium.companion.platform.cosmetics.PublicCapeProvider.requestLocalPlayerCape(mc, cosmetics);
            var st = profiles.state();
            com.aetherium.companion.platform.render.AetheriumFontManager.applyConfiguredFonts(
                    mc, st.hudFontId, st.uiFontId, st.minecraftFontId, st.fontSize);
            LOGGER.info("Aetherium Companion initialized (theme={}, ipc={}, layers={})",
                    activeTheme().id, ipcClient.isConnected(), AetheriumHudInterceptor.getKnownLayerIdStrings().size());
        });

        ClientTickEvents.START_CLIENT_TICK.register(ToggleSprintModule::tick);
        ClientTickEvents.END_CLIENT_TICK.register(this::onEndClientTick);
    }

    private void registerKeybinds() {
        KeyMapping.Category cat = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));
        keyDashboard = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.dashboard", InputConstants.Type.KEYBOARD, InputConstants.KEY_RSHIFT, cat));
        keyHudEditor = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.hud_editor", InputConstants.Type.KEYBOARD, InputConstants.KEY_RCONTROL, cat));
        keyZoom = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.zoom", InputConstants.Type.KEYBOARD, InputConstants.KEY_C, cat));
        keyFreelook = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.freelook", InputConstants.Type.KEYBOARD, InputConstants.KEY_LALT, cat));
        keyFullbright = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.fullbright", InputConstants.Type.KEYBOARD, InputConstants.KEY_G, cat));
        keyToggleSprint = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.toggle_sprint", InputConstants.Type.KEYBOARD, InputConstants.KEY_I, cat));
        keyStopwatch = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.stopwatch", InputConstants.Type.KEYBOARD, InputConstants.KEY_K, cat));
        keyQuickWaypoint = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.quick_waypoint", InputConstants.Type.KEYBOARD, InputConstants.KEY_N, cat));
        keyToggleTranslator = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.toggle_translator", InputConstants.Type.KEYBOARD, InputConstants.KEY_J, cat));
        keyTranslateGoogle = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.translate_google", InputConstants.Type.KEYBOARD, InputConstants.KEY_G, cat));
        keyTranslateAi = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.translate_ai", InputConstants.Type.KEYBOARD, InputConstants.KEY_X, cat));
        keyRevertTranslation = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.revert_translation", InputConstants.Type.KEYBOARD, InputConstants.KEY_V, cat));
    }

    private void registerCommands() {
        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) -> {
            dispatcher.register(ClientCommands.literal("aetherium")
                    .executes(ctx -> {
                        Minecraft mc = Minecraft.getInstance();
                        mc.execute(() -> mc.gui.setScreen(new AetheriumDashboardScreen()));
                        return 1;
                    })
                    .then(ClientCommands.literal("hud")
                            .executes(ctx -> {
                                Minecraft mc = Minecraft.getInstance();
                                mc.execute(() -> mc.gui.setScreen(new AetheriumHudEditorScreen(null)));
                                return 1;
                            }))
                    .then(ClientCommands.literal("translate_msg")
                            .then(ClientCommands.argument("id", com.mojang.brigadier.arguments.IntegerArgumentType.integer())
                                    .executes(ctx -> {
                                        int id = com.mojang.brigadier.arguments.IntegerArgumentType.getInteger(ctx, "id");
                                        if (translator != null) {
                                            Minecraft.getInstance().execute(() -> translator.toggleChatMessage(id));
                                        }
                                        return 1;
                                    }))));
        });
    }

    private void onEndClientTick(Minecraft mc) {
        CombatTracker.tick(mc);
        TurboPerformanceEngine.tickWindow(profiles.state());
        if (mc.gui.screen() == null) {
            while (keyDashboard.consumeClick()) {
                mc.gui.setScreen(new AetheriumDashboardScreen());
            }
            while (keyHudEditor.consumeClick()) {
                mc.gui.setScreen(new AetheriumHudEditorScreen(null));
            }
            while (keyFullbright.consumeClick()) {
                FullbrightModule.toggle();
            }
            while (keyToggleSprint.consumeClick()) {
                ToggleSprintModule.toggleSprint();
            }
            while (keyStopwatch.consumeClick()) {
                if (InputConstants.isKeyDown(InputConstants.KEY_LSHIFT) || InputConstants.isKeyDown(InputConstants.KEY_RSHIFT)) {
                    StopwatchModule.reset();
                } else {
                    StopwatchModule.toggle();
                }
            }
            while (keyQuickWaypoint.consumeClick()) {
                if (mc.player != null && mc.level != null) {
                    String dim = mc.level.dimension().identifier().toString();
                    waypoints.add("WP #" + (waypoints.all().size() + 1), dim,
                            mc.player.getBlockX(), mc.player.getBlockY(), mc.player.getBlockZ(), activeTheme().accent);
                }
            }
            while (keyToggleTranslator.consumeClick()) {
                var tc = profiles.active().modules.get("server_translator");
                if (tc != null) {
                    tc.enabled = !tc.enabled;
                    profiles.save();
                    if (mc.player != null) {
                        boolean vi = isVietnamese();
                        String msg = vi
                                ? (tc.enabled ? "Dịch Server: BẬT" : "Dịch Server: TẮT")
                                : (tc.enabled ? "Server Translator: ON" : "Server Translator: OFF");
                        mc.player.sendOverlayMessage(net.minecraft.network.chat.Component.literal(msg));
                    }
                }
            }
            ZoomModule.setKeyHeld(isHeld(keyZoom));
            FreelookModule.setKeyHeld(mc, isHeld(keyFreelook));
        } else {
            ZoomModule.setKeyHeld(false);
            FreelookModule.setKeyHeld(mc, false);
        }
    }

    private static boolean isHeld(KeyMapping km) {
        if (km.isDown()) return true;
        try {
            InputConstants.Key bound = KeyMappingHelper.getBoundKeyOf(km);
            if (bound != null && bound.getType() == InputConstants.Type.KEYBOARD && bound.getValue() > 0) {
                return InputConstants.isKeyDown(bound.getValue());
            }
        } catch (Throwable ignored) {}
        return false;
    }
}
