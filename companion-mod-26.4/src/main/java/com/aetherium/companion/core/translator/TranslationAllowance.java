package com.aetherium.companion.core.translator;

import java.util.ArrayDeque;
import java.util.Deque;

/**
 * Sliding-window rate limiter preventing automatic background translation
 * from spamming external endpoints and hitting HTTP 429 limits.
 */
public final class TranslationAllowance {
    public static final int DEFAULT_MAX_PER_MINUTE = 24;
    public static final int MAX_LINE_LEN = 1000;
    private static final long MINUTE_MS = 60_000L;

    private final int maxPerMinute;
    private final Deque<Long> timestamps = new ArrayDeque<>();

    public TranslationAllowance() {
        this(DEFAULT_MAX_PER_MINUTE);
    }

    public TranslationAllowance(int maxPerMinute) {
        this.maxPerMinute = Math.max(1, maxPerMinute);
    }

    public synchronized boolean take(int textLen, long nowMs) {
        while (!timestamps.isEmpty() && nowMs - timestamps.peekFirst() >= MINUTE_MS) {
            timestamps.pollFirst();
        }
        if (textLen > MAX_LINE_LEN || timestamps.size() >= maxPerMinute) {
            return false;
        }
        timestamps.addLast(nowMs);
        return true;
    }

    public synchronized int usedInLastMinute(long nowMs) {
        while (!timestamps.isEmpty() && nowMs - timestamps.peekFirst() >= MINUTE_MS) {
            timestamps.pollFirst();
        }
        return timestamps.size();
    }
}
