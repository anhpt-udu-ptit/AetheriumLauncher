package com.aetherium.companion.core.hud;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;

/**
 * Pure math helpers for HUD Editor clamping, magnetic snapping, guide lines, and bounded undo history.
 */
public final class HudLayoutMath {
    private HudLayoutMath() {}

    public static final float SNAP_THRESHOLD = 4.0f;
    public static final int MAX_UNDO_STEPS = 32;

    public record Rect(String id, float x, float y, float width, float height) {
        public float centerX() { return x + width * 0.5f; }
        public float centerY() { return y + height * 0.5f; }
        public float right() { return x + width; }
        public float bottom() { return y + height; }
    }

    public record SnapResult(float x, float y, boolean snappedX, float guideX, boolean snappedY, float guideY) {}

    public static float clamp(float value, float min, float max) {
        if (max < min) return min;
        return Math.max(min, Math.min(max, value));
    }

    public static Rect clampToScreen(Rect rect, float screenW, float screenH) {
        float w = Math.max(4f, Math.min(rect.width(), screenW));
        float h = Math.max(4f, Math.min(rect.height(), screenH));
        float cx = clamp(rect.x(), 0f, Math.max(0f, screenW - w));
        float cy = clamp(rect.y(), 0f, Math.max(0f, screenH - h));
        return new Rect(rect.id(), cx, cy, w, h);
    }

    public static SnapResult snap(
            float x,
            float y,
            float width,
            float height,
            float screenW,
            float screenH,
            List<Rect> others,
            String selfId,
            float threshold) {
        float bestX = x;
        float bestY = y;
        float bestDx = threshold + 0.01f;
        float bestDy = threshold + 0.01f;
        boolean snappedX = false;
        boolean snappedY = false;
        float guideX = 0f;
        float guideY = 0f;

        float margin = 6f;
        float[] targetXs = { margin, screenW * 0.5f, screenW - margin };
        float[] targetYs = { margin, screenH * 0.5f, screenH - margin };

        // Snap to screen margins & center
        for (float tx : targetXs) {
            float dLeft = Math.abs(x - tx);
            if (dLeft < bestDx) { bestDx = dLeft; bestX = tx; snappedX = true; guideX = tx; }
            float dCenter = Math.abs((x + width * 0.5f) - tx);
            if (dCenter < bestDx) { bestDx = dCenter; bestX = tx - width * 0.5f; snappedX = true; guideX = tx; }
            float dRight = Math.abs((x + width) - tx);
            if (dRight < bestDx) { bestDx = dRight; bestX = tx - width; snappedX = true; guideX = tx; }
        }
        for (float ty : targetYs) {
            float dTop = Math.abs(y - ty);
            if (dTop < bestDy) { bestDy = dTop; bestY = ty; snappedY = true; guideY = ty; }
            float dCenter = Math.abs((y + height * 0.5f) - ty);
            if (dCenter < bestDy) { bestDy = dCenter; bestY = ty - height * 0.5f; snappedY = true; guideY = ty; }
            float dBottom = Math.abs((y + height) - ty);
            if (dBottom < bestDy) { bestDy = dBottom; bestY = ty - height; snappedY = true; guideY = ty; }
        }

        // Snap to neighboring HUD edges and centers
        if (others != null) {
            for (Rect o : others) {
                if (o.id().equals(selfId)) continue;
                float[] oXs = { o.x(), o.centerX(), o.right() };
                for (float tx : oXs) {
                    float dLeft = Math.abs(x - tx);
                    if (dLeft < bestDx) { bestDx = dLeft; bestX = tx; snappedX = true; guideX = tx; }
                    float dRight = Math.abs((x + width) - tx);
                    if (dRight < bestDx) { bestDx = dRight; bestX = tx - width; snappedX = true; guideX = tx; }
                }
                float[] oYs = { o.y(), o.centerY(), o.bottom() };
                for (float ty : oYs) {
                    float dTop = Math.abs(y - ty);
                    if (dTop < bestDy) { bestDy = dTop; bestY = ty; snappedY = true; guideY = ty; }
                    float dBottom = Math.abs((y + height) - ty);
                    if (dBottom < bestDy) { bestDy = dBottom; bestY = ty - height; snappedY = true; guideY = ty; }
                }
            }
        }

        bestX = clamp(bestX, 0f, Math.max(0f, screenW - width));
        bestY = clamp(bestY, 0f, Math.max(0f, screenH - height));
        return new SnapResult(bestX, bestY, snappedX, guideX, snappedY, guideY);
    }

    public static final class UndoStack<T> {
        private final Deque<T> stack = new ArrayDeque<>();
        private final int limit;

        public UndoStack() {
            this(MAX_UNDO_STEPS);
        }

        public UndoStack(int limit) {
            this.limit = Math.max(1, limit);
        }

        public void push(T entry) {
            if (stack.size() >= limit) {
                stack.removeFirst();
            }
            stack.addLast(entry);
        }

        public T pop() {
            return stack.pollLast();
        }

        public boolean isEmpty() {
            return stack.isEmpty();
        }

        public void clear() {
            stack.clear();
        }

        public int size() {
            return stack.size();
        }
    }
}
