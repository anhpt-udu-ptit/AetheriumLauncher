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
}
