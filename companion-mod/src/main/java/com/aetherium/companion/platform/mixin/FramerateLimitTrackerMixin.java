package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.config.ProfileManager;
import com.mojang.blaze3d.platform.FramerateLimitTracker;
import net.minecraft.client.Minecraft;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(FramerateLimitTracker.class)
public abstract class FramerateLimitTrackerMixin {

    @Shadow
    @Final
    private Minecraft minecraft;

    @Inject(method = "getFramerateLimit", at = @At("RETURN"), cancellable = true)
    private void aetherium$applySmartFpsLimit(CallbackInfoReturnable<Integer> cir) {
        AetheriumCompanionClient c = AetheriumCompanionClient.getInstance();
        if (c == null) return;
        ProfileManager.GlobalState st = c.profiles().state();
        int cur = cir.getReturnValueI();
        if (st.limitUnfocusedFps && !minecraft.isWindowActive()) {
            cir.setReturnValue(Math.min(cur, Math.max(10, Math.min(60, st.unfocusedFpsLimit))));
        } else if (st.limitMenuFps && minecraft.level == null) {
            cir.setReturnValue(Math.min(cur, Math.max(30, Math.min(240, st.menuFpsLimit))));
        }
    }
}
