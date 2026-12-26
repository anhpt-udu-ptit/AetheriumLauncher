package com.aetherium.companion.core.mods;

import java.util.ArrayList;
import java.util.List;

/**
 * Metadata for an installed Fabric mod JAR (enabled or .disabled).
 */
public final class ModEntryInfo {
    public final String fileName;
    public final String modId;
    public final String displayName;
    public final String version;
    public final boolean enabled;
    public final List<String> depends;
    public final List<String> requiredBy = new ArrayList<>();
    public boolean protectedCore;
    public boolean hasHud;
    public boolean hasConfig;
    public boolean supportsModToggle;

    public ModEntryInfo(
            String fileName,
            String modId,
            String displayName,
            String version,
            boolean enabled,
            List<String> depends) {
        this.fileName = fileName;
        this.modId = modId;
        this.displayName = displayName;
        this.version = version;
        this.enabled = enabled;
        this.depends = depends != null ? depends : List.of();
    }

    public boolean canDisableSafely() {
        return !protectedCore && requiredBy.isEmpty();
    }
}
