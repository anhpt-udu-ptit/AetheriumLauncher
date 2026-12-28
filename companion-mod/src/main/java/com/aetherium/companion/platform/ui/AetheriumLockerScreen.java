package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticCategory;
import com.aetherium.companion.core.cosmetics.CosmeticItem;
import com.aetherium.companion.core.cosmetics.CosmeticLoadout;
import com.aetherium.companion.core.cosmetics.CosmeticManager;
import com.aetherium.companion.core.theme.AetherTheme;
import com.aetherium.companion.platform.cosmetics.AetheriumCosmeticLayer;
import com.aetherium.companion.platform.cosmetics.CosmeticTextureRegistry;
import com.aetherium.companion.platform.cosmetics.PlayerSkinHelper;
import com.aetherium.companion.platform.cosmetics.PublicCapeProvider;
import com.aetherium.companion.platform.render.AetherUiRenderer;
import com.aetherium.companion.platform.render.AetheriumIconAtlas;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.core.ClientAsset;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.player.PlayerSkin;
import net.minecraft.world.entity.player.PlayerModelType;
import org.joml.Quaternionf;
import org.joml.Vector3f;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Lunar-Client-style 3-column Cosmetic Locker with live 360° rotatable 3D player loadout preview.
 */
public final class AetheriumLockerScreen extends Screen {
    private enum NavTab { ALL, CLOAK, HEADWEAR, BODYWEAR, AURA, PET, OUTFITS }

    private final Screen parent;
    private net.minecraft.client.gui.Font font;
    private NavTab activeTab = NavTab.ALL;
    private String activeCollection = "ALL";
    private boolean filterAnimatedOnly = false;
    private boolean filterEquippedOnly = false;
    private CosmeticItem hoveredItem = null;
    private String searchQuery = "";
    private boolean searchFocused = false;
    private double scrollY = 0.0;
    private double maxScrollY = 0.0;

    private float previewYawDeg = 180f;
    private float previewPitchDeg = 0f;
    private boolean rotatingPreview = false;
    private double lastRotX = 0.0;
    private double lastRotY = 0.0;
    private long lastFrameNs = 0L;
    private final AvatarRenderState previewState = new AvatarRenderState();
    private final AvatarRenderState[] cardStates = new AvatarRenderState[24];

    private String statusToast = "";
    private long toastExpireMs = 0L;
    private long lastCapePollMs = 0L;

    private int winX, winY, winW, winH;
    private int sideW = 142;
    private int rightW = 224;
    private int gridX, gridY, gridW, gridH;
    private int viewX, viewY, viewW, viewH;

    public AetheriumLockerScreen(Screen parent) {
        super(Component.literal("Aetherium Locker"));
        this.parent = parent;
        for (int i = 0; i < cardStates.length; i++) {
            cardStates[i] = new AvatarRenderState();
        }
    }

    private boolean isVi(AetheriumCompanionClient client) {
        return client.isVietnamese();
    }

    private void showToast(String msg) {
        statusToast = msg;
        toastExpireMs = System.currentTimeMillis() + 2500L;
    }

    private void updateLayout(float uiScale) {
        int vw = AetherUiRenderer.scaledWidth(this.width, uiScale);
        int vh = AetherUiRenderer.scaledHeight(this.height, uiScale);
        winW = Math.min(vw - 20, 820);
        winH = Math.min(vh - 20, 472);
        winX = (vw - winW) / 2;
        winY = (vh - winH) / 2;
        sideW = Math.min(146, winW / 5);
        rightW = Math.min(226, winW * 28 / 100);
        gridX = winX + sideW + 10;
        gridY = winY + 68;
        gridW = winW - sideW - rightW - 22;
        gridH = winH - 100;
        viewX = winX + winW - rightW - 6;
        viewY = winY + 58;
        viewW = rightW - 6;
        viewH = winH - 126;
    }

    @Override
    protected void init() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        updateLayout(client != null ? client.profiles().state().uiScale : 1.0f);
        if (client != null) {
            client.cosmetics().pollCustomCapesIfChanged();
            PublicCapeProvider.requestLocalPlayerCape(minecraft, client.cosmetics());
        }
    }

    @Override
    public void removed() {
        AetheriumCosmeticLayer.clearCardPreviews();
        super.removed();
    }

    @Override
    public void onClose() {
        var client = AetheriumCompanionClient.getInstance();
        client.cosmetics().save();
        com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient
                .publishLocalLoadout(minecraft, client.cosmetics().loadout());
        Minecraft.getInstance().gui.setScreen(parent);
    }

    @Override
    public boolean isPauseScreen() {
        return parent != null && parent.isPauseScreen();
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
        g.fill(0, 0, this.width, this.height, AetherTheme.withAlpha(theme.canvas, 0xA8));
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
        CosmeticManager mgr = client.cosmetics();
        long nowMs = System.currentTimeMillis();
        if (nowMs - lastCapePollMs >= 500L) {
            lastCapePollMs = nowMs;
            if (mgr.pollCustomCapesIfChanged()) {
                showToast(vi ? "Đã cập nhật cape mới!" : "Capes reloaded!");
            }
        }
        CosmeticLoadout loadout = mgr.loadout();

        long nowNs = System.nanoTime();
        float dtSec = lastFrameNs == 0L ? 0.016f : Math.min(0.05f, (nowNs - lastFrameNs) / 1_000_000_000f);
        lastFrameNs = nowNs;
        boolean previewHovered = AetherUiRenderer.hit(smx, smy, viewX, viewY, viewW, viewH);
        if (!rotatingPreview && !previewHovered) {
            previewYawDeg = (previewYawDeg + dtSec * 20.0f) % 360f;
        }

        AetherUiRenderer.beginUiScale(g, this.width, this.height, uiScale);

        // Main shell
        AetherUiRenderer.drawCard(g, theme, winX, winY, winW, winH, false);

        drawLeftSidebar(g, mgr, loadout, theme, vi, smx, smy);
        drawCenterHeader(g, mgr, loadout, theme, vi, smx, smy);
        drawFilterAndCollectionBar(g, mgr, loadout, theme, vi, smx, smy);

        hoveredItem = null;
        AetherUiRenderer.enableScaledScissor(g, this.width, this.height, uiScale, gridX - 2, gridY - 2, gridX + gridW + 2, gridY + gridH + 2);
        if (activeTab == NavTab.OUTFITS) {
            drawOutfitsList(g, mgr, loadout, theme, vi, smx, smy);
        } else {
            drawCosmeticGrid(g, mgr, loadout, theme, vi, smx, smy, uiScale);
        }
        g.disableScissor();

        if (maxScrollY > 1.0) {
            int trackX = gridX + gridW + 3;
            int trackH = gridH;
            int thumbH = Math.max(22, (int) (trackH * (trackH / (trackH + maxScrollY))));
            int thumbY = gridY + (int) ((scrollY / maxScrollY) * (trackH - thumbH));
            g.fill(trackX, gridY, trackX + 2, gridY + trackH, AetherTheme.withAlpha(theme.border, 0x66));
            g.fill(trackX, thumbY, trackX + 2, thumbY + thumbH, AetherTheme.withAlpha(theme.accent, 0xCC));
        }

        drawAttributionBar(g, theme, vi);
        drawRightLoadoutPreview(g, mgr, loadout, theme, vi, smx, smy, uiScale);

        if (!statusToast.isEmpty() && System.currentTimeMillis() < toastExpireMs) {
            int tw = font.width(statusToast) + 20;
            int tx = winX + (winW - tw) / 2;
            int ty = winY + winH - 28;
            AetherUiRenderer.drawRoundedBox(g, tx, ty, tw, 20, 10, 0xEC11131A, theme.accent);
            g.text(font, statusToast, tx + 10, ty + 6, theme.accent, false);
        }

        AetherUiRenderer.endUiScale(g, uiScale);
    }

    private void drawLeftSidebar(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, AetherTheme theme, boolean vi, int mx, int my) {
        g.fill(winX + sideW, winY + 10, winX + sideW + 1, winY + winH - 10, theme.border);
        AetherUiRenderer.drawLogo(g, winX + 12, winY + 12, 18);
        g.text(font, "Locker", winX + 35, winY + 17, theme.textPrimary, false);

        // Clear Master ON/OFF toggle row right below Locker header
        int tRowY = winY + 38;
        boolean masterHov = AetherUiRenderer.hit(mx, my, winX + 8, tRowY, sideW - 16, 24);
        AetherUiRenderer.drawRoundedBox(g, winX + 8, tRowY, sideW - 16, 24, 5,
                masterHov ? theme.hover : theme.elevated,
                loadout.cosmeticsEnabled ? AetherTheme.withAlpha(theme.accent, 0x88) : theme.border);
        g.text(font, vi ? "Hiển thị" : "Cosmetics", winX + 15, AetherUiRenderer.centerTextY(font, tRowY, 24),
                loadout.cosmeticsEnabled ? theme.textPrimary : theme.textMuted, false);
        AetherUiRenderer.drawToggle(g, theme, winX + sideW - 47, tRowY + 3,
                loadout.cosmeticsEnabled, loadout.cosmeticsEnabled ? 1f : 0f, masterHov);

        NavTab[] tabs = NavTab.values();
        int y = winY + 68;
        for (NavTab tab : tabs) {
            boolean sel = tab == activeTab;
            boolean hov = AetherUiRenderer.hit(mx, my, winX + 8, y, sideW - 16, 22);
            if (sel || hov) {
                AetherUiRenderer.drawRoundedBox(g, winX + 8, y, sideW - 16, 22, 6,
                        sel ? theme.accentSoft : theme.hover, sel ? AetherTheme.withAlpha(theme.accent, 0x88) : 0);
            }
            String lbl = tabLabel(tab, mgr, loadout, vi);
            g.text(font, lbl, winX + 16, AetherUiRenderer.centerTextY(y, 22), sel ? theme.accent : (hov ? theme.textPrimary : theme.textSecondary), false);
            CosmeticCategory cat = tabToCategory(tab);
            if (cat != null && loadout.getEquipped(cat) != null) {
                AetherUiRenderer.drawCircle(g, winX + sideW - 18, y + 8, 5, theme.success);
            }
            y += 25;
        }

        // Public capes sync toggle (MinecraftCapes / Cosmetica / OptiFine)
        int py = winY + winH - 60;
        boolean pHov = AetherUiRenderer.hit(mx, my, winX + 10, py, sideW - 20, 20);
        AetherUiRenderer.drawRoundedBox(g, winX + 10, py, sideW - 20, 20, 6,
                loadout.syncPublicCapes ? theme.accentSoft : theme.elevated,
                pHov ? theme.accent : (loadout.syncPublicCapes ? AetherTheme.withAlpha(theme.accent, 0x88) : theme.border));
        String pTxt = vi ? (loadout.syncPublicCapes ? "Cape công khai: ON" : "Cape công khai: OFF")
                : (loadout.syncPublicCapes ? "Public Capes: ON" : "Public Capes: OFF");
        g.text(font, pTxt, winX + 10 + (sideW - 20 - font.width(pTxt)) / 2, AetherUiRenderer.centerTextY(py, 20),
                loadout.syncPublicCapes ? theme.accent : theme.textMuted, false);

        // Open custom capes folder button
        int fy = winY + winH - 34;
        boolean fHov = AetherUiRenderer.hit(mx, my, winX + 10, fy, sideW - 20, 22);
        AetherUiRenderer.drawRoundedBox(g, winX + 10, fy, sideW - 20, 22, 7,
                fHov ? theme.accentSoft : theme.elevated, fHov ? theme.accent : theme.border);
        String fTxt = vi ? "Thư mục Cape PNG" : "Capes Folder";
        g.text(font, fTxt, winX + 10 + (sideW - 20 - font.width(fTxt)) / 2, AetherUiRenderer.centerTextY(fy, 22), fHov ? theme.accent : theme.textPrimary, false);
    }

    private void drawCenterHeader(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, AetherTheme theme, boolean vi, int mx, int my) {
        int sw = Math.max(90, gridW - 76);
        AetherUiRenderer.drawRoundedBox(g, gridX, winY + 12, sw, 22, 8, theme.elevated, searchFocused ? theme.accent : theme.border);
        String ph = vi ? "Tìm cosmetic..." : "Search cosmetics...";
        String cur = searchFocused && (System.currentTimeMillis() / 500 % 2 == 0) ? "_" : "";
        g.text(font, (searchQuery.isEmpty() ? ph : searchQuery) + cur, gridX + 8, AetherUiRenderer.centerTextY(winY + 12, 22),
                searchQuery.isEmpty() ? theme.textMuted : theme.textPrimary, false);

        int bx = gridX + sw + 6;
        int bw = gridW - sw - 6;
        boolean hov = AetherUiRenderer.hit(mx, my, bx, winY + 12, bw, 22);
        AetherUiRenderer.drawRoundedBox(g, bx, winY + 12, bw, 22, 8, hov ? theme.hover : theme.elevated, theme.border);
        String uLbl = vi ? "Gỡ hết" : "Clear";
        g.text(font, uLbl, bx + (bw - font.width(uLbl)) / 2, AetherUiRenderer.centerTextY(winY + 12, 22), hov ? theme.danger : theme.textSecondary, false);
    }

    private List<String> availableCollections(CosmeticManager mgr) {
        CosmeticCategory cat = tabToCategory(activeTab);
        List<CosmeticItem> base = mgr.itemsByCategory(cat);
        List<String> cols = new ArrayList<>();
        cols.add("ALL");
        for (CosmeticItem item : base) {
            String c = item.collection();
            if (c != null && !c.isBlank() && !cols.contains(c)) {
                cols.add(c);
            }
        }
        return cols;
    }

    private void drawFilterAndCollectionBar(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout,
                                            AetherTheme theme, boolean vi, int mx, int my) {
        int barY = winY + 40;
        int barH = 20;
        int cx = gridX;

        // Animated filter chip
        String aLbl = vi ? "Anim" : "Anim";
        int aw = font.width(aLbl) + 12;
        boolean aHov = AetherUiRenderer.hit(mx, my, cx, barY, aw, barH);
        AetherUiRenderer.drawRoundedBox(g, cx, barY, aw, barH, 4,
                filterAnimatedOnly ? theme.accentSoft : (aHov ? theme.hover : theme.elevated),
                filterAnimatedOnly ? theme.accent : theme.border);
        g.text(font, aLbl, cx + 6, AetherUiRenderer.centerTextY(font, barY, barH),
                filterAnimatedOnly ? theme.accent : theme.textSecondary, false);
        cx += aw + 4;

        // Equipped filter chip
        String eLbl = vi ? "Đang mặc" : "Equipped";
        int ew = font.width(eLbl) + 12;
        boolean eHov = AetherUiRenderer.hit(mx, my, cx, barY, ew, barH);
        AetherUiRenderer.drawRoundedBox(g, cx, barY, ew, barH, 4,
                filterEquippedOnly ? theme.accentSoft : (eHov ? theme.hover : theme.elevated),
                filterEquippedOnly ? theme.success : theme.border);
        g.text(font, eLbl, cx + 6, AetherUiRenderer.centerTextY(font, barY, barH),
                filterEquippedOnly ? theme.success : theme.textSecondary, false);
        cx += ew + 6;

        // Collection pills (fit cleanly inside gridW)
        List<String> cols = availableCollections(mgr);
        if (!cols.contains(activeCollection)) activeCollection = "ALL";
        for (String col : cols) {
            String lbl = "ALL".equals(col) ? (vi ? "Mọi bộ" : "All Sets") : col;
            int cw = font.width(lbl) + 10;
            if (cx + cw > gridX + gridW) break;
            boolean sel = col.equals(activeCollection);
            boolean hov = AetherUiRenderer.hit(mx, my, cx, barY, cw, barH);
            AetherUiRenderer.drawRoundedBox(g, cx, barY, cw, barH, 4,
                    sel ? theme.accentSoft : (hov ? theme.hover : theme.elevated),
                    sel ? theme.accent : theme.border);
            g.text(font, lbl, cx + 5, AetherUiRenderer.centerTextY(font, barY, barH),
                    sel ? theme.accent : (hov ? theme.textPrimary : theme.textMuted), false);
            cx += cw + 3;
        }
    }

    private void drawAttributionBar(GuiGraphicsExtractor g, AetherTheme theme, boolean vi) {
        int by = gridY + gridH + 5;
        int bh = 18;
        AetherUiRenderer.drawRoundedBox(g, gridX, by, gridW, bh, 4,
                AetherTheme.withAlpha(theme.elevated, 0xCC), theme.border);
        String msg;
        if (hoveredItem != null) {
            msg = (vi ? "Bộ: " : "Set: ") + hoveredItem.collection()
                    + (vi ? " · Tác giả: " : " · Author: ") + hoveredItem.author()
                    + " (" + hoveredItem.source() + ")";
        } else {
            msg = vi
                    ? "Nguồn: BuiltByBit Free EULA & MCModels · Tác giả: Artillex, EliteCreatures, CUBEES, Nocsy, Grumblin, Nog's, VoxelSpawns, Capella, HeisDevs"
                    : "Credits: BuiltByBit Free EULA & MCModels · Artillex, EliteCreatures, CUBEES, Nocsy, Grumblin, Nog's, VoxelSpawns, Capella, HeisDevs";
        }
        if (font.width(msg) > gridW - 12) {
            msg = font.plainSubstrByWidth(msg, Math.max(20, gridW - 18)) + "…";
        }
        g.text(font, msg, gridX + 6, AetherUiRenderer.centerTextY(font, by, bh), theme.textMuted, false);
    }

    private List<CosmeticItem> filteredItems(CosmeticManager mgr) {
        CosmeticCategory cat = tabToCategory(activeTab);
        List<CosmeticItem> base = mgr.itemsByCategory(cat);
        String q = searchQuery.trim().toLowerCase(Locale.ROOT);
        CosmeticLoadout loadout = mgr.loadout();
        List<CosmeticItem> out = new ArrayList<>();
        for (CosmeticItem item : base) {
            if (!"ALL".equals(activeCollection) && !activeCollection.equals(item.collection())) continue;
            if (filterAnimatedOnly && !item.animated()) continue;
            if (filterEquippedOnly && !loadout.isEquipped(item.id())) continue;
            if (!q.isEmpty()
                    && !item.nameEn().toLowerCase(Locale.ROOT).contains(q)
                    && !item.nameVi().toLowerCase(Locale.ROOT).contains(q)
                    && !item.collection().toLowerCase(Locale.ROOT).contains(q)
                    && !item.author().toLowerCase(Locale.ROOT).contains(q)) {
                continue;
            }
            out.add(item);
        }
        return out;
    }

    private void drawCosmeticGrid(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, AetherTheme theme, boolean vi, int mx, int my, float uiScale) {
        AetheriumCosmeticLayer.clearCardPreviews();
        CosmeticTextureRegistry.ensureMannequinSkin();
        CosmeticTextureRegistry.ensureEmptySkin();

        List<CosmeticItem> items = filteredItems(mgr);
        int cols = 3, gap = 8;
        int cardW = (gridW - gap * (cols - 1)) / cols;
        int cardH = 108;
        int rows = (items.size() + cols - 1) / cols;
        maxScrollY = Math.max(0.0, rows * (cardH + gap) - gridH);
        scrollY = Math.max(0.0, Math.min(scrollY, maxScrollY));

        int slotIdx = 0;
        for (int i = 0; i < items.size(); i++) {
            CosmeticItem item = items.get(i);
            int x = gridX + (i % cols) * (cardW + gap);
            int y = (int) (gridY + (i / cols) * (cardH + gap) - scrollY);
            if (y + cardH < gridY - 2 || y > gridY + gridH + 2) continue;

            boolean eq = loadout.isEquipped(item.id());
            boolean hov = AetherUiRenderer.hit(mx, my, x, y, cardW, cardH);
            if (hov) hoveredItem = item;
            AetherUiRenderer.drawRoundedBox(g, x, y, cardW, cardH, 6,
                    hov ? theme.hover : theme.elevated,
                    eq ? theme.success : (hov ? theme.borderStrong : theme.border));

            // Real 3D Mannequin / 3D Pet preview
            int previewH = cardH - 22;
            AetherUiRenderer.drawGlow(g, x + cardW / 2 - 28, y + previewH / 2 - 28, 56, 56,
                    AetherTheme.withAlpha(item.primaryColor(), eq ? 0x2A : 0x18));
            if (slotIdx < cardStates.length) {
                renderCard3DPreview(g, item, slotIdx, x + 2, y + 2, cardW - 4, previewH, hov, uiScale);
                slotIdx++;
            }

            if (eq) {
                AetherUiRenderer.drawCircle(g, x + cardW - 12, y + 8, 6, theme.success);
            }
            String name = item.name(vi);
            if (font.width(name) > cardW - 12) name = font.plainSubstrByWidth(name, cardW - 16) + "…";
            g.text(font, name, x + (cardW - font.width(name)) / 2, AetherUiRenderer.centerTextY(y + cardH - 20, 18),
                    eq ? 0xFFF3F5F8 : theme.textSecondary, false);
        }
    }

    private void renderCard3DPreview(GuiGraphicsExtractor g, CosmeticItem item, int slotIdx, int x, int y, int w, int h, boolean hovered, float uiScale) {
        try {
            int y0 = Math.max(gridY, y);
            int y1 = Math.min(gridY + gridH, y + h);
            if (y1 - y0 < 16) return;

            AvatarRenderState st = cardStates[slotIdx];
            int entityId = AetheriumCosmeticLayer.CARD_PREVIEW_BASE_ID - slotIdx;
            st.id = entityId;
            st.isInvisible = false;
            st.isSpectator = false;
            st.lightCoords = 0x00F000F0;
            st.scale = 1.0f;
            st.ageScale = 1.0f;
            st.boundingBoxWidth = 0.6f;
            st.boundingBoxHeight = 1.8f;
            st.showHat = true;
            st.showJacket = true;
            st.showLeftSleeve = true;
            st.showRightSleeve = true;
            st.showLeftPants = true;
            st.showRightPants = true;
            st.ageInTicks = (System.currentTimeMillis() % 100_000L) / 50.0f;

            boolean isPet = item.category() == CosmeticCategory.PET;
            boolean isCloak = item.category() == CosmeticCategory.CLOAK;
            boolean isWings = item.category() == CosmeticCategory.BODYWEAR;
            boolean isHead = item.category() == CosmeticCategory.HEADWEAR;

            Identifier bodyTex = isPet ? CosmeticTextureRegistry.EMPTY_SKIN_ID : CosmeticTextureRegistry.MANNEQUIN_SKIN_ID;
            ClientAsset.Texture capeAsset = null;
            if (isCloak) {
                if (item.isMojangOriginalCape()) {
                    capeAsset = PlayerSkinHelper.getLocalSkin(minecraft).cape();
                } else {
                    Identifier capeTex = CosmeticTextureRegistry.getCapeTexture(item);
                    if (capeTex != null) capeAsset = new ClientAsset.ResourceTexture(capeTex, capeTex);
                }
            }
            st.skin = new PlayerSkin(
                    new ClientAsset.ResourceTexture(bodyTex, bodyTex),
                    capeAsset,
                    null,
                    PlayerModelType.WIDE,
                    true
            );
            st.showCape = isCloak && capeAsset != null;

            if (!isCloak) {
                AetheriumCosmeticLayer.setCardPreview(entityId, item);
            } else {
                AetheriumCosmeticLayer.setCardPreview(entityId, null);
            }

            float wiggle = hovered ? (float) Math.sin(System.currentTimeMillis() / 320.0) * 14f : 0f;
            float yaw;
            float pitch;
            float entScale;
            Vector3f offset;
            if (isCloak) {
                yaw = 28f + wiggle;
                pitch = 0f;
                entScale = 30f;
                offset = new Vector3f(0f, 0.94f, 0f);
            } else if (isWings) {
                yaw = 26f + wiggle;
                pitch = 0f;
                entScale = 27f;
                offset = new Vector3f(0f, 0.96f, 0f);
            } else if (isHead) {
                yaw = 156f + wiggle;
                pitch = 4f;
                entScale = 44f;
                offset = new Vector3f(0f, 1.46f, 0f);
            } else if (isPet) {
                yaw = 148f + wiggle * 1.4f;
                pitch = 8f;
                entScale = 58f;
                offset = new Vector3f(0f, 0.72f, 0f);
            } else {
                // Aura full mannequin
                yaw = 158f + wiggle;
                pitch = 0f;
                entScale = 28f;
                offset = new Vector3f(0f, 0.94f, 0f);
            }

            Quaternionf rot = new Quaternionf()
                    .rotateX((float) Math.toRadians(pitch))
                    .rotateZ((float) Math.PI)
                    .rotateY((float) Math.toRadians(yaw));
            int sx0 = Math.round(x * uiScale);
            int sy0 = Math.round(y0 * uiScale);
            int sx1 = Math.round((x + w) * uiScale);
            int sy1 = Math.round(y1 * uiScale);
            g.entity(st, entScale * uiScale, offset, rot, null, sx0, sy0, sx1, sy1);
        } catch (Throwable ignored) {}
    }

    private void drawOutfitsList(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, AetherTheme theme, boolean vi, int mx, int my) {
        List<String> outfits = loadout.listOutfits();
        maxScrollY = Math.max(0.0, (outfits.size() + 1) * 42 - gridH);
        int y = (int) (gridY - scrollY);
        for (String name : outfits) {
            boolean active = name.equals(loadout.activeOutfit);
            boolean hov = AetherUiRenderer.hit(mx, my, gridX, y, gridW, 36);
            AetherUiRenderer.drawRoundedBox(g, gridX, y, gridW, 36, 8, hov ? theme.hover : theme.elevated,
                    active ? theme.success : theme.border);
            g.text(font, name, gridX + 12, y + 14, active ? theme.success : theme.textPrimary, false);
            int rx = gridX + gridW - 10;
            if (outfits.size() > 1) {
                int dw = font.width(vi ? "Xóa" : "Delete") + 12;
                rx -= dw;
                AetherUiRenderer.drawRoundedBox(g, rx, y + 8, dw, 20, 6, theme.surface, theme.border);
                g.text(font, vi ? "Xóa" : "Delete", rx + 6, y + 14, theme.danger, false);
                rx -= 6;
            }
            if (!active) {
                int aw = font.width(vi ? "Áp dụng" : "Apply") + 12;
                rx -= aw;
                AetherUiRenderer.drawRoundedBox(g, rx, y + 8, aw, 20, 6, theme.accentSoft, theme.accent);
                g.text(font, vi ? "Áp dụng" : "Apply", rx + 6, y + 14, theme.accent, false);
            }
            y += 42;
        }
        boolean nHov = AetherUiRenderer.hit(mx, my, gridX, y, gridW, 30);
        AetherUiRenderer.drawRoundedBox(g, gridX, y, gridW, 30, 8, nHov ? theme.accentSoft : theme.elevated, theme.accent);
        String add = vi ? "+ Lưu Outfit mới" : "+ Save New Outfit";
        g.text(font, add, gridX + (gridW - font.width(add)) / 2, y + 11, theme.accent, false);
    }

    private void drawRightLoadoutPreview(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, AetherTheme theme, boolean vi, int mx, int my, float uiScale) {
        g.fill(viewX - 5, winY + 10, viewX - 4, winY + winH - 10, theme.border);

        PlayerSkinHelper.drawPlayerHead(g, minecraft, viewX + 4, winY + 12, 16);
        g.text(font, vi ? "Trang bị của bạn" : "Your Loadout", viewX + 25, winY + 16, theme.textPrimary, false);

        // Close button with crisp SDF X icon
        int closeX = winX + winW - 28;
        boolean cHov = AetherUiRenderer.hit(mx, my, closeX, winY + 10, 20, 20);
        AetherUiRenderer.drawRoundedBox(g, closeX, winY + 10, 20, 20, 10, cHov ? theme.danger : theme.elevated, 0);
        AetheriumIconAtlas.drawIcon(g, "ui_close", closeX + 5, winY + 15, 10, cHov ? 0xFFFFFFFF : theme.textSecondary);

        // Active outfit switcher bar
        AetherUiRenderer.drawRoundedBox(g, viewX, winY + 34, viewW, 18, 6, theme.elevated, theme.border);
        g.text(font, loadout.activeOutfit, viewX + (viewW - font.width(loadout.activeOutfit)) / 2, AetherUiRenderer.centerTextY(winY + 34, 18), theme.textPrimary, false);

        // 3D Viewport synced to theme
        AetherUiRenderer.drawRoundedBox(g, viewX, viewY, viewW, viewH, 8, AetherTheme.withAlpha(theme.canvas, 0xD8), theme.border);
        AetherUiRenderer.drawGlow(g, viewX + viewW / 2 - 58, viewY + viewH / 2 - 64, 116, 128,
                AetherTheme.withAlpha(theme.accent, 0x1E));

        render3DPlayerPreview(g, mgr, loadout, uiScale);

        // Quick 180° flip button (inspect cape & wings!) with crisp SDF icon
        int fx = viewX + viewW - 24;
        int fy = viewY + 6;
        boolean fHov = AetherUiRenderer.hit(mx, my, fx, fy, 18, 18);
        AetherUiRenderer.drawRoundedBox(g, fx, fy, 18, 18, 5, fHov ? theme.accentSoft : 0x8811131A, fHov ? theme.accent : theme.border);
        AetheriumIconAtlas.drawIcon(g, "ui_flip", fx + 4, fy + 4, 10, fHov ? theme.accent : 0xFFE2E8F0);

        // Bottom equipped summary
        int sy = viewY + viewH + 8;
        int count = 0;
        for (CosmeticCategory cat : CosmeticCategory.values()) {
            CosmeticItem item = mgr.findById(loadout.getEquipped(cat));
            if (item != null) count++;
        }
        String sum = count + " / 5 " + (vi ? "đang trang bị" : "equipped");
        g.text(font, sum, viewX + (viewW - font.width(sum)) / 2, sy, theme.textSecondary, false);
        String hint = vi ? "Kéo xoay đa hướng · Đúp đặt lại" : "Drag to orbit 3D · Dbl-click reset";
        g.text(font, hint, viewX + (viewW - font.width(hint)) / 2, sy + 14, theme.textMuted, false);
    }

    private void render3DPlayerPreview(GuiGraphicsExtractor g, CosmeticManager mgr, CosmeticLoadout loadout, float uiScale) {
        try {
            PlayerSkin base = PlayerSkinHelper.getLocalSkin(minecraft);
            CosmeticItem cloak = loadout.cosmeticsEnabled ? mgr.findById(loadout.getEquipped(CosmeticCategory.CLOAK)) : null;
            boolean hasCape;
            if (cloak != null && cloak.isMojangOriginalCape()) {
                hasCape = base.cape() != null;
            } else {
                Identifier capeTex = cloak != null ? CosmeticTextureRegistry.getCapeTexture(cloak) : null;
                if (capeTex != null) {
                    base = new PlayerSkin(base.body(), new ClientAsset.ResourceTexture(capeTex, capeTex), base.elytra(), base.model(), base.secure());
                }
                hasCape = capeTex != null;
            }

            previewState.id = AetheriumCosmeticLayer.LOCKER_PREVIEW_ENTITY_ID;
            previewState.skin = base;
            previewState.showCape = hasCape;
            previewState.showHat = true;
            previewState.showJacket = true;
            previewState.showLeftSleeve = true;
            previewState.showRightSleeve = true;
            previewState.showLeftPants = true;
            previewState.showRightPants = true;
            previewState.isInvisible = false;
            previewState.isSpectator = false;
            previewState.lightCoords = 0x00F000F0;
            previewState.scale = 1.0f;
            previewState.ageScale = 1.0f;
            previewState.boundingBoxWidth = 0.6f;
            previewState.boundingBoxHeight = 1.8f;
            previewState.ageInTicks = (System.currentTimeMillis() % 100_000L) / 50.0f;

            // Camera-space pitch FIRST, then upright Z-flip, then model Y-yaw -> stands 100% straight vertical!
            Quaternionf rot = new Quaternionf()
                    .rotateX((float) Math.toRadians(previewPitchDeg))
                    .rotateZ((float) Math.PI)
                    .rotateY((float) Math.toRadians(previewYawDeg));
            // Screen-space entity bounds multiplied by uiScale so model stays dead-center inside scaled viewport
            float entScale = Math.max(48f, Math.min(82f, viewH * 0.34f)) * uiScale;
            int sx0 = Math.round((viewX + 2) * uiScale);
            int sy0 = Math.round((viewY + 2) * uiScale);
            int sx1 = Math.round((viewX + viewW - 2) * uiScale);
            int sy1 = Math.round((viewY + viewH - 2) * uiScale);
            g.entity(previewState, entScale, new Vector3f(0f, 0.95f, 0f), rot, null, sx0, sy0, sx1, sy1);
        } catch (Throwable ignored) {}
    }

    private CosmeticCategory tabToCategory(NavTab tab) {
        return switch (tab) {
            case CLOAK -> CosmeticCategory.CLOAK;
            case HEADWEAR -> CosmeticCategory.HEADWEAR;
            case BODYWEAR -> CosmeticCategory.BODYWEAR;
            case AURA -> CosmeticCategory.AURA;
            case PET -> CosmeticCategory.PET;
            default -> null;
        };
    }

    private String tabLabel(NavTab tab, CosmeticManager mgr, CosmeticLoadout loadout, boolean vi) {
        return switch (tab) {
            case ALL -> (vi ? "Tất cả" : "All") + " (" + mgr.allItems().size() + ")";
            case OUTFITS -> (vi ? "Outfit" : "Fits") + " (" + loadout.listOutfits().size() + ")";
            default -> {
                CosmeticCategory c = tabToCategory(tab);
                yield c.label(vi) + " (" + mgr.itemsByCategory(c).size() + ")";
            }
        };
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean isDouble) {
        if (event.button() != InputConstants.MOUSE_BUTTON_LEFT) return false;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return false;
        float uiScale = client.profiles().state().uiScale;
        updateLayout(uiScale);
        double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
        double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);
        boolean vi = isVi(client);
        CosmeticManager mgr = client.cosmetics();
        CosmeticLoadout loadout = mgr.loadout();

        // Close
        if (AetherUiRenderer.hit(mx, my, winX + winW - 28, winY + 10, 20, 20)) {
            onClose();
            return true;
        }

        // Flip 180° button inside preview
        if (AetherUiRenderer.hit(mx, my, viewX + viewW - 24, viewY + 6, 18, 18)) {
            previewYawDeg = (previewYawDeg + 180f) % 360f;
            previewPitchDeg = 0f;
            return true;
        }
        // Start rotating 3D preview (double-click resets angle)
        if (AetherUiRenderer.hit(mx, my, viewX, viewY, viewW, viewH)) {
            if (isDouble) {
                previewYawDeg = 180f;
                previewPitchDeg = 0f;
                return true;
            }
            rotatingPreview = true;
            lastRotX = mx;
            lastRotY = my;
            return true;
        }

        // Master ON/OFF toggle row
        if (AetherUiRenderer.hit(mx, my, winX + 8, winY + 38, sideW - 16, 24)) {
            loadout.cosmeticsEnabled = !loadout.cosmeticsEnabled;
            mgr.save();
            com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.publishLocalLoadout(minecraft, loadout);
            showToast(loadout.cosmeticsEnabled ? (vi ? "Đã bật Cosmetic" : "Cosmetics ON") : (vi ? "Đã tắt Cosmetic" : "Cosmetics OFF"));
            return true;
        }

        // Left sidebar categories
        int y = winY + 68;
        for (NavTab tab : NavTab.values()) {
            if (AetherUiRenderer.hit(mx, my, winX + 8, y, sideW - 16, 22)) {
                activeTab = tab;
                activeCollection = "ALL";
                scrollY = 0;
                return true;
            }
            y += 25;
        }

        // Public capes sync toggle
        if (AetherUiRenderer.hit(mx, my, winX + 10, winY + winH - 60, sideW - 20, 20)) {
            loadout.syncPublicCapes = !loadout.syncPublicCapes;
            mgr.save();
            if (loadout.syncPublicCapes) {
                PublicCapeProvider.requestLocalPlayerCape(minecraft, mgr);
            }
            showToast(loadout.syncPublicCapes ? (vi ? "Đã bật tải Cape công khai" : "Public capes ON")
                    : (vi ? "Đã tắt tải Cape công khai" : "Public capes OFF"));
            return true;
        }

        // Open capes folder button
        if (AetherUiRenderer.hit(mx, my, winX + 10, winY + winH - 34, sideW - 20, 22)) {
            try {
                Path dir = mgr.capesDir();
                Files.createDirectories(dir);
                String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
                if (os.contains("win")) {
                    new ProcessBuilder("explorer.exe", dir.toAbsolutePath().toString()).start();
                } else if (os.contains("mac")) {
                    new ProcessBuilder("open", dir.toAbsolutePath().toString()).start();
                } else {
                    new ProcessBuilder("xdg-open", dir.toAbsolutePath().toString()).start();
                }
                mgr.rescanCustomCapes();
                showToast(vi ? "Đã mở thư mục config/aetherium/capes" : "Opened config/aetherium/capes");
            } catch (Throwable ignored) {}
            return true;
        }

        // Search box & Clear button
        int sw = Math.max(90, gridW - 76);
        searchFocused = AetherUiRenderer.hit(mx, my, gridX, winY + 12, sw, 22);
        if (AetherUiRenderer.hit(mx, my, gridX + sw + 6, winY + 12, gridW - sw - 6, 22)) {
            loadout.unequipAll();
            mgr.save();
            com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.publishLocalLoadout(minecraft, loadout);
            showToast(vi ? "Đã gỡ toàn bộ Cosmetic" : "Unequipped all cosmetics");
            return true;
        }

        // Filter & Collection bar clicks
        int barY = winY + 40;
        int barH = 20;
        int fcx = gridX;
        int aw = font.width(vi ? "Anim" : "Anim") + 12;
        if (AetherUiRenderer.hit(mx, my, fcx, barY, aw, barH)) {
            filterAnimatedOnly = !filterAnimatedOnly;
            scrollY = 0;
            return true;
        }
        fcx += aw + 4;
        int ew = font.width(vi ? "Đang mặc" : "Equipped") + 12;
        if (AetherUiRenderer.hit(mx, my, fcx, barY, ew, barH)) {
            filterEquippedOnly = !filterEquippedOnly;
            scrollY = 0;
            return true;
        }
        fcx += ew + 6;
        for (String col : availableCollections(mgr)) {
            String lbl = "ALL".equals(col) ? (vi ? "Mọi bộ" : "All Sets") : col;
            int cw = font.width(lbl) + 10;
            if (fcx + cw > gridX + gridW) break;
            if (AetherUiRenderer.hit(mx, my, fcx, barY, cw, barH)) {
                activeCollection = col;
                scrollY = 0;
                return true;
            }
            fcx += cw + 3;
        }

        // Outfits list clicks
        if (activeTab == NavTab.OUTFITS) {
            List<String> outfits = loadout.listOutfits();
            int oy = (int) (gridY - scrollY);
            for (String name : outfits) {
                if (AetherUiRenderer.hit(mx, my, gridX, oy, gridW, 36)) {
                    int rx = gridX + gridW - 10;
                    if (outfits.size() > 1) {
                        int dw = font.width(vi ? "Xóa" : "Delete") + 12;
                        rx -= dw;
                        if (AetherUiRenderer.hit(mx, my, rx, oy + 8, dw, 20)) {
                            loadout.deleteOutfit(name);
                            mgr.save();
                            return true;
                        }
                        rx -= 6;
                    }
                    loadout.loadOutfit(name);
                    mgr.save();
                    showToast("Outfit -> " + name);
                    return true;
                }
                oy += 42;
            }
            if (AetherUiRenderer.hit(mx, my, gridX, oy, gridW, 30)) {
                String name = "Outfit #" + (outfits.size() + 1);
                loadout.saveCurrentToOutfit(name);
                mgr.save();
                showToast((vi ? "Đã lưu " : "Saved ") + name);
                return true;
            }
            return false;
        }

        // Cosmetic cards click -> equip/unequip (matching cardH = 108)
        List<CosmeticItem> items = filteredItems(mgr);
        int cols = 3, gap = 8;
        int cardW = (gridW - gap * (cols - 1)) / cols;
        int cardH = 108;
        for (int i = 0; i < items.size(); i++) {
            CosmeticItem item = items.get(i);
            int x = gridX + (i % cols) * (cardW + gap);
            int cy = (int) (gridY + (i / cols) * (cardH + gap) - scrollY);
            if (AetherUiRenderer.hit(mx, my, x, cy, cardW, cardH)) {
                loadout.toggleEquip(item.category(), item.id());
                mgr.save();
                com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient.publishLocalLoadout(minecraft, loadout);
                return true;
            }
        }
        return false;
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        if (rotatingPreview) {
            AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
            float uiScale = client != null ? client.profiles().state().uiScale : 1.0f;
            double mx = AetherUiRenderer.unscaleX(event.x(), this.width, uiScale);
            double my = AetherUiRenderer.unscaleY(event.y(), this.height, uiScale);
            previewYawDeg = (previewYawDeg + (float) (mx - lastRotX) * 1.15f) % 360f;
            previewPitchDeg = Math.max(-55f, Math.min(55f, previewPitchDeg + (float) (my - lastRotY) * 0.85f));
            lastRotX = mx;
            lastRotY = my;
            return true;
        }
        return super.mouseDragged(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        if (rotatingPreview) {
            rotatingPreview = false;
            return true;
        }
        return super.mouseReleased(event);
    }

    @Override
    public boolean mouseScrolled(double mx, double my, double hAmt, double vAmt) {
        scrollY = Math.max(0.0, Math.min(maxScrollY, scrollY - vAmt * 26.0));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (searchFocused) {
            if (event.key() == InputConstants.KEY_BACKSPACE && !searchQuery.isEmpty()) {
                searchQuery = searchQuery.substring(0, searchQuery.length() - 1);
                return true;
            }
            if (event.key() == InputConstants.KEY_ESCAPE) {
                searchFocused = false;
                return true;
            }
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
