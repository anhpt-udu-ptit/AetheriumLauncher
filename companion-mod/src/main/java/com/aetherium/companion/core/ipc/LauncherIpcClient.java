package com.aetherium.companion.core.ipc;

import com.aetherium.companion.core.theme.LauncherBridgeConfig;
import com.google.gson.Gson;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.CompletableFuture;

/**
 * Authenticated loopback HTTP client notifying Aetherium Launcher to apply mod JAR toggles
 * after the JVM exits and immediately relaunch with Quick Play.
 */
public final class LauncherIpcClient {
    private static final Gson GSON = new Gson();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(2))
            .build();

    public record ModToggleChange(String file_name, boolean enabled) {}
    public record QuickPlayTarget(String mode, String identifier) {}
    public record ApplyRelaunchPayload(List<ModToggleChange> changes, QuickPlayTarget quick_play) {}

    private final LauncherBridgeConfig bridge;

    public LauncherIpcClient(LauncherBridgeConfig bridge) {
        this.bridge = bridge;
    }

    public boolean isConnected() {
        return bridge != null && bridge.hasIpc();
    }

    public CompletableFuture<Boolean> requestApplyAndRelaunch(
            List<ModToggleChange> changes,
            QuickPlayTarget quickPlay) {
        if (!isConnected()) {
            return CompletableFuture.completedFuture(false);
        }
        String json = GSON.toJson(new ApplyRelaunchPayload(changes, quickPlay));
        HttpRequest req = HttpRequest.newBuilder()
                .uri(URI.create("http://127.0.0.1:" + bridge.ipcPort + "/api/mods/apply-and-relaunch"))
                .timeout(Duration.ofSeconds(3))
                .header("Content-Type", "application/json")
                .header("X-Aetherium-Token", bridge.ipcToken)
                .POST(HttpRequest.BodyPublishers.ofString(json))
                .build();

        return HTTP.sendAsync(req, HttpResponse.BodyHandlers.discarding())
                .thenApply(res -> res.statusCode() >= 200 && res.statusCode() < 300)
                .exceptionally(ex -> false);
    }
}
