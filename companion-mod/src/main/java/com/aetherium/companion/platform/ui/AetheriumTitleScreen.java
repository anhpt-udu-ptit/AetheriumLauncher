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
 * Razor-sharp Lunar-style home screen backed by the 8 HD 2000x1125 wallpapers,
 * GIF support, wallpaper-synced UI colors, custom fonts, and 145-language i18n.
 */
public final class AetheriumTitleScreen extends Screen {
    public static volatile boolean bypassTitleRedirectOnce = false;

    private static final String[] DOCK_KEYS = {
            "title.dock.settings", "title.dock.locker", "title.dock.discover",
            "title.dock.hud", "title.dock.options", "title.dock.language", "title.dock.vanilla"
    };

    private final float[] btnHover = new float[16];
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
        String code = client.profiles().state().languageOverride;
        if (code == null || code.isBlank()) {
            code = minecraft != null && minecraft.getLanguageManager() != null
                    ? minecraft.getLanguageManager().getSelected() : client.bridge().language;
        }
        return code != null && code.toLowerCase(Locale.ROOT).startsWith("vi");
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
        if (client == null) return;
        var st = client.profiles().state();
        if (st.enableBlur && st.blurTitleWallpaper) {
            try { g.blurBeforeThisStratum(); } catch (IllegalStateException ignored) {}
        }
        int dimA = AetheriumWallpaperManager.getEffectiveDimAlpha(st.wallpaperId, st.wallpaperDim);
        if (dimA > 0) {
            g.fill(0, 0, this.width, this.height, (dimA << 24) | 0x06080E);
        }
        g.fill(0, 0, this.width, 50, 0x2405070C);
        g.fill(0, this.height - 64, this.width, this.height, 0x3205070C);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        Font f = uiFont();
        boolean vi = isVi(client);
        boolean animOn = client.profiles().state().enableAnimations;

        long nowNs = System.nanoTime();
        float dtSec = lastNs == 0L ? 0.016f : Math.min(0.05f, (nowNs - lastNs) / 1_000_000_000f);
        lastNs = nowNs;

        // TOP-LEFT: Player Account Bar (sharp square avatar & 1px border)
        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = f.width(username) + 42;
        int accX = 14, accY = 12, accH = 26;
        float accHov = stepHover(0, AetherUiRenderer.hit(mouseX, mouseY, accX, accY, accW, accH), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, accX, accY, accW, accH,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xD8), theme.hover, accHov),
                AetherTheme.lerpColor(theme.border, theme.accent, accHov));
        PlayerSkinHelper.drawPlayerHead(g, minecraft, accX + 4, accY + 4, 18);
        g.text(f, username, accX + 27, AetherUiRenderer.centerTextY(f, accY, accH), 0xFFF8FAFC, false);
        AetherUiRenderer.drawSharpBox(g, accX + accW - 10, accY + (accH - 5) / 2, 5, 5, theme.success, 0);

        // TOP-RIGHT: Wallpaper | Settings | Quit
        int rx = this.width - 14 - 24;
        float qHov = stepHover(1, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, 24, 24), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, rx, 12, 24, 24,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xD8), 0xEEEF4444, qHov),
                qHov > 0.2f ? 0xFFFF6B6B : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_close", rx + 7, 19, 10, qHov > 0.2f ? 0xFFFFFFFF : 0xFFCBD5E1);

        rx -= 29;
        float gearHov = stepHover(2, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, 24, 24), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, rx, 12, 24, 24,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xD8), theme.hover, gearHov),
                AetherTheme.lerpColor(theme.border, theme.accent, gearHov));
        AetheriumIconAtlas.drawIcon(g, "ui_gear", rx + 6, 18, 12, gearHov > 0.2f ? theme.accent : 0xFFE2E8F0);

        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi) + (curWp.animated() ? " · GIF" : "");
        if (f.width(wpLabel) > 120) wpLabel = f.plainSubstrByWidth(wpLabel, 114) + "…";
        int wpW = 24 + f.width(wpLabel) + 10;
        rx -= (wpW + 6);
        float wpHov = stepHover(3, AetherUiRenderer.hit(mouseX, mouseY, rx, 12, wpW, 24), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, rx, 12, wpW, 24,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xD8), theme.hover, wpHov),
                AetherTheme.lerpColor(theme.border, theme.accent, wpHov));
        AetheriumIconAtlas.drawIcon(g, "ui_image", rx + 7, 18, 12, wpHov > 0.2f ? theme.accent : 0xFFE2E8F0);
        g.text(f, wpLabel, rx + 24, AetherUiRenderer.centerTextY(f, 12, 24),
                wpHov > 0.2f ? 0xFFFFFFFF : 0xFFE2E8F0, false);

        // CENTER HERO STACK
        int cx = this.width / 2;
        int cy = this.height / 2;
        int btnW = 232;
        int bx = cx - btnW / 2;

        AetherUiRenderer.drawGlow(g, cx - 64, cy - 144, 128, 128, AetherTheme.withAlpha(theme.accent, 0x2E));
        AetherUiRenderer.drawLogo(g, cx - 30, cy - 114, 60);

        int y = cy - 34;
        float hSp = stepHover(4, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 28), dtSec, animOn);
        drawHeroButton(g, f, theme, bx, y, btnW, 28, AetherI18n.tr("title.singleplayer"),
                AetherTheme.withAlpha(theme.surface, 0xDC), theme.borderStrong, 0xFFF8FAFC, "ui_person", hSp);

        y += 33;
        float hMp = stepHover(5, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 28), dtSec, animOn);
        drawHeroButton(g, f, theme, bx, y, btnW, 28, AetherI18n.tr("title.multiplayer"),
                AetherTheme.withAlpha(theme.surface, 0xDC), theme.borderStrong, 0xFFF8FAFC, "ui_users", hMp);

        y += 33;
        int halfW = (btnW - 6) / 2;
        float hDisc = stepHover(6, AetherUiRenderer.hit(mouseX, mouseY, bx, y, halfW, 28), dtSec, animOn);
        drawDiscoverSplitButton(g, f, theme, bx, y, halfW, 28,
                AetherI18n.tr("title.discover"),
                String.valueOf(ServerDiscoverCatalog.ALL_SERVERS.size()), hDisc);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        float hLock = stepHover(7, AetherUiRenderer.hit(mouseX, mouseY, bx + halfW + 6, y, btnW - halfW - 6, 28), dtSec, animOn);
        drawHeroButton(g, f, theme, bx + halfW + 6, y, btnW - halfW - 6, 28,
                AetherI18n.tr("title.locker"),
                0xDC082218, AetherTheme.withAlpha(theme.success, 0x99),
                hasCos ? 0xFF86EFAC : 0xFFE2E8F0, "ui_shirt", hLock);

        y += 33;
        float hOpt = stepHover(8, AetherUiRenderer.hit(mouseX, mouseY, bx, y, btnW, 25), dtSec, animOn);
        drawHeroButton(g, f, theme, bx, y, btnW, 25, AetherI18n.tr("title.options"),
                AetherTheme.withAlpha(theme.surface, 0xCC), AetherTheme.withAlpha(theme.accent, 0x88),
                theme.accent, "ui_sliders", hOpt);

        drawBottomDock(g, f, client, theme, mouseX, mouseY, dtSec, animOn);

        // FOOTER
        g.text(f, "Aetherium Client 26.3", 14, this.height - 15, 0xB8CBD5E1, true);
        String disc = "Not affiliated with Mojang or Microsoft.";
        g.text(f, disc, this.width - f.width(disc) - 14, this.height - 15, 0xA8CBD5E1, true);

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = f.width(statusToast) + 22;
            int tx = cx - tw / 2;
            int ty = 46;
            AetherUiRenderer.drawSharpBox(g, tx, ty, tw, 22, AetherTheme.withAlpha(theme.surface, 0xEE), theme.accent);
            g.text(f, statusToast, tx + 11, AetherUiRenderer.centerTextY(f, ty, 22), theme.accent, false);
        }
    }

    private void drawHeroButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                String label, int bg, int border, int fg, String iconId, float hovT) {
        int fill = AetherTheme.lerpColor(bg, AetherTheme.lerpColor(bg, 0xFFFFFFFF, 0.14f), hovT);
        int brd = AetherTheme.lerpColor(border, theme.accent, hovT);
        AetherUiRenderer.drawSharpBox(g, x, y, w, h, fill, brd);
        AetherUiRenderer.drawCenteredIconLabel(g, f, iconId, 11, 5, label, x, y, w, h, fg, fg);
    }

    private void drawDiscoverSplitButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                         String label, String countBadge, float hovT) {
        int bg = AetherTheme.withAlpha(theme.surface, 0xDC);
        int fill = AetherTheme.lerpColor(bg, theme.hover, hovT);
        int brd = AetherTheme.lerpColor(theme.borderStrong, theme.accent, hovT);
        AetherUiRenderer.drawSharpBox(g, x, y, w, h, fill, brd);

        int iconSize = 11;
        int badgeW = f.width(countBadge) + 8;
        int totalW = iconSize + 5 + f.width(label) + 5 + badgeW;
        int sx = x + (w - totalW) / 2;
        AetheriumIconAtlas.drawIcon(g, "ui_discover", sx, y + (h - iconSize) / 2, iconSize, 0xFFF8FAFC);
        sx += iconSize + 5;
        g.text(f, label, sx, AetherUiRenderer.centerTextY(f, y, h), 0xFFF8FAFC, false);
        sx += f.width(label) + 5;
        int by = y + (h - 14) / 2;
        AetherUiRenderer.drawSharpBox(g, sx, by, badgeW, 14, AetherTheme.withAlpha(theme.accent, 0x33), AetherTheme.withAlpha(theme.accent, 0x66));
        g.text(f, countBadge, sx + 4, AetherUiRenderer.centerTextY(f, by, 14), 0xFFFFFFFF, false);
    }

    private void drawBottomDock(GuiGraphicsExtractor g, Font f, AetheriumCompanionClient client, AetherTheme theme,
                                int mx, int my, float dtSec, boolean animOn) {
        int count = 7, btn = 28, gap = 4;
        int dockW = count * btn + (count - 1) * gap + 10;
        int dockH = 38;
        int dx = (this.width - dockW) / 2;
        int dy = this.height - 54;
        AetherUiRenderer.drawSharpBox(g, dx, dy, dockW, dockH, AetherTheme.withAlpha(theme.surface, 0xD8), theme.borderStrong);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        int hoveredIdx = -1;
        for (int i = 0; i < count; i++) {
            int ix = dx + 5 + i * (btn + gap);
            int iy = dy + 5;
            boolean hov = AetherUiRenderer.hit(mx, my, ix, iy, btn, btn);
            float t = stepHover(9 + i, hov, dtSec, animOn);
            if (hov) hoveredIdx = i;
            AetherUiRenderer.drawSharpBox(g, ix, iy, btn, btn,
                    AetherTheme.lerpColor(0x18FFFFFF, 0x36FFFFFF, t),
                    t > 0.1f ? AetherTheme.withAlpha(theme.accent, Math.round(0xCC * t)) : 0x18FFFFFF);
            int col = AetherTheme.lerpColor(0xFFCBD5E1, 0xFFFFFFFF, t);
            drawDockIcon(g, i, ix, iy, btn, col);
            if (i == 1 && hasCos) {
                AetherUiRenderer.drawSharpBox(g, ix + btn - 6, iy + 2, 4, 4, theme.success, 0);
            }
        }

        if (hoveredIdx >= 0) {
            int ix = dx + 5 + hoveredIdx * (btn + gap) + btn / 2;
            String title = AetherI18n.tr(DOCK_KEYS[hoveredIdx]);
            String sub = "Aetherium";
            int tw = Math.max(f.width(title), f.width(sub) + 12) + 18;
            int th = 30;
            int tx = Math.max(8, Math.min(this.width - tw - 8, ix - tw / 2));
            int ty = dy - th - 6;
            AetherUiRenderer.drawSharpBox(g, tx, ty, tw, th, AetherTheme.withAlpha(theme.surface, 0xF0), theme.accent);
            g.text(f, title, tx + 9, ty + 6, 0xFFF8FAFC, false);
            AetherUiRenderer.drawLogo(g, tx + 9, ty + 18, 8);
            g.text(f, sub, tx + 20, ty + 18, theme.textMuted, false);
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
        AetheriumIconAtlas.drawIcon(g, iconId, x + (s - 14) / 2, y + (s - 14) / 2, 14, col);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        Font f = uiFont();
        double mx = event.x(), my = event.y();
        boolean vi = isVi(client);

        int rx = this.width - 14 - 24 - 29;
        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi) + (curWp.animated() ? " · GIF" : "");
        if (f.width(wpLabel) > 120) wpLabel = f.plainSubstrByWidth(wpLabel, 114) + "…";
        int wpW = 24 + f.width(wpLabel) + 10;
        int wpX = rx - (wpW + 6);

        if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT) {
            if (AetherUiRenderer.hit(mx, my, wpX, 12, wpW, 24)) {
                AetheriumWallpaperManager.openWallpapersFolder();
                showToast(AetherI18n.tr("title.toast.wp_folder"));
                return true;
            }
            return false;
        }
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;

        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = f.width(username) + 42;
        if (AetherUiRenderer.hit(mx, my, 14, 12, accW, 26)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }

        if (AetherUiRenderer.hit(mx, my, this.width - 14 - 24, 12, 24, 24)) {
            minecraft.stop();
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, this.width - 14 - 24 - 29, 12, 24, 24)) {
            minecraft.gui.setScreen(AetheriumDashboardScreen.openSettings(this));
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, wpX, 12, wpW, 24)) {
            String nextId = AetheriumWallpaperManager.cycleNext(client.profiles().state().wallpaperId);
            client.profiles().state().wallpaperId = nextId;
            client.profiles().saveState();
            AetheriumWallpaperManager.WallpaperEntry entry = AetheriumWallpaperManager.findById(nextId);
            showToast(AetherI18n.tr("title.toast.wallpaper", entry.name(vi)));
            return true;
        }

        int cx = this.width / 2;
        int cy = this.height / 2;
        int btnW = 232;
        int bx = cx - btnW / 2;
        int halfW = (btnW - 6) / 2;

        int y = cy - 34;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 28)) {
            minecraft.gui.setScreen(new SelectWorldScreen(this));
            return true;
        }
        y += 33;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 28)) {
            minecraft.gui.setScreen(new JoinMultiplayerScreen(this));
            return true;
        }
        y += 33;
        if (AetherUiRenderer.hit(mx, my, bx, y, halfW, 28)) {
            minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
            return true;
        }
        if (AetherUiRenderer.hit(mx, my, bx + halfW + 6, y, btnW - halfW - 6, 28)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }
        y += 33;
        if (AetherUiRenderer.hit(mx, my, bx, y, btnW, 25)) {
            minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
            return true;
        }

        int count = 7, btn = 28, gap = 4;
        int dockW = count * btn + (count - 1) * gap + 10;
        int dx = (this.width - dockW) / 2;
        int dy = this.height - 54;
        for (int i = 0; i < count; i++) {
            int ix = dx + 5 + i * (btn + gap);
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
                        bypassTitleRedirectOnce = true;
                        minecraft.gui.setScreen(new TitleScreen());
                    }
                }
                return true;
            }
        }
        return false;
    }
}
