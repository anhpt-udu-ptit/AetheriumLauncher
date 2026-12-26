package com.aetherium.companion.core.cosmetics;

import java.util.List;

/**
 * 34 free built-in procedural & 3D cosmetics across 5 categories.
 */
public final class CosmeticCatalog {
    public static final List<CosmeticItem> BUILT_IN = List.of(
            // Cloaks (9)
            new CosmeticItem("cloak_aether_prismatic", "Aether Prismatic", "Aether Prismatic", CosmeticCategory.CLOAK, "prismatic", 0xFF38BDF8, 0xFF1E293B, false, null),
            new CosmeticItem("cloak_starlight", "Starlight Nebula", "Tinh Vân Sao", CosmeticCategory.CLOAK, "starlight", 0xFF818CF8, 0xFF0F172A, false, null),
            new CosmeticItem("cloak_crimson_flame", "Crimson Flame", "Hỏa Diệm Đỏ", CosmeticCategory.CLOAK, "crimson", 0xFFEF4444, 0xFF450A0A, false, null),
            new CosmeticItem("cloak_emerald_tessera", "Emerald Tessera", "Ngọc Lục Bảo", CosmeticCategory.CLOAK, "emerald", 0xFF22C55E, 0xFF052E16, false, null),
            new CosmeticItem("cloak_royal_gold", "Royal Gold", "Hoàng Kim", CosmeticCategory.CLOAK, "gold", 0xFFFACC15, 0xFF422006, false, null),
            new CosmeticItem("cloak_chroma_wave", "Chroma Prism", "Cầu Vồng Prism", CosmeticCategory.CLOAK, "chroma", 0xFFE879F9, 0xFF38BDF8, true, null),
            new CosmeticItem("cloak_sakura", "Sakura Blossom", "Hoa Anh Đào", CosmeticCategory.CLOAK, "sakura", 0xFFF472B6, 0xFF4C1D45, false, null),
            new CosmeticItem("cloak_galaxy", "Cosmic Galaxy", "Ngân Hà", CosmeticCategory.CLOAK, "galaxy", 0xFFA855F7, 0xFF090D16, true, null),
            new CosmeticItem("cloak_neon_circuit", "Neon Circuit", "Mạch Điện Neon", CosmeticCategory.CLOAK, "circuit", 0xFF22D3EE, 0xFF0F172A, false, null),

            // Headwear (9)
            new CosmeticItem("head_halo_aether", "Aether Halo", "Hào Quang Xanh", CosmeticCategory.HEADWEAR, "halo", 0xFF38BDF8, 0xFFBAE6FD, true, null),
            new CosmeticItem("head_halo_gold", "Golden Halo", "Hào Quang Vàng", CosmeticCategory.HEADWEAR, "halo", 0xFFFACC15, 0xFFFEF08A, true, null),
            new CosmeticItem("head_crown", "Royal Crown", "Vương Miện", CosmeticCategory.HEADWEAR, "crown", 0xFFFACC15, 0xFFEF4444, false, null),
            new CosmeticItem("head_cat_ears", "Cat Ears", "Tai Mèo", CosmeticCategory.HEADWEAR, "cat_ears", 0xFFF8FAFC, 0xFFF472B6, false, null),
            new CosmeticItem("head_bunny_ears", "Bunny Ears", "Tai Thỏ", CosmeticCategory.HEADWEAR, "bunny_ears", 0xFFF8FAFC, 0xFFFBCFE8, false, null),
            new CosmeticItem("head_demon_horns", "Demon Horns", "Sừng Ác Quỷ", CosmeticCategory.HEADWEAR, "horns", 0xFFDC2626, 0xFF450A0A, false, null),
            new CosmeticItem("head_witch_hat", "Witch Hat", "Mũ Phù Thủy", CosmeticCategory.HEADWEAR, "witch_hat", 0xFF2E1065, 0xFFA855F7, false, null),
            new CosmeticItem("head_cyber_visor", "Cyber Visor", "Kính Cyber", CosmeticCategory.HEADWEAR, "visor", 0xFF38BDF8, 0xFF0F172A, true, null),
            new CosmeticItem("head_headphones", "Cyber Headset", "Tai Nghe Cyber", CosmeticCategory.HEADWEAR, "headphones", 0xFF1E293B, 0xFF38BDF8, false, null),

            // Bodywear / Wings (6)
            new CosmeticItem("wings_crystal_emerald", "Crystal Wings (Emerald)", "Cánh Pha Lê Xanh", CosmeticCategory.BODYWEAR, "crystal_wings", 0xFF22C55E, 0xFF86EFAC, true, null),
            new CosmeticItem("wings_crystal_ruby", "Crystal Wings (Ruby)", "Cánh Pha Lê Đỏ", CosmeticCategory.BODYWEAR, "crystal_wings", 0xFFF43F5E, 0xFFFECDD3, true, null),
            new CosmeticItem("wings_crystal_aether", "Crystal Wings (Aether)", "Cánh Pha Lê Aether", CosmeticCategory.BODYWEAR, "crystal_wings", 0xFF38BDF8, 0xFFBAE6FD, true, null),
            new CosmeticItem("wings_dragon_obsidian", "Obsidian Dragon Wings", "Cánh Rồng Bóng Đêm", CosmeticCategory.BODYWEAR, "dragon_wings", 0xFF1E1B4B, 0xFFA855F7, true, null),
            new CosmeticItem("wings_angel_seraph", "Seraph Angel Wings", "Cánh Thiên Thần", CosmeticCategory.BODYWEAR, "angel_wings", 0xFFF8FAFC, 0xFFFDE047, true, null),
            new CosmeticItem("wings_butterfly_monarch", "Monarch Butterfly", "Cánh Bướm Hoàng Kim", CosmeticCategory.BODYWEAR, "butterfly_wings", 0xFFF97316, 0xFF38BDF8, true, null),

            // Auras (4)
            new CosmeticItem("aura_aether_orbit", "Aether Orbit", "Quỹ Đạo Aether", CosmeticCategory.AURA, "orbit", 0xFF38BDF8, 0xFF818CF8, true, null),
            new CosmeticItem("aura_amethyst_sparks", "Amethyst Sparks", "Tia Tím Thạch Anh", CosmeticCategory.AURA, "sparks", 0xFFA855F7, 0xFFE879F9, true, null),
            new CosmeticItem("aura_solar_ring", "Solar Ring", "Vòng Mặt Trời", CosmeticCategory.AURA, "solar", 0xFFFACC15, 0xFFFB923C, true, null),
            new CosmeticItem("aura_frost_snow", "Frost Crystals", "Bông Tuyết Băng", CosmeticCategory.AURA, "frost", 0xFFBAE6FD, 0xFFFFFFFF, true, null),

            // Pets (6)
            new CosmeticItem("pet_baby_dragon", "Baby Dragon", "Rồng Con", CosmeticCategory.PET, "dragon", 0xFF3B0764, 0xFFE879F9, true, null),
            new CosmeticItem("pet_aether_cube", "Aether Cube", "Khối Aether", CosmeticCategory.PET, "cube", 0xFF141923, 0xFF38BDF8, true, null),
            new CosmeticItem("pet_mini_bee", "Mini Bee", "Ong Tí Hon", CosmeticCategory.PET, "bee", 0xFFFACC15, 0xFF1E1B4B, true, null),
            new CosmeticItem("pet_mini_fox", "Mini Fox", "Cáo Tí Hon", CosmeticCategory.PET, "fox", 0xFFEA580C, 0xFFFFF7ED, false, null),
            new CosmeticItem("pet_ghost", "Spirit Ghost", "Hồn Ma Nhí", CosmeticCategory.PET, "ghost", 0xFFE0F2FE, 0xFF38BDF8, true, null),
            new CosmeticItem("pet_rubber_duck", "Golden Duck", "Vịt Vàng", CosmeticCategory.PET, "duck", 0xFFFACC15, 0xFFF97316, false, null)
    );

    private CosmeticCatalog() {}
}
