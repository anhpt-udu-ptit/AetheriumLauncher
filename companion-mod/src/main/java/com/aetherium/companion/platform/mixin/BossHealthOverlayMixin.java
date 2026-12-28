package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.gui.components.BossHealthOverlay;
import net.minecraft.network.chat.Component;
import net.minecraft.world.BossEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(BossHealthOverlay.class)
public abstract class BossHealthOverlayMixin {
    @Redirect(
            method = "extractRenderState",
            at = @At(
                    value = "INVOKE",
                    target = "Lnet/minecraft/world/BossEvent;getName()Lnet/minecraft/network/chat/Component;"
            ),
            require = 0
    )
    private Component aetherium$translateBossName(BossEvent event) {
        Component name = event.getName();
        if (name == null || !ServerTranslatorService.isSurfaceEnabled("translateHud")) return name;
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null || c.translator() == null) return name;
        return c.translator().translateComponent(name, null);
    }
}
