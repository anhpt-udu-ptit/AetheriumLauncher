package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.i18n.AetherI18n;
import com.aetherium.companion.core.servers.ServerDiscoverCatalog;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.cosmetics.PlayerSkinHelper;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumFontManager;
import com.aetherium.companion.platform.render.AetheriumIconAtlas;
import com.aetherium.companion.platform.render.AetheriumWallpaperManager;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.gui.screens.options.LanguageSelectScreen;
import net.minecraft.client.gui.screens.options.OptionsScreen;
import net.minecraft.client.gui.screens.worldselection.SelectWorldScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.Locale;

/**
 * Clean centered home screen with subtle background blur:
 * - Top bar (44px, 16px margins, all items 26px tall, vertically centered):
 *     Left: Wallpaper switcher | Center: Horizontal 8-icon dock | Right: Account bar
 * - Center: Borderless logo + hero buttons centered vertically & horizontally
 * - Bottom bar (32px, 16px margins, vertically centered text)
 */
public final class AetheriumTitleScreen extends Screen {
    public static volatile boolean bypassTitleRedirectOnce = false;

    private static final String[] DOCK_KEYS = {
            "title.dock.settings", "title.dock.locker", "title.dock.discover",
            "title.dock.hud", "title.dock.options", "title.dock.language",
            "title.dock.mods", "common.quit"
    };

    private record TitleLayout(
            int vw, int vh, int topBarH, int footerH, int itemY, int itemH,
            int wpX, int wpW, String wpLabel,
            int dockX, int dockW, int dockBtn, int dockGap,
            int accX, int accW,
            int bx, int btnW, int logoX, int logoY, int logoSize, int heroBtnY
    ) {}

    private final float[] btnHover = new float[20];
    private long lastNs = 0L;
    private String statusToast = "";
    private long toastExpireMs = 0L;

    public AetheriumTitleScreen() {
        super(Component.literal("Aetherium Title Screen"));
    }

    private Font uiFont() {
        Font f = AetheriumFontManager.uiFont(minecraft);
        return f != null ? f : this.font;
    }

    private boolean isVi(AetheriumCompanionClient client) {
        return client.isVietnamese();
    }

    private void showToast(String msg) {
        statusToast = msg;
        toastExpireMs = System.currentTimeMillis() + 2400L;
    }

    private float stepHover(int idx, boolean hovered, float dtSec, boolean animOn) {
        float target = hovered ? 1f : 0f;
        if (!animOn) { btnHover[idx] = target; return target; }
        float v = btnHover[idx] + (target - btnHover[idx]) * Math.min(1f, dtSec * 14f);
        btnHover[idx] = v;
        return v;
    }

    private TitleLayout computeLayout(AetheriumCompanionClient client, Font f, boolean vi, float uiScale) {
        int vw = AetherUiRenderer.scaledWidth(this.width, uiScale);
        int vh = AetherUiRenderer.scaledHeight(this.height, uiScale);
        int margin = 16;
        int topBarH = 44;
        int footerH = 32;
        int itemH = 26;
        int itemY = (topBarH - itemH) / 2;

        // Top-center horizontal 8-icon dock
        int dockCount = 8, dockBtn = 26, dockGap = 4;
        int dockW = dockCount * dockBtn + (dockCount - 1) * dockGap;
        int dockX = (vw - dockW) / 2;

        // Top-right account bar
        String username = minecraft != null && minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = f.width(username) + 42;
        int accX = vw - margin - accW;

        // Top-left wallpaper switcher (auto-clamped so it never overlaps center dock)
        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi) + (curWp.animated() ? " · GIF" : "");
        int maxWpTextW = Math.max(40, dockX - margin - 12 - 34);
        if (f.width(wpLabel) > Math.min(130, maxWpTextW)) {
            wpLabel = f.plainSubstrByWidth(wpLabel, Math.min(124, Math.max(30, maxWpTextW - 6))) + "…";
        }
        int wpW = 24 + f.width(wpLabel) + 10;
        int wpX = margin;

        // Centered hero stack between top bar and footer
        int btnW = Math.max(228, Math.min(260, vw - margin * 2));
        int logoSize = 56;
        int logoGap = 18;
        int heroH = logoSize + logoGap + (32 + 6 + 32 + 6 + 32 + 6 + 30);
        int availH = Math.max(heroH, vh - topBarH - footerH);
        int logoY = topBarH + (availH - heroH) / 2;
        int bx = (vw - btnW) / 2;
        int logoX = bx + (btnW - logoSize) / 2;
        int heroBtnY = logoY + logoSize + logoGap;

        return new TitleLayout(vw, vh, topBarH, footerH, itemY, itemH,
                wpX, wpW, wpLabel, dockX, dockW, dockBtn, dockGap, accX, accW,
                bx, btnW, logoX, logoY, logoSize, heroBtnY);
    }

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    public boolean shouldCloseOnEsc() { return false; }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        this.extractPanorama(g, delta);
        if (client == null) return;
        var st = client.profiles().state();
        // Subtle blur layer over background & behind all buttons
        if (st.enableBlur) {
            try { g.blurBeforeThisStratum(); } catch (IllegalStateException ignored) {}
        }
        int dimA = AetheriumWallpaperManager.getEffectiveDimAlpha(st.wallpaperId, st.wallpaperDim);
        if (dimA > 0) {
            g.fill(0, 0, this.width, this.height, (dimA << 24) | 0x06080E);
        }
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        Font f = uiFont();
        boolean vi = isVi(client);
        boolean animOn = client.profiles().state().enableAnimations;
        float uiScale = client.profiles().state().uiScale;
        TitleLayout lay = computeLayout(client, f, vi, uiScale);
        int smx = (int) Math.round(AetherUiRenderer.unscaleX(mouseX, this.width, uiScale));
        int smy = (int) Math.round(AetherUiRenderer.unscaleY(mouseY, this.height, uiScale));

        long nowNs = System.nanoTime();
        float dtSec = lastNs == 0L ? 0.016f : Math.min(0.05f, (nowNs - lastNs) / 1_000_000_000f);
        lastNs = nowNs;

        AetherUiRenderer.beginUiScale(g, this.width, this.height, uiScale);

        // Top & bottom subtle translucent chrome bars
        g.fill(0, 0, lay.vw, lay.topBarH, 0x3605070C);
        g.fill(0, lay.vh - lay.footerH, lay.vw, lay.vh, 0x3605070C);

        // TOP-LEFT: Wallpaper switcher (soft rounded, vertically centered)
        float wpHov = stepHover(15, AetherUiRenderer.hit(smx, smy, lay.wpX, lay.itemY, lay.wpW, lay.itemH), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, lay.wpX, lay.itemY, lay.wpW, lay.itemH, 6,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xB8), theme.hover, wpHov), 0);
        AetheriumIconAtlas.drawIcon(g, "ui_image", lay.wpX + 7, lay.itemY + 7, 12, wpHov > 0.2f ? theme.accent : 0xFFE2E8F0);
        g.text(f, lay.wpLabel, lay.wpX + 24, AetherUiRenderer.centerTextY(f, lay.itemY, lay.itemH),
                wpHov > 0.2f ? 0xFFFFFFFF : 0xFFE2E8F0, false);

        // TOP-CENTER: Horizontal 8-icon dock (equal size, centered horizontally & vertically)
        drawTopCenterDock(g, f, client, theme, vi, smx, smy, lay, dtSec, animOn);

        // TOP-RIGHT: Player account bar (soft rounded, vertically centered)
        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        float accHov = stepHover(0, AetherUiRenderer.hit(smx, smy, lay.accX, lay.itemY, lay.accW, lay.itemH), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, lay.accX, lay.itemY, lay.accW, lay.itemH, 6,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xB8), theme.hover, accHov), 0);
        PlayerSkinHelper.drawPlayerHead(g, minecraft, lay.accX + 4, lay.itemY + 4, 18);
        g.text(f, username, lay.accX + 27, AetherUiRenderer.centerTextY(f, lay.itemY, lay.itemH), 0xFFF8FAFC, false);
        AetherUiRenderer.drawCircle(g, lay.accX + lay.accW - 10, lay.itemY + (lay.itemH - 5) / 2, 5, theme.success);

        // CENTER HERO STACK (borderless)
        int cx = lay.logoX + lay.logoSize / 2;
        int cy = lay.logoY + lay.logoSize / 2;
        AetherUiRenderer.drawGlow(g, cx - 60, cy - 60, 120, 120, AetherTheme.withAlpha(theme.accent, 0x2E));
        AetherUiRenderer.drawLogo(g, lay.logoX, lay.logoY, lay.logoSize);

        int y = lay.heroBtnY;
        float hSp = stepHover(1, AetherUiRenderer.hit(smx, smy, lay.bx, y, lay.btnW, 32), dtSec, animOn);
        drawHeroButton(g, f, theme, lay.bx, y, lay.btnW, 32, AetherI18n.tr("title.singleplayer"),
                AetherTheme.withAlpha(theme.surface, 0xC8), 0xFFF8FAFC, "ui_person", hSp);

        y += 38;
        float hMp = stepHover(2, AetherUiRenderer.hit(smx, smy, lay.bx, y, lay.btnW, 32), dtSec, animOn);
        drawHeroButton(g, f, theme, lay.bx, y, lay.btnW, 32, AetherI18n.tr("title.multiplayer"),
                AetherTheme.withAlpha(theme.surface, 0xC8), 0xFFF8FAFC, "ui_users", hMp);

        y += 38;
        int halfW = (lay.btnW - 6) / 2;
        float hDisc = stepHover(3, AetherUiRenderer.hit(smx, smy, lay.bx, y, halfW, 32), dtSec, animOn);
        drawDiscoverSplitButton(g, f, theme, lay.bx, y, halfW, 32,
                AetherI18n.tr("title.discover"),
                String.valueOf(ServerDiscoverCatalog.ALL_SERVERS.size()), hDisc);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        float hLock = stepHover(4, AetherUiRenderer.hit(smx, smy, lay.bx + halfW + 6, y, lay.btnW - halfW - 6, 32), dtSec, animOn);
        drawHeroButton(g, f, theme, lay.bx + halfW + 6, y, lay.btnW - halfW - 6, 32,
                AetherI18n.tr("title.locker"),
                0xC8082218,
                hasCos ? 0xFF86EFAC : 0xFFE2E8F0, "ui_shirt", hLock);

        y += 38;
        float hOpt = stepHover(5, AetherUiRenderer.hit(smx, smy, lay.bx, y, lay.btnW, 30), dtSec, animOn);
        drawHeroButton(g, f, theme, lay.bx, y, lay.btnW, 30, AetherI18n.tr("title.options"),
                AetherTheme.withAlpha(theme.surface, 0xB8),
                theme.accent, "ui_sliders", hOpt);

        // BOTTOM BAR: symmetric 16px margins, vertically centered
        int fy = lay.vh - lay.footerH;
        g.text(f, "Aetherium Client 26.3", 16, AetherUiRenderer.centerTextY(f, fy, lay.footerH), 0xC8CBD5E1, false);
        String disc = "Not affiliated with Mojang or Microsoft.";
        g.text(f, disc, lay.vw - 16 - f.width(disc), AetherUiRenderer.centerTextY(f, fy, lay.footerH), 0xB8CBD5E1, false);

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = f.width(statusToast) + 22;
            int tx = (lay.vw - tw) / 2;
            int ty = lay.topBarH + 10;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 22, 6, AetherTheme.withAlpha(theme.surface, 0xEE), theme.accent);
            g.text(f, statusToast, tx + 11, AetherUiRenderer.centerTextY(f, ty, 22), theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private void drawHeroButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                String label, int bg, int fg, String iconId, float hovT) {
        int fill = AetherTheme.lerpColor(bg, AetherTheme.lerpColor(bg, 0xFFFFFFFF, 0.16f), hovT);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, h, 6, fill, 0);
        AetherUiRenderer.drawCenteredIconLabel(g, f, iconId, 11, 5, label, x, y, w, h, fg, fg);
    }

    private void drawDiscoverSplitButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                         String label, String countBadge, float hovT) {
        int bg = AetherTheme.withAlpha(theme.surface, 0xC8);
        int fill = AetherTheme.lerpColor(bg, theme.hover, hovT);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, h, 6, fill, 0);

        int iconSize = 11;
        int badgeW = f.width(countBadge) + 8;
        int totalW = iconSize + 5 + f.width(label) + 5 + badgeW;
        int sx = x + (w - totalW) / 2;
        AetheriumIconAtlas.drawIcon(g, "ui_discover", sx, y + (h - iconSize) / 2, iconSize, 0xFFF8FAFC);
        sx += iconSize + 5;
        g.text(f, label, sx, AetherUiRenderer.centerTextY(f, y, h), 0xFFF8FAFC, false);
        sx += f.width(label) + 5;
        int by = y + (h - 14) / 2;
        AetherUiRenderer.drawRoundedBox(g, sx, by, badgeW, 14, 4, AetherTheme.withAlpha(theme.accent, 0x33), 0);
        g.text(f, countBadge, sx + 4, AetherUiRenderer.centerTextY(f, by, 14), 0xFFFFFFFF, false);
    }

    private void drawTopCenterDock(GuiGraphicsExtractor g, Font f, AetheriumCompanionClient client, AetherTheme theme,
                                   boolean vi, int mx, int my, TitleLayout lay, float dtSec, boolean animOn) {
        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        int hoveredIdx = -1;
        for (int i = 0; i < 8; i++) {
            int ix = lay.dockX + i * (lay.dockBtn + lay.dockGap);
            int iy = lay.itemY;
            boolean hov = AetherUiRenderer.hit(mx, my, ix, iy, lay.dockBtn, lay.dockBtn);
            float t = stepHover(6 + i, hov, dtSec, animOn);
            if (hov) hoveredIdx = i;
            boolean isQuit = (i == 7);
            int idleFill = AetherTheme.withAlpha(theme.surface, 0xB8);
            int hovFill = isQuit ? 0xEEEF4444 : theme.hover;
            int brd = t > 0.1f
                    ? (isQuit ? 0xFFFF6B6B : AetherTheme.withAlpha(theme.accent, Math.round(0xCC * t)))
                    : 0;
            AetherUiRenderer.drawRoundedBox(g, ix, iy, lay.dockBtn, lay.dockBtn, 6,
                    AetherTheme.lerpColor(idleFill, hovFill, t), brd);
            int col = AetherTheme.lerpColor(0xFFCBD5E1, 0xFFFFFFFF, t);
            drawDockIcon(g, i, ix, iy, lay.dockBtn, col);
            if (i == 1 && hasCos) {
                AetherUiRenderer.drawCircle(g, ix + lay.dockBtn - 5, iy + 2, 4, theme.success);
            }
        }

        if (hoveredIdx >= 0) {
            int ix = lay.dockX + hoveredIdx * (lay.dockBtn + lay.dockGap) + lay.dockBtn / 2;
            String title = hoveredIdx == 7 ? (vi ? "Thoát game" : "Quit Game")
                    : (hoveredIdx == 6 ? "Mod Menu" : AetherI18n.tr(DOCK_KEYS[hoveredIdx]));
            int tw = f.width(title) + 18;
            int th = 22;
            int tx = Math.max(8, Math.min(lay.vw - tw - 8, ix - tw / 2));
            int ty = lay.topBarH + 6;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, th, 5, AetherTheme.withAlpha(theme.surface, 0xF0), theme.accent);
            g.text(f, title, tx + 9, AetherUiRenderer.centerTextY(f, ty, th), 0xFFF8FAFC, false);
        }
    }

    private void drawDockIcon(GuiGraphicsExtractor g, int idx, int x, int y, int s, int col) {
        if (idx == 0) {
            AetherUiRenderer.drawLogo(g, x + (s - 15) / 2, y + (s - 15) / 2, 15);
            return;
        }
        String iconId = switch (idx) {
            case 1 -> "ui_shirt";
            case 2 -> "ui_discover";
            case 3 -> "ui_grid";
            case 4 -> "ui_gear";
            case 5 -> "ui_lang";
            case 6 -> "ui_grid";
            default -> "ui_close";
        };
        int sz = idx == 7 ? 11 : 13;
        AetheriumIconAtlas.drawIcon(g, iconId, x + (s - sz) / 2, y + (s - sz) / 2, sz, col);
    }

    private void openModMenuOrFallback(boolean vi) {
        try {
            Class<?> cls = Class.forName("com.terraformersmc.modmenu.gui.ModsScreen");
            Screen modMenu = (Screen) cls.getConstructor(Screen.class).newInstance(this);
            minecraft.gui.setScreen(modMenu);
        } catch (Throwable ignored) {
            minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
            showToast(vi ? "Chưa cài Mod Menu · Mở Aetherium Mods" : "Mod Menu not installed · Opened Aetherium");
        }
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        Font f = uiFont();
        boolean vi = isVi(client);
        float uiScale = client.profiles().state().uiScale;
        TitleLayout lay = computeLayout(client, f, vi, uiScale);
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);

        if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT) {
            if (AetherUiRenderer.hit(mx, my, lay.wpX, lay.itemY, lay.wpW, lay.itemH)) {
                AetheriumWallpaperManager.openWallpapersFolder();
                showToast(AetherI18n.tr("title.toast.wp_folder"));
                return true;
            }
            return false;
        }
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;

        if (AetherUiRenderer.hit(mx, my, lay.wpX, lay.itemY, lay.wpW, lay.itemH)) {
            String nextId = AetheriumWallpaperManager.cycleNext(client.profiles().state().wallpaperId);
            client.profiles().state().wallpaperId = nextId;
            client.profiles().saveState();
            AetheriumWallpaperManager.WallpaperEntry entry = AetheriumWallpaperManager.findById(nextId);
            showToast(AetherI18n.tr("title.toast.wallpaper", entry.name(vi)));
            return true;
        }

        if (AetherUiRenderer.hit(mx, my, lay.accX, lay.itemY, lay.accW, lay.itemH)) {
            minecraft.gui.setScreen(new AetheriumXboxFriendsScreen(this));
            return true;
        }

        for (int i = 0; i < 8; i++) {
            int ix = lay.dockX + i * (lay.dockBtn + lay.dockGap);
            if (AetherUiRenderer.hit(mx, my, ix, lay.itemY, lay.dockBtn, lay.dockBtn)) {
                switch (i) {
                    case 0 -> minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
                    case 1 -> minecraft.gui.setScreen(new AetheriumLockerScreen(this));
                    case 2 -> minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
                    case 3 -> minecraft.gui.setScreen(new AetheriumHudEditorScreen(this));
                    case 4 -> minecraft.gui.setScreen(new OptionsScreen(this, minecraft.options));
                    case 5 -> minecraft.gui.setScreen(new LanguageSelectScreen(this, minecraft.options, minecraft.getLanguageManager()));
                    case 6 -> openModMenuOrFallback(vi);
                    default -> minecraft.stop();
                }
                return true;
            }
        }

        int halfW = (lay.btnW - 6) / 2;
        int y = lay.heroBtnY;
        if (AetherUiRenderer.hit(mx, my, lay.bx, y, lay.btnW, 32)) {
            minecraft.gui.setScreen(new SelectWorldScreen(this));
            return true;
        }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, lay.bx, y, lay.btnW, 32)) {
            minecraft.gui.setScreen(new JoinMultiplayerScreen(this));
            return true;
        }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, lay.bx, y, halfW, 32)) {
            minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, lay.bx + halfW + 6, y, lay.btnW - halfW - 6, 32)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }
        y += 38;
        if (AetherUiRenderer.hit(mx, my, lay.bx, y, lay.btnW, 30)) {
            minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
            return true;
        }
        return false;
    }
}
