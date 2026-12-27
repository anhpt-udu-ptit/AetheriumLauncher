package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.servers.RecentServersStore;
import com.aetherium.companion.core.servers.ServerDiscoverCatalog;
import com.aetherium.companion.core.servers.ServerDiscoverCatalog.DiscoverServer;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumIconAtlas;
import com.aetherium.companion.platform.servers.ServerBannerCache;
import com.mojang.blaze3d.platform.InputConstants;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.ConnectScreen;
import net.minecraft.client.gui.screens.FaviconTexture;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.ServerList;
import net.minecraft.client.multiplayer.ServerStatusPinger;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.client.renderer.RenderPipelines;
import net.minecraft.network.chat.Component;
import net.minecraft.server.network.EventLoopGroupHolder;

import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Lunar-style in-game Server Discover browser with:
 *  - Real async SLP pinging (live online counts, ping bars, MOTD, favicons)
 *  - Recently Played, Trending Now, Vietnam & Recommended categories + Direct IP search
 *  - Eye button Server Information Modal (tags, live MOTD, Save to servers.dat, Join)
 *  - Right-click context popup (Join Server, Save To Your Servers, Server Information)
 */
public final class AetheriumDiscoverScreen extends Screen {
    private static final String[] CATEGORIES = {"All", "Minigames", "PvP", "Survival", "Skyblock", "Prison", "Vietnam"};
    private static final String[] CATEGORIES_VI = {"Tất cả", "Minigames", "PvP", "Sinh tồn", "Skyblock", "Prison", "Việt Nam"};

    private record CachedServerStatus(int online, int max, long pingMs, String motd, byte[] iconBytes, long fetchedAtMs) {}

    private static final long STATUS_CACHE_TTL_MS = 5 * 60_000L;
    private static final ExecutorService PING_POOL = Executors.newFixedThreadPool(4, r -> {
        Thread t = new Thread(r, "aetherium-discover-pinger");
        t.setDaemon(true);
        return t;
    });
    private static final Map<String, CachedServerStatus> SESSION_STATUS_CACHE = new ConcurrentHashMap<>();

    private final Screen rootParent;
    private net.minecraft.client.gui.Font font;
    private final ServerStatusPinger pinger = new ServerStatusPinger();
    private final Map<String, ServerData> liveData = new ConcurrentHashMap<>();
    private final Map<String, FaviconTexture> favicons = new ConcurrentHashMap<>();
    private final Set<String> pingStarted = ConcurrentHashMap.newKeySet();
    private final Set<String> savedIps = ConcurrentHashMap.newKeySet();
    private volatile boolean screenClosed = false;

    private String searchQuery = "";
    private boolean searchFocused = false;
    private int categoryIdx = 0;
    private double scrollY = 0.0;
    private double maxScrollY = 0.0;

    private DiscoverServer modalServer = null;
    private DiscoverServer contextServer = null;
    private int contextX = 0, contextY = 0;

    private String statusToast = "";
    private long toastExpireMs = 0L;

    private int padX, topH, bodyY, bodyH, bodyW;
    private int viewW, viewH;
    private int pingCooldown = 0;

    public AetheriumDiscoverScreen(Screen rootParent) {
        super(Component.literal("Discover Servers"));
        this.rootParent = rootParent;
    }

    private boolean isVi(AetheriumCompanionClient client) {
        String lang = client.profiles().state().languageOverride;
        if (lang == null || lang.isBlank()) lang = client.bridge().language;
        return lang == null || lang.toLowerCase(Locale.ROOT).startsWith("vi");
    }

    private void showToast(String msg) {
        statusToast = msg;
        toastExpireMs = System.currentTimeMillis() + 2600L;
    }

    private void updateLayout(float uiScale) {
        viewW = AetherUiRenderer.scaledWidth(this.width, uiScale);
        viewH = AetherUiRenderer.scaledHeight(this.height, uiScale);
        padX = 18;
        topH = 72;
        bodyY = topH;
        bodyW = viewW - padX * 2;
        bodyH = viewH - topH - 12;
    }

    @Override
    protected void init() {
        screenClosed = false;
        AetheriumCompanionClient initClient = AetheriumCompanionClient.getInstance();
        updateLayout(initClient != null ? initClient.profiles().state().uiScale : 1.0f);
        ServerBannerCache.ensureMappingsLoaded();
        // Hydrate any fresh session-cached statuses immediately (0ms!)
        long now = System.currentTimeMillis();
        for (var e : SESSION_STATUS_CACHE.entrySet()) {
            CachedServerStatus cs = e.getValue();
            if (now - cs.fetchedAtMs() < STATUS_CACHE_TTL_MS) {
                ServerData d = new ServerData(e.getKey(), e.getKey(), ServerData.Type.OTHER);
                d.ping = cs.pingMs();
                d.motd = Component.literal(cs.motd());
                if (cs.online() >= 0) {
                    d.players = new net.minecraft.network.protocol.status.ServerStatus.Players(cs.max(), cs.online(), List.of());
                }
                liveData.put(e.getKey(), d);
                pingStarted.add(e.getKey());
                if (cs.iconBytes() != null && cs.iconBytes().length > 0) {
                    uploadFavicon(e.getKey(), cs.iconBytes());
                }
            }
        }
        CompletableFuture.runAsync(this::refreshSavedIps, PING_POOL);
        pingVisibleBatch(6);
    }

    private void refreshSavedIps() {
        try {
            ServerList list = new ServerList(minecraft);
            list.load();
            Set<String> fresh = new HashSet<>();
            for (int i = 0; i < list.size(); i++) {
                ServerData d = list.get(i);
                if (d != null && d.ip != null) {
                    fresh.add(d.ip.trim().toLowerCase(Locale.ROOT));
                }
            }
            savedIps.clear();
            savedIps.addAll(fresh);
        } catch (Throwable ignored) {}
    }

    @Override
    public void tick() {
        if (screenClosed) return;
        try {
            pinger.tick();
        } catch (Throwable ignored) {}
        if (++pingCooldown >= 20) {
            pingCooldown = 0;
            pingVisibleBatch(4);
        }
    }

    @Override
    public void removed() {
        screenClosed = true;
        PING_POOL.submit(() -> {
            try { pinger.removeAll(); } catch (Throwable ignored) {}
        });
        for (FaviconTexture ft : favicons.values()) {
            try { ft.close(); } catch (Throwable ignored) {}
        }
        favicons.clear();
        super.removed();
    }

    @Override
    public void onClose() {
        Minecraft.getInstance().gui.setScreen(rootParent);
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    private void pingVisibleBatch(int maxNew) {
        if (screenClosed) return;
        int cols = bodyW >= 720 ? 4 : 3;
        int gap = 10;
        int cardH = 98;
        int firstRow = Math.max(0, (int) Math.floor(scrollY / (cardH + gap)) - 1);
        int visibleRows = (bodyH / (cardH + gap)) + 2;
        int startIdx = firstRow * cols;
        int endIdx = (firstRow + visibleRows + 1) * cols;

        List<DiscoverServer> list = getFilteredServers();
        int started = 0;
        for (int i = startIdx; i < Math.min(list.size(), endIdx) && started < maxNew; i++) {
            DiscoverServer s = list.get(i);
            String key = s.ip().trim().toLowerCase(Locale.ROOT);
            if (pingStarted.contains(key)) continue;
            startPing(s.name(), s.ip());
            started++;
        }
        if (searchQuery.contains(".") && !searchQuery.contains(" ")) {
            String key = searchQuery.trim().toLowerCase(Locale.ROOT);
            if (!pingStarted.contains(key)) startPing(searchQuery.trim(), searchQuery.trim());
        }
    }

    private void startPing(String name, String ip) {
        String key = ip.trim().toLowerCase(Locale.ROOT);
        if (!pingStarted.add(key)) return;
        ServerData data = new ServerData(name, ip, ServerData.Type.OTHER);
        liveData.put(key, data);
        PING_POOL.submit(() -> {
            if (screenClosed) return;
            try {
                pinger.pingServer(
                        data,
                        () -> {},
                        () -> {
                            int online = data.players != null ? data.players.online() : -1;
                            int max = data.players != null ? data.players.max() : 0;
                            String motd = data.motd != null ? data.motd.getString() : "";
                            byte[] icon = data.getIconBytes();
                            SESSION_STATUS_CACHE.put(key, new CachedServerStatus(
                                    online, max, data.ping, motd, icon, System.currentTimeMillis()));
                            if (!screenClosed && icon != null && icon.length > 0) {
                                minecraft.execute(() -> {
                                    if (!screenClosed) uploadFavicon(key, icon);
                                });
                            }
                        },
                        EventLoopGroupHolder.remote(minecraft.options.useNativeTransport())
                );
            } catch (Throwable ignored) {}
        });
    }

    private void uploadFavicon(String key, byte[] bytes) {
        try {
            FaviconTexture ft = favicons.computeIfAbsent(key, k -> FaviconTexture.forServer(minecraft.getTextureManager(), k));
            ft.upload(NativeImage.read(new ByteArrayInputStream(bytes)));
        } catch (Throwable ignored) {}
    }

    private List<DiscoverServer> getFilteredServers() {
        String q = searchQuery.trim().toLowerCase(Locale.ROOT);
        String cat = CATEGORIES[categoryIdx];
        List<DiscoverServer> out = new ArrayList<>();
        for (DiscoverServer s : ServerDiscoverCatalog.ALL_SERVERS) {
            if (!"All".equals(cat) && !s.category().equalsIgnoreCase(cat)) continue;
            if (!q.isEmpty()) {
                boolean match = s.name().toLowerCase(Locale.ROOT).contains(q)
                        || s.ip().toLowerCase(Locale.ROOT).contains(q)
                        || s.tags().stream().anyMatch(t -> t.toLowerCase(Locale.ROOT).contains(q));
                if (!match) continue;
            }
            out.add(s);
        }
        return out;
    }

    private List<DiscoverServer> getRecentServers(AetheriumCompanionClient client) {
        List<DiscoverServer> out = new ArrayList<>();
        for (String ip : client.recentServers().getRecentIps(4)) {
            DiscoverServer match = null;
            for (DiscoverServer s : ServerDiscoverCatalog.ALL_SERVERS) {
                if (s.ip().equalsIgnoreCase(ip)) { match = s; break; }
            }
            if (match == null) {
                match = new DiscoverServer("recent_" + ip, ip, ip, "", "Custom",
                        List.of("Direct IP"), "Recently joined server.", 0xFF1E293B, 0xFF0F172A, 0xFF38BDF8);
            }
            out.add(match);
        }
        return out;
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
        g.fill(0, 0, this.width, this.height, AetherTheme.withAlpha(theme.canvas, 0xCC));
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        net.minecraft.client.gui.Font uf = com.aetherium.companion.platform.render.AetheriumFontManager.uiFont(minecraft);
        this.font = uf != null ? uf : super.font;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        boolean vi = isVi(client);
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        int smx = (int) Math.round(AetherUiRenderer.unscaleX(mouseX, this.width, uiScale));
        int smy = (int) Math.round(AetherUiRenderer.unscaleY(mouseY, this.height, uiScale));
        ServerBannerCache.pumpUploads(minecraft);

        AetherUiRenderer.beginUiScale(g, this.width, this.height, uiScale);

        drawTopBar(g, theme, vi, smx, smy);
        drawCategoryBar(g, theme, vi, smx, smy);

        int cols = bodyW >= 720 ? 4 : 3;
        int gap = 10;
        int cardW = (bodyW - gap * (cols - 1)) / cols;
        int cardH = 98;

        List<DiscoverServer> recents = (searchQuery.isEmpty() && categoryIdx == 0) ? getRecentServers(client) : List.of();
        List<DiscoverServer> filtered = getFilteredServers();
        if (searchQuery.contains(".") && !searchQuery.contains(" ")) {
            String directIp = searchQuery.trim();
            boolean exists = filtered.stream().anyMatch(s -> s.ip().equalsIgnoreCase(directIp));
            if (!exists) {
                filtered = new ArrayList<>(filtered);
                filtered.add(0, new DiscoverServer("direct_" + directIp, directIp, directIp, "Direct IP", "Custom",
                        List.of("Direct Connect"), vi ? "Kết nối trực tiếp qua địa chỉ IP bạn vừa nhập." : "Direct connect to this server address.",
                        0xFF0C4A6E, 0xFF082F49, 0xFF38BDF8));
            }
        }

        int totalContentH = 0;
        if (!recents.isEmpty()) totalContentH += 18 + cardH + 14;
        int rows = (filtered.size() + cols - 1) / cols;
        totalContentH += 18 + rows * (cardH + gap) + 12;
        maxScrollY = Math.max(0.0, totalContentH - bodyH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, padX - 2, bodyY, viewW - padX + 2, viewH - 6);
        int y = (int) (bodyY + 4 - scrollY);

        if (!recents.isEmpty()) {
            g.text(font, (vi ? "Đã chơi gần đây" : "Recently Played") + " (" + recents.size() + ")", padX, y, theme.textPrimary, false);
            y += 16;
            for (int i = 0; i < Math.min(cols, recents.size()); i++) {
                int cx = padX + i * (cardW + gap);
                drawServerCard(g, client, theme, recents.get(i), cx, y, cardW, cardH, smx, smy, true, vi);
            }
            y += cardH + 14;
        }

        String sectionTitle = categoryIdx == 0 && searchQuery.isEmpty()
                ? (vi ? "Nổi bật & Cộng đồng" : "Trending & Popular") + " (" + filtered.size() + ")"
                : (vi ? "Kết quả tìm kiếm" : "Results") + " (" + filtered.size() + ")";
        g.text(font, sectionTitle, padX, y, theme.textPrimary, false);
        y += 16;

        for (int i = 0; i < filtered.size(); i++) {
            int cx = padX + (i % cols) * (cardW + gap);
            int cy = y + (i / cols) * (cardH + gap);
            if (cy + cardH >= bodyY - 4 && cy <= viewH) {
                drawServerCard(g, client, theme, filtered.get(i), cx, cy, cardW, cardH, smx, smy, false, vi);
            }
        }
        g.disableScissor();

        if (contextServer != null) {
            drawContextMenu(g, theme, vi, smx, smy);
        }
        if (modalServer != null) {
            drawServerInfoModal(g, client, theme, vi, smx, smy);
        }

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = font.width(statusToast) + 20;
            int tx = (viewW - tw) / 2;
            int ty = viewH - 32;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 22, 11, 0xEC11131A, theme.accent);
            g.text(font, statusToast, tx + 10, ty + 7, theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private void drawTopBar(GuiGraphicsExtractor g, AetherTheme theme, boolean vi, int mx, int my) {
        AetherUiRenderer.drawLogo(g, padX, 11, 20);
        g.text(font, "Discover", padX + 26, AetherUiRenderer.centerTextY(10, 22), theme.textPrimary, false);

        // Search input synced to theme with crisp SDF magnifying glass
        int sx = padX + 86;
        int sw = Math.max(120, Math.min(340, viewW - sx - 236));
        AetherUiRenderer.drawSharpBox(g, sx, 10, sw, 22, theme.elevated, searchFocused ? theme.accent : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_search", sx + 6, 15, 11, searchFocused ? theme.accent : theme.textMuted);
        String ph = com.aetherium.companion.core.i18n.AetherI18n.tr("discover.search", ServerDiscoverCatalog.ALL_SERVERS.size());
        String disp = searchQuery.isEmpty() ? ph : searchQuery;
        String cur = searchFocused && (System.currentTimeMillis() / 500 % 2 == 0) ? "_" : "";
        if (font.width(disp) > sw - 26) disp = font.plainSubstrByWidth(disp, sw - 30);
        g.text(font, disp + cur, sx + 21, AetherUiRenderer.centerTextY(font, 10, 22), searchQuery.isEmpty() ? theme.textMuted : theme.textPrimary, false);

        // [ Your Servers | Discover ] tab switcher
        int tabW = 186;
        int tabX = viewW - padX - 28 - tabW;
        AetherUiRenderer.drawRoundedBox(g, tabX, 10, tabW, 22, 7, AetherTheme.withAlpha(theme.surface, 0xCC), theme.borderStrong);
        int half = tabW / 2 - 2;
        boolean lHov = AetherUiRenderer.hit(mx, my, tabX + 2, 12, half, 18);
        if (lHov) AetherUiRenderer.drawRoundedBox(g, tabX + 2, 12, half, 18, 5, theme.hover, 0);
        String yLbl = vi ? "Server của bạn" : "Your Servers";
        g.text(font, yLbl, tabX + 2 + (half - font.width(yLbl)) / 2, AetherUiRenderer.centerTextY(12, 18), lHov ? theme.textPrimary : theme.textSecondary, false);

        AetherUiRenderer.drawRoundedBox(g, tabX + tabW / 2, 12, half, 18, 5, theme.accent, 0);
        String dLbl = vi ? "Khám phá" : "Discover";
        g.text(font, dLbl, tabX + tabW / 2 + (half - font.width(dLbl)) / 2, AetherUiRenderer.centerTextY(12, 18), theme.accentContrast, false);

        // Close button with crisp SDF X icon
        int closeX = viewW - padX - 22;
        boolean cHov = AetherUiRenderer.hit(mx, my, closeX, 10, 22, 22);
        AetherUiRenderer.drawRoundedBox(g, closeX, 10, 22, 22, 7, cHov ? theme.danger : AetherTheme.withAlpha(theme.surface, 0xCC), cHov ? 0 : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_close", closeX + 6, 16, 10, cHov ? 0xFFFFFFFF : theme.textSecondary);
    }

    private void drawCategoryBar(GuiGraphicsExtractor g, AetherTheme theme, boolean vi, int mx, int my) {
        int x = padX;
        int y = 40;
        String[] labels = vi ? CATEGORIES_VI : CATEGORIES;
        for (int i = 0; i < labels.length; i++) {
            int w = font.width(labels[i]) + 20;
            boolean active = i == categoryIdx;
            boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 22);
            AetherUiRenderer.drawRoundedBox(g, x, y, w, 22, 7,
                    active ? AetherTheme.withAlpha(theme.accent, 0x26) : (hov ? 0x24FFFFFF : 0x66161C28),
                    active ? theme.accent : (hov ? theme.borderStrong : 0x28FFFFFF));
            g.text(font, labels[i], x + (w - font.width(labels[i])) / 2, AetherUiRenderer.centerTextY(y, 22),
                    active ? theme.accent : (hov ? 0xFFFFFFFF : 0xFFCBD5E1), false);
            x += w + 6;
        }
    }

    private void drawServerCard(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme,
                                DiscoverServer s, int x, int y, int w, int h, int mx, int my, boolean isRecent, boolean vi) {
        boolean hov = modalServer == null && contextServer == null && AetherUiRenderer.hit(mx, my, x, y, w, h);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, h, 8, hov ? theme.hover : theme.elevated, hov ? theme.accent : theme.border);

        // Real server preview artwork (MIT ServerMappings CDN) or instant scenic voxel fallback
        int banH = h - 38;
        ServerBannerCache.BannerTex banner = ServerBannerCache.getBannerTexture(s);
        if (banner != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, banner.id(),
                    x + 2, y + 2, 0, 0, w - 4, banH, banner.w(), banner.h(), banner.w(), banner.h(), 0xFFFFFFFF);
        }
        // Only show centered name text on procedural fallback banners (keep real artwork clean!)
        if (banner == null || !banner.isRealArt()) {
            String bigName = s.name().toUpperCase(Locale.ROOT);
            if (font.width(bigName) > w - 20) bigName = font.plainSubstrByWidth(bigName, w - 24);
            g.text(font, bigName, x + (w - font.width(bigName)) / 2, AetherUiRenderer.centerTextY(y + 2, banH), 0xE6FFFFFF, true);
        }

        // Footer: favicon + name + live online count + smooth ping bars + crisp SDF Eye & Play buttons
        int fy = y + banH + 6;
        String key = s.ip().trim().toLowerCase(Locale.ROOT);
        FaviconTexture ft = favicons.get(key);
        if (ft != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, ft.textureLocation(), x + 7, fy + 2, 0, 0, 18, 18, 18, 18, 18, 18, 0xFFFFFFFF);
        } else {
            AetherUiRenderer.drawRoundedBox(g, x + 7, fy + 2, 18, 18, 5, s.bannerColor1(), 0x44FFFFFF);
            String m = s.name().substring(0, 1).toUpperCase(Locale.ROOT);
            g.text(font, m, x + 16 - font.width(m) / 2, AetherUiRenderer.centerTextY(fy + 2, 18), s.accentColor(), false);
        }

        String nameTxt = font.plainSubstrByWidth(s.name(), w - 82);
        g.text(font, nameTxt, x + 30, fy + 2, 0xFFF3F5F8, false);

        // Live ping bars + player count
        ServerData data = liveData.get(key);
        int pingMs = (data != null && data.ping > 0) ? (int) data.ping : -1;
        drawPingBars(g, x + 30, fy + 14, pingMs);
        String countTxt;
        if (isRecent) {
            countTxt = RecentServersStore.formatAgo(client.recentServers().lastJoined(s.ip()), vi);
        } else if (data != null && data.players != null) {
            countTxt = String.format(Locale.US, "%,d", data.players.online());
        } else {
            countTxt = "...";
        }
        g.text(font, countTxt, x + 46, fy + 13, 0xFF94A3B8, false);

        // Crisp sharp square 20x20 SDF More (⋯) & fixed Play (▶) buttons with hover tooltips
        int playX = x + w - 26;
        int eyeX = playX - 24;
        int btnY = fy + 2;
        boolean eHov = modalServer == null && contextServer == null && AetherUiRenderer.hit(mx, my, eyeX, btnY, 20, 20);
        boolean pHov = modalServer == null && contextServer == null && AetherUiRenderer.hit(mx, my, playX, btnY, 20, 20);
        AetherUiRenderer.drawSharpBox(g, eyeX, btnY, 20, 20,
                eHov ? 0x36FFFFFF : 0x18FFFFFF, eHov ? theme.accent : 0x26FFFFFF);
        AetheriumIconAtlas.drawIcon(g, "ui_more", eyeX + 4, btnY + 4, 12, eHov ? 0xFFFFFFFF : 0xFFCBD5E1);

        AetherUiRenderer.drawSharpBox(g, playX, btnY, 20, 20,
                pHov ? AetherTheme.withAlpha(theme.success, 0x3A) : 0x18FFFFFF,
                pHov ? theme.success : 0x26FFFFFF);
        AetheriumIconAtlas.drawIcon(g, "ui_play", playX + 5, btnY + 5, 10, pHov ? theme.success : 0xFFE2E8F0);

        if (eHov || pHov) {
            String tip = com.aetherium.companion.core.i18n.AetherI18n.tr(eHov ? "discover.tip.options" : "discover.tip.join");
            int tw = font.width(tip) + 12;
            int tx = Math.max(4, Math.min(viewW - tw - 4, (eHov ? eyeX : playX) + 10 - tw / 2));
            int ty = btnY - 19;
            AetherUiRenderer.drawSharpBox(g, tx, ty, tw, 16, AetherTheme.withAlpha(theme.surface, 0xF5), eHov ? theme.accent : theme.success);
            g.text(font, tip, tx + 6, AetherUiRenderer.centerTextY(font, ty, 16), 0xFFF8FAFC, false);
        }
    }

    private void drawPingBars(GuiGraphicsExtractor g, int x, int y, int pingMs) {
        int bars = pingMs < 0 ? 0 : (pingMs < 80 ? 4 : (pingMs < 150 ? 3 : (pingMs < 250 ? 2 : 1)));
        int col = pingMs < 0 ? 0xFF475569 : (pingMs < 80 ? 0xFF22C55E : (pingMs < 150 ? 0xFFFACC15 : 0xFFEF4444));
        for (int i = 0; i < 4; i++) {
            int bh = 2 + i * 2;
            g.fill(x + i * 3, y + 7 - bh, x + i * 3 + 2, y + 7, i < bars ? col : 0x44FFFFFF);
        }
    }

    // Screenshot 3: Server Information Modal
    private void drawServerInfoModal(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        g.fill(0, 0, viewW, viewH, 0x99000000);
        int mw = Math.min(viewW - 32, 360);
        int mh = 278;
        int mx0 = (viewW - mw) / 2;
        int my0 = (viewH - mh) / 2;
        AetherUiRenderer.drawCard(g, theme, mx0, my0, mw, mh, true);

        g.text(font, modalServer.name(), mx0 + 14, AetherUiRenderer.centerTextY(my0 + 8, 20), theme.textPrimary, false);
        boolean cHov = AetherUiRenderer.hit(mx, my, mx0 + mw - 28, my0 + 8, 20, 20);
        AetherUiRenderer.drawRoundedBox(g, mx0 + mw - 28, my0 + 8, 20, 20, 6, cHov ? theme.danger : theme.elevated, 0);
        AetheriumIconAtlas.drawIcon(g, "ui_close", mx0 + mw - 23, my0 + 13, 10, cHov ? 0xFFFFFFFF : theme.textSecondary);

        // Wide Banner using real server preview artwork
        int bw = mw - 28, bh = 96;
        ServerBannerCache.BannerTex modalBanner = ServerBannerCache.getBannerTexture(modalServer);
        if (modalBanner != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, modalBanner.id(),
                    mx0 + 14, my0 + 30, 0, 0, bw, bh, modalBanner.w(), modalBanner.h(), modalBanner.w(), modalBanner.h(), 0xFFFFFFFF);
        } else {
            AetherUiRenderer.drawRoundedBox(g, mx0 + 14, my0 + 30, bw, bh, 8, modalServer.bannerColor1(), 0x33FFFFFF);
        }
        if (modalBanner == null || !modalBanner.isRealArt()) {
            String title = modalServer.name().toUpperCase(Locale.ROOT);
            g.text(font, title, mx0 + (mw - font.width(title)) / 2, AetherUiRenderer.centerTextY(my0 + 30, bh), 0xFFFFFFFF, true);
        }

        FaviconTexture ft = favicons.get(modalServer.ip().toLowerCase(Locale.ROOT));
        if (ft != null) {
            g.blit(RenderPipelines.GUI_TEXTURED, ft.textureLocation(), mx0 + 22, my0 + 30 + bh - 34, 0, 0, 26, 26, 26, 26, 26, 26, 0xFFFFFFFF);
        }

        // Tag pills
        int tx = mx0 + 14;
        int ty = my0 + 134;
        for (String tag : modalServer.tags()) {
            int tw = font.width(tag) + 12;
            if (tx + tw > mx0 + mw - 14) break;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 15, 5, 0xFF1F2633, 0x26FFFFFF);
            g.text(font, tag, tx + 6, ty + 4, 0xFFCBD5E1, false);
            tx += tw + 5;
        }

        // IP, last joined, live online + ping
        ServerData data = liveData.get(modalServer.ip().toLowerCase(Locale.ROOT));
        long last = client.recentServers().lastJoined(modalServer.ip());
        String infoLine = modalServer.ip()
                + (last > 0 ? (" · " + RecentServersStore.formatAgo(last, vi)) : "");
        g.text(font, infoLine, mx0 + 14, my0 + 158, 0xFF94A3B8, false);

        String stats = "";
        if (data != null && data.players != null) {
            stats += String.format(Locale.US, "%,d / %,d online", data.players.online(), data.players.max());
        } else {
            stats += (vi ? "Đang ping server..." : "Pinging server...");
        }
        if (data != null && data.ping > 0) stats += " · " + data.ping + "ms";
        g.text(font, stats, mx0 + 14, my0 + 174, theme.accent, false);

        String desc = modalServer.description();
        if (data != null && data.motd != null && !data.motd.getString().isBlank()) {
            String motd = data.motd.getString().replace('\n', ' ').trim();
            if (!motd.isEmpty()) desc = motd;
        }
        if (font.width(desc) > mw - 28) desc = font.plainSubstrByWidth(desc, mw - 34) + "…";
        g.text(font, desc, mx0 + 14, my0 + 194, 0xFFE2E8F0, false);

        // Action buttons: [ Save ] [ Join server ] with crisp SDF icons & optical centering
        boolean isSaved = savedIps.contains(modalServer.ip().toLowerCase(Locale.ROOT));
        int btnY = my0 + mh - 36;
        int saveW = 92;
        int joinW = 110;
        int startX = mx0 + (mw - saveW - joinW - 10) / 2;

        boolean sHov = AetherUiRenderer.hit(mx, my, startX, btnY, saveW, 24);
        AetherUiRenderer.drawRoundedBox(g, startX, btnY, saveW, 24, 7,
                isSaved ? 0x2E22C55E : (sHov ? 0x33FFFFFF : 0xFF1F2633),
                isSaved ? 0x8822C55E : 0x33FFFFFF);
        String sLbl = isSaved ? (vi ? "Đã lưu" : "Saved") : (vi ? "Lưu" : "Save");
        AetherUiRenderer.drawCenteredIconLabel(g, font, "ui_bookmark", 10, 4, sLbl, startX, btnY, saveW, 24,
                isSaved ? 0xFF4ADE80 : 0xFFF3F5F8, isSaved ? 0xFF4ADE80 : 0xFFF3F5F8);

        int jx = startX + saveW + 10;
        boolean jHov = AetherUiRenderer.hit(mx, my, jx, btnY, joinW, 24);
        AetherUiRenderer.drawRoundedBox(g, jx, btnY, joinW, 24, 7, jHov ? 0xFF16A34A : 0xFF15803D, 0);
        String jLbl = vi ? "Vào server" : "Join server";
        AetherUiRenderer.drawCenteredIconLabel(g, font, "ui_play", 9, 4, jLbl, jx, btnY, joinW, 24, 0xFFFFFFFF, 0xFFFFFFFF);
    }

    // Right-click context popup with crisp 4x SDF vector icons (zero Unicode/pixel glyphs!)
    private void drawContextMenu(GuiGraphicsExtractor g, AetherTheme theme, boolean vi, int mx, int my) {
        int cw = 166, ch = 72;
        int cx = Math.min(viewW - cw - 8, contextX);
        int cy = Math.min(viewH - ch - 8, contextY);
        AetherUiRenderer.drawCard(g, theme, cx, cy, cw, ch, true);
        boolean isSaved = savedIps.contains(contextServer.ip().toLowerCase(Locale.ROOT));
        String[] icons = {"ui_play", isSaved ? "ui_check" : "ui_plus", "ui_info"};
        String[] opts = {
                com.aetherium.companion.core.i18n.AetherI18n.tr("discover.join"),
                com.aetherium.companion.core.i18n.AetherI18n.tr(isSaved ? "discover.saved" : "discover.save_list"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("discover.info")
        };
        for (int i = 0; i < 3; i++) {
            int ry = cy + 6 + i * 20;
            boolean hov = AetherUiRenderer.hit(mx, my, cx + 4, ry, cw - 8, 19);
            if (hov) AetherUiRenderer.drawSharpBox(g, cx + 4, ry, cw - 8, 19, theme.hover, theme.border);
            int iconCol = i == 0 ? (hov ? theme.success : 0xFF86EFAC)
                    : (i == 1 && isSaved ? theme.success : (hov ? theme.accent : theme.textSecondary));
            AetheriumIconAtlas.drawIcon(g, icons[i], cx + 10, ry + 5, 9, iconCol);
            g.text(font, opts[i], cx + 24, AetherUiRenderer.centerTextY(font, ry, 19),
                    i == 0 && hov ? theme.success : theme.textPrimary, false);
        }
    }

    private void saveServer(DiscoverServer s, boolean vi) {
        try {
            ServerList list = new ServerList(minecraft);
            list.load();
            String key = s.ip().trim().toLowerCase(Locale.ROOT);
            if (!savedIps.contains(key)) {
                list.add(new ServerData(s.name(), s.ip(), ServerData.Type.OTHER), false);
                list.save();
                savedIps.add(key);
                showToast((vi ? "Đã lưu " : "Saved ") + s.name());
            } else {
                showToast(vi ? "Server đã có trong danh sách" : "Already in Your Servers");
            }
        } catch (Throwable ignored) {}
    }

    private void joinServer(DiscoverServer s) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client != null) client.recentServers().recordJoin(s.ip());
        ServerData data = liveData.getOrDefault(s.ip().toLowerCase(Locale.ROOT), new ServerData(s.name(), s.ip(), ServerData.Type.OTHER));
        ConnectScreen.startConnecting(this, minecraft, ServerAddress.parseString(s.ip()), data, false, null);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);
        boolean vi = isVi(client);

        // Handle modal first
        if (modalServer != null) {
            if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return true;
            int mw = Math.min(viewW - 32, 360), mh = 278;
            int mx0 = (viewW - mw) / 2, my0 = (viewH - mh) / 2;
            if (!AetherUiRenderer.hit(mx, my, mx0, my0, mw, mh) || AetherUiRenderer.hit(mx, my, mx0 + mw - 28, my0 + 8, 20, 20)) {
                modalServer = null;
                return true;
            }
            int btnY = my0 + mh - 36;
            int saveW = 86, joinW = 104;
            int startX = mx0 + (mw - saveW - joinW - 10) / 2;
            if (AetherUiRenderer.hit(mx, my, startX, btnY, saveW, 24)) {
                saveServer(modalServer, vi);
                return true;
            }
            if (AetherUiRenderer.hit(mx, my, startX + saveW + 10, btnY, joinW, 24)) {
                DiscoverServer target = modalServer;
                modalServer = null;
                joinServer(target);
                return true;
            }
            return true;
        }

        // Handle right-click context popup
        if (contextServer != null) {
            int cw = 158, ch = 72;
            int cx = Math.min(viewW - cw - 8, contextX);
            int cy = Math.min(viewH - ch - 8, contextY);
            if (event.button() == InputConstants.MOUSE_BUTTON_LEFT && AetherUiRenderer.hit(mx, my, cx, cy, cw, ch)) {
                DiscoverServer target = contextServer;
                contextServer = null;
                if (my < cy + 26) joinServer(target);
                else if (my < cy + 46) saveServer(target, vi);
                else modalServer = target;
                return true;
            }
            contextServer = null;
            return true;
        }

        // Top bar clicks
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            int closeX = viewW - padX - 22;
            if (AetherUiRenderer.hit(mx, my, closeX, 10, 22, 22)) {
                onClose();
                return true;
            }
            int tabW = 186;
            int tabX = viewW - padX - 28 - tabW;
            if (AetherUiRenderer.hit(mx, my, tabX, 10, tabW / 2, 22)) {
                minecraft.gui.setScreen(new JoinMultiplayerScreen(rootParent));
                return true;
            }
            int sx = padX + 86;
            int sw = Math.max(120, Math.min(340, viewW - sx - 236));
            searchFocused = AetherUiRenderer.hit(mx, my, sx, 10, sw, 22);

            // Categories
            int cx = padX;
            String[] labels = vi ? CATEGORIES_VI : CATEGORIES;
            for (int i = 0; i < labels.length; i++) {
                int w = font.width(labels[i]) + 20;
                if (AetherUiRenderer.hit(mx, my, cx, 40, w, 22)) {
                    categoryIdx = i;
                    scrollY = 0;
                    pingVisibleBatch(6);
                    return true;
                }
                cx += w + 6;
            }
        }

        // Card clicks (left or right)
        int cols = bodyW >= 720 ? 4 : 3;
        int gap = 10;
        int cardW = (bodyW - gap * (cols - 1)) / cols;
        int cardH = 98;
        int y = (int) (bodyY + 4 - scrollY);

        List<DiscoverServer> recents = (searchQuery.isEmpty() && categoryIdx == 0) ? getRecentServers(client) : List.of();
        if (!recents.isEmpty()) {
            y += 16;
            for (int i = 0; i < Math.min(cols, recents.size()); i++) {
                int cx = padX + i * (cardW + gap);
                if (handleCardClick(recents.get(i), cx, y, cardW, cardH, mx, my, event.button())) return true;
            }
            y += cardH + 14;
        }
        y += 16;
        List<DiscoverServer> filtered = getFilteredServers();
        if (searchQuery.contains(".") && !searchQuery.contains(" ")) {
            String directIp = searchQuery.trim();
            if (filtered.stream().noneMatch(s -> s.ip().equalsIgnoreCase(directIp))) {
                filtered = new ArrayList<>(filtered);
                filtered.add(0, new DiscoverServer("direct_" + directIp, directIp, directIp, "Direct IP", "Custom",
                        List.of("Direct Connect"), "", 0xFF0C4A6E, 0xFF082F49, 0xFF38BDF8));
            }
        }
        for (int i = 0; i < filtered.size(); i++) {
            int cx = padX + (i % cols) * (cardW + gap);
            int cy = y + (i / cols) * (cardH + gap);
            if (handleCardClick(filtered.get(i), cx, cy, cardW, cardH, mx, my, event.button())) return true;
        }
        return false;
    }

    private boolean handleCardClick(DiscoverServer s, int x, int y, int w, int h, double mx, double my, int btn) {
        if (!AetherUiRenderer.hit(mx, my, x, y, w, h)) return false;
        if (btn == InputConstants.MOUSE_BUTTON_RIGHT) {
            contextServer = s;
            contextX = (int) mx;
            contextY = (int) my;
            return true;
        }
        if (btn == InputConstants.MOUSE_BUTTON_LEFT) {
            int playX = x + w - 26;
            int eyeX = playX - 24;
            int btnY = y + (h - 38) + 8;
            if (AetherUiRenderer.hit(mx, my, eyeX, btnY, 20, 20)) {
                modalServer = s;
                return true;
            }
            if (AetherUiRenderer.hit(mx, my, playX, btnY, 20, 20)) {
                joinServer(s);
                return true;
            }
            modalServer = s;
            return true;
        }
        return false;
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double hAmt, double vAmt) {
        if (modalServer != null) return true;
        scrollY = Math.max(0.0, Math.min(maxScrollY, scrollY - vAmt * 28.0));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (event.key() == InputConstants.KEY_ESCAPE) {
            if (modalServer != null) { modalServer = null; return true; }
            if (contextServer != null) { contextServer = null; return true; }
            if (searchFocused) { searchFocused = false; return true; }
        }
        if (searchFocused && event.key() == InputConstants.KEY_BACKSPACE && !searchQuery.isEmpty()) {
            searchQuery = searchQuery.substring(0, searchQuery.length() - 1);
            scrollY = 0;
            return true;
        }
        return super.keyPressed(event);
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (searchFocused && event.isAllowedChatCharacter()) {
            searchQuery += event.codepointAsString();
            scrollY = 0;
            return true;
        }
        return super.charTyped(event);
    }
}
