package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.modules.FreelookModule;
import com.aetherium.companion.platform.modules.ZoomModule;
import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.MouseHandler;
import net.minecraft.client.input.MouseButtonInfo;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(MouseHandler.class)
public abstract class MouseHandlerMixin {

    @Shadow
    @Final
    private Minecraft minecraft;

    @Shadow
    private double accumulatedDX;

    @Shadow
    private double accumulatedDY;

    @Inject(method = "onButton", at = @At("HEAD"))
    private void aetherium$recordCps(long window, MouseButtonInfo buttonInfo, int action, CallbackInfo ci) {
        if (action == 1 && minecraft.gui != null && minecraft.gui.screen() == null) {
            AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
            if (client != null) {
                long now = System.nanoTime();
                int btn = buttonInfo.button();
                if (btn == InputConstants.MOUSE_BUTTON_LEFT) {
                    client.cps().recordLeftClick(now);
                } else if (btn == InputConstants.MOUSE_BUTTON_RIGHT) {
                    client.cps().recordRightClick(now);
                }
            }
        }
    }

    @Inject(method = "onScroll", at = @At("HEAD"), cancellable = true)
    private void aetherium$zoomScroll(long window, double xOffset, double yOffset, CallbackInfo ci) {
        if (ZoomModule.isZooming() && minecraft.gui.screen() == null && yOffset != 0.0) {
            ZoomModule.onScroll(yOffset);
            ci.cancel();
        }
    }

    @Inject(method = "turnPlayer", at = @At("HEAD"), cancellable = true)
    private void aetherium$handleFreelookOrZoomTurn(double elapsedTime, CallbackInfo ci) {
        if (FreelookModule.isActive() && minecraft.gui.screen() == null) {
            double sens = minecraft.options.sensitivity().get() * 0.6 + 0.2;
            double mult = sens * sens * sens * 8.0 * 0.15;
            FreelookModule.addRotation((float) (accumulatedDX * mult), (float) (accumulatedDY * mult));
            accumulatedDX = 0.0;
            accumulatedDY = 0.0;
            ci.cancel();
            return;
        }
        if (ZoomModule.isZooming() && minecraft.gui.screen() == null) {
            double scale = ZoomModule.getSensitivityMultiplier();
            accumulatedDX *= scale;
            accumulatedDY *= scale;
        }
    }
}
