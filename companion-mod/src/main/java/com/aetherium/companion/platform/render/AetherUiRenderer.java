package com.aetherium.companion.platform.render;

import com.aetherium.companion.core.theme.AetherTheme;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;

/**
 * Razor-sharp 0px square UI & HUD renderer with crisp non-overlapping 1px borders.
 * All panels, buttons, pills, toggles, sliders, and swatches use clean sharp geometry.
 */
public final class AetherUiRenderer {
    private AetherUiRenderer() {}

    /**
     * Core sharp-cornered rectangle with exact non-overlapping 1px edges.
     */
    public static void drawSharpBox(GuiGraphicsExtractor g, int x, int y, int w, int h, int fillArgb, int borderArgb) {
        if (w <= 0 || h <= 0) return;
        if ((fillArgb >>> 24) > 0) {
            g.fill(x, y, x + w, y + h, fillArgb);
        }
        if ((borderArgb >>> 24) > 0) {
            Minecraft mc = Minecraft.getInstance();
            int gs = (mc != null && mc.getWindow() != null) ? Math.max(1, mc.getWindow().getGuiScale()) : 1;
            if (gs > 1) {
                int sx = x * gs;
                int sy = y * gs;
                int sw = w * gs;
                int sh = h * gs;
                float inv = 1.0f / gs;
                g.pose().pushMatrix();
                g.pose().scale(inv, inv);
                g.fill(sx, sy, sx + sw, sy + 1, borderArgb);
                if (sh > 1) {
                    g.fill(sx, sy + sh - 1, sx + sw, sy + sh, borderArgb);
                }
                if (sh > 2) {
                    g.fill(sx, sy + 1, sx + 1, sy + sh - 1, borderArgb);
                    if (sw > 1) {
                        g.fill(sx + sw - 1, sy + 1, sx + sw, sy + sh - 1, borderArgb);
                    }
                }
                g.pose().popMatrix();
            } else {
                g.fill(x, y, x + w, y + 1, borderArgb);
                if (h > 1) {
                    g.fill(x, y + h - 1, x + w, y + h, borderArgb);
                }
                if (h > 2) {
                    g.fill(x, y + 1, x + 1, y + h - 1, borderArgb);
                    if (w > 1) {
                        g.fill(x + w - 1, y + 1, x + w, y + h - 1, borderArgb);
                    }
                }
            }
        }
    }

    public static boolean isScaled(float s) {
        return Math.abs(s - 1.0f) >= 0.005f;
    }

    public static int scaledWidth(int screenW, float s) {
        return isScaled(s) ? Math.max(320, Math.round(screenW / s)) : screenW;
    }

    public static int scaledHeight(int screenH, float s) {
        return isScaled(s) ? Math.max(200, Math.round(screenH / s)) : screenH;
    }

    public static void beginUiScale(GuiGraphicsExtractor g, int screenW, int screenH, float s) {
        if (!isScaled(s)) return;
        g.pose().pushMatrix();
        g.pose().scale(s, s);
    }

    public static void endUiScale(GuiGraphicsExtractor g, float s) {
        if (!isScaled(s)) return;
        g.pose().popMatrix();
    }

    public static double unscaleX(double mx, int screenW, float s) {
        return isScaled(s) ? mx / s : mx;
    }

    public static double unscaleY(double my, int screenH, float s) {
        return isScaled(s) ? my / s : my;
    }

    public static void enableScaledScissor(GuiGraphicsExtractor g, int screenW, int screenH, float s,
                                           int x1, int y1, int x2, int y2) {
        // MC 26.3 GuiGraphicsExtractor.enableScissor already transforms by g.pose(); avoid double-scaling.
        g.enableScissor(x1, y1, x2, y2);
    }

    public static void drawCard(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h, boolean elevated) {
        if (theme.hardShadow) {
            g.fill(x + 2, y + 2, x + w + 2, y + h + 2, 0x99000000);
        }
        int base = elevated ? theme.elevated : theme.surface;
        drawSharpBox(g, x, y, w, h, base, theme.borderStrong);
        if (!theme.hardShadow && w > 4) {
            g.fill(x + 1, y + 1, x + w - 1, y + 2, theme.isLight ? 0x55FFFFFF : 0x22FFFFFF);
        }
    }

    public static void drawControl(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h, int fillArgb, int borderArgb) {
        drawSharpBox(g, x, y, w, h, fillArgb, borderArgb);
    }

    /**
     * Kept for call-site compatibility; renders 100% crisp 0px sharp square geometry.
     */
    public static void drawRoundedBox(GuiGraphicsExtractor g, int x, int y, int w, int h, int radiusPx, int fillArgb, int borderArgb) {
        drawSharpBox(g, x, y, w, h, fillArgb, borderArgb);
    }

    public static void drawPill(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        drawSharpBox(g, x, y, w, h, argb, 0);
    }

    public static void drawPillOutline(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        drawSharpBox(g, x, y, w, h, 0, argb);
    }

    public static void drawCircle(GuiGraphicsExtractor g, int x, int y, int size, int argb) {
        if (size <= 0 || (argb >>> 24) == 0) return;
        drawSharpBox(g, x, y, size, size, argb, 0);
    }

    public static void drawCircleRing(GuiGraphicsExtractor g, int x, int y, int size, int argb) {
        if (size <= 0 || (argb >>> 24) == 0) return;
        drawSharpBox(g, x, y, size, size, 0, argb);
    }

    public static void drawGlow(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        AetheriumSdfAtlas.ensureInitialized();
        blitRegion(g, AetheriumSdfAtlas.GLOW_RADIAL, x, y, w, h, argb);
    }

    /**
     * Crisp sharp-square toggle switch (34x18).
     */
    public static void drawToggle(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, boolean checked, float animProgress) {
        drawToggle(g, theme, x, y, checked, animProgress, false);
    }

    public static void drawToggle(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, boolean checked, float animProgress, boolean hovered) {
        int w = 34;
        int h = 18;
        int offCol = theme.isLight ? (hovered ? 0x480F172A : 0x360F172A) : (hovered ? 0x4DFFFFFF : 0x30FFFFFF);
        int onCol = hovered ? theme.accentHover : theme.accent;
        int trackCol = AetherTheme.lerpColor(offCol, onCol, animProgress);
        int borderCol = checked ? AetherTheme.withAlpha(theme.accent, 0xFF) : (hovered ? theme.borderStrong : theme.border);
        drawSharpBox(g, x, y, w, h, trackCol, borderCol);

        int tx = Math.round(x + 2 + 16f * animProgress);
        int ty = y + 2;
        g.fill(tx, ty + 1, tx + 14, ty + 15, 0x38000000);
        drawSharpBox(g, tx, ty, 14, 14, 0xFFFFFFFF, checked ? AetherTheme.withAlpha(theme.accent, 0xAA) : 0x44000000);
    }

    /**
     * Crisp minimalist square slider centered inside a 16px-tall hitbox.
     */
    public static void drawSlider(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, float ratio) {
        drawSlider(g, theme, x, y, w, ratio, false);
    }

    public static void drawSlider(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, float ratio, boolean activeOrHovered) {
        ratio = Math.max(0f, Math.min(1f, ratio));
        int trackH = 4;
        int ty = y + 6;
        int railCol = theme.isLight ? 0x360F172A : 0x3DFFFFFF;
        drawSharpBox(g, x, ty, w, trackH, railCol, 0x22FFFFFF);
        int fillW = Math.max(2, Math.round(w * ratio));
        g.fill(x, ty, x + Math.min(w, fillW), ty + trackH, activeOrHovered ? theme.accentHover : theme.accent);

        int cx = x + Math.round(w * ratio);
        int cy = y + 8;
        int thumb = activeOrHovered ? 12 : 10;
        int half = thumb / 2;
        drawSharpBox(g, cx - half, cy - half, thumb, thumb, 0xFFFFFFFF,
                AetherTheme.withAlpha(theme.accent, activeOrHovered ? 0xFF : 0xCC));
    }

    /**
     * Crisp square color swatch with sharp 1px selection/hover frame.
     */
    public static void drawColorSwatch(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int size, String hex, boolean selected, boolean hovered) {
        if ("auto".equalsIgnoreCase(hex)) {
            drawSharpBox(g, x, y, size, size, theme.textPrimary, theme.border);
            int inner = Math.max(4, size / 2 - 1);
            g.fill(x + (size - inner) / 2, y + (size - inner) / 2, x + (size + inner) / 2, y + (size + inner) / 2, theme.accent);
        } else {
            int col = AetherTheme.parseCssColor(hex, 0xFFFFFFFF);
            drawSharpBox(g, x, y, size, size, col, 0x33000000);
        }
        if (selected) {
            int ringCol = isCloseColor(AetherTheme.parseCssColor(hex, theme.textPrimary), theme.accent) ? 0xFFFFFFFF : theme.accent;
            drawSharpBox(g, x - 2, y - 2, size + 4, size + 4, 0, ringCol);
        } else if (hovered) {
            drawSharpBox(g, x - 2, y - 2, size + 4, size + 4, 0, 0x88FFFFFF);
        }
    }

    private static boolean isCloseColor(int a, int b) {
        int dr = Math.abs(((a >>> 16) & 0xFF) - ((b >>> 16) & 0xFF));
        int dg = Math.abs(((a >>> 8) & 0xFF) - ((b >>> 8) & 0xFF));
        int db = Math.abs((a & 0xFF) - (b & 0xFF));
        return (dr + dg + db) < 48;
    }

    public static void drawModuleIcon(GuiGraphicsExtractor g, AetherTheme theme, String moduleId, int x, int y, int size, boolean active) {
        int col = active ? theme.accent : theme.textSecondary;
        AetheriumIconAtlas.drawIcon(g, moduleId, x, y, size, col);
    }

    public static void drawLogo(GuiGraphicsExtractor g, int x, int y, int size) {
        AetheriumSdfAtlas.ensureInitialized();
        if (AetheriumSdfAtlas.hasLauncherLogo()) {
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.LAUNCHER_LOGO_ID,
                    x, y, 0, 0, size, size, 128, 128, 128, 128, 0xFFFFFFFF);
        } else {
            blitRegion(g, AetheriumSdfAtlas.LOGO, x, y, size, size, 0xFFFFFFFF);
        }
    }

    public static void drawHudBadge(GuiGraphicsExtractor g, Font font, AetherTheme theme, String text, int x, int y, boolean showBg, boolean chroma) {
        int tw = font.width(text);
        int padX = 6;
        int padY = 4;
        int h = font.lineHeight + padY * 2;
        int w = tw + padX * 2;
        if (showBg) {
            drawSharpBox(g, x, y, w, h, AetherTheme.withAlpha(theme.surface, 0xCC), theme.border);
        }
        int color = chroma ? chromaColor() : theme.textPrimary;
        g.text(font, text, x + padX, y + padY, color, !theme.isLight);
    }

    public static int chromaColor() {
        float hue = ((System.currentTimeMillis() % 4000L) / 4000f);
        return java.awt.Color.HSBtoRGB(hue, 0.65f, 1.0f);
    }

    public static int centerTextY(int y, int h) {
        return y + (h - 7) / 2;
    }

    public static int centerTextY(Font font, int y, int h) {
        if (font == null) return y + (h - 7) / 2;
        return y + (h - font.lineHeight) / 2 + 1;
    }

    public static void drawCenteredIconLabel(GuiGraphicsExtractor g, Font font, String iconId,
                                             int iconSize, int gap, String label,
                                             int x, int y, int w, int h,
                                             int iconColor, int textColor) {
        int textW = font.width(label);
        boolean hasIcon = iconId != null && !iconId.isEmpty() && iconSize > 0;
        int totalW = (hasIcon ? iconSize + gap : 0) + textW;
        int sx = x + (w - totalW) / 2;
        if (hasIcon) {
            AetheriumIconAtlas.drawIcon(g, iconId, sx, y + (h - iconSize) / 2, iconSize, iconColor);
            sx += iconSize + gap;
        }
        g.text(font, label, sx, centerTextY(font, y, h), textColor, false);
    }

    public static boolean hit(double mx, double my, int x, int y, int w, int h) {
        return mx >= x && mx <= x + w && my >= y && my <= y + h;
    }

    private static void blitRegion(GuiGraphicsExtractor g, AetheriumSdfAtlas.Region r, int x, int y, int w, int h, int argb) {
        int S = AetheriumSdfAtlas.ATLAS_SIZE;
        int SC = AetheriumSdfAtlas.SCALE;
        g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID,
                x, y, r.u() * SC, r.v() * SC, w, h, r.w() * SC, r.h() * SC, S, S, argb);
    }

    public static void drawNineSlice(GuiGraphicsExtractor g, AetheriumSdfAtlas.Region r, int x, int y, int w, int h, int argb) {
        drawNineSlice(g, r, x, y, w, h, 0, argb);
    }

    public static void drawNineSlice(GuiGraphicsExtractor g, AetheriumSdfAtlas.Region r, int x, int y, int w, int h, int dstCornerOverride, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        blitRegion(g, r, x, y, w, h, argb);
    }
}
