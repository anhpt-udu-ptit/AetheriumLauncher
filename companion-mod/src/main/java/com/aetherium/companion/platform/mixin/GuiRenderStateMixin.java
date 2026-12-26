package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.hud.GuiBoundsCapture;
import net.minecraft.client.renderer.state.gui.BlitRenderState;
import net.minecraft.client.renderer.state.gui.GuiElementRenderState;
import net.minecraft.client.renderer.state.gui.GuiItemRenderState;
import net.minecraft.client.renderer.state.gui.GuiRenderState;
import net.minecraft.client.renderer.state.gui.GuiTextRenderState;
import net.minecraft.client.renderer.state.gui.pip.PictureInPictureRenderState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(GuiRenderState.class)
public abstract class GuiRenderStateMixin {

    @Inject(method = "addGuiElement", at = @At("HEAD"))
    private void aetherium$captureGuiElement(GuiElementRenderState state, CallbackInfo ci) {
        if (GuiBoundsCapture.isCapturing() && state != null) {
            GuiBoundsCapture.record(state.bounds());
        }
    }

    @Inject(method = "addText", at = @At("HEAD"))
    private void aetherium$captureText(GuiTextRenderState state, CallbackInfo ci) {
        if (GuiBoundsCapture.isCapturing() && state != null) {
            GuiBoundsCapture.record(state.bounds());
        }
    }

    @Inject(method = "addItem", at = @At("HEAD"))
    private void aetherium$captureItem(GuiItemRenderState state, CallbackInfo ci) {
        if (GuiBoundsCapture.isCapturing() && state != null) {
            GuiBoundsCapture.record(state.bounds());
        }
    }

    @Inject(method = "addPicturesInPictureState", at = @At("HEAD"))
    private void aetherium$capturePip(PictureInPictureRenderState state, CallbackInfo ci) {
        if (GuiBoundsCapture.isCapturing() && state != null) {
            GuiBoundsCapture.record(state.bounds());
        }
    }

    @Inject(method = "addBlitToCurrentLayer", at = @At("HEAD"))
    private void aetherium$captureBlit(BlitRenderState state, CallbackInfo ci) {
        if (GuiBoundsCapture.isCapturing() && state != null) {
            GuiBoundsCapture.record(state.bounds());
        }
    }
}
