package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.render.AetheriumFontAccess;
import net.minecraft.client.gui.Font;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

@Mixin(Font.class)
public abstract class FontAccessorMixin implements AetheriumFontAccess.FontProviderAccess {
    @Shadow @Final private Font.Provider provider;

    @Override
    public Font.Provider aetherium$getProvider() {
        return this.provider;
    }
}
