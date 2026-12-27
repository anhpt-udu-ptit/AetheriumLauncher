import mc26Banner from '../../assets/mc-eras/mc-26.webp';
import mc121Banner from '../../assets/mc-eras/mc-1.21.webp';
import mc120Banner from '../../assets/mc-eras/mc-1.20.webp';
import mc119Banner from '../../assets/mc-eras/mc-1.19.webp';
import mc118Banner from '../../assets/mc-eras/mc-1.18.webp';
import mc117Banner from '../../assets/mc-eras/mc-1.17.webp';
import mc116Banner from '../../assets/mc-eras/mc-1.16.webp';
import mc112Banner from '../../assets/mc-eras/mc-1.12.webp';
import mc18Banner from '../../assets/mc-eras/mc-1.8.webp';
import mc17Banner from '../../assets/mc-eras/mc-1.7.webp';

export type InstanceCatalogMode = 'aetherium' | 'modpacks' | 'vanilla';

export interface CatalogVersionEntry {
  id: string;
  branchLabel: string;
  branchPrefix: string;
  mcVersion: string;
  versions: string[];
  title: string;
  era: string;
  defaultLoader: 'Vanilla';
  recommendedRamMb: number;
  descriptionVi: string;
  descriptionEn: string;
  bannerUrl: string;
  gradient: string;
  glow: string;
}

export const VANILLA_ERAS: CatalogVersionEntry[] = [
  {
    id: 'va-26',
    branchLabel: '26.x',
    branchPrefix: '26.',
    mcVersion: '26.4.1',
    versions: ['26.4.1', '26.4', '26.3', '26.2', '26.1.2', '26.1.1', '26.1'],
    title: 'Vanilla 26.x',
    era: 'CHAOS CUBED',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi:
      'Các bản phát hành Minecraft 26.x mới nhất từ Mojang, giữ nguyên trải nghiệm gốc và hỗ trợ đầy đủ Java 25.',
    descriptionEn:
      'Latest Minecraft 26.x official Mojang releases with pure gameplay and full Java 25 support.',
    bannerUrl: mc26Banner,
    gradient: 'linear-gradient(155deg, #3B1D5E 0%, #1E293B 52%, #0F766E 100%)',
    glow: 'rgba(56, 189, 248, 0.28)',
  },
  {
    id: 'va-1.21',
    branchLabel: '1.21.x',
    branchPrefix: '1.21',
    mcVersion: '1.21.11',
    versions: [
      '1.21.11',
      '1.21.10',
      '1.21.9',
      '1.21.8',
      '1.21.7',
      '1.21.6',
      '1.21.5',
      '1.21.4',
      '1.21.3',
      '1.21.2',
      '1.21.1',
      '1.21',
    ],
    title: 'Vanilla 1.21.x',
    era: 'TRICKY TRIALS',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi:
      'Nhánh 1.21 nguyên bản với Trial Chambers, Breeze, Mace, Pale Garden và các bản cập nhật Game Drops.',
    descriptionEn:
      'Official 1.21.x series featuring Trial Chambers, the Mace, Pale Garden, and Game Drops.',
    bannerUrl: mc121Banner,
    gradient: 'linear-gradient(155deg, #1E3A4C 0%, #0F2D36 50%, #7C3F1E 100%)',
    glow: 'rgba(56, 189, 248, 0.25)',
  },
  {
    id: 'va-1.20',
    branchLabel: '1.20.x',
    branchPrefix: '1.20',
    mcVersion: '1.20.6',
    versions: ['1.20.6', '1.20.5', '1.20.4', '1.20.3', '1.20.2', '1.20.1', '1.20'],
    title: 'Vanilla 1.20.x',
    era: 'TRAILS & TALES',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi:
      'Rừng anh đào Cherry Grove, khảo cổ học, lạc đà và Sniffer nguyên bản ổn định cho mọi máy chủ.',
    descriptionEn:
      'Cherry Grove biomes, archaeology, camels, and the Sniffer across the 1.20.x releases.',
    bannerUrl: mc120Banner,
    gradient: 'linear-gradient(155deg, #4C1D42 0%, #2A1B3D 50%, #8A4F2B 100%)',
    glow: 'rgba(244, 114, 182, 0.26)',
  },
  {
    id: 'va-1.19',
    branchLabel: '1.19.x',
    branchPrefix: '1.19',
    mcVersion: '1.19.4',
    versions: ['1.19.4', '1.19.3', '1.19.2', '1.19.1', '1.19'],
    title: 'Vanilla 1.19.x',
    era: 'THE WILD UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Đầm lầy ngập mặn, Allay, ếch và Deep Dark cổ đại với Warden nguyên bản.',
    descriptionEn: 'Mangrove swamps, Allays, frogs, and the ancient Deep Dark with the Warden.',
    bannerUrl: mc119Banner,
    gradient: 'linear-gradient(155deg, #0D2F2C 0%, #0C232B 50%, #1F4A32 100%)',
    glow: 'rgba(45, 212, 191, 0.24)',
  },
  {
    id: 'va-1.18',
    branchLabel: '1.18.x',
    branchPrefix: '1.18',
    mcVersion: '1.18.2',
    versions: ['1.18.2', '1.18.1', '1.18'],
    title: 'Vanilla 1.18.x',
    era: 'CAVES & CLIFFS II',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Độ cao thế giới mở rộng từ Y -64 đến 320 cùng hang Lush & Dripstone hùng vĩ.',
    descriptionEn: 'Expanded world height from Y -64 to 320 with lush and dripstone caves.',
    bannerUrl: mc118Banner,
    gradient: 'linear-gradient(155deg, #27224C 0%, #19263D 50%, #134E4A 100%)',
    glow: 'rgba(167, 139, 250, 0.25)',
  },
  {
    id: 'va-1.17',
    branchLabel: '1.17.x',
    branchPrefix: '1.17',
    mcVersion: '1.17.1',
    versions: ['1.17.1', '1.17'],
    title: 'Vanilla 1.17.x',
    era: 'CAVES & CLIFFS I',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 4096,
    descriptionVi: 'Axolotl, dê núi, quặng đồng và tinh thể Amethyst nguyên bản.',
    descriptionEn: 'Axolotls, goats, copper, and amethyst geodes.',
    bannerUrl: mc117Banner,
    gradient: 'linear-gradient(155deg, #312E81 0%, #1E293B 52%, #0E7490 100%)',
    glow: 'rgba(96, 165, 250, 0.26)',
  },
  {
    id: 'va-1.16',
    branchLabel: '1.16.x',
    branchPrefix: '1.16',
    mcVersion: '1.16.5',
    versions: ['1.16.5', '1.16.4', '1.16.3', '1.16.2', '1.16.1', '1.16'],
    title: 'Vanilla 1.16.x',
    era: 'NETHER UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 3072,
    descriptionVi: 'Trang bị Netherite, Piglin và 4 quần xã Nether hoàn toàn mới.',
    descriptionEn: 'Netherite gear, Piglins, and four overhauled Nether biomes.',
    bannerUrl: mc116Banner,
    gradient: 'linear-gradient(155deg, #4C131C 0%, #250D1A 52%, #9A3412 100%)',
    glow: 'rgba(251, 146, 60, 0.26)',
  },
  {
    id: 'va-1.12',
    branchLabel: '1.12.x',
    branchPrefix: '1.12',
    mcVersion: '1.12.2',
    versions: ['1.12.2', '1.12.1', '1.12'],
    title: 'Vanilla 1.12.x',
    era: 'WORLD OF COLOR',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 2048,
    descriptionVi: 'Bê tông rực rỡ, vẹt và trải nghiệm sinh tồn cổ điển siêu nhẹ.',
    descriptionEn: 'Vibrant concrete blocks, parrots, and ultra-lightweight survival.',
    bannerUrl: mc112Banner,
    gradient: 'linear-gradient(155deg, #1E3A8A 0%, #312E81 52%, #7E22CE 100%)',
    glow: 'rgba(96, 165, 250, 0.26)',
  },
  {
    id: 'va-1.8',
    branchLabel: '1.8.x',
    branchPrefix: '1.8',
    mcVersion: '1.8.9',
    versions: ['1.8.9', '1.8.8', '1.8.7', '1.8.6', '1.8.5', '1.8.4', '1.8.3', '1.8.2', '1.8.1', '1.8'],
    title: 'Vanilla 1.8.x',
    era: 'BOUNTIFUL UPDATE',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 2048,
    descriptionVi: 'Cơ chế chiến đấu 1.8 cổ điển nguyên bản cho PvP độ trễ thấp.',
    descriptionEn: 'Classic 1.8 combat mechanics in pure Vanilla for low-latency PvP.',
    bannerUrl: mc18Banner,
    gradient: 'linear-gradient(155deg, #0C4A6E 0%, #134E4A 55%, #166534 100%)',
    glow: 'rgba(52, 211, 153, 0.26)',
  },
  {
    id: 'va-1.7',
    branchLabel: '1.7.x',
    branchPrefix: '1.7',
    mcVersion: '1.7.10',
    versions: ['1.7.10', '1.7.9', '1.7.8', '1.7.5', '1.7.4', '1.7.2'],
    title: 'Vanilla 1.7.x',
    era: 'CHANGED THE WORLD',
    defaultLoader: 'Vanilla',
    recommendedRamMb: 2048,
    descriptionVi: 'Cập nhật địa hình kinh điển với Badlands, Savanna, Dark Forest và hệ thống câu cá mới.',
    descriptionEn: 'Iconic worldgen update introducing Badlands, Savanna, Dark Forest, and fishing.',
    bannerUrl: mc17Banner,
    gradient: 'linear-gradient(155deg, #7C2D12 0%, #431407 55%, #1E293B 100%)',
    glow: 'rgba(251, 146, 60, 0.26)',
  },
];

export function matchesEraBranch(version: string, branchPrefix: string): boolean {
  if (branchPrefix.endsWith('.')) {
    return version.startsWith(branchPrefix);
  }
  return version === branchPrefix || version.startsWith(`${branchPrefix}.`);
}

export function findVanillaEraForVersion(version: string): CatalogVersionEntry | null {
  return VANILLA_ERAS.find((era) => matchesEraBranch(version, era.branchPrefix)) ?? null;
}

export function getVersionsForEra(
  era: CatalogVersionEntry,
  liveReleaseVersions: string[],
): string[] {
  const liveMatches = liveReleaseVersions.filter((v) => matchesEraBranch(v, era.branchPrefix));
  return liveMatches.length > 0 ? liveMatches : era.versions;
}
