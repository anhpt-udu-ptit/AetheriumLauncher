package com.aetherium.companion.core.cosmetics;

public enum CosmeticCategory {
    CLOAK("Cloaks", "Áo choàng"),
    HEADWEAR("Headwear", "Phụ kiện đầu"),
    BODYWEAR("Bodywear", "Cánh & Lưng"),
    AURA("Auras", "Hào quang"),
    PET("Pets", "Thú cưng");

    public final String labelEn;
    public final String labelVi;

    CosmeticCategory(String labelEn, String labelVi) {
        this.labelEn = labelEn;
        this.labelVi = labelVi;
    }

    public String label(boolean vi) {
        return vi ? labelVi : labelEn;
    }
}
