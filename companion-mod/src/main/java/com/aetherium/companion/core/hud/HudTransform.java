package com.aetherium.companion.core.hud;

/**
 * Serializable position/scale/mute transform for a built-in module or intercepted HUD layer.
 */
public final class HudTransform {
    public float dx;
    public float dy;
    public float scale;
    public boolean muted;

    public HudTransform() {
        this(0f, 0f, 1f, false);
    }

    public HudTransform(float dx, float dy, float scale, boolean muted) {
        this.dx = dx;
        this.dy = dy;
        this.scale = clampScale(scale);
        this.muted = muted;
    }

    public HudTransform copy() {
        return new HudTransform(dx, dy, scale, muted);
    }

    public boolean hasOffsetOrScale() {
        return Math.abs(dx) > 0.01f || Math.abs(dy) > 0.01f || Math.abs(scale - 1f) > 0.005f;
    }

    public void reset() {
        this.dx = 0f;
        this.dy = 0f;
        this.scale = 1f;
        this.muted = false;
    }

    public static float clampScale(float s) {
        if (Float.isNaN(s) || Float.isInfinite(s)) return 1f;
        return Math.max(0.5f, Math.min(2.5f, s));
    }
}
