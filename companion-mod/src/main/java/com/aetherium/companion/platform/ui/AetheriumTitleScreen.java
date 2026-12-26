package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.servers.ServerDiscoverCatalog;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.cosmetics.PlayerSkinHelper;
import com.aetherium.companion.platform.mixin.TitleScreenMixin;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumIconAtlas;
import com.aetherium.companion.platform.render.AetheriumWallpaperManager;
import com.mojang.blaze3d.platform.InputConstants;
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
 * Lunar-Client-grade home screen backed by real HD bundled artworks & animated GIF wallpapers.
 */
public final class AetheriumTitleScreen extends Screen {
    private static final String[] DOCK_LABELS = {
            "Aetherium Settings", "Locker", "Discover Servers", "HUD Layout", "Options", "Language", "Vanilla Menu"
    };
    private static final String[] DOCK_LABELS_VI = {
            "Cài Đặt Aetherium", "Tủ Đồ Cosmetic", "Khám Phá Server", "Bố Cục HUD", "Tùy Chọn Game", "Ngôn Ngữ", "Menu Gốc"
    };

    private final float[] btnHover = new float[16];
    private long lastNs = 0L;
    private String statusToast = "";
    private long toastExpireMs = 0L;

    public AetheriumTitleScreen() {
        super(Component.literal("Aetherium Title Screen"));
    }

    private boolean isVi(AetheriumCompanionClient client) {
        String lang = client.profiles().state().languageOverride;
        if (lang == null || lang.isBlank()) lang = client.bridge().language;
        return lang == null || lang.toLowerCase(Locale.ROOT).startsWith("vi");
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

    @Override
    public boolean isPauseScreen() { return false; }

    @Override
    public boolean shouldCloseOnEsc() { return false; }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        this.extractPanorama(g, delta);
        if (client != null && client.profiles().state().enableBlur && client.profiles().state().blurTitleWallpaper) {
            try { g.blurBeforeThisStratum(); } catch (IllegalStateException ignored) {}
        }
        // Subtle cinematic scrim & top/bottom framing so logo & crisp white text pop over any image/GIF
        g.fill(0, 0, this.width, this.height, 0x3407090F);
        g.fill(0, 0, this.width, 54, 0x2605070C);
        g.fill(0, this.height - 68, this.width, this.height, 0x3605070C);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        boolean vi = isVi(client);
        boolean animOn = client.profiles().state().enableAnimations;

        long nowNs = System.nanoTime();
        float dtSec = lastNs == 0L ? 0.016f : Math.min(0.05f, (nowNs - lastNs) / 1_000_000_000f);
        lastNs = nowNs;

        // TOP-LEFT: Player Account Pill (click opens Locker)
        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = font.width(username) + 40;
        int accX = 14, accY = 12, accH = 26;
        float accHov = stepHover(0, AetherUiRenderer.hit(mouseX, mouseY, accX, accY, accW, accH), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, accX, accY, accW, accH, 13,
                AetherTheme.lerpColor(0xCC0D1017, 0xE6181F2E, accHov),
                AetherTheme.lerpColor(0x28FFFFFF, AetherTheme.withAlpha(theme.accent, 0xBB), accHov));
        PlayerSkinHelper.drawPlayerHead(g, minecraft, accX + 4, accY + 4, 18);
        g.text(font, username, accX + 27, AetherUiRenderer.centerTextY(accY, accH), 0xFFF8FAFC, false);
        AetherUiRenderer.drawCircle(g, accX + accW - 11, accY + (accH - 5) / 2, 5, theme.success);

        // TOP-RIGHT: Wallpaper Pill | Settings Gear | Quit X
        int rx = this.width - 14;
        rx -= 24;
        float qHov = stepHover(1, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, 24, 24), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, rx, 12, 24, 24, 12,
                AetherTheme.lerpColor(0xCC0D1017, 0xEEEF4444, qHov),
                qHov > 0.2f ? 0 : 0x28FFFFFF);
        AetheriumIconAtlas.drawIcon(g, "ui_close", rx + 7, 19, 10, qHov > 0.2f ? 0xFFFFFFFF : 0xFFCBD5E1);

        rx -= 30;
        float gearHov = stepHover(2, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, 24, 24), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, rx, 12, 24, 24, 12,
                AetherTheme.lerpColor(0xCC0D1017, 0xE61B2333, gearHov),
                AetherTheme.lerpColor(0x28FFFFFF, AetherTheme.withAlpha(theme.accent, 0xBB), gearHov));
        AetheriumIconAtlas.drawIcon(g, "ui_gear", rx + 6, 18, 12, gearHov > 0.2f ? theme.accent : 0xFFE2E8F0);

        // Compact Wallpaper Pill (LMB: cycle, RMB: open wallpapers folder)
        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi);
        if (curWp.animated()) wpLabel += " · GIF";
        if (font.width(wpLabel) > 108) wpLabel = font.plainSubstrByWidth(wpLabel, 104) + "…";
        int wpW = 24 + font.width(wpLabel) + 10;
        rx -= (wpW + 6);
        float wpHov = stepHover(3, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, wpW, 24), dtSec, animOn);
        AetherUiRenderer.drawRoundedBox(g, rx, 12, wpW, 24, 12,
                AetherTheme.lerpColor(0xCC0D1017, 0xE61B2333, wpHov),
                AetherTheme.lerpColor(0x28FFFFFF, AetherTheme.withAlpha(theme.accent, 0xBB), wpHov));
        AetheriumIconAtlas.drawIcon(g, "ui_palette", rx + 8, 18, 12, wpHov > 0.2f ? theme.accent : 0xFFE2E8F0);
        g.text(font, wpLabel, rx + 24, AetherUiRenderer.centerTextY(12, 24),
                wpHov > 0.2f ? 0xFFFFFFFF : 0xFFCBD5E1, false);

        // CENTER HERO STACK (exact Lunar Client proportions)
        int cx = this.width / 2;
        int cy = this.height / 2;
        int btnW = 228;
        int bx = cx - btnW / 2;

        // Ambient glow + crisp Aetherium Launcher Logo
        AetherUiRenderer.drawGlow(g, cx - 64, cy - 144, 128, 128, AetherTheme.withAlpha(theme.accent, 0x36));
        AetherUiRenderer.drawLogo(g, cx - 30, cy - 114, 60);

        // Singleplayer
        int y = cy - 34;
        float hSp = stepHover(4, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 28), dtSec, animOn);
        drawHeroButton(g, theme, bx, y, btnW, 28, vi ? "Chơi đơn" : "Singleplayer",
                0xD60E1118, 0x32FFFFFF, 0xFFF8FAFC, "ui_person", hSp);

        // Multiplayer
        y += 34;
        float hMp = stepHover(5, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 28), dtSec, animOn);
        drawHeroButton(g, theme, bx, y, btnW, 28, vi ? "Chơi mạng" : "Multiplayer",
                0xD60E1118, 0x32FFFFFF, 0xFFF8FAFC, "ui_users", hMp);

        // Split row: Discover [41] | Locker
        y += 34;
        int halfW = (btnW - 6) / 2;
        float hDisc = stepHover(6, AetherUiRenderer.hit(mouseX, mouseY, bx, y, halfW, 28), dtSec, animOn);
        drawDiscoverSplitButton(g, theme, bx, y, halfW, 28,
                vi ? "Khám phá" : "Discover",
                String.valueOf(ServerDiscoverCatalog.ALL_SERVERS.size()), hDisc);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        float hLock = stepHover(7, AetherUiRenderer.hit(mouseX, mouseY, bx + halfW + 6, y, btnW - halfW - 6, 28), dtSec, animOn);
        drawHeroButton(g, theme, bx + halfW + 6, y, btnW - halfW - 6, 28,
                vi ? "Tủ đồ" : "Locker",
                0xDC082218, AetherTheme.withAlpha(theme.success, 0x8A),
                hasCos ? 0xFF86EFAC : 0xFFE2E8F0, "ui_shirt", hLock);

        // Aetherium Options bar
        y += 34;
        float hOpt = stepHover(8, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 25), dtSec, animOn);
        drawHeroButton(g, theme, bx, y, btnW, 25, vi ? "Tùy chọn Aetherium" : "Aetherium Options",
                AetherTheme.withAlpha(theme.surface, 0xB8), AetherTheme.withAlpha(theme.accent, 0x70),
                theme.accent, "ui_sliders", hOpt);

        // BOTTOM-CENTER FLOATING ICON DOCK
        drawBottomDock(g, client, theme, vi, mouseX, mouseY, dtSec, animOn);

        // FOOTER
        g.text(font, "Aetherium Client 26.3", 14, this.height - 15, 0xAACBD5E1, true);
        String disc = "Not affiliated with Mojang or Microsoft.";
        g.text(font, disc, this.width - font.width(disc) - 14, this.height - 15, 0x99CBD5E1, true);

        // Toast
        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = font.width(statusToast) + 22;
            int tx = cx - tw / 2;
            int ty = 46;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 22, 11, 0xE60D1017, AetherTheme.withAlpha(theme.accent, 0xCC));
            g.text(font, statusToast, tx + 11, AetherUiRenderer.centerTextY(ty, 22), theme.accent, false);
        }
    }

    private void drawHeroButton(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h,
                                String label, int bg, int border, int fg, String iconId, float hovT) {
        int fill = AetherTheme.lerpColor(bg, AetherTheme.lerpColor(bg, 0xFFFFFFFF, 0.14f), hovT);
        int brd = AetherTheme.lerpColor(border, AetherTheme.withAlpha(theme.accent, 0xDD), hovT);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, h, 7, fill, brd);
        AetherUiRenderer.drawCenteredIconLabel(g, font, iconId, 11, 5, label, x, y, w, h, fg, fg);
    }

    private void drawDiscoverSplitButton(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h,
                                         String label, String countBadge, float hovT) {
        int bg = 0xD60E1118;
        int fill = AetherTheme.lerpColor(bg, 0xE81C2434, hovT);
        int brd = AetherTheme.lerpColor(0x32FFFFFF, AetherTheme.withAlpha(theme.accent, 0xDD), hovT);
        AetherUiRenderer.drawRoundedBox(g, x, y, w, h, 7, fill, brd);

        int iconSize = 11;
        int badgeW = font.width(countBadge) + 8;
        int totalW = iconSize + 5 + font.width(label) + 5 + badgeW;
        int sx = x + (w - totalW) / 2;
        AetheriumIconAtlas.drawIcon(g, "ui_discover", sx, y + (h - iconSize) / 2, iconSize, 0xFFF8FAFC);
        sx += iconSize + 5;
        g.text(font, label, sx, AetherUiRenderer.centerTextY(y, h), 0xFFF8FAFC, false);
        sx += font.width(label) + 5;
        int by = y + (h - 14) / 2;
        AetherUiRenderer.drawRoundedBox(g, sx, by, badgeW, 14, 7, 0x28FFFFFF, 0);
        g.text(font, countBadge, sx + 4, AetherUiRenderer.centerTextY(by, 14), 0xFFE2E8F0, false);
    }

    private void drawBottomDock(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme,
                                boolean vi, int mx, int my, float dtSec, boolean animOn) {
        int count = 7, btn = 28, gap = 5;
        int dockW = count * btn + (count - 1) * gap + 12;
        int dockH = 38;
        int dx = (this.width - dockW) / 2;
        int dy = this.height - 54;
        AetherUiRenderer.drawRoundedBox(g, dx, dy, dockW, dockH, 10, 0xCC0C0F16, 0x28FFFFFF);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        int hoveredIdx = -1;
        for (int i = 0; i < count; i++) {
            int ix = dx + 6 + i * (btn + gap);
            int iy = dy + 5;
            boolean hov = AetherUiRenderer.hit(mx, my, ix, iy, btn, btn);
            float t = stepHover(9 + i, hov, dtSec, animOn);
            if (hov) hoveredIdx = i;
            AetherUiRenderer.drawRoundedBox(g, ix, iy, btn, btn, 7,
                    AetherTheme.lerpColor(0x16FFFFFF, 0x36FFFFFF, t),
                    t > 0.1f ? AetherTheme.withAlpha(0xFFFFFFFF, Math.round(0x55 * t)) : 0);
            int col = AetherTheme.lerpColor(0xFFCBD5E1, 0xFFFFFFFF, t);
            drawDockIcon(g, i, ix, iy, btn, col);
            if (i == 1 && hasCos) {
                AetherUiRenderer.drawCircle(g, ix + btn - 6, iy + 2, 6, theme.success);
            }
        }

        if (hoveredIdx >= 0) {
            int ix = dx + 6 + hoveredIdx * (btn + gap) + btn / 2;
            String title = vi ? DOCK_LABELS_VI[hoveredIdx] : DOCK_LABELS[hoveredIdx];
            String sub = "Aetherium";
            int tw = Math.max(font.width(title), font.width(sub) + 12) + 18;
            int th = 30;
            int tx = Math.max(8, Math.min(this.width - tw - 8, ix - tw / 2));
            int ty = dy - th - 6;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, th, 7, 0xEE0D1017, 0x36FFFFFF);
            g.text(font, title, tx + 9, ty + 6, 0xFFF8FAFC, false);
            AetherUiRenderer.drawLogo(g, tx + 9, ty + 18, 8);
            g.text(font, sub, tx + 20, ty + 18, 0xFF94A3B8, false);
        }
    }

    private void drawDockIcon(GuiGraphicsExtractor g, int idx, int x, int y, int s, int col) {
        if (idx == 0) {
            AetherUiRenderer.drawLogo(g, x + (s - 16) / 2, y + (s - 16) / 2, 16);
            return;
        }
        String iconId = switch (idx) {
            case 1 -> "ui_shirt";
            case 2 -> "ui_discover";
            case 3 -> "ui_grid";
            case 4 -> "ui_gear";
            case 5 -> "ui_lang";
            default -> "ui_exit";
        };
        int iconSize = 14;
        AetheriumIconAtlas.drawIcon(g, iconId, x + (s - iconSize) / 2, y + (s - iconSize) / 2, iconSize, col);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        double mx = event.x(), my = event.y();
        boolean vi = isVi(client);

        // Compute top-right wallpaper pill bounds for LMB cycle / RMB open folder
        int rx = this.width - 14 - 24 - 30;
        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi) + (curWp.animated() ? " · GIF" : "");
        if (font.width(wpLabel) > 108) wpLabel = font.plainSubstrByWidth(wpLabel, 104) + "…";
        int wpW = 24 + font.width(wpLabel) + 10;
        int wpX = rx - (wpW + 6);

        if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT) {
            if (AetherUiRenderer.hit(mx, my, wpX, 12, wpW, 24)) {
                AetheriumWallpaperManager.openWallpapersFolder();
                showToast(vi ? "Đã mở config/aetherium/wallpapers (PNG/JPG/GIF)" : "Opened wallpapers folder (PNG/JPG/GIF)");
                return true;
            }
            return false;
        }
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;

        // Top-left account pill -> Locker
        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = font.width(username) + 40;
        if (AetherUiRenderer.hit(mx, my, 14, 12, accW, 26)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }

        // Top-right Quit, Settings, Wallpaper
        if (AetherUiRenderer.hit(mx, my, this.width - 14 - 24, 12, 24, 24)) {
            minecraft.stop();
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, this.width - 14 - 24 - 30, 12, 24, 24)) {
            minecraft.gui.setScreen(AetheriumDashboardScreen.openSettings(this));
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, wpX, 12, wpW, 24)) {
            String nextId = AetheriumWallpaperManager.cycleNext(client.profiles().state().wallpaperId);
            client.profiles().state().wallpaperId = nextId;
            client.profiles().saveState();
            AetheriumWallpaperManager.WallpaperEntry entry = AetheriumWallpaperManager.findById(nextId);
            showToast((vi ? "Nền: " : "Wallpaper: ") + entry.name(vi));
            return true;
        }

        // Center Hero Stack
        int cx = this.width / 2;
        int cy = this.height / 2;
        int btnW = 228;
        int bx = cx - btnW / 2;
        int halfW = (btnW - 6) / 2;

        int y = cy - 34;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 28)) {
            minecraft.gui.setScreen(new SelectWorldScreen(this));
            return true;
        }
        y += 34;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 28)) {
            minecraft.gui.setScreen(new JoinMultiplayerScreen(this));
            return true;
        }
        y += 34;
        if (AetherUiRenderer.hit(mx, my, bx, y, halfW, 28)) {
            minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, bx + halfW + 6, y, btnW - halfW - 6, 28)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }
        y += 34;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 25)) {
            minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
            return true;
        }

        // Bottom Dock
        int count = 7, btn = 28, gap = 5;
        int dockW = count * btn + (count - 1) * gap + 12;
        int dx = (this.width - dockW) / 2;
        int dy = this.height - 54;
        for (int i = 0; i < count; i++) {
            int ix = dx + 6 + i * (btn + gap);
            int iy = dy + 5;
            if (AetherUiRenderer.hit(mx, my, ix, iy, btn, btn)) {
                switch (i) {
                    case 0 -> minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
                    case 1 -> minecraft.gui.setScreen(new AetheriumLockerScreen(this));
                    case 2 -> minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
                    case 3 -> minecraft.gui.setScreen(new AetheriumHudEditorScreen(this));
                    case 4 -> minecraft.gui.setScreen(new OptionsScreen(this, minecraft.options));
                    case 5 -> minecraft.gui.setScreen(new LanguageSelectScreen(this, minecraft.options, minecraft.getLanguageManager()));
                    default -> {
                        // Temporary visit to Vanilla TitleScreen without permanently disabling customTitleScreen
                        TitleScreenMixin.bypassOnce = true;
                        minecraft.gui.setScreen(new TitleScreen());
                    }
                }
                return true;
            }
        }
        return false;
    }
}
