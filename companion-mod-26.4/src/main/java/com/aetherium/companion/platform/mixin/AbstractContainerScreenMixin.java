package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.translator.ServerTranslatorService;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.ModifyArg;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.List;

@Mixin(AbstractContainerScreen.class)
public abstract class AbstractContainerScreenMixin {
    @Shadow protected Slot hoveredSlot;
    @Shadow protected abstract List<Component> getTooltipFromContainerItem(ItemStack stack);

    @ModifyArg(
            method = "extractLabels",
            at = @At(
                    value = "INVOKE",
                    target = "Lnet/minecraft/client/gui/GuiGraphicsExtractor;text(Lnet/minecraft/client/gui/Font;Lnet/minecraft/network/chat/Component;IIIZ)V"
            ),
            index = 1,
            require = 0
    )
    private Component aetherium$translateContainerLabel(Component original) {
        if (original == null || !ServerTranslatorService.isSurfaceEnabled("translateGui")) return original;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || client.translator() == null) return original;
        return client.translator().translateComponent(original, null);
    }

    @Inject(method = "keyPressed", at = @At("HEAD"), cancellable = true)
    private void aetherium$handleTooltipHotkeys(KeyEvent event, CallbackInfoReturnable<Boolean> cir) {
        if (!ServerTranslatorService.isSurfaceEnabled("translateTooltips")) return;
        if (hoveredSlot == null || !hoveredSlot.hasItem()) return;
        if (((Screen) (Object) this).getFocused() instanceof EditBox) return;
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || client.translator() == null) return;

        int key = event.key();
        int kGoogle = AetheriumCompanionClient.getKeyCode(client.keyTranslateGoogle());
        int kAi = AetheriumCompanionClient.getKeyCode(client.keyTranslateAi());
        int kRevert = AetheriumCompanionClient.getKeyCode(client.keyRevertTranslation());

        if (key == kGoogle || key == kAi || key == kRevert) {
            List<Component> rawLines = getTooltipFromContainerItem(hoveredSlot.getItem());
            // Strip appended hotkey hint line if present
            if (rawLines != null && !rawLines.isEmpty()) {
                String last = rawLines.get(rawLines.size() - 1).getString();
                if (last.contains("[") && (last.contains("Google") || last.contains("Original") || last.contains("gốc"))) {
                    rawLines = rawLines.subList(0, rawLines.size() - 1);
                }
            }
            String itemKey = ServerTranslatorService.makeTooltipKey(rawLines);
            if (key == kRevert) {
                client.translator().revertTooltip(itemKey);
            } else if (key == kAi) {
                client.translator().requestTooltipTranslation(itemKey, rawLines, "ai");
            } else {
                client.translator().requestTooltipTranslation(itemKey, rawLines, "free");
            }
            cir.setReturnValue(true);
        }
    }

    @Inject(method = "getTooltipFromContainerItem", at = @At("RETURN"), cancellable = true)
    private void aetherium$translateTooltip(ItemStack stack, CallbackInfoReturnable<List<Component>> cir) {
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
