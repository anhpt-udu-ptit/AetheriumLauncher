package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.perf.TurboPerformanceEngine;
import net.minecraft.client.renderer.blockentity.BlockEntityRenderDispatcher;
import net.minecraft.client.renderer.blockentity.state.BlockEntityRenderState;
import net.minecraft.client.renderer.feature.ModelFeatureRenderer;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(BlockEntityRenderDispatcher.class)
public abstract class BlockEntityRenderDispatcherMixin {

    @Shadow
    private Vec3 cameraPos;

    @Inject(method = "tryExtractRenderState", at = @At("HEAD"), cancellable = true)
    private <E extends BlockEntity, S extends BlockEntityRenderState> void aetherium$turboCullBlockEntity(
            E blockEntity, float partialTick, ModelFeatureRenderer.CrumblingOverlay crumbling, boolean checkFrustum,
            CallbackInfoReturnable<S> cir) {
        if (TurboPerformanceEngine.shouldCullBlockEntity(blockEntity, this.cameraPos)) {
            cir.setReturnValue(null);
        }
    }
}
