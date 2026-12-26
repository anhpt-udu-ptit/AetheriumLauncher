package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.perf.ParticlePhysicsSetter;
import com.aetherium.companion.platform.perf.TurboPerformanceEngine;
import net.minecraft.client.particle.Particle;
import net.minecraft.client.particle.ParticleEngine;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ParticleEngine.class)
public abstract class ParticleEngineMixin {

    @Inject(method = "add", at = @At("HEAD"), cancellable = true)
    private void aetherium$throttleParticles(Particle particle, CallbackInfo ci) {
        if (!TurboPerformanceEngine.allowParticleAdd()) {
            ci.cancel();
            return;
        }
        if (particle != null && TurboPerformanceEngine.shouldDisableParticlePhysics()) {
            ((ParticlePhysicsSetter) particle).aetherium$disablePhysics();
        }
    }
}
