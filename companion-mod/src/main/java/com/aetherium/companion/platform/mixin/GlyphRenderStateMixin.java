package com.aetherium.companion.platform.mixin;

import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.renderpearl.api.textures.FilterMode;
import com.mojang.renderpearl.api.textures.GpuTextureView;
import net.minecraft.client.gui.font.TextRenderable;
import net.minecraft.client.gui.render.TextureSetup;
import net.minecraft.client.renderer.state.gui.GlyphRenderState;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/**
 * Overrides MC 26.3's hardcoded FilterMode.NEAREST in GlyphRenderState.textureSetup()
 * with FilterMode.LINEAR exclusively for Aetherium custom TrueType font atlases.
 */
@Mixin(GlyphRenderState.class)
public abstract class GlyphRenderStateMixin {
    @Shadow @Final private TextRenderable renderable;

    @Inject(method = "textureSetup", at = @At("HEAD"), cancellable = true)
    private void aetherium$useLinearForCustomFonts(CallbackInfoReturnable<TextureSetup> cir) {
        if (this.renderable == null) return;
        GpuTextureView view = this.renderable.textureView();
        if (view == null || view.texture() == null) return;
        String label = view.texture().getLabel();
        if (label != null && label.contains("aetherium_companion:")) {
            cir.setReturnValue(TextureSetup.singleTextureWithLightmap(
                    view,
                    RenderSystem.getSamplerCache().getClampToEdge(FilterMode.LINEAR)
            ));
        }
    }
}
