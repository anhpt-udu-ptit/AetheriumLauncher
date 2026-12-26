package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.GameRenderer;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(GameRenderer.class)
public abstract class GameRendererHurtCamMixin {

    @Inject(method = "bobHurt", at = @At("HEAD"), cancellable = true)
    private void aetherium$cancelHurtCam(CameraRenderState cameraState, PoseStack poseStack, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("no_hurt_cam");
        if (cfg != null && cfg.enabled && cfg.getIntParam("intensity", 0) <= 0) {
            ci.cancel();
        }
    }
}
