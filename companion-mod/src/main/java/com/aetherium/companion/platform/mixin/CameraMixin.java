package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.modules.FreelookModule;
import com.aetherium.companion.platform.modules.ZoomModule;
import net.minecraft.client.Camera;
import org.objectweb.asm.Opcodes;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Camera.class)
public abstract class CameraMixin {

    @Shadow
    protected abstract void setRotation(float yRot, float xRot);

    @Inject(method = "calculateFov", at = @At("RETURN"), cancellable = true)
    private void aetherium$applySmoothZoomOrFov(float partialTick, CallbackInfoReturnable<Float> cir) {
        if (ZoomModule.isActiveOrTransitioning()) {
            cir.setReturnValue(ZoomModule.modifyFov(cir.getReturnValueF()));
            return;
        }
        var c = com.aetherium.companion.AetheriumCompanionClient.getInstance();
        if (c != null) {
            var cfg = c.profiles().active().modules.get("fov_changer");
            if (cfg != null && cfg.enabled) {
                if (cfg.getBoolParam("overrideFov", false)) {
                    cir.setReturnValue((float) Math.max(40, Math.min(130, cfg.getIntParam("staticFov", 90))));
                } else if (cfg.getBoolParam("disableDynamicFov", true)) {
                    float base = net.minecraft.client.Minecraft.getInstance().options.fov().get();
                    cir.setReturnValue(base);
                }
            }
        }
    }

    // Inject right after Camera.detached is assigned and BEFORE move(-getMaxZoom(...))
    // so Freelook orbits around the player instead of spinning in place.
    @Inject(
            method = "alignWithEntity",
            at = @At(
                    value = "FIELD",
                    target = "Lnet/minecraft/client/Camera;detached:Z",
                    opcode = Opcodes.PUTFIELD,
                    shift = At.Shift.AFTER
            )
    )
    private void aetherium$applyFreelook(float partialTick, CallbackInfo ci) {
        if (FreelookModule.isActive()) {
            this.setRotation(FreelookModule.getYaw(), FreelookModule.getPitch());
        }
    }
}
