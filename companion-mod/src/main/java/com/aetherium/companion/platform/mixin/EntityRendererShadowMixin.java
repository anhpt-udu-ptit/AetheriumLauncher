package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.perf.TurboPerformanceEngine;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.entity.EntityRenderer;
import net.minecraft.client.renderer.entity.state.EntityRenderState;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(EntityRenderer.class)
public abstract class EntityRendererShadowMixin {

    @Inject(method = "extractShadow", at = @At("HEAD"), cancellable = true)
    private void aetherium$skipDistantShadow(EntityRenderState state, Minecraft mc, Level level, CallbackInfo ci) {
        if (state != null && TurboPerformanceEngine.shouldSkipEntityShadow(state.distanceToCameraSq)) {
            ci.cancel();
        }
    }
}
