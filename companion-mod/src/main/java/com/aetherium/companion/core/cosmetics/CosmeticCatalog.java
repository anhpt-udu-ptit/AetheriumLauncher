package com.aetherium.companion.core.cosmetics;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * Full built-in catalog combining procedural Cloaks/Auras/classics with 48 real
 * textured 3D models compiled from d:\MC Launcher\cosmetics (BuiltByBit Free EULA).
 */
public final class CosmeticCatalog {
    private static final List<CosmeticItem> PROCEDURAL = List.of(
            // Cloaks (10 — includes real Microsoft/Mojang account cape)
            new CosmeticItem("cloak_mojang_original", "Microsoft Account Cape", "Cape Tài Khoản Gốc (Microsoft)", CosmeticCategory.CLOAK, "mojang_original", 0xFF22C55E, 0xFF0F172A, false, null),
            new CosmeticItem("cloak_aether_prismatic", "Aether Prismatic", "Aether Prismatic", CosmeticCategory.CLOAK, "prismatic", 0xFF38BDF8, 0xFF1E293B, false, null),
            new CosmeticItem("cloak_starlight", "Starlight Nebula", "Tinh Vân Sao", CosmeticCategory.CLOAK, "starlight", 0xFF818CF8, 0xFF0F172A, false, null),
            new CosmeticItem("cloak_crimson_flame", "Crimson Flame", "Hỏa Diệm Đỏ", CosmeticCategory.CLOAK, "crimson", 0xFFEF4444, 0xFF450A0A, false, null),
            new CosmeticItem("cloak_emerald_tessera", "Emerald Tessera", "Ngọc Lục Bảo", CosmeticCategory.CLOAK, "emerald", 0xFF22C55E, 0xFF052E16, false, null),
            new CosmeticItem("cloak_royal_gold", "Royal Gold", "Hoàng Kim", CosmeticCategory.CLOAK, "gold", 0xFFFACC15, 0xFF422006, false, null),
            new CosmeticItem("cloak_chroma_wave", "Chroma Prism", "Cầu Vồng Prism", CosmeticCategory.CLOAK, "chroma", 0xFFE879F9, 0xFF38BDF8, true, null),
            new CosmeticItem("cloak_sakura", "Sakura Blossom", "Hoa Anh Đào", CosmeticCategory.CLOAK, "sakura", 0xFFF472B6, 0xFF4C1D45, false, null),
            new CosmeticItem("cloak_galaxy", "Cosmic Galaxy", "Ngân Hà", CosmeticCategory.CLOAK, "galaxy", 0xFFA855F7, 0xFF090D16, true, null),
            new CosmeticItem("cloak_neon_circuit", "Neon Circuit", "Mạch Điện Neon", CosmeticCategory.CLOAK, "circuit", 0xFF22D3EE, 0xFF0F172A, false, null),

            // Classic Procedural Headwear (5 kept as lightweight options)
            new CosmeticItem("head_halo_aether", "Aether Halo", "Hào Quang Xanh", CosmeticCategory.HEADWEAR, "halo", 0xFF38BDF8, 0xFFBAE6FD, true, null),
            new CosmeticItem("head_halo_gold", "Golden Halo", "Hào Quang Vàng", CosmeticCategory.HEADWEAR, "halo", 0xFFFACC15, 0xFFFEF08A, true, null),
            new CosmeticItem("head_cat_ears", "Cat Ears", "Tai Mèo", CosmeticCategory.HEADWEAR, "cat_ears", 0xFFF8FAFC, 0xFFF472B6, false, null),
            new CosmeticItem("head_bunny_ears", "Bunny Ears", "Tai Thỏ", CosmeticCategory.HEADWEAR, "bunny_ears", 0xFFF8FAFC, 0xFFFBCFE8, false, null),
            new CosmeticItem("head_cyber_visor", "Cyber Visor", "Kính Cyber", CosmeticCategory.HEADWEAR, "visor", 0xFF38BDF8, 0xFF0F172A, true, null),

            // Auras (10)
            new CosmeticItem("aura_aether_orbit", "Aether Orbit", "Quỹ Đạo Aether", CosmeticCategory.AURA, "orbit", 0xFF38BDF8, 0xFF818CF8, true, null),
            new CosmeticItem("aura_amethyst_sparks", "Amethyst Sparks", "Tia Tím Thạch Anh", CosmeticCategory.AURA, "sparks", 0xFFA855F7, 0xFFE879F9, true, null),
            new CosmeticItem("aura_solar_ring", "Solar Ring", "Vòng Mặt Trời", CosmeticCategory.AURA, "solar", 0xFFFACC15, 0xFFFB923C, true, null),
            new CosmeticItem("aura_frost_snow", "Frost Crystals", "Bông Tuyết Băng", CosmeticCategory.AURA, "frost", 0xFFBAE6FD, 0xFFFFFFFF, true, null),
            new CosmeticItem("aura_dragon_flame", "Dragon Flame", "Hỏa Long", CosmeticCategory.AURA, "dragon_flame", 0xFFEF4444, 0xFFF97316, true, null),
            new CosmeticItem("aura_sakura_vortex", "Sakura Vortex", "Xoáy Anh Đào", CosmeticCategory.AURA, "sakura_vortex", 0xFFF472B6, 0xFFFBCFE8, true, null),
            new CosmeticItem("aura_void_rift", "Void Rift", "Khe Nứt Hư Không", CosmeticCategory.AURA, "void_rift", 0xFF6366F1, 0xFF1E1B4B, true, null),
            new CosmeticItem("aura_lightning_storm", "Lightning Storm", "Bão Sấm Sét", CosmeticCategory.AURA, "lightning", 0xFF38BDF8, 0xFFFEF08A, true, null),
            new CosmeticItem("aura_emerald_runes", "Emerald Runes", "Cổ Ngữ Ngọc Lục", CosmeticCategory.AURA, "emerald_runes", 0xFF10B981, 0xFF6EE7B7, true, null),
            new CosmeticItem("aura_galaxy_rings", "Galaxy Dual Rings", "Song Vòng Ngân Hà", CosmeticCategory.AURA, "galaxy_rings", 0xFFC084FC, 0xFF38BDF8, true, null),

            // Hand Auras (6 — dedicated dual-hand energy rings & sparks)
            new CosmeticItem("hand_aether_rings", "Aether Hand Rings", "Vòng Tay Aether", CosmeticCategory.HAND_AURA, "hand_rings", 0xFF38BDF8, 0xFFBAE6FD, true, null),
            new CosmeticItem("hand_crimson_flame", "Crimson Flame Fists", "Hỏa Quyền Đỏ", CosmeticCategory.HAND_AURA, "hand_flame", 0xFFEF4444, 0xFFFACC15, true, null),
            new CosmeticItem("hand_frost_mist", "Frost Hand Mist", "Băng Giá Song Thủ", CosmeticCategory.HAND_AURA, "hand_frost", 0xFF7DD3FC, 0xFFFFFFFF, true, null),
            new CosmeticItem("hand_void_energy", "Void Hand Energy", "Năng Lượng Hư Không", CosmeticCategory.HAND_AURA, "hand_void", 0xFFA855F7, 0xFF312E81, true, null),
            new CosmeticItem("hand_golden_runes", "Golden Hand Runes", "Cổ Ngữ Hoàng Kim", CosmeticCategory.HAND_AURA, "hand_runes", 0xFFFACC15, 0xFFFB923C, true, null),
            new CosmeticItem("hand_sakura_sparks", "Sakura Hand Sparks", "Tia Hoa Anh Đào", CosmeticCategory.HAND_AURA, "hand_sakura", 0xFFF472B6, 0xFFFCE7F3, true, null)
    );

    public static final List<CosmeticItem> BUILT_IN = buildCatalog();

    private static List<CosmeticItem> buildCatalog() {
        List<CosmeticItem> out = new ArrayList<>();
        // Load all real textured 3D models FIRST so they appear at the top of each tab
        for (CosmeticModelData.CatalogEntry e : CosmeticModelData.loadCatalog()) {
            if (e == null || e.id == null || e.category == null) continue;
            CosmeticCategory cat;
            try {
                cat = CosmeticCategory.valueOf(e.category);
            } catch (IllegalArgumentException ignored) {
                continue;
            }
            out.add(new CosmeticItem(
                    "m3d_" + e.id,
                    e.nameEn != null ? e.nameEn : e.id,
                    e.nameVi != null ? e.nameVi : e.id,
                    cat,
                    "model:" + e.id,
                    CosmeticModelData.parseHexColor(e.primaryColor, 0xFF38BDF8),
                    CosmeticModelData.parseHexColor(e.secondaryColor, 0xFF1E293B),
                    e.animated,
                    null,
                    e.collection != null && !e.collection.isBlank() ? e.collection : "Community",
                    e.author != null && !e.author.isBlank() ? e.author : "Community",
                    e.source != null && !e.source.isBlank() ? e.source : "Community"
            ));
        }
        out.addAll(PROCEDURAL);
        return Collections.unmodifiableList(out);
    }

    private CosmeticCatalog() {}
}
