package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.LoadingOverlay;
import net.minecraft.server.packs.resources.ReloadInstance;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(LoadingOverlay.class)
public abstract class LoadingOverlayMixin {

    @Shadow
    @Final
    private ReloadInstance reload;

    @Shadow
    private long fadeOutStart;

    @Inject(method = "extractRenderState", at = @At("HEAD"))
    private void aetherium$skipSlowFadeOut(GuiGraphicsExtractor g, int mouseX, int mouseY, float delta, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c != null && c.profiles().state().fastReloadScreen && this.fadeOutStart > 1L && this.reload.isDone()) {
            this.fadeOutStart = 1L;
        }
    }
}
