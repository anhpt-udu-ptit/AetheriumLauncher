package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.render.AetheriumFontManager;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.font.FontManager;
import net.minecraft.client.gui.font.FontSet;
import net.minecraft.client.renderer.texture.TextureManager;
import net.minecraft.resources.Identifier;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

import java.util.Map;

@Mixin(FontManager.class)
public abstract class FontManagerMixin {
    @Shadow @Final private Map<Identifier, FontSet> fontSets;
    @Shadow @Final private TextureManager textureManager;

    @Inject(method = "apply", at = @At("TAIL"))
    private void aetherium$onFontManagerApply(CallbackInfo ci) {
        FontSet vanillaDefault = this.fontSets.get(Minecraft.DEFAULT_FONT);
        AetheriumFontManager.onFontManagerReady((FontManager) (Object) this, this.textureManager, vanillaDefault);
    }

    @Inject(method = "getFontSetRaw", at = @At("HEAD"), cancellable = true)
    private void aetherium$overrideFontSet(Identifier id, CallbackInfoReturnable<FontSet> cir) {
        if (id == null) return;
        if (id.equals(AetheriumFontManager.HUD_FONT_ID)) {
            FontSet def = this.fontSets.get(Minecraft.DEFAULT_FONT);
            FontSet hud = AetheriumFontManager.getHudFontSetOrFallback(def);
            if (hud != null) cir.setReturnValue(hud);
            return;
        }
        if (id.equals(AetheriumFontManager.UI_FONT_ID)) {
            FontSet def = this.fontSets.get(Minecraft.DEFAULT_FONT);
            FontSet ui = AetheriumFontManager.getUiFontSetOrFallback(def);
            if (ui != null) cir.setReturnValue(ui);
            return;
        }
        if (id.equals(Minecraft.DEFAULT_FONT)) {
            FontSet mcOverride = AetheriumFontManager.getMinecraftOverrideFontSet();
            if (mcOverride != null) cir.setReturnValue(mcOverride);
        }
    }
}
