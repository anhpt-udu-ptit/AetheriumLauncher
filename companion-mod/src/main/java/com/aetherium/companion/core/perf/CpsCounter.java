package com.aetherium.companion.core.perf;

/**
 * Zero-allocation CPS counter backed by fixed-size primitive ring buffers.
 */
public final class CpsCounter {
    private static final int CAPACITY = 64;
    private static final long WINDOW_NS = 1_000_000_000L;

    private final long[] leftClicks = new long[CAPACITY];
    private final long[] rightClicks = new long[CAPACITY];
    private int leftHead = 0;
    private int rightHead = 0;
    private int leftCount = 0;
    private int rightCount = 0;

    public void recordLeftClick(long nowNs) {
        leftClicks[leftHead] = nowNs;
        leftHead = (leftHead + 1) & (CAPACITY - 1);
        if (leftCount < CAPACITY) leftCount++;
    }

    public void recordRightClick(long nowNs) {
        rightClicks[rightHead] = nowNs;
        rightHead = (rightHead + 1) & (CAPACITY - 1);
        if (rightCount < CAPACITY) rightCount++;
    }

    public int getLeftCps(long nowNs) {
        return countWithin(leftClicks, leftCount, nowNs);
    }

    public int getRightCps(long nowNs) {
        return countWithin(rightClicks, rightCount, nowNs);
    }

    private static int countWithin(long[] buf, int count, long nowNs) {
        long cutoff = nowNs - WINDOW_NS;
        int n = 0;
        for (int i = 0; i < count; i++) {
            if (buf[i] >= cutoff) n++;
        }
        return n;
    }
}
