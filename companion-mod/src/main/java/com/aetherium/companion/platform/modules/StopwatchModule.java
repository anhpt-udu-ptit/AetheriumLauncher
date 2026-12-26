package com.aetherium.companion.platform.modules;

import java.util.Locale;

public final class StopwatchModule {
    private static boolean running = false;
    private static long startedAtMs = 0L;
    private static long accumulatedMs = 0L;

    private StopwatchModule() {}

    public static boolean isRunning() { return running; }

    public static void toggle() {
        long now = System.currentTimeMillis();
        if (running) {
            accumulatedMs += (now - startedAtMs);
            running = false;
        } else {
            startedAtMs = now;
            running = true;
        }
    }

    public static void reset() {
        running = false;
        accumulatedMs = 0L;
        startedAtMs = 0L;
    }

    public static long elapsedMs() {
        return accumulatedMs + (running ? (System.currentTimeMillis() - startedAtMs) : 0L);
    }

    public static String formatElapsed() {
        long ms = Math.max(0L, elapsedMs());
        long tenths = (ms / 100L) % 10L;
        long totalSec = ms / 1000L;
        long secs = totalSec % 60L;
        long mins = (totalSec / 60L) % 60L;
        long hrs = totalSec / 3600L;
        if (hrs > 0) {
            return String.format(Locale.ROOT, "%d:%02d:%02d", hrs, mins, secs);
        }
        return String.format(Locale.ROOT, "%02d:%02d.%d", mins, secs, tenths);
    }
}
