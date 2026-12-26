import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Heart,
  KeyRound,
  Layers,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import { ContentDetailView } from '../components/content/ContentDetailView';
import type {
  ContentEnvironmentFilter,
  ContentItem,
  ContentProjectVersion,
  InstalledModFile,
  McVersionEntry,
  ModLoaderType,
  ModrinthSortIndex,
} from '../types';
import {
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
  UiverseToggle,
} from '../components/common/UiverseComponents';

type ContentCategory = 'mod' | 'modpack' | 'resourcepack' | 'shader';

interface FacetOption {
  id: string;
  labelVi: string;
  labelEn: string;
}

const MOD_LOADERS: FacetOption[] = [
  { id: 'fabric', labelVi: 'Fabric', labelEn: 'Fabric' },
  { id: 'neoforge', labelVi: 'NeoForge', labelEn: 'NeoForge' },
  { id: 'forge', labelVi: 'Forge', labelEn: 'Forge' },
  { id: 'quilt', labelVi: 'Quilt', labelEn: 'Quilt' },
];

const SHADER_LOADERS: FacetOption[] = [
  { id: 'iris', labelVi: 'Iris', labelEn: 'Iris' },
  { id: 'optifine', labelVi: 'OptiFine', labelEn: 'OptiFine' },
  { id: 'canvas', labelVi: 'Canvas', labelEn: 'Canvas' },
  { id: 'vanilla', labelVi: 'Vanilla', labelEn: 'Vanilla' },
];

const CATEGORIES_BY_TYPE: Record<ContentCategory, FacetOption[]> = {
  mod: [
    { id: 'optimization', labelVi: 'Tối ưu FPS', labelEn: 'Optimization' },
    { id: 'technology', labelVi: 'Công nghệ', labelEn: 'Technology' },
    { id: 'magic', labelVi: 'Phép thuật', labelEn: 'Magic' },
    { id: 'adventure', labelVi: 'Phiêu lưu', labelEn: 'Adventure' },
    { id: 'worldgen', labelVi: 'Tạo thế giới', labelEn: 'Worldgen' },
    { id: 'storage', labelVi: 'Lưu trữ', labelEn: 'Storage' },
    { id: 'utility', labelVi: 'Tiện ích', labelEn: 'Utility' },
    { id: 'library', labelVi: 'Thư viện', labelEn: 'Library' },
    { id: 'equipment', labelVi: 'Trang bị', labelEn: 'Equipment' },
    { id: 'mobs', labelVi: 'Sinh vật', labelEn: 'Mobs' },
    { id: 'decoration', labelVi: 'Trang trí', labelEn: 'Decoration' },
    { id: 'food', labelVi: 'Thực phẩm', labelEn: 'Food' },
    { id: 'game-mechanics', labelVi: 'Cơ chế game', labelEn: 'Game Mechanics' },
    { id: 'management', labelVi: 'Quản lý', labelEn: 'Management' },
    { id: 'social', labelVi: 'Xã hội', labelEn: 'Social' },
    { id: 'economy', labelVi: 'Kinh tế', labelEn: 'Economy' },
    { id: 'transportation', labelVi: 'Di chuyển', labelEn: 'Transportation' },
    { id: 'minigame', labelVi: 'Minigame', labelEn: 'Minigame' },
    { id: 'cursed', labelVi: 'Cursed', labelEn: 'Cursed' },
  ],
  modpack: [
    { id: 'optimization', labelVi: 'Tối ưu FPS', labelEn: 'Optimization' },
    { id: 'lightweight', labelVi: 'Nhẹ máy', labelEn: 'Lightweight' },
    { id: 'quests', labelVi: 'Nhiệm vụ', labelEn: 'Quests' },
    { id: 'technology', labelVi: 'Công nghệ', labelEn: 'Technology' },
    { id: 'magic', labelVi: 'Phép thuật', labelEn: 'Magic' },
    { id: 'adventure', labelVi: 'Phiêu lưu', labelEn: 'Adventure' },
    { id: 'combat', labelVi: 'Chiến đấu', labelEn: 'Combat' },
    { id: 'challenging', labelVi: 'Thử thách', labelEn: 'Challenging' },
    { id: 'kitchen-sink', labelVi: 'Kitchen Sink', labelEn: 'Kitchen Sink' },
    { id: 'multiplayer', labelVi: 'Đa người chơi', labelEn: 'Multiplayer' },
    { id: 'sci-fi', labelVi: 'Khoa học viễn tưởng', labelEn: 'Sci-Fi' },
  ],
  resourcepack: [
    { id: 'vanilla-like', labelVi: 'Giống Vanilla', labelEn: 'Vanilla-like' },
    { id: 'realistic', labelVi: 'Chân thực', labelEn: 'Realistic' },
    { id: 'simplistic', labelVi: 'Đơn giản', labelEn: 'Simplistic' },
    { id: 'themed', labelVi: 'Theo chủ đề', labelEn: 'Themed' },
    { id: 'tweaks', labelVi: 'Tinh chỉnh nhỏ', labelEn: 'Tweaks' },
    { id: 'gui', labelVi: 'Giao diện (GUI)', labelEn: 'GUI' },
    { id: 'combat', labelVi: 'Chiến đấu', labelEn: 'Combat' },
    { id: 'decoration', labelVi: 'Trang trí', labelEn: 'Decoration' },
    { id: 'environment', labelVi: 'Môi trường', labelEn: 'Environment' },
    { id: 'equipment', labelVi: 'Trang bị', labelEn: 'Equipment' },
    { id: 'entities', labelVi: 'Thực thể', labelEn: 'Entities' },
    { id: 'items', labelVi: 'Vật phẩm', labelEn: 'Items' },
    { id: 'modded', labelVi: 'Hỗ trợ Mod', labelEn: 'Modded' },
    { id: 'font', labelVi: 'Phông chữ', labelEn: 'Font' },
    { id: 'utility', labelVi: 'Tiện ích', labelEn: 'Utility' },
  ],
  shader: [
    { id: 'atmosphere', labelVi: 'Khí quyển', labelEn: 'Atmosphere' },
    { id: 'shadows', labelVi: 'Đổ bóng', labelEn: 'Shadows' },
    { id: 'reflections', labelVi: 'Phản chiếu', labelEn: 'Reflections' },
    { id: 'bloom', labelVi: 'Ánh sáng Bloom', labelEn: 'Bloom' },
    { id: 'pbr', labelVi: 'PBR', labelEn: 'PBR' },
    { id: 'path-tracing', labelVi: 'Path Tracing', labelEn: 'Path Tracing' },
    { id: 'foliage', labelVi: 'Lá cây chuyển động', labelEn: 'Foliage' },
    { id: 'colored-lighting', labelVi: 'Ánh sáng màu', labelEn: 'Colored Lighting' },
    { id: 'vanilla-like', labelVi: 'Giống Vanilla', labelEn: 'Vanilla-like' },
    { id: 'semi-realistic', labelVi: 'Bán chân thực', labelEn: 'Semi-realistic' },
    { id: 'fantasy', labelVi: 'Giả tưởng', labelEn: 'Fantasy' },
    { id: 'cartoon', labelVi: 'Hoạt hình', labelEn: 'Cartoon' },
  ],
};

const RESOURCEPACK_RESOLUTIONS: FacetOption[] = [
  { id: '8x-', labelVi: '8x-', labelEn: '8x-' },
  { id: '16x', labelVi: '16x', labelEn: '16x' },
  { id: '32x', labelVi: '32x', labelEn: '32x' },
  { id: '48x', labelVi: '48x', labelEn: '48x' },
  { id: '64x', labelVi: '64x', labelEn: '64x' },
  { id: '128x', labelVi: '128x', labelEn: '128x' },
  { id: '256x', labelVi: '256x', labelEn: '256x' },
  { id: '512x+', labelVi: '512x+', labelEn: '512x+' },
];

const SHADER_PERFORMANCE: FacetOption[] = [
  { id: 'potato', labelVi: 'Potato (Siêu nhẹ)', labelEn: 'Potato' },
  { id: 'low', labelVi: 'Low (Nhẹ)', labelEn: 'Low' },
  { id: 'medium', labelVi: 'Medium (Trung bình)', labelEn: 'Medium' },
  { id: 'high', labelVi: 'High (Cao)', labelEn: 'High' },
  { id: 'screenshot', labelVi: 'Screenshot (Siêu nét)', labelEn: 'Screenshot' },
];

const CURSEFORGE_FALLBACK_CATEGORIES: Record<ContentCategory, FacetOption[]> = {
  mod: [
    { id: '412', labelVi: 'Công nghệ (Technology)', labelEn: 'Technology' },
    { id: '419', labelVi: 'Phép thuật (Magic)', labelEn: 'Magic' },
    { id: '422', labelVi: 'Phiêu lưu & RPG', labelEn: 'Adventure and RPG' },
    { id: '406', labelVi: 'Tạo thế giới (World Gen)', labelEn: 'World Gen' },
    { id: '420', labelVi: 'Lưu trữ (Storage)', labelEn: 'Storage' },
    { id: '421', labelVi: 'Thư viện & API', labelEn: 'API and Library' },
    { id: '424', labelVi: 'Trang trí (Cosmetic)', labelEn: 'Cosmetic' },
    { id: '434', labelVi: 'Giáp, Vũ khí & Công cụ', labelEn: 'Armor, Tools, and Weapons' },
    { id: '435', labelVi: 'Tiện ích & Server', labelEn: 'Server Utility' },
    { id: '436', labelVi: 'Thực phẩm (Food)', labelEn: 'Food' },
    { id: '411', labelVi: 'Sinh vật (Mobs)', labelEn: 'Mobs' },
    { id: '423', labelVi: 'Bản đồ & Thông tin', labelEn: 'Map and Information' },
  ],
  modpack: [
    { id: '4472', labelVi: 'Công nghệ (Tech)', labelEn: 'Tech' },
    { id: '4473', labelVi: 'Phép thuật (Magic)', labelEn: 'Magic' },
    { id: '4475', labelVi: 'Phiêu lưu & RPG', labelEn: 'Adventure and RPG' },
    { id: '4476', labelVi: 'Khám phá (Exploration)', labelEn: 'Exploration' },
    { id: '4478', labelVi: 'Nhiệm vụ (Quests)', labelEn: 'Quests' },
    { id: '4483', labelVi: 'Chiến đấu / PvP', labelEn: 'Combat / PvP' },
    { id: '4479', labelVi: 'Hardcore', labelEn: 'Hardcore' },
    { id: '4480', labelVi: 'Khoa học viễn tưởng', labelEn: 'Sci-Fi' },
    { id: '4484', labelVi: 'Đa người chơi', labelEn: 'Multiplayer' },
    { id: '4487', labelVi: 'Vanilla+', labelEn: 'Vanilla+' },
    { id: '5128', labelVi: 'Skyblock', labelEn: 'Skyblock' },
  ],
  resourcepack: [
    { id: '393', labelVi: '16x', labelEn: '16x' },
    { id: '394', labelVi: '32x', labelEn: '32x' },
    { id: '395', labelVi: '64x', labelEn: '64x' },
    { id: '396', labelVi: '128x', labelEn: '128x' },
    { id: '397', labelVi: '256x', labelEn: '256x' },
    { id: '398', labelVi: '512x & cao hơn', labelEn: '512x and Higher' },
    { id: '400', labelVi: 'Truyền thống (Traditional)', labelEn: 'Traditional' },
    { id: '403', labelVi: 'Hỗ trợ Mod', labelEn: 'Mod Support' },
    { id: '404', labelVi: 'Hiệu ứng động (Animated)', labelEn: 'Animated' },
  ],
  shader: [
    { id: '6553', labelVi: 'Chân thực (Realistic)', labelEn: 'Realistic' },
    { id: '6554', labelVi: 'Giả tưởng (Fantasy)', labelEn: 'Fantasy' },
    { id: '6555', labelVi: 'Vanilla', labelEn: 'Vanilla' },
  ],
};

const CF_CATEGORY_VI_BY_SLUG: Record<string, string> = {
  technology: 'Công nghệ (Technology)',
  tech: 'Công nghệ (Tech)',
  magic: 'Phép thuật (Magic)',
  'adventure-rpg': 'Phiêu lưu & RPG',
  'world-gen': 'Tạo thế giới (World Gen)',
  storage: 'Lưu trữ (Storage)',
  'library-api': 'Thư viện & API',
  cosmetic: 'Trang trí (Cosmetic)',
  'armor-weapons-tools': 'Giáp, Vũ khí & Công cụ',
  'server-utility': 'Tiện ích & Server',
  'utility-qol': 'Tiện ích & QoL',
  performance: 'Tối ưu FPS',
  food: 'Thực phẩm (Food)',
  'world-mobs': 'Sinh vật (Mobs)',
  'map-information': 'Bản đồ & Thông tin',
  exploration: 'Khám phá (Exploration)',
  quests: 'Nhiệm vụ (Quests)',
  'combat-pvp': 'Chiến đấu / PvP',
  hardcore: 'Hardcore',
  'sci-fi': 'Khoa học viễn tưởng',
  multiplayer: 'Đa người chơi',
  'vanilla-plus': 'Vanilla+',
  skyblock: 'Skyblock',
  traditional: 'Truyền thống',
  'mod-support': 'Hỗ trợ Mod',
  animated: 'Hiệu ứng động',
  realistic: 'Chân thực',
  fantasy: 'Giả tưởng',
};

const SORT_OPTIONS: Array<{
  id: ModrinthSortIndex;
  labelVi: string;
  labelEn: string;
}> = [
  { id: 'relevance', labelVi: 'Liên quan nhất', labelEn: 'Relevance' },
  { id: 'downloads', labelVi: 'Lượt tải nhiều nhất', labelEn: 'Downloads' },
  { id: 'follows', labelVi: 'Lượt theo dõi', labelEn: 'Follows' },
  { id: 'updated', labelVi: 'Mới cập nhật', labelEn: 'Updated' },
  { id: 'newest', labelVi: 'Mới đăng', labelEn: 'Newest' },
];

const ENVIRONMENT_OPTIONS: Array<{
  id: ContentEnvironmentFilter;
  labelVi: string;
  labelEn: string;
}> = [
  { id: 'all', labelVi: 'Tất cả', labelEn: 'All' },
  { id: 'client', labelVi: 'Client-side', labelEn: 'Client-side' },
  { id: 'server', labelVi: 'Server-side', labelEn: 'Server-side' },
  { id: 'both', labelVi: 'Client & Server', labelEn: 'Client & Server' },
];

const FALLBACK_VERSIONS = [
  '1.21.4',
  '1.21.3',
  '1.21.1',
  '1.21',
  '1.20.6',
  '1.20.4',
  '1.20.1',
  '1.19.4',
  '1.19.2',
  '1.18.2',
  '1.16.5',
  '1.12.2',
  '1.8.9',
];

function formatCompactCount(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return String(num);
}

function formatEnvBadge(
  clientSide?: string | null,
  serverSide?: string | null,
): string | null {
  const c = clientSide === 'required' || clientSide === 'optional';
  const s = serverSide === 'required' || serverSide === 'optional';
  if (c && s) return 'Client & Server';
  if (c) return 'Client';
  if (s) return 'Server';
  return null;
}

function buildExternalProjectUrl(item: ContentItem): string | null {
  if (item.source === 'CurseForge') {
    const segment =
      item.project_type === 'modpack'
        ? 'modpacks'
        : item.project_type === 'resourcepack'
          ? 'texture-packs'
          : item.project_type === 'shader'
            ? 'shaders'
            : 'mc-mods';
    return `https://www.curseforge.com/minecraft/${segment}/${encodeURIComponent(item.slug)}`;
  }
  if (item.source === 'Modrinth') {
    return `https://modrinth.com/${encodeURIComponent(item.project_type)}/${encodeURIComponent(item.slug)}`;
  }
  return null;
}

export const ContentBrowserPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const settings = useLauncherStore((s) => s.settings);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const globalSearchQuery = useLauncherStore((s) => s.globalSearchQuery);
  const upsertDownload = useLauncherStore((s) => s.upsertDownload);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const installModpackAsInstance = useLauncherStore((s) => s.installModpackAsInstance);

  const [source, setSource] = useState<
    'Modrinth' | 'CurseForge' | 'FTB' | 'Technic' | 'ATLauncher'
  >('Modrinth');
  const [category, setCategory] = useState<ContentCategory>('mod');
  const [hasBuiltinCfKey, setHasBuiltinCfKey] = useState(false);
  const hasCurseForgeKey = Boolean(settings.curseforge_api_key?.trim()) || hasBuiltinCfKey;
  const [cfCategoriesByType, setCfCategoriesByType] = useState<
    Partial<Record<ContentCategory, FacetOption[]>>
  >({});
  const [loadingCfCategories, setLoadingCfCategories] = useState(false);

  useEffect(() => {
    let active = true;
    tauriClient
      .hasBuiltinCurseForgeKey()
      .then((v) => {
        if (active) setHasBuiltinCfKey(v);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (source !== 'CurseForge' || !hasCurseForgeKey) return;
    if (cfCategoriesByType[category]) return;
    let active = true;
    setLoadingCfCategories(true);
    tauriClient
      .listCurseForgeCategories(category)
      .then((items) => {
        if (!active || items.length === 0) return;
        const mapped: FacetOption[] = items.map((c) => {
          const slugLower = c.slug.toLowerCase();
          return {
            id: String(c.id),
            labelVi: CF_CATEGORY_VI_BY_SLUG[slugLower] ?? c.name,
            labelEn: c.name,
          };
        });
        setCfCategoriesByType((prev) => ({ ...prev, [category]: mapped }));
      })
      .catch(() => {
        // Keep curated CurseForge fallback categories if request fails
      })
      .finally(() => {
        if (active) setLoadingCfCategories(false);
      });
    return () => {
      active = false;
    };
  }, [source, hasCurseForgeKey, category, cfCategoriesByType]);
  const [modpackMode, setModpackMode] = useState<'new' | 'existing'>('new');
  const [targetInstanceId, setTargetInstanceId] = useState<string>(
    selectedInstanceId ?? instances[0]?.id ?? '',
  );
  const [autoFilterByInstance, setAutoFilterByInstance] = useState(true);
  const [hideInstalledMods, setHideInstalledMods] = useState(false);
  const [query, setQuery] = useState(globalSearchQuery);

  // Modrinth-style Facet Filters
  const [selectedVersions, setSelectedVersions] = useState<string[]>([]);
  const [selectedLoaders, setSelectedLoaders] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [environment, setEnvironment] =
    useState<ContentEnvironmentFilter>('all');
  const [sortBy, setSortBy] = useState<ModrinthSortIndex>('relevance');
  const [pageSize, setPageSize] = useState<number>(24);
  const [pageIndex, setPageIndex] = useState<number>(0);

  // Version Picker state
  const [mcVersionsList, setMcVersionsList] = useState<McVersionEntry[]>([]);
  const [versionSearch, setVersionSearch] = useState('');
  const [showAllVersions, setShowAllVersions] = useState(false);

  const [results, setResults] = useState<ContentItem[]>([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [installedMods, setInstalledMods] = useState<InstalledModFile[]>([]);
  const [selectedProject, setSelectedProject] = useState<ContentItem | null>(
    null,
  );
  const [installingId, setInstallingId] = useState<string | null>(null);
  const [batchChecking, setBatchChecking] = useState(false);
  const [batchUpdating, setBatchUpdating] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'ok' | 'info' | 'err';
    text: string;
    instanceId?: string;
  } | null>(null);

  useEffect(() => {
    if (globalSearchQuery) {
      setSelectedProject(null);
      setQuery(globalSearchQuery);
      setPageIndex(0);
    }
  }, [globalSearchQuery]);

  useEffect(() => {
    if (!targetInstanceId && (selectedInstanceId || instances[0]?.id)) {
      setTargetInstanceId(selectedInstanceId ?? instances[0]?.id ?? '');
    }
  }, [selectedInstanceId, instances, targetInstanceId]);

  const targetInstance = useMemo(
    () =>
      instances.find((i) => i.id === targetInstanceId) ?? instances[0] ?? null,
    [instances, targetInstanceId],
  );

  // Sync version & loader from target instance when autoFilterByInstance is ON
  useEffect(() => {
    if (!autoFilterByInstance || !targetInstance) return;
    setSelectedVersions([targetInstance.mc_version]);
    if (category === 'mod' || category === 'modpack') {
      const loaderLower = targetInstance.loader.toLowerCase();
      setSelectedLoaders(loaderLower === 'vanilla' ? [] : [loaderLower]);
    } else if (category === 'resourcepack') {
      setSelectedLoaders([]);
    }
    setPageIndex(0);
  }, [
    autoFilterByInstance,
    targetInstance?.id,
    targetInstance?.mc_version,
    targetInstance?.loader,
    category,
  ]);

  // Load Minecraft versions for sidebar
  useEffect(() => {
    let active = true;
    tauriClient
      .listMcVersions(showAllVersions)
      .then((list) => {
        if (!active) return;
        setMcVersionsList(list);
      })
      .catch(() => {
        if (!active) return;
        setMcVersionsList(
          FALLBACK_VERSIONS.map((id) => ({
            id,
            version_type: 'release',
            url: '',
            release_time: '',
          })),
        );
      });
    return () => {
      active = false;
    };
  }, [showAllVersions]);

  const availableVersionIds = useMemo(() => {
    const baseIds =
      mcVersionsList.length > 0
        ? mcVersionsList.map((v) => v.id)
        : FALLBACK_VERSIONS;
    const merged = Array.from(new Set([...selectedVersions, ...baseIds]));
    const q = versionSearch.trim().toLowerCase();
    if (!q) return merged.slice(0, 36);
    return merged.filter((id) => id.toLowerCase().includes(q)).slice(0, 36);
  }, [mcVersionsList, selectedVersions, versionSearch]);

  const loadInstalled = useCallback(async () => {
    if (!targetInstance) {
      setInstalledMods([]);
      return;
    }
    try {
      const list = await tauriClient.listInstalledMods(targetInstance.id);
      setInstalledMods(list);
    } catch {
      setInstalledMods([]);
    }
  }, [targetInstance?.id]);

  useEffect(() => {
    loadInstalled();
  }, [loadInstalled]);

  const runSearch = useCallback(
    async (searchText: string) => {
      if (source === 'CurseForge' && !hasCurseForgeKey) {
        setResults([]);
        setSearchError(null);
        setLoadingSearch(false);
        return;
      }
      setLoadingSearch(true);
      setSearchError(null);
      try {
        const items = await tauriClient.searchContent(
          searchText,
          source,
          category,
          selectedVersions[0] ?? null,
          null,
          {
            mcVersions: selectedVersions,
            loaders: selectedLoaders,
            categories: selectedCategories,
            environment: source === 'Modrinth' ? environment : 'all',
            sortBy,
            offset: pageIndex * pageSize,
            limit: pageSize,
          },
        );
        setResults(items);
      } catch (err) {
        setSearchError(err instanceof Error ? err.message : String(err));
        setResults([]);
      } finally {
        setLoadingSearch(false);
      }
    },
    [
      source,
      hasCurseForgeKey,
      category,
      selectedVersions,
      selectedLoaders,
      selectedCategories,
      environment,
      sortBy,
      pageIndex,
      pageSize,
    ],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      runSearch(query);
    }, 200);
    return () => clearTimeout(timer);
  }, [query, runSearch]);

  const handleCategorySwitch = (nextType: ContentCategory) => {
    if (nextType === category) return;
    setCategory(nextType);
    setSelectedCategories([]);
    if (nextType === 'modpack') {
      setAutoFilterByInstance(false);
      setSelectedVersions([]);
      setSelectedLoaders([]);
    } else if (nextType === 'shader') {
      setSelectedLoaders([]);
      setAutoFilterByInstance(false);
    } else if (nextType === 'resourcepack') {
      setSelectedLoaders([]);
    } else if (autoFilterByInstance && targetInstance) {
      const loaderLower = targetInstance.loader.toLowerCase();
      setSelectedLoaders(loaderLower === 'vanilla' ? [] : [loaderLower]);
    } else {
      setSelectedLoaders((prev) =>
        prev.filter((l) => MOD_LOADERS.some((m) => m.id === l)),
      );
    }
    setPageIndex(0);
  };

  const toggleVersionFacet = (ver: string) => {
    setAutoFilterByInstance(false);
    setSelectedVersions((prev) =>
      prev.includes(ver) ? prev.filter((v) => v !== ver) : [...prev, ver],
    );
    setPageIndex(0);
  };

  const toggleLoaderFacet = (loaderId: string) => {
    setAutoFilterByInstance(false);
    setSelectedLoaders((prev) =>
      prev.includes(loaderId)
        ? prev.filter((l) => l !== loaderId)
        : [...prev, loaderId],
    );
    setPageIndex(0);
  };

  const toggleCategoryFacet = (catId: string) => {
    const clean = catId.toLowerCase();
    setSelectedCategories((prev) =>
      prev.includes(clean)
        ? prev.filter((c) => c !== clean)
        : [...prev, clean],
    );
    setPageIndex(0);
  };

  const handleToggleAutoFilter = (checked: boolean) => {
    setAutoFilterByInstance(checked);
    if (!checked) {
      setSelectedVersions([]);
      setSelectedLoaders([]);
      setPageIndex(0);
    }
  };

  const clearAllFilters = () => {
    setAutoFilterByInstance(false);
    setSelectedVersions([]);
    setSelectedLoaders([]);
    setSelectedCategories([]);
    setEnvironment('all');
    setQuery('');
    setPageIndex(0);
  };

  const isItemInstalled = useCallback(
    (item: ContentItem): boolean => {
      if (item.project_type === 'modpack') return false;
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
      const slugLower = item.slug.toLowerCase();
      const slugNorm = norm(item.slug);
      const titleNorm = norm(item.title);
      return installedMods.some((m) => {
        if (slugLower.length >= 2 && m.file_name.toLowerCase().includes(slugLower)) {
          return true;
        }
        if (m.mod_id && slugNorm.length >= 2 && norm(m.mod_id) === slugNorm) {
          return true;
        }
        if (m.display_name && titleNorm.length >= 3 && norm(m.display_name) === titleNorm) {
          return true;
        }
        return false;
      });
    },
    [installedMods],
  );

  const visibleResults = useMemo(() => {
    if (!hideInstalledMods || category !== 'mod' || !targetInstance) return results;
    return results.filter((item) => !isItemInstalled(item));
  }, [hideInstalledMods, category, targetInstance, results, isItemInstalled]);

  const hiddenInstalledCount = results.length - visibleResults.length;

  const resolvePreferredLoader = (raw?: string): ModLoaderType | null => {
    switch (raw?.toLowerCase()) {
      case 'fabric':
        return 'Fabric';
      case 'neoforge':
        return 'NeoForge';
      case 'forge':
        return 'Forge';
      case 'quilt':
        return 'Quilt';
      default:
        return null;
    }
  };

  const handleInstall = async (
    item: ContentItem,
    version?: ContentProjectVersion,
  ) => {
    const isModpack = item.project_type.toLowerCase() === 'modpack';
    if (!isModpack && !targetInstance) return;

    const effectiveItem: ContentItem = version
      ? {
          ...item,
          selected_version_id: version.id,
          latest_version_id: version.version_number || item.latest_version_id,
          game_versions:
            version.game_versions.length > 0
              ? version.game_versions
              : item.game_versions,
          loaders: version.loaders.length > 0 ? version.loaders : item.loaders,
        }
      : item;

    const activeInstallKey = version?.id ?? item.id;
    setInstallingId(activeInstallKey);
    setStatusBanner(null);

    if (isModpack) {
      try {
        const useExisting = modpackMode === 'existing' && targetInstance;
        const explicitMc = version?.game_versions?.[0] ?? null;
        const explicitLoader = version?.loaders?.[0]
          ? resolvePreferredLoader(version.loaders[0])
          : null;
        const resultInst = await installModpackAsInstance(
          effectiveItem,
          useExisting ? targetInstance.id : null,
          explicitMc,
          explicitLoader,
        );
        setTargetInstanceId(resultInst.id);
        await loadInstalled();
        setStatusBanner({
          type: 'ok',
          instanceId: resultInst.id,
          text:
            language === 'vi'
              ? `Đã tải & cài đặt Modpack "${item.title}"${version ? ` (${version.version_number})` : ''} thành công vào Instance "${resultInst.name}" (${resultInst.mc_version} • ${resultInst.loader})!`
              : `Successfully installed Modpack "${item.title}"${version ? ` (${version.version_number})` : ''} into Instance "${resultInst.name}" (${resultInst.mc_version} • ${resultInst.loader})!`,
        });
      } catch (err) {
        setStatusBanner({
          type: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setInstallingId(null);
      }
      return;
    }

    if (!targetInstance) return;
    const taskId = `install-${activeInstallKey}-${Date.now()}`;
    upsertDownload({
      task_id: taskId,
      title: `Install ${item.title}${version ? ` ${version.version_number}` : ''}`,
      completed_files: 0,
      total_files: 1,
      bytes_downloaded: 0,
      total_bytes: 0,
      speed_bps: 0,
      status: 'downloading',
    });

    try {
      const installed = await tauriClient.installContentItem(
        targetInstance.id,
        effectiveItem,
      );
      upsertDownload({
        task_id: taskId,
        title: `Install ${item.title}${version ? ` ${version.version_number}` : ''}`,
        completed_files: 1,
        total_files: 1,
        bytes_downloaded: installed.size_bytes || 1,
        total_bytes: installed.size_bytes || 1,
        speed_bps: 0,
        status: 'completed',
      });
      await loadInstalled();
      setStatusBanner({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã cài đặt "${item.title}" (${installed.file_name}) vào ${targetInstance.name} (tự động xử lý dependency).`
            : `Installed "${item.title}" (${installed.file_name}) into ${targetInstance.name} with dependency resolution.`,
      });
    } catch (err) {
      upsertDownload({
        task_id: taskId,
        title: `Install ${item.title}`,
        completed_files: 0,
        total_files: 1,
        bytes_downloaded: 0,
        total_bytes: 1,
        speed_bps: 0,
        status: 'error',
      });
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setInstallingId(null);
    }
  };

  const outdatedMods = useMemo(
    () => installedMods.filter((m) => m.update_available),
    [installedMods],
  );

  const handleBatchCheck = async () => {
    if (!targetInstance) return;
    setBatchChecking(true);
    setStatusBanner(null);
    try {
      const checked = await tauriClient.checkInstanceUpdates(targetInstance.id);
      setInstalledMods(checked);
      const count = checked.filter((m) => m.update_available).length;
      setStatusBanner({
        type: count > 0 ? 'info' : 'ok',
        text:
          count > 0
            ? language === 'vi'
              ? `Tìm thấy ${count} mod có bản cập nhật mới trong "${targetInstance.name}".`
              : `Found ${count} outdated mod(s) in "${targetInstance.name}".`
            : language === 'vi'
              ? `Tất cả mod trong "${targetInstance.name}" đều là bản mới nhất.`
              : `All mods in "${targetInstance.name}" are up to date.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBatchChecking(false);
    }
  };

  const handleBatchUpdateOutdated = async () => {
    if (!targetInstance || outdatedMods.length === 0) return;
    setBatchUpdating(true);
    try {
      await tauriClient.updateInstanceMods(
        targetInstance.id,
        outdatedMods.map((m) => m.file_name),
      );
      await loadInstalled();
      setStatusBanner({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã cập nhật hàng loạt ${outdatedMods.length} mod thành công!`
            : `Successfully batch-updated ${outdatedMods.length} mod(s)!`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setBatchUpdating(false);
    }
  };

  const projectTypes: Array<{ id: ContentCategory; label: string }> = [
    { id: 'mod', label: 'Mod' },
    { id: 'modpack', label: 'Modpack' },
    { id: 'resourcepack', label: 'Resource Pack' },
    { id: 'shader', label: 'Shader' },
  ];

  const activeLoaderOptions =
    category === 'mod' || category === 'modpack'
      ? MOD_LOADERS
      : category === 'shader'
        ? SHADER_LOADERS
        : [];

  const activeCategoryOptions =
    source === 'CurseForge'
      ? (cfCategoriesByType[category] ?? CURSEFORGE_FALLBACK_CATEGORIES[category])
      : CATEGORIES_BY_TYPE[category];
  const extraFacetOptions =
    category === 'resourcepack'
      ? RESOURCEPACK_RESOLUTIONS
      : category === 'shader'
        ? SHADER_PERFORMANCE
        : [];

  const allCategoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    const lists = [
      ...CATEGORIES_BY_TYPE.mod,
      ...CATEGORIES_BY_TYPE.modpack,
      ...CATEGORIES_BY_TYPE.resourcepack,
      ...CATEGORIES_BY_TYPE.shader,
      ...CURSEFORGE_FALLBACK_CATEGORIES.mod,
      ...CURSEFORGE_FALLBACK_CATEGORIES.modpack,
      ...CURSEFORGE_FALLBACK_CATEGORIES.resourcepack,
      ...CURSEFORGE_FALLBACK_CATEGORIES.shader,
      ...(cfCategoriesByType.mod ?? []),
      ...(cfCategoriesByType.modpack ?? []),
      ...(cfCategoriesByType.resourcepack ?? []),
      ...(cfCategoriesByType.shader ?? []),
      ...RESOURCEPACK_RESOLUTIONS,
      ...SHADER_PERFORMANCE,
      ...MOD_LOADERS,
      ...SHADER_LOADERS,
    ];
    for (const opt of lists) {
      map.set(opt.id, language === 'vi' ? opt.labelVi : opt.labelEn);
    }
    return map;
  }, [language, cfCategoriesByType]);

  const hasActiveFilters =
    selectedVersions.length > 0 ||
    selectedLoaders.length > 0 ||
    selectedCategories.length > 0 ||
    environment !== 'all' ||
    query.trim().length > 0;

  if (selectedProject) {
    return (
      <ContentDetailView
        item={selectedProject}
        language={language}
        instances={instances}
        targetInstance={targetInstance}
        onChangeTargetInstance={(id) => setTargetInstanceId(id)}
        modpackMode={modpackMode}
        onChangeModpackMode={setModpackMode}
        installedMods={installedMods}
        installingVersionId={installingId}
        statusBanner={statusBanner}
        onDismissBanner={() => setStatusBanner(null)}
        onOpenInstance={(instId) => {
          selectInstance(instId);
          setActiveTab('instances');
        }}
        onBack={() => setSelectedProject(null)}
        onInstallVersion={handleInstall}
        categoryLabelMap={allCategoryLabelMap}
      />
    );
  }

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* MAIN LEFT COLUMN: CLEAN SINGLE BAR + HORIZONTAL LUNAR-STYLE ROWS */}
      <div className="flex-1 min-w-0 w-full flex flex-col gap-4">
        {/* Single Clean Top Bar */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-[148px] shrink-0">
            <UiverseSelect
              ariaLabel={language === 'vi' ? 'Loại nội dung' : 'Content type'}
              value={category}
              onChange={(val) => handleCategorySwitch(val as ContentCategory)}
              options={projectTypes
                .filter((pt) =>
                  source === 'FTB' || source === 'Technic' || source === 'ATLauncher'
                    ? pt.id === 'modpack'
                    : true,
                )
                .map((pt) => ({ value: pt.id, label: pt.label }))}
              className="w-full"
            />
          </div>

          <div className="flex-1 min-w-[200px]">
            <QuestSearchInput
              value={query}
              onChange={(val) => {
                setQuery(val);
                setPageIndex(0);
              }}
              placeholder={
                language === 'vi'
                  ? `Tìm kiếm trên ${source}...`
                  : `Search on ${source}...`
              }
              shortcutHint=""
            />
          </div>

          <button
            type="button"
            disabled={!targetInstance || batchChecking}
            onClick={handleBatchCheck}
            title={translate(language, 'content.batchUpdate')}
            aria-label={translate(language, 'content.batchUpdate')}
            className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-40"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
              color: 'var(--ui-text-secondary)',
            }}
          >
            <RefreshCw className={`h-4 w-4 ${batchChecking ? 'animate-spin' : ''}`} />
          </button>

          <div className="w-[162px] shrink-0">
            <UiverseSelect
              ariaLabel="Sort results"
              value={sortBy}
              onChange={(val) => {
                setSortBy(val as ModrinthSortIndex);
                setPageIndex(0);
              }}
              options={SORT_OPTIONS.map((opt) => ({
                value: opt.id,
                label: language === 'vi' ? opt.labelVi : opt.labelEn,
              }))}
              className="w-full"
            />
          </div>
        </div>

        {/* Active Filter Chips (only visible when filtering) */}
        {hasActiveFilters && (
          <div className="flex flex-wrap items-center gap-1.5">
            {selectedVersions.map((ver) => (
              <button
                key={`ver-${ver}`}
                type="button"
                onClick={() => toggleVersionFacet(ver)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: 'var(--ui-accent-soft)',
                  color: 'var(--ui-accent)',
                }}
              >
                <span>MC {ver}</span>
                <X className="h-3 w-3" />
              </button>
            ))}

            {selectedLoaders.map((ldr) => (
              <button
                key={`ldr-${ldr}`}
                type="button"
                onClick={() => toggleLoaderFacet(ldr)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  color: 'var(--ui-text-primary)',
                }}
              >
                <span>{allCategoryLabelMap.get(ldr) ?? ldr}</span>
                <X className="h-3 w-3" />
              </button>
            ))}

            {selectedCategories.map((cat) => (
              <button
                key={`cat-${cat}`}
                type="button"
                onClick={() => toggleCategoryFacet(cat)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  color: 'var(--ui-text-primary)',
                }}
              >
                <span>{allCategoryLabelMap.get(cat) ?? cat}</span>
                <X className="h-3 w-3" />
              </button>
            ))}

            {environment !== 'all' && (
              <button
                type="button"
                onClick={() => {
                  setEnvironment('all');
                  setPageIndex(0);
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium"
                style={{
                  background: 'var(--ui-install-bg)',
                  color: 'var(--ui-install-text)',
                }}
              >
                <span>
                  {ENVIRONMENT_OPTIONS.find((e) => e.id === environment)?.[
                    language === 'vi' ? 'labelVi' : 'labelEn'
                  ] ?? environment}
                </span>
                <X className="h-3 w-3" />
              </button>
            )}

            <button
              type="button"
              onClick={clearAllFilters}
              className="ml-1 inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
              style={{ color: 'var(--ui-danger)' }}
            >
              <RotateCcw className="h-3 w-3" />
              <span>{language === 'vi' ? 'Xóa lọc' : 'Clear'}</span>
            </button>
          </div>
        )}

        {statusBanner && (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-medium"
            style={{
              background:
                statusBanner.type === 'err'
                  ? 'rgba(239,68,68,0.12)'
                  : statusBanner.type === 'info'
                    ? 'var(--ui-accent-soft)'
                    : 'rgba(16,185,129,0.12)',
              border: `1px solid ${
                statusBanner.type === 'err'
                  ? 'rgba(239,68,68,0.35)'
                  : statusBanner.type === 'info'
                    ? 'var(--ui-accent)'
                    : 'rgba(16,185,129,0.35)'
              }`,
            }}
          >
            <span>{statusBanner.text}</span>
            <div className="flex items-center gap-2">
              {statusBanner.instanceId && (
                <TactileButton
                  variant="install"
                  size="sm"
                  onClick={() => {
                    selectInstance(statusBanner.instanceId!);
                    setActiveTab('instances');
                  }}
                >
                  {language === 'vi' ? 'Mở hồ sơ' : 'Open Profile'}
                </TactileButton>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="opacity-70 hover:opacity-100"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {source === 'CurseForge' && !hasCurseForgeKey && (
          <div
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl p-4"
            style={{
              background: 'rgba(245,158,11,0.08)',
              border: '1px solid rgba(245,158,11,0.35)',
            }}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <KeyRound className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ui-warning)' }} />
              <p className="text-xs leading-relaxed" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'CurseForge yêu cầu API Key miễn phí từ console.curseforge.com.'
                  : 'CurseForge requires a free API Key from console.curseforge.com.'}
              </p>
            </div>
            <TactileButton
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => setActiveTab('settings')}
              icon={<KeyRound className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Mở Cài đặt' : 'Settings'}
            </TactileButton>
          </div>
        )}

        {searchError && (
          <div
            className="rounded-xl px-4 py-3 text-xs"
            style={{
              background: 'rgba(239,68,68,0.1)',
              border: '1px solid rgba(239,68,68,0.35)',
              color: 'var(--ui-danger)',
            }}
          >
            {searchError}
          </div>
        )}

        {hiddenInstalledCount > 0 && (
          <div
            className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs"
            style={{
              background: 'var(--ui-bg-surface)',
              color: 'var(--ui-text-secondary)',
            }}
          >
            <span>
              {language === 'vi'
                ? `Đã ẩn ${hiddenInstalledCount} mod đã cài trong "${targetInstance?.name}"`
                : `Hidden ${hiddenInstalledCount} installed mod(s)`}
            </span>
            <button
              type="button"
              onClick={() => setHideInstalledMods(false)}
              className="font-semibold hover:underline"
              style={{ color: 'var(--ui-accent)' }}
            >
              {language === 'vi' ? 'Hiện lại' : 'Show'}
            </button>
          </div>
        )}

        {/* HORIZONTAL LUNAR-STYLE RESULT ROWS */}
        {loadingSearch ? (
          <div className="flex flex-col divide-y divide-[var(--ui-border-color)]">
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4 py-4 animate-pulse">
                <div className="h-14 w-14 sm:h-16 sm:w-16 rounded-xl shrink-0" style={{ background: 'var(--ui-bg-elevated)' }} />
                <div className="flex-1 flex flex-col gap-2">
                  <div className="h-4 w-48 rounded" style={{ background: 'var(--ui-bg-elevated)' }} />
                  <div className="h-3 w-3/4 rounded" style={{ background: 'var(--ui-bg-elevated)' }} />
                  <div className="h-3 w-40 rounded" style={{ background: 'var(--ui-bg-elevated)' }} />
                </div>
                <div className="h-8 w-28 rounded-lg shrink-0" style={{ background: 'var(--ui-bg-elevated)' }} />
              </div>
            ))}
          </div>
        ) : visibleResults.length > 0 ? (
          <div className="flex flex-col divide-y divide-[var(--ui-border-color)]">
            {visibleResults.map((item) => {
              const installed = isItemInstalled(item);
              const envLabel = formatEnvBadge(item.client_side, item.server_side);
              const extUrl = buildExternalProjectUrl(item);
              return (
                <div
                  key={`${item.source}-${item.id}`}
                  data-context-content-id={item.id}
                  data-context-content-slug={item.slug}
                  data-context-content-type={item.project_type}
                  data-context-content-title={item.title}
                  className="group flex items-center gap-3.5 sm:gap-4 py-3.5 px-2.5 -mx-2.5 rounded-xl transition-colors hover:bg-[var(--ui-bg-surface)]"
                >
                  {/* 64x64 Rounded Icon */}
                  <button
                    type="button"
                    onClick={() => setSelectedProject(item)}
                    aria-label={item.title}
                    className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl overflow-hidden flex items-center justify-center transition-transform group-hover:scale-[1.03]"
                    style={{
                      background: 'var(--ui-bg-elevated)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    {item.icon_url ? (
                      <img
                        src={item.icon_url}
                        alt={item.title}
                        className="h-full w-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <Sparkles className="h-6 w-6" style={{ color: 'var(--ui-accent)' }} />
                    )}
                  </button>

                  {/* Center: Title + 1-line Summary + Flat Metadata (ZERO badge soup) */}
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(item)}
                        className="text-[15px] font-bold truncate text-left hover:underline transition-colors"
                        style={{ color: 'var(--ui-text-primary)' }}
                      >
                        {item.title}
                      </button>
                      {item.source !== source && (
                        <span className="text-[10px] font-semibold uppercase" style={{ color: 'var(--ui-text-muted)' }}>
                          {item.source}
                        </span>
                      )}
                    </div>

                    <p
                      className="text-xs truncate leading-relaxed"
                      style={{ color: 'var(--ui-text-secondary)' }}
                    >
                      {item.description}
                    </p>

                    <div
                      className="flex items-center gap-1.5 text-[11px] truncate"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      <span className="font-medium truncate" style={{ color: 'var(--ui-text-secondary)' }}>
                        {item.author}
                      </span>
                      {(item.loaders ?? []).length > 0 && (
                        <>
                          <span>•</span>
                          <span className="capitalize truncate">
                            {(item.loaders ?? []).slice(0, 2).join(', ')}
                          </span>
                        </>
                      )}
                      {item.categories.slice(0, 2).map((cat) => {
                        const catLower = cat.toLowerCase();
                        const activeCat = selectedCategories.includes(catLower);
                        return (
                          <React.Fragment key={cat}>
                            <span>•</span>
                            <button
                              type="button"
                              onClick={() => toggleCategoryFacet(catLower)}
                              className="hover:underline truncate"
                              style={{ color: activeCat ? 'var(--ui-accent)' : undefined }}
                            >
                              {allCategoryLabelMap.get(catLower) ?? cat}
                            </button>
                          </React.Fragment>
                        );
                      })}
                      {envLabel && (
                        <>
                          <span className="hidden sm:inline">•</span>
                          <span className="hidden sm:inline truncate">{envLabel}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Right: Downloads above Lunar micro-actions [Xem] [Link] [Cài đặt] */}
                  <div className="shrink-0 flex flex-col items-end gap-2">
                    <div
                      className="flex items-center gap-2.5 font-mono-tech text-[11px] tabular-nums"
                      style={{ color: 'var(--ui-text-secondary)' }}
                    >
                      <span className="inline-flex items-center gap-1">
                        <Download className="h-3 w-3 opacity-70" />
                        {formatCompactCount(item.downloads)}
                      </span>
                      {(item.follows ?? 0) > 0 && (
                        <span className="hidden sm:inline-flex items-center gap-1">
                          <Heart className="h-3 w-3 opacity-70" />
                          {formatCompactCount(item.follows ?? 0)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(item)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                        style={{
                          background: 'var(--ui-bg-elevated)',
                          border: '1px solid var(--ui-border-color)',
                          color: 'var(--ui-text-primary)',
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{language === 'vi' ? 'Xem' : 'View'}</span>
                      </button>

                      {extUrl && (
                        <button
                          type="button"
                          onClick={() => tauriClient.openExternalUrl(extUrl)}
                          title={`Open on ${item.source}`}
                          aria-label={`Open ${item.title} on ${item.source}`}
                          className="hidden sm:inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
                          style={{
                            background: 'var(--ui-bg-elevated)',
                            border: '1px solid var(--ui-border-color)',
                            color: 'var(--ui-text-secondary)',
                          }}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </button>
                      )}

                      {installed ? (
                        <span
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-3 text-xs font-semibold"
                          style={{
                            background: 'var(--ui-install-bg)',
                            color: 'var(--ui-install-text)',
                          }}
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">{translate(language, 'content.installed')}</span>
                        </span>
                      ) : (
                        <TactileButton
                          variant="install"
                          size="sm"
                          className="!min-h-[32px] !h-8 !px-3 !rounded-lg"
                          disabled={
                            item.project_type === 'modpack'
                              ? modpackMode === 'existing' && !targetInstance
                              : !targetInstance
                          }
                          loading={installingId === item.id}
                          onClick={() => handleInstall(item)}
                          icon={
                            item.project_type === 'modpack' && modpackMode === 'new' ? (
                              <Plus className="h-3.5 w-3.5" />
                            ) : (
                              <Download className="h-3.5 w-3.5" />
                            )
                          }
                        >
                          {item.project_type === 'modpack'
                            ? language === 'vi'
                              ? 'Cài'
                              : 'Install'
                            : language === 'vi'
                              ? 'Cài đặt'
                              : 'Install'}
                        </TactileButton>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            className="rounded-2xl py-16 px-6 text-center flex flex-col items-center gap-3"
            style={{
              background: 'var(--ui-bg-surface)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <Package className="h-9 w-9" style={{ color: 'var(--ui-text-muted)' }} />
            <p className="text-sm font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
              {hiddenInstalledCount > 0
                ? language === 'vi'
                  ? `Tất cả ${hiddenInstalledCount} mod trên trang này đã được cài.`
                  : `All ${hiddenInstalledCount} mod(s) on this page are installed.`
                : language === 'vi'
                  ? 'Không tìm thấy nội dung phù hợp.'
                  : 'No matching content found.'}
            </p>
            {hiddenInstalledCount > 0 ? (
              <TactileButton variant="secondary" size="sm" onClick={() => setHideInstalledMods(false)}>
                {language === 'vi' ? 'Hiện mod đã cài' : 'Show installed'}
              </TactileButton>
            ) : (
              hasActiveFilters && (
                <TactileButton
                  variant="secondary"
                  size="sm"
                  onClick={clearAllFilters}
                  icon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  {language === 'vi' ? 'Xóa bộ lọc' : 'Clear filters'}
                </TactileButton>
              )
            )}
          </div>
        )}

        {/* Minimal Pagination Bar */}
        {(pageIndex > 0 || results.length >= pageSize) && (
          <div
            className="flex items-center justify-between gap-3 pt-4 border-t"
            style={{ borderColor: 'var(--ui-border-color)' }}
          >
            <TactileButton
              variant="secondary"
              size="sm"
              disabled={pageIndex === 0 || loadingSearch}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              icon={<ChevronLeft className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Trước' : 'Prev'}
            </TactileButton>

            <div className="flex items-center gap-3">
              <span className="font-mono-tech text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi' ? `Trang ${pageIndex + 1}` : `Page ${pageIndex + 1}`}
              </span>
              <div className="w-[74px]">
                <UiverseSelect
                  ariaLabel="Per page"
                  value={String(pageSize)}
                  onChange={(val) => {
                    setPageSize(Number(val));
                    setPageIndex(0);
                  }}
                  options={[12, 24, 48].map((n) => ({ value: String(n), label: String(n) }))}
                  className="w-full"
                />
              </div>
            </div>

            <TactileButton
              variant="secondary"
              size="sm"
              disabled={results.length < pageSize || loadingSearch}
              onClick={() => setPageIndex((p) => p + 1)}
              rightIcon={<ChevronRight className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Sau' : 'Next'}
            </TactileButton>
          </div>
        )}
      </div>

      {/* RIGHT FILTER SIDEBAR (Lunar-style 5-source switcher + Target Instance + 2-col categories) */}
      <aside className="w-full lg:w-[308px] xl:w-[330px] shrink-0 flex flex-col gap-4 lg:sticky lg:top-0">
        {/* 5-Source Switcher: 2 primary + 3 modpack providers */}
        <div className="flex flex-col gap-1.5">
          <div
            className="grid grid-cols-2 gap-1 rounded-xl p-1"
            style={{
              background: 'var(--ui-bg-surface)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            {(['Modrinth', 'CurseForge'] as const).map((src) => {
              const active = source === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    if (source === src) return;
                    setSource(src);
                    setSelectedCategories([]);
                    setSearchError(null);
                    setPageIndex(0);
                  }}
                  className="h-9 rounded-lg text-xs font-bold transition-colors"
                  style={{
                    background: active ? 'var(--ui-bg-hover)' : 'transparent',
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                  }}
                >
                  {src}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(['FTB', 'Technic', 'ATLauncher'] as const).map((src) => {
              const active = source === src;
              return (
                <button
                  key={src}
                  type="button"
                  onClick={() => {
                    if (source === src) return;
                    setSource(src);
                    setCategory('modpack');
                    setSelectedCategories([]);
                    setSearchError(null);
                    setPageIndex(0);
                  }}
                  className="h-8 rounded-lg text-[11px] font-semibold transition-colors"
                  style={{
                    background: active ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                    color: active ? 'var(--ui-accent)' : 'var(--ui-text-muted)',
                    border: `1px solid ${active ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  {src}
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Instance Callout Card (Surpasses Lunar) */}
        <div
          className="rounded-xl p-3.5 flex flex-col gap-3"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5" style={{ color: 'var(--ui-text-secondary)' }}>
              <Layers className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
              {language === 'vi' ? 'Hồ sơ đích' : 'Target Profile'}
            </span>
            {outdatedMods.length > 0 && (
              <button
                type="button"
                disabled={batchUpdating}
                onClick={handleBatchUpdateOutdated}
                className="text-[11px] font-bold hover:underline"
                style={{ color: 'var(--ui-install-text)' }}
              >
                {language === 'vi' ? `Cập nhật ${outdatedMods.length}` : `Update ${outdatedMods.length}`}
              </button>
            )}
          </div>

          {category === 'modpack' && (
            <div className="grid grid-cols-2 gap-1 rounded-lg p-0.5" style={{ background: 'var(--ui-bg-elevated)' }}>
              <button
                type="button"
                onClick={() => setModpackMode('new')}
                className="py-1.5 rounded-md text-[11px] font-semibold transition-colors"
                style={{
                  background: modpackMode === 'new' ? 'var(--ui-bg-surface)' : 'transparent',
                  color: modpackMode === 'new' ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                }}
              >
                {language === 'vi' ? 'Tạo mới' : 'New'}
              </button>
              <button
                type="button"
                disabled={instances.length === 0}
                onClick={() => setModpackMode('existing')}
                className="py-1.5 rounded-md text-[11px] font-semibold transition-colors disabled:opacity-40"
                style={{
                  background: modpackMode === 'existing' ? 'var(--ui-bg-surface)' : 'transparent',
                  color: modpackMode === 'existing' ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                }}
              >
                {language === 'vi' ? 'Vào hồ sơ sẵn' : 'Existing'}
              </button>
            </div>
          )}

          {(category !== 'modpack' || modpackMode === 'existing') && (
            <UiverseSelect
              ariaLabel={translate(language, 'content.targetInstance')}
              value={targetInstance?.id ?? ''}
              onChange={(val) => setTargetInstanceId(val)}
              options={instances.map((inst) => ({
                value: inst.id,
                label: `${inst.name} (${inst.mc_version})`,
              }))}
              placeholder={language === 'vi' ? 'Chọn hồ sơ...' : 'Select profile...'}
              className="w-full"
            />
          )}

          <div className="flex flex-col gap-2 pt-1">
            <UiverseToggle
              checked={autoFilterByInstance}
              onChange={handleToggleAutoFilter}
              label={language === 'vi' ? 'Đồng bộ phiên bản & loader' : 'Sync version & loader'}
            />
            {category === 'mod' && targetInstance && (
              <UiverseToggle
                checked={hideInstalledMods}
                onChange={setHideInstalledMods}
                label={language === 'vi' ? 'Ẩn mod đã cài' : 'Hide installed mods'}
              />
            )}
          </div>
        </div>

        {/* 2-Column Compact Categories (Lunar signature style) */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi' ? 'Danh mục' : 'Categories'}
            </span>
            {source === 'CurseForge' && loadingCfCategories && (
              <span className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                {language === 'vi' ? 'Đang tải...' : 'Loading...'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {activeCategoryOptions.map((cat) => {
              const checked = selectedCategories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleCategoryFacet(cat.id)}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-medium truncate text-center transition-colors"
                  style={{
                    background: checked ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                    color: checked ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                    border: `1px solid ${checked ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  {language === 'vi' ? cat.labelVi : cat.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* Loaders (2-col pills) */}
        {activeLoaderOptions.length > 0 && (
          <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--ui-border-color)' }}>
            <span className="text-xs font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
              Loaders
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {activeLoaderOptions.map((ldr) => {
                const checked = selectedLoaders.includes(ldr.id);
                return (
                  <button
                    key={ldr.id}
                    type="button"
                    onClick={() => toggleLoaderFacet(ldr.id)}
                    className="h-8 px-2.5 rounded-lg text-[11px] font-semibold transition-colors"
                    style={{
                      background: checked ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                      color: checked ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                      border: `1px solid ${checked ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    {language === 'vi' ? ldr.labelVi : ldr.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Game Version Picker */}
        <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--ui-border-color)' }}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi' ? 'Phiên bản MC' : 'Game Version'}
            </span>
            <button
              type="button"
              onClick={() => setShowAllVersions((v) => !v)}
              className="text-[10px] font-semibold px-2 py-0.5 rounded-md transition-colors"
              style={{
                background: showAllVersions ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                color: showAllVersions ? 'var(--ui-accent)' : 'var(--ui-text-muted)',
              }}
            >
              {showAllVersions ? (language === 'vi' ? 'Tất cả' : 'All') : 'Release'}
            </button>
          </div>
          <input
            type="text"
            value={versionSearch}
            onChange={(e) => setVersionSearch(e.target.value)}
            placeholder={language === 'vi' ? 'Lọc bản (vd: 1.21.4)...' : 'Filter version...'}
            className="ui-input text-xs font-mono-tech min-h-[34px] py-1"
          />
          <div className="max-h-32 overflow-y-auto flex flex-wrap gap-1 pr-0.5">
            {availableVersionIds.map((ver) => {
              const checked = selectedVersions.includes(ver);
              return (
                <button
                  key={ver}
                  type="button"
                  onClick={() => toggleVersionFacet(ver)}
                  className="px-2 py-1 rounded-md font-mono-tech text-[11px] transition-colors"
                  style={{
                    background: checked ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                    color: checked ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                    border: `1px solid ${checked ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  {ver}
                </button>
              );
            })}
          </div>
        </div>

        {/* Extra facets: Resolution / Performance / Environment (Modrinth) */}
        {source === 'Modrinth' && extraFacetOptions.length > 0 && (
          <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--ui-border-color)' }}>
            <span className="text-xs font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
              {category === 'resourcepack'
                ? language === 'vi' ? 'Độ phân giải' : 'Resolution'
                : language === 'vi' ? 'Mức cấu hình' : 'Performance'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {extraFacetOptions.map((opt) => {
                const checked = selectedCategories.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleCategoryFacet(opt.id)}
                    className="h-8 px-2 rounded-lg text-[11px] font-medium truncate transition-colors"
                    style={{
                      background: checked ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                      color: checked ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                      border: `1px solid ${checked ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    {language === 'vi' ? opt.labelVi : opt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {source === 'Modrinth' && (
          <div className="flex flex-col gap-2 pt-3 border-t" style={{ borderColor: 'var(--ui-border-color)' }}>
            <span className="text-xs font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi' ? 'Môi trường' : 'Environment'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {ENVIRONMENT_OPTIONS.map((envOpt) => {
                const selected = environment === envOpt.id;
                return (
                  <button
                    key={envOpt.id}
                    type="button"
                    onClick={() => {
                      setEnvironment(envOpt.id);
                      setPageIndex(0);
                    }}
                    className="h-8 px-2 rounded-lg text-[11px] font-medium truncate transition-colors"
                    style={{
                      background: selected ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                      color: selected ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                      border: `1px solid ${selected ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    {language === 'vi' ? envOpt.labelVi : envOpt.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
