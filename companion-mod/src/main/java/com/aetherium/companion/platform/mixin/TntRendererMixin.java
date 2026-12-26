package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.AetherConfig;
import com.mojang.blaze3d.vertex.PoseStack;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.TntRenderer;
import net.minecraft.client.renderer.entity.state.TntRenderState;
import net.minecraft.client.renderer.state.level.CameraRenderState;
import net.minecraft.network.chat.Component;
import net.minecraft.world.phys.Vec3;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.Locale;

@Mixin(TntRenderer.class)
public abstract class TntRendererMixin {

    @Inject(
            method = "submit(Lnet/minecraft/client/renderer/entity/state/TntRenderState;Lcom/mojang/blaze3d/vertex/PoseStack;Lnet/minecraft/client/renderer/SubmitNodeCollector;Lnet/minecraft/client/renderer/state/level/CameraRenderState;)V",
            at = @At("TAIL")
    )
    private void aetherium$renderTntCountdown(TntRenderState state, PoseStack poseStack, SubmitNodeCollector collector,
                                              CameraRenderState cameraState, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || state == null || state.fuseRemainingInTicks <= 0f) return;
        AetherConfig.ModuleConfig cfg = c.profiles().active().modules.get("tnt_countdown");
        if (cfg == null || !cfg.enabled) return;

        float secs = state.fuseRemainingInTicks / 20.0f;
        int col = secs > 2.5f ? 0x4ADE80 : (secs > 1.2f ? 0xFACC15 : 0xF87171);
        String txt = String.format(Locale.ROOT, "%.2fs", secs);
        collector.submitNameTag(poseStack, new Vec3(0.0, 1.15, 0.0), 0,
                Component.literal(txt).withColor(col), true, 0x00F000F0, cameraState);
    }
}
