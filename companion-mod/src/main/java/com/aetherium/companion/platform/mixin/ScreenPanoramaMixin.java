package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.render.AetheriumWallpaperManager;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Replaces Minecraft's default rotating panorama across all menus with the user's
 * selected Aetherium custom/anime/external wallpaper (unless set to "vanilla").
 */
@Mixin(Screen.class)
public abstract class ScreenPanoramaMixin {
    @Shadow public int width;
    @Shadow public int height;

    @Inject(method = "extractPanorama", at = @At("HEAD"), cancellable = true)
    private void aetherium$replacePanorama(GuiGraphicsExtractor g, float partialTick, CallbackInfo ci) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null) return;
        String wpId = client.profiles().state().wallpaperId;
        String fit = client.profiles().state().wallpaperFit;
        if (AetheriumWallpaperManager.renderWallpaper(g, this.width, this.height, client.activeTheme(), wpId, fit)) {
            ci.cancel();
        }
    }
}
