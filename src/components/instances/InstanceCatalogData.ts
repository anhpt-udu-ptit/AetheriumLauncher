import type { ContentItem, ModLoaderType } from '../../types';

export type InstanceCatalogMode = 'aetherium' | 'modpacks' | 'vanilla';

export interface CatalogVersionEntry {
  id: string;
  mcVersion: string;
  title: string;
  era: string;
  defaultLoader: ModLoaderType;
  recommendedRamMb: number;
  descriptionVi: string;
  descriptionEn: string;
  gradient: string;
  glow: string;
}

export interface CuratedModpackEntry {
  id: string;
  slug: string;
  title: string;
  author: string;
  mcVersion: string;
  loader: ModLoaderType;
  descriptionVi: string;
  descriptionEn: string;
  gradient: string;
  glow: string;
  accent: string;
  iconUrl?: string | null;
  downloads?: number;
  contentItem?: ContentItem;
}

export const AETHERIUM_ERAS: CatalogVersionEntry[] = [
  {
    id: 'ae-1.21.4',
    mcVersion: '1.21.4',
    title: 'Aetherium 1.21',
    era: 'TRICKY TRIALS',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi:
      'Phiên bản Fabric tối ưu FPS cao, hỗ trợ shader Iris, mod PvP/SMP hiện đại và giao diện Aetherium.',
    descriptionEn:
      'High-FPS Fabric profile with modern shader, PvP/SMP mod support, and Aetherium tuning.',
    gradient: 'linear-gradient(155deg, #1E3A4C 0%, #0F2D36 45%, #7C3F1E 100%)',
    glow: 'rgba(56, 189, 248, 0.30)',
  },
  {
    id: 'ae-1.21.1',
    mcVersion: '1.21.1',
    title: 'Aetherium 1.21.1',
    era: 'TRICKY TRIALS',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi:
      'Bản ổn định nhất cho hệ sinh thái mod 1.21 (Sodium, Create, Hypixel SkyBlock, Cobblemon).',
    descriptionEn:
      'Most stable 1.21 release for popular mods (Sodium, Create, Hypixel SkyBlock, Cobblemon).',
    gradient: 'linear-gradient(155deg, #164E63 0%, #134E4A 50%, #0F172A 100%)',
    glow: 'rgba(45, 212, 191, 0.28)',
  },
  {
    id: 'ae-1.20.4',
    mcVersion: '1.20.4',
    title: 'Aetherium 1.20',
    era: 'TRAILS & TALES',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi:
      'Tối ưu cho máy chủ SMP và cộng đồng Việt Nam, nhẹ nhàng với bộ cờ JVM AikarG1GC.',
    descriptionEn:
      'Optimized for SMP servers with balanced memory allocation and smooth frame pacing.',
    gradient: 'linear-gradient(155deg, #4C1D42 0%, #2A1B3D 48%, #8A4F2B 100%)',
    glow: 'rgba(244, 114, 182, 0.28)',
  },
  {
    id: 'ae-1.20.1',
    mcVersion: '1.20.1',
    title: 'Aetherium 1.20.1',
    era: 'MODDED CLASSIC',
    defaultLoader: 'Fabric',
    recommendedRamMb: 6144,
    descriptionVi:
      'Phiên bản vàng của modpack hiện đại với hàng nghìn mod tối ưu và nội dung phong phú.',
    descriptionEn:
      'Golden era for modern modpacks with thousands of community mods and shaders.',
    gradient: 'linear-gradient(155deg, #581C87 0%, #312E81 52%, #0F172A 100%)',
    glow: 'rgba(167, 139, 250, 0.28)',
  },
  {
    id: 'ae-1.19.4',
    mcVersion: '1.19.4',
    title: 'Aetherium 1.19',
    era: 'WILD UPDATE',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi: 'Khám phá Deep Dark, Warden và Ancient City với hiệu năng mượt mà.',
    descriptionEn: 'Explore the Deep Dark and Ancient Cities with crisp performance.',
    gradient: 'linear-gradient(155deg, #0D2F2C 0%, #0C232B 50%, #1F4A32 100%)',
    glow: 'rgba(52, 211, 153, 0.26)',
  },
  {
    id: 'ae-1.18.2',
    mcVersion: '1.18.2',
    title: 'Aetherium 1.18',
    era: 'CAVES & CLIFFS II',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi: 'Địa hình núi cao và hang động khổng lồ với tốc độ tải chunk nhanh.',
    descriptionEn: 'Dramatic mountain ranges and cavernous generation with fast chunk loading.',
    gradient: 'linear-gradient(155deg, #27224C 0%, #19263D 50%, #134E4A 100%)',
    glow: 'rgba(129, 140, 248, 0.28)',
  },
  {
    id: 'ae-1.16.5',
    mcVersion: '1.16.5',
    title: 'Aetherium 1.16',
    era: 'NETHER UPDATE',
    defaultLoader: 'Fabric',
    recommendedRamMb: 4096,
    descriptionVi: 'Bản Nether huyền thoại, phù hợp Speedrun và PvP thế hệ mới.',
    descriptionEn: 'Iconic Nether Update release tailored for speedrunning and SMP.',
    gradient: 'linear-gradient(155deg, #4C131C 0%, #250D1A 52%, #9A3412 100%)',
    glow: 'rgba(251, 146, 60, 0.28)',
  },
  {
    id: 'ae-1.12.2',
    mcVersion: '1.12.2',
    title: 'Aetherium 1.12',
    era: 'WORLD OF COLOR',
    defaultLoader: 'Forge',
    recommendedRamMb: 4096,
    descriptionVi: 'Kỷ nguyên modpack Forge cổ điển (RLCraft, SkyFactory, Pixelmon).',
    descriptionEn: 'Classic Forge modpack era (RLCraft, SkyFactory, Pixelmon).',
    gradient: 'linear-gradient(155deg, #1E3A8A 0%, #312E81 52%, #7E22CE 100%)',
    glow: 'rgba(96, 165, 250, 0.28)',
  },
  {
    id: 'ae-1.8.9',
    mcVersion: '1.8.9',
    title: 'Aetherium 1.8',
    era: 'BOUNTIFUL PvP',
    defaultLoader: 'Forge',
    recommendedRamMb: 3072,
    descriptionVi: 'Chuẩn PvP BedWars / SkyWars / Duels độ trễ thấp cho Hypixel & Minemen.',
    descriptionEn: 'Low-latency BedWars, SkyWars, and Duels setup for competitive PvP.',
    gradient: 'linear-gradient(155deg, #0C4A6E 0%, #134E4A 55%, #166534 100%)',
    glow: 'rgba(52, 211, 153, 0.30)',
  },
];

export const VANILLA_ERAS: CatalogVersionEntry[] = [
  {
    id: 'va-1.21.4',
    mcVersion: '1.21.4',
    title: 'Vanilla 1.21.4',
    era: 'GARDEN AWAKENS',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Minecraft gốc nguyên bản từ Mojang, không mod, tương thích mọi server Vanilla.',
    descriptionEn: 'Pure official Mojang release with zero modifications.',
    gradient: 'linear-gradient(155deg, #14532D 0%, #0F2D36 55%, #3F6212 100%)',
    glow: 'rgba(74, 222, 128, 0.28)',
  },
  {
    id: 'va-1.21.1',
    mcVersion: '1.21.1',
    title: 'Vanilla 1.21.1',
    era: 'TRICKY TRIALS',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Thử thách Trial Chambers, Breeze và Mace nguyên bản.',
    descriptionEn: 'Official Tricky Trials update with Trial Chambers and the Mace.',
    gradient: 'linear-gradient(155deg, #1E3A4C 0%, #0F2D36 50%, #7C3F1E 100%)',
    glow: 'rgba(56, 189, 248, 0.25)',
  },
  {
    id: 'va-1.20.4',
    mcVersion: '1.20.4',
    title: 'Vanilla 1.20.4',
    era: 'TRAILS & TALES',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Rừng anh đào Cherry Blossom, khảo cổ học và lạc đà nguyên bản.',
    descriptionEn: 'Cherry Grove biomes, archaeology, and camels in pure Vanilla.',
    gradient: 'linear-gradient(155deg, #4C1D42 0%, #2A1B3D 50%, #8A4F2B 100%)',
    glow: 'rgba(244, 114, 182, 0.26)',
  },
  {
    id: 'va-1.20.1',
    mcVersion: '1.20.1',
    title: 'Vanilla 1.20.1',
    era: 'TRAILS & TALES',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Phiên bản ổn định được nhiều máy chủ sinh tồn và cộng đồng tin dùng.',
    descriptionEn: 'Widely supported survival release across multiplayer servers.',
    gradient: 'linear-gradient(155deg, #581C87 0%, #312E81 52%, #0F172A 100%)',
    glow: 'rgba(167, 139, 250, 0.25)',
  },
  {
    id: 'va-1.19.4',
    mcVersion: '1.19.4',
    title: 'Vanilla 1.19.4',
    era: 'WILD UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Đầm lầy ngập mặn, Allay và Deep Dark cổ đại nguyên bản.',
    descriptionEn: 'Mangrove swamps, Allays, and the ancient Deep Dark.',
    gradient: 'linear-gradient(155deg, #0D2F2C 0%, #0C232B 50%, #1F4A32 100%)',
    glow: 'rgba(45, 212, 191, 0.24)',
  },
  {
    id: 'va-1.18.2',
    mcVersion: '1.18.2',
    title: 'Vanilla 1.18.2',
    era: 'CAVES & CLIFFS II',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Độ cao thế giới mở rộng từ Y -64 đến 320 cùng hang Lush & Dripstone.',
    descriptionEn: 'Expanded world height with lush and dripstone caves.',
    gradient: 'linear-gradient(155deg, #27224C 0%, #19263D 50%, #134E4A 100%)',
    glow: 'rgba(167, 139, 250, 0.25)',
  },
  {
    id: 'va-1.17.1',
    mcVersion: '1.17.1',
    title: 'Vanilla 1.17.1',
    era: 'CAVES & CLIFFS I',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Axolotl, dê núi, quặng đồng và tinh thể Amethyst nguyên bản.',
    descriptionEn: 'Axolotls, goats, copper, and amethyst geodes.',
    gradient: 'linear-gradient(155deg, #312E81 0%, #1E293B 52%, #0E7490 100%)',
    glow: 'rgba(96, 165, 250, 0.26)',
  },
  {
    id: 'va-1.16.5',
    mcVersion: '1.16.5',
    title: 'Vanilla 1.16.5',
    era: 'NETHER UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 3072,
    descriptionVi: 'Trang bị Netherite, Piglin và 4 quần xã Nether mới.',
    descriptionEn: 'Netherite gear, Piglins, and four new Nether biomes.',
    gradient: 'linear-gradient(155deg, #4C131C 0%, #250D1A 52%, #9A3412 100%)',
    glow: 'rgba(251, 146, 60, 0.26)',
  },
  {
    id: 'va-1.12.2',
    mcVersion: '1.12.2',
    title: 'Vanilla 1.12.2',
    era: 'WORLD OF COLOR',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 2048,
    descriptionVi: 'Bê tông rực rỡ, vẹt và trải nghiệm sinh tồn cổ điển siêu nhẹ.',
    descriptionEn: 'Vibrant concrete blocks, parrots, and ultra-lightweight survival.',
    gradient: 'linear-gradient(155deg, #1E3A8A 0%, #312E81 52%, #7E22CE 100%)',
    glow: 'rgba(96, 165, 250, 0.26)',
  },
  {
    id: 'va-1.8.9',
    mcVersion: '1.8.9',
    title: 'Vanilla 1.8.9',
    era: 'BOUNTIFUL UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 2048,
    descriptionVi: 'Cơ chế chiến đấu 1.8 cổ điển nguyên bản cho PvP.',
    descriptionEn: 'Classic 1.8 combat mechanics in pure Vanilla.',
    gradient: 'linear-gradient(155deg, #0C4A6E 0%, #134E4A 55%, #166534 100%)',
    glow: 'rgba(52, 211, 153, 0.26)',
  },
];

export const CURATED_MODPACKS: CuratedModpackEntry[] = [
  {
    id: '1KVo5zza',
    slug: 'fabulously-optimized',
    title: 'Fabulously Optimized',
    author: 'robotkoer',
    mcVersion: '1.21.4',
    loader: 'Fabric',
    descriptionVi: 'Gói mod tối ưu FPS & đồ họa thay thế OptiFine nhẹ nhất, giữ nguyên cảm giác Vanilla.',
    descriptionEn: 'Lightweight FPS & shader pack designed as a modern OptiFine replacement.',
    gradient: 'linear-gradient(155deg, #1E3A8A 0%, #0F2D36 55%, #065F46 100%)',
    glow: 'rgba(52, 211, 153, 0.30)',
    accent: '#34D399',
  },
  {
    id: 'BYfVnHa7',
    slug: 'simply-optimized',
    title: 'Simply Optimized',
    author: 'HyperSoop',
    mcVersion: '1.21.4',
    loader: 'Fabric',
    descriptionVi: 'Tập trung 100% vào FPS tối đa và giảm giật lag cho máy cấu hình thấp.',
    descriptionEn: 'Pure performance-focused pack maximizing FPS and reducing stutter.',
    gradient: 'linear-gradient(155deg, #0F172A 0%, #1E293B 55%, #0284C7 100%)',
    glow: 'rgba(56, 189, 248, 0.30)',
    accent: '#38BDF8',
  },
  {
    id: 'k2ZPuTBm',
    slug: 'skyblocker-modpack',
    title: 'Hypixel SkyBlock Enhanced',
    author: 'Skyblocker Team',
    mcVersion: '1.21.4',
    loader: 'Fabric',
    descriptionVi: 'Gói mod chuyên dụng cho Hypixel SkyBlock: UI gọn, Dungeons, Slayer, Auction helper.',
    descriptionEn: 'Tailor-made list of popular mods for playing Hypixel SkyBlock.',
    gradient: 'linear-gradient(155deg, #450A0A 0%, #7F1D1D 52%, #B45309 100%)',
    glow: 'rgba(251, 191, 36, 0.30)',
    accent: '#FBBF24',
  },
  {
    id: 'b1fMg6sH',
    slug: 'additive',
    title: 'Additive',
    author: 'skywardmc',
    mcVersion: '1.21.4',
    loader: 'Fabric',
    descriptionVi: 'Bản cân bằng tuyệt vời giữa tốc độ, shader và tiện ích chơi sinh tồn.',
    descriptionEn: 'Balanced Fabric pack combining speed, shaders, and survival QoL.',
    gradient: 'linear-gradient(155deg, #312E81 0%, #4C1D95 55%, #0F172A 100%)',
    glow: 'rgba(167, 139, 250, 0.30)',
    accent: '#A78BFA',
  },
  {
    id: '5FFgwNNP',
    slug: 'cobblemon-fabric',
    title: 'Cobblemon Official',
    author: 'Cobblemon',
    mcVersion: '1.21.1',
    loader: 'Fabric',
    descriptionVi: 'Thế giới Pokémon 3D phong cách Minecraft chính thức trên nền Fabric.',
    descriptionEn: 'Official Fabric modpack for the Cobblemon 3D Pokémon experience.',
    gradient: 'linear-gradient(155deg, #064E3B 0%, #15803D 52%, #CA8A04 100%)',
    glow: 'rgba(250, 204, 21, 0.28)',
    accent: '#FACC15',
  },
  {
    id: 'OO581d6r',
    slug: 'adrenaline',
    title: 'Adrenaline',
    author: 'intergrav',
    mcVersion: '1.21.4',
    loader: 'Fabric',
    descriptionVi: 'Gói mod tối ưu cực mạnh cho PvP và server đông người chơi.',
    descriptionEn: 'Ultra-responsive optimization pack tuned for PvP and crowded servers.',
    gradient: 'linear-gradient(155deg, #7C2D12 0%, #EA580C 52%, #431407 100%)',
    glow: 'rgba(251, 146, 60, 0.30)',
    accent: '#FB923C',
  },
];

export function formatDownloads(n?: number): string {
  if (!n || n <= 0) return '';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(0)}K`;
  return String(n);
}
