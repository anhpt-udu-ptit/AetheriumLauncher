package com.aetherium.companion.core.servers;

import java.util.List;

/**
 * Curated catalog of 40+ popular Global & Vietnamese Minecraft servers for in-game Discover.
 * Live online counts, ping, MOTD, and favicons are fetched directly via MC's real SLP pinger.
 */
public final class ServerDiscoverCatalog {
    public record DiscoverServer(
            String id,
            String name,
            String ip,
            String badge,
            String category,
            List<String> tags,
            String description,
            int bannerColor1,
            int bannerColor2,
            int accentColor
    ) {}

    public static final List<DiscoverServer> ALL_SERVERS = List.of(
            // Global Featured & Trending
            new DiscoverServer("hypixel", "Hypixel", "mc.hypixel.net", "Featured", "Minigames",
                    List.of("Minigames", "Skyblock", "PvP", "BedWars"), "The largest Minecraft minigames & SkyBlock network.", 0xFF4C1D95, 0xFF1E1B4B, 0xFFFACC15),
            new DiscoverServer("donutsmp", "DonutSMP", "donutsmp.net", "Featured", "Survival",
                    List.of("Survival", "SMP", "PvP", "Economy"), "Fast-paced survival SMP with auctions and clans.", 0xFF0C4A6E, 0xFF082F49, 0xFF38BDF8),
            new DiscoverServer("minemen", "Minemen Club", "minemen.club", "Official", "PvP",
                    List.of("Practice", "PvP", "Duels", "Ranked"), "Competitive PvP practice and ranked ladders.", 0xFF701A75, 0xFF2E1065, 0xFFE879F9),
            new DiscoverServer("pvpclub", "PvP Club", "pvp.club", "Partner", "PvP",
                    List.of("Practice", "PvP", "Crystal", "Duels"), "Modern 1.21+ crystal & sword PvP practice server.", 0xFF134E4A, 0xFF042F2E, 0xFF2DD4BF),
            new DiscoverServer("pvphq", "PvPHQ", "pvphq.net", "Official", "PvP",
                    List.of("Practice", "PvP", "Ranked", "Events"), "Clean ranked PvP arenas with low-latency queues.", 0xFF1E3A8A, 0xFF0F172A, 0xFF60A5FA),
            new DiscoverServer("wynncraft", "Wynncraft", "play.wynncraft.com", "Featured", "RPG",
                    List.of("MMORPG", "Quests", "PVE", "Classes"), "Massive custom MMORPG inside vanilla Minecraft.", 0xFF14532D, 0xFF052E16, 0xFF4ADE80),
            new DiscoverServer("mccisland", "MCC Island", "play.mccisland.net", "Official", "Minigames",
                    List.of("Minigames", "Parkour", "PvP", "Casual"), "Official MC Championship community minigames.", 0xFF7C2D12, 0xFF431407, 0xFFFB923C),
            new DiscoverServer("cubecraft", "CubeCraft", "play.cubecraft.net", "Featured", "Minigames",
                    List.of("Minigames", "Skywars", "EggWars", "Parkour"), "Classic EggWars, SkyWars, and party minigames.", 0xFF1E40AF, 0xFF172554, 0xFF38BDF8),
            new DiscoverServer("hoplite", "Hoplite", "hoplite.gg", "Partner", "PvP",
                    List.of("Battle Royale", "PvP", "UHC", "Events"), "Custom Battle Royale with legendary weapons.", 0xFF7F1D1D, 0xFF450A0A, 0xFFF87171),
            new DiscoverServer("complex", "Complex Gaming", "hub.mc-complex.com", "Partner", "Survival",
                    List.of("Skyblock", "Survival", "Factions", "Prison"), "Multi-gamemode network with SkyBlock & Survival.", 0xFF0F766E, 0xFF042F2E, 0xFF34D399),
            new DiscoverServer("jartex", "JartexNetwork", "play.jartexnetwork.com", "Partner", "Minigames",
                    List.of("BedWars", "Skywars", "Prison", "Survival"), "Popular cracked & premium minigames network.", 0xFF78350F, 0xFF451A03, 0xFFFBBF24),
            new DiscoverServer("pika", "PikaNetwork", "play.pikanetwork.net", "Partner", "Minigames",
                    List.of("BedWars", "Skyblock", "Practice", "OP Prison"), "Large community with BedWars and OP gamemodes.", 0xFF991B1B, 0xFF450A0A, 0xFFFB7185),
            new DiscoverServer("oplegends", "OPLegends", "play.oplegends.com", "Featured", "Prison",
                    List.of("Prison", "Skyblock", "Gens", "Survival"), "High-paced OP Prison, Gens and SkyBlock.", 0xFF312E81, 0xFF1E1B4B, 0xFF818CF8),
            new DiscoverServer("enchanted", "EnchantedMC", "play.enchantedmc.net", "Partner", "Prison",
                    List.of("Gens", "Prison", "Skyblock", "Economy"), "Custom enchants, seasonal Gens and SkyBlock.", 0xFF831843, 0xFF500724, 0xFFF472B6),
            new DiscoverServer("purpleprison", "Purple Prison", "purpleprison.org", "Partner", "Prison",
                    List.of("Prison", "PvP", "Economy", "Events"), "Long-running OP Prison server with drop parties.", 0xFF581C87, 0xFF3B0764, 0xFFC084FC),
            new DiscoverServer("lifesteal", "Lifesteal Network", "play.lifesteal.net", "Featured", "Survival",
                    List.of("Lifesteal", "SMP", "PvP", "Clans"), "Steal hearts in seasonal competitive SMP.", 0xFF881337, 0xFF4C0519, 0xFFFB7185),
            new DiscoverServer("mcpvp", "MCPVP", "mcpvp.club", "Partner", "PvP",
                    List.of("Practice", "Tierlist", "PvP", "Duels"), "Fast-paced tierlist & duels combat practice.", 0xFF1F2937, 0xFF090D16, 0xFFEF4444),
            new DiscoverServer("2b2t", "2b2t", "2b2t.org", "", "Survival",
                    List.of("Anarchy", "Survival", "Vanilla"), "The oldest anarchy server in Minecraft.", 0xFF27272A, 0xFF09090B, 0xFFA1A1AA),
            new DiscoverServer("earthmc", "EarthMC", "play.earthmc.net", "", "Survival",
                    List.of("Earth", "Towny", "SMP", "Economy"), "Geopolitical survival on a 1:500 Earth map.", 0xFF065F46, 0xFF022C22, 0xFF34D399),
            new DiscoverServer("minehut", "Minehut", "minehut.com", "", "Minigames",
                    List.of("Lobby", "Survival", "Community", "Custom"), "Thousands of free player-hosted servers.", 0xFF1D4ED8, 0xFF172554, 0xFF38BDF8),
            new DiscoverServer("wildprison", "WildPrison", "play.wildprison.net", "", "Prison",
                    List.of("Prison", "OP", "Economy"), "Vibrant OP Prison with custom pets & crates.", 0xFF365314, 0xFF1A2E05, 0xFFA3E635),
            new DiscoverServer("blossomcraft", "BlossomCraft", "play.blossomcraft.org", "", "Survival",
                    List.of("Survival", "SMP", "Cozy", "Claims"), "Cozy community SMP with custom items.", 0xFF9D174D, 0xFF500724, 0xFFF9A8D4),
            new DiscoverServer("thearchon", "The Archon", "pvp.thearchon.net", "", "Skyblock",
                    List.of("Skyblock", "Factions", "Prison", "Outpost"), "Competitive SkyBlock and Factions realms.", 0xFF1E3A8A, 0xFF0B132B, 0xFF60A5FA),
            new DiscoverServer("stray", "Stray", "stray.gg", "", "PvP",
                    List.of("Practice", "Crystal", "PvP", "FFA"), "FFA and duels arenas tuned for modern PvP.", 0xFF334155, 0xFF0F172A, 0xFF94A3B8),
            new DiscoverServer("vortex", "Vortex Network", "mc.vortexnetwork.net", "", "Skyblock",
                    List.of("Skyblock", "Prison", "Survival"), "Custom SkyBlock islands and seasonal events.", 0xFF0E7490, 0xFF083344, 0xFF22D3EE),
            new DiscoverServer("tulips", "TulipsSurvival", "play.tulipssurvival.com", "", "Survival",
                    List.of("Survival", "SMP", "Casual", "PVE"), "Friendly survival community with claims.", 0xFF166534, 0xFF052E16, 0xFF86EFAC),
            new DiscoverServer("blockdrop", "BlockDrop", "play.blockdrop.org", "", "Minigames",
                    List.of("BedWars", "Skywars", "Survival"), "Multi-mode BedWars, SkyWars and Survival.", 0xFF4338CA, 0xFF1E1B4B, 0xFF818CF8),
            new DiscoverServer("bedwarspractice", "BedWars Practice", "bedwarspractice.club", "", "PvP",
                    List.of("BedWars", "Practice", "Bridging", "PvP"), "Dedicated BedWars bridging & clutch drills.", 0xFF9A3412, 0xFF431407, 0xFFFB923C),
            new DiscoverServer("lunarpractice", "Lunar Practice", "lunar.gg", "Official", "PvP",
                    List.of("Practice", "PvP", "Duels", "Ranked"), "Classic Lunar competitive PvP practice.", 0xFF1E293B, 0xFF020617, 0xFF38BDF8),
            new DiscoverServer("pvplegacy", "PvP Legacy", "play.pvplegacy.net", "", "PvP",
                    List.of("Practice", "Duels", "Sword", "PvP"), "Community-favorite 1.9+ kit duels server.", 0xFF713F12, 0xFF422006, 0xFFFACC15),
            new DiscoverServer("snapcraft", "Snapcraft", "mc.snapcraft.net", "", "Survival",
                    List.of("Survival", "Skyblock", "Parkour", "Creative"), "Established network with Creative & SMP.", 0xFF0F766E, 0xFF042F2E, 0xFF2DD4BF),
            new DiscoverServer("manacube", "ManaCube", "play.manacube.com", "Partner", "Parkour",
                    List.of("Parkour", "Skyblock", "Survival", "Olympus"), "Renowned Parkour, Islands and SkyBlock realms.", 0xFF1D4ED8, 0xFF0B1F5C, 0xFF60A5FA),
            new DiscoverServer("akumamc", "AkumaMC", "play.akumamc.net", "", "Prison",
                    List.of("Prison", "Skyblock", "PvP"), "High-multiplier Prison & SkyBlock seasons.", 0xFF7F1D1D, 0xFF2A0808, 0xFFF87171),

            // Vietnam Servers (VN)
            new DiscoverServer("heromc", "HeroMC", "heromc.net", "VN", "Vietnam",
                    List.of("Vietnam", "Skyblock", "BedWars", "SMP"), "Cộng đồng Minecraft Việt Nam đông đảo, ping thấp.", 0xFF991B1B, 0xFF450A0A, 0xFFFACC15),
            new DiscoverServer("luckyvn", "LuckyVN", "luckyvn.com", "VN", "Vietnam",
                    List.of("Vietnam", "Skyblock", "Survival", "Prison"), "Máy chủ Việt Nam với SkyBlock và Sinh Tồn custom.", 0xFF065F46, 0xFF022C22, 0xFF4ADE80),
            new DiscoverServer("minefc", "MineFC", "minefc.com", "VN", "Vietnam",
                    List.of("Vietnam", "Survival", "BedWars", "PvP"), "Server lâu đời tại Việt Nam, đa dạng chế độ chơi.", 0xFF1E3A8A, 0xFF0F172A, 0xFF38BDF8),
            new DiscoverServer("3fmc", "3FMC", "3fmc.com", "VN", "Vietnam",
                    List.of("Vietnam", "Survival", "SMP", "Skyblock"), "Server Việt Nam thân thiện, sự kiện hằng tuần.", 0xFF6D28D9, 0xFF2E1065, 0xFFA78BFA),
            new DiscoverServer("minevn", "MineVN", "minevn.net", "VN", "Vietnam",
                    List.of("Vietnam", "Survival", "Skyblock", "Minigames"), "Hệ thống server Việt Nam tối ưu ổn định.", 0xFF0E7490, 0xFF083344, 0xFF22D3EE),
            new DiscoverServer("foxmc", "FoxMC", "foxmc.vn", "VN", "Vietnam",
                    List.of("Vietnam", "SMP", "PvP", "Lifesteal"), "SMP & Lifesteal Việt Nam tốc độ cao.", 0xFF9A3412, 0xFF431407, 0xFFFB923C),
            new DiscoverServer("skyvn", "SkyVN", "play.skyvn.net", "VN", "Vietnam",
                    List.of("Vietnam", "Skyblock", "PVE", "Economy"), "Chuyên sâu SkyBlock Việt Nam với nhiều đảo custom.", 0xFF0369A1, 0xFF0C4A6E, 0xFF7DD3FC),
            new DiscoverServer("aemc", "AEMC", "aemc.vn", "VN", "Vietnam",
                    List.of("Vietnam", "Survival", "SMP", "Community"), "Máy chủ sinh tồn cộng đồng Việt Nam.", 0xFF3F6212, 0xFF1A2E05, 0xFFA3E635)
    );

    private ServerDiscoverCatalog() {}
}
