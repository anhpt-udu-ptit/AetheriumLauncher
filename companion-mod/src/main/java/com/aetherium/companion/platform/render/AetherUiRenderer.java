package com.aetherium.companion.platform.render;

import com.aetherium.companion.core.theme.AetherTheme;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.renderer.RenderPipelines;

/**
 * Vector-sharp batched 9-slice & 1:1 UI renderer backed by the 4x Hi-DPI linear SDF atlas.
 * Fixed source-UV corners prevent arc distortion on small pills, toggles, sliders, and swatches.
 */
public final class AetherUiRenderer {
    private AetherUiRenderer() {}

    public static void drawCard(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h, boolean elevated) {
        AetheriumSdfAtlas.ensureInitialized();
        if (theme.hardShadow) {
            g.fill(x + 2, y + 2, x + w + 2, y + h + 2, 0x99000000);
            drawNineSlice(g, AetheriumSdfAtlas.SHARP_FILL, x, y, w, h, elevated ? theme.elevated : theme.surface);
            drawNineSlice(g, AetheriumSdfAtlas.SHARP_BORDER, x, y, w, h, theme.borderStrong);
        } else {
            drawNineSlice(g, AetheriumSdfAtlas.SOFT_SHADOW, x - 6, y - 4, w + 12, h + 12, 0x99000000);
            AetheriumSdfAtlas.Region fill = theme.radiusCard <= 6 ? AetheriumSdfAtlas.R6_FILL : AetheriumSdfAtlas.PANEL_FILL;
            AetheriumSdfAtlas.Region border = theme.radiusCard <= 6 ? AetheriumSdfAtlas.R6_BORDER : AetheriumSdfAtlas.PANEL_BORDER;
            int base = elevated ? theme.elevated : theme.surface;
            drawNineSlice(g, fill, x, y, w, h, base);
            drawNineSlice(g, border, x, y, w, h, theme.borderStrong);
        }
    }

    public static void drawControl(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, int h, int fillArgb, int borderArgb) {
        AetheriumSdfAtlas.ensureInitialized();
        AetheriumSdfAtlas.Region fill = theme.radiusControl <= 4 ? AetheriumSdfAtlas.R3_FILL : AetheriumSdfAtlas.CONTROL_FILL;
        AetheriumSdfAtlas.Region border = theme.radiusControl <= 4 ? AetheriumSdfAtlas.R3_BORDER : AetheriumSdfAtlas.CONTROL_BORDER;
        drawNineSlice(g, fill, x, y, w, h, fillArgb);
        if ((borderArgb >>> 24) > 0) {
            drawNineSlice(g, border, x, y, w, h, borderArgb);
        }
    }

    /**
     * Draws a rounded rectangle with pixel-accurate cornerRadius (0px sharp square up to 14px pill).
     */
    public static void drawRoundedBox(GuiGraphicsExtractor g, int x, int y, int w, int h, int radiusPx, int fillArgb, int borderArgb) {
        if (w <= 0 || h <= 0) return;
        int r = Math.max(0, Math.min(14, radiusPx));
        if (r == 0) {
            if ((fillArgb >>> 24) > 0) {
                g.fill(x, y, x + w, y + h, fillArgb);
            }
            if ((borderArgb >>> 24) > 0) {
                g.fill(x, y, x + w, y + 1, borderArgb);
                g.fill(x, y + h - 1, x + w, y + h, borderArgb);
                g.fill(x, y + 1, x + 1, y + h - 1, borderArgb);
                g.fill(x + w - 1, y + 1, x + w, y + h - 1, borderArgb);
            }
            return;
        }
        AetheriumSdfAtlas.ensureInitialized();
        AetheriumSdfAtlas.Region fill;
        AetheriumSdfAtlas.Region border;
        if (r <= 4) {
            fill = AetheriumSdfAtlas.R3_FILL;
            border = AetheriumSdfAtlas.R3_BORDER;
        } else if (r <= 8) {
            fill = AetheriumSdfAtlas.R6_FILL;
            border = AetheriumSdfAtlas.R6_BORDER;
        } else if (r <= 11) {
            fill = AetheriumSdfAtlas.PANEL_FILL;
            border = AetheriumSdfAtlas.PANEL_BORDER;
        } else {
            fill = AetheriumSdfAtlas.R14_FILL;
            border = AetheriumSdfAtlas.R14_BORDER;
        }
        int dstC = Math.min(r + 2, Math.min(w / 2, h / 2));
        if ((fillArgb >>> 24) > 0) {
            drawNineSlice(g, fill, x, y, w, h, dstC, fillArgb);
        }
        if ((borderArgb >>> 24) > 0) {
            drawNineSlice(g, border, x, y, w, h, dstC, borderArgb);
        }
    }

    public static void drawPill(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        AetheriumSdfAtlas.ensureInitialized();
        drawNineSlice(g, AetheriumSdfAtlas.PILL_FILL, x, y, w, h, argb);
    }

    public static void drawPillOutline(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        AetheriumSdfAtlas.ensureInitialized();
        drawNineSlice(g, AetheriumSdfAtlas.PILL_BORDER, x, y, w, h, argb);
    }

    public static void drawCircle(GuiGraphicsExtractor g, int x, int y, int size, int argb) {
        if (size <= 0 || (argb >>> 24) == 0) return;
        AetheriumSdfAtlas.ensureInitialized();
        blitRegion(g, AetheriumSdfAtlas.CIRCLE, x, y, size, size, argb);
    }

    public static void drawCircleRing(GuiGraphicsExtractor g, int x, int y, int size, int argb) {
        if (size <= 0 || (argb >>> 24) == 0) return;
        AetheriumSdfAtlas.ensureInitialized();
        blitRegion(g, AetheriumSdfAtlas.CIRCLE_RING, x, y, size, size, argb);
    }

    public static void drawGlow(GuiGraphicsExtractor g, int x, int y, int w, int h, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        AetheriumSdfAtlas.ensureInitialized();
        blitRegion(g, AetheriumSdfAtlas.GLOW_RADIAL, x, y, w, h, argb);
    }

    /**
     * Exact 1:1 Apple/Lunar stadium toggle switch (34x18).
     */
    public static void drawToggle(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, boolean checked, float animProgress) {
        drawToggle(g, theme, x, y, checked, animProgress, false);
    }

    public static void drawToggle(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, boolean checked, float animProgress, boolean hovered) {
        AetheriumSdfAtlas.ensureInitialized();
        int w = 34;
        int h = 18;
        int offCol = theme.isLight ? (hovered ? 0x480F172A : 0x360F172A) : (hovered ? 0x4DFFFFFF : 0x36FFFFFF);
        int onCol = hovered ? theme.accentHover : theme.accent;
        int trackCol = AetherTheme.lerpColor(offCol, onCol, animProgress);
        blitRegion(g, AetheriumSdfAtlas.TOGGLE_TRACK, x, y, w, h, trackCol);
        int borderCol = checked ? 0x2EFFFFFF : (hovered ? theme.borderStrong : theme.border);
        blitRegion(g, AetheriumSdfAtlas.TOGGLE_BORDER, x, y, w, h, borderCol);

        int tx = Math.round(x + 2 + 16f * animProgress);
        int ty = y + 2;
        drawCircle(g, tx, ty + 1, 14, 0x3B000000);
        drawCircle(g, tx, ty, 14, 0xFFFFFFFF);
    }

    /**
     * Sleek minimalist slider centered inside a 16px-tall hitbox.
     */
    public static void drawSlider(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, float ratio) {
        drawSlider(g, theme, x, y, w, ratio, false);
    }

    public static void drawSlider(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int w, float ratio, boolean activeOrHovered) {
        AetheriumSdfAtlas.ensureInitialized();
        ratio = Math.max(0f, Math.min(1f, ratio));
        int trackH = 4;
        int ty = y + 6;
        int railCol = theme.isLight ? 0x360F172A : 0x3DFFFFFF;
        drawNineSlice(g, AetheriumSdfAtlas.SLIDER_TRACK, x, ty, w, trackH, 2, railCol);
        int fillW = Math.max(4, Math.round(w * ratio));
        drawNineSlice(g, AetheriumSdfAtlas.SLIDER_TRACK, x, ty, Math.min(w, fillW), trackH, 2,
                activeOrHovered ? theme.accentHover : theme.accent);

        int cx = x + Math.round(w * ratio);
        int cy = y + 8;
        if (activeOrHovered) {
            drawCircle(g, cx - 9, cy - 9, 18, AetherTheme.withAlpha(theme.accent, 0x38));
        }
        drawCircle(g, cx - 6, cy - 5, 12, 0x44000000);
        drawCircle(g, cx - 6, cy - 6, 12, 0xFFFFFFFF);
        drawCircleRing(g, cx - 6, cy - 6, 12, AetherTheme.withAlpha(theme.accent, activeOrHovered ? 0xFF : 0xB8));
    }

    /**
     * True circular color swatch with crisp selection/hover ring.
     */
    public static void drawColorSwatch(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, int size, String hex, boolean selected, boolean hovered) {
        if ("auto".equalsIgnoreCase(hex)) {
            drawCircle(g, x, y, size, theme.textPrimary);
            int inner = Math.max(4, size / 2 - 1);
            drawCircle(g, x + (size - inner) / 2, y + (size - inner) / 2, inner, theme.accent);
        } else {
            int col = AetherTheme.parseCssColor(hex, 0xFFFFFFFF);
            drawCircle(g, x, y, size, col);
        }
        if (selected) {
            int ringCol = isCloseColor(AetherTheme.parseCssColor(hex, theme.textPrimary), theme.accent) ? 0xFFFFFFFF : theme.accent;
            drawCircleRing(g, x - 2, y - 2, size + 4, ringCol);
        } else if (hovered) {
            drawCircleRing(g, x - 2, y - 2, size + 4, 0x66FFFFFF);
        }
    }

    private static boolean isCloseColor(int a, int b) {
        int dr = Math.abs(((a >>> 16) & 0xFF) - ((b >>> 16) & 0xFF));
        int dg = Math.abs(((a >>> 8) & 0xFF) - ((b >>> 8) & 0xFF));
        int db = Math.abs((a & 0xFF) - (b & 0xFF));
        return (dr + dg + db) < 48;
    }

    /**
     * Razor-sharp 4x Hi-DPI SDF vector icons (single tinted blit per icon).
     */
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
            drawRoundedBox(g, x, y, w, h, 6, AetherTheme.withAlpha(theme.surface, 0xCC), theme.border);
        }
        int color = chroma ? chromaColor() : theme.textPrimary;
        g.text(font, text, x + padX, y + padY, color, !theme.isLight);
    }

    public static int chromaColor() {
        float hue = ((System.currentTimeMillis() % 4000L) / 4000f);
        return java.awt.Color.HSBtoRGB(hue, 0.65f, 1.0f);
    }

    /**
     * MC's font cap-height is 7px inside a 9px lineHeight; (h - 7) / 2 centers text optically.
     */
    public static int centerTextY(int y, int h) {
        return y + (h - 7) / 2;
    }

    /**
     * Horizontally and vertically centers an SDF vector icon + label pair inside a button rect.
     */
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
        g.text(font, label, sx, centerTextY(y, h), textColor, false);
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

    /**
     * Fixed 9-slice renderer: source UV corner stays locked at r.corner() * SCALE
     * so quarter-circle arcs never get sliced into pointy diamonds/lemons on small boxes.
     */
    public static void drawNineSlice(GuiGraphicsExtractor g, AetheriumSdfAtlas.Region r, int x, int y, int w, int h, int dstCornerOverride, int argb) {
        if (w <= 0 || h <= 0 || (argb >>> 24) == 0) return;
        int srcC = r.corner();
        int dstC = Math.min(dstCornerOverride > 0 ? dstCornerOverride : srcC, Math.min(w / 2, h / 2));
        if (srcC <= 0 || dstC <= 0) {
            blitRegion(g, r, x, y, w, h, argb);
            return;
        }
        int S = AetheriumSdfAtlas.ATLAS_SIZE;
        int SC = AetheriumSdfAtlas.SCALE;

        int u0 = r.u() * SC;
        int u1 = (r.u() + srcC) * SC;
        int u2 = (r.u() + r.w() - srcC) * SC;
        int v0 = r.v() * SC;
        int v1 = (r.v() + srcC) * SC;
        int v2 = (r.v() + r.h() - srcC) * SC;
        int sc = srcC * SC;
        int smw = (r.w() - srcC * 2) * SC;
        int smh = (r.h() - srcC * 2) * SC;
        int mw = w - dstC * 2;
        int mh = h - dstC * 2;

        // 4 intact linear-filtered quarter-circle corners
        g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x, y, u0, v0, dstC, dstC, sc, sc, S, S, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + w - dstC, y, u2, v0, dstC, dstC, sc, sc, S, S, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x, y + h - dstC, u0, v2, dstC, dstC, sc, sc, S, S, argb);
        g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + w - dstC, y + h - dstC, u2, v2, dstC, dstC, sc, sc, S, S, argb);

        // edges
        if (mw > 0 && smw > 0) {
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + dstC, y, u1, v0, mw, dstC, smw, sc, S, S, argb);
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + dstC, y + h - dstC, u1, v2, mw, dstC, smw, sc, S, S, argb);
        }
        if (mh > 0 && smh > 0) {
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x, y + dstC, u0, v1, dstC, mh, sc, smh, S, S, argb);
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + w - dstC, y + dstC, u2, v1, dstC, mh, sc, smh, S, S, argb);
        }
        // center
        if (mw > 0 && mh > 0 && smw > 0 && smh > 0) {
            g.blit(RenderPipelines.GUI_TEXTURED, AetheriumSdfAtlas.ATLAS_ID, x + dstC, y + dstC, u1, v1, mw, mh, smw, smh, S, S, argb);
        }
    }
}
