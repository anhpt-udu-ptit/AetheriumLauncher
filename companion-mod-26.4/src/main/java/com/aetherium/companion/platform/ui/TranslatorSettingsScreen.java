package com.aetherium.companion.platform.ui;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;

import java.util.List;

/**
 * In-game configuration screen for Aetherium Server Translator (opened via Right Shift or /aetherium config).
 */
public final class TranslatorSettingsScreen extends Screen {
    private static final List<String[]> TARGET_LANGS = List.of(
            new String[]{"auto", "Auto"},
            new String[]{"vi", "Tiếng Việt"},
            new String[]{"en", "English"},
            new String[]{"zh-CN", "中文"},
            new String[]{"ja", "日本語"},
            new String[]{"ko", "한국어"},
            new String[]{"th", "ไทย"},
            new String[]{"id", "Bahasa"},
            new String[]{"fr", "Français"},
            new String[]{"de", "Deutsch"},
            new String[]{"es", "Español"},
            new String[]{"ru", "Русский"}
    );

    private static final List<String> FONT_MODES = List.of("auto", "ascii", "default_font");

    private final Screen parent;
    private boolean cacheClearedNotice = false;

    public TranslatorSettingsScreen(Screen parent) {
        super(Component.literal("Aetherium Translator Settings"));
        this.parent = parent;
    }

    private AetherConfig.ModuleConfig cfg() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || client.profiles() == null) return null;
        return client.profiles().active().modules.computeIfAbsent("server_translator", k -> {
            AetherConfig.ModuleConfig m = new AetherConfig.ModuleConfig();
            m.enabled = true;
            return m;
        });
    }

    private void save() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client != null && client.profiles() != null) {
            client.profiles().save();
        }
    }

    private boolean isVi() {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        return client != null && client.isVietnamese();
    }

    @Override
    protected void init() {
        AetherConfig.ModuleConfig c = cfg();
        if (c == null) return;
        boolean vi = isVi();

        int btnW = 166;
        int btnH = 20;
        int gapX = 12;
        int gapY = 26;
        int leftX = this.width / 2 - btnW - gapX / 2;
        int rightX = this.width / 2 + gapX / 2;
        int startY = Math.max(48, this.height / 2 - 78);

        // Row 1: Enabled | Target Language
        addRenderableWidget(Button.builder(enabledLabel(c, vi), b -> {
            c.enabled = !c.enabled;
            save();
            b.setMessage(enabledLabel(c, isVi()));
        }).bounds(leftX, startY, btnW, btnH).build());

        addRenderableWidget(Button.builder(langLabel(c, vi), b -> {
            String cur = c.getParam("targetLang", "auto");
            int idx = 0;
            for (int i = 0; i < TARGET_LANGS.size(); i++) {
                if (TARGET_LANGS.get(i)[0].equalsIgnoreCase(cur)) {
                    idx = (i + 1) % TARGET_LANGS.size();
                    break;
                }
            }
            c.setParam("targetLang", TARGET_LANGS.get(idx)[0]);
            save();
            b.setMessage(langLabel(c, isVi()));
        }).bounds(rightX, startY, btnW, btnH).build());

        // Row 2: Chat Mode | NPC/Server Only
        addRenderableWidget(Button.builder(chatModeLabel(c, vi), b -> {
            String next = "auto".equalsIgnoreCase(c.getParam("chatMode", "auto")) ? "button" : "auto";
            c.setParam("chatMode", next);
            save();
            b.setMessage(chatModeLabel(c, isVi()));
        }).bounds(leftX, startY + gapY, btnW, btnH).build());

        addRenderableWidget(Button.builder(boolLabel(vi ? "Chỉ NPC/Server" : "NPC/Server Only", c.getBoolParam("npcServerOnly", false), vi), b -> {
            boolean next = !c.getBoolParam("npcServerOnly", false);
            c.setParam("npcServerOnly", String.valueOf(next));
            save();
            b.setMessage(boolLabel(vi ? "Chỉ NPC/Server" : "NPC/Server Only", next, vi));
        }).bounds(rightX, startY + gapY, btnW, btnH).build());

        // Row 3: HUD & NPC Dialogue | GUI / Menu
        addRenderableWidget(Button.builder(boolLabel(vi ? "Dịch HUD & NPC" : "HUD & NPC Dialog", c.getBoolParam("translateHud", true), vi), b -> {
            boolean next = !c.getBoolParam("translateHud", true);
            c.setParam("translateHud", String.valueOf(next));
            save();
            b.setMessage(boolLabel(vi ? "Dịch HUD & NPC" : "HUD & NPC Dialog", next, vi));
        }).bounds(leftX, startY + gapY * 2, btnW, btnH).build());

        addRenderableWidget(Button.builder(boolLabel(vi ? "Dịch GUI / Menu" : "GUI / Menus", c.getBoolParam("translateGui", true), vi), b -> {
            boolean next = !c.getBoolParam("translateGui", true);
            c.setParam("translateGui", String.valueOf(next));
            save();
            b.setMessage(boolLabel(vi ? "Dịch GUI / Menu" : "GUI / Menus", next, vi));
        }).bounds(rightX, startY + gapY * 2, btnW, btnH).build());

        // Row 4: Tooltips | Custom Server Font Mode
        addRenderableWidget(Button.builder(boolLabel(vi ? "Dịch Tooltip" : "Item Tooltips", c.getBoolParam("translateTooltips", true), vi), b -> {
            boolean next = !c.getBoolParam("translateTooltips", true);
            c.setParam("translateTooltips", String.valueOf(next));
            save();
            b.setMessage(boolLabel(vi ? "Dịch Tooltip" : "Item Tooltips", next, vi));
        }).bounds(leftX, startY + gapY * 3, btnW, btnH).build());

        addRenderableWidget(Button.builder(fontModeLabel(c, vi), b -> {
            String cur = c.getParam("customFontMode", "auto");
            int idx = (FONT_MODES.indexOf(cur.toLowerCase()) + 1) % FONT_MODES.size();
            c.setParam("customFontMode", FONT_MODES.get(idx));
            save();
            b.setMessage(fontModeLabel(c, isVi()));
        }).bounds(rightX, startY + gapY * 3, btnW, btnH).build());

        // Row 5: Clear Cache | Save & Close
        addRenderableWidget(Button.builder(
                Component.literal(cacheClearedNotice
                        ? (vi ? "Đã xóa Cache!" : "Cache Cleared!")
                        : (vi ? "Xóa Cache dịch" : "Clear Cache")),
                b -> {
                    AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
                    ServerTranslatorService svc = client != null ? client.translator() : null;
                    if (svc != null && svc.cache() != null) {
                        svc.cache().clear();
                    }
                    cacheClearedNotice = true;
                    b.setMessage(Component.literal(vi ? "Đã xóa Cache!" : "Cache Cleared!"));
                }).bounds(leftX, startY + gapY * 4 + 10, btnW, btnH).build());

        addRenderableWidget(Button.builder(
                Component.literal(vi ? "Lưu & Đóng" : "Save & Close"),
                b -> onClose()
        ).bounds(rightX, startY + gapY * 4 + 10, btnW, btnH).build());
    }

    private Component enabledLabel(AetherConfig.ModuleConfig c, boolean vi) {
        return boolLabel(vi ? "Trạng thái dịch" : "Translator", c.enabled, vi);
    }

    private Component boolLabel(String title, boolean on, boolean vi) {
        String state = on ? (vi ? "BẬT" : "ON") : (vi ? "TẮT" : "OFF");
        return Component.literal(title + ": " + state);
    }

    private Component langLabel(AetherConfig.ModuleConfig c, boolean vi) {
        String code = c.getParam("targetLang", "auto");
        String display = code;
        for (String[] pair : TARGET_LANGS) {
            if (pair[0].equalsIgnoreCase(code)) {
                display = pair[1] + " (" + pair[0] + ")";
                break;
            }
        }
        return Component.literal((vi ? "Ngôn ngữ: " : "Target: ") + display);
    }

    private Component chatModeLabel(AetherConfig.ModuleConfig c, boolean vi) {
        boolean auto = "auto".equalsIgnoreCase(c.getParam("chatMode", "auto"));
        String mode = auto ? (vi ? "Tự động" : "Auto") : (vi ? "Nút [Dịch]" : "Button");
        return Component.literal((vi ? "Chat: " : "Chat: ") + mode);
    }

    private Component fontModeLabel(AetherConfig.ModuleConfig c, boolean vi) {
        String mode = c.getParam("customFontMode", "auto").toLowerCase();
        String label = switch (mode) {
            case "ascii" -> vi ? "Không dấu" : "ASCII";
            case "default_font" -> vi ? "Font chuẩn" : "Default Font";
            default -> vi ? "Tự động" : "Auto";
        };
        return Component.literal((vi ? "Font Server: " : "Server Font: ") + label);
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor g) {
        super.extractRenderState(g);
        boolean vi = isVi();
        int topY = Math.max(20, this.height / 2 - 104);
        g.centeredText(
                this.font,
                Component.literal(vi ? "Cài đặt Dịch Aetherium" : "Aetherium Translator Settings"),
                this.width / 2,
                topY,
                0xFFFFFFFF
        );
        g.centeredText(
                this.font,
                Component.literal(vi
                        ? "Right Shift: Mở cài đặt | J: Bật/Tắt nhanh | /aetherium lang <mã>"
                        : "Right Shift: Settings | J: Quick Toggle | /aetherium lang <code>"),
                this.width / 2,
                this.height - 24,
                0xFF94A3B8
        );
    }

    @Override
    public void onClose() {
        save();
        if (this.minecraft != null) {
            this.minecraft.gui.setScreen(this.parent);
        }
    }
}
