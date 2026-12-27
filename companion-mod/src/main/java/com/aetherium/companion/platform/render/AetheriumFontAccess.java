package com.aetherium.companion.platform.render;

import com.mojang.blaze3d.font.GlyphProvider;
import net.minecraft.client.gui.Font;

import java.util.List;

/**
 * Public duck-typing interfaces bridging Mixins to AetheriumFontManager
 * without non-Mixin code ever importing the mixin package directly.
 */
public final class AetheriumFontAccess {
    private AetheriumFontAccess() {}

    public interface FontSetAccess {
        List<GlyphProvider.Conditional> aetherium$getAllProviders();
    }

    public interface FontProviderAccess {
        Font.Provider aetherium$getProvider();
    }
}
