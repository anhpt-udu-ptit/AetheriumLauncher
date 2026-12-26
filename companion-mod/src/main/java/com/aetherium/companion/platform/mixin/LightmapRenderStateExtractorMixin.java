package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.modules.FullbrightModule;
import net.minecraft.client.renderer.LightmapRenderStateExtractor;
import net.minecraft.client.renderer.state.LightmapRenderState;
import org.joml.Vector3f;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(LightmapRenderStateExtractor.class)
public abstract class LightmapRenderStateExtractorMixin {

    @Shadow
    private boolean needsUpdate;

    @Unique
    private boolean aetherium$lastEnabled = false;

    @Unique
    private float aetherium$lastStrength = -1.0f;

    @Inject(method = "extract", at = @At("HEAD"))
    private void aetherium$invalidateOnToggle(LightmapRenderState state, float partialTick, CallbackInfo ci) {
        boolean on = FullbrightModule.isEnabled();
        float str = FullbrightModule.getStrengthRatio();
        if (on != aetherium$lastEnabled || Math.abs(str - aetherium$lastStrength) > 0.001f) {
            this.needsUpdate = true;
            aetherium$lastEnabled = on;
            aetherium$lastStrength = str;
        }
    }

    @Inject(method = "extract", at = @At("TAIL"))
    private void aetherium$applyFullbright(LightmapRenderState state, float partialTick, CallbackInfo ci) {
        if (FullbrightModule.isEnabled() && state != null && state.needsUpdate) {
            float ratio = FullbrightModule.getStrengthRatio();
            state.brightness = Math.max(state.brightness, 15.0f * ratio);
            state.nightVisionEffectIntensity = Math.max(state.nightVisionEffectIntensity, ratio);
            state.blockFactor = Math.max(state.blockFactor, 1.5f);
            state.skyFactor = Math.max(state.skyFactor, 1.0f);
            state.ambientColor = new Vector3f(ratio, ratio, ratio);
            if (FullbrightModule.shouldRemoveDarkness()) {
                state.darknessEffectScale = 0.0f;
                state.bossOverlayWorldDarkening = 0.0f;
            }
        }
    }
}
