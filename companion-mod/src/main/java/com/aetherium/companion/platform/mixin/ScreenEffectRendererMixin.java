package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.ScreenEffectRenderer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.state.level.PlayerRenderState;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ScreenEffectRenderer.class)
public abstract class ScreenEffectRendererMixin {

    @Inject(method = "submitFire", at = @At("HEAD"))
    private static void aetherium$lowFire(PoseStack poseStack, SubmitNodeCollector collector, TextureAtlasSprite sprite, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("low_fire");
        if (cfg != null && cfg.enabled) {
            float offset = Math.max(0.0f, Math.min(0.60f, cfg.getFloatParam("fireOffset", 0.30f)));
            poseStack.translate(0.0f, -offset, 0.0f);
        }
    }

    @Inject(method = "submitWater", at = @At("HEAD"), cancellable = true)
    private static void aetherium$hideWaterOverlay(PlayerRenderState.WaterOverlay water, PoseStack poseStack, SubmitNodeCollector collector, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("low_fire");
        if (cfg != null && cfg.enabled && cfg.getBoolParam("hideWater", false)) {
            ci.cancel();
        }
    }
}
