package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumWallpaperManager;
import com.aetherium.companion.platform.ui.AetheriumDiscoverScreen;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

/**
 * Syncs the Multiplayer ("Your Servers") screen with the active Aetherium theme & wallpaper
 * and renders a clean non-overlapping [ Your Servers | Discover ] top header bar.
 */
@Mixin(JoinMultiplayerScreen.class)
public abstract class JoinMultiplayerScreenMixin extends Screen {

    @Shadow
    @Final
    private Screen lastScreen;

    protected JoinMultiplayerScreenMixin(Component title) {
        super(title);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) {
            super.extractBackground(g, mouseX, mouseY, delta);
            return;
        }
        AetherTheme theme = client.activeTheme();
        var st = client.profiles().state();
        boolean custom = AetheriumWallpaperManager.renderWallpaper(
                g, this.width, this.height, theme, st.wallpaperId, st.wallpaperFit);
        if (!custom) {
            this.extractPanorama(g, delta);
        }
        if (st.enableBlur) {
            try { g.blurBeforeThisStratum(); } catch (IllegalStateException ignored) {}
        }
        int dimA = AetheriumWallpaperManager.getEffectiveDimAlpha(st.wallpaperId, Math.max(45, st.wallpaperDim));
        g.fill(0, 0, this.width, this.height, AetherTheme.withAlpha(theme.canvas, dimA));
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        super.extractRenderState(g, mouseX, mouseY, delta);
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        AetherTheme theme = client.activeTheme();
        net.minecraft.client.gui.Font f = com.aetherium.companion.platform.render.AetheriumFontManager.uiFont(minecraft);
        if (f == null) f = this.font;

        int headerH = 32;
        g.fill(0, 0, this.width, headerH, AetherTheme.withAlpha(theme.surface, 0xEE));
        g.fill(0, headerH, this.width, headerH + 1, theme.border);
        g.fill(0, this.height - 64, this.width, this.height - 63, AetherTheme.withAlpha(theme.border, 0xAA));

        AetherUiRenderer.drawLogo(g, 14, 7, 18);
        g.text(f, com.aetherium.companion.core.i18n.AetherI18n.tr("mp.title"), 37,
                AetherUiRenderer.centerTextY(f, 0, headerH), theme.textPrimary, false);

        int pw = 204;
        int ph = 22;
        int px = (this.width - pw) / 2;
        int py = 5;
        AetherUiRenderer.drawSharpBox(g, px, py, pw, ph, AetherTheme.withAlpha(theme.rail, 0xE6), theme.borderStrong);

        int half = pw / 2 - 2;
        AetherUiRenderer.drawSharpBox(g, px + 2, py + 2, half, ph - 4, theme.accent, 0);
        String left = com.aetherium.companion.core.i18n.AetherI18n.tr("mp.your_servers");
        g.text(f, left, px + 2 + (half - f.width(left)) / 2, AetherUiRenderer.centerTextY(f, py + 2, ph - 4), theme.accentContrast, false);

        int rx = px + pw / 2;
        boolean hov = AetherUiRenderer.hit(mouseX, mouseY, rx, py + 2, half, ph - 4);
        if (hov) {
            AetherUiRenderer.drawSharpBox(g, rx, py + 2, half, ph - 4, theme.hover, 0);
        }
        String right = com.aetherium.companion.core.i18n.AetherI18n.tr("mp.discover");
        g.text(f, right, rx + (half - f.width(right)) / 2, AetherUiRenderer.centerTextY(f, py + 2, ph - 4),
                hov ? theme.accent : theme.textSecondary, false);
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            int pw = 204;
            int ph = 22;
            int px = (this.width - pw) / 2;
            int py = 5;
            int rx = px + pw / 2;
            int half = pw / 2 - 2;
            if (AetherUiRenderer.hit(event.x(), event.y(), rx, py, half, ph)) {
                Minecraft.getInstance().gui.setScreen(new AetheriumDiscoverScreen(this.lastScreen));
                return true;
            }
        }
        return super.mouseClicked(event, isDouble);
    }
}
