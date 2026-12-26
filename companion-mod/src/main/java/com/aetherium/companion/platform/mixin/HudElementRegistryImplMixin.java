package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.hud.AetheriumHudInterceptor;
import net.fabricmc.fabric.api.client.rendering.v1.hud.HudElement;
import net.fabricmc.fabric.impl.client.rendering.hud.HudElementRegistryImpl;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = HudElementRegistryImpl.class, remap = false)
public abstract class HudElementRegistryImplMixin {

    @Inject(method = "addFirst", at = @At("HEAD"))
    private static void aetherium$onAddFirst(Identifier id, HudElement element, CallbackInfo ci) {
        AetheriumHudInterceptor.recordLayerId(id);
    }

    @Inject(method = "addLast", at = @At("HEAD"))
    private static void aetherium$onAddLast(Identifier id, HudElement element, CallbackInfo ci) {
        AetheriumHudInterceptor.recordLayerId(id);
    }

    @Inject(method = "attachElementBefore", at = @At("HEAD"))
    private static void aetherium$onAttachBefore(Identifier beforeThis, Identifier id, HudElement element, CallbackInfo ci) {
        AetheriumHudInterceptor.recordLayerId(id);
    }

    @Inject(method = "attachElementAfter", at = @At("HEAD"))
    private static void aetherium$onAttachAfter(Identifier afterThis, Identifier id, HudElement element, CallbackInfo ci) {
        AetheriumHudInterceptor.recordLayerId(id);
    }
}
