package com.aetherium.companion.core.cosmetics;

public record CosmeticItem(
        String id,
        String nameEn,
        String nameVi,
        CosmeticCategory category,
        String styleKey,
        int primaryColor,
        int secondaryColor,
        boolean animated,
        String customFilePath
) {
    public String name(boolean vi) {
        return vi ? nameVi : nameEn;
    }

    public boolean isCustomCape() {
        return customFilePath != null && !customFilePath.isBlank();
    }

    public boolean isModelBacked() {
        return styleKey != null && styleKey.startsWith("model:");
    }

    public String modelId() {
        return isModelBacked() ? styleKey.substring("model:".length()) : null;
    }
}
