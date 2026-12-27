package com.aetherium.companion.platform.cosmetics;

import com.aetherium.companion.AetheriumCompanionClient;
import com.aetherium.companion.core.cosmetics.CosmeticCategory;
import com.aetherium.companion.core.cosmetics.CosmeticItem;
import com.aetherium.companion.core.cosmetics.CosmeticLoadout;
import com.aetherium.companion.core.cosmetics.CosmeticManager;
import com.aetherium.companion.core.cosmetics.CosmeticModelData;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import com.mojang.math.Axis;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.RenderLayerParent;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderType;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;

import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Pure-Java 3D cosmetic RenderLayer for MC 26.3:
 *  - Headwear (Halos, Crown, Cat Ears, Bunny Ears, Demon Horns, Witch Hat, Cyber Visor, Cyber Headset)
 *  - Bodywear (Crystal Wings, Obsidian Dragon Wings, Seraph Angel Wings, Monarch Butterfly Wings)
 *  - Auras (Orbiting Crystals, Amethyst Sparks, Solar Ring, Frost Crystals)
 *  - Pets (Baby Dragon, Aether Cube, Mini Bee, Mini Fox, Spirit Ghost, Golden Duck)
 *  - Supports per-card isolated 3D mannequin/pet preview overrides for the Locker grid.
 */
public final class AetheriumCosmeticLayer extends RenderLayer<AvatarRenderState, PlayerModel> {
    public static final int LOCKER_PREVIEW_ENTITY_ID = -7777;
    public static final int CARD_PREVIEW_BASE_ID = -8000;
    private static final int FULL_BRIGHT = 0x00F000F0;

    private static final Map<Integer, CosmeticItem> CARD_PREVIEW_OVERRIDES = new ConcurrentHashMap<>();

    public static void clearCardPreviews() {
        CARD_PREVIEW_OVERRIDES.clear();
    }

    public static void setCardPreview(int entityId, CosmeticItem item) {
        if (item == null) CARD_PREVIEW_OVERRIDES.remove(entityId);
        else CARD_PREVIEW_OVERRIDES.put(entityId, item);
    }

    public AetheriumCosmeticLayer(RenderLayerParent<AvatarRenderState, PlayerModel> parent) {
        super(parent);
    }

    @Override
    public void submit(PoseStack poseStack, SubmitNodeCollector collector, int light, AvatarRenderState state, float yRot, float xRot) {
        AetheriumCompanionClient client = AetheriumCompanionClient.getInstance();
        if (client == null || state.isInvisible || state.isSpectator) return;

        CosmeticTextureRegistry.ensureWhiteTexture();
        float t = state.ageInTicks > 0.01f ? state.ageInTicks : ((System.currentTimeMillis() % 100_000L) / 50.0f);
        RenderType solid = RenderTypes.entityTranslucent(CosmeticTextureRegistry.WHITE_ID);
        RenderType glow = RenderTypes.entityTranslucentEmissive(CosmeticTextureRegistry.WHITE_ID);

        // Isolated single-item card preview inside Locker 3D grid (runs deferred during PIP pass)
        CosmeticItem cardItem = CARD_PREVIEW_OVERRIDES.get(state.id);
        if (cardItem != null) {
            if (cardItem.isModelBacked()) {
                renderTexturedModel(poseStack, collector, cardItem, t, FULL_BRIGHT, true);
                return;
            }
            switch (cardItem.category()) {
                case HEADWEAR -> {
                    poseStack.pushPose();
                    this.getParentModel().head.translateAndRotate(poseStack);
                    renderHeadwear(poseStack, collector, solid, glow, cardItem, t, FULL_BRIGHT);
                    poseStack.popPose();
                }
                case BODYWEAR -> {
                    poseStack.pushPose();
                    this.getParentModel().body.translateAndRotate(poseStack);
                    renderWings(poseStack, collector, solid, glow, cardItem, t, FULL_BRIGHT);
                    poseStack.popPose();
                }
                case AURA -> renderAura(poseStack, collector, glow, cardItem, t);
                case PET -> renderPet(poseStack, collector, solid, glow, cardItem, t, FULL_BRIGHT, true);
                default -> {}
            }
            return;
        }

        Minecraft mc = Minecraft.getInstance();
        boolean isPreview = state.id == LOCKER_PREVIEW_ENTITY_ID;
        boolean isLocal = mc.player != null && state.id == mc.player.getId();
        if (!isPreview && !isLocal) return;

        CosmeticManager mgr = client.cosmetics();
        CosmeticLoadout loadout = mgr.loadout();
        if (!loadout.cosmeticsEnabled) return;

        // HEADWEAR
        CosmeticItem head = mgr.findById(loadout.getEquipped(CosmeticCategory.HEADWEAR));
        if (head != null) {
            if (head.isModelBacked()) {
                renderTexturedModel(poseStack, collector, head, t, light, false);
            } else {
                poseStack.pushPose();
                this.getParentModel().head.translateAndRotate(poseStack);
                renderHeadwear(poseStack, collector, solid, glow, head, t, light);
                poseStack.popPose();
            }
        }

        // BODYWEAR / WINGS
        CosmeticItem body = mgr.findById(loadout.getEquipped(CosmeticCategory.BODYWEAR));
        if (body != null) {
            if (body.isModelBacked()) {
                renderTexturedModel(poseStack, collector, body, t, light, false);
            } else {
                poseStack.pushPose();
                this.getParentModel().body.translateAndRotate(poseStack);
                renderWings(poseStack, collector, solid, glow, body, t, light);
                poseStack.popPose();
            }
        }

        // AURA
        CosmeticItem aura = mgr.findById(loadout.getEquipped(CosmeticCategory.AURA));
        if (aura != null) {
            renderAura(poseStack, collector, glow, aura, t);
        }

        // PET
        CosmeticItem pet = mgr.findById(loadout.getEquipped(CosmeticCategory.PET));
        if (pet != null) {
            if (pet.isModelBacked()) {
                renderTexturedModel(poseStack, collector, pet, t, light, false);
            } else {
                renderPet(poseStack, collector, solid, glow, pet, t, light, false);
            }
        }
    }

    private void renderTexturedModel(PoseStack poseStack, SubmitNodeCollector collector,
                                     CosmeticItem item, float t, int light, boolean cardPreview) {
        String modelId = item.modelId();
        CosmeticModelData model = CosmeticModelRegistry.getModel(modelId);
        if (model == null || model.cubes == null || model.cubes.isEmpty()) return;

        RenderType rt = RenderTypes.entityCutout(CosmeticModelRegistry.getTexture(modelId));
        String att = model.attachment != null ? model.attachment : "head";
        float s = model.scale;

        poseStack.pushPose();
        switch (att) {
            case "head" -> {
                this.getParentModel().head.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, -0.50f + model.offsetY, model.offsetZ);
                if (model.rotY != 0f) poseStack.rotateDegrees(Axis.YP, model.rotY);
                poseStack.scale(s, -s, s);
            }
            case "body_wings" -> {
                this.getParentModel().body.translateAndRotate(poseStack);
                float breath = (float) Math.sin(t * 0.14f) * 0.015f;
                poseStack.translate(model.offsetX, 0.30f + model.offsetY + breath, 0.14f + model.offsetZ);
                if (model.rotY != 0f) poseStack.rotateDegrees(Axis.YP, model.rotY);
                poseStack.scale(s, -s, s);
            }
            case "body_back" -> {
                this.getParentModel().body.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, 0.32f + model.offsetY, 0.16f + model.offsetZ);
                if (model.rotY != 0f) poseStack.rotateDegrees(Axis.YP, model.rotY);
                poseStack.scale(s, -s, s);
            }
            case "pet" -> {
                float bob = (float) Math.sin(t * 0.16f) * 0.04f;
                if (cardPreview) {
                    poseStack.translate(0f, 0.45f + bob, 0f);
                } else {
                    poseStack.translate(0.66f, 0.16f + bob, 0.12f);
                }
                poseStack.rotateDegrees(Axis.YP, model.rotY + (float) Math.sin(t * 0.08f) * 8f);
                poseStack.scale(s, -s, s);
            }
            default -> {
                this.getParentModel().head.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, -0.50f + model.offsetY, model.offsetZ);
                poseStack.scale(s, -s, s);
            }
        }

        final int useLight = item.animated() ? FULL_BRIGHT : light;
        for (CosmeticModelData.Cube cube : model.cubes) {
            if (cube == null || cube.faces == null || cube.faces.isEmpty()) continue;
            float rx = cube.rot != null && cube.rot.length > 0 ? cube.rot[0] : 0f;
            float ry = cube.rot != null && cube.rot.length > 1 ? cube.rot[1] : 0f;
            float rz = cube.rot != null && cube.rot.length > 2 ? cube.rot[2] : 0f;
            boolean hasRot = Math.abs(rx) > 0.01f || Math.abs(ry) > 0.01f || Math.abs(rz) > 0.01f;

            poseStack.pushPose();
            if (hasRot && cube.origin != null && cube.origin.length == 3) {
                poseStack.translate(cube.origin[0], cube.origin[1], cube.origin[2]);
                if (Math.abs(rz) > 0.01f) poseStack.rotateDegrees(Axis.ZP, rz);
                if (Math.abs(ry) > 0.01f) poseStack.rotateDegrees(Axis.YP, ry);
                if (Math.abs(rx) > 0.01f) poseStack.rotateDegrees(Axis.XP, rx);
                poseStack.translate(-cube.origin[0], -cube.origin[1], -cube.origin[2]);
            }
            final CosmeticModelData.Cube cRef = cube;
            collector.submitCustomGeometry(poseStack, rt, (pose, vc) -> emitModelCube(pose, vc, cRef, useLight));
            poseStack.popPose();
        }
        poseStack.popPose();
    }

    private static void emitModelCube(PoseStack.Pose pose, VertexConsumer vc, CosmeticModelData.Cube c, int light) {
        float x1 = c.from[0], y1 = c.from[1], z1 = c.from[2];
        float x2 = c.to[0], y2 = c.to[1], z2 = c.to[2];
        for (var e : c.faces.entrySet()) {
            float[] uv = e.getValue();
            if (uv == null || uv.length < 4) continue;
            float u0 = uv[0], v0 = uv[1], u1 = uv[2], v1 = uv[3];
            int rot = uv.length >= 5 ? (((int) uv[4]) % 360 + 360) % 360 : 0;
            switch (e.getKey()) {
                case "north" -> uvQuad(pose, vc, x2, y2, z1, x1, y2, z1, x1, y1, z1, x2, y1, z1, u0, v0, u1, v1, rot, 0xFFF2F2F2, light, 0f, 0f, -1f);
                case "south" -> uvQuad(pose, vc, x1, y2, z2, x2, y2, z2, x2, y1, z2, x1, y1, z2, u0, v0, u1, v1, rot, 0xFFF2F2F2, light, 0f, 0f, 1f);
                case "east" -> uvQuad(pose, vc, x2, y2, z2, x2, y2, z1, x2, y1, z1, x2, y1, z2, u0, v0, u1, v1, rot, 0xFFDFDFDF, light, 1f, 0f, 0f);
                case "west" -> uvQuad(pose, vc, x1, y2, z1, x1, y2, z2, x1, y1, z2, x1, y1, z1, u0, v0, u1, v1, rot, 0xFFDFDFDF, light, -1f, 0f, 0f);
                case "up" -> uvQuad(pose, vc, x1, y2, z1, x1, y2, z2, x2, y2, z2, x2, y2, z1, u0, v0, u1, v1, rot, 0xFFFFFFFF, light, 0f, 1f, 0f);
                case "down" -> uvQuad(pose, vc, x1, y1, z2, x1, y1, z1, x2, y1, z1, x2, y1, z2, u0, v0, u1, v1, rot, 0xFFC8C8C8, light, 0f, -1f, 0f);
                default -> {}
            }
        }
    }

    private static void uvQuad(PoseStack.Pose pose, VertexConsumer vc,
                               float x1, float y1, float z1,
                               float x2, float y2, float z2,
                               float x3, float y3, float z3,
                               float x4, float y4, float z4,
                               float u0, float v0, float u1, float v1, int rotDeg,
                               int argb, int light, float nx, float ny, float nz) {
        float[] us;
        float[] vs;
        switch (rotDeg) {
            case 90 -> { us = new float[]{u0, u0, u1, u1}; vs = new float[]{v1, v0, v0, v1}; }
            case 180 -> { us = new float[]{u1, u0, u0, u1}; vs = new float[]{v1, v1, v0, v0}; }
            case 270 -> { us = new float[]{u1, u1, u0, u0}; vs = new float[]{v0, v1, v1, v0}; }
            default -> { us = new float[]{u0, u1, u1, u0}; vs = new float[]{v0, v0, v1, v1}; }
        }
        vc.addVertex(pose, x1, y1, z1).setColor(argb).setUv(us[0], vs[0]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x2, y2, z2).setColor(argb).setUv(us[1], vs[1]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x3, y3, z3).setColor(argb).setUv(us[2], vs[2]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x4, y4, z4).setColor(argb).setUv(us[3], vs[3]).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
    }

    private static void renderHeadwear(PoseStack poseStack, SubmitNodeCollector collector, RenderType solid, RenderType glow, CosmeticItem item, float t, int light) {
        int c1 = item.primaryColor();
        int c2 = item.secondaryColor();
        switch (item.styleKey()) {
            case "halo" -> {
                float bob = (float) Math.sin(t * 0.14f) * 0.028f;
                poseStack.pushPose();
                poseStack.translate(0f, -0.66f + bob, 0f);
                poseStack.rotateDegrees(Axis.YP, t * 1.4f);
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    for (int i = 0; i < 8; i++) {
                        double a0 = i * Math.PI / 4.0;
                        float cx = (float) Math.cos(a0) * 0.25f;
                        float cz = (float) Math.sin(a0) * 0.25f;
                        int col = (i % 2 == 0) ? (0xE8000000 | (c1 & 0xFFFFFF)) : (0xCC000000 | (c2 & 0xFFFFFF));
                        drawBox(pose, vc, cx - 0.045f, -0.022f, cz - 0.045f, cx + 0.045f, 0.022f, cz + 0.045f, col, FULL_BRIGHT);
                    }
                });
                poseStack.popPose();
            }
            case "crown" -> collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                drawBox(pose, vc, -0.27f, -0.58f, -0.27f, 0.27f, -0.49f, 0.27f, c1, light);
                float[] sx = {-0.23f, 0.0f, 0.23f};
                for (float px : sx) {
                    drawBox(pose, vc, px - 0.05f, -0.71f, -0.28f, px + 0.05f, -0.58f, -0.21f, c1, light);
                    drawBox(pose, vc, px - 0.05f, -0.71f, 0.21f, px + 0.05f, -0.58f, 0.28f, c1, light);
                }
                drawBox(pose, vc, -0.045f, -0.56f, -0.29f, 0.045f, -0.50f, -0.26f, c2, FULL_BRIGHT);
            });
            case "cat_ears" -> collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                for (int side = -1; side <= 1; side += 2) {
                    float bx = side * 0.17f;
                    drawBox(pose, vc, bx - 0.09f, -0.66f, -0.06f, bx + 0.09f, -0.48f, 0.05f, c1, light);
                    drawBox(pose, vc, bx - 0.05f, -0.73f, -0.04f, bx + 0.05f, -0.66f, 0.03f, c1, light);
                    drawBox(pose, vc, bx - 0.05f, -0.63f, -0.07f, bx + 0.05f, -0.52f, -0.05f, c2, light);
                }
            });
            case "horns" -> collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                for (int side = -1; side <= 1; side += 2) {
                    drawBox(pose, vc, side * 0.16f - 0.045f, -0.58f, -0.08f, side * 0.16f + 0.045f, -0.48f, 0.02f, c1, light);
                    drawBox(pose, vc, side * 0.22f - 0.038f, -0.68f, -0.02f, side * 0.22f + 0.038f, -0.57f, 0.06f, c1, light);
                    drawBox(pose, vc, side * 0.26f - 0.028f, -0.78f, 0.05f, side * 0.26f + 0.028f, -0.66f, 0.12f, c2, light);
                }
            });
            case "headphones" -> {
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    drawBox(pose, vc, -0.29f, -0.56f, -0.05f, 0.29f, -0.50f, 0.05f, c1, light);
                    for (int side = -1; side <= 1; side += 2) {
                        float ex = side * 0.29f;
                        drawBox(pose, vc, ex - 0.04f, -0.51f, -0.04f, ex + 0.04f, -0.34f, 0.04f, c1, light);
                        drawBox(pose, vc, ex - 0.05f, -0.36f, -0.11f, ex + 0.05f, -0.14f, 0.11f, c1, light);
                    }
                });
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    for (int side = -1; side <= 1; side += 2) {
                        float gx = side * 0.345f;
                        drawBox(pose, vc, gx - 0.01f, -0.31f, -0.06f, gx + 0.01f, -0.19f, 0.06f, 0xEE000000 | (c2 & 0xFFFFFF), FULL_BRIGHT);
                    }
                });
            }
            case "bunny_ears" -> collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                for (int side = -1; side <= 1; side += 2) {
                    float bx = side * 0.14f;
                    drawBox(pose, vc, bx - 0.06f, -0.92f, -0.04f, bx + 0.06f, -0.50f, 0.04f, c1, light);
                    drawBox(pose, vc, bx - 0.032f, -0.84f, -0.048f, bx + 0.032f, -0.56f, -0.035f, c2, light);
                }
            });
            case "witch_hat" -> {
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    drawBox(pose, vc, -0.44f, -0.53f, -0.44f, 0.44f, -0.47f, 0.44f, c1, light);
                    drawBox(pose, vc, -0.26f, -0.68f, -0.26f, 0.26f, -0.53f, 0.26f, c1, light);
                    drawBox(pose, vc, -0.18f, -0.84f, -0.14f, 0.18f, -0.68f, 0.20f, c1, light);
                    drawBox(pose, vc, -0.10f, -1.00f, -0.02f, 0.10f, -0.84f, 0.18f, c1, light);
                    drawBox(pose, vc, -0.05f, -1.10f, 0.08f, 0.05f, -1.00f, 0.22f, c1, light);
                });
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) ->
                        drawBox(pose, vc, -0.27f, -0.59f, -0.27f, 0.27f, -0.53f, 0.27f, 0xEE000000 | (c2 & 0xFFFFFF), FULL_BRIGHT));
            }
            case "visor" -> {
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) ->
                        drawBox(pose, vc, -0.28f, -0.32f, -0.27f, 0.28f, -0.20f, 0.10f, 0xAA000000 | (c2 & 0xFFFFFF), light));
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) ->
                        drawBox(pose, vc, -0.26f, -0.30f, -0.285f, 0.26f, -0.22f, -0.268f, 0xDD000000 | (c1 & 0xFFFFFF), FULL_BRIGHT));
            }
            default -> {}
        }
    }

    private static void renderWings(PoseStack poseStack, SubmitNodeCollector collector, RenderType solid, RenderType glow, CosmeticItem item, float t, int light) {
        int c1 = item.primaryColor();
        int c2 = item.secondaryColor();
        float flapDeg = 22f + (float) Math.sin(t * 0.11f) * 10f;
        String style = item.styleKey();

        for (int side = -1; side <= 1; side += 2) {
            poseStack.pushPose();
            // Anchor cleanly on shoulder blades; NEGATIVE Y rotation sweeps BOTH wings BACKWARD (+Z), never into chest (-Z)!
            poseStack.translate(side * 0.08f, 0.16f, 0.16f);
            poseStack.rotateDegrees(Axis.YP, -side * flapDeg);
            final int s = side;

            if ("dragon_wings".equals(style)) {
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    drawBox(pose, vc, minF(0, s * 0.72f), -0.26f, -0.02f, maxF(0, s * 0.72f), -0.19f, 0.025f, c1, light);
                    drawBox(pose, vc, minF(s * 0.65f, s * 1.15f), -0.44f, -0.02f, maxF(s * 0.65f, s * 1.15f), -0.36f, 0.025f, c1, light);
                    drawBox(pose, vc, minF(s * 0.25f, s * 0.32f), -0.20f, -0.015f, maxF(s * 0.25f, s * 0.32f), 0.36f, 0.02f, c1, light);
                });
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    int mem = 0xAA000000 | (c2 & 0xFFFFFF);
                    drawBox(pose, vc, minF(s * 0.04f, s * 0.70f), -0.20f, -0.008f, maxF(s * 0.04f, s * 0.70f), 0.32f, 0.008f, mem, FULL_BRIGHT);
                    drawBox(pose, vc, minF(s * 0.70f, s * 1.08f), -0.36f, -0.008f, maxF(s * 0.70f, s * 1.08f), 0.12f, 0.008f, mem, FULL_BRIGHT);
                });
            } else if ("angel_wings".equals(style)) {
                float[] angles = {40f, 22f, 6f, -12f, -30f};
                float[] lengths = {0.96f, 0.90f, 0.76f, 0.62f, 0.46f};
                for (int i = 0; i < angles.length; i++) {
                    poseStack.pushPose();
                    poseStack.rotateDegrees(Axis.ZP, s * angles[i]);
                    final float len = lengths[i];
                    final int col = i == 0 ? (0xFF000000 | (c2 & 0xFFFFFF)) : (0xF2000000 | (c1 & 0xFFFFFF));
                    collector.submitCustomGeometry(poseStack, solid, (pose, vc) ->
                            drawBox(pose, vc, minF(s * 0.05f, s * len), -0.085f, -0.025f, maxF(s * 0.05f, s * len), 0.085f, 0.025f, col, FULL_BRIGHT));
                    poseStack.popPose();
                }
            } else if ("butterfly_wings".equals(style)) {
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    int outer = 0xD8000000 | (c1 & 0xFFFFFF);
                    int accent = 0xE8000000 | (c2 & 0xFFFFFF);
                    // Upper large lobe
                    drawBox(pose, vc, minF(s * 0.06f, s * 0.78f), -0.44f, -0.015f, maxF(s * 0.06f, s * 0.78f), 0.06f, 0.015f, outer, FULL_BRIGHT);
                    drawBox(pose, vc, minF(s * 0.24f, s * 0.64f), -0.34f, -0.022f, maxF(s * 0.24f, s * 0.64f), -0.06f, 0.022f, accent, FULL_BRIGHT);
                    // Lower delicate lobe
                    drawBox(pose, vc, minF(s * 0.06f, s * 0.56f), 0.08f, -0.012f, maxF(s * 0.06f, s * 0.56f), 0.44f, 0.012f, outer, FULL_BRIGHT);
                });
            } else {
                // Sleeker tapered crystal shards sweeping upward & backward
                float[] angles = {42f, 20f, -2f, -24f};
                float[] lengths = {0.86f, 0.98f, 0.78f, 0.54f};
                for (int i = 0; i < angles.length; i++) {
                    poseStack.pushPose();
                    poseStack.rotateDegrees(Axis.ZP, s * angles[i]);
                    final float len = lengths[i];
                    collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                        int outer = 0xC4000000 | (c1 & 0xFFFFFF);
                        int core = 0xF5000000 | (c2 & 0xFFFFFF);
                        drawBox(pose, vc, minF(s * 0.05f, s * len), -0.075f, -0.025f, maxF(s * 0.05f, s * len), 0.075f, 0.025f, outer, FULL_BRIGHT);
                        drawBox(pose, vc, minF(s * 0.14f, s * (len - 0.10f)), -0.038f, -0.038f, maxF(s * 0.14f, s * (len - 0.10f)), 0.038f, 0.038f, core, FULL_BRIGHT);
                    });
                    poseStack.popPose();
                }
            }
            poseStack.popPose();
        }
    }

    private static void renderAura(PoseStack poseStack, SubmitNodeCollector collector, RenderType glow, CosmeticItem item, float t) {
        int c1 = 0xDD000000 | (item.primaryColor() & 0xFFFFFF);
        int c2 = 0xDD000000 | (item.secondaryColor() & 0xFFFFFF);
        switch (item.styleKey()) {
            case "sparks" -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                for (int i = 0; i < 8; i++) {
                    double ang = t * 0.09f + i * (Math.PI * 2.0 / 8.0);
                    float r = 0.56f + (float) Math.sin(t * 0.07f + i) * 0.08f;
                    float px = (float) Math.cos(ang) * r;
                    float pz = (float) Math.sin(ang) * r;
                    float py = 1.25f - ((t * 0.03f + i * 0.22f) % 1.45f);
                    int col = (i % 2 == 0) ? c1 : c2;
                    drawBox(pose, vc, px - 0.035f, py - 0.035f, pz - 0.035f, px + 0.035f, py + 0.035f, pz + 0.035f, col, FULL_BRIGHT);
                }
            });
            case "solar" -> {
                poseStack.pushPose();
                poseStack.translate(0f, 0.72f, 0f);
                poseStack.rotateDegrees(Axis.XP, 18f);
                poseStack.rotateDegrees(Axis.YP, t * 2.4f);
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    for (int i = 0; i < 12; i++) {
                        double ang = i * (Math.PI * 2.0 / 12.0);
                        float px = (float) Math.cos(ang) * 0.62f;
                        float pz = (float) Math.sin(ang) * 0.62f;
                        drawBox(pose, vc, px - 0.045f, -0.025f, pz - 0.045f, px + 0.045f, 0.025f, pz + 0.045f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                    }
                });
                poseStack.popPose();
            }
            case "frost" -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                for (int i = 0; i < 10; i++) {
                    double ang = t * 0.05f + i * (Math.PI * 2.0 / 10.0);
                    float r = 0.58f + (i % 3) * 0.10f;
                    float px = (float) Math.cos(ang) * r;
                    float pz = (float) Math.sin(ang) * r;
                    float py = ((t * 0.025f + i * 0.19f) % 1.6f) - 0.15f;
                    drawBox(pose, vc, px - 0.04f, py - 0.04f, pz - 0.04f, px + 0.04f, py + 0.04f, pz + 0.04f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                }
            });
            default -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                for (int i = 0; i < 5; i++) {
                    double ang = t * 0.11f + i * (Math.PI * 2.0 / 5.0);
                    float px = (float) Math.cos(ang) * 0.62f;
                    float pz = (float) Math.sin(ang) * 0.62f;
                    float py = 0.45f + (float) Math.sin(t * 0.15f + i * 1.4f) * 0.25f;
                    drawBox(pose, vc, px - 0.045f, py - 0.045f, pz - 0.045f, px + 0.045f, py + 0.045f, pz + 0.045f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                }
            });
        }
    }

    private static void renderPet(PoseStack poseStack, SubmitNodeCollector collector, RenderType solid, RenderType glow, CosmeticItem item, float t, int light, boolean centered) {
        int c1 = item.primaryColor();
        int c2 = item.secondaryColor();
        float bob = (float) Math.sin(t * 0.14f) * (centered ? 0.03f : 0.07f);
        poseStack.pushPose();
        if (centered) {
            poseStack.translate(0f, 0.72f + bob, 0f);
            poseStack.scale(2.35f, 2.35f, 2.35f);
        } else {
            poseStack.translate(-0.68f, -0.16f + bob, 0.05f);
        }

        switch (item.styleKey()) {
            case "fox" -> collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                // Body, snout, belly, ears, fluffy tail
                drawBox(pose, vc, -0.11f, -0.05f, -0.14f, 0.11f, 0.11f, 0.14f, c1, light);
                drawBox(pose, vc, -0.10f, -0.20f, -0.24f, 0.10f, -0.02f, -0.06f, c1, light);
                drawBox(pose, vc, -0.05f, -0.09f, -0.32f, 0.05f, -0.03f, -0.23f, c2, light);
                drawBox(pose, vc, -0.09f, -0.28f, -0.16f, -0.03f, -0.20f, -0.10f, c1, light);
                drawBox(pose, vc, 0.03f, -0.28f, -0.16f, 0.09f, -0.20f, -0.10f, c1, light);
                drawBox(pose, vc, -0.05f, 0.00f, 0.14f, 0.05f, 0.09f, 0.30f, c1, light);
                drawBox(pose, vc, -0.045f, 0.01f, 0.28f, 0.045f, 0.08f, 0.34f, c2, light);
                // Eyes
                drawBox(pose, vc, -0.08f, -0.14f, -0.248f, -0.04f, -0.10f, -0.238f, 0xFF0F172A, light);
                drawBox(pose, vc, 0.04f, -0.14f, -0.248f, 0.08f, -0.10f, -0.238f, 0xFF0F172A, light);
            });
            case "ghost" -> {
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    int body = 0xCC000000 | (c1 & 0xFFFFFF);
                    int eye = 0xFF000000 | (c2 & 0xFFFFFF);
                    drawBox(pose, vc, -0.13f, -0.16f, -0.13f, 0.13f, 0.10f, 0.13f, body, FULL_BRIGHT);
                    drawBox(pose, vc, -0.13f, 0.10f, -0.10f, -0.05f, 0.19f, 0.10f, body, FULL_BRIGHT);
                    drawBox(pose, vc, 0.05f, 0.10f, -0.10f, 0.13f, 0.19f, 0.10f, body, FULL_BRIGHT);
                    drawBox(pose, vc, -0.08f, -0.08f, -0.142f, -0.03f, -0.02f, -0.128f, eye, FULL_BRIGHT);
                    drawBox(pose, vc, 0.03f, -0.08f, -0.142f, 0.08f, -0.02f, -0.128f, eye, FULL_BRIGHT);
                });
            }
            case "duck" -> {
                float wing = (float) Math.sin(t * 0.45f) * 16f;
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    drawBox(pose, vc, -0.12f, -0.04f, -0.14f, 0.12f, 0.12f, 0.14f, c1, light);
                    drawBox(pose, vc, -0.09f, -0.22f, -0.18f, 0.09f, -0.04f, -0.02f, c1, light);
                    // Orange bill
                    drawBox(pose, vc, -0.06f, -0.12f, -0.27f, 0.06f, -0.07f, -0.18f, c2, light);
                    // Eyes
                    drawBox(pose, vc, -0.07f, -0.17f, -0.188f, -0.04f, -0.14f, -0.178f, 0xFF0F172A, light);
                    drawBox(pose, vc, 0.04f, -0.17f, -0.188f, 0.07f, -0.14f, -0.178f, 0xFF0F172A, light);
                });
                for (int side = -1; side <= 1; side += 2) {
                    poseStack.pushPose();
                    poseStack.translate(side * 0.12f, -0.01f, 0f);
                    poseStack.rotateDegrees(Axis.ZP, side * wing);
                    final int s = side;
                    collector.submitCustomGeometry(poseStack, solid, (pose, vc) ->
                            drawBox(pose, vc, minF(0, s * 0.11f), -0.03f, -0.08f, maxF(0, s * 0.11f), 0.05f, 0.08f, c1, light));
                    poseStack.popPose();
                }
            }
            case "cube" -> {
                poseStack.rotateDegrees(Axis.YP, t * 2.6f);
                poseStack.rotateDegrees(Axis.XP, (float) Math.sin(t * 0.08f) * 14f);
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) ->
                        drawBox(pose, vc, -0.15f, -0.15f, -0.15f, 0.15f, 0.15f, 0.15f, c1, light));
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    int gcol = 0xEE000000 | (c2 & 0xFFFFFF);
                    drawBox(pose, vc, -0.155f, -0.155f, -0.155f, 0.155f, -0.09f, 0.155f, gcol, FULL_BRIGHT);
                });
            }
            case "bee" -> {
                float wing = (float) Math.sin(t * 1.1f) * 24f;
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    drawBox(pose, vc, -0.11f, -0.10f, -0.14f, 0.11f, 0.10f, 0.14f, c1, light);
                    drawBox(pose, vc, -0.115f, -0.102f, -0.04f, 0.115f, 0.102f, 0.04f, c2, light);
                    drawBox(pose, vc, -0.115f, -0.102f, 0.08f, 0.115f, 0.102f, 0.145f, c2, light);
                });
                for (int side = -1; side <= 1; side += 2) {
                    poseStack.pushPose();
                    poseStack.translate(side * 0.10f, -0.11f, 0f);
                    poseStack.rotateDegrees(Axis.ZP, side * wing);
                    final int s = side;
                    collector.submitCustomGeometry(poseStack, glow, (pose, vc) ->
                            drawBox(pose, vc, minF(0, s * 0.18f), -0.01f, -0.08f, maxF(0, s * 0.18f), 0.01f, 0.08f, 0xCCFFFFFF, FULL_BRIGHT));
                    poseStack.popPose();
                }
            }
            default -> { // Baby Dragon
                float wing = 14f + (float) Math.sin(t * 0.35f) * 22f;
                collector.submitCustomGeometry(poseStack, solid, (pose, vc) -> {
                    // Body & head & tail
                    drawBox(pose, vc, -0.11f, -0.08f, -0.12f, 0.11f, 0.09f, 0.14f, c1, light);
                    drawBox(pose, vc, -0.12f, -0.22f, -0.24f, 0.12f, -0.04f, -0.04f, c1, light);
                    drawBox(pose, vc, -0.05f, -0.03f, 0.14f, 0.05f, 0.05f, 0.30f, c1, light);
                    // Horns
                    drawBox(pose, vc, -0.10f, -0.30f, -0.14f, -0.05f, -0.22f, -0.08f, c2, light);
                    drawBox(pose, vc, 0.05f, -0.30f, -0.14f, 0.10f, -0.22f, -0.08f, c2, light);
                });
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    int eye = 0xFF000000 | (c2 & 0xFFFFFF);
                    drawBox(pose, vc, -0.09f, -0.16f, -0.25f, -0.04f, -0.12f, -0.23f, eye, FULL_BRIGHT);
                    drawBox(pose, vc, 0.04f, -0.16f, -0.25f, 0.09f, -0.12f, -0.23f, eye, FULL_BRIGHT);
                });
                for (int side = -1; side <= 1; side += 2) {
                    poseStack.pushPose();
                    poseStack.translate(side * 0.11f, -0.06f, 0.0f);
                    poseStack.rotateDegrees(Axis.ZP, side * wing);
                    final int s = side;
                    collector.submitCustomGeometry(poseStack, solid, (pose, vc) ->
                            drawBox(pose, vc, minF(0, s * 0.24f), -0.02f, -0.10f, maxF(0, s * 0.24f), 0.02f, 0.10f, c1, light));
                    poseStack.popPose();
                }
            }
        }
        poseStack.popPose();
    }

    private static float minF(float a, float b) { return Math.min(a, b); }
    private static float maxF(float a, float b) { return Math.max(a, b); }

    private static void drawBox(PoseStack.Pose pose, VertexConsumer vc,
                                float x1, float y1, float z1, float x2, float y2, float z2, int argb, int light) {
        int a = (argb >>> 24) & 0xFF;
        if (a == 0) a = 255;
        int r = (argb >>> 16) & 0xFF;
        int g = (argb >>> 8) & 0xFF;
        int b = argb & 0xFF;
        int cTop = argb(a, r, g, b, 1.0f);
        int cSide = argb(a, r, g, b, 0.86f);
        int cBot = argb(a, r, g, b, 0.72f);

        // North (-Z)
        quad(pose, vc, x1, y1, z1, x2, y1, z1, x2, y2, z1, x1, y2, z1, cSide, light, 0f, 0f, -1f);
        // South (+Z)
        quad(pose, vc, x2, y1, z2, x1, y1, z2, x1, y2, z2, x2, y2, z2, cSide, light, 0f, 0f, 1f);
        // West (-X)
        quad(pose, vc, x1, y1, z2, x1, y1, z1, x1, y2, z1, x1, y2, z2, cSide, light, -1f, 0f, 0f);
        // East (+X)
        quad(pose, vc, x2, y1, z1, x2, y1, z2, x2, y2, z2, x2, y2, z1, cSide, light, 1f, 0f, 0f);
        // Top (-Y in entity model space)
        quad(pose, vc, x1, y1, z2, x2, y1, z2, x2, y1, z1, x1, y1, z1, cTop, light, 0f, -1f, 0f);
        // Bottom (+Y)
        quad(pose, vc, x1, y2, z1, x2, y2, z1, x2, y2, z2, x1, y2, z2, cBot, light, 0f, 1f, 0f);
    }

    private static int argb(int a, int r, int g, int b, float shade) {
        return (a << 24)
                | (Math.min(255, Math.round(r * shade)) << 16)
                | (Math.min(255, Math.round(g * shade)) << 8)
                | Math.min(255, Math.round(b * shade));
    }

    private static void quad(PoseStack.Pose pose, VertexConsumer vc,
                             float x1, float y1, float z1,
                             float x2, float y2, float z2,
                             float x3, float y3, float z3,
                             float x4, float y4, float z4,
                             int argb, int light, float nx, float ny, float nz) {
        vc.addVertex(pose, x1, y1, z1).setColor(argb).setUv(0f, 0f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x2, y2, z2).setColor(argb).setUv(1f, 0f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x3, y3, z3).setColor(argb).setUv(1f, 1f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
        vc.addVertex(pose, x4, y4, z4).setColor(argb).setUv(0f, 1f).setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose, nx, ny, nz);
    }
}
