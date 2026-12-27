package com.aetherium.companion.platform.mixin;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import net.minecraft.client.gui.font.FontTexture;
import net.minecraft.client.gui.font.GlyphRenderTypes;
import net.minecraft.client.renderer.texture.AbstractTexture;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

import java.util.function.Supplier;

/**
 * Switches Aetherium custom TrueType FontTexture atlases from NEAREST to LINEAR filtering
 * so oversampled glyphs downscale smoothly without jagged or scratched strokes.
 */
@Mixin(FontTexture.class)
public abstract class FontTextureMixin extends AbstractTexture {
    @Inject(method = "<init>", at = @At("TAIL"))
    private void aetherium$enableLinearFontFiltering(Supplier<String> name, GlyphRenderTypes renderTypes, boolean colored, CallbackInfo ci) {
        String n = name != null ? name.get() : null;
        if (n != null && n.contains("aetherium_companion:")) {
            this.sampler = RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR);
        }
    }
}
