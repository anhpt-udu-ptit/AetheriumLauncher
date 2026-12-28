package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.cosmetics.PlayerSkinHelper;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumFontManager;
import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Xbox Friends panel opened when clicking the top-right Profile pill on AetheriumTitleScreen.
 * Supports quick launch of the Xbox app / Xbox Friends web portal and local Gamertag list
 * with async public profile lookup via playerdb.co (no private Xbox credentials stored).
 */
public final class AetheriumXboxFriendsScreen extends Screen {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static final HttpClient HTTP = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();
    private static final ExecutorService POOL = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "aetherium-xbox-friends");
        t.setDaemon(true);
        return t;
    });

    public static final class FriendEntry {
        public String gamertag;
        public String xuid = "";
        public String gamerscore = "";
        public long addedMs = System.currentTimeMillis();

        public FriendEntry() {}

        public FriendEntry(String gamertag) {
            this.gamertag = gamertag;
        }
    }

    private final Screen parent;
    private final Path saveFile;
    private final List<FriendEntry> friends = new ArrayList<>();
    private String inputTag = "";
    private boolean inputFocused = false;
    private double scrollY = 0.0;
    private double maxScrollY = 0.0;
    private String statusToast = "";
    private long toastExpireMs = 0L;

    private int winX, winY, winW, winH;
    private Font uiFontRef;

    public AetheriumXboxFriendsScreen(Screen parent) {
        super(Component.literal("Xbox Friends"));
        this.parent = parent;
        this.saveFile = FabricLoader.getInstance().getConfigDir().resolve("aetherium").resolve("xbox_friends.json");
        loadFriends();
    }

    private void showToast(String msg) {
        statusToast = msg;
        toastExpireMs = System.currentTimeMillis() + 2600L;
    }

    private void loadFriends() {
        friends.clear();
        try {
            if (Files.isRegularFile(saveFile)) {
                FriendEntry[] arr = GSON.fromJson(Files.readString(saveFile, StandardCharsets.UTF_8), FriendEntry[].class);
                if (arr != null) {
                    for (FriendEntry e : arr) {
                        if (e != null && e.gamertag != null && !e.gamertag.isBlank()) {
                            friends.add(e);
                        }
                    }
                }
            }
        } catch (Throwable ignored) {}
    }

    private void saveFriends() {
        try {
            Files.createDirectories(saveFile.getParent());
            Files.writeString(saveFile, GSON.toJson(friends), StandardCharsets.UTF_8);
        } catch (Throwable ignored) {}
    }

    private void updateLayout(float uiScale) {
        int vw = AetherUiRenderer.scaledWidth(this.width, uiScale);
        int vh = AetherUiRenderer.scaledHeight(this.height, uiScale);
        winW = Math.min(vw - 24, 520);
        winH = Math.min(vh - 24, 390);
        winX = (vw - winW) / 2;
        winY = (vh - winH) / 2;
    }

    @Override
    public void onClose() {
        saveFriends();
        Minecraft.getInstance().gui.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return parent != null && parent.isPauseScreen();
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        if (this.minecraft != null && this.minecraft.level == null) {
            this.extractPanorama(g, delta);
        }
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        if (client.profiles().state().enableBlur) {
            try { g.blurBeforeThisStratum(); } catch (IllegalStateException ignored) {}
        }
        g.fill(0, 0, this.width, this.height, AetherTheme.withAlpha(theme.canvas, 0xA8));
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        Font uf = AetheriumFontManager.uiFont(minecraft);
        uiFontRef = uf != null ? uf : this.font;
        AetherTheme theme = client.activeTheme();
        boolean vi = client.isVietnamese();
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        int smx = (int) Math.round(AetherUiRenderer.unscaleX(mouseX, this.width, uiScale));
        int smy = (int) Math.round(AetherUiRenderer.unscaleY(mouseY, this.height, uiScale));

        AetherUiRenderer.beginUiScale(g, this.width, this.height, uiScale);
        AetherUiRenderer.drawCard(g, theme, winX, winY, winW, winH, false);

        // Header: Avatar + Account + Online badge + Close ×
        String username = minecraft != null && minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        PlayerSkinHelper.drawPlayerHead(g, minecraft, winX + 14, winY + 12, 24);
        g.text(uiFontRef, username, winX + 46, winY + 13, theme.textPrimary, false);
        String sub = vi ? "Bạn bè Xbox · Online" : "Xbox Friends · Online";
        AetherUiRenderer.drawCircle(g, winX + 46, winY + 26, 6, theme.success);
        g.text(uiFontRef, sub, winX + 56, winY + 25, theme.textMuted, false);

        int closeX = winX + winW - 30;
        boolean closeHov = AetherUiRenderer.hit(smx, smy, closeX, winY + 12, 20, 20);
        AetherUiRenderer.drawRoundedBox(g, closeX, winY + 12, 20, 20, 4, closeHov ? 0xEEEF4444 : theme.elevated, theme.border);
        g.text(uiFontRef, "×", closeX + (20 - uiFontRef.width("×")) / 2, AetherUiRenderer.centerTextY(uiFontRef, winY + 12, 20), 0xFFFFFFFF, false);

        g.fill(winX + 12, winY + 44, winX + winW - 12, winY + 45, theme.border);

        // Quick launch buttons: Xbox App | Xbox Friends Web
        int btnY = winY + 54;
        int halfW = (winW - 32) / 2;
        boolean appHov = AetherUiRenderer.hit(smx, smy, winX + 12, btnY, halfW, 24);
        AetherUiRenderer.drawRoundedBox(g, winX + 12, btnY, halfW, 24, 5,
                appHov ? 0xFF16A34A : 0xFF15803D, 0);
        String appTxt = vi ? "Mở Xbox App" : "Open Xbox App";
        g.text(uiFontRef, appTxt, winX + 12 + (halfW - uiFontRef.width(appTxt)) / 2,
                AetherUiRenderer.centerTextY(uiFontRef, btnY, 24), 0xFFFFFFFF, false);

        int webX = winX + 12 + halfW + 8;
        boolean webHov = AetherUiRenderer.hit(smx, smy, webX, btnY, halfW, 24);
        AetherUiRenderer.drawRoundedBox(g, webX, btnY, halfW, 24, 5,
                webHov ? theme.hover : theme.elevated, webHov ? theme.accent : theme.border);
        String webTxt = vi ? "Xbox Friends (Web)" : "Xbox Friends (Web)";
        g.text(uiFontRef, webTxt, webX + (halfW - uiFontRef.width(webTxt)) / 2,
                AetherUiRenderer.centerTextY(uiFontRef, btnY, 24), theme.textPrimary, false);

        // Add Gamertag input row
        int inY = winY + 86;
        int addW = 74;
        int inW = winW - 32 - addW;
        AetherUiRenderer.drawRoundedBox(g, winX + 12, inY, inW, 22, 5, theme.elevated, inputFocused ? theme.accent : theme.border);
        String ph = vi ? "Nhập Xbox Gamertag để thêm..." : "Enter Xbox Gamertag to add...";
        String cur = inputFocused && (System.currentTimeMillis() / 500 % 2 == 0) ? "_" : "";
        g.text(uiFontRef, (inputTag.isEmpty() ? ph : inputTag) + cur, winX + 19,
                AetherUiRenderer.centerTextY(uiFontRef, inY, 22), inputTag.isEmpty() ? theme.textMuted : theme.textPrimary, false);

        int addX = winX + 12 + inW + 8;
        boolean addHov = AetherUiRenderer.hit(smx, smy, addX, inY, addW, 22);
        AetherUiRenderer.drawRoundedBox(g, addX, inY, addW, 22, 5,
                addHov ? theme.accentHover : theme.accent, 0);
        String addTxt = vi ? "+ Thêm" : "+ Add";
        g.text(uiFontRef, addTxt, addX + (addW - uiFontRef.width(addTxt)) / 2,
                AetherUiRenderer.centerTextY(uiFontRef, inY, 22), theme.accentContrast, false);

        // Scrollable Friends list
        int listX = winX + 12;
        int listY = winY + 118;
        int listW = winW - 24;
        int listH = winH - 148;
        maxScrollY = Math.max(0.0, friends.size() * 34 - listH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, listX, listY, listX + listW, listY + listH);
        if (friends.isEmpty()) {
            String empty = vi ? "Chưa có bạn bè Xbox nào. Hãy thêm Gamertag ở trên!" : "No Xbox friends added yet. Enter a Gamertag above!";
            g.text(uiFontRef, empty, listX + (listW - uiFontRef.width(empty)) / 2, listY + listH / 2 - 4, theme.textMuted, false);
        } else {
            int ry = (int) (listY - scrollY);
            for (FriendEntry f : friends) {
                if (ry + 30 >= listY && ry <= listY + listH) {
                    boolean hov = AetherUiRenderer.hit(smx, smy, listX, ry, listW, 30);
                    AetherUiRenderer.drawRoundedBox(g, listX, ry, listW, 30, 5,
                            hov ? theme.hover : theme.elevated, theme.border);
                    g.text(uiFontRef, f.gamertag, listX + 12, AetherUiRenderer.centerTextY(uiFontRef, ry, 30), theme.textPrimary, false);
                    if (f.gamerscore != null && !f.gamerscore.isBlank()) {
                        String gs = f.gamerscore + " G";
                        g.text(uiFontRef, gs, listX + listW - 86 - uiFontRef.width(gs),
                                AetherUiRenderer.centerTextY(uiFontRef, ry, 30), 0xFFFACC15, false);
                    }
                    int profX = listX + listW - 76;
                    boolean pHov = AetherUiRenderer.hit(smx, smy, profX, ry + 5, 48, 20);
                    AetherUiRenderer.drawRoundedBox(g, profX, ry + 5, 48, 20, 4, pHov ? theme.accentSoft : theme.surface, theme.border);
                    g.text(uiFontRef, "Xbox", profX + (48 - uiFontRef.width("Xbox")) / 2,
                            AetherUiRenderer.centerTextY(uiFontRef, ry + 5, 20), theme.accent, false);

                    int delX = listX + listW - 24;
                    boolean dHov = AetherUiRenderer.hit(smx, smy, delX, ry + 5, 18, 20);
                    AetherUiRenderer.drawRoundedBox(g, delX, ry + 5, 18, 20, 4, dHov ? 0xEEEF4444 : theme.surface, theme.border);
                    g.text(uiFontRef, "×", delX + (18 - uiFontRef.width("×")) / 2,
                            AetherUiRenderer.centerTextY(uiFontRef, ry + 5, 20), 0xFFFFFFFF, false);
                }
                ry += 34;
            }
        }
        g.disableScissor();

        String note = vi
                ? "Lưu ý: Phiên Minecraft không đọc danh sách riêng tư Xbox Live. Dùng nút Mở Xbox App / Web để xem trực tiếp."
                : "Note: Minecraft sessions cannot read private Xbox Live lists. Use Xbox App / Web buttons for live list.";
        if (uiFontRef.width(note) > winW - 24) note = uiFontRef.plainSubstrByWidth(note, winW - 30) + "…";
        g.text(uiFontRef, note, winX + 12, winY + winH - 20, theme.textMuted, false);

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = uiFontRef.width(statusToast) + 20;
            int tx = winX + (winW - tw) / 2;
            int ty = winY + winH - 46;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 20, 5, AetherTheme.withAlpha(theme.surface, 0xF0), theme.accent);
            g.text(uiFontRef, statusToast, tx + 10, AetherUiRenderer.centerTextY(uiFontRef, ty, 20), theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private void addFriend(boolean vi) {
        String tag = inputTag.trim();
        if (tag.isEmpty()) return;
        for (FriendEntry e : friends) {
            if (e.gamertag.equalsIgnoreCase(tag)) {
                showToast(vi ? "Đã có trong danh sách!" : "Already added!");
                return;
            }
        }
        FriendEntry entry = new FriendEntry(tag);
        friends.add(entry);
        inputTag = "";
        saveFriends();
        showToast(vi ? "Đã thêm " + tag : "Added " + tag);

        // Async public Xbox profile lookup via playerdb.co
        POOL.submit(() -> {
            try {
                String enc = URLEncoder.encode(tag, StandardCharsets.UTF_8);
                HttpRequest req = HttpRequest.newBuilder(URI.create("https://playerdb.co/api/player/xbox/" + enc))
                        .timeout(Duration.ofSeconds(3))
                        .header("User-Agent", "AetheriumCompanion/1.0")
                        .GET().build();
                HttpResponse<String> resp = HTTP.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                if (resp.statusCode() != 200) return;
                JsonObject root = JsonParser.parseString(resp.body()).getAsJsonObject();
                if (!root.has("data") || !root.get("data").isJsonObject()) return;
                JsonObject data = root.getAsJsonObject("data");
                if (!data.has("player") || !data.get("player").isJsonObject()) return;
                JsonObject p = data.getAsJsonObject("player");
                if (p.has("username") && !p.get("username").isJsonNull()) entry.gamertag = p.get("username").getAsString();
                if (p.has("id") && !p.get("id").isJsonNull()) entry.xuid = p.get("id").getAsString();
                if (p.has("meta") && p.get("meta").isJsonObject() && p.getAsJsonObject("meta").has("gamerscore")) {
                    entry.gamerscore = p.getAsJsonObject("meta").get("gamerscore").getAsString();
                }
                saveFriends();
            } catch (Throwable ignored) {}
        });
    }

    private void openUri(String uri, boolean vi) {
        try {
            String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
            if (os.contains("win")) {
                new ProcessBuilder("cmd", "/c", "start", "", uri).start();
            } else if (os.contains("mac")) {
                new ProcessBuilder("open", uri).start();
            } else {
                new ProcessBuilder("xdg-open", uri).start();
            }
            showToast(vi ? "Đang mở..." : "Opening...");
        } catch (Throwable ignored) {}
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        boolean vi = client.isVietnamese();
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);

        if (AetherUiRenderer.hit(mx, my, winX + winW - 30, winY + 12, 20, 20)) {
            onClose();
            return true;
        }
        int btnY = winY + 54;
        int halfW = (winW - 32) / 2;
        if (AetherUiRenderer.hit(mx, my, winX + 12, btnY, halfW, 24)) {
            openUri("xbox:", vi);
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, winX + 12 + halfW + 8, btnY, halfW, 24)) {
            openUri("https://account.xbox.com/Friends", vi);
            return true;
        }
        int inY = winY + 86;
        int addW = 74;
        int inW = winW - 32 - addW;
        inputFocused = AetherUiRenderer.hit(mx, my, winX + 12, inY, inW, 22);
        if (AetherUiRenderer.hit(mx, my, winX + 12 + inW + 8, inY, addW, 22)) {
            addFriend(vi);
            return true;
        }
        int listX = winX + 12;
        int listY = winY + 118;
        int listW = winW - 24;
        int ry = (int) (listY - scrollY);
        for (int i = 0; i < friends.size(); i++) {
            FriendEntry f = friends.get(i);
            int profX = listX + listW - 76;
            if (AetherUiRenderer.hit(mx, my, profX, ry + 5, 48, 20)) {
                String enc = URLEncoder.encode(f.gamertag, StandardCharsets.UTF_8);
                openUri("https://www.xbox.com/play/user/" + enc, vi);
                return true;
            }
            int delX = listX + listW - 24;
            if (AetherUiRenderer.hit(mx, my, delX, ry + 5, 18, 20)) {
                friends.remove(i);
                saveFriends();
                return true;
            }
            ry += 34;
        }
        return false;
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double hAmt, double vAmt) {
        scrollY = Math.max(0.0, Math.min(maxScrollY, scrollY - vAmt * 24.0));
        return true;
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (inputFocused && inputTag.length() < 24) {
            int cp = event.codepoint();
            if (cp >= 32 && cp < 127) {
                inputTag += (char) cp;
                return true;
            }
        }
        return super.charTyped(event);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (inputFocused) {
            if (event.key() == InputConstants.KEY_BACKSPACE && !inputTag.isEmpty()) {
                inputTag = inputTag.substring(0, inputTag.length() - 1);
                return true;
            }
            if (event.key() == InputConstants.KEY_RETURN) {
                AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
                addFriend(c == null || c.isVietnamese());
                return true;
            }
            if (event.key() == InputConstants.KEY_ESCAPE) {
                inputFocused = false;
                return true;
            }
        }
        return super.keyPressed(event);
    }
}
