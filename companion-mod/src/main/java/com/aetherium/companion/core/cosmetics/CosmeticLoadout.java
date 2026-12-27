package com.aetherium.companion.core.cosmetics;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Serializable cosmetic loadout & saved outfits ("Fits").
 */
public final class CosmeticLoadout {
    public boolean cosmeticsEnabled = true;
    public boolean syncPublicCapes = false;
    public String activeOutfit = "Outfit #1";
    public Map<String, String> equipped = new LinkedHashMap<>();
    public Map<String, Map<String, String>> outfits = new LinkedHashMap<>();

    public String getEquipped(CosmeticCategory cat) {
        if (equipped == null) return null;
        return equipped.get(cat.name());
    }

    public boolean isEquipped(String itemId) {
        if (equipped == null || itemId == null) return false;
        return equipped.containsValue(itemId);
    }

    public boolean hasAnyEquipped() {
        return equipped != null && !equipped.isEmpty();
    }

    public void toggleEquip(CosmeticCategory cat, String itemId) {
        if (equipped == null) equipped = new LinkedHashMap<>();
        String cur = equipped.get(cat.name());
        if (itemId != null && itemId.equals(cur)) {
            equipped.remove(cat.name());
        } else if (itemId != null) {
            equipped.put(cat.name(), itemId);
        }
        syncActiveOutfit();
    }

    public void unequipAll() {
        if (equipped != null) equipped.clear();
    }

    public void saveCurrentToOutfit(String name) {
        if (name == null || name.isBlank()) return;
        if (outfits == null) outfits = new LinkedHashMap<>();
        if (equipped == null) equipped = new LinkedHashMap<>();
        outfits.put(name, new LinkedHashMap<>(equipped));
        activeOutfit = name;
    }

    public boolean loadOutfit(String name) {
        if (outfits == null || !outfits.containsKey(name)) return false;
        equipped = new LinkedHashMap<>(outfits.get(name));
        activeOutfit = name;
        return true;
    }

    public boolean deleteOutfit(String name) {
        if (outfits == null || name == null || outfits.size() <= 1) return false;
        if (outfits.remove(name) == null) return false;
        if (name.equals(activeOutfit)) {
            String first = outfits.keySet().iterator().next();
            loadOutfit(first);
        }
        return true;
    }

    public List<String> listOutfits() {
        if (outfits == null || outfits.isEmpty()) {
            saveCurrentToOutfit("Outfit #1");
        }
        return new ArrayList<>(outfits.keySet());
    }

    private void syncActiveOutfit() {
        if (outfits == null) outfits = new LinkedHashMap<>();
        if (activeOutfit == null || activeOutfit.isBlank()) activeOutfit = "Outfit #1";
        outfits.put(activeOutfit, new LinkedHashMap<>(equipped));
    }

    public static CosmeticLoadout createDefault() {
        CosmeticLoadout l = new CosmeticLoadout();
        l.equipped.put(CosmeticCategory.CLOAK.name(), "cloak_aether_prismatic");
        l.equipped.put(CosmeticCategory.HEADWEAR.name(), "head_halo_aether");
        l.equipped.put(CosmeticCategory.AURA.name(), "aura_amethyst_sparks");
        l.outfits.put("Outfit #1", new LinkedHashMap<>(l.equipped));
        return l;
    }
}
