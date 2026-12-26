package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.ProfileManager;
import net.minecraft.client.gui.components.toasts.AdvancementToast;
import net.minecraft.client.gui.components.toasts.Toast;
import net.minecraft.client.gui.components.toasts.ToastManager;
import net.minecraft.client.gui.components.toasts.TutorialToast;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(ToastManager.class)
public abstract class ToastManagerMixin {

    @Inject(method = "addToast", at = @At("HEAD"), cancellable = true)
    private void aetherium$filterToasts(Toast toast, CallbackInfo ci) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        ProfileManager.GlobalState st = c.profiles().state();
        if (st.hideTutorialToasts && toast instanceof TutorialToast) {
            ci.cancel();
        } else if (st.hideAdvancementToasts && toast instanceof AdvancementToast) {
            ci.cancel();
        }
    }
}
