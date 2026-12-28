package com.aetherium.companion.platform.mixin;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticCategory;
import com.aetherium.companion.core.cosmetics.CosmeticItem;
import com.aetherium.companion.core.cosmetics.CosmeticLoadout;
import com.aetherium.companion.platform.cosmetics.AetheriumCosmeticLayer;
import com.aetherium.companion.platform.cosmetics.CosmeticTextureRegistry;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.entity.EntityRendererProvider;
import net.minecraft.client.renderer.entity.LivingEntityRenderer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.core.ClientAsset;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.Avatar;
import net.minecraft.world.entity.player.PlayerSkin;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(AvatarRenderer.class)
public abstract class AvatarRendererMixin extends LivingEntityRenderer<Avatar, AvatarRenderState, PlayerModel> {

    protected AvatarRendererMixin(EntityRendererProvider.Context ctx, PlayerModel model, float shadowRadius) {
        super(ctx, model, shadowRadius);
    }

    @Inject(method = "<init>", at = @At("TAIL"))
    private void aetherium$addCosmeticLayer(EntityRendererProvider.Context ctx, boolean slim, CallbackInfo ci) {
        this.addLayer(new AetheriumCosmeticLayer(this));
    }

    @Inject(
            method = "extractRenderState(Lnet/minecraft/world/entity/Avatar;Lnet/minecraft/client/renderer/entity/state/AvatarRenderState;F)V",
            at = @At("TAIL")
    )
    private void aetherium$applyCustomCape(Avatar entity, AvatarRenderState state, float partialTick, CallbackInfo ci) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || state == null) return;
        Minecraft mc = Minecraft.getInstance();
        CosmeticLoadout loadout = client.cosmetics().loadout();
        if (!loadout.cosmeticsEnabled) return;

        if (entity != mc.player) {
            if (entity instanceof net.minecraft.client.player.AbstractClientPlayer other) {
                if (client.profiles().state().syncMultiplayerCosmetics) {
                    var peer = com.aetherium.companion.platform.cosmetics.AetheriumCosmeticSyncClient
                            .getOrRequestPeerLoadout(other.getUUID());
                    if (peer != null && peer.cloak() != null) {
                        CosmeticItem peerCloak = client.cosmetics().findById(peer.cloak());
                        if (peerCloak != null && !peerCloak.isMojangOriginalCape()) {
                            Identifier pTex = CosmeticTextureRegistry.getCapeTexture(peerCloak);
                            if (pTex != null && state.skin != null) {
                                PlayerSkin old = state.skin;
                                state.skin = new PlayerSkin(
                                        old.body(),
                                        new ClientAsset.ResourceTexture(pTex, pTex),
                                        old.elytra(), old.model(), old.secure()
                                );
                                state.showCape = true;
                                return;
                            }
                        }
                    }
                }
                if (loadout.syncPublicCapes) {
                    Identifier pubCape = com.aetherium.companion.platform.cosmetics.PublicCapeProvider
                            .getOrRequestPlayerCape(other.getUUID(), other.getGameProfile().name());
                    if (pubCape != null && state.skin != null && state.skin.cape() == null) {
                        PlayerSkin old = state.skin;
                        state.skin = new PlayerSkin(
                                old.body(),
                                new ClientAsset.ResourceTexture(pubCape, pubCape),
                                old.elytra(), old.model(), old.secure()
                        );
                        state.showCape = true;
                    }
                }
            }
            return;
        }

        CosmeticItem cloak = client.cosmetics().findById(loadout.getEquipped(CosmeticCategory.CLOAK));
        if (cloak == null) return;

        if (cloak.isMojangOriginalCape()) {
            state.showCape = (state.skin != null && state.skin.cape() != null);
            return;
        }

        Identifier capeTex = CosmeticTextureRegistry.getCapeTexture(cloak);
        if (capeTex != null && state.skin != null) {
            PlayerSkin old = state.skin;
            state.skin = new PlayerSkin(
                    old.body(),
                    new ClientAsset.ResourceTexture(capeTex, capeTex),
                    old.elytra(),
                    old.model(),
                    old.secure()
            );
            state.showCape = true;
        }
    }
}
