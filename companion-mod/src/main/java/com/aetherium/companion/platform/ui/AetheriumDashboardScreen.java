package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.ipc.LauncherIpcClient;
import com.aetherium.companion.core.mods.DependencyGuard;
import com.aetherium.companion.core.mods.ModEntryInfo;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.compat.ExternalHudAdapter;
import com.aetherium.companion.platform.compat.ExternalHudAdapterRegistry;
import com.aetherium.companion.platform.compat.ModConfigBridge;
import com.aetherium.companion.platform.hud.AetheriumHudInterceptor;
import com.aetherium.companion.platform.modules.BuiltInHudRenderer;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumIconAtlas;
import com.aetherium.companion.platform.render.AetheriumWallpaperManager;
import com.mojang.blaze3d.platform.InputConstants;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Lunar-Client-inspired clean dashboard strictly separating:
 *  - Built-in Mods (3-column card grid + 2-column Inspector with LIVE HUD Preview Stage)
 *  - External Mods (installed JARs, ModConfigBridge, native HUD editors, 0ms HUD mute, Fast Relaunch)
 *  - Settings (6 Aetherium UI Kits, Profiles, General toggles, live performance telemetry)
 */
public final class AetheriumDashboardScreen extends Screen {
    private enum Section { BUILTIN, EXTERNAL, SETTINGS }
    private enum BuiltinFilter { ALL, HUD, PVP, VISUAL, QOL }
    private enum ExternalFilter { ALL, HAS_HUD, HAS_CONFIG, ENABLED, DISABLED }
    private enum SettingsTab { GENERAL, FONTS, PERFORMANCE, STYLE, CONTROLS }

    private static final int[] RADIUS_PRESETS = {0, 4, 8, 14};

    private final Screen parent;
    private net.minecraft.client.gui.Font font;
    private Section section = Section.BUILTIN;
    private BuiltinFilter builtinFilter = BuiltinFilter.ALL;
    private ExternalFilter externalFilter = ExternalFilter.ALL;
    private SettingsTab settingsTab = SettingsTab.GENERAL;
    private String inspectingModuleId = null;
    private int previewBackdrop = 0; // 0 = dark, 1 = light, 2 = glass

    // Global HUD Style state (Apply to All) — clean monochrome no-bg default
    private String globalBgStyle = "none";
    private int globalCornerRadius = 0;
    private int globalBgOpacity = 78;
    private boolean globalShowBorder = true;
    private boolean globalTextShadow = true;
    private String globalTextColor = "#FFFFFF";

    // Crosshair interactive 15x15 canvas drag state
    private boolean drawingCrosshair = false;
    private char drawCrosshairValue = '1';

    // Keybind rebinding state in Controls tab
    private net.minecraft.client.KeyMapping rebindingKey = null;

    // Fonts tab state
    private int fontScope = 3; // 0=HUD, 1=UI, 2=Minecraft, 3=All (3-in-1)
    private String fontSearch = "";
    private boolean fontSearchFocused = false;
    private String fontSourceFilter = "all";
    private boolean draggingFontSize = false;
    private boolean draggingWpDim = false;
    private boolean draggingUiScale = false;
    private String fontDownloadStatus = "";

    private String searchQuery = "";
    private boolean searchFocused = false;
    private net.minecraft.client.gui.components.EditBox searchBox;
    private net.minecraft.client.gui.components.EditBox fontSearchBox;
    private double scrollY = 0.0;
    private double maxScrollY = 0.0;
    private String statusToast = "";
    private long toastExpireMs = 0L;

    // Active slider drag state inside options inspector
    private ModuleOptionsCatalog.OptionDef draggingSlider = null;
    private int dragSliderX = 0;
    private int dragSliderW = 1;

    private List<ModEntryInfo> externalMods = List.of();
    private final Map<String, Boolean> pendingModChanges = new LinkedHashMap<>();
    private final Map<String, ExternalHudAdapter> adapterById = new LinkedHashMap<>();
    private final Map<String, Float> toggleAnim = new LinkedHashMap<>();
    private long lastAnimNs = 0L;

    // Layout geometry
    private int winX, winY, winW, winH, bodyX, bodyY, bodyW, bodyH;

    // Inspector split geometry (shared between render and click handlers)
    private record InspectorLayout(
            boolean wide,
            int previewX, int previewY, int previewW, int previewH,
            int stageX, int stageY, int stageW, int stageH,
            int optX, int optY, int optW, int optH,
            int presetY, int moveBtnY
    ) {}

    public AetheriumDashboardScreen() {
        this(null);
    }

    public AetheriumDashboardScreen(Screen parent) {
        super(Component.literal("Aetherium Options"));
        this.parent = parent;
    }

    public static AetheriumDashboardScreen openModule(Screen parent, String moduleId) {
        AetheriumDashboardScreen s = new AetheriumDashboardScreen(parent);
        s.section = Section.BUILTIN;
        s.inspectingModuleId = moduleId;
        return s;
    }

    public static AetheriumDashboardScreen openSettings(Screen parent) {
        AetheriumDashboardScreen s = new AetheriumDashboardScreen(parent);
        s.section = Section.SETTINGS;
        s.settingsTab = SettingsTab.GENERAL;
        return s;
    }

    private void updateLayout(float uiScale) {
        int vw = AetherUiRenderer.scaledWidth(this.width, uiScale);
        int vh = AetherUiRenderer.scaledHeight(this.height, uiScale);
        winW = Math.min(vw - 20, 820);
        winH = Math.min(vh - 20, 488);
        winX = (vw - winW) / 2;
        winY = (vh - winH) / 2;
        bodyX = winX + 14;
        bodyY = winY + 76;
        bodyW = winW - 28;
        bodyH = winH - 90;
    }

    @Override
    protected void init() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        float uiScale = client != null ? client.profiles().state().uiScale : 1.0f;
        updateLayout(uiScale);
        refreshExternalMods();
        searchBox = new net.minecraft.client.gui.components.EditBox(super.font, 0, 0, 160, 16, Component.literal("Search"));
        searchBox.setBordered(false);
        searchBox.setMaxLength(64);
        searchBox.setValue(searchQuery);
        searchBox.setResponder(s -> { searchQuery = s; scrollY = 0; });
        this.addWidget(searchBox);

        fontSearchBox = new net.minecraft.client.gui.components.EditBox(super.font, 0, 0, 180, 16, Component.literal("FontSearch"));
        fontSearchBox.setBordered(false);
        fontSearchBox.setMaxLength(64);
        fontSearchBox.setValue(fontSearch);
        fontSearchBox.setResponder(s -> { fontSearch = s; scrollY = 0; });
        this.addWidget(fontSearchBox);
    }

    private InspectorLayout computeInspectorLayout(boolean isHud) {
        boolean wide = bodyW >= 540;
        if (wide) {
            int pW = Math.min(268, bodyW * 38 / 100);
            int gap = 12;
            int pX = bodyX;
            int pY = bodyY;
            int pH = bodyH;
            int stX = pX + 10;
            int stY = pY + 28;
            int stW = pW - 20;
            int reserveBottom = isHud ? 86 : 16;
            int stH = Math.max(96, pH - 28 - reserveBottom);
            int presetY = pY + pH - 58;
            int moveBtnY = pY + pH - 30;
            return new InspectorLayout(true, pX, pY, pW, pH, stX, stY, stW, stH,
                    pX + pW + gap, bodyY, bodyW - pW - gap, bodyH, presetY, moveBtnY);
        } else {
            int pH = 118;
            int gap = 8;
            int stX = bodyX + 10;
            int stY = bodyY + 26;
            int stW = bodyW - 20;
            int stH = pH - 36;
            return new InspectorLayout(false, bodyX, bodyY, bodyW, pH, stX, stY, stW, stH,
                    bodyX, bodyY + pH + gap, bodyW, Math.max(60, bodyH - pH - gap), -1, -1);
        }
    }

    private void refreshExternalMods() {
        Path modsDir = FabricLoader.getInstance().getGameDir().resolve("mods");
        List<ModEntryInfo> all = DependencyGuard.scanModsDir(modsDir);
        ModConfigBridge.ensureScanned();
        adapterById.clear();
        for (ExternalHudAdapter a : ExternalHudAdapterRegistry.getAllLoadedWithCatchAll()) {
            adapterById.put(a.modId(), a);
        }
        List<ModEntryInfo> filtered = new ArrayList<>();
        for (ModEntryInfo m : all) {
            if (AetheriumCompanionClient.MOD_ID.equals(m.modId)) continue;
            m.hasConfig = ModConfigBridge.hasConfig(m.modId);
            m.supportsModToggle = ModConfigBridge.supportsModToggle(m.modId);
            ExternalHudAdapter a = adapterById.get(m.modId);
            m.hasHud = (a != null && (a.hasNativeHudEditor() || !a.getInterceptedHudLayers().isEmpty()))
                    || !AetheriumHudInterceptor.getLayersForNamespace(m.modId).isEmpty();
            filtered.add(m);
        }
        externalMods = filtered;
    }

    private boolean isVi(AetheriumCompanionClient client) {
        String lang = client.profiles().state().languageOverride;
        if (lang == null || lang.isBlank()) lang = client.bridge().language;
        return lang == null || lang.toLowerCase(Locale.ROOT).startsWith("vi");
    }

    private void showToast(String msg) {
        statusToast = msg;
        toastExpireMs = System.currentTimeMillis() + 3000L;
    }

    @Override
    public boolean isPauseScreen() {
        return parent != null && parent.isPauseScreen();
    }

    @Override
    public void onClose() {
        AetheriumCompanionClient.getInstance().profiles().save();
        Minecraft.getInstance().gui.setScreen(parent);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        AetherTheme theme = client.activeTheme();
        if (this.minecraft != null && this.minecraft.level == null) {
            this.extractPanorama(g, delta);
        }
        if (client.profiles().state().enableBlur) {
            try {
                g.blurBeforeThisStratum();
            } catch (IllegalStateException ignored) {}
        }
        g.fill(0, 0, this.width, this.height, AetherTheme.withAlpha(theme.canvas, 0x3C));
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        net.minecraft.client.gui.Font uf = com.aetherium.companion.platform.render.AetheriumFontManager.uiFont(minecraft);
        this.font = uf != null ? uf : super.font;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        AetherTheme theme = client.activeTheme();
        boolean vi = isVi(client);
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        int smx = (int) Math.round(AetherUiRenderer.unscaleX(mouseX, this.width, uiScale));
        int smy = (int) Math.round(AetherUiRenderer.unscaleY(mouseY, this.height, uiScale));

        long nowNs = System.nanoTime();
        float dt = lastAnimNs == 0L ? 0.016f : Math.min(0.1f, (nowNs - lastAnimNs) / 1_000_000_000f);
        lastAnimNs = nowNs;

        AetherUiRenderer.beginUiScale(g, this.width, this.height, uiScale);

        // Floating glass shell + subtle top radial glow & specular hairline
        AetherUiRenderer.drawCard(g, theme, winX, winY, winW, winH, false);
        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, winX + 1, winY + 1, winX + winW - 1, winY + winH - 1);
        AetherUiRenderer.drawGlow(g, winX + winW / 2 - 160, winY - 26, 320, 96,
                AetherTheme.withAlpha(theme.accent, theme.isLight ? 0x16 : 0x22));
        if (!theme.hardShadow) {
            g.fill(winX + 14, winY + 1, winX + winW - 14, winY + 2, theme.isLight ? 0x55FFFFFF : 0x1FFFFFFF);
        }
        g.disableScissor();

        drawTopHeader(g, client, theme, vi, smx, smy);
        drawSubToolbar(g, client, theme, vi, smx, smy);

        if (section == Section.BUILTIN && inspectingModuleId != null) {
            renderModuleInspectorSplit(g, client, theme, vi, smx, smy, dt);
        } else {
            int clipBottom = (section == Section.EXTERNAL && !pendingModChanges.isEmpty()) ? (bodyY + bodyH - 34) : (bodyY + bodyH);
            AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, bodyX - 2, bodyY - 2, bodyX + bodyW + 2, clipBottom);
            switch (section) {
                case BUILTIN -> renderBuiltinGrid(g, client, theme, vi, smx, smy);
                case EXTERNAL -> renderExternalMods(g, client, theme, vi, smx, smy, dt);
                case SETTINGS -> renderSettings(g, client, theme, vi, smx, smy, dt);
            }
            g.disableScissor();
        }

        if (section == Section.EXTERNAL && !pendingModChanges.isEmpty()) {
            renderPendingRelaunchBar(g, client, theme, vi, smx, smy);
        }

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = font.width(statusToast) + 22;
            int tx = winX + (winW - tw) / 2;
            int ty = winY + winH - 32;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 22, 11,
                    AetherTheme.withAlpha(theme.surface, 0xEC), theme.accent);
            g.text(font, statusToast, tx + 11, ty + 7, theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private int[] computeTopTabsLayout(String[] labels) {
        int pad = 3, gap = 4;
        int innerW = 0;
        for (int i = 0; i < labels.length; i++) {
            innerW += font.width(labels[i]) + 14;
            if (i < labels.length - 1) innerW += gap;
        }
        int boxW = innerW + pad * 2;
        int boxX = winX + Math.max(140, (winW - boxW) / 2);
        if (boxX + boxW > winX + winW - 42) boxX = winX + winW - 42 - boxW;
        return new int[]{boxX, boxW, boxX + pad};
    }

    private void drawTopHeader(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        int hy = winY + 10;
        AetherUiRenderer.drawLogo(g, winX + 14, hy + 1, 22);
        g.text(font, "AETHERIUM", winX + 42, hy + 7, theme.textPrimary, !theme.isLight);

        // Clean borderless active profile text beside brand
        String prof = client.profiles().state().activeProfile;
        if (winW >= 680 && prof != null && !prof.isBlank()) {
            int px = winX + 42 + font.width("AETHERIUM") + 6;
            g.text(font, "· " + prof, px, hy + 7, theme.textMuted, false);
        }

        int enabledBuiltin = 0;
        for (var m : BuiltInHudRenderer.ALL_MODULES) {
            var cfg = client.profiles().active().modules.get(m.id());
            if (cfg != null && cfg.enabled) enabledBuiltin++;
        }
        String[] labels = {
                (vi ? "Mod Tích Hợp" : "Built-in Mods") + " · " + enabledBuiltin,
                (vi ? "Mod Ngoài" : "External Mods") + " · " + externalMods.size(),
                vi ? "Bố Cục HUD" : "HUD Layout",
                vi ? "Tủ Đồ" : "Locker",
                vi ? "Cài Đặt" : "Settings"
        };
        int[] tabLay = computeTopTabsLayout(labels);
        int boxX = tabLay[0], boxW = tabLay[1], sx = tabLay[2];

        AetherUiRenderer.drawRoundedBox(g, boxX, hy - 1, boxW, 26, 13,
                AetherTheme.withAlpha(theme.rail, 0x82), theme.border);
        int cx = sx;
        for (int i = 0; i < labels.length; i++) {
            int pw = font.width(labels[i]) + 14;
            boolean active = (i == 0 && section == Section.BUILTIN)
                    || (i == 1 && section == Section.EXTERNAL)
                    || (i == 4 && section == Section.SETTINGS);
            boolean hov = AetherUiRenderer.hit(mx, my, cx, hy + 2, pw, 20);
            if (active || hov) {
                AetherUiRenderer.drawRoundedBox(g, cx, hy + 2, pw, 20, 10,
                        active ? theme.accent : theme.hover, 0);
            }
            g.text(font, labels[i], cx + (pw - font.width(labels[i])) / 2, AetherUiRenderer.centerTextY(font, hy + 2, 20),
                    active ? theme.accentContrast : (hov ? theme.textPrimary : theme.textSecondary),
                    false);
            cx += pw + 4;
        }

        // Sleek close button with crisp 4x SDF X icon
        int closeX = winX + winW - 32;
        boolean cHov = AetherUiRenderer.hit(mx, my, closeX, hy + 1, 22, 22);
        AetherUiRenderer.drawRoundedBox(g, closeX, hy + 1, 22, 22, 11,
                cHov ? theme.danger : theme.elevated, cHov ? 0 : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_close", closeX + 6, hy + 7, 10, cHov ? 0xFFFFFFFF : theme.textSecondary);

        g.fill(winX + 12, winY + 42, winX + winW - 12, winY + 43, theme.border);
    }

    private void drawSubToolbar(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        int ty = winY + 49;
        if (section == Section.BUILTIN && inspectingModuleId == null) {
            int cx = bodyX;
            cx = drawFilterPill(g, theme, cx, ty, vi ? "Tất cả" : "All", builtinFilter == BuiltinFilter.ALL, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, "HUD", builtinFilter == BuiltinFilter.HUD, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, "PvP", builtinFilter == BuiltinFilter.PVP, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, "Visual", builtinFilter == BuiltinFilter.VISUAL, mx, my);
            drawFilterPill(g, theme, cx, ty, "QoL", builtinFilter == BuiltinFilter.QOL, mx, my);
            drawSearchBox(g, theme, vi ? "Tìm mod tích hợp..." : "Search built-in mods...", bodyX + bodyW - 188, ty, 188);
        } else if (section == Section.BUILTIN) {
            var meta = findModuleMeta(inspectingModuleId);
            var cfg = client.profiles().active().module(inspectingModuleId, new AetherConfig.ModuleConfig());
            int cx = bodyX;
            cx = drawSmallButtonWithIcon(g, theme, cx, ty, "ui_back", vi ? "Quay lại" : "Back", false, mx, my);
            if (meta != null) {
                AetherUiRenderer.drawModuleIcon(g, theme, meta.id(), cx + 6, ty + 3, 14, cfg.enabled);
                g.text(font, meta.name(), cx + 25, ty + 6, theme.textPrimary, !theme.isLight);
            }
            int rx = bodyX + bodyW;
            String rstTxt = vi ? "Đặt lại" : "Reset";
            int rw = font.width(rstTxt) + 14;
            rx -= rw;
            drawSmallButton(g, theme, rx, ty, rstTxt, false, mx, my);
            if (meta != null && meta.isHud()) {
                String mvTxt = vi ? "Di chuyển HUD" : "Move HUD";
                int mw = font.width(mvTxt) + 14;
                rx -= mw + 6;
                drawSmallButton(g, theme, rx, ty, mvTxt, false, mx, my);
            }
            String stTxt = cfg.enabled ? (vi ? "ĐANG BẬT" : "ENABLED") : (vi ? "ĐANG TẮT" : "DISABLED");
            int sw = font.width(stTxt) + 26;
            rx -= sw + 6;
            boolean sHov = AetherUiRenderer.hit(mx, my, rx, ty, sw, 20);
            int sBg = cfg.enabled ? (sHov ? 0x4222C55E : 0x2E22C55E) : (sHov ? theme.hover : theme.elevated);
            AetherUiRenderer.drawRoundedBox(g, rx, ty, sw, 20, 10, sBg, cfg.enabled ? AetherTheme.withAlpha(theme.success, 0x99) : theme.border);
            AetherUiRenderer.drawCircle(g, rx + 8, ty + 7, 6, cfg.enabled ? theme.success : theme.textMuted);
            g.text(font, stTxt, rx + 18, ty + 6, cfg.enabled ? theme.success : theme.textSecondary, false);
        } else if (section == Section.EXTERNAL) {
            int cx = bodyX;
            cx = drawFilterPill(g, theme, cx, ty, vi ? "Tất cả" : "All", externalFilter == ExternalFilter.ALL, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, vi ? "Có HUD" : "Has HUD", externalFilter == ExternalFilter.HAS_HUD, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, vi ? "Có Config" : "Config", externalFilter == ExternalFilter.HAS_CONFIG, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, vi ? "Bật" : "On", externalFilter == ExternalFilter.ENABLED, mx, my);
            drawFilterPill(g, theme, cx, ty, vi ? "Tắt" : "Off", externalFilter == ExternalFilter.DISABLED, mx, my);
            drawSearchBox(g, theme, vi ? "Tìm mod ngoài..." : "Search external mods...", bodyX + bodyW - 188, ty, 188);
        } else {
            int cx = bodyX;
            cx = drawFilterPill(g, theme, cx, ty, com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.general"), settingsTab == SettingsTab.GENERAL, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.fonts"), settingsTab == SettingsTab.FONTS, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.performance"), settingsTab == SettingsTab.PERFORMANCE, mx, my);
            cx = drawFilterPill(g, theme, cx, ty, com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.style"), settingsTab == SettingsTab.STYLE, mx, my);
            drawFilterPill(g, theme, cx, ty, com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.controls"), settingsTab == SettingsTab.CONTROLS, mx, my);
        }
    }

    private int drawFilterPill(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, String label, boolean active, int mx, int my) {
        int w = font.width(label) + 16;
        boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 20);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 20, 7,
                active ? theme.accentSoft : (hov ? theme.hover : theme.elevated),
                active ? theme.accent : theme.border);
        g.text(font, label, x + (w - font.width(label)) / 2, AetherUiRenderer.centerTextY(y, 20), active ? theme.accent : theme.textSecondary, false);
        return x + w + 5;
    }

    private int drawSmallButton(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, String label, boolean accent, int mx, int my) {
        int w = font.width(label) + 16;
        boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 20);
        int bg = accent ? (hov ? theme.accentHover : theme.accent) : (hov ? theme.hover : theme.elevated);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 20, 7, bg, accent ? 0 : (hov ? theme.borderStrong : theme.border));
        g.text(font, label, x + (w - font.width(label)) / 2, AetherUiRenderer.centerTextY(y, 20), accent ? theme.accentContrast : theme.textPrimary, false);
        return x + w + 5;
    }

    private int drawSmallButtonWithIcon(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, String iconId, String label, boolean accent, int mx, int my) {
        int w = font.width(label) + 28;
        boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 20);
        int bg = accent ? (hov ? theme.accentHover : theme.accent) : (hov ? theme.hover : theme.elevated);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 20, 7, bg, accent ? 0 : (hov ? theme.borderStrong : theme.border));
        int fg = accent ? theme.accentContrast : theme.textPrimary;
        AetherUiRenderer.drawCenteredIconLabel(g, font, iconId, 10, 4, label, x, y, w, 20, fg, fg);
        return x + w + 5;
    }

    private void drawSearchBox(GuiGraphicsExtractor g, AetherTheme theme, String placeholder, int x, int y, int w) {
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 20, 7, theme.elevated, searchFocused ? theme.accent : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_search", x + 6, y + 5, 10, searchFocused ? theme.accent : theme.textMuted);
        int reserveRight = searchQuery.isEmpty() ? 24 : 38;
        String disp = searchQuery.isEmpty() ? placeholder : searchQuery;
        String cursor = searchFocused && (System.currentTimeMillis() / 500 % 2 == 0) ? "_" : "";
        if (font.width(disp) > w - reserveRight) disp = font.plainSubstrByWidth(disp, w - reserveRight - 4);
        g.text(font, disp + cursor, x + 20, AetherUiRenderer.centerTextY(font, y, 20), searchQuery.isEmpty() ? theme.textMuted : theme.textPrimary, false);
        if (!searchQuery.isEmpty()) {
            AetheriumIconAtlas.drawIcon(g, "ui_close", x + w - 14, y + 6, 8, theme.textMuted);
        }
    }

    private static String normalizeSearch(String s) {
        if (s == null || s.isEmpty()) return "";
        String nfd = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD);
        return nfd.replaceAll("\\p{M}+", "").replace('đ', 'd').replace('Đ', 'D').toLowerCase(Locale.ROOT);
    }

    // ------------------------------------------------------------------
    // SECTION 1: BUILT-IN MODS (Lunar Client 3-Column Card Grid)
    // ------------------------------------------------------------------
    private List<BuiltInHudRenderer.HudModuleMeta> filteredBuiltin() {
        String q = normalizeSearch(searchQuery.trim());
        List<BuiltInHudRenderer.HudModuleMeta> out = new ArrayList<>();
        for (var m : BuiltInHudRenderer.ALL_MODULES) {
            if (builtinFilter == BuiltinFilter.HUD && !"HUD".equals(m.category())) continue;
            if (builtinFilter == BuiltinFilter.PVP && !"PvP".equals(m.category())) continue;
            if (builtinFilter == BuiltinFilter.VISUAL && !"Visual".equals(m.category())) continue;
            if (builtinFilter == BuiltinFilter.QOL && !"QoL".equals(m.category())) continue;
            if (!q.isEmpty()) {
                boolean hit = normalizeSearch(m.name()).contains(q)
                        || normalizeSearch(m.desc()).contains(q)
                        || normalizeSearch(m.id()).contains(q)
                        || normalizeSearch(m.category()).contains(q);
                if (!hit) continue;
            }
            out.add(m);
        }
        return out;
    }

    private void renderBuiltinGrid(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        List<BuiltInHudRenderer.HudModuleMeta> list = filteredBuiltin();
        int cols = 3, gap = 10;
        int cardW = (bodyW - gap * (cols - 1)) / cols;
        int cardH = 94;
        int rows = (list.size() + cols - 1) / cols;
        maxScrollY = Math.max(0.0, rows * (cardH + gap) - bodyH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        for (int i = 0; i < list.size(); i++) {
            var meta = list.get(i);
            int x = bodyX + (i % cols) * (cardW + gap);
            int y = (int) (bodyY + (i / cols) * (cardH + gap) - scrollY);
            if (y + cardH < bodyY - 2 || y > bodyY + bodyH + 2) continue;

            var cfg = client.profiles().active().module(meta.id(), new AetherConfig.ModuleConfig());
            boolean cardHov = AetherUiRenderer.hit(mx, my, x, y, cardW, cardH);

            AetherUiRenderer.drawRoundedBox(g, x, y, cardW, cardH, 10,
                    cardHov ? theme.hover : theme.elevated,
                    cfg.enabled ? AetherTheme.withAlpha(theme.accent, cardHov ? 0xCC : 0x7A) : (cardHov ? theme.borderStrong : theme.border));

            // Borderless soft icon badge with razor-sharp 4x SDF vector icon
            int badgeBg = cfg.enabled ? theme.accentSoft : 0x16FFFFFF;
            AetherUiRenderer.drawRoundedBox(g, x + 10, y + 10, 28, 28, 8, badgeBg, 0);
            AetherUiRenderer.drawModuleIcon(g, theme, meta.id(), x + 15, y + 15, 18, cfg.enabled);

            // Top-right clean borderless category text + live status dot
            int catX = x + cardW - font.width(meta.category()) - 18;
            g.text(font, meta.category(), catX, y + 13, theme.textMuted, false);
            AetherUiRenderer.drawCircle(g, x + cardW - 13, y + 14, 6, cfg.enabled ? theme.success : theme.textMuted);

            // Title & truncated description
            g.text(font, meta.name(), x + 44, y + 13, theme.textPrimary, !theme.isLight);
            String desc = meta.desc();
            if (font.width(desc) > cardW - 54) {
                while (desc.length() > 6 && font.width(desc + "…") > cardW - 54) desc = desc.substring(0, desc.length() - 1);
                desc += "…";
            }
            g.text(font, desc, x + 44, y + 26, theme.textMuted, false);

            // Soft-tinted split footer bar
            int btnY = y + cardH - 30;
            int innerW = cardW - 20;
            int toggleW = (innerW - 6) * 56 / 100;
            int optW = innerW - 6 - toggleW;

            boolean tHov = AetherUiRenderer.hit(mx, my, x + 10, btnY, toggleW, 20);
            int tBg = cfg.enabled ? (tHov ? 0x4222C55E : 0x2E22C55E) : (tHov ? theme.hover : AetherTheme.withAlpha(theme.surface, 0xAA));
            int tBorder = cfg.enabled ? AetherTheme.withAlpha(theme.success, 0x88) : theme.border;
            AetherUiRenderer.drawRoundedBox(g, x + 10, btnY, toggleW, 20, 6, tBg, tBorder);
            String tTxt = cfg.enabled ? (vi ? "ĐANG BẬT" : "ENABLED") : (vi ? "TẮT" : "DISABLED");
            int tw = font.width(tTxt) + (cfg.enabled ? 10 : 0);
            int tx = x + 10 + (toggleW - tw) / 2;
            if (cfg.enabled) {
                AetherUiRenderer.drawCircle(g, tx, btnY + 7, 6, theme.success);
                tx += 10;
            }
            g.text(font, tTxt, tx, AetherUiRenderer.centerTextY(btnY, 20), cfg.enabled ? theme.success : theme.textSecondary, false);

            int optX = x + 10 + toggleW + 6;
            boolean oHov = AetherUiRenderer.hit(mx, my, optX, btnY, optW, 20);
            AetherUiRenderer.drawRoundedBox(g, optX, btnY, optW, 20, 6,
                    oHov ? theme.accentSoft : AetherTheme.withAlpha(theme.surface, 0xAA),
                    oHov ? theme.accent : theme.border);
            String oTxt = vi ? "Tùy chỉnh" : "Options";
            g.text(font, oTxt, optX + (optW - font.width(oTxt)) / 2, AetherUiRenderer.centerTextY(btnY, 20), oHov ? theme.accent : theme.textPrimary, false);
        }
    }

    // ------------------------------------------------------------------
    // SECTION 1B: 2-COLUMN INSPECTOR WITH LIVE HUD PREVIEW STAGE
    // ------------------------------------------------------------------
    private void renderModuleInspectorSplit(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my, float dt) {
        var meta = findModuleMeta(inspectingModuleId);
        if (meta == null) { inspectingModuleId = null; return; }
        var cfg = client.profiles().active().module(inspectingModuleId, new AetherConfig.ModuleConfig());
        var opts = ModuleOptionsCatalog.forModule(meta.id(), meta.isHud(), cfg);
        boolean isCrosshair = "crosshair".equals(meta.id());
        InspectorLayout lay = computeInspectorLayout(meta.isHud() || isCrosshair);

        // LEFT / TOP: PINNED LIVE PREVIEW STAGE CARD
        AetherUiRenderer.drawRoundedBox(g, lay.previewX, lay.previewY, lay.previewW, lay.previewH, 10,
                theme.elevated, theme.borderStrong);

        String pTitle = isCrosshair
                ? (vi ? "XEM TRƯỚC & TỰ VẼ TÂM" : "PREVIEW & DRAW")
                : (vi ? "XEM TRƯỚC TRỰC TIẾP" : "LIVE PREVIEW");
        g.text(font, pTitle, lay.previewX + 10, lay.previewY + 10, theme.textMuted, false);

        if (meta.isHud() || isCrosshair) {
            String bdLbl = previewBackdrop == 0 ? (vi ? "Nền: Tối" : "Dark")
                    : (previewBackdrop == 1 ? (vi ? "Nền: Sáng" : "Light") : (vi ? "Nền: Kính" : "Glass"));
            int bw = font.width(bdLbl) + 4;
            int bx = lay.previewX + lay.previewW - bw - 10;
            boolean bHov = AetherUiRenderer.hit(mx, my, bx - 4, lay.previewY + 6, bw + 8, 16);
            g.text(font, bdLbl, bx, lay.previewY + 10, bHov ? theme.accent : theme.textSecondary, false);
        }

        // Viewport background with crisp dot grid
        int stageBg = previewBackdrop == 0 ? 0xB8090B10 : (previewBackdrop == 1 ? 0xCCDAE4F0 : 0x40090A0E);
        int dotCol = previewBackdrop == 1 ? 0x260F172A : 0x22FFFFFF;
        AetherUiRenderer.drawRoundedBox(g, lay.stageX, lay.stageY, lay.stageW, lay.stageH, 8, stageBg, theme.border);
        float uiScale = client.profiles().state().uiScale;
        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, lay.stageX + 1, lay.stageY + 1, lay.stageX + lay.stageW - 1, lay.stageY + lay.stageH - 1);
        for (int dx = lay.stageX + 10; dx < lay.stageX + lay.stageW - 4; dx += 12) {
            for (int dy = lay.stageY + 10; dy < lay.stageY + lay.stageH - 4; dy += 12) {
                g.fill(dx, dy, dx + 1, dy + 1, dotCol);
            }
        }
        int scx = lay.stageX + lay.stageW / 2;
        int scy = lay.stageY + lay.stageH / 2;
        if (isCrosshair) {
            String xhStyle = cfg.getParam("crosshairStyle", "cross");
            if ("custom".equals(xhStyle)) {
                renderCrosshairEditorCanvas(g, theme, cfg, lay, mx, my);
            } else {
                BuiltInHudRenderer.renderCrosshair(g, theme, cfg, scx, scy, 2);
                // 1:1 actual size corner badge
                int bx = lay.stageX + lay.stageW - 36;
                int by = lay.stageY + 6;
                AetherUiRenderer.drawRoundedBox(g, bx, by, 30, 30, 6, 0xAA0A0D14, theme.border);
                BuiltInHudRenderer.renderCrosshair(g, theme, cfg, bx + 15, by + 15, 1);
                g.text(font, "1x", bx + 2, by + 21, theme.textMuted, false);
            }
        } else if (meta.isHud()) {
            client.hudRenderer().extractSingleModulePreview(g, minecraft, client, meta.id(), scx, scy, lay.stageW - 16, lay.stageH - 16);
        } else {
            AetherUiRenderer.drawRoundedBox(g, scx - 22, scy - 32, 44, 44, 10, theme.accentSoft, theme.accent);
            AetherUiRenderer.drawModuleIcon(g, theme, meta.id(), scx - 7, scy - 17, 14, cfg.enabled);
            String usage = switch (meta.id()) {
                case "zoom" -> vi ? "Giữ phím C + Cuộn chuột" : "Hold C + Scroll Wheel";
                case "freelook" -> vi ? "Giữ phím Alt để xoay 360°" : "Hold Alt to Orbit 360°";
                case "fullbright" -> vi ? "Tăng sáng Lightmap tối đa" : "Max Lightmap Boost";
                default -> meta.desc();
            };
            g.text(font, usage, scx - font.width(usage) / 2, scy + 20, theme.textSecondary, false);
        }
        g.disableScissor();

        // Crosshair quick controls below preview stage
        if (lay.wide && isCrosshair) {
            String xhStyle = cfg.getParam("crosshairStyle", "cross");
            if ("custom".equals(xhStyle)) {
                String tip = vi ? "Trái: Vẽ · Phải: Xóa (15×15)" : "LMB: Draw · RMB: Erase (15×15)";
                g.text(font, tip, lay.previewX + (lay.previewW - font.width(tip)) / 2, lay.presetY - 14, theme.textMuted, false);
                boolean mirror = cfg.getBoolParam("crosshairMirror", true);
                int gap = 4;
                int bw = (lay.previewW - 20 - gap * 2) / 3;
                String[] btns = {
                        vi ? (mirror ? "Đối xứng" : "Tự do") : (mirror ? "Mirror" : "Free"),
                        vi ? "Mẫu" : "Preset",
                        vi ? "Xóa" : "Clear"
                };
                for (int i = 0; i < 3; i++) {
                    int bx = lay.previewX + 10 + i * (bw + gap);
                    boolean act = i == 0 && mirror;
                    boolean hov = AetherUiRenderer.hit(mx, my, bx, lay.presetY, bw, 20);
                    AetherUiRenderer.drawRoundedBox(g, bx, lay.presetY, bw, 20, 6,
                            act ? theme.accent : (hov ? theme.hover : AetherTheme.withAlpha(theme.surface, 0xCC)),
                            act ? 0 : theme.border);
                    g.text(font, btns[i], bx + (bw - font.width(btns[i])) / 2, AetherUiRenderer.centerTextY(lay.presetY, 20),
                            act ? theme.accentContrast : theme.textSecondary, false);
                }
                String done = vi ? "Đang ở chế độ Tự vẽ" : "Custom Draw Active";
                g.text(font, done, lay.previewX + (lay.previewW - font.width(done)) / 2, AetherUiRenderer.centerTextY(lay.moveBtnY, 22), theme.accent, false);
            } else {
                String spec = vi ? "Đang xem trước 2x (góc phải: 1x)" : "2x Live Preview (corner: 1x)";
                g.text(font, spec, lay.previewX + (lay.previewW - font.width(spec)) / 2, lay.presetY - 14, theme.textMuted, false);
                String drawBtn = vi ? "Tự vẽ tâm ngắm (15×15)" : "Draw Custom Crosshair (15×15)";
                boolean dHov = AetherUiRenderer.hit(mx, my, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22);
                AetherUiRenderer.drawRoundedBox(g, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22, 7,
                        dHov ? theme.accentHover : theme.accentSoft, dHov ? 0 : theme.accent);
                g.text(font, drawBtn, lay.previewX + (lay.previewW - font.width(drawBtn)) / 2, AetherUiRenderer.centerTextY(lay.moveBtnY, 22),
                        dHov ? theme.accentContrast : theme.accent, false);
            }
        }
        // Corner radius quick presets & Move HUD button inside wide preview card
        if (lay.wide && meta.isHud()) {
            String spec = String.format(Locale.ROOT, "r=%dpx · %.2fx · %s",
                    cfg.cornerRadius(), cfg.scale, ModuleOptionsCatalog.bgStyleLabel(cfg.bgStyle(), vi));
            g.text(font, spec, lay.previewX + (lay.previewW - font.width(spec)) / 2, lay.presetY - 14, theme.textMuted, false);

            int gap = 4;
            int chipW = (lay.previewW - 20 - gap * 3) / 4;
            String[] chipLabels = vi ? new String[]{"0px", "4px", "8px", "14px"} : new String[]{"0px", "4px", "8px", "14px"};
            for (int i = 0; i < RADIUS_PRESETS.length; i++) {
                int cx = lay.previewX + 10 + i * (chipW + gap);
                boolean active = cfg.cornerRadius() == RADIUS_PRESETS[i];
                boolean hov = AetherUiRenderer.hit(mx, my, cx, lay.presetY, chipW, 20);
                AetherUiRenderer.drawRoundedBox(g, cx, lay.presetY, chipW, 20, Math.min(8, RADIUS_PRESETS[i] / 2 + 2),
                        active ? theme.accent : (hov ? theme.hover : AetherTheme.withAlpha(theme.surface, 0xCC)),
                        active ? 0 : theme.border);
                g.text(font, chipLabels[i], cx + (chipW - font.width(chipLabels[i])) / 2, lay.presetY + 6,
                        active ? theme.accentContrast : theme.textSecondary, false);
            }

            String mvTxt = vi ? "Di chuyển vị trí HUD" : "Move HUD Position";
            boolean mHov = AetherUiRenderer.hit(mx, my, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22);
            AetherUiRenderer.drawRoundedBox(g, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22, 7,
                    mHov ? theme.accentHover : theme.accentSoft, mHov ? 0 : theme.accent);
            g.text(font, mvTxt, lay.previewX + (lay.previewW - font.width(mvTxt)) / 2, lay.moveBtnY + 7,
                    mHov ? theme.accentContrast : theme.accent, false);
        }

        // RIGHT / BOTTOM: SCROLLABLE GROUPED OPTIONS COLUMN
        int contentH = computeInspectorContentHeight(opts);
        maxScrollY = Math.max(0.0, contentH - lay.optH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, lay.optX - 2, lay.optY - 2, lay.optX + lay.optW + 2, lay.optY + lay.optH);
        int y = (int) (lay.optY - scrollY);
        String lastGroup = "";
        for (var opt : opts) {
            if (!opt.group().equals(lastGroup)) {
                lastGroup = opt.group();
                if (y + 18 >= lay.optY && y <= lay.optY + lay.optH) {
                    String gTitle = ModuleOptionsCatalog.groupTitle(lastGroup, vi);
                    g.text(font, gTitle, lay.optX + 2, y + 6, theme.textMuted, false);
                    int lineX = lay.optX + font.width(gTitle) + 8;
                    if (lineX < lay.optX + lay.optW - 4) {
                        g.fill(lineX, y + 10, lay.optX + lay.optW - 2, y + 11, theme.border);
                    }
                }
                y += 18;
            }
            int rowH = opt.kind() == ModuleOptionsCatalog.Kind.CHOICE ? 46 : 34;
            if (y + rowH >= lay.optY && y <= lay.optY + lay.optH) {
                boolean rowHov = AetherUiRenderer.hit(mx, my, lay.optX, y, lay.optW, rowH - 4);
                AetherUiRenderer.drawRoundedBox(g, lay.optX, y, lay.optW, rowH - 4, 7,
                        rowHov ? theme.hover : theme.elevated, rowHov ? theme.borderStrong : theme.border);

                switch (opt.kind()) {
                    case TOGGLE -> {
                        g.text(font, opt.label(vi), lay.optX + 12, y + 11, theme.textPrimary, false);
                        boolean val = Boolean.TRUE.equals(opt.getter().get());
                        float anim = animateToggle("opt_" + meta.id() + "_" + opt.key(), val, dt, client.profiles().state().enableAnimations);
                        AetherUiRenderer.drawToggle(g, theme, lay.optX + lay.optW - 44, y + 6, val, anim, rowHov);
                    }
                    case SLIDER -> {
                        g.text(font, opt.label(vi), lay.optX + 12, y + 11, theme.textPrimary, false);
                        float val = ((Number) opt.getter().get()).floatValue();
                        float ratio = (val - opt.min()) / Math.max(0.0001f, opt.max() - opt.min());
                        int sw = Math.min(148, lay.optW * 40 / 100);
                        int sx = lay.optX + lay.optW - sw - 12;
                        String valStr = opt.step() >= 1f
                                ? (Math.round(val) + opt.suffix())
                                : (String.format(Locale.ROOT, "%.2f", val) + opt.suffix());
                        g.text(font, valStr, sx - font.width(valStr) - 10, y + 11, theme.accent, false);
                        boolean active = draggingSlider != null && draggingSlider.key().equals(opt.key());
                        boolean sHov = active || AetherUiRenderer.hit(mx, my, sx - 6, y + 4, sw + 12, 22);
                        AetherUiRenderer.drawSlider(g, theme, sx, y + 7, sw, ratio, sHov);
                    }
                    case COLOR -> {
                        g.text(font, opt.label(vi), lay.optX + 12, y + 11, theme.textPrimary, false);
                        String cur = String.valueOf(opt.getter().get());
                        int sx = lay.optX + lay.optW - (opt.choices().length * 20) - 8;
                        for (String hex : opt.choices()) {
                            boolean sel = hex.equalsIgnoreCase(cur);
                            boolean cHov = AetherUiRenderer.hit(mx, my, sx - 2, y + 6, 18, 18);
                            AetherUiRenderer.drawColorSwatch(g, theme, sx, y + 8, 14, hex, sel, cHov);
                            sx += 20;
                        }
                    }
                    case CHOICE -> {
                        g.text(font, opt.label(vi), lay.optX + 12, y + 5, theme.textPrimary, false);
                        String cur = String.valueOf(opt.getter().get());
                        int segX = lay.optX + 10;
                        int segY = y + 18;
                        int segW = lay.optW - 20;
                        int segH = 19;
                        AetherUiRenderer.drawRoundedBox(g, segX, segY, segW, segH, 6,
                                AetherTheme.withAlpha(theme.surface, 0xCC), theme.border);
                        int n = opt.choices().length;
                        int eachW = (segW - 4) / n;
                        for (int i = 0; i < n; i++) {
                            String ch = opt.choices()[i];
                            String lbl = opt.choiceLabel(i, vi);
                            int cx = segX + 2 + i * eachW;
                            int cw = (i == n - 1) ? (segX + segW - 2 - cx) : eachW;
                            boolean sel = ch.equalsIgnoreCase(cur);
                            boolean hov = AetherUiRenderer.hit(mx, my, cx, segY + 1, cw, segH - 2);
                            if (sel || hov) {
                                AetherUiRenderer.drawRoundedBox(g, cx, segY + 1, cw, segH - 2, 5,
                                        sel ? theme.accent : theme.hover, 0);
                            }
                            g.text(font, lbl, cx + (cw - font.width(lbl)) / 2, segY + 6,
                                    sel ? theme.accentContrast : (hov ? theme.textPrimary : theme.textSecondary), false);
                        }
                    }
                }
            }
            y += rowH;
        }
        g.disableScissor();
    }

    private static int computeInspectorContentHeight(List<ModuleOptionsCatalog.OptionDef> opts) {
        int h = 0;
        String lastGroup = "";
        for (var opt : opts) {
            if (!opt.group().equals(lastGroup)) {
                lastGroup = opt.group();
                h += 18;
            }
            h += (opt.kind() == ModuleOptionsCatalog.Kind.CHOICE ? 46 : 34);
        }
        return h;
    }

    // ------------------------------------------------------------------
    // SECTION 2: EXTERNAL MODS
    // ------------------------------------------------------------------
    private List<ModEntryInfo> filteredExternal() {
        String q = searchQuery.trim().toLowerCase(Locale.ROOT);
        List<ModEntryInfo> out = new ArrayList<>();
        for (ModEntryInfo m : externalMods) {
            if (!q.isEmpty() && !m.displayName.toLowerCase(Locale.ROOT).contains(q) && !m.modId.toLowerCase(Locale.ROOT).contains(q)) continue;
            boolean effOn = pendingModChanges.getOrDefault(m.fileName, m.enabled);
            if (externalFilter == ExternalFilter.HAS_HUD && !m.hasHud) continue;
            if (externalFilter == ExternalFilter.HAS_CONFIG && !m.hasConfig) continue;
            if (externalFilter == ExternalFilter.ENABLED && !effOn) continue;
            if (externalFilter == ExternalFilter.DISABLED && effOn) continue;
            out.add(m);
        }
        return out;
    }

    private void renderExternalMods(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my, float dt) {
        int rowH = 42;
        List<ModEntryInfo> list = filteredExternal();
        int viewH = pendingModChanges.isEmpty() ? bodyH : bodyH - 34;
        maxScrollY = Math.max(0.0, list.size() * rowH - viewH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));
        int y = (int) (bodyY - scrollY);
        if (list.isEmpty()) {
            g.text(font, vi ? "Không có mod ngoài nào khớp bộ lọc." : "No external mods match filter.",
                    bodyX + 8, bodyY + 14, theme.textMuted, false);
            return;
        }
        for (ModEntryInfo m : list) {
            if (y + rowH >= bodyY && y <= bodyY + bodyH) {
                boolean effOn = pendingModChanges.getOrDefault(m.fileName, m.enabled);
                boolean hov = AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, rowH - 4);
                AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, rowH - 4, 8,
                        hov ? theme.hover : theme.elevated, hov ? theme.borderStrong : theme.border);

                AetherUiRenderer.drawCircle(g, bodyX + 10, y + 16, 6,
                        !m.canDisableSafely() ? theme.warning : (effOn ? theme.success : theme.textMuted));

                g.text(font, m.displayName, bodyX + 22, y + 8, effOn ? theme.textPrimary : theme.textMuted, false);
                String meta = m.modId + " · v" + m.version + (m.hasHud ? " · HUD" : "") + (m.hasConfig ? " · Config" : "")
                        + (!m.canDisableSafely() ? (vi ? " · BẢO VỆ" : " · PROTECTED") : "");
                g.text(font, meta, bodyX + 22, y + 21, !m.canDisableSafely() ? theme.warning : theme.textMuted, false);

                int rx = bodyX + bodyW - 44;
                float anim = animateToggle("jar_" + m.fileName, effOn, dt, client.profiles().state().enableAnimations);
                AetherUiRenderer.drawToggle(g, theme, rx, y + 10, effOn, anim, AetherUiRenderer.hit(mx, my, rx, y + 8, 36, 22));

                if (m.hasConfig) {
                    int cw = font.width("Config") + 12;
                    rx -= cw + 6;
                    boolean cHov = AetherUiRenderer.hit(mx, my, rx, y + 9, cw, 20);
                    AetherUiRenderer.drawRoundedBox(g, rx, y + 9, cw, 20, 6, cHov ? theme.accentSoft : theme.surface, cHov ? theme.accent : theme.border);
                    g.text(font, "Config", rx + 6, y + 15, theme.accent, false);
                }
                ExternalHudAdapter adapter = adapterById.get(m.modId);
                if (adapter != null && adapter.hasNativeHudEditor()) {
                    String eTxt = vi ? "Kéo HUD" : "HUD Editor";
                    int ew = font.width(eTxt) + 12;
                    rx -= ew + 6;
                    boolean eHov = AetherUiRenderer.hit(mx, my, rx, y + 9, ew, 20);
                    AetherUiRenderer.drawRoundedBox(g, rx, y + 9, ew, 20, 6, eHov ? theme.accentSoft : theme.surface, theme.accent);
                    g.text(font, eTxt, rx + 6, y + 15, theme.accent, false);
                }
                if (m.supportsModToggle) {
                    boolean liveOn = ModConfigBridge.isModToggleEnabled(m.modId);
                    String lTxt = liveOn ? "Live ON" : "Live OFF";
                    int lw = font.width(lTxt) + 12;
                    rx -= lw + 6;
                    AetherUiRenderer.drawRoundedBox(g, rx, y + 9, lw, 20, 6,
                            liveOn ? theme.accentSoft : theme.surface, liveOn ? theme.success : theme.border);
                    g.text(font, lTxt, rx + 6, y + 15, liveOn ? theme.success : theme.textMuted, false);
                }
                var layers = AetheriumHudInterceptor.getLayersForNamespace(m.modId);
                if (!layers.isEmpty()) {
                    boolean muted = areAllLayersMuted(client, layers);
                    String hTxt = muted ? "HUD OFF" : "HUD ON";
                    int hw = font.width(hTxt) + 12;
                    rx -= hw + 6;
                    AetherUiRenderer.drawRoundedBox(g, rx, y + 9, hw, 20, 6,
                            muted ? theme.surface : theme.accentSoft, muted ? theme.danger : theme.accent);
                    g.text(font, hTxt, rx + 6, y + 15, muted ? theme.danger : theme.accent, false);
                }
            }
            y += rowH;
        }
    }

    private void renderPendingRelaunchBar(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        int by = bodyY + bodyH - 28;
        AetherUiRenderer.drawRoundedBox(g, bodyX, by, bodyW, 28, 8, theme.elevated, theme.accent);
        String msg = pendingModChanges.size() + (vi ? " mod chờ áp dụng thay đổi" : " pending mod change(s)");
        g.text(font, msg, bodyX + 10, by + 10, theme.textPrimary, false);
        boolean ipcOk = client.ipcClient().isConnected();
        String btnTxt = ipcOk ? (vi ? "Áp dụng & Fast Relaunch" : "Apply & Fast Relaunch")
                : (vi ? "Lưu (Cần Restart)" : "Save (Restart Needed)");
        int bw = font.width(btnTxt) + 16;
        int bx = bodyX + bodyW - bw - 6;
        boolean hov = AetherUiRenderer.hit(mx, my, bx, by + 4, bw, 20);
        AetherUiRenderer.drawRoundedBox(g, bx, by + 4, bw, 20, 6, hov ? theme.accentHover : theme.accent, 0);
        g.text(font, btnTxt, bx + 8, by + 10, theme.accentContrast, false);
    }

    // ------------------------------------------------------------------
    // SECTION 3: SETTINGS (General | Performance | Global Style | Controls)
    // ------------------------------------------------------------------
    private void renderSettings(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my, float dt) {
        var st = client.profiles().state();
        if (settingsTab == SettingsTab.FONTS) {
            renderSettingsFonts(g, client, theme, vi, mx, my, st);
            return;
        }
        if (settingsTab == SettingsTab.PERFORMANCE) {
            renderSettingsPerformance(g, client, theme, vi, mx, my, dt, st);
            return;
        }
        if (settingsTab == SettingsTab.STYLE) {
            renderSettingsGlobalStyle(g, theme, vi, mx, my, dt, st.enableAnimations);
            return;
        }
        if (settingsTab == SettingsTab.CONTROLS) {
            renderSettingsControls(g, client, theme, vi, mx, my);
            return;
        }

        int cols = 3, gap = 8, cw = (bodyW - gap * 2) / cols, ch = 38;
        var wallpapers = AetheriumWallpaperManager.listAll();
        int wpCols = 3, wpH = 26;
        int wpRows = Math.max(1, (wallpapers.size() + wpCols - 1) / wpCols);
        int totalGeneralH = 14 + 2 * (ch + gap) + 12 + 20 + wpRows * (wpH + 6) + 36 + 38 + 38 + 34 + 14 + 30 + 9 * 38 + 16;
        maxScrollY = Math.max(0.0, totalGeneralH - bodyH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));
        int y = (int) (bodyY - scrollY);

        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("settings.themes"), bodyX, y, theme.textMuted, false);
        y += 14;
        int idx = 0;
        for (AetherTheme preset : AetherTheme.PRESETS.values()) {
            int x = bodyX + (idx % cols) * (cw + gap);
            int py = y + (idx / cols) * (ch + gap);
            boolean sel = preset.id.equals(st.themeOverride.isBlank() ? theme.id : st.themeOverride);
            boolean hov = AetherUiRenderer.hit(mx, my, x, py, cw, ch);
            AetherUiRenderer.drawSharpBox(g, x, py, cw, ch,
                    hov ? theme.hover : theme.elevated, sel ? theme.accent : (hov ? theme.borderStrong : theme.border));
            AetherUiRenderer.drawSharpBox(g, x + 10, py + 12, 14, 14, AetherTheme.withAlpha(preset.surface, 0xFF), theme.borderStrong);
            AetherUiRenderer.drawSharpBox(g, x + 18, py + 12, 14, 14, preset.accent, sel ? 0xFFFFFFFF : 0);
            g.text(font, preset.displayName, x + 38, AetherUiRenderer.centerTextY(font, py, ch), theme.textPrimary, false);
            idx++;
        }
        y += 2 * (ch + gap) + 12;

        // WALLPAPER STUDIO (8 HD + Vanilla + Custom PNG/JPG/GIF + File Picker + Controls)
        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wallpapers"), bodyX, y + 3, theme.textMuted, false);
        int bxR = bodyX + bodyW;
        String rsTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.rescan");
        int rsW = font.width(rsTxt) + 26;
        bxR -= rsW;
        drawSmallButtonWithIcon(g, theme, bxR, y - 2, "ui_refresh", rsTxt, false, mx, my);
        String fdTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.folder");
        int fdW = font.width(fdTxt) + 26;
        bxR -= fdW + 5;
        drawSmallButtonWithIcon(g, theme, bxR, y - 2, "ui_folder", fdTxt, false, mx, my);
        String pkTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.pick");
        int pkW = font.width(pkTxt) + 26;
        bxR -= pkW + 5;
        drawSmallButtonWithIcon(g, theme, bxR, y - 2, "ui_image", pkTxt, true, mx, my);
        y += 20;

        int wpIdx = 0;
        for (var wp : wallpapers) {
            int wx = bodyX + (wpIdx % wpCols) * (cw + gap);
            int wy = y + (wpIdx / wpCols) * (wpH + 6);
            boolean sel = wp.id().equals(st.wallpaperId);
            boolean hov = AetherUiRenderer.hit(mx, my, wx, wy, cw, wpH);
            AetherUiRenderer.drawSharpBox(g, wx, wy, cw, wpH,
                    hov ? theme.hover : theme.elevated, sel ? theme.accent : theme.border);
            AetherUiRenderer.drawSharpBox(g, wx + 8, wy + 7, 12, 12, wp.swatch1(), theme.border);
            AetherUiRenderer.drawSharpBox(g, wx + 14, wy + 7, 12, 12, wp.swatch2(), sel ? 0xFFFFFFFF : 0);
            String wn = wp.name(vi) + (wp.animated() ? " [GIF]" : "");
            wn = font.plainSubstrByWidth(wn, cw - 36);
            g.text(font, wn, wx + 32, AetherUiRenderer.centerTextY(font, wy, wpH), sel ? theme.accent : theme.textPrimary, false);
            wpIdx++;
        }
        y += wpRows * (wpH + 6) + 4;

        // Sync UI color with wallpaper toggle
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.sync_color"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.sync_color_sub"),
                st.syncThemeWithWallpaper, animateToggle("s_sync_wp", st.syncThemeWithWallpaper, dt, st.enableAnimations), mx, my);
        y += 38;

        // Wallpaper Darkness (Dim) slider row
        AetherUiRenderer.drawSharpBox(g, bodyX, y, bodyW, 30, theme.elevated, theme.border);
        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.dim"), bodyX + 12, AetherUiRenderer.centerTextY(font, y, 30), theme.textPrimary, false);
        int slW = Math.min(220, bodyW / 2 - 40);
        int slX = bodyX + bodyW - slW - 46;
        float dimRatio = Math.max(0f, Math.min(1f, st.wallpaperDim / 80f));
        boolean dimHov = draggingWpDim || AetherUiRenderer.hit(mx, my, slX - 4, y + 6, slW + 8, 18);
        AetherUiRenderer.drawSlider(g, theme, slX, y + 7, slW, dimRatio, dimHov);
        g.text(font, st.wallpaperDim + "%", bodyX + bodyW - 38, AetherUiRenderer.centerTextY(font, y, 30), theme.accent, false);
        y += 34;

        // Wallpaper Fit mode row (Cover / Contain / Stretch)
        AetherUiRenderer.drawSharpBox(g, bodyX, y, bodyW, 30, theme.elevated, theme.border);
        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.fit"), bodyX + 12, AetherUiRenderer.centerTextY(font, y, 30), theme.textPrimary, false);
        String[] fits = {"cover", "contain", "stretch"};
        int fx = bodyX + bodyW - (fits.length * 70) - 8;
        for (String fm : fits) {
            boolean sel = fm.equalsIgnoreCase(st.wallpaperFit);
            boolean hov = AetherUiRenderer.hit(mx, my, fx, y + 5, 66, 20);
            AetherUiRenderer.drawSharpBox(g, fx, y + 5, 66, 20, sel ? theme.accent : (hov ? theme.hover : theme.surface), sel ? 0 : theme.border);
            String fl = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.fit." + fm);
            g.text(font, fl, fx + (66 - font.width(fl)) / 2, AetherUiRenderer.centerTextY(font, y + 5, 20), sel ? theme.accentContrast : theme.textSecondary, false);
            fx += 70;
        }
        y += 38;

        // Mod UI Scale slider row (75% - 130%)
        AetherUiRenderer.drawSharpBox(g, bodyX, y, bodyW, 30, theme.elevated, theme.border);
        g.text(font, vi ? "Kích thước giao diện" : "UI Scale", bodyX + 12, AetherUiRenderer.centerTextY(font, y, 30), theme.textPrimary, false);
        float scaleRatio = Math.max(0f, Math.min(1f, (st.uiScale - 0.75f) / 0.55f));
        boolean scaleHov = draggingUiScale || AetherUiRenderer.hit(mx, my, slX - 4, y + 6, slW + 8, 18);
        AetherUiRenderer.drawSlider(g, theme, slX, y + 7, slW, scaleRatio, scaleHov);
        g.text(font, Math.round(st.uiScale * 100f) + "%", bodyX + bodyW - 38, AetherUiRenderer.centerTextY(font, y, 30), theme.accent, false);
        y += 34;

        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("settings.profiles"), bodyX, y, theme.textMuted, false);
        y += 14;
        int cx = bodyX;
        for (String p : client.profiles().listProfiles()) {
            cx = drawFilterPill(g, theme, cx, y, p, p.equals(st.activeProfile), mx, my);
        }
        cx = drawSmallButtonWithIcon(g, theme, cx + 6, y, "ui_plus", com.aetherium.companion.core.i18n.AetherI18n.tr("common.new"), true, mx, my);
        if (!"Default".equalsIgnoreCase(st.activeProfile)) {
            drawSmallButtonWithIcon(g, theme, cx, y, "ui_trash", com.aetherium.companion.core.i18n.AetherI18n.tr("common.delete"), false, mx, my);
        }
        y += 30;

        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.blur"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.blur_sub"),
                st.enableBlur, animateToggle("s_blur", st.enableBlur, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.animations"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.animations_sub"),
                st.enableAnimations, animateToggle("s_anim", st.enableAnimations, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.snap_grid"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.snap_grid_sub"),
                st.snapGrid, animateToggle("s_snap", st.snapGrid, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.vanilla_boxes"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.vanilla_boxes_sub"),
                st.showVanillaHudBoxes, animateToggle("s_van", st.showVanillaHudBoxes, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.custom_title"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.custom_title_sub"),
                st.customTitleScreen, animateToggle("s_title", st.customTitleScreen, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.blur_wp"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.blur_wp_sub"),
                st.blurTitleWallpaper, animateToggle("s_btwp", st.blurTitleWallpaper, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.hide_tutorial"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.hide_tutorial_sub"),
                st.hideTutorialToasts, animateToggle("s_tut", st.hideTutorialToasts, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW,
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.hide_advancement"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("settings.hide_advancement_sub"),
                st.hideAdvancementToasts, animateToggle("s_adv", st.hideAdvancementToasts, dt, st.enableAnimations), mx, my);
        y += 38;

        // Full 145-Language Selector row (opens MC LanguageSelectScreen + Follow MC reset)
        String curMcLang = minecraft != null && minecraft.getLanguageManager() != null
                ? minecraft.getLanguageManager().getSelected() : "en_us";
        String langLabel = st.languageOverride == null || st.languageOverride.isBlank()
                ? com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language_auto", curMcLang)
                : com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language") + ": " + st.languageOverride;
        AetherUiRenderer.drawSharpBox(g, bodyX, y, bodyW, 34, theme.elevated, theme.border);
        g.text(font, langLabel, bodyX + 12, AetherUiRenderer.centerTextY(font, y, 34), theme.textPrimary, false);
        int lr = bodyX + bodyW - 8;
        String allL = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language_open_mc");
        int allLW = font.width(allL) + 26;
        lr -= allLW;
        drawSmallButtonWithIcon(g, theme, lr, y + 7, "ui_lang", allL, true, mx, my);
        if (st.languageOverride != null && !st.languageOverride.isBlank()) {
            String autoL = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language_reset_auto");
            int autoW = font.width(autoL) + 16;
            lr -= autoW + 6;
            drawSmallButton(g, theme, lr, y + 7, autoL, false, mx, my);
        }
    }

    private void renderSettingsFonts(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme,
                                     boolean vi, int mx, int my, com.aetherium.companion.core.config.ProfileManager.GlobalState st) {
        int y = bodyY;
        String[] scopes = {
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.hud"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.ui"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.mc"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.all")
        };
        int sx = bodyX;
        for (int i = 0; i < scopes.length; i++) {
            sx = drawFilterPill(g, theme, sx, y, scopes[i], fontScope == i, mx, my);
        }
        int rx = bodyX + bodyW;
        String cjkLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.download_cjk");
        int cjkW = font.width(cjkLbl) + 14;
        rx -= cjkW;
        drawSmallButton(g, theme, rx, y, cjkLbl, false, mx, my);
        String fdLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.folder");
        int fdW = font.width(fdLbl) + 26;
        rx -= fdW + 4;
        drawSmallButtonWithIcon(g, theme, rx, y, "ui_folder", fdLbl, false, mx, my);
        String impLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.import");
        int impW = font.width(impLbl) + 26;
        rx -= impW + 4;
        drawSmallButtonWithIcon(g, theme, rx, y, "ui_plus", impLbl, true, mx, my);
        y += 26;

        int sBoxW = Math.min(250, bodyW / 2 - 20);
        AetherUiRenderer.drawSharpBox(g, bodyX, y, sBoxW, 20, theme.elevated, fontSearchFocused ? theme.accent : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_search", bodyX + 6, y + 5, 10, fontSearchFocused ? theme.accent : theme.textMuted);
        String fDisp = fontSearch.isEmpty() ? com.aetherium.companion.core.i18n.AetherI18n.tr("font.search") : fontSearch;
        String fCur = fontSearchFocused && (System.currentTimeMillis() / 500 % 2 == 0) ? "_" : "";
        int maxTextW = fontSearch.isEmpty() ? (sBoxW - 24) : (sBoxW - 40);
        if (font.width(fDisp) > maxTextW) fDisp = font.plainSubstrByWidth(fDisp, Math.max(20, maxTextW - 4));
        g.text(font, fDisp + fCur, bodyX + 20, AetherUiRenderer.centerTextY(font, y, 20), fontSearch.isEmpty() ? theme.textMuted : theme.textPrimary, false);
        if (!fontSearch.isEmpty()) {
            boolean clrHov = AetherUiRenderer.hit(mx, my, bodyX + sBoxW - 18, y, 18, 20);
            AetheriumIconAtlas.drawIcon(g, "ui_close", bodyX + sBoxW - 13, y + 6, 8, clrHov ? theme.accent : theme.textMuted);
        }

        int sizeLabelX = bodyX + sBoxW + 14;
        g.text(font, com.aetherium.companion.core.i18n.AetherI18n.tr("font.size") + ": " + String.format(Locale.ROOT, "%.1f", st.fontSize),
                sizeLabelX, AetherUiRenderer.centerTextY(font, y, 20), theme.textSecondary, false);
        int slX = sizeLabelX + 86;
        int slW = Math.max(80, bodyX + bodyW - slX - 8);
        float szRatio = (st.fontSize - 8.5f) / 5.5f;
        AetherUiRenderer.drawSlider(g, theme, slX, y + 2, slW, szRatio, draggingFontSize || AetherUiRenderer.hit(mx, my, slX - 4, y, slW + 8, 20));
        y += 26;

        // Source filter pills (All / Bundled / System / Custom) + live match counter
        String[] srcIds = {"all", "bundled", "system", "custom"};
        String[] srcLabels = {
                vi ? "Tất cả" : "All",
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.bundled"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.system"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.custom")
        };
        int fpx = bodyX;
        for (int i = 0; i < srcIds.length; i++) {
            fpx = drawFilterPill(g, theme, fpx, y, srcLabels[i], fontSourceFilter.equals(srcIds[i]), mx, my);
        }
        var allFonts = getFilteredFonts();
        int totalFonts = com.aetherium.companion.platform.render.AetheriumFontManager.listFonts().size();
        String countTxt = allFonts.size() + " / " + totalFonts;
        g.text(font, countTxt, bodyX + bodyW - font.width(countTxt), AetherUiRenderer.centerTextY(font, y, 20), theme.textMuted, false);
        y += 24;

        AetherUiRenderer.drawSharpBox(g, bodyX, y, bodyW, 26, theme.surface, theme.accent);
        String pv = fontDownloadStatus.isEmpty()
                ? com.aetherium.companion.core.i18n.AetherI18n.tr("font.preview")
                : fontDownloadStatus;
        g.text(font, pv, bodyX + (bodyW - font.width(pv)) / 2, AetherUiRenderer.centerTextY(font, y, 26),
                fontDownloadStatus.isEmpty() ? theme.textPrimary : theme.accent, false);
        y += 32;

        int fCols = 2, fGap = 6, fH = 26;
        int fW = (bodyW - fGap) / fCols;
        int rows = Math.max(1, (allFonts.size() + fCols - 1) / fCols);
        int listH = Math.max(40, bodyY + bodyH - y);
        maxScrollY = Math.max(0.0, rows * (fH + fGap) - listH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        String activeId = switch (fontScope) {
            case 0 -> st.hudFontId;
            case 1 -> st.uiFontId;
            case 2 -> st.minecraftFontId;
            default -> st.uiFontId;
        };

        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, st.uiScale, bodyX - 2, y, bodyX + bodyW + 2, bodyY + bodyH);
        int baseListY = (int) (y - scrollY);
        for (int i = 0; i < allFonts.size(); i++) {
            var fe = allFonts.get(i);
            int fx = bodyX + (i % fCols) * (fW + fGap);
            int fy = baseListY + (i / fCols) * (fH + fGap);
            if (fy + fH < y - 4 || fy > bodyY + bodyH + 4) continue;
            boolean sel = fe.id().equalsIgnoreCase(activeId);
            boolean hov = AetherUiRenderer.hit(mx, my, fx, fy, fW, fH);
            AetherUiRenderer.drawSharpBox(g, fx, fy, fW, fH,
                    sel ? theme.accentSoft : (hov ? theme.hover : theme.elevated),
                    sel ? theme.accent : (hov ? theme.borderStrong : theme.border));
            AetheriumIconAtlas.drawIcon(g, "ui_font", fx + 8, fy + 8, 10, sel ? theme.accent : theme.textMuted);
            String badge = com.aetherium.companion.core.i18n.AetherI18n.tr("font.source." + fe.source());
            int bw = font.width(badge) + 8;
            String name = font.plainSubstrByWidth(fe.displayName(), fW - 32 - bw);
            g.text(font, name, fx + 22, AetherUiRenderer.centerTextY(font, fy, fH), sel ? theme.accent : theme.textPrimary, false);
            AetherUiRenderer.drawSharpBox(g, fx + fW - bw - 5, fy + 6, bw, 14, theme.surface, theme.border);
            g.text(font, badge, fx + fW - bw - 1, AetherUiRenderer.centerTextY(font, fy + 6, 14), theme.textMuted, false);
        }
        g.disableScissor();
    }

    private List<com.aetherium.companion.platform.render.AetheriumFontManager.FontEntry> getFilteredFonts() {
        String q = fontSearch.trim().toLowerCase(Locale.ROOT);
        List<com.aetherium.companion.platform.render.AetheriumFontManager.FontEntry> out = new ArrayList<>();
        for (var e : com.aetherium.companion.platform.render.AetheriumFontManager.listFonts()) {
            if (!"all".equals(fontSourceFilter)) {
                boolean matchSrc = e.source().equalsIgnoreCase(fontSourceFilter)
                        || ("bundled".equals(fontSourceFilter) && "vanilla".equalsIgnoreCase(e.source()));
                if (!matchSrc) continue;
            }
            if (!q.isEmpty()) {
                String badge = com.aetherium.companion.core.i18n.AetherI18n.tr("font.source." + e.source()).toLowerCase(Locale.ROOT);
                boolean hit = e.displayName().toLowerCase(Locale.ROOT).contains(q)
                        || e.id().toLowerCase(Locale.ROOT).contains(q)
                        || e.source().toLowerCase(Locale.ROOT).contains(q)
                        || badge.contains(q);
                if (!hit) continue;
            }
            out.add(e);
        }
        return out;
    }

    private void renderSettingsPerformance(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme,
                                           boolean vi, int mx, int my, float dt, com.aetherium.companion.core.config.ProfileManager.GlobalState st) {
        maxScrollY = Math.max(0.0, 440 - bodyH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));
        int y = (int) (bodyY - scrollY);

        var ft = client.frameTracker();
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 30, 8, theme.elevated, AetherTheme.withAlpha(theme.accent, 0x88));
        String perf = String.format(Locale.ROOT,
                "FPS %d | 1%% Low %d | %.1fms | HUD %dµs | Turbo Cull: %dE · %dBE · %dS · %dP",
                minecraft.getFps(), Math.round(ft.getOnePercentLowFps()), ft.getAvgFrametimeMs(), ft.getAvgHudExtractMicros(),
                com.aetherium.companion.platform.perf.TurboPerformanceEngine.getEntitiesCulledPerSec(),
                com.aetherium.companion.platform.perf.TurboPerformanceEngine.getBlockEntitiesCulledPerSec(),
                com.aetherium.companion.platform.perf.TurboPerformanceEngine.getShadowsSkippedPerSec(),
                com.aetherium.companion.platform.perf.TurboPerformanceEngine.getParticlesCulledPerSec());
        g.text(font, perf, bodyX + (bodyW - font.width(perf)) / 2, y + 11, theme.accent, false);
        y += 38;

        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Aetherium Turbo Engine (Tổng)" : "Turbo Boost (Master)",
                vi ? "Tối ưu FPS cộng dồn mượt mà với Sodium / Iris / Lithium" : "Zero-conflict culling stacked with Sodium & Iris",
                st.turboBoost, animateToggle("p_master", st.turboBoost, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Cắt tỉa Entity xa (Turbo Entities)" : "Turbo Entities Culling",
                vi ? ("Không vẽ quái/vật phẩm ngoài " + st.entityCullDistance + " block (bỏ qua Boss/TNT/Tên)") : ("Cull distant mobs & items beyond " + st.entityCullDistance + "m"),
                st.turboEntities, animateToggle("p_ent", st.turboEntities, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Cắt tỉa Rương/Biển báo xa (Turbo Block Entities)" : "Turbo Block Entities",
                vi ? ("Cắt rương/biển báo ngoài " + st.blockEntityCullDistance + " block (giữ Beacon/Portal)") : ("Cull distant chests/signs beyond " + st.blockEntityCullDistance + "m"),
                st.turboBlockEntities, animateToggle("p_be", st.turboBlockEntities, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Bỏ bóng Entity xa (Fast Shadows)" : "Fast Entity Shadows",
                vi ? "Không tính bóng tròn dưới chân quái ngoài 24 block" : "Skip entity shadow geometry beyond 24m",
                st.fastEntityShadows, animateToggle("p_sh", st.fastEntityShadows, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Hạt tối ưu & tắt va chạm vật lý (Fast Particles)" : "Fast Particles & Budget",
                vi ? ("Giới hạn " + st.maxParticles + " hạt/s và tắt va chạm vật lý hạt") : ("Cap particles at " + st.maxParticles + "/s & skip physics"),
                st.fastParticles, animateToggle("p_pt", st.fastParticles, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Tải nhanh màn Splash (Fast Reload Screen)" : "Fast Reload Screen",
                vi ? "Bỏ 1 giây hiệu ứng mờ chậm sau khi load tài nguyên" : "Skip artificial 1s fade delay on resource reload",
                st.fastReloadScreen, animateToggle("p_rl", st.fastReloadScreen, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Giới hạn FPS khi ẩn cửa sổ (" + st.unfocusedFpsLimit + " FPS)" : "Limit Unfocused FPS (" + st.unfocusedFpsLimit + ")",
                vi ? "Tiết kiệm GPU & pin khi Alt+Tab sang ứng dụng khác" : "Save GPU/battery when window is unfocused",
                st.limitUnfocusedFps, animateToggle("p_unf", st.limitUnfocusedFps, dt, st.enableAnimations), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Giới hạn FPS ngoài Menu (" + st.menuFpsLimit + " FPS)" : "Limit Menu FPS (" + st.menuFpsLimit + ")",
                vi ? "Giảm nóng máy khi đứng ở màn hình chính" : "Cap FPS on TitleScreen to stay cool",
                st.limitMenuFps, animateToggle("p_mnu", st.limitMenuFps, dt, st.enableAnimations), mx, my);
    }

    private void renderSettingsGlobalStyle(GuiGraphicsExtractor g, AetherTheme theme, boolean vi, int mx, int my, float dt, boolean animOn) {
        maxScrollY = 0;
        int y = bodyY;
        g.text(font, vi ? "ÁP DỤNG ĐỒNG BỘ KIỂU NỀN & BO GÓC CHO TOÀN BỘ HUD" : "APPLY UNIFIED STYLE TO ALL HUD MODULES",
                bodyX, y, theme.textMuted, false);
        y += 16;

        // Style choice row
        String[] styles = {"glass", "solid", "outline", "accent", "none"};
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 38, 8, theme.elevated, theme.border);
        g.text(font, vi ? "Kiểu nền" : "Background Style", bodyX + 12, y + 14, theme.textPrimary, false);
        int segX = bodyX + 150, segW = bodyW - 162, eachW = segW / styles.length;
        for (int i = 0; i < styles.length; i++) {
            boolean sel = styles[i].equals(globalBgStyle);
            int sx = segX + i * eachW;
            boolean hov = AetherUiRenderer.hit(mx, my, sx, y + 9, eachW - 2, 20);
            AetherUiRenderer.drawRoundedBox(g, sx, y + 9, eachW - 2, 20, 6, sel ? theme.accent : (hov ? theme.hover : theme.surface), 0);
            String lbl = ModuleOptionsCatalog.bgStyleLabel(styles[i], vi);
            g.text(font, lbl, sx + (eachW - 2 - font.width(lbl)) / 2, y + 15, sel ? theme.accentContrast : theme.textSecondary, false);
        }
        y += 44;

        // Corner radius preset row
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 34, 8, theme.elevated, theme.border);
        g.text(font, vi ? "Bo góc nền (Corner Radius)" : "Corner Radius", bodyX + 12, y + 12, theme.textPrimary, false);
        int[] rVals = {0, 3, 6, 10, 14};
        int rx = bodyX + bodyW - (rVals.length * 44) - 8;
        for (int rv : rVals) {
            boolean sel = globalCornerRadius == rv;
            AetherUiRenderer.drawRoundedBox(g, rx, y + 7, 40, 20, Math.min(8, rv / 2 + 2), sel ? theme.accent : theme.surface, sel ? 0 : theme.border);
            String l = rv + "px";
            g.text(font, l, rx + (40 - font.width(l)) / 2, y + 13, sel ? theme.accentContrast : theme.textSecondary, false);
            rx += 44;
        }
        y += 40;

        // Opacity preset row
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 34, 8, theme.elevated, theme.border);
        g.text(font, vi ? "Độ mờ nền (Opacity)" : "Background Opacity", bodyX + 12, y + 12, theme.textPrimary, false);
        int[] oVals = {0, 40, 65, 80, 100};
        int ox = bodyX + bodyW - (oVals.length * 44) - 8;
        for (int ov : oVals) {
            boolean sel = globalBgOpacity == ov;
            AetherUiRenderer.drawRoundedBox(g, ox, y + 7, 40, 20, 6, sel ? theme.accent : theme.surface, sel ? 0 : theme.border);
            String l = ov + "%";
            g.text(font, l, ox + (40 - font.width(l)) / 2, y + 13, sel ? theme.accentContrast : theme.textSecondary, false);
            ox += 44;
        }
        y += 40;

        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Hiện viền mỏng" : "Show Border", "",
                globalShowBorder, animateToggle("g_brd", globalShowBorder, dt, animOn), mx, my);
        y += 38;
        drawToggleRow(g, theme, bodyX, y, bodyW, vi ? "Đổ bóng chữ" : "Text Shadow", "",
                globalTextShadow, animateToggle("g_shd", globalTextShadow, dt, animOn), mx, my);
        y += 38;

        // Color swatches
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 34, 8, theme.elevated, theme.border);
        g.text(font, vi ? "Màu chữ mặc định" : "Default Text Color", bodyX + 12, y + 12, theme.textPrimary, false);
        int sx = bodyX + bodyW - (ModuleOptionsCatalog.COLOR_SWATCHES.length * 20) - 10;
        for (String hex : ModuleOptionsCatalog.COLOR_SWATCHES) {
            boolean sel = hex.equalsIgnoreCase(globalTextColor);
            boolean hov = AetherUiRenderer.hit(mx, my, sx - 2, y + 8, 18, 18);
            AetherUiRenderer.drawColorSwatch(g, theme, sx, y + 10, 14, hex, sel, hov);
            sx += 20;
        }
        y += 44;

        boolean aHov = AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 28);
        AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 28, 8, aHov ? theme.accentHover : theme.accent, 0);
        String aLbl = vi ? "ÁP DỤNG CHO TẤT CẢ HUD" : "APPLY TO ALL HUD MODULES";
        g.text(font, aLbl, bodyX + (bodyW - font.width(aLbl)) / 2, y + 10, theme.accentContrast, false);
    }

    private void renderSettingsControls(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mx, int my) {
        var keys = client.getAllKeyMappings();
        maxScrollY = Math.max(0.0, keys.size() * 34 - bodyH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));
        int y = (int) (bodyY - scrollY);
        String[] names = vi
                ? new String[]{"Mở Aetherium Dashboard", "Mở Bố Cục HUD (Editor)", "Phóng to (Smooth Zoom)", "Xoay camera 360° (Freelook)", "Bật/tắt Fullbright", "Bật/tắt ToggleSprint", "Bấm giờ Stopwatch (Shift+K đặt lại)", "Lưu nhanh Waypoint tại vị trí"}
                : new String[]{"Open Aetherium Dashboard", "Open HUD Layout Editor", "Smooth Zoom (Hold)", "Freelook 360° (Hold)", "Toggle Fullbright", "Toggle Sprint", "Stopwatch Toggle (Shift=Reset)", "Quick Save Waypoint"};
        for (int i = 0; i < keys.size(); i++) {
            var km = keys.get(i);
            boolean active = km == rebindingKey;
            boolean hov = AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 30);
            AetherUiRenderer.drawRoundedBox(g, bodyX, y, bodyW, 30, 7, hov ? theme.hover : theme.elevated, active ? theme.accent : theme.border);
            g.text(font, i < names.length ? names[i] : km.getName(), bodyX + 12, y + 11, theme.textPrimary, false);

            String keyTxt = active ? (vi ? "Nhấn phím bất kỳ..." : "Press any key...") : km.getTranslatedKeyMessage().getString().toUpperCase(Locale.ROOT);
            int kw = Math.max(82, font.width(keyTxt) + 18);
            int kx = bodyX + bodyW - kw - 8;
            AetherUiRenderer.drawRoundedBox(g, kx, y + 6, kw, 18, 6, active ? theme.accentSoft : theme.surface, active ? theme.accent : theme.borderStrong);
            g.text(font, keyTxt, kx + (kw - font.width(keyTxt)) / 2, y + 11, active ? theme.accent : theme.textPrimary, false);
            y += 34;
        }
    }

    private void drawToggleRow(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w,
                               String title, String sub, boolean checked, float anim, int mx, int my) {
        boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 34);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 34, 8, hov ? theme.hover : theme.elevated, hov ? theme.borderStrong : theme.border);
        g.text(font, title, x + 12, y + 6, theme.textPrimary, false);
        g.text(font, sub, x + 12, y + 18, theme.textMuted, false);
        AetherUiRenderer.drawToggle(g, theme, x + w - 44, y + 8, checked, anim, hov);
    }

    private float animateToggle(String key, boolean target, float dt, boolean enabled) {
        float t = target ? 1f : 0f;
        if (!enabled) { toggleAnim.put(key, t); return t; }
        float cur = toggleAnim.getOrDefault(key, t);
        cur += (t - cur) * Math.min(1f, dt * 16f);
        toggleAnim.put(key, cur);
        return cur;
    }

    // ------------------------------------------------------------------
    // INPUT HANDLING (SDL3: MOUSE_BUTTON_LEFT == 1)
    // ------------------------------------------------------------------
    private void renderCrosshairEditorCanvas(GuiGraphicsExtractor g, AetherTheme theme, AetherConfig.ModuleConfig cfg,
                                             InspectorLayout lay, int mx, int my) {
        int grid = BuiltInHudRenderer.CUSTOM_CROSSHAIR_GRID; // 15
        int cell = Math.max(7, Math.min(12, Math.min(lay.stageW - 18, lay.stageH - 18) / grid));
        int total = cell * grid;
        int ox = lay.stageX + (lay.stageW - total) / 2;
        int oy = lay.stageY + (lay.stageH - total) / 2;
        String bits = cfg.getParam("customPixels", AetherConfig.defaultCrosshairBitmap());
        int drawCol = cfg.resolveTextColor(0xFFFFFFFF);

        // Subtle center guide lines
        g.fill(ox + 7 * cell, oy, ox + 8 * cell, oy + total, 0x16FFFFFF);
        g.fill(ox, oy + 7 * cell, ox + total, oy + 8 * cell, 0x16FFFFFF);

        for (int gy = 0; gy < grid; gy++) {
            for (int gx = 0; gx < grid; gx++) {
                int cx = ox + gx * cell;
                int cy = oy + gy * cell;
                int idx = gy * grid + gx;
                boolean on = idx < bits.length() && bits.charAt(idx) == '1';
                boolean hov = AetherUiRenderer.hit(mx, my, cx, cy, cell - 1, cell - 1);
                g.fill(cx, cy, cx + cell - 1, cy + cell - 1,
                        on ? drawCol : (hov ? 0x5538BDF8 : 0x1EFFFFFF));
            }
        }
        // Compact 1:1 preview badge
        int bx = lay.stageX + lay.stageW - 28;
        int by = lay.stageY + 5;
        AetherUiRenderer.drawRoundedBox(g, bx, by, 24, 24, 5, 0xBB0A0D14, theme.border);
        BuiltInHudRenderer.renderCrosshair(g, theme, cfg, bx + 12, by + 12, 1);
    }

    private void paintCrosshairAt(AetheriumCompanionClient client, AetherConfig.ModuleConfig cfg,
                                  InspectorLayout lay, double mx, double my, char value) {
        int grid = BuiltInHudRenderer.CUSTOM_CROSSHAIR_GRID;
        int cell = Math.max(7, Math.min(12, Math.min(lay.stageW - 18, lay.stageH - 18) / grid));
        int total = cell * grid;
        int ox = lay.stageX + (lay.stageW - total) / 2;
        int oy = lay.stageY + (lay.stageH - total) / 2;
        int gx = (int) Math.floor((mx - ox) / cell);
        int gy = (int) Math.floor((my - oy) / cell);
        if (gx < 0 || gx >= grid || gy < 0 || gy >= grid) return;

        String old = cfg.getParam("customPixels", AetherConfig.defaultCrosshairBitmap());
        char[] arr = new char[grid * grid];
        for (int i = 0; i < arr.length; i++) arr[i] = (i < old.length() && old.charAt(i) == '1') ? '1' : '0';
        boolean mirror = cfg.getBoolParam("crosshairMirror", true);
        arr[gy * grid + gx] = value;
        if (mirror) {
            int mxIdx = grid - 1 - gx;
            int myIdx = grid - 1 - gy;
            arr[gy * grid + mxIdx] = value;
            arr[myIdx * grid + gx] = value;
            arr[myIdx * grid + mxIdx] = value;
        }
        cfg.setParam("customPixels", new String(arr));
        client.hudRenderer().invalidateCaches();
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        net.minecraft.client.gui.Font uf = com.aetherium.companion.platform.render.AetheriumFontManager.uiFont(minecraft);
        this.font = uf != null ? uf : super.font;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);
        if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT && inspectingModuleId != null && "crosshair".equals(inspectingModuleId)) {
            var cfg = client.profiles().active().module("crosshair", new AetherConfig.ModuleConfig());
            if ("custom".equals(cfg.getParam("crosshairStyle", "cross"))) {
                InspectorLayout lay = computeInspectorLayout(true);
                if (AetherUiRenderer.hit(mx, my, lay.stageX, lay.stageY, lay.stageW, lay.stageH)) {
                    drawingCrosshair = true;
                    drawCrosshairValue = '0';
                    paintCrosshairAt(client, cfg, lay, mx, my, '0');
                    return true;
                }
            }
        }
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;
        boolean vi = isVi(client);

        if (AetherUiRenderer.hit(mx, my, winX + winW - 32, winY + 11, 22, 22)) {
            onClose();
            return true;
        }

        // Top header segmented tabs
        int enabledBuiltin = 0;
        for (var m : BuiltInHudRenderer.ALL_MODULES) {
            var cfg = client.profiles().active().modules.get(m.id());
            if (cfg != null && cfg.enabled) enabledBuiltin++;
        }
        String[] labels = {
                (vi ? "Mod Tích Hợp" : "Built-in Mods") + " · " + enabledBuiltin,
                (vi ? "Mod Ngoài" : "External Mods") + " · " + externalMods.size(),
                vi ? "Bố Cục HUD" : "HUD Layout",
                vi ? "Tủ Đồ" : "Locker",
                vi ? "Cài Đặt" : "Settings"
        };
        int[] tabLay = computeTopTabsLayout(labels);
        int sx = tabLay[2];
        int hy = winY + 10;
        int cx = sx;
        for (int i = 0; i < labels.length; i++) {
            int pw = font.width(labels[i]) + 14;
            if (AetherUiRenderer.hit(mx, my, cx, hy + 2, pw, 20)) {
                scrollY = 0;
                searchFocused = false;
                if (i == 0) { section = Section.BUILTIN; inspectingModuleId = null; }
                else if (i == 1) { section = Section.EXTERNAL; refreshExternalMods(); }
                else if (i == 2) { Minecraft.getInstance().gui.setScreen(new AetheriumHudEditorScreen(this)); }
                else if (i == 3) { Minecraft.getInstance().gui.setScreen(new AetheriumLockerScreen(this)); }
                else { section = Section.SETTINGS; }
                return true;
            }
            cx += pw + 4;
        }

        // Sub-toolbar
        int ty = winY + 49;
        // Filter pill hitboxes match drawFilterPill width = font.width(label) + 16
        if (section == Section.BUILTIN && inspectingModuleId == null) {
            if (AetherUiRenderer.hit(mx, my, bodyX + bodyW - 188, ty, 188, 20)) {
                if (!searchQuery.isEmpty() && AetherUiRenderer.hit(mx, my, bodyX + bodyW - 20, ty, 20, 20)) {
                    searchQuery = "";
                    if (searchBox != null) searchBox.setValue("");
                    scrollY = 0;
                }
                searchFocused = true;
                fontSearchFocused = false;
                if (searchBox != null) { searchBox.setFocused(true); this.setFocused(searchBox); }
                if (fontSearchBox != null) fontSearchBox.setFocused(false);
                return true;
            }
            searchFocused = false;
            if (searchBox != null) searchBox.setFocused(false);
            int fx = bodyX;
            BuiltinFilter[] bfs = BuiltinFilter.values();
            String[] bls = {vi ? "Tất cả" : "All", "HUD", "PvP", "Visual", "QoL"};
            for (int i = 0; i < bfs.length; i++) {
                int w = font.width(bls[i]) + 16;
                if (AetherUiRenderer.hit(mx, my, fx, ty, w, 20)) { builtinFilter = bfs[i]; scrollY = 0; return true; }
                fx += w + 5;
            }
            return clickBuiltinGrid(client, mx, my);
        } else if (section == Section.BUILTIN) {
            int bx = bodyX;
            int backW = font.width(vi ? "Quay lại" : "Back") + 28;
            if (AetherUiRenderer.hit(mx, my, bx, ty, backW, 20)) {
                inspectingModuleId = null;
                scrollY = 0;
                return true;
            }
            var meta = findModuleMeta(inspectingModuleId);
            var cfg = client.profiles().active().module(inspectingModuleId, new AetherConfig.ModuleConfig());
            int rx = bodyX + bodyW;
            int rw = font.width(vi ? "Đặt lại" : "Reset") + 14;
            rx -= rw;
            if (AetherUiRenderer.hit(mx, my, rx, ty, rw, 20)) {
                var def = AetherConfig.createDefaultProfile().modules.get(inspectingModuleId);
                if (def != null) {
                    client.profiles().active().modules.put(inspectingModuleId, def.copy());
                    client.hudRenderer().invalidateCaches();
                    client.profiles().save();
                    showToast(vi ? "Đã đặt lại mặc định" : "Reset to defaults");
                }
                return true;
            }
            if (meta != null && meta.isHud()) {
                int mw = font.width(vi ? "Di chuyển HUD" : "Move HUD") + 14;
                rx -= mw + 6;
                if (AetherUiRenderer.hit(mx, my, rx, ty, mw, 20)) {
                    Minecraft.getInstance().gui.setScreen(new AetheriumHudEditorScreen(this));
                    return true;
                }
            }
            String stTxt = cfg.enabled ? (vi ? "ĐANG BẬT" : "ENABLED") : (vi ? "ĐANG TẮT" : "DISABLED");
            int sw = font.width(stTxt) + 26;
            rx -= sw + 6;
            if (AetherUiRenderer.hit(mx, my, rx, ty, sw, 20)) {
                cfg.enabled = !cfg.enabled;
                client.profiles().save();
                return true;
            }
            return clickModuleInspectorSplit(client, vi, mx, my);
        } else if (section == Section.EXTERNAL) {
            if (AetherUiRenderer.hit(mx, my, bodyX + bodyW - 188, ty, 188, 20)) {
                if (!searchQuery.isEmpty() && AetherUiRenderer.hit(mx, my, bodyX + bodyW - 20, ty, 20, 20)) {
                    searchQuery = "";
                    scrollY = 0;
                }
                searchFocused = true;
                fontSearchFocused = false;
                if (searchBox != null) { searchBox.setFocused(true); this.setFocused(searchBox); }
                if (fontSearchBox != null) fontSearchBox.setFocused(false);
                return true;
            }
            searchFocused = false;
            if (searchBox != null) searchBox.setFocused(false);
            int fx = bodyX;
            ExternalFilter[] efs = ExternalFilter.values();
            String[] els = {vi ? "Tất cả" : "All", vi ? "Có HUD" : "Has HUD", vi ? "Có Config" : "Config", vi ? "Bật" : "On", vi ? "Tắt" : "Off"};
            for (int i = 0; i < efs.length; i++) {
                int w = font.width(els[i]) + 16;
                if (AetherUiRenderer.hit(mx, my, fx, ty, w, 20)) { externalFilter = efs[i]; scrollY = 0; return true; }
                fx += w + 5;
            }
            return clickExternalMods(client, vi, mx, my);
        } else {
            int fx = bodyX;
            SettingsTab[] tabs = SettingsTab.values();
            String[] tls = {
                    com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.general"),
                    com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.fonts"),
                    com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.performance"),
                    com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.style"),
                    com.aetherium.companion.core.i18n.AetherI18n.tr("dash.tab.controls")
            };
            for (int i = 0; i < tabs.length; i++) {
                int w = font.width(tls[i]) + 16;
                if (AetherUiRenderer.hit(mx, my, fx, ty, w, 20)) { settingsTab = tabs[i]; rebindingKey = null; fontSearchFocused = false; scrollY = 0; return true; }
                fx += w + 5;
            }
            return clickSettings(client, vi, mx, my);
        }
    }

    private boolean clickBuiltinGrid(AetheriumCompanionClient client, double mx, double my) {
        List<BuiltInHudRenderer.HudModuleMeta> list = filteredBuiltin();
        int cols = 3, gap = 10;
        int cardW = (bodyW - gap * (cols - 1)) / cols;
        int cardH = 94;
        for (int i = 0; i < list.size(); i++) {
            var meta = list.get(i);
            int x = bodyX + (i % cols) * (cardW + gap);
            int y = (int) (bodyY + (i / cols) * (cardH + gap) - scrollY);
            if (!AetherUiRenderer.hit(mx, my, x, y, cardW, cardH)) continue;

            int btnY = y + cardH - 30;
            int innerW = cardW - 20;
            int toggleW = (innerW - 6) * 56 / 100;
            int optX = x + 10 + toggleW + 6;
            int optW = innerW - 6 - toggleW;
            if (AetherUiRenderer.hit(mx, my, optX, btnY, optW, 20)) {
                inspectingModuleId = meta.id();
                scrollY = 0;
                return true;
            }
            var cfg = client.profiles().active().module(meta.id(), new AetherConfig.ModuleConfig());
            cfg.enabled = !cfg.enabled;
            client.hudRenderer().invalidateCaches();
            client.profiles().save();
            return true;
        }
        return false;
    }

    private boolean clickModuleInspectorSplit(AetheriumCompanionClient client, boolean vi, double mx, double my) {
        var meta = findModuleMeta(inspectingModuleId);
        if (meta == null) return false;
        var cfg = client.profiles().active().module(inspectingModuleId, new AetherConfig.ModuleConfig());
        var opts = ModuleOptionsCatalog.forModule(meta.id(), meta.isHud(), cfg);
        boolean isCrosshair = "crosshair".equals(meta.id());
        InspectorLayout lay = computeInspectorLayout(meta.isHud() || isCrosshair);

        // Preview card clicks
        if (meta.isHud() || isCrosshair) {
            String lbl = previewBackdrop == 0 ? (vi ? "Nền: Tối" : "Dark")
                    : (previewBackdrop == 1 ? (vi ? "Nền: Sáng" : "Light") : (vi ? "Nền: Kính" : "Glass"));
            int bw = font.width(lbl) + 4;
            int bx = lay.previewX + lay.previewW - bw - 10;
            if (AetherUiRenderer.hit(mx, my, bx - 4, lay.previewY + 6, bw + 8, 16)) {
                previewBackdrop = (previewBackdrop + 1) % 3;
                return true;
            }
            if (isCrosshair) {
                String xhStyle = cfg.getParam("crosshairStyle", "cross");
                if ("custom".equals(xhStyle) && AetherUiRenderer.hit(mx, my, lay.stageX, lay.stageY, lay.stageW, lay.stageH)) {
                    drawingCrosshair = true;
                    drawCrosshairValue = '1';
                    paintCrosshairAt(client, cfg, lay, mx, my, '1');
                    return true;
                }
                if (lay.wide) {
                    if ("custom".equals(xhStyle)) {
                        int gap = 4, cw = (lay.previewW - 20 - gap * 2) / 3;
                        for (int i = 0; i < 3; i++) {
                            int cx = lay.previewX + 10 + i * (cw + gap);
                            if (AetherUiRenderer.hit(mx, my, cx, lay.presetY, cw, 20)) {
                                if (i == 0) cfg.setParam("crosshairMirror", !cfg.getBoolParam("crosshairMirror", true));
                                else if (i == 1) cfg.setParam("customPixels", AetherConfig.defaultCrosshairBitmap());
                                else cfg.setParam("customPixels", "0".repeat(225));
                                client.profiles().save();
                                return true;
                            }
                        }
                    } else if (AetherUiRenderer.hit(mx, my, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22)) {
                        cfg.setParam("crosshairStyle", "custom");
                        client.profiles().save();
                        return true;
                    }
                }
            }
            if (meta.isHud() && lay.wide) {
                int gap = 4;
                int chipW = (lay.previewW - 20 - gap * 3) / 4;
                for (int i = 0; i < RADIUS_PRESETS.length; i++) {
                    int cx = lay.previewX + 10 + i * (chipW + gap);
                    if (AetherUiRenderer.hit(mx, my, cx, lay.presetY, chipW, 20)) {
                        cfg.setParam("cornerRadius", RADIUS_PRESETS[i]);
                        client.hudRenderer().invalidateCaches();
                        client.profiles().save();
                        return true;
                    }
                }
                if (AetherUiRenderer.hit(mx, my, lay.previewX + 10, lay.moveBtnY, lay.previewW - 20, 22)) {
                    Minecraft.getInstance().gui.setScreen(new AetheriumHudEditorScreen(this));
                    return true;
                }
            }
        }

        // Scrollable options column clicks (same geometry as render)
        if (!AetherUiRenderer.hit(mx, my, lay.optX, lay.optY, lay.optW, lay.optH)) return false;
        int y = (int) (lay.optY - scrollY);
        String lastGroup = "";
        for (var opt : opts) {
            if (!opt.group().equals(lastGroup)) {
                lastGroup = opt.group();
                y += 18;
            }
            int rowH = opt.kind() == ModuleOptionsCatalog.Kind.CHOICE ? 46 : 34;
            if (my >= y && my <= y + rowH - 4 && mx >= lay.optX && mx <= lay.optX + lay.optW) {
                switch (opt.kind()) {
                    case TOGGLE -> {
                        boolean val = Boolean.TRUE.equals(opt.getter().get());
                        opt.setter().accept(!val);
                        client.hudRenderer().invalidateCaches();
                        client.profiles().save();
                        return true;
                    }
                    case SLIDER -> {
                        int sw = Math.min(148, lay.optW * 40 / 100);
                        int sx = lay.optX + lay.optW - sw - 12;
                        if (mx >= sx - 8 && mx <= sx + sw + 8) {
                            draggingSlider = opt;
                            dragSliderX = sx;
                            dragSliderW = sw;
                            updateDraggedSlider(client, mx);
                            return true;
                        }
                    }
                    case COLOR -> {
                        int sx = lay.optX + lay.optW - (opt.choices().length * 20) - 8;
                        for (String hex : opt.choices()) {
                            if (AetherUiRenderer.hit(mx, my, sx - 2, y + 6, 18, 18)) {
                                opt.setter().accept(hex);
                                client.hudRenderer().invalidateCaches();
                                client.profiles().save();
                                return true;
                            }
                            sx += 20;
                        }
                    }
                    case CHOICE -> {
                        int segX = lay.optX + 10;
                        int segY = y + 18;
                        int segW = lay.optW - 20;
                        int segH = 19;
                        int n = opt.choices().length;
                        int eachW = (segW - 4) / n;
                        for (int i = 0; i < n; i++) {
                            int cx = segX + 2 + i * eachW;
                            int cw = (i == n - 1) ? (segX + segW - 2 - cx) : eachW;
                            if (AetherUiRenderer.hit(mx, my, cx, segY, cw, segH)) {
                                opt.setter().accept(opt.choices()[i]);
                                client.hudRenderer().invalidateCaches();
                                client.profiles().save();
                                return true;
                            }
                        }
                    }
                }
            }
            y += rowH;
        }
        return false;
    }

    private void updateDraggedSlider(AetheriumCompanionClient client, double mx) {
        if (draggingSlider == null) return;
        float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - dragSliderX) / dragSliderW));
        float raw = draggingSlider.min() + ratio * (draggingSlider.max() - draggingSlider.min());
        float step = draggingSlider.step();
        float snapped = step > 0f ? Math.round(raw / step) * step : raw;
        snapped = Math.max(draggingSlider.min(), Math.min(draggingSlider.max(), snapped));
        draggingSlider.setter().accept(snapped);
        client.hudRenderer().invalidateCaches();
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        float uiScale = client.profiles().state().uiScale;
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);
        if (drawingCrosshair && "crosshair".equals(inspectingModuleId)) {
            var cfg = client.profiles().active().module("crosshair", new AetherConfig.ModuleConfig());
            paintCrosshairAt(client, cfg, computeInspectorLayout(true), mx, my, drawCrosshairValue);
            return true;
        }
        if (draggingFontSize) {
            int sBoxW = Math.min(250, bodyW / 2 - 20);
            int slX = bodyX + sBoxW + 14 + 86;
            int slW = Math.max(80, bodyX + bodyW - slX - 8);
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            client.profiles().state().fontSize = Math.round((8.5f + ratio * 5.5f) * 2f) / 2f;
            return true;
        }
        if (draggingWpDim) {
            int slW = Math.min(220, bodyW / 2 - 40);
            int slX = bodyX + bodyW - slW - 46;
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            client.profiles().state().wallpaperDim = Math.round(ratio * 80f);
            return true;
        }
        if (draggingUiScale) {
            int slW = Math.min(220, bodyW / 2 - 40);
            int slX = bodyX + bodyW - slW - 46;
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            float snapped = Math.round((0.75f + ratio * 0.55f) * 20f) / 20f;
            float clamped = Math.max(0.75f, Math.min(1.30f, snapped));
            client.profiles().state().uiScale = clamped;
            updateLayout(clamped);
            return true;
        }
        if (draggingSlider != null) {
            updateDraggedSlider(client, mx);
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (draggingFontSize) {
            draggingFontSize = false;
            AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
            var st = client.profiles().state();
            client.profiles().saveState();
            com.aetherium.companion.platform.render.AetheriumFontManager.applyConfiguredFonts(
                    minecraft, st.hudFontId, st.uiFontId, st.minecraftFontId, st.fontSize);
            return true;
        }
        if (draggingWpDim) {
            draggingWpDim = false;
            AetheriumCompanionClient.getInstance().profiles().saveState();
            return true;
        }
        if (draggingUiScale) {
            draggingUiScale = false;
            AetheriumCompanionClient.getInstance().profiles().saveState();
            return true;
        }
        if (drawingCrosshair) {
            drawingCrosshair = false;
            AetheriumCompanionClient.getInstance().profiles().save();
            return true;
        }
        if (draggingSlider != null) {
            draggingSlider = null;
            AetheriumCompanionClient.getInstance().profiles().save();
            return true;
        }
        return super.mouseReleased(event);
    }

    private boolean clickExternalMods(AetheriumCompanionClient client, boolean vi, double mx, double my) {
        if (!pendingModChanges.isEmpty()) {
            int by = bodyY + bodyH - 28;
            boolean ipcOk = client.ipcClient().isConnected();
            String btnTxt = ipcOk ? (vi ? "Áp dụng & Fast Relaunch" : "Apply & Fast Relaunch")
                    : (vi ? "Lưu (Cần Restart)" : "Save (Restart Needed)");
            int bw = font.width(btnTxt) + 16;
            int bx = bodyX + bodyW - bw - 6;
            if (AetherUiRenderer.hit(mx, my, bx, by + 4, bw, 20)) {
                if (ipcOk) {
                    List<LauncherIpcClient.ModToggleChange> changes = new ArrayList<>();
                    for (var e : pendingModChanges.entrySet()) {
                        changes.add(new LauncherIpcClient.ModToggleChange(e.getKey(), e.getValue()));
                    }
                    ServerData sd = Minecraft.getInstance().getCurrentServer();
                    LauncherIpcClient.QuickPlayTarget qp = (sd != null && sd.ip != null && !sd.ip.isBlank())
                            ? new LauncherIpcClient.QuickPlayTarget("multiplayer", sd.ip) : null;
                    client.ipcClient().requestApplyAndRelaunch(changes, qp).thenAccept(ok -> {
                        if (ok) Minecraft.getInstance().execute(() -> Minecraft.getInstance().stop());
                        else showToast(vi ? "IPC lỗi — Launcher không phản hồi" : "IPC failed — launcher unreachable");
                    });
                } else {
                    showToast(vi ? "Hãy mở qua Aetherium Launcher để Fast Relaunch" : "Launch via Aetherium Launcher for Fast Relaunch");
                }
                return true;
            }
        }

        int rowH = 42;
        int y = (int) (bodyY - scrollY);
        for (ModEntryInfo m : filteredExternal()) {
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, rowH - 4)) {
                int rx = bodyX + bodyW - 44;
                if (AetherUiRenderer.hit(mx, my, rx, y + 8, 36, 22)) {
                    if (!m.canDisableSafely() && m.enabled) {
                        showToast(vi ? "Mod được bảo vệ: mod khác đang cần" : "Protected: required by another mod");
                        return true;
                    }
                    boolean next = !pendingModChanges.getOrDefault(m.fileName, m.enabled);
                    if (next == m.enabled) pendingModChanges.remove(m.fileName);
                    else pendingModChanges.put(m.fileName, next);
                    return true;
                }
                if (m.hasConfig) {
                    int cw = font.width("Config") + 12;
                    rx -= cw + 6;
                    if (AetherUiRenderer.hit(mx, my, rx, y + 9, cw, 20)) {
                        ModConfigBridge.openConfig(m.modId, this);
                        return true;
                    }
                }
                ExternalHudAdapter adapter = adapterById.get(m.modId);
                if (adapter != null && adapter.hasNativeHudEditor()) {
                    int ew = font.width(vi ? "Kéo HUD" : "HUD Editor") + 12;
                    rx -= ew + 6;
                    if (AetherUiRenderer.hit(mx, my, rx, y + 9, ew, 20)) {
                        adapter.openNativeHudEditor(this);
                        return true;
                    }
                }
                if (m.supportsModToggle) {
                    boolean liveOn = ModConfigBridge.isModToggleEnabled(m.modId);
                    int lw = font.width(liveOn ? "Live ON" : "Live OFF") + 12;
                    rx -= lw + 6;
                    if (AetherUiRenderer.hit(mx, my, rx, y + 9, lw, 20)) {
                        boolean ok = ModConfigBridge.setModToggleEnabled(m.modId, !liveOn);
                        showToast(ok ? (m.displayName + " -> " + (!liveOn ? "ON" : "OFF")) : "ModToggle failed");
                        return true;
                    }
                }
                var layers = AetheriumHudInterceptor.getLayersForNamespace(m.modId);
                if (!layers.isEmpty()) {
                    boolean muted = areAllLayersMuted(client, layers);
                    int hw = font.width(muted ? "HUD OFF" : "HUD ON") + 12;
                    rx -= hw + 6;
                    if (AetherUiRenderer.hit(mx, my, rx, y + 9, hw, 20)) {
                        setLayersMuted(client, layers, !muted);
                        showToast(m.displayName + " HUD -> " + (muted ? "ON" : "OFF"));
                        return true;
                    }
                }
                return true;
            }
            y += rowH;
        }
        return false;
    }

    private boolean clickSettings(AetheriumCompanionClient client, boolean vi, double mx, double my) {
        var st = client.profiles().state();
        if (settingsTab == SettingsTab.FONTS) {
            return clickSettingsFonts(client, vi, mx, my, st);
        }
        if (settingsTab == SettingsTab.PERFORMANCE) {
            int y = (int) (bodyY - scrollY) + 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.turboBoost = !st.turboBoost; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.turboEntities = !st.turboEntities; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.turboBlockEntities = !st.turboBlockEntities; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.fastEntityShadows = !st.fastEntityShadows; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.fastParticles = !st.fastParticles; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.fastReloadScreen = !st.fastReloadScreen; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.limitUnfocusedFps = !st.limitUnfocusedFps; client.profiles().saveState(); return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.limitMenuFps = !st.limitMenuFps; client.profiles().saveState(); return true; }
            return false;
        }
        if (settingsTab == SettingsTab.STYLE) {
            int y = bodyY + 16;
            String[] styles = {"glass", "solid", "outline", "accent", "none"};
            int segX = bodyX + 150, segW = bodyW - 162, eachW = segW / styles.length;
            for (int i = 0; i < styles.length; i++) {
                if (AetherUiRenderer.hit(mx, my, segX + i * eachW, y + 6, eachW - 2, 26)) { globalBgStyle = styles[i]; return true; }
            }
            y += 44;
            int[] rVals = {0, 3, 6, 10, 14};
            int rx = bodyX + bodyW - (rVals.length * 44) - 8;
            for (int rv : rVals) {
                if (AetherUiRenderer.hit(mx, my, rx, y + 7, 40, 20)) { globalCornerRadius = rv; return true; }
                rx += 44;
            }
            y += 40;
            int[] oVals = {0, 40, 65, 80, 100};
            int ox = bodyX + bodyW - (oVals.length * 44) - 8;
            for (int ov : oVals) {
                if (AetherUiRenderer.hit(mx, my, ox, y + 7, 40, 20)) { globalBgOpacity = ov; return true; }
                ox += 44;
            }
            y += 40;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { globalShowBorder = !globalShowBorder; return true; }
            y += 38;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { globalTextShadow = !globalTextShadow; return true; }
            y += 38;
            int sx = bodyX + bodyW - (ModuleOptionsCatalog.COLOR_SWATCHES.length * 20) - 10;
            for (String hex : ModuleOptionsCatalog.COLOR_SWATCHES) {
                if (AetherUiRenderer.hit(mx, my, sx - 2, y + 8, 18, 18)) { globalTextColor = hex; return true; }
                sx += 20;
            }
            y += 44;
            if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 28)) {
                client.profiles().active().applyGlobalHudStyle(globalBgStyle, globalCornerRadius, globalBgOpacity, globalShowBorder, globalTextShadow, globalTextColor);
                client.hudRenderer().invalidateCaches();
                client.profiles().save();
                showToast(vi ? "Đã áp dụng cho toàn bộ HUD!" : "Applied to all HUD modules!");
                return true;
            }
            return false;
        }
        if (settingsTab == SettingsTab.CONTROLS) {
            var keys = client.getAllKeyMappings();
            int y = (int) (bodyY - scrollY);
            for (var km : keys) {
                if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 30)) {
                    rebindingKey = (rebindingKey == km) ? null : km;
                    return true;
                }
                y += 34;
            }
            rebindingKey = null;
            return false;
        }

        int y = (int) (bodyY - scrollY) + 14;
        int cols = 3, gap = 8, cw = (bodyW - gap * 2) / cols, ch = 38, idx = 0;
        for (AetherTheme preset : AetherTheme.PRESETS.values()) {
            int x = bodyX + (idx % cols) * (cw + gap);
            int py = y + (idx / cols) * (ch + gap);
            if (AetherUiRenderer.hit(mx, my, x, py, cw, ch)) {
                client.profiles().state().themeOverride = preset.id;
                client.profiles().saveState();
                return true;
            }
            idx++;
        }
        y += 2 * (ch + gap) + 12;
        int bxR = bodyX + bodyW;
        String rsTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.rescan");
        int rsW = font.width(rsTxt) + 26;
        bxR -= rsW;
        if (AetherUiRenderer.hit(mx, my, bxR, y - 2, rsW, 20)) {
            AetheriumWallpaperManager.rescanCustomWallpapers();
            showToast(com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.rescan"));
            return true;
        }
        String fdTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.folder");
        int fdW = font.width(fdTxt) + 26;
        bxR -= fdW + 5;
        if (AetherUiRenderer.hit(mx, my, bxR, y - 2, fdW, 20)) {
            AetheriumWallpaperManager.openWallpapersFolder();
            return true;
        }
        String pkTxt = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.wp.pick");
        int pkW = font.width(pkTxt) + 26;
        bxR -= pkW + 5;
        if (AetherUiRenderer.hit(mx, my, bxR, y - 2, pkW, 20)) {
            AetheriumWallpaperManager.pickAndImportWallpaper(newId -> {
                st.wallpaperId = newId;
                client.profiles().saveState();
                showToast(com.aetherium.companion.core.i18n.AetherI18n.tr("title.toast.wallpaper", newId.replace("custom:", "")));
            });
            return true;
        }
        y += 20;
        var wallpapers = AetheriumWallpaperManager.listAll();
        int wpCols = 3, wpH = 26, wpIdx = 0;
        for (var wp : wallpapers) {
            int wx = bodyX + (wpIdx % wpCols) * (cw + gap);
            int wy = y + (wpIdx / wpCols) * (wpH + 6);
            if (AetherUiRenderer.hit(mx, my, wx, wy, cw, wpH)) {
                st.wallpaperId = wp.id();
                client.profiles().saveState();
                showToast(com.aetherium.companion.core.i18n.AetherI18n.tr("title.toast.wallpaper", wp.name(vi)));
                return true;
            }
            wpIdx++;
        }
        int wpRows = Math.max(1, (wallpapers.size() + wpCols - 1) / wpCols);
        y += wpRows * (wpH + 6) + 4;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) {
            st.syncThemeWithWallpaper = !st.syncThemeWithWallpaper;
            client.profiles().saveState();
            return true;
        }
        y += 38;
        int slW = Math.min(220, bodyW / 2 - 40);
        int slX = bodyX + bodyW - slW - 46;
        if (AetherUiRenderer.hit(mx, my, slX - 4, y, slW + 8, 30)) {
            draggingWpDim = true;
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            st.wallpaperDim = Math.round(ratio * 80f);
            return true;
        }
        y += 34;
        String[] fits = {"cover", "contain", "stretch"};
        int fx = bodyX + bodyW - (fits.length * 70) - 8;
        for (String fm : fits) {
            if (AetherUiRenderer.hit(mx, my, fx, y + 5, 66, 20)) {
                st.wallpaperFit = fm;
                client.profiles().saveState();
                return true;
            }
            fx += 70;
        }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, slX - 4, y, slW + 8, 30)) {
            draggingUiScale = true;
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            float snapped = Math.round((0.75f + ratio * 0.55f) * 20f) / 20f;
            st.uiScale = Math.max(0.75f, Math.min(1.30f, snapped));
            return true;
        }
        y += 34 + 14;
        int cx = bodyX;
        for (String p : client.profiles().listProfiles()) {
            int pw = font.width(p) + 16;
            if (AetherUiRenderer.hit(mx, my, cx, y, pw, 20)) {
                client.profiles().switchProfile(p);
                client.hudRenderer().invalidateCaches();
                showToast("Profile -> " + p);
                return true;
            }
            cx += pw + 5;
        }
        int nw = font.width(com.aetherium.companion.core.i18n.AetherI18n.tr("common.new")) + 28;
        if (AetherUiRenderer.hit(mx, my, cx + 6, y, nw, 20)) {
            String newName = "Profile " + (client.profiles().listProfiles().size() + 1);
            client.profiles().createProfile(newName, true);
            showToast(newName);
            return true;
        }
        cx = cx + 6 + nw + 5;
        if (!"Default".equalsIgnoreCase(st.activeProfile)) {
            int dw = font.width(com.aetherium.companion.core.i18n.AetherI18n.tr("common.delete")) + 28;
            if (AetherUiRenderer.hit(mx, my, cx, y, dw, 20)) {
                client.profiles().deleteProfile(st.activeProfile);
                client.hudRenderer().invalidateCaches();
                return true;
            }
        }
        y += 30;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.enableBlur = !st.enableBlur; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.enableAnimations = !st.enableAnimations; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.snapGrid = !st.snapGrid; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.showVanillaHudBoxes = !st.showVanillaHudBoxes; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.customTitleScreen = !st.customTitleScreen; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.blurTitleWallpaper = !st.blurTitleWallpaper; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.hideTutorialToasts = !st.hideTutorialToasts; client.profiles().saveState(); return true; }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, bodyX, y, bodyW, 34)) { st.hideAdvancementToasts = !st.hideAdvancementToasts; client.profiles().saveState(); return true; }
        y += 38;
        int lr = bodyX + bodyW - 8;
        String allL = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language_open_mc");
        int allLW = font.width(allL) + 26;
        lr -= allLW;
        if (AetherUiRenderer.hit(mx, my, lr, y + 7, allLW, 20)) {
            minecraft.gui.setScreen(new net.minecraft.client.gui.screens.options.LanguageSelectScreen(this, minecraft.options, minecraft.getLanguageManager()));
            return true;
        }
        if (st.languageOverride != null && !st.languageOverride.isBlank()) {
            String autoL = com.aetherium.companion.core.i18n.AetherI18n.tr("settings.language_reset_auto");
            int autoW = font.width(autoL) + 16;
            lr -= autoW + 6;
            if (AetherUiRenderer.hit(mx, my, lr, y + 7, autoW, 20)) {
                st.languageOverride = "";
                com.aetherium.companion.core.i18n.AetherI18n.setOverride("");
                client.profiles().saveState();
                return true;
            }
        }
        return false;
    }

    private boolean clickSettingsFonts(AetheriumCompanionClient client, boolean vi, double mx, double my,
                                       com.aetherium.companion.core.config.ProfileManager.GlobalState st) {
        int y = bodyY;
        String[] scopes = {
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.hud"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.ui"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.mc"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.scope.all")
        };
        int sx = bodyX;
        for (int i = 0; i < scopes.length; i++) {
            int w = font.width(scopes[i]) + 16;
            if (AetherUiRenderer.hit(mx, my, sx, y, w, 20)) { fontScope = i; return true; }
            sx += w + 5;
        }
        int rx = bodyX + bodyW;
        String cjkLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.download_cjk");
        int cjkW = font.width(cjkLbl) + 14;
        rx -= cjkW;
        if (AetherUiRenderer.hit(mx, my, rx, y, cjkW, 20)) {
            com.aetherium.companion.platform.render.AetheriumFontManager.downloadWorldCjkPackAsync(msg -> {
                fontDownloadStatus = msg;
                showToast(msg);
            });
            return true;
        }
        String fdLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.folder");
        int fdW = font.width(fdLbl) + 26;
        rx -= fdW + 4;
        if (AetherUiRenderer.hit(mx, my, rx, y, fdW, 20)) {
            com.aetherium.companion.platform.render.AetheriumFontManager.openFontsFolder();
            return true;
        }
        String impLbl = com.aetherium.companion.core.i18n.AetherI18n.tr("font.import");
        int impW = font.width(impLbl) + 26;
        rx -= impW + 4;
        if (AetherUiRenderer.hit(mx, my, rx, y, impW, 20)) {
            com.aetherium.companion.platform.render.AetheriumFontManager.pickAndImportFont(newId -> {
                applyFontToScope(client, st, newId);
                showToast(com.aetherium.companion.core.i18n.AetherI18n.tr("font.imported", newId.replace("custom:", "")));
            });
            return true;
        }
        y += 26;
        int sBoxW = Math.min(250, bodyW / 2 - 20);
        if (AetherUiRenderer.hit(mx, my, bodyX, y, sBoxW, 20)) {
            if (!fontSearch.isEmpty() && AetherUiRenderer.hit(mx, my, bodyX + sBoxW - 18, y, 18, 20)) {
                fontSearch = "";
                scrollY = 0;
            }
            fontSearchFocused = true;
            searchFocused = false;
            return true;
        }
        fontSearchFocused = false;
        int slX = bodyX + sBoxW + 14 + 86;
        int slW = Math.max(80, bodyX + bodyW - slX - 8);
        if (AetherUiRenderer.hit(mx, my, slX - 4, y, slW + 8, 20)) {
            draggingFontSize = true;
            float ratio = (float) Math.max(0.0, Math.min(1.0, (mx - slX) / slW));
            st.fontSize = Math.round((8.5f + ratio * 5.5f) * 2f) / 2f;
            return true;
        }
        y += 26;

        // Source filter pills click handling
        String[] srcIds = {"all", "bundled", "system", "custom"};
        String[] srcLabels = {
                vi ? "Tất cả" : "All",
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.bundled"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.system"),
                com.aetherium.companion.core.i18n.AetherI18n.tr("font.source.custom")
        };
        int fpx = bodyX;
        for (int i = 0; i < srcIds.length; i++) {
            int w = font.width(srcLabels[i]) + 16;
            if (AetherUiRenderer.hit(mx, my, fpx, y, w, 20)) {
                fontSourceFilter = srcIds[i];
                scrollY = 0;
                return true;
            }
            fpx += w + 5;
        }
        y += 24 + 32;
        if (my >= y && my <= bodyY + bodyH) {
            var allFonts = getFilteredFonts();
            int fCols = 2, fGap = 6, fH = 26;
            int fW = (bodyW - fGap) / fCols;
            int baseListY = (int) (y - scrollY);
            for (int i = 0; i < allFonts.size(); i++) {
                int fx = bodyX + (i % fCols) * (fW + fGap);
                int fy = baseListY + (i / fCols) * (fH + fGap);
                if (AetherUiRenderer.hit(mx, my, fx, fy, fW, fH)) {
                    var fe = allFonts.get(i);
                    applyFontToScope(client, st, fe.id());
                    showToast(com.aetherium.companion.core.i18n.AetherI18n.tr("font.applied", fe.displayName()));
                    return true;
                }
            }
        }
        return false;
    }

    private void applyFontToScope(AetheriumCompanionClient client,
                                  com.aetherium.companion.core.config.ProfileManager.GlobalState st, String id) {
        switch (fontScope) {
            case 0 -> st.hudFontId = id;
            case 1 -> st.uiFontId = id;
            case 2 -> st.minecraftFontId = id;
            default -> {
                st.hudFontId = id;
                st.uiFontId = id;
                st.minecraftFontId = id;
            }
        }
        client.profiles().saveState();
        client.hudRenderer().invalidateCaches();
        com.aetherium.companion.platform.render.AetheriumFontManager.applyConfiguredFonts(
                minecraft, st.hudFontId, st.uiFontId, st.minecraftFontId, st.fontSize);
    }

    private static BuiltInHudRenderer.HudModuleMeta findModuleMeta(String id) {
        if (id == null) return null;
        for (var m : BuiltInHudRenderer.ALL_MODULES) {
            if (m.id().equals(id)) return m;
        }
        return null;
    }

    private static boolean areAllLayersMuted(AetheriumCompanionClient client, List<Identifier> layers) {
        for (var id : layers) {
            var tf = client.profiles().active().externalLayers.get(id.toString());
            if (tf == null || !tf.muted) return false;
        }
        return true;
    }

    private static void setLayersMuted(AetheriumCompanionClient client, List<Identifier> layers, boolean muted) {
        for (var id : layers) {
            client.profiles().active().layer(id.toString()).muted = muted;
        }
        client.profiles().save();
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double hAmt, double vAmt) {
        scrollY = Math.max(0.0, Math.min(maxScrollY, scrollY - vAmt * 24.0));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (rebindingKey != null) {
            if (event.key() == InputConstants.KEY_ESCAPE) {
                rebindingKey.setKey(InputConstants.UNKNOWN);
            } else {
                rebindingKey.setKey(InputConstants.Type.KEYBOARD.getOrCreate(event.key()));
            }
            net.minecraft.client.KeyMapping.resetMapping();
            if (minecraft != null && minecraft.options != null) {
                minecraft.options.save();
            }
            rebindingKey = null;
            return true;
        }
        if (fontSearchFocused) {
            if (event.key() == InputConstants.KEY_ESCAPE || event.key() == InputConstants.KEY_RETURN) {
                fontSearchFocused = false;
                if (fontSearchBox != null) fontSearchBox.setFocused(false);
                this.setFocused(null);
                return true;
            }
            if (fontSearchBox != null && fontSearchBox.keyPressed(event)) {
                return true;
            }
            if (event.key() != InputConstants.KEY_TAB) {
                return true;
            }
        }
        if (searchFocused) {
            if (event.key() == InputConstants.KEY_ESCAPE || event.key() == InputConstants.KEY_RETURN) {
                searchFocused = false;
                if (searchBox != null) searchBox.setFocused(false);
                this.setFocused(null);
                return true;
            }
            if (searchBox != null && searchBox.keyPressed(event)) {
                return true;
            }
            if (event.key() != InputConstants.KEY_TAB) {
                return true;
            }
        } else if (event.key() == InputConstants.KEY_ESCAPE && inspectingModuleId != null) {
            inspectingModuleId = null;
            scrollY = 0;
            return true;
        }
        return super.keyPressed(event);
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (!event.isAllowedChatCharacter()) return super.charTyped(event);
        if (fontSearchFocused || (section == Section.SETTINGS && settingsTab == SettingsTab.FONTS && !searchFocused)) {
            fontSearchFocused = true;
            if (fontSearchBox != null) {
                fontSearchBox.setFocused(true);
                this.setFocused(fontSearchBox);
                return fontSearchBox.charTyped(event);
            }
            fontSearch += event.codepointAsString();
            scrollY = 0;
            return true;
        }
        boolean inSearchableGrid = (section == Section.BUILTIN && inspectingModuleId == null) || section == Section.EXTERNAL;
        if (searchFocused || inSearchableGrid) {
            searchFocused = true;
            if (searchBox != null) {
                searchBox.setFocused(true);
                this.setFocused(searchBox);
                return searchBox.charTyped(event);
            }
            searchQuery += event.codepointAsString();
            scrollY = 0;
            return true;
        }
        return super.charTyped(event);
    }
}
