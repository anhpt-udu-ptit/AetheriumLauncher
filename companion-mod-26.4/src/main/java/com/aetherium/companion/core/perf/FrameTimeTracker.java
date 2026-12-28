package com.aetherium.companion.core.perf;

import java.util.Arrays;

/**
 * Zero-allocation frame interval tracker providing avg FPS, frametime (ms), 1% low FPS,
 * and Aetherium's own HUD extraction cost in microseconds.
 */
public final class FrameTimeTracker {
    private static final int CAPACITY = 120;

    private final long[] frameIntervalsNs = new long[CAPACITY];
    private final long[] sortScratch = new long[CAPACITY];
    private int head = 0;
    private int count = 0;
    private long lastFrameNs = 0L;

    private long lastHudExtractNs = 0L;
    private long emaHudExtractNs = 0L;

    private float cachedAvgFps = 0f;
    private float cachedAvgMs = 0f;
    private float cachedOnePercentLowFps = 0f;
    private long lastComputeNs = 0L;

    public void recordFrame(long nowNs) {
        if (lastFrameNs > 0L) {
            long dt = nowNs - lastFrameNs;
            if (dt > 100_000L && dt < 2_000_000_000L) {
                frameIntervalsNs[head] = dt;
                head = (head + 1) % CAPACITY;
                if (count < CAPACITY) count++;
            }
        }
        lastFrameNs = nowNs;
        if (nowNs - lastComputeNs >= 250_000_000L) {
            recompute();
            lastComputeNs = nowNs;
        }
    }

    public void recordHudExtractDuration(long durationNs) {
        lastHudExtractNs = durationNs;
        if (emaHudExtractNs == 0L) {
            emaHudExtractNs = durationNs;
        } else {
            emaHudExtractNs = (emaHudExtractNs * 7L + durationNs) >>> 3;
        }
    }

    public void recompute() {
        if (count == 0) {
            cachedAvgFps = 0f;
            cachedAvgMs = 0f;
            cachedOnePercentLowFps = 0f;
            return;
        }
        long sum = 0L;
        for (int i = 0; i < count; i++) {
            long v = frameIntervalsNs[i];
            sum += v;
            sortScratch[i] = v;
        }
        Arrays.sort(sortScratch, 0, count);
        double avgNs = (double) sum / count;
        cachedAvgMs = (float) (avgNs / 1_000_000.0);
        cachedAvgFps = avgNs > 0.0 ? (float) (1_000_000_000.0 / avgNs) : 0f;

        // 99th percentile (slowest 1% frames)
        int p99Idx = Math.min(count - 1, Math.max(0, (int) Math.floor(count * 0.99)));
        long worstNs = sortScratch[p99Idx];
        cachedOnePercentLowFps = worstNs > 0L ? (float) (1_000_000_000.0 / worstNs) : 0f;
    }

    public float getAvgFps() { return cachedAvgFps; }
    public float getAvgFrametimeMs() { return cachedAvgMs; }
    public float getOnePercentLowFps() { return cachedOnePercentLowFps; }
    public long getLastHudExtractMicros() { return lastHudExtractNs / 1_000L; }
    public long getAvgHudExtractMicros() { return emaHudExtractNs / 1_000L; }
}
