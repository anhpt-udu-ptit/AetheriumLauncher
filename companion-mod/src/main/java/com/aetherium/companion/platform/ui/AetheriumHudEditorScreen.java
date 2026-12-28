package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.hud.HudLayoutMath;
import com.aetherium.companion.core.hud.HudTransform;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.compat.ExternalHudAdapter;
import com.aetherium.companion.platform.compat.ExternalHudAdapterRegistry;
import com.aetherium.companion.platform.hud.AetheriumHudInterceptor;
import com.aetherium.companion.platform.hud.GuiBoundsCapture;
import com.aetherium.companion.platform.modules.BuiltInHudRenderer;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.navigation.ScreenRectangle;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Interactive drag-and-drop HUD Editor for MC 26.3 (SDL3 mouse constants).
 * Built-in HUDs always take hit-test priority over external/Vanilla HUD layers,
 * fullscreen overlays are excluded, and double-clicking opens the module Inspector.
 */
public final class AetheriumHudEditorScreen extends Screen {
    private static final Set<String> IGNORED_VANILLA_LAYERS = Set.of(
            "minecraft:misc_overlays",
            "minecraft:camera_overlays",
            "minecraft:sleep",
            "minecraft:demo_timer",
            "minecraft:crosshair",
            "minecraft:spyglass_overlay",
            "minecraft:powder_snow_outline",
            "minecraft:portal_overlay"
    );

    // Mods that already provide their own dedicated HUD/Bar editor on the top dock
    private static final Set<String> NATIVE_EDITOR_NAMESPACES = Set.of(
            "skyblocker", "skyhanni", "odin", "customscoreboard", "feesh", "sbo", "skyocean"
    );

    private final Screen parent;
    private net.minecraft.client.gui.Font font;
    private final HudLayoutMath.UndoStack<AetherConfig> undoStack = new HudLayoutMath.UndoStack<>();

    private record DragTarget(String id, boolean isBuiltin, String label, HudLayoutMath.Rect rect, boolean muted) {}

    private final List<DragTarget> targets = new ArrayList<>();
    private String selectedId = null;
    private boolean dragging = false;
    private boolean dragIsBuiltin = true;
    private float dragStartMouseX = 0f, dragStartMouseY = 0f;
    private float dragOffsetX = 0f, dragOffsetY = 0f;
    private float dragStartDx = 0f, dragStartDy = 0f;
    private float dragStartRectX = 0f, dragStartRectY = 0f;
    private float dragSelfW = 60f, dragSelfH = 20f;
    private HudLayoutMath.SnapResult lastSnap = null;
    private List<ExternalHudAdapter> nativeHudAdapters = List.of();

    public AetheriumHudEditorScreen(Screen parent) {
        super(Component.literal("Aetherium HUD Editor"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        GuiBoundsCapture.setCapturing(true);
        nativeHudAdapters = ExternalHudAdapterRegistry.getAllLoadedWithCatchAll().stream()
                .filter(ExternalHudAdapter::hasNativeHudEditor)
                .limit(6)
                .toList();
    }

    @Override
    public void onClose() {
        dragging = false;
        this.setDragging(false);
        GuiBoundsCapture.setCapturing(false);
        AetheriumCompanionClient.getInstance().profiles().save();
        Minecraft.getInstance().gui.setScreen(parent);
    }

    @Override
    public void removed() {
        dragging = false;
        this.setDragging(false);
        GuiBoundsCapture.setCapturing(false);
        super.removed();
    }

    @Override
    public boolean isPauseScreen() {
        return false;
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        if (this.minecraft != null && this.minecraft.level == null) {
            this.extractPanorama(g, delta);
        }
        // Keep external mod HUDs crisp and unblurred while editing layout
        g.fill(0, 0, this.width, this.height, 0x22000000);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta) {
        net.minecraft.client.gui.Font uf = com.aetherium.companion.platform.render.AetheriumFontManager.uiFont(minecraft);
        this.font = uf != null ? uf : super.font;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        AetherTheme theme = client.activeTheme();
        boolean snapEnabled = client.profiles().state().snapGrid;
        boolean showVanilla = client.profiles().state().showVanillaHudBoxes;

        // Subtle dotted snap grid + center crosshair guides
        if (snapEnabled) {
            int dotCol = AetherTheme.withAlpha(theme.borderStrong, 0x26);
            for (int gx = 12; gx < this.width; gx += 24) {
                for (int gy = 12; gy < this.height; gy += 24) {
                    g.fill(gx, gy, gx + 1, gy + 1, dotCol);
                }
            }
            g.fill(this.width / 2, 0, this.width / 2 + 1, this.height, AetherTheme.withAlpha(theme.accent, 0x2C));
            g.fill(0, this.height / 2, this.width, this.height / 2 + 1, AetherTheme.withAlpha(theme.accent, 0x2C));
        }

        // Note: Do NOT poll mouseHandler.isLeftPressed() here — MC 26.3 returns early
        // before setting isLeftPressed when screen.mouseClicked() consumes the click.
        if (dragging && selectedId != null) {
            applyDragAt(client, mouseX, mouseY);
        }

        // Render razor-sharp built-in HUD previews above blur scrim & populate exact editorRects
        client.hudRenderer().extractEditorPreviews(g, minecraft, client);
        rebuildTargets(client, showVanilla);

        // Minimalist magnetic snap guide hairlines (only while actively dragging & snapped)
        if (dragging && lastSnap != null) {
            if (lastSnap.snappedX()) {
                int gx = Math.round(lastSnap.guideX());
                g.fill(gx, 0, gx + 1, this.height, 0x88FFFFFF);
            }
            if (lastSnap.snappedY()) {
                int gy = Math.round(lastSnap.guideY());
                g.fill(0, gy, this.width, gy + 1, 0x88FFFFFF);
            }
        }

        // Minimalist HUD editor feedback + bottom-center × quick-disable button
        for (DragTarget t : targets) {
            HudLayoutMath.Rect r = t.rect();
            int rx = Math.round(r.x());
            int ry = Math.round(r.y());
            int rw = Math.max(10, Math.round(r.width()));
            int rh = Math.max(9, Math.round(r.height()));
            int xBtnSize = 14;
            int xBtnX = rx + (rw - xBtnSize) / 2;
            int xBtnY = ry + rh + 4;
            boolean xHov = AetherUiRenderer.hit(mouseX, mouseY, xBtnX - 2, xBtnY - 2, xBtnSize + 4, xBtnSize + 4);
            boolean hovered = AetherUiRenderer.hit(mouseX, mouseY, rx - 4, ry - 4, rw + 8, rh + 24);
            boolean selected = t.id().equals(selectedId);

            if (t.muted()) {
                AetherUiRenderer.drawRoundedBox(g, rx - 1, ry - 1, rw + 2, rh + 2, 4, 0x24EF4444, 0x88EF4444);
            } else if (selected || hovered) {
                int borderCol = selected ? 0x88FFFFFF : 0x48FFFFFF;
                AetherUiRenderer.drawRoundedBox(g, rx - 1, ry - 1, rw + 2, rh + 2, 4, 0, borderCol);
            }

            if (hovered || selected) {
                float scaleVal = t.isBuiltin()
                        ? (client.profiles().active().modules.get(t.id()) != null ? client.profiles().active().modules.get(t.id()).scale : 1f)
                        : (client.profiles().active().externalLayers.get(t.id()) != null ? client.profiles().active().externalLayers.get(t.id()).scale : 1f);
                String tag = t.muted()
                        ? (t.label() + " [MUTE]")
                        : (selected ? String.format(Locale.ROOT, "%s · %d, %d · %.2fx", t.label(), rx, ry, scaleVal) : t.label());
                int tagY = ry - font.lineHeight - 4 >= 22 ? ry - font.lineHeight - 4 : xBtnY + xBtnSize + 3;
                int tx = Math.max(4, Math.min(this.width - font.width(tag) - 4, rx));
                g.text(font, tag, tx, tagY, t.muted() ? theme.danger : 0xE6FFFFFF, true);

                // Small circular × button directly below HUD box to disable/mute instantly
                int xBg = xHov ? 0xEEEF4444 : 0xCC1E222B;
                int xBrd = xHov ? 0xFFFF7B7B : 0x88FFFFFF;
                AetherUiRenderer.drawCircle(g, xBtnX, xBtnY, xBtnSize, xBrd);
                AetherUiRenderer.drawCircle(g, xBtnX + 1, xBtnY + 1, xBtnSize - 2, xBg);
                g.text(font, "×", xBtnX + (xBtnSize - font.width("×")) / 2, AetherUiRenderer.centerTextY(font, xBtnY, xBtnSize), 0xFFFFFFFF, false);
            }
        }

        // Clean borderless top-center hint text (bilingual, no pill background)
        String lang = client.profiles().state().languageOverride;
        if (lang == null || lang.isBlank()) lang = client.bridge().language;
        boolean vi = lang == null || lang.toLowerCase(Locale.ROOT).startsWith("vi");
        String hint = vi
                ? "Kéo để di chuyển · Cuộn chuột phóng to/nhỏ · Nhấp đúp để tùy chỉnh · Phím mũi tên dịch 1px"
                : "Drag to move · Scroll to scale · Double-click to configure · Arrow keys nudge 1px";
        g.text(font, hint, (this.width - font.width(hint)) / 2, 10, 0xCCFFFFFF, true);

        drawBottomToolbar(g, client, theme, vi, mouseX, mouseY, snapEnabled, showVanilla);
        drawBottomDock(g, theme, mouseX, mouseY);
    }

    private int toolbarY() {
        return 22;
    }

    private int dockY() {
        return toolbarY() + 30;
    }

    private int toolbarWidth() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        boolean snap = client != null && client.profiles().state().snapGrid;
        boolean van = client != null && client.profiles().state().showVanillaHudBoxes;
        String lang = client != null ? client.profiles().state().languageOverride : "vi";
        boolean vi = lang == null || lang.isBlank() || lang.toLowerCase(Locale.ROOT).startsWith("vi");
        String doneTxt = vi ? "Xong" : "Done";
        int w = 8 + 16 + 6; // left pad + logo + gap
        w += (font.width(snap ? "Snap: ON" : "Snap: OFF") + 12) + 5;
        w += (font.width(van ? "Vanilla: ON" : "Vanilla: OFF") + 12) + 5;
        w += (font.width("Undo") + 12) + 5;
        w += (font.width("Reset") + 12) + 8;
        w += (font.width(doneTxt) + 18) + 8; // Done + right pad
        return Math.min(this.width - 16, w);
    }

    private void drawBottomToolbar(GuiGraphicsExtractor g, AetheriumCompanionClient client, AetherTheme theme, boolean vi, int mouseX, int mouseY, boolean snapEnabled, boolean showVanilla) {
        int barW = toolbarWidth();
        int barH = 26;
        int bx = (this.width - barW) / 2;
        int by = toolbarY();
        AetherUiRenderer.drawCard(g, theme, bx, by, barW, barH, true);

        int cx = bx + 8;
        AetherUiRenderer.drawLogo(g, cx, by + 5, 16);
        cx += 22;

        cx = drawToolBtn(g, theme, cx, by + 4, snapEnabled ? "Snap: ON" : "Snap: OFF", snapEnabled, mouseX, mouseY);
        cx = drawToolBtn(g, theme, cx, by + 4, showVanilla ? "Vanilla: ON" : "Vanilla: OFF", showVanilla, mouseX, mouseY);
        cx = drawToolBtn(g, theme, cx, by + 4, "Undo", !undoStack.isEmpty(), mouseX, mouseY);
        drawToolBtn(g, theme, cx, by + 4, "Reset", false, mouseX, mouseY);

        String doneTxt = vi ? "Xong" : "Done";
        int dw = font.width(doneTxt) + 18;
        int dx = bx + barW - dw - 8;
        boolean dHov = AetherUiRenderer.hit(mouseX, mouseY, dx, by + 4, dw, 18);
        AetherUiRenderer.drawRoundedBox(g, dx, by + 4, dw, 18, 8, dHov ? theme.accentHover : theme.accent, 0);
        g.text(font, doneTxt, dx + 9, AetherUiRenderer.centerTextY(font, by + 4, 18), theme.accentContrast, false);
    }

    private int drawToolBtn(GuiGraphicsExtractor g, AetherTheme theme, int x, int y, String label, boolean active, int mx, int my) {
        int w = font.width(label) + 12;
        boolean hov = AetherUiRenderer.hit(mx, my, x, y, w, 18);
        int bg = active ? theme.accentSoft : (hov ? theme.hover : theme.elevated);
        int fg = active ? theme.accent : theme.textPrimary;
        AetherUiRenderer.drawRoundedBox(g, x, y, w, 18, 8, bg, active ? theme.accent : theme.border);
        g.text(font, label, x + 6, AetherUiRenderer.centerTextY(font, y, 18), fg, !theme.isLight);
        return x + w + 5;
    }

    private void drawBottomDock(GuiGraphicsExtractor g, AetherTheme theme, int mouseX, int mouseY) {
        if (nativeHudAdapters.isEmpty()) return;
        int dockH = 24;
        int dy = dockY();
        int totalW = 12;
        for (ExternalHudAdapter a : nativeHudAdapters) {
            totalW += font.width(a.displayName() + " HUD") + 16;
        }
        int barW = Math.min(this.width - 24, totalW);
        int bx = (this.width - barW) / 2;
        AetherUiRenderer.drawCard(g, theme, bx, dy, barW, dockH, true);

        int cx = bx + 6;
        for (ExternalHudAdapter a : nativeHudAdapters) {
            String lbl = a.displayName() + " HUD";
            int cw = font.width(lbl) + 12;
            if (cx + cw > bx + barW - 4) break;
            boolean hov = AetherUiRenderer.hit(mouseX, mouseY, cx, dy + 3, cw, 18);
            AetherUiRenderer.drawControl(g, theme, cx, dy + 3, cw, 18, hov ? theme.accentSoft : theme.elevated, hov ? theme.accent : theme.border);
            g.text(font, lbl, cx + 6, AetherUiRenderer.centerTextY(font, dy + 3, 18), hov ? theme.accent : theme.textPrimary, !theme.isLight);
            cx += cw + 4;
        }
    }

    private void rebuildTargets(AetheriumCompanionClient client, boolean showVanilla) {
        targets.clear();
        AetherConfig cfg = client.profiles().active();

        // External / Vanilla layers FIRST (lower priority than built-in HUDs in backwards hit-testing)
        for (String idStr : AetheriumHudInterceptor.getKnownLayerIdStrings()) {
            if (IGNORED_VANILLA_LAYERS.contains(idStr)) continue;
            int colon = idStr.indexOf(':');
            if (colon > 0 && NATIVE_EDITOR_NAMESPACES.contains(idStr.substring(0, colon))) continue;
            boolean isVanilla = AetheriumHudInterceptor.isVanillaLayer(idStr);
            if (isVanilla && !showVanilla) continue;
            ScreenRectangle sr = GuiBoundsCapture.getBounds(idStr);
            if (sr == null) continue;
            if (sr.width() > this.width * 0.72f || sr.height() > this.height * 0.72f) continue;
            HudTransform tf = cfg.externalLayers.get(idStr);
            boolean muted = tf != null && tf.muted;
            String shortName = idStr.contains(":") ? idStr.substring(idStr.indexOf(':') + 1) : idStr;
            targets.add(new DragTarget(idStr, false, shortName,
                    new HudLayoutMath.Rect(idStr, sr.left(), sr.top(), sr.width(), sr.height()), muted));
        }

        // Built-in HUDs LAST (highest hit-test priority & rendered cleanly on top)
        for (HudLayoutMath.Rect r : client.hudRenderer().getLastEditorRects()) {
            String label = r.id();
            for (BuiltInHudRenderer.HudModuleMeta m : BuiltInHudRenderer.ALL_MODULES) {
                if (m.id().equals(r.id())) {
                    label = m.name();
                    break;
                }
            }
            targets.add(new DragTarget(r.id(), true, label, r, false));
        }
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        double mx = event.x();
        double my = event.y();
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();

        // Bottom toolbar clicks (left button only)
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            int barW = toolbarWidth();
            int bx = (this.width - barW) / 2;
            int by = toolbarY();
            if (AetherUiRenderer.hit(mx, my, bx, by, barW, 26)) {
                int cx = bx + 30;
                String snapLbl = client.profiles().state().snapGrid ? "Snap: ON" : "Snap: OFF";
                int sw = font.width(snapLbl) + 12;
                if (AetherUiRenderer.hit(mx, my, cx, by + 4, sw, 18)) {
                    client.profiles().state().snapGrid = !client.profiles().state().snapGrid;
                    client.profiles().saveState();
                    return true;
                }
                cx += sw + 5;

                String vanLbl = client.profiles().state().showVanillaHudBoxes ? "Vanilla: ON" : "Vanilla: OFF";
                int vw = font.width(vanLbl) + 12;
                if (AetherUiRenderer.hit(mx, my, cx, by + 4, vw, 18)) {
                    client.profiles().state().showVanillaHudBoxes = !client.profiles().state().showVanillaHudBoxes;
                    client.profiles().saveState();
                    return true;
                }
                cx += vw + 5;

                int uw = font.width("Undo") + 12;
                if (AetherUiRenderer.hit(mx, my, cx, by + 4, uw, 18)) {
                    undo();
                    return true;
                }
                cx += uw + 5;

                int rw = font.width("Reset") + 12;
                if (AetherUiRenderer.hit(mx, my, cx, by + 4, rw, 18)) {
                    undoStack.push(client.profiles().active().copy());
                    client.profiles().active().externalLayers.clear();
                    AetherConfig def = AetherConfig.createDefaultProfile();
                    for (var e : def.modules.entrySet()) {
                        var cur = client.profiles().active().modules.get(e.getKey());
                        if (cur != null) {
                            cur.x = e.getValue().x;
                            cur.y = e.getValue().y;
                            cur.scale = e.getValue().scale;
                        }
                    }
                    client.profiles().save();
                    return true;
                }

                String lang = client.profiles().state().languageOverride;
                if (lang == null || lang.isBlank()) lang = client.bridge().language;
                boolean vi = lang == null || lang.toLowerCase(Locale.ROOT).startsWith("vi");
                String doneTxt = vi ? "Xong" : "Done";
                int dw = font.width(doneTxt) + 18;
                if (AetherUiRenderer.hit(mx, my, bx + barW - dw - 8, by + 4, dw, 18)) {
                    onClose();
                    return true;
                }
                return true;
            }

            // Native HUD editors dock (below top toolbar)
            if (!nativeHudAdapters.isEmpty()) {
                int dy = dockY();
                int totalW = 12;
                for (ExternalHudAdapter a : nativeHudAdapters) {
                    totalW += font.width(a.displayName() + " HUD") + 16;
                }
                int dBarW = Math.min(this.width - 24, totalW);
                int dx = (this.width - dBarW) / 2;
                if (AetherUiRenderer.hit(mx, my, dx, dy, dBarW, 24)) {
                    int cx = dx + 6;
                    for (ExternalHudAdapter a : nativeHudAdapters) {
                        int cw = font.width(a.displayName() + " HUD") + 12;
                        if (AetherUiRenderer.hit(mx, my, cx, dy + 3, cw, 18)) {
                            a.openNativeHudEditor(this);
                            return true;
                        }
                        cx += cw + 4;
                    }
                    return true;
                }
            }
        }

        // Check quick-disable × button below HUD targets FIRST
        if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
            for (int i = targets.size() - 1; i >= 0; i--) {
                DragTarget t = targets.get(i);
                HudLayoutMath.Rect r = t.rect();
                int rx = Math.round(r.x());
                int ry = Math.round(r.y());
                int rw = Math.max(18, Math.round(r.width()));
                int rh = Math.max(14, Math.round(r.height()));
                int xBtnSize = 14;
                int xBtnX = rx + (rw - xBtnSize) / 2;
                int xBtnY = ry + rh + 4;
                if (AetherUiRenderer.hit(mx, my, xBtnX - 2, xBtnY - 2, xBtnSize + 4, xBtnSize + 4)) {
                    undoStack.push(client.profiles().active().copy());
                    if (t.isBuiltin()) {
                        var mod = client.profiles().active().modules.get(t.id());
                        if (mod != null) mod.enabled = false;
                        if (t.id().equals(selectedId)) selectedId = null;
                    } else {
                        HudTransform tf = client.profiles().active().layer(t.id());
                        tf.muted = true;
                    }
                    client.profiles().save();
                    return true;
                }
            }
        }

        // Hit-test HUD targets (built-in HUDs are at the end, so backwards scan hits them FIRST)
        for (int i = targets.size() - 1; i >= 0; i--) {
            DragTarget t = targets.get(i);
            HudLayoutMath.Rect r = t.rect();
            int rx = Math.round(r.x());
            int ry = Math.round(r.y());
            int rw = Math.max(10, Math.round(r.width()));
            int rh = Math.max(9, Math.round(r.height()));
            if (AetherUiRenderer.hit(mx, my, rx - 4, ry - 4, rw + 8, rh + 8)) {
                selectedId = t.id();
                if (event.button() == InputConstants.MOUSE_BUTTON_RIGHT && !t.isBuiltin()) {
                    undoStack.push(client.profiles().active().copy());
                    HudTransform tf = client.profiles().active().layer(t.id());
                    tf.muted = !tf.muted;
                    client.profiles().save();
                    return true;
                }
                if (event.button() == InputConstants.MOUSE_BUTTON_LEFT) {
                    if (isDouble && t.isBuiltin()) {
                        dragging = false;
                        this.setDragging(false);
                        GuiBoundsCapture.setCapturing(false);
                        client.profiles().save();
                        Screen back = (parent instanceof AetheriumDashboardScreen) ? null : parent;
                        Minecraft.getInstance().gui.setScreen(AetheriumDashboardScreen.openModule(back, t.id()));
                        return true;
                    }
                    undoStack.push(client.profiles().active().copy());
                    dragging = true;
                    this.setDragging(true);
                    dragIsBuiltin = t.isBuiltin();
                    dragStartMouseX = (float) mx;
                    dragStartMouseY = (float) my;
                    dragOffsetX = (float) mx - r.x();
                    dragOffsetY = (float) my - r.y();
                    dragStartRectX = r.x();
                    dragStartRectY = r.y();
                    dragSelfW = r.width();
                    dragSelfH = r.height();
                    if (!dragIsBuiltin) {
                        HudTransform tf = client.profiles().active().layer(t.id());
                        dragStartDx = tf.dx;
                        dragStartDy = tf.dy;
                    }
                    return true;
                }
            }
        }
        selectedId = null;
        return super.mouseClicked(event, isDouble);
    }

    private void applyDragAt(AetheriumCompanionClient client, double curMouseX, double curMouseY) {
        if (!dragging || selectedId == null) return;
        float targetX = dragIsBuiltin ? ((float) curMouseX - dragOffsetX) : (dragStartRectX + ((float) curMouseX - dragStartMouseX));
        float targetY = dragIsBuiltin ? ((float) curMouseY - dragOffsetY) : (dragStartRectY + ((float) curMouseY - dragStartMouseY));

        List<HudLayoutMath.Rect> otherRects = new ArrayList<>();
        for (DragTarget t : targets) {
            if (!t.id().equals(selectedId)) otherRects.add(t.rect());
        }

        if (client.profiles().state().snapGrid) {
            lastSnap = HudLayoutMath.snap(targetX, targetY, dragSelfW, dragSelfH, this.width, this.height, otherRects, selectedId, HudLayoutMath.SNAP_THRESHOLD);
            targetX = lastSnap.x();
            targetY = lastSnap.y();
        } else {
            lastSnap = null;
        }

        if (dragIsBuiltin) {
            AetherConfig.ModuleConfig m = client.profiles().active().modules.get(selectedId);
            if (m != null) {
                m.x = HudLayoutMath.clamp(targetX, 0f, Math.max(0f, this.width - dragSelfW));
                m.y = HudLayoutMath.clamp(targetY, 0f, Math.max(0f, this.height - dragSelfH));
            }
        } else {
            HudTransform tf = client.profiles().active().layer(selectedId);
            tf.dx = dragStartDx + (targetX - dragStartRectX);
            tf.dy = dragStartDy + (targetY - dragStartRectY);
        }
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (dragging && selectedId != null) {
            applyDragAt(AetheriumCompanionClient.getInstance(), event.x(), event.y());
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (dragging) {
            dragging = false;
            this.setDragging(false);
            lastSnap = null;
            AetheriumCompanionClient.getInstance().profiles().save();
            return true;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mouseX, double mouseY, double hAmount, double vAmount) {
        if (vAmount == 0.0) return false;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        for (int i = targets.size() - 1; i >= 0; i--) {
            DragTarget t = targets.get(i);
            HudLayoutMath.Rect r = t.rect();
            if (AetherUiRenderer.hit(mouseX, mouseY, Math.round(r.x()) - 4, Math.round(r.y()) - 4, Math.max(18, Math.round(r.width())) + 8, Math.max(14, Math.round(r.height())) + 8)) {
                float step = vAmount > 0 ? 0.08f : -0.08f;
                if (t.isBuiltin()) {
                    AetherConfig.ModuleConfig m = client.profiles().active().modules.get(t.id());
                    if (m != null) m.scale = HudTransform.clampScale(m.scale + step);
                } else {
                    HudTransform tf = client.profiles().active().layer(t.id());
                    tf.scale = HudTransform.clampScale(tf.scale + step);
                }
                client.profiles().save();
                return true;
            }
        }
        return super.mouseScrolled(mouseX, mouseY, hAmount, vAmount);
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (event.key() == InputConstants.KEY_Z && (event.modifiers() & InputConstants.MOD_CONTROL) != 0) {
            undo();
            return true;
        }
        if (selectedId != null) {
            int step = (event.modifiers() & InputConstants.MOD_SHIFT) != 0 ? 5 : 1;
            float nx = 0f, ny = 0f;
            if (event.key() == InputConstants.KEY_LEFT) nx = -step;
            else if (event.key() == InputConstants.KEY_RIGHT) nx = step;
            else if (event.key() == InputConstants.KEY_UP) ny = -step;
            else if (event.key() == InputConstants.KEY_DOWN) ny = step;
            if (nx != 0f || ny != 0f) {
                AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
                AetherConfig.ModuleConfig m = client.profiles().active().modules.get(selectedId);
                if (m != null) {
                    m.x = HudLayoutMath.clamp(m.x + nx, 0f, Math.max(0f, this.width - 16f));
                    m.y = HudLayoutMath.clamp(m.y + ny, 0f, Math.max(0f, this.height - 14f));
                } else {
                    HudTransform tf = client.profiles().active().layer(selectedId);
                    tf.dx += nx;
                    tf.dy += ny;
                }
                client.profiles().save();
                return true;
            }
        }
        return super.keyPressed(event);
    }

    private void undo() {
        if (undoStack.isEmpty()) return;
        AetherConfig prev = undoStack.pop();
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        AetherConfig cur = client.profiles().active();
        cur.modules = prev.modules;
        cur.externalLayers = prev.externalLayers;
        client.profiles().save();
    }
}
