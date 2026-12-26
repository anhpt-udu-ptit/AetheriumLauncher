package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.modules.TimeWeatherModule;
import net.minecraft.client.ClientClockManager;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(ClientClockManager.ClientClockInstance.class)
public abstract class ClientClockInstanceMixin {

    @Inject(method = "totalTicks", at = @At("HEAD"), cancellable = true)
    private void aetherium$overrideTotalTicks(CallbackInfoReturnable<Long> cir) {
        if (TimeWeatherModule.isCustomTimeEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getCustomTime());
        }
    }

    @Inject(method = "partialTick", at = @At("HEAD"), cancellable = true)
    private void aetherium$overridePartialTick(CallbackInfoReturnable<Float> cir) {
        if (TimeWeatherModule.isCustomTimeEnabled()) {
            cir.setReturnValue(0.0f);
        }
    }

    @Inject(method = "rate", at = @At("HEAD"), cancellable = true)
    private void aetherium$freezeRate(CallbackInfoReturnable<Float> cir) {
        if (TimeWeatherModule.isCustomTimeEnabled()) {
            cir.setReturnValue(0.0f);
        }
    }
}
