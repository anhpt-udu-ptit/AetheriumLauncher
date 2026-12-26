package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.modules.TimeWeatherModule;
import net.minecraft.world.timeline.AttributeTrackSampler;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Invalidates MC 26.3's AttributeTrackSampler tick cache whenever the user changes
 * the Time Changer slider/preset so sky, sun, moon, fog, and lightmap update instantaneously.
 */
@Mixin(AttributeTrackSampler.class)
public abstract class AttributeTrackSamplerMixin {
    @Shadow
    private int cachedTickId;

    @Unique
    private int aetherium$lastTimeHash = Integer.MIN_VALUE;

    @Inject(method = "applyTimeBased", at = @At("HEAD"))
    private void aetherium$invalidateOnTimeChange(Object baseValue, int tickId, CallbackInfoReturnable<Object> cir) {
        int hash = TimeWeatherModule.getStateHash();
        if (hash != aetherium$lastTimeHash) {
            aetherium$lastTimeHash = hash;
            this.cachedTickId = Integer.MIN_VALUE;
        }
    }
}
