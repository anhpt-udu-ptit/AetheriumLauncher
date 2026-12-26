package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.modules.TimeWeatherModule;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(Level.class)
public abstract class LevelTimeWeatherMixin {

    @Shadow
    public abstract boolean isClientSide();

    @Inject(method = "getOverworldClockTime", at = @At("HEAD"), cancellable = true)
    private void aetherium$customOverworldTime(CallbackInfoReturnable<Long> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomTimeEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getCustomTime());
        }
    }

    @Inject(method = "getDefaultClockTime", at = @At("HEAD"), cancellable = true)
    private void aetherium$customDefaultTime(CallbackInfoReturnable<Long> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomTimeEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getCustomTime());
        }
    }

    @Inject(method = "getRainLevel", at = @At("HEAD"), cancellable = true)
    private void aetherium$customRain(float partialTick, CallbackInfoReturnable<Float> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomWeatherEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getRainLevel());
        }
    }

    @Inject(method = "getThunderLevel", at = @At("HEAD"), cancellable = true)
    private void aetherium$customThunder(float partialTick, CallbackInfoReturnable<Float> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomWeatherEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getThunderLevel());
        }
    }

    @Inject(method = "isRaining", at = @At("HEAD"), cancellable = true)
    private void aetherium$customIsRaining(CallbackInfoReturnable<Boolean> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomWeatherEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getRainLevel() > 0.2f);
        }
    }

    @Inject(method = "isThundering", at = @At("HEAD"), cancellable = true)
    private void aetherium$customIsThundering(CallbackInfoReturnable<Boolean> cir) {
        if (this.isClientSide() && TimeWeatherModule.isCustomWeatherEnabled()) {
            cir.setReturnValue(TimeWeatherModule.getThunderLevel() > 0.2f);
        }
    }
}
