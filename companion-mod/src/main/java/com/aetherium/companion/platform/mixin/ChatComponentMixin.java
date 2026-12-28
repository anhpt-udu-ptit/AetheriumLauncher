package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.aetherium.companion.core.translator.TranslationGlossary;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.gui.components.ChatComponent;
import net.minecraft.client.multiplayer.chat.GuiMessage;
import net.minecraft.client.multiplayer.chat.GuiMessageTag;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MessageSignature;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.List;

@Mixin(ChatComponent.class)
public abstract class ChatComponentMixin {
    @Shadow @Final private List<GuiMessage> allMessages;
    @Shadow protected abstract void refreshTrimmedMessages();

    @Inject(method = "addServerSystemMessage", at = @At("TAIL"))
    private void aetherium$translateServerMsg(Component message, CallbackInfo ci) {
        aetherium$translateLatest(false);
    }

    @Inject(method = "addPlayerMessage", at = @At("TAIL"))
    private void aetherium$translatePlayerMsg(Component message, MessageSignature signature, GuiMessageTag tag, CallbackInfo ci) {
        aetherium$translateLatest(true);
    }

    @Unique
    private void aetherium$translateLatest(boolean isPlayerChat) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || client.translator() == null || allMessages == null || allMessages.isEmpty()) return;
        AetherConfig.ModuleConfig cfg = ServerTranslatorService.getModuleConfig();
        if (cfg == null || !cfg.enabled || !cfg.getBoolParam("translateChat", true)) return;
        if (isPlayerChat && cfg.getBoolParam("npcServerOnly", false)) return;

        final GuiMessage orig = allMessages.getFirst();
        if (orig == null || orig.content() == null) return;
        final String plain = orig.content().getString();
        if (cfg.getBoolParam("npcServerOnly", false) && (isPlayerChat || ServerTranslatorService.isLikelyPlayerChat(plain))) {
            return;
        }
        final ServerTranslatorService svc = client.translator();
        final String targetLang = svc.resolveTargetLang(cfg);
        if (TranslationGlossary.shouldSkip(plain, targetLang)) return;

        final boolean vi = client.isVietnamese();
        final String chatMode = cfg.getParam("chatMode", "button");
        final boolean isAuto = "auto".equalsIgnoreCase(chatMode);
        final GuiMessage[] ref = {orig};

        final int msgId = svc.registerChatEntry(orig.content(), isAuto, nextContent -> {
            if (nextContent == null || allMessages == null) return;
            for (int i = 0; i < Math.min(allMessages.size(), 96); i++) {
                if (allMessages.get(i) == ref[0]) {
                    GuiMessage replacement = new GuiMessage(orig.addedTime(), nextContent, orig.signature(), orig.source(), orig.tag());
                    allMessages.set(i, replacement);
                    ref[0] = replacement;
                    refreshTrimmedMessages();
                    break;
                }
            }
        });

        if (isAuto) {
            Component immediate = svc.translateComponent(orig.content(), () -> {
                Component updated = svc.translateComponent(orig.content(), null);
                if (updated == null || allMessages == null) return;
                Component withBtn = svc.buildChatWithButton(updated, msgId, true, vi);
                for (int i = 0; i < Math.min(allMessages.size(), 96); i++) {
                    if (allMessages.get(i) == ref[0]) {
                        GuiMessage replacement = new GuiMessage(orig.addedTime(), withBtn, orig.signature(), orig.source(), orig.tag());
                        allMessages.set(i, replacement);
                        ref[0] = replacement;
                        refreshTrimmedMessages();
                        break;
                    }
                }
            });
            Component withBtn = svc.buildChatWithButton(immediate != null ? immediate : orig.content(), msgId, true, vi);
            GuiMessage first = new GuiMessage(orig.addedTime(), withBtn, orig.signature(), orig.source(), orig.tag());
            allMessages.set(0, first);
            ref[0] = first;
            refreshTrimmedMessages();
        } else {
            // Default "button" mode: 0 HTTP requests until user clicks [Dịch] / [TR]
            Component withBtn = svc.buildChatWithButton(orig.content(), msgId, false, vi);
            GuiMessage first = new GuiMessage(orig.addedTime(), withBtn, orig.signature(), orig.source(), orig.tag());
            allMessages.set(0, first);
            ref[0] = first;
            refreshTrimmedMessages();
        }
    }
}
