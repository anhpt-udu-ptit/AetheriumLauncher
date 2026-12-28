package com.aetherium.companion;

import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.config.ProfileManager;
import com.aetherium.companion.core.i18n.AetherI18n;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import com.aetherium.companion.platform.ui.TranslatorSettingsScreen;
import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.brigadier.arguments.IntegerArgumentType;
import com.mojang.brigadier.arguments.StringArgumentType;
import net.fabricmc.api.ClientModInitializer;
import net.fabricmc.fabric.api.client.command.v2.ClientCommandRegistrationCallback;
import net.fabricmc.fabric.api.client.command.v2.ClientCommands;
import net.fabricmc.fabric.api.client.event.lifecycle.v1.ClientTickEvents;
import net.fabricmc.fabric.api.client.keymapping.v1.KeyMappingHelper;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.locale.Language;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

import java.nio.file.Path;
import java.util.Locale;

public final class AetheriumCompanionClient implements ClientModInitializer {
    public static final String MOD_ID = "aetherium_companion";

    private static AetheriumCompanionClient INSTANCE;

    private ProfileManager profiles;
    private ServerTranslatorService translator;
    private KeyMapping keyToggleTranslator;
    private KeyMapping keyOpenSettings;
    private KeyMapping keyTranslateGoogle;
    private KeyMapping keyTranslateAi;
    private KeyMapping keyRevertTranslation;

    public static AetheriumCompanionClient getInstance() { return INSTANCE; }
    public ProfileManager profiles() { return profiles; }
    public ServerTranslatorService translator() { return translator; }
    public KeyMapping keyTranslateGoogle() { return keyTranslateGoogle; }
    public KeyMapping keyTranslateAi() { return keyTranslateAi; }
    public KeyMapping keyRevertTranslation() { return keyRevertTranslation; }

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
            return (s == null || s.isBlank()) ? fallback : s.toUpperCase(Locale.ROOT);
        } catch (Throwable ignored) {
            return fallback;
        }
    }

    public boolean isVietnamese() {
        String code = profiles != null && profiles.state() != null ? profiles.state().languageOverride : null;
        if (code == null || code.isBlank()) {
            Minecraft mc = Minecraft.getInstance();
            if (mc != null && mc.getLanguageManager() != null) {
                code = mc.getLanguageManager().getSelected();
            }
        }
        return code != null && code.toLowerCase(Locale.ROOT).startsWith("vi");
    }

    @Override
    public void onInitializeClient() {
        INSTANCE = this;
        Path configDir = FabricLoader.getInstance().getConfigDir().resolve("aetherium");
        profiles = new ProfileManager(configDir);
        profiles.load();

        AetherConfig active = profiles.active();
        active.modules.computeIfAbsent("server_translator", k -> {
            AetherConfig.ModuleConfig m = new AetherConfig.ModuleConfig();
            m.enabled = true;
            return m;
        });

        AetherI18n.setMcTranslator(key -> Language.getInstance().getOrDefault(key));
        AetherI18n.setOverride(profiles.state().languageOverride);

        translator = new ServerTranslatorService(configDir);
        Runtime.getRuntime().addShutdownHook(new Thread(() -> {
            if (translator != null) translator.flushAndShutdown();
        }, "aetherium-translator-flush"));

        KeyMapping.Category cat = KeyMapping.Category.register(Identifier.fromNamespaceAndPath(MOD_ID, "main"));
        keyToggleTranslator = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.toggle_translator", InputConstants.Type.KEYBOARD, InputConstants.KEY_J, cat));
        keyOpenSettings = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.open_settings", InputConstants.Type.KEYBOARD, InputConstants.KEY_RSHIFT, cat));
        keyTranslateGoogle = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.translate_google", InputConstants.Type.KEYBOARD, InputConstants.KEY_G, cat));
        keyTranslateAi = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.translate_ai", InputConstants.Type.KEYBOARD, InputConstants.KEY_X, cat));
        keyRevertTranslation = KeyMappingHelper.registerKeyMapping(new KeyMapping(
                "key.aetherium_companion.revert_translation", InputConstants.Type.KEYBOARD, InputConstants.KEY_V, cat));

        ClientCommandRegistrationCallback.EVENT.register((dispatcher, registryAccess) ->
                dispatcher.register(ClientCommands.literal("aetherium")
                        .then(ClientCommands.literal("translate_msg")
                                .then(ClientCommands.argument("id", IntegerArgumentType.integer(1))
                                        .executes(ctx -> {
                                            int id = IntegerArgumentType.getInteger(ctx, "id");
                                            if (translator != null) {
                                                Minecraft.getInstance().execute(() -> translator.toggleChatMessage(id));
                                            }
                                            return 1;
                                        })))
                        .then(ClientCommands.literal("config")
                                .executes(ctx -> {
                                    Minecraft mc = Minecraft.getInstance();
                                    mc.execute(() -> mc.gui.setScreen(new TranslatorSettingsScreen(mc.gui.screen())));
                                    return 1;
                                }))
                        .then(ClientCommands.literal("lang")
                                .then(ClientCommands.argument("code", StringArgumentType.word())
                                        .executes(ctx -> {
                                            String code = StringArgumentType.getString(ctx, "code").trim();
                                            AetherConfig.ModuleConfig cur = profiles.active().modules.computeIfAbsent("server_translator", k -> {
                                                AetherConfig.ModuleConfig m = new AetherConfig.ModuleConfig();
                                                m.enabled = true;
                                                return m;
                                            });
                                            cur.setParam("targetLang", code);
                                            profiles.save();
                                            Minecraft mc = Minecraft.getInstance();
                                            if (mc.player != null) {
                                                mc.player.sendOverlayMessage(Component.literal("Aetherium Target Language: " + code));
                                            }
                                            return 1;
                                        })))));

        ClientTickEvents.END_CLIENT_TICK.register(client -> {
            if (keyOpenSettings != null) {
                while (keyOpenSettings.consumeClick()) {
                    client.gui.setScreen(new TranslatorSettingsScreen(client.gui.screen()));
                }
            }
            if (keyToggleTranslator != null) {
                while (keyToggleTranslator.consumeClick()) {
                    AetherConfig.ModuleConfig cur = profiles.active().modules.get("server_translator");
                    if (cur != null) {
                        cur.enabled = !cur.enabled;
                        profiles.save();
                        if (client.player != null) {
                            client.player.sendOverlayMessage(Component.literal(
                                    cur.enabled ? "Server Translator: ON" : "Server Translator: OFF"));
                        }
                    }
                }
            }
        });
    }
}
