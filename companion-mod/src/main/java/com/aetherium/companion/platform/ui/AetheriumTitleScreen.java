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
 * Balanced centered home screen anchored to scaled virtual viewport (vw, vh):
 * - Center dual block (equal height 221px, top/bottom aligned, close together):
 *   Left borderless hero stack + Right 8-icon vertical dock
 * - Top-right: borderless wallpaper switcher placed beside the borderless player account bar
 */
public final class AetheriumTitleScreen extends Screen {
    public static volatile boolean bypassTitleRedirectOnce = false;

    private static final String[] DOCK_KEYS = {
            "title.dock.settings", "title.dock.locker", "title.dock.discover",
            "title.dock.hud", "title.dock.options", "title.dock.language",
            "title.dock.vanilla", "common.quit"
    };

    private record TitleLayout(
            int vw, int vh,
            int bx, int btnW, int logoX, int logoY, int logoSize, int heroBtnY,
            int accX, int accY, int accW, int accH,
            int wpX, int wpY, int wpW, int wpH, String wpLabel,
            int colX, int colY, int colW, int colH, int dockBtn, int dockGap, int dockPad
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

    private TitleLayout computeLayout(AetheriumCompanionClient client, Font f, boolean vi, float uiScale) {
        int vw = AetherUiRenderer.scaledWidth(this.width, uiScale);
        int vh = AetherUiRenderer.scaledHeight(this.height, uiScale);

        // Right vertical dock: 8 * 24 + 7 * 3 + 4 * 2 = 221px height, 32px width
        int count = 8, dockBtn = 24, dockGap = 3, dockPad = 4;
        int colW = dockBtn + dockPad * 2;
        int colH = count * dockBtn + (count - 1) * dockGap + dockPad * 2; // 221px

        // Left hero stack: exact matching height = 56 + 18 + (32 + 6 + 32 + 6 + 32 + 6 + 33) = 221px
        int btnW = Math.max(224, Math.min(252, vw - 90));
        int logoSize = 56;
        int logoGap = 18;
        int pairGap = 22;
        int groupW = btnW + pairGap + colW;
        int bx = Math.max(16, (vw - groupW) / 2);
        int colX = bx + btnW + pairGap;
        int groupY = Math.max(54, (vh - colH) / 2);
        int logoX = bx + (btnW - logoSize) / 2;
        int logoY = groupY;
        int heroBtnY = groupY + logoSize + logoGap;
        int colY = groupY;

        // Top-right profile bar (borderless)
        int rightMargin = 18;
        String username = minecraft != null && minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        int accW = f.width(username) + 42;
        int accH = 26;
        int accX = vw - rightMargin - accW;
        int accY = 16;

        // Wallpaper switcher placed directly to the left of the account bar (borderless)
        AetheriumWallpaperManager.WallpaperEntry curWp = AetheriumWallpaperManager.findById(client.profiles().state().wallpaperId);
        String wpLabel = curWp.name(vi) + (curWp.animated() ? " · GIF" : "");
        if (f.width(wpLabel) > 130) wpLabel = f.plainSubstrByWidth(wpLabel, 124) + "…";
        int wpW = 24 + f.width(wpLabel) + 10;
        int wpH = 26;
        int wpX = Math.max(14, accX - 8 - wpW);
        int wpY = 16;

        return new TitleLayout(vw, vh, bx, btnW, logoX, logoY, logoSize, heroBtnY,
                accX, accY, accW, accH, wpX, wpY, wpW, wpH, wpLabel,
                colX, colY, colW, colH, dockBtn, dockGap, dockPad);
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
        g.fill(0, 0, this.width, 46, 0x2005070C);
        g.fill(0, this.height - 32, this.width, this.height, 0x2805070C);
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

        // TOP-RIGHT: Wallpaper switcher beside Player Account Bar (both borderless)
        float wpHov = stepHover(15, AetherUiRenderer.hit(smx, smy, lay.wpX, lay.wpY, lay.wpW, lay.wpH), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, lay.wpX, lay.wpY, lay.wpW, lay.wpH,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xB8), theme.hover, wpHov), 0);
        AetheriumIconAtlas.drawIcon(g, "ui_image", lay.wpX + 7, lay.wpY + 7, 12, wpHov > 0.2f ? theme.accent : 0xFFE2E8F0);
        g.text(f, lay.wpLabel, lay.wpX + 24, AetherUiRenderer.centerTextY(f, lay.wpY, lay.wpH),
                wpHov > 0.2f ? 0xFFFFFFFF : 0xFFE2E8F0, false);

        String username = minecraft.getUser() != null ? minecraft.getUser().getName() : "Player";
        float accHov = stepHover(0, AetherUiRenderer.hit(smx, smy, lay.accX, lay.accY, lay.accW, lay.accH), dtSec, animOn);
        AetherUiRenderer.drawSharpBox(g, lay.accX, lay.accY, lay.accW, lay.accH,
                AetherTheme.lerpColor(AetherTheme.withAlpha(theme.surface, 0xB8), theme.hover, accHov), 0);
        PlayerSkinHelper.drawPlayerHead(g, minecraft, lay.accX + 4, lay.accY + 4, 18);
        g.text(f, username, lay.accX + 27, AetherUiRenderer.centerTextY(f, lay.accY, lay.accH), 0xFFF8FAFC, false);
        AetherUiRenderer.drawSharpBox(g, lay.accX + lay.accW - 10, lay.accY + (lay.accH - 5) / 2, 5, 5, theme.success, 0);

        // CENTER DUAL BLOCK: Left borderless hero stack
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
        float hOpt = stepHover(5, AetherUiRenderer.hit(smx, smy, lay.bx, y, lay.btnW, 33), dtSec, animOn);
        drawHeroButton(g, f, theme, lay.bx, y, lay.btnW, 33, AetherI18n.tr("title.options"),
                AetherTheme.withAlpha(theme.surface, 0xB8),
                theme.accent, "ui_sliders", hOpt);

        // CENTER DUAL BLOCK: Right 8-icon vertical dock (exact same top & bottom as hero stack!)
        drawRightVerticalDock(g, f, client, theme, vi, smx, smy, lay, dtSec, animOn);

        // FOOTER (anchored to virtual viewport)
        g.text(f, "Aetherium Client 26.3", 14, lay.vh - 14, 0xB8CBD5E1, true);
        String disc = "Not affiliated with Mojang or Microsoft.";
        g.text(f, disc, lay.vw - f.width(disc) - 14, lay.vh - 14, 0xA8CBD5E1, true);

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = f.width(statusToast) + 22;
            int tx = (lay.vw - tw) / 2;
            int ty = 16;
            AetherUiRenderer.drawSharpBox(g, tx, ty, tw, 22, AetherTheme.withAlpha(theme.surface, 0xEE), theme.accent);
            g.text(f, statusToast, tx + 11, AetherUiRenderer.centerTextY(f, ty, 22), theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private void drawHeroButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                String label, int bg, int fg, String iconId, float hovT) {
        int fill = AetherTheme.lerpColor(bg, AetherTheme.lerpColor(bg, 0xFFFFFFFF, 0.16f), hovT);
        AetherUiRenderer.drawSharpBox(g, x, y, w, h, fill, 0);
        AetherUiRenderer.drawCenteredIconLabel(g, f, iconId, 11, 5, label, x, y, w, h, fg, fg);
    }

    private void drawDiscoverSplitButton(GuiGraphicsExtractor g, Font f, AetherTheme theme, int x, int y, int w, int h,
                                         String label, String countBadge, float hovT) {
        int bg = AetherTheme.withAlpha(theme.surface, 0xC8);
        int fill = AetherTheme.lerpColor(bg, theme.hover, hovT);
        AetherUiRenderer.drawSharpBox(g, x, y, w, h, fill, 0);

        int iconSize = 11;
        int badgeW = f.width(countBadge) + 8;
        int totalW = iconSize + 5 + f.width(label) + 5 + badgeW;
        int sx = x + (w - totalW) / 2;
        AetheriumIconAtlas.drawIcon(g, "ui_discover", sx, y + (h - iconSize) / 2, iconSize, 0xFFF8FAFC);
        sx += iconSize + 5;
        g.text(f, label, sx, AetherUiRenderer.centerTextY(f, y, h), 0xFFF8FAFC, false);
        sx += f.width(label) + 5;
        int by = y + (h - 14) / 2;
        AetherUiRenderer.drawSharpBox(g, sx, by, badgeW, 14, AetherTheme.withAlpha(theme.accent, 0x33), 0);
        g.text(f, countBadge, sx + 4, AetherUiRenderer.centerTextY(f, by, 14), 0xFFFFFFFF, false);
    }

    private void drawRightVerticalDock(GuiGraphicsExtractor g, Font f, AetheriumCompanionClient client, AetherTheme theme,
                                       boolean vi, int mx, int my, TitleLayout lay, float dtSec, boolean animOn) {
        int count = 8;
        AetherUiRenderer.drawSharpBox(g, lay.colX, lay.colY, lay.colW, lay.colH,
                AetherTheme.withAlpha(theme.surface, 0xCC), theme.border);

        boolean hasCos = client.cosmetics().loadout().hasAnyEquipped() && client.cosmetics().loadout().cosmeticsEnabled;
        int hoveredIdx = -1;
        for (int i = 0; i < count; i++) {
            int ix = lay.colX + lay.dockPad;
            int iy = lay.colY + lay.dockPad + i * (lay.dockBtn + lay.dockGap);
            boolean hov = AetherUiRenderer.hit(mx, my, ix, iy, lay.dockBtn, lay.dockBtn);
            float t = stepHover(6 + i, hov, dtSec, animOn);
            if (hov) hoveredIdx = i;
            boolean isQuit = (i == 7);
            int idleFill = 0x12FFFFFF;
            int hovFill = isQuit ? 0xEEEF4444 : 0x36FFFFFF;
            int brd = t > 0.1f
                    ? (isQuit ? 0xFFFF6B6B : AetherTheme.withAlpha(theme.accent, Math.round(0xCC * t)))
                    : 0;
            AetherUiRenderer.drawSharpBox(g, ix, iy, lay.dockBtn, lay.dockBtn,
                    AetherTheme.lerpColor(idleFill, hovFill, t), brd);
            int col = AetherTheme.lerpColor(0xFFCBD5E1, 0xFFFFFFFF, t);
            drawDockIcon(g, i, ix, iy, lay.dockBtn, col);
            if (i == 1 && hasCos) {
                AetherUiRenderer.drawSharpBox(g, ix + lay.dockBtn - 5, iy + 2, 4, 4, theme.success, 0);
            }
        }

        if (hoveredIdx >= 0) {
            int iy = lay.colY + lay.dockPad + hoveredIdx * (lay.dockBtn + lay.dockGap);
            String title = hoveredIdx == 7 ? (vi ? "Thoát game" : "Quit Game") : AetherI18n.tr(DOCK_KEYS[hoveredIdx]);
            String sub = "Aetherium";
            int tw = Math.max(f.width(title), f.width(sub) + 12) + 18;
            int th = 30;
            int tx = lay.colX + lay.colW + 8;
            if (tx + tw > lay.vw - 8) tx = lay.colX - tw - 8;
            int ty = Math.max(8, Math.min(lay.vh - th - 8, iy + (lay.dockBtn - th) / 2));
            AetherUiRenderer.drawSharpBox(g, tx, ty, tw, th, AetherTheme.withAlpha(theme.surface, 0xF0), theme.accent);
            g.text(f, title, tx + 9, ty + 6, 0xFFF8FAFC, false);
            AetherUiRenderer.drawLogo(g, tx + 9, ty + 18, 8);
            g.text(f, sub, tx + 20, ty + 18, theme.textMuted, false);
        }
    }

    private void drawDockIcon(GuiGraphicsExtractor g, int idx, int x, int y, int s, int col) {
        if (idx == 0) {
            AetherUiRenderer.drawLogo(g, x + (s - 14) / 2, y + (s - 14) / 2, 14);
            return;
        }
        String iconId = switch (idx) {
            case 1 -> "ui_shirt";
            case 2 -> "ui_discover";
            case 3 -> "ui_grid";
            case 4 -> "ui_gear";
            case 5 -> "ui_lang";
            case 6 -> "ui_exit";
            default -> "ui_close";
        };
        int sz = idx == 7 ? 11 : 13;
        AetheriumIconAtlas.drawIcon(g, iconId, x + (s - sz) / 2, y + (s - sz) / 2, sz, col);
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
            if (AetherUiRenderer.hit(mx, my, lay.wpX, lay.wpY, lay.wpW, lay.wpH)) {
                AetheriumWallpaperManager.openWallpapersFolder();
                showToast(AetherI18n.tr("title.toast.wp_folder"));
                return true;
            }
            return false;
        }
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;

        // Top-right wallpaper switcher beside profile bar
        if (AetherUiRenderer.hit(mx, my, lay.wpX, lay.wpY, lay.wpW, lay.wpH)) {
            String nextId = AetheriumWallpaperManager.cycleNext(client.profiles().state().wallpaperId);
            client.profiles().state().wallpaperId = nextId;
            client.profiles().saveState();
            AetheriumWallpaperManager.WallpaperEntry entry = AetheriumWallpaperManager.findById(nextId);
            showToast(AetherI18n.tr("title.toast.wallpaper", entry.name(vi)));
            return true;
        }

        // Top-right profile bar
        if (AetherUiRenderer.hit(mx, my, lay.accX, lay.accY, lay.accW, lay.accH)) {
            minecraft.gui.setScreen(new AetheriumLockerScreen(this));
            return true;
        }

        // Right vertical dock (8 icons)
        for (int i = 0; i < 8; i++) {
            int ix = lay.colX + lay.dockPad;
            int iy = lay.colY + lay.dockPad + i * (lay.dockBtn + lay.dockGap);
            if (AetherUiRenderer.hit(mx, my, ix, iy, lay.dockBtn, lay.dockBtn)) {
                switch (i) {
                    case 0 -> minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
                    case 1 -> minecraft.gui.setScreen(new AetheriumLockerScreen(this));
                    case 2 -> minecraft.gui.setScreen(new AetheriumDiscoverScreen(this));
                    case 3 -> minecraft.gui.setScreen(new AetheriumHudEditorScreen(this));
                    case 4 -> minecraft.gui.setScreen(new OptionsScreen(this, minecraft.options));
                    case 5 -> minecraft.gui.setScreen(new LanguageSelectScreen(this, minecraft.options, minecraft.getLanguageManager()));
                    case 6 -> {
                        bypassTitleRedirectOnce = true;
                        minecraft.gui.setScreen(new TitleScreen());
                    }
                    default -> minecraft.stop();
                }
                return true;
            }
        }

        // Left hero buttons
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
        if (AetherUiRenderer.hit(mx, my, lay.bx, y, lay.btnW, 33)) {
            minecraft.gui.setScreen(new AetheriumDashboardScreen(this));
            return true;
        }
        return false;
    }
}
