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

import java.util.List;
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
    private static final ThreadLocal<float[][]> ANIM_SCRATCH = ThreadLocal.withInitial(() -> new float[][]{
            new float[3], new float[3], new float[3]
    });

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
                case HAND_AURA -> renderHandAuraBoth(poseStack, collector, glow, cardItem, t);
                case PET -> renderPet(poseStack, collector, solid, glow, cardItem, t, FULL_BRIGHT, true);
                default -> {}
            }
            return;
        }

        Minecraft mc = Minecraft.getInstance();
        boolean isPreview = state.id == LOCKER_PREVIEW_ENTITY_ID;
        boolean isLocal = mc.player != null && state.id == mc.player.getId();

        CosmeticManager mgr = client.cosmetics();
        CosmeticItem head = null;
        CosmeticItem body = null;
        CosmeticItem aura = null;
        CosmeticItem handAura = null;
        CosmeticItem pet = null;

        if (isPreview || isLocal) {
            CosmeticLoadout loadout = mgr.loadout();
            if (!loadout.cosmeticsEnabled) return;
            head = mgr.findById(loadout.getEquipped(CosmeticCategory.HEADWEAR));
            body = mgr.findById(loadout.getEquipped(CosmeticCategory.BODYWEAR));
            aura = mgr.findById(loadout.getEquipped(CosmeticCategory.AURA));
            handAura = mgr.findById(loadout.getEquipped(CosmeticCategory.HAND_AURA));
            pet = mgr.findById(loadout.getEquipped(CosmeticCategory.PET));
        } else if (client.profiles().state().syncMultiplayerCosmetics && mc.level != null) {
            net.minecraft.world.entity.Entity ent = mc.level.getEntity(state.id);
            if (!(ent instanceof net.minecraft.client.player.AbstractClientPlayer other)) return;
            AetheriumCosmeticSyncClient.PeerLoadout peer = AetheriumCosmeticSyncClient.getOrRequestPeerLoadout(other.getUUID());
            if (peer == null) return;
            head = mgr.findById(peer.head());
            body = mgr.findById(peer.body());
            aura = mgr.findById(peer.aura());
            pet = mgr.findById(peer.pet());
        } else {
            return;
        }

        // HEADWEAR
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

        // BODYWEAR / WINGS / TAILS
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
        if (aura != null) {
            renderAura(poseStack, collector, glow, aura, t);
        }

        // HAND AURA
        if (handAura != null) {
            renderHandAuraBoth(poseStack, collector, glow, handAura, t);
        }

        // PET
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
        if (model == null) return;
        boolean hasBones = model.bones != null && !model.bones.isEmpty();
        boolean hasCubes = model.cubes != null && !model.cubes.isEmpty();
        if (!hasBones && !hasCubes) return;

        RenderType rt = RenderTypes.entityCutout(CosmeticModelRegistry.getTexture(modelId));
        String att = model.attachment != null ? model.attachment : "head";
        float s = model.scale;

        Minecraft mc = Minecraft.getInstance();
        boolean isMoving = !cardPreview && mc != null && mc.player != null
                && mc.player.getDeltaMovement().horizontalDistanceSqr() > 0.002;
        boolean activeFlight = !cardPreview && mc != null && mc.player != null
                && (!mc.player.onGround() || mc.player.getDeltaMovement().horizontalDistanceSqr() > 0.008);

        CosmeticModelData.AnimClip clip = null;
        float animTimeSec = 0f;
        if (model.animations != null && !model.animations.isEmpty()) {
            if (isMoving && model.animations.containsKey("walk")) {
                clip = model.animations.get("walk");
            } else if (model.animations.containsKey("idle")) {
                clip = model.animations.get("idle");
            } else {
                clip = model.animations.values().iterator().next();
            }
            if (clip != null && clip.length > 0.001f) {
                float rawSec = t / 20.0f;
                animTimeSec = clip.loop ? (rawSec % clip.length) : Math.min(rawSec, clip.length);
            }
        }
        boolean hasOrigAnim = clip != null && clip.tracks != null && !clip.tracks.isEmpty();

        poseStack.pushPose();
        boolean isWings = "body_wings".equals(att);
        switch (att) {
            case "head" -> {
                this.getParentModel().head.translateAndRotate(poseStack);
                if (model.useDisplayHead) {
                    // Exact Vanilla CustomHeadLayer transform (right-handed, determinant +1)
                    poseStack.translate(0f, -0.25f, 0f);
                    poseStack.rotateDegrees(Axis.YP, 180f);
                    poseStack.scale(0.625f, -0.625f, -0.625f);
                    poseStack.translate(model.offsetX, model.offsetY, model.offsetZ);
                    if (Math.abs(model.rotZ) > 0.01f) poseStack.rotateDegrees(Axis.ZP, model.rotZ);
                    if (Math.abs(model.rotY) > 0.01f) poseStack.rotateDegrees(Axis.YP, model.rotY);
                    if (Math.abs(model.rotX) > 0.01f) poseStack.rotateDegrees(Axis.XP, model.rotX);
                    poseStack.scale(model.scaleX, model.scaleY, model.scaleZ);
                } else {
                    poseStack.translate(model.offsetX, -0.50f + model.offsetY, model.offsetZ);
                    poseStack.rotateDegrees(Axis.YP, 180f + model.rotY);
                    poseStack.scale(s, -s, -s);
                }
            }
            case "body_wings" -> {
                this.getParentModel().body.translateAndRotate(poseStack);
                float breath = hasOrigAnim ? 0f : (float) Math.sin(t * 0.14f) * 0.012f;
                poseStack.translate(model.offsetX, 0.28f + model.offsetY + breath, 0.28f + model.offsetZ);
                poseStack.rotateDegrees(Axis.YP, 180f + model.rotY);
                poseStack.scale(s, -s, -s);
            }
            case "body_back" -> {
                this.getParentModel().body.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, 0.34f + model.offsetY, 0.15f + model.offsetZ);
                poseStack.rotateDegrees(Axis.YP, 180f + model.rotY);
                poseStack.scale(s, -s, -s);
            }
            case "body_tail" -> {
                this.getParentModel().body.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, 0.64f + model.offsetY, 0.14f + model.offsetZ);
                float wag = (float) Math.sin(t * 0.18f) * 8f;
                poseStack.rotateDegrees(Axis.YP, 180f + model.rotY + wag);
                poseStack.scale(s, -s, -s);
            }
            case "pet" -> {
                float bob = (float) Math.sin(t * 0.18f) * (hasOrigAnim ? 0.014f : 0.042f);
                if (cardPreview) {
                    poseStack.translate(0f, 0.85f + bob, 0f);
                } else {
                    poseStack.translate(0.62f, 0.34f + bob, 0.12f);
                }
                float sway = hasOrigAnim ? 4f : 10f;
                poseStack.rotateDegrees(Axis.YP, 180f + model.rotY + (float) Math.sin(t * 0.09f) * sway);
                poseStack.scale(s, -s, -s);
            }
            default -> {
                this.getParentModel().head.translateAndRotate(poseStack);
                poseStack.translate(model.offsetX, -0.50f + model.offsetY, model.offsetZ);
                poseStack.rotateDegrees(Axis.YP, 180f + model.rotY);
                poseStack.scale(s, -s, -s);
            }
        }

        // Smooth dual-wing flap fallback when wing model has no keyframe animation
        float flapDeg = 0f;
        float wingPitchDeg = 0f;
        if (isWings && !hasOrigAnim) {
            float speed = activeFlight ? 0.42f : 0.16f;
            float amp = activeFlight ? 22f : 12f;
            // Always sweep backward (+4..+38 deg) so butterfly/fairy/angel wings never clip through chest
            flapDeg = 22f + (float) Math.sin(t * speed) * amp;
            wingPitchDeg = (float) Math.cos(t * speed) * (activeFlight ? 6f : 2.5f);
        }

        final int frameCount = Math.max(1, model.frameCount);
        final int frame = frameCount > 1 ? (((int) (t / Math.max(1, model.frameTimeTicks))) % frameCount) : 0;
        final int useLight = item.animated() ? FULL_BRIGHT : light;

        if (hasBones) {
            for (CosmeticModelData.Bone bone : model.bones) {
                renderBone(poseStack, collector, rt, bone, clip, animTimeSec, isWings && !hasOrigAnim, flapDeg, wingPitchDeg, useLight, frame, frameCount);
            }
        } else {
            for (CosmeticModelData.Cube cube : model.cubes) {
                renderModelCube(poseStack, collector, rt, cube, isWings && !hasOrigAnim, flapDeg, wingPitchDeg, useLight, frame, frameCount);
            }
        }
        poseStack.popPose();
    }

    private static void renderBone(PoseStack poseStack, SubmitNodeCollector collector, RenderType rt,
                                   CosmeticModelData.Bone bone, CosmeticModelData.AnimClip clip, float animTimeSec,
                                   boolean applyWingFlap, float flapDeg, float wingPitchDeg,
                                   int useLight, int frame, int frameCount) {
        if (bone == null) return;
        float ox = bone.origin != null && bone.origin.length > 0 ? bone.origin[0] : 0f;
        float oy = bone.origin != null && bone.origin.length > 1 ? bone.origin[1] : 0f;
        float oz = bone.origin != null && bone.origin.length > 2 ? bone.origin[2] : 0f;
        float rrx = bone.rot != null && bone.rot.length > 0 ? bone.rot[0] : 0f;
        float rry = bone.rot != null && bone.rot.length > 1 ? bone.rot[1] : 0f;
        float rrz = bone.rot != null && bone.rot.length > 2 ? bone.rot[2] : 0f;

        float px = 0f, py = 0f, pz = 0f;
        float ax = 0f, ay = 0f, az = 0f;
        float sx = 1f, sy = 1f, sz = 1f;
        if (clip != null && clip.tracks != null && bone.name != null) {
            CosmeticModelData.BoneTrack track = clip.tracks.get(bone.name);
            if (track != null) {
                float[][] scratch = ANIM_SCRATCH.get();
                if (track.pos != null && !track.pos.isEmpty()) {
                    sampleTrack(track.pos, animTimeSec, scratch[0], 0f);
                    px = scratch[0][0]; py = scratch[0][1]; pz = scratch[0][2];
                }
                if (track.rot != null && !track.rot.isEmpty()) {
                    sampleTrack(track.rot, animTimeSec, scratch[1], 0f);
                    ax = scratch[1][0]; ay = scratch[1][1]; az = scratch[1][2];
                }
                if (track.scale != null && !track.scale.isEmpty()) {
                    sampleTrack(track.scale, animTimeSec, scratch[2], 1f);
                    sx = scratch[2][0]; sy = scratch[2][1]; sz = scratch[2][2];
                }
            }
        }

        poseStack.pushPose();
        poseStack.translate(ox + px, oy + py, oz + pz);
        float totZ = rrz + az, totY = rry + ay, totX = rrx + ax;
        // Blockbench bone rotation order is ZYX
        if (Math.abs(totZ) > 0.005f) poseStack.rotateDegrees(Axis.ZP, totZ);
        if (Math.abs(totY) > 0.005f) poseStack.rotateDegrees(Axis.YP, totY);
        if (Math.abs(totX) > 0.005f) poseStack.rotateDegrees(Axis.XP, totX);
        if (Math.abs(sx - 1f) > 0.002f || Math.abs(sy - 1f) > 0.002f || Math.abs(sz - 1f) > 0.002f) {
            poseStack.scale(Math.max(0.001f, sx), Math.max(0.001f, sy), Math.max(0.001f, sz));
        }
        poseStack.translate(-ox, -oy, -oz);

        if (bone.cubes != null) {
            for (CosmeticModelData.Cube cube : bone.cubes) {
                renderModelCube(poseStack, collector, rt, cube, applyWingFlap, flapDeg, wingPitchDeg, useLight, frame, frameCount);
            }
        }
        if (bone.children != null) {
            for (CosmeticModelData.Bone child : bone.children) {
                renderBone(poseStack, collector, rt, child, clip, animTimeSec, applyWingFlap, flapDeg, wingPitchDeg, useLight, frame, frameCount);
            }
        }
        poseStack.popPose();
    }

    private static void renderModelCube(PoseStack poseStack, SubmitNodeCollector collector, RenderType rt,
                                        CosmeticModelData.Cube cube, boolean applyWingFlap,
                                        float flapDeg, float wingPitchDeg, int useLight, int frame, int frameCount) {
        if (cube == null || cube.faces == null || cube.faces.isEmpty()) return;
        float rx = cube.rot != null && cube.rot.length > 0 ? cube.rot[0] : 0f;
        float ry = cube.rot != null && cube.rot.length > 1 ? cube.rot[1] : 0f;
        float rz = cube.rot != null && cube.rot.length > 2 ? cube.rot[2] : 0f;
        boolean hasRot = Math.abs(rx) > 0.01f || Math.abs(ry) > 0.01f || Math.abs(rz) > 0.01f;

        poseStack.pushPose();
        if (applyWingFlap && cube.wingSide != 0) {
            float pivotX = cube.wingSide * 0.06f;
            poseStack.translate(pivotX, 0f, 0f);
            // Right-hand rule around +Y: negative for +X wing and positive for -X wing sweeps wings BACKWARD (+Z)
            poseStack.rotateDegrees(Axis.YP, -cube.wingSide * flapDeg);
            poseStack.rotateDegrees(Axis.XP, wingPitchDeg);
            poseStack.translate(-pivotX, 0f, 0f);
        }
        if (hasRot && cube.origin != null && cube.origin.length == 3) {
            poseStack.translate(cube.origin[0], cube.origin[1], cube.origin[2]);
            if (Math.abs(rz) > 0.01f) poseStack.rotateDegrees(Axis.ZP, rz);
            if (Math.abs(ry) > 0.01f) poseStack.rotateDegrees(Axis.YP, ry);
            if (Math.abs(rx) > 0.01f) poseStack.rotateDegrees(Axis.XP, rx);
            poseStack.translate(-cube.origin[0], -cube.origin[1], -cube.origin[2]);
        }
        final CosmeticModelData.Cube cRef = cube;
        collector.submitCustomGeometry(poseStack, rt, (pose, vc) -> emitModelCube(pose, vc, cRef, useLight, frame, frameCount));
        poseStack.popPose();
    }

    private static void sampleTrack(List<CosmeticModelData.Keyframe> kfs, float t, float[] out, float defVal) {
        int n = kfs.size();
        if (n == 0) {
            out[0] = defVal; out[1] = defVal; out[2] = defVal;
            return;
        }
        CosmeticModelData.Keyframe first = kfs.get(0);
        if (n == 1 || t <= first.t) {
            copyVec3(first.v, out, defVal);
            return;
        }
        CosmeticModelData.Keyframe last = kfs.get(n - 1);
        if (t >= last.t) {
            copyVec3(last.v, out, defVal);
            return;
        }
        int i1 = 0;
        for (int i = 0; i < n - 1; i++) {
            if (t >= kfs.get(i).t && t <= kfs.get(i + 1).t) {
                i1 = i;
                break;
            }
        }
        CosmeticModelData.Keyframe k1 = kfs.get(i1);
        CosmeticModelData.Keyframe k2 = kfs.get(i1 + 1);
        if (k1.interp == 2) { // step
            copyVec3(k1.v, out, defVal);
            return;
        }
        float dt = Math.max(0.0001f, k2.t - k1.t);
        float u = (t - k1.t) / dt;
        if (k1.interp == 1 && n >= 3) { // catmullrom
            CosmeticModelData.Keyframe k0 = kfs.get(Math.max(0, i1 - 1));
            CosmeticModelData.Keyframe k3 = kfs.get(Math.min(n - 1, i1 + 2));
            float u2 = u * u;
            float u3 = u2 * u;
            for (int c = 0; c < 3; c++) {
                float p0 = k0.v != null && k0.v.length > c ? k0.v[c] : defVal;
                float p1 = k1.v != null && k1.v.length > c ? k1.v[c] : defVal;
                float p2 = k2.v != null && k2.v.length > c ? k2.v[c] : defVal;
                float p3 = k3.v != null && k3.v.length > c ? k3.v[c] : defVal;
                out[c] = 0.5f * ((2f * p1)
                        + (-p0 + p2) * u
                        + (2f * p0 - 5f * p1 + 4f * p2 - p3) * u2
                        + (-p0 + 3f * p1 - 3f * p2 + p3) * u3);
            }
        } else { // linear
            for (int c = 0; c < 3; c++) {
                float p1 = k1.v != null && k1.v.length > c ? k1.v[c] : defVal;
                float p2 = k2.v != null && k2.v.length > c ? k2.v[c] : defVal;
                out[c] = p1 + (p2 - p1) * u;
            }
        }
    }

    private static void copyVec3(float[] src, float[] dst, float defVal) {
        dst[0] = src != null && src.length > 0 ? src[0] : defVal;
        dst[1] = src != null && src.length > 1 ? src[1] : defVal;
        dst[2] = src != null && src.length > 2 ? src[2] : defVal;
    }

    private static void emitModelCube(PoseStack.Pose pose, VertexConsumer vc, CosmeticModelData.Cube c,
                                      int light, int frame, int frameCount) {
        float x1 = c.from[0], y1 = c.from[1], z1 = c.from[2];
        float x2 = c.to[0], y2 = c.to[1], z2 = c.to[2];
        float invFrames = frameCount > 1 ? (1.0f / frameCount) : 1.0f;
        float vShift = frameCount > 1 ? (frame * invFrames) : 0.0f;
        for (var e : c.faces.entrySet()) {
            float[] uv = e.getValue();
            if (uv == null || uv.length < 4) continue;
            float u0 = uv[0], u1 = uv[2];
            float v0 = frameCount > 1 ? (vShift + uv[1] * invFrames) : uv[1];
            float v1 = frameCount > 1 ? (vShift + uv[3] * invFrames) : uv[3];
            int rot = uv.length >= 5 ? (((int) uv[4]) % 360 + 360) % 360 : 0;
            // All 6 faces use outward CCW winding (TL, BL, BR, TR) so backface culling hides interior faces cleanly
            switch (e.getKey()) {
                case "north" -> uvQuad(pose, vc, x2, y2, z1, x2, y1, z1, x1, y1, z1, x1, y2, z1, u0, v0, u1, v1, rot, 0xFFF2F2F2, light, 0f, 0f, -1f);
                case "south" -> uvQuad(pose, vc, x1, y2, z2, x1, y1, z2, x2, y1, z2, x2, y2, z2, u0, v0, u1, v1, rot, 0xFFF2F2F2, light, 0f, 0f, 1f);
                case "east" -> uvQuad(pose, vc, x2, y2, z2, x2, y1, z2, x2, y1, z1, x2, y2, z1, u0, v0, u1, v1, rot, 0xFFDFDFDF, light, 1f, 0f, 0f);
                case "west" -> uvQuad(pose, vc, x1, y2, z1, x1, y1, z1, x1, y1, z2, x1, y2, z2, u0, v0, u1, v1, rot, 0xFFDFDFDF, light, -1f, 0f, 0f);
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
        // Mapped to outward CCW vertex order (TL, BL, BR, TR)
        switch (rotDeg) {
            case 90 -> { us = new float[]{u0, u1, u1, u0}; vs = new float[]{v1, v1, v0, v0}; }
            case 180 -> { us = new float[]{u1, u1, u0, u0}; vs = new float[]{v1, v0, v0, v1}; }
            case 270 -> { us = new float[]{u1, u0, u0, u1}; vs = new float[]{v0, v0, v1, v1}; }
            default -> { us = new float[]{u0, u0, u1, u1}; vs = new float[]{v0, v1, v1, v0}; }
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
            case "dragon_flame" -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                for (int i = 0; i < 12; i++) {
                    double ang = t * 0.14f + i * (Math.PI * 2.0 / 6.0);
                    float progress = ((t * 0.045f + i * 0.17f) % 1.0f);
                    float r = 0.50f + progress * 0.22f;
                    float px = (float) Math.cos(ang) * r;
                    float pz = (float) Math.sin(ang) * r;
                    float py = 1.40f - progress * 1.55f;
                    float s = 0.055f * (1f - progress * 0.45f);
                    drawBox(pose, vc, px - s, py - s, pz - s, px + s, py + s, pz + s, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                }
            });
            case "sakura_vortex" -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                for (int i = 0; i < 14; i++) {
                    double ang = t * 0.07f + i * (Math.PI * 2.0 / 7.0);
                    float r = 0.55f + (float) Math.sin(t * 0.09f + i * 0.8f) * 0.18f;
                    float px = (float) Math.cos(ang) * r;
                    float pz = (float) Math.sin(ang) * r;
                    float py = -0.15f + ((t * 0.022f + i * 0.15f) % 1.65f);
                    drawBox(pose, vc, px - 0.045f, py - 0.015f, pz - 0.028f, px + 0.045f, py + 0.015f, pz + 0.028f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                }
            });
            case "void_rift" -> {
                poseStack.pushPose();
                poseStack.translate(0f, 0.72f, 0f);
                poseStack.rotateDegrees(Axis.YP, -t * 1.8f);
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    for (int i = 0; i < 10; i++) {
                        double ang = i * (Math.PI * 2.0 / 10.0);
                        float px = (float) Math.cos(ang) * 0.68f;
                        float pz = (float) Math.sin(ang) * 0.68f;
                        float py = (float) Math.sin(t * 0.12f + i) * 0.18f;
                        drawBox(pose, vc, px - 0.05f, py - 0.09f, pz - 0.02f, px + 0.05f, py + 0.09f, pz + 0.02f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                    }
                });
                poseStack.popPose();
            }
            case "lightning" -> collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                int step = (int) (t * 0.8f);
                for (int i = 0; i < 4; i++) {
                    double ang = step * 1.37 + i * (Math.PI * 2.0 / 4.0);
                    float r = 0.58f;
                    for (int seg = 0; seg < 4; seg++) {
                        float j = ((seg + step + i) % 2 == 0 ? 0.06f : -0.06f);
                        float px = (float) Math.cos(ang) * (r + j);
                        float pz = (float) Math.sin(ang) * (r - j);
                        float py = -0.10f + seg * 0.36f;
                        drawBox(pose, vc, px - 0.022f, py, pz - 0.022f, px + 0.022f, py + 0.34f, pz + 0.022f, (seg % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                    }
                }
            });
            case "emerald_runes" -> {
                poseStack.pushPose();
                poseStack.translate(0f, 1.32f, 0f);
                poseStack.rotateDegrees(Axis.YP, t * 1.5f);
                collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                    for (int i = 0; i < 8; i++) {
                        double ang = i * (Math.PI * 2.0 / 8.0);
                        float px = (float) Math.cos(ang) * 0.66f;
                        float pz = (float) Math.sin(ang) * 0.66f;
                        drawBox(pose, vc, px - 0.05f, -0.02f, pz - 0.05f, px + 0.05f, 0.02f, pz + 0.05f, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                    }
                });
                poseStack.popPose();
            }
            case "galaxy_rings" -> {
                for (int ring = 0; ring < 2; ring++) {
                    poseStack.pushPose();
                    poseStack.translate(0f, 0.68f, 0f);
                    poseStack.rotateDegrees(Axis.XP, ring == 0 ? 28f : -28f);
                    poseStack.rotateDegrees(Axis.YP, (ring == 0 ? 1f : -1f) * t * 2.0f);
                    final int col = ring == 0 ? c1 : c2;
                    collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                        for (int i = 0; i < 12; i++) {
                            double ang = i * (Math.PI * 2.0 / 12.0);
                            float px = (float) Math.cos(ang) * 0.66f;
                            float pz = (float) Math.sin(ang) * 0.66f;
                            drawBox(pose, vc, px - 0.032f, -0.02f, pz - 0.032f, px + 0.032f, 0.02f, pz + 0.032f, col, FULL_BRIGHT);
                        }
                    });
                    poseStack.popPose();
                }
            }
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

    private void renderHandAuraBoth(PoseStack poseStack, SubmitNodeCollector collector, RenderType glow, CosmeticItem item, float t) {
        int c1 = 0xEE000000 | (item.primaryColor() & 0xFFFFFF);
        int c2 = 0xEE000000 | (item.secondaryColor() & 0xFFFFFF);
        for (int hand = 0; hand < 2; hand++) {
            var arm = (hand == 0) ? this.getParentModel().rightArm : this.getParentModel().leftArm;
            float xOff = (hand == 0) ? -0.06f : 0.06f;
            float phase = hand == 0 ? 0f : (float) Math.PI;
            poseStack.pushPose();
            arm.translateAndRotate(poseStack);
            poseStack.translate(xOff, 0.52f, 0f);
            poseStack.rotateDegrees(Axis.YP, (hand == 0 ? 1f : -1f) * t * 3.8f);
            collector.submitCustomGeometry(poseStack, glow, (pose, vc) -> {
                int count = 6;
                for (int i = 0; i < count; i++) {
                    double ang = i * (Math.PI * 2.0 / count) + phase;
                    float r = 0.21f;
                    float px = (float) Math.cos(ang) * r;
                    float pz = (float) Math.sin(ang) * r;
                    float py = (float) Math.sin(t * 0.22f + i + phase) * 0.08f;
                    float sz = "hand_flame".equals(item.styleKey()) ? 0.036f : 0.028f;
                    drawBox(pose, vc, px - sz, py - sz, pz - sz, px + sz, py + sz, pz + sz, (i % 2 == 0) ? c1 : c2, FULL_BRIGHT);
                }
            });
            poseStack.popPose();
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
