package com.aetherium.companion.core.theme;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

/**
 * Reads .minecraft/config/aetherium/launcher_bridge.json written by Aetherium Launcher before launch.
 */
public final class LauncherBridgeConfig {
    private static final Gson GSON = new Gson();

    public String instanceId = "";
    public String activeUiKit = "aether-prismatic";
    public String language = "vi";
    public int ipcPort = 0;
    public String ipcToken = "";
    public Map<String, String> customThemeTokens = new HashMap<>();

    public boolean hasIpc() {
        return ipcPort > 0 && ipcPort <= 65535 && ipcToken != null && !ipcToken.isBlank();
    }

    public AetherTheme resolveTheme() {
        return AetherTheme.byId(activeUiKit).withTokenOverrides(customThemeTokens);
    }

    public static LauncherBridgeConfig load(Path configFile) {
        LauncherBridgeConfig cfg = new LauncherBridgeConfig();
        if (configFile == null || !Files.isRegularFile(configFile)) {
            return cfg;
        }
        try {
            String raw = Files.readString(configFile, StandardCharsets.UTF_8);
            JsonObject obj = GSON.fromJson(raw, JsonObject.class);
            if (obj == null) return cfg;
            if (obj.has("instance_id") && !obj.get("instance_id").isJsonNull()) {
                cfg.instanceId = obj.get("instance_id").getAsString();
            }
            if (obj.has("active_ui_kit") && !obj.get("active_ui_kit").isJsonNull()) {
                cfg.activeUiKit = obj.get("active_ui_kit").getAsString();
            }
            if (obj.has("language") && !obj.get("language").isJsonNull()) {
                cfg.language = obj.get("language").getAsString();
            }
            if (obj.has("ipc_port") && !obj.get("ipc_port").isJsonNull()) {
                cfg.ipcPort = obj.get("ipc_port").getAsInt();
            }
            if (obj.has("ipc_token") && !obj.get("ipc_token").isJsonNull()) {
                cfg.ipcToken = obj.get("ipc_token").getAsString();
            }
            if (obj.has("custom_theme_tokens") && obj.get("custom_theme_tokens").isJsonObject()) {
                JsonObject tokens = obj.getAsJsonObject("custom_theme_tokens");
                for (Map.Entry<String, JsonElement> e : tokens.entrySet()) {
                    if (e.getValue() != null && e.getValue().isJsonPrimitive()) {
                        cfg.customThemeTokens.put(e.getKey(), e.getValue().getAsString());
                    }
                }
            }
        } catch (Exception ignored) {
            // Fall back to standalone defaults gracefully.
        }
        return cfg;
    }
}
