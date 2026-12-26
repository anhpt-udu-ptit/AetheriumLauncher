package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import net.minecraft.client.Camera;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.client.renderer.fog.FogData;
import net.minecraft.client.renderer.fog.FogRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(FogRenderer.class)
public abstract class FogRendererMixin {

    @Inject(method = "setupFog", at = @At("RETURN"))
    private void aetherium$customizeFog(Camera camera, int renderDistanceChunks, DeltaTracker deltaTracker,
                                        float darkenWorldAmount, ClientLevel level,
                                        CallbackInfoReturnable<FogData> cir) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("fog_customizer");
        FogData data = cir.getReturnValue();
        if (cfg == null || !cfg.enabled || data == null) return;

        if (cfg.getBoolParam("disableFog", false)) {
            data.environmentalStart = 1_000_000f;
            data.environmentalEnd = 1_000_000f;
            data.renderDistanceStart = 1_000_000f;
            data.renderDistanceEnd = 1_000_000f;
        } else {
            float mult = Math.max(0.25f, Math.min(5.0f, cfg.getFloatParam("fogScale", 2.0f)));
            data.environmentalStart *= mult;
            data.environmentalEnd *= mult;
            data.renderDistanceStart *= mult;
            data.renderDistanceEnd *= mult;
        }
    }
}
