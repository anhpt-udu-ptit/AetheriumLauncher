package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.platform.ui.AetheriumDashboardScreen;
import com.aetherium.companion.platform.ui.AetheriumTitleScreen;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(TitleScreen.class)
public abstract class TitleScreenMixin extends Screen {
    protected TitleScreenMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"))
    private void aetherium$handleTitleScreen(CallbackInfo ci) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (AetheriumTitleScreen.bypassTitleRedirectOnce) {
            AetheriumTitleScreen.bypassTitleRedirectOnce = false;
        } else if (client != null && client.profiles().state().customTitleScreen) {
            Minecraft mc = Minecraft.getInstance();
            mc.execute(() -> {
                if (mc.gui.screen() instanceof TitleScreen) {
                    if (!client.profiles().state().languageSetupDone) {
                        client.profiles().state().languageSetupDone = true;
                        client.profiles().saveState();
                        mc.gui.setScreen(new net.minecraft.client.gui.screens.options.LanguageSelectScreen(
                                new AetheriumTitleScreen(), mc.options, mc.getLanguageManager()));
                    } else {
                        mc.gui.setScreen(new AetheriumTitleScreen());
                    }
                }
            });
            return;
        }

        // Clean buttons when temporarily visiting Vanilla Title Screen
        int btnX = this.width / 2 - 100;
        int btnW = 200;
        int maxBottom = 0;

        for (GuiEventListener child : this.children()) {
            if (child instanceof AbstractWidget w) {
                if (w.getY() < this.height - 36 && w.getRight() > btnX && w.getX() < btnX + btnW && w.getBottom() > maxBottom) {
                    maxBottom = w.getBottom();
                }
            }
        }

        int btnY = maxBottom > 0 ? Math.min(this.height - 48, maxBottom + 4) : (this.height / 4 + 144);
        Screen self = (Screen) (Object) this;
        this.addRenderableWidget(Button.builder(
                        Component.literal("Aetherium Menu"),
                        btn -> {
                            if (client != null) {
                                client.profiles().state().customTitleScreen = true;
                                client.profiles().saveState();
                            }
                            Minecraft.getInstance().gui.setScreen(new AetheriumTitleScreen());
                        })
                .bounds(btnX, btnY, 98, 20)
                .build());
        this.addRenderableWidget(Button.builder(
                        Component.translatable("aetherium_companion.menu_button"),
                        btn -> Minecraft.getInstance().gui.setScreen(new AetheriumDashboardScreen(self)))
                .bounds(btnX + 102, btnY, 98, 20)
                .build());
    }
}
