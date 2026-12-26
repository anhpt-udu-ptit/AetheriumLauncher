package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.perf.ParticlePhysicsSetter;
import net.minecraft.client.particle.Particle;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

@Mixin(Particle.class)
public abstract class ParticleAccessorMixin implements ParticlePhysicsSetter {

    @Shadow
    protected boolean hasPhysics;

    @Override
    public void aetherium$disablePhysics() {
        this.hasPhysics = false;
    }
}
