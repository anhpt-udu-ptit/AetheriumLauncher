package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.Hud;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(Hud.class)
public abstract class HudTranslatorMixin {
    @Shadow private Component title;
    @Shadow private Component subtitle;
    @Shadow private Component overlayMessageString;

    @Unique private Component aetherium$origTitle;
    @Unique private Component aetherium$origSubtitle;
    @Unique private Component aetherium$origOverlay;

    @Inject(method = "extractTitle", at = @At("HEAD"))
    private void aetherium$titleHead(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        aetherium$origTitle = this.title;
        aetherium$origSubtitle = this.subtitle;
        if (!ServerTranslatorService.isSurfaceEnabled("translateHud")) return;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || c.translator() == null) return;
        if (this.title != null) this.title = c.translator().translateComponent(this.title, null);
        if (this.subtitle != null) this.subtitle = c.translator().translateComponent(this.subtitle, null);
    }

    @Inject(method = "extractTitle", at = @At("TAIL"))
    private void aetherium$titleTail(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        this.title = aetherium$origTitle;
        this.subtitle = aetherium$origSubtitle;
        aetherium$origTitle = null;
        aetherium$origSubtitle = null;
    }

    @Inject(method = "extractOverlayMessage", at = @At("HEAD"))
    private void aetherium$overlayHead(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        aetherium$origOverlay = this.overlayMessageString;
        if (!ServerTranslatorService.isSurfaceEnabled("translateHud")) return;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || c.translator() == null) return;
        if (this.overlayMessageString != null) {
            this.overlayMessageString = c.translator().translateComponent(this.overlayMessageString, null);
        }
    }

    @Inject(method = "extractOverlayMessage", at = @At("TAIL"))
    private void aetherium$overlayTail(GuiGraphicsExtractor g, DeltaTracker delta, CallbackInfo ci) {
        this.overlayMessageString = aetherium$origOverlay;
        aetherium$origOverlay = null;
    }

    @ModifyArg(
            method = "extractScoreboardSidebar",
            at = @At(
                    value = "INVOKE",
                    target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;text(Lnet/minecraft/client/gui/Font;Lnet/minecraft/network/chat/Component;IIIZ)V"
            ),
            index = 1,
            require = 0
    )
    private Component aetherium$translateScoreboardText(Component original) {
        if (original == null || !ServerTranslatorService.isSurfaceEnabled("translateHud")) return original;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || c.translator() == null) return original;
        return c.translator().translateComponent(original, null);
    }
}
