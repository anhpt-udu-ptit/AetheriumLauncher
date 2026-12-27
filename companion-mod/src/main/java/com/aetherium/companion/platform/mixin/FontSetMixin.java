package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.render.AetheriumFontAccess;
import com.mojang.blaze3d.font.GlyphProvider;
import net.minecraft.client.gui.font.FontSet;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

import java.util.List;

@Mixin(FontSet.class)
public abstract class FontSetMixin implements AetheriumFontAccess.FontSetAccess {
    @Shadow private List<GlyphProvider.Conditional> allProviders;

    @Override
    public List<GlyphProvider.Conditional> aetherium$getAllProviders() {
        return this.allProviders;
    }
}
