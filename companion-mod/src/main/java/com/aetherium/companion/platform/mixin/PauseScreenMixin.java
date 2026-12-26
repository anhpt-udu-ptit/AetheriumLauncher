package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.platform.ui.AetheriumDashboardScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PauseScreen.class)
public abstract class PauseScreenMixin extends Screen {

    @Shadow
    @Final
    private boolean showPauseMenu;

    @Shadow
    private Button disconnectButton;

    protected PauseScreenMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"))
    private void aetherium$addMenuButton(CallbackInfo ci) {
        if (!this.showPauseMenu) return;

        int btnX = this.disconnectButton != null ? this.disconnectButton.getX() : (this.width / 2 - 102);
        int btnW = this.disconnectButton != null ? this.disconnectButton.getWidth() : 204;
        int maxBottom = 0;

        for (GuiEventListener child : this.children()) {
            if (child instanceof AbstractWidget w) {
                if (w.getRight() > btnX && w.getX() < btnX + btnW && w.getBottom() > maxBottom) {
                    maxBottom = w.getBottom();
                }
            }
        }

        int btnY = maxBottom > 0 ? Math.min(this.height - 24, maxBottom + 4) : (this.height / 2 + 80);
        Screen self = (Screen) (Object) this;
        this.addRenderableWidget(Button.builder(
                        Component.translatable("aetherium_companion.menu_button"),
                        btn -> Minecraft.getInstance().gui.setScreen(new AetheriumDashboardScreen(self)))
                .bounds(btnX, btnY, btnW, 20)
                .build());
    }
}
