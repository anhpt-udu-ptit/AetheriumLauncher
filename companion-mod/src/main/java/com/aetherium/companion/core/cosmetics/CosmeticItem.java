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
        String customFilePath,
        String collection,
        String author,
        String source
) {
    public CosmeticItem(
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
        this(id, nameEn, nameVi, category, styleKey, primaryColor, secondaryColor, animated, customFilePath,
                "Aetherium", "Aetherium Client", "Built-in");
    }

    public String name(boolean vi) {
        return vi ? nameVi : nameEn;
    }

    public boolean isCustomCape() {
        return customFilePath != null && !customFilePath.isBlank();
    }

    public boolean isMojangOriginalCape() {
        return "mojang_original".equals(styleKey);
    }

    public boolean isModelBacked() {
        return styleKey != null && styleKey.startsWith("model:");
    }

    public String modelId() {
        return isModelBacked() ? styleKey.substring("model:".length()) : null;
    }
}
