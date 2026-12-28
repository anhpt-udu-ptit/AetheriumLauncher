package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.List;

@Mixin(Screen.class)
public abstract class ScreenTooltipMixin {
    @Inject(method = "getTooltipFromItem", at = @At("RETURN"), cancellable = true)
    private static void aetherium$translateTooltip(Minecraft minecraft, ItemStack stack, CallbackInfoReturnable<List<Component>> cir) {
        if (!ServerTranslatorService.isSurfaceEnabled("translateTooltips")) return;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || client.translator() == null) return;
        List<Component> orig = cir.getReturnValue();
        if (orig == null || orig.isEmpty()) return;
        String itemKey = ServerTranslatorService.makeTooltipKey(orig);
        String kG = AetheriumCompanionClient.getKeyLabel(client.keyTranslateGoogle(), "G");
        String kX = AetheriumCompanionClient.getKeyLabel(client.keyTranslateAi(), "X");
        String kV = AetheriumCompanionClient.getKeyLabel(client.keyRevertTranslation(), "V");
        cir.setReturnValue(client.translator().translateTooltipLines(itemKey, orig, client.isVietnamese(), kG, kX, kV));
    }
}
