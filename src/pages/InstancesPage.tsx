import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Globe,
  Image as ImageIcon,
  Languages,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  Power,
  PowerOff,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { AetheriumIcon, getLoaderIconName, type AetheriumIconName } from '../components/common/AetheriumIcon';
import {
  VANILLA_ERAS,
  findVanillaEraForVersion,
  getVersionsForEra,
  matchesEraBranch,
  type CatalogVersionEntry,
  type InstanceCatalogMode,
} from '../components/instances/InstanceCatalogData';
import { InstanceOptionsEditor } from '../components/instances/InstanceOptionsEditor';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  InstalledModFile,
  JvmPreset,
  LoaderVersionEntry,
  McVersionEntry,
  MinecraftOptionsSummary,
  ModLoaderType,
  ModScanReport,
  PerfPresetId,
  ScreenshotInfo,
  ServerEntry,
  TranslateEngineMode,
  TranslateInstanceOptions,
  TranslateInstanceResult,
  TranslateProgressPayload,
  TranslateScanSummary,
  WorldBackupInfo,
  WorldInfo,
} from '../types';
import {
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
  UiverseToggle,
} from '../components/common/UiverseComponents';
import { MinecraftText } from '../components/common/MinecraftText';
import { CURATED_SERVERS } from './ServersPage';
import { AETHERIUM_MODPACKS, type AetheriumModpackDef } from '../data/aetheriumModpacks';

type InspectorTab =
  | 'mods'
  | 'worlds'
  | 'packs'
  | 'screenshots'
  | 'servers'
  | 'options'
  | 'translate'
  | 'share'
  | 'settings';

const LOADERS: ModLoaderType[] = [
  'Vanilla',
  'Fabric',
  'Quilt',
  'Forge',
  'NeoForge',
];

const JVM_PRESETS: JvmPreset[] = [
  'PvpLowLatency',
  'AikarG1GC',
  'GenerationalZGC',
  'Shenandoah',
  'Standard',
  'Custom',
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs >= 24) return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

interface PosterVisual {
  era: string;
  gradient: string;
  glow: string;
  loaderColor: string;
  loaderBg: string;
}

const LOADER_PILL: Record<ModLoaderType, { color: string; bg: string }> = {
  Fabric: { color: '#38BDF8', bg: 'rgba(10, 22, 34, 0.72)' },
  Quilt: { color: '#C4B5FD', bg: 'rgba(20, 14, 34, 0.72)' },
  Forge: { color: '#FCD34D', bg: 'rgba(28, 19, 8, 0.72)' },
  NeoForge: { color: '#FDA4AF', bg: 'rgba(32, 12, 18, 0.72)' },
  Vanilla: { color: '#6EE7B7', bg: 'rgba(8, 28, 20, 0.72)' },
};

function getPosterVisual(mcVersion: string, loader: ModLoaderType): PosterVisual {
  const lp = LOADER_PILL[loader] ?? LOADER_PILL.Vanilla;
  if (mcVersion.startsWith('1.21')) {
    return {
      era: 'TRICKY TRIALS',
      gradient: 'linear-gradient(155deg, #1E3A4C 0%, #0F2D36 42%, #7C3F1E 100%)',
      glow: 'rgba(56, 189, 248, 0.28)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.20')) {
    return {
      era: 'TRAILS & TALES',
      gradient: 'linear-gradient(155deg, #4C1D42 0%, #2A1B3D 45%, #8A4F2B 100%)',
      glow: 'rgba(244, 114, 182, 0.26)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.19')) {
    return {
      era: 'WILD UPDATE',
      gradient: 'linear-gradient(155deg, #0D2F2C 0%, #0C232B 50%, #1F4A32 100%)',
      glow: 'rgba(45, 212, 191, 0.24)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.18') || mcVersion.startsWith('1.17')) {
    return {
      era: 'CAVES & CLIFFS',
      gradient: 'linear-gradient(155deg, #27224C 0%, #19263D 50%, #134E4A 100%)',
      glow: 'rgba(167, 139, 250, 0.28)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.16')) {
    return {
      era: 'NETHER UPDATE',
      gradient: 'linear-gradient(155deg, #4C131C 0%, #250D1A 52%, #9A3412 100%)',
      glow: 'rgba(251, 146, 60, 0.28)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.12')) {
    return {
      era: 'WORLD OF COLOR',
      gradient: 'linear-gradient(155deg, #1E3A8A 0%, #312E81 50%, #7E22CE 100%)',
      glow: 'rgba(96, 165, 250, 0.28)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  if (mcVersion.startsWith('1.8') || mcVersion.startsWith('1.7')) {
    return {
      era: 'BOUNTIFUL',
      gradient: 'linear-gradient(155deg, #0C4A6E 0%, #134E4A 55%, #166534 100%)',
      glow: 'rgba(52, 211, 153, 0.28)',
      loaderColor: lp.color,
      loaderBg: lp.bg,
    };
  }
  return {
    era: loader.toUpperCase(),
    gradient: 'linear-gradient(155deg, #141A29 0%, #0E1726 52%, #0D2B24 100%)',
    glow: 'rgba(56, 189, 248, 0.22)',
    loaderColor: lp.color,
    loaderBg: lp.bg,
  };
}

interface InstancePosterCoverProps {
  iconSrc: string | null;
  fallbackBannerUrl?: string | null;
  name: string;
  mcVersion: string;
  loader: ModLoaderType;
  ramMb: number;
  visual: PosterVisual;
  isLight: boolean;
  onSelect: () => void;
  onIconError: () => void;
}

const InstancePosterCover: React.FC<InstancePosterCoverProps> = ({
  iconSrc,
  fallbackBannerUrl,
  name,
  mcVersion,
  loader,
  ramMb,
  visual,
  isLight,
  onSelect,
  onIconError,
}) => {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    setDims(null);
  }, [iconSrc]);

  const isCompactOrSquare =
    Boolean(iconSrc) &&
    (!dims ||
      Math.min(dims.w, dims.h) < 360 ||
      Math.abs(dims.w / dims.h - 1) <= 0.35);
  const isTiny = Boolean(dims && Math.max(dims.w, dims.h) <= 128);
  const useLightStage = isCompactOrSquare && isLight;

  const bgStyle = isCompactOrSquare
    ? useLightStage
      ? 'linear-gradient(160deg, #FFFFFF 0%, #E2E8F0 100%)'
      : 'linear-gradient(160deg, #171B26 0%, #0D1018 100%)'
    : visual.gradient;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="relative aspect-[3/4] w-full overflow-hidden text-left transition-all duration-200 focus:outline-none border-b"
      style={{
        background: bgStyle,
        borderColor: 'var(--ui-border-color)',
      }}
    >
      {iconSrc ? (
        isCompactOrSquare ? (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background: useLightStage
                  ? 'radial-gradient(circle at 50% 46%, rgba(2,132,199,0.08) 0%, transparent 68%)'
                  : 'radial-gradient(circle at 50% 46%, rgba(56,189,248,0.14) 0%, transparent 68%)',
              }}
            />
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <img
                src={iconSrc}
                alt={name}
                onLoad={(e) =>
                  setDims({
                    w: e.currentTarget.naturalWidth,
                    h: e.currentTarget.naturalHeight,
                  })
                }
                onError={onIconError}
                className={
                  isTiny
                    ? 'w-24 h-24 rounded-2xl object-contain transition-transform duration-300 group-hover:scale-105'
                    : 'w-[72%] max-h-[62%] aspect-square rounded-2xl object-contain transition-transform duration-300 group-hover:scale-105'
                }
                style={{
                  imageRendering:
                    dims && dims.w <= 64 ? 'pixelated' : 'auto',
                  filter: useLightStage
                    ? 'drop-shadow(0 6px 12px rgba(15, 23, 42, 0.16))'
                    : 'drop-shadow(0 8px 16px rgba(0, 0, 0, 0.45))',
                }}
                loading="lazy"
              />
            </div>
          </>
        ) : (
          <>
            <img
              src={iconSrc}
              alt={name}
              onLoad={(e) =>
                setDims({
                  w: e.currentTarget.naturalWidth,
                  h: e.currentTarget.naturalHeight,
                })
              }
              onError={onIconError}
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              loading="lazy"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/35" />
          </>
        )
      ) : fallbackBannerUrl ? (
        <>
          <img
            src={fallbackBannerUrl}
            alt={name}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/25" />
        </>
      ) : (
        <>
          {/* Subtle voxel grid overlay */}
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-[0.09] transition-opacity duration-200 group-hover:opacity-[0.14]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)',
              backgroundSize: '20px 20px',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 transition-transform duration-300 group-hover:scale-105"
            style={{
              background: `radial-gradient(circle at 50% 38%, ${visual.glow} 0%, transparent 68%)`,
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
        </>
      )}

      {/* Minimal top-left loader pill */}
      <span
        className="absolute top-2.5 left-2.5 rounded-md px-2 py-0.5 text-[10px] font-bold tracking-wide backdrop-blur-sm"
        style={
          useLightStage
            ? {
                background: 'rgba(15, 23, 42, 0.08)',
                color: '#0F172A',
                border: '1px solid rgba(15, 23, 42, 0.12)',
              }
            : {
                background: visual.loaderBg,
                color: visual.loaderColor,
                border: '1px solid rgba(255,255,255,0.12)',
              }
        }
      >
        {loader}
      </span>

      {/* Center Version Typography (only when no modpack artwork or era banner) */}
      {!iconSrc && !fallbackBannerUrl && (
        <div className="absolute inset-x-3 top-1/2 -translate-y-1/2 flex flex-col items-center text-center pointer-events-none">
          <span className="font-mono-tech text-[10px] font-bold tracking-[0.2em] text-white/75 drop-shadow">
            {visual.era}
          </span>
          <span className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-white drop-shadow-lg leading-none mt-1">
            {mcVersion}
          </span>
        </div>
      )}

      {/* Subtle bottom metadata label */}
      <span
        className="absolute bottom-2.5 left-2.5 right-2.5 truncate font-mono-tech text-[10px] font-semibold"
        style={{
          color: useLightStage ? '#334155' : 'rgba(255,255,255,0.88)',
          textShadow: useLightStage ? 'none' : '0 1px 4px rgba(0,0,0,0.6)',
        }}
      >
        {iconSrc
          ? `${mcVersion} • ${(ramMb / 1024).toFixed(1)} GB`
          : `${(ramMb / 1024).toFixed(1)} GB`}
      </span>
    </button>
  );
};

export const InstancesPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const settings = useLauncherStore((s) => s.settings);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const createInstance = useLauncherStore((s) => s.createInstance);
  const refreshInstances = useLauncherStore((s) => s.refreshInstances);
  const installModpackAsInstance = useLauncherStore((s) => s.installModpackAsInstance);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const duplicateInstance = useLauncherStore((s) => s.duplicateInstance);
  const deleteInstance = useLauncherStore((s) => s.deleteInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const stopRunningInstance = useLauncherStore((s) => s.stopRunningInstance);
  const runningPid = useLauncherStore((s) => s.runningPid);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const instanceSettingsOpen = useLauncherStore((s) => s.instanceSettingsOpen);
  const setInstanceSettingsOpen = useLauncherStore((s) => s.setInstanceSettingsOpen);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);

  const [catalogMode, setCatalogMode] = useState<InstanceCatalogMode>(() =>
    instances.some((i) => i.loader !== 'Vanilla') ? 'modpacks' : 'vanilla',
  );
  const [catalogMenuOpen, setCatalogMenuOpen] = useState(false);
  const catalogMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedCatalogEra, setSelectedCatalogEra] = useState<CatalogVersionEntry | null>(null);
  const [selectedAetheriumPack, setSelectedAetheriumPack] = useState<AetheriumModpackDef | null>(null);
  const [releaseVersions, setReleaseVersions] = useState<string[]>([]);
  const [eraVersionSelection, setEraVersionSelection] = useState<Record<string, string>>({});
  const [installingCatalogId, setInstallingCatalogId] = useState<string | null>(null);
  const [editIconDraft, setEditIconDraft] = useState<string | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  const [filterQuery, setFilterQuery] = useState('');
  const [loaderFilter, setLoaderFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'playtime' | 'name' | 'version'>('recent');
  const [inspectorExpanded, setInspectorExpanded] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('mods');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [installingAetherium, setInstallingAetherium] = useState<{
    id: string;
    done: number;
    total: number;
  } | null>(null);

  const handleInstallAetheriumPack = async (
    pack: AetheriumModpackDef,
    autoLaunch = false,
  ) => {
    if (installingAetherium) return;
    setActionMsg(null);
    setInstallingAetherium({ id: pack.id, done: 0, total: pack.mods.length });
    let failedCount = 0;
    try {
      const created = await createInstance({
        name: pack.name,
        mc_version: pack.mcVersion,
        loader: pack.loader,
        ram_mb: pack.ramMb,
        jvm_preset: pack.jvmPreset,
        enable_aetherium_mod: pack.enableAetheriumMod,
      });

      if (pack.iconUrl) {
        await updateInstance({ instanceId: created.id, icon: pack.iconUrl }).catch(() => {});
      }

      const BATCH = 6;
      for (let i = 0; i < pack.mods.length; i += BATCH) {
        const chunk = pack.mods.slice(i, i + BATCH);
        await Promise.all(
          chunk.map(async (m) => {
            try {
              await tauriClient.installContentItem(created.id, {
                id: m.projectId,
                slug: m.projectId,
                title: m.projectId,
                description: '',
                author: 'Modrinth',
                downloads: 0,
                follows: 0,
                updated_at: '',
                project_type: 'mod',
                source: 'Modrinth',
                latest_version_id: m.versionId,
                selected_version_id: m.versionId,
                categories: [],
                game_versions: [pack.mcVersion],
                loaders: ['fabric'],
              });
            } catch {
              failedCount += 1;
            }
          }),
        );
        setInstallingAetherium({
          id: pack.id,
          done: Math.min(i + chunk.length, pack.mods.length),
          total: pack.mods.length,
        });
      }

      await tauriClient
        .saveInstanceServers(created.id, [
          {
            name: pack.serverName,
            address: pack.serverAddress,
            online: false,
            players_online: 0,
            players_max: 0,
          },
        ])
        .catch(() => {});

      await refreshInstances();
      setSelectedAetheriumPack(null);
      selectInstance(created.id);
      setActionMsg({
        type: failedCount > 0 ? 'err' : 'ok',
        text:
          language === 'vi'
            ? failedCount > 0
              ? `Đã cài "${pack.name}" (${pack.mods.length - failedCount}/${pack.mods.length} mod, ${failedCount} lỗi mạng).`
              : `Đã cài đặt hoàn tất "${pack.name}" (${pack.mods.length} mod) kèm server ${pack.serverName}!`
            : failedCount > 0
              ? `Installed "${pack.name}" (${pack.mods.length - failedCount}/${pack.mods.length} mods, ${failedCount} failed).`
              : `Installed "${pack.name}" (${pack.mods.length} mods) with ${pack.serverName}!`,
      });
      if (autoLaunch && activeAccount) {
        void launchInstance(created.id);
      }
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setInstallingAetherium(null);
    }
  };
  const [brokenIconIds, setBrokenIconIds] = useState<Record<string, boolean>>({});

  // Create Instance Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [versionGroup, setVersionGroup] = useState<'release' | 'snapshot' | 'old'>(
    'release',
  );
  const [mcVersions, setMcVersions] = useState<McVersionEntry[]>([]);
  const [newMcVersion, setNewMcVersion] = useState('1.21.4');
  const [newLoader, setNewLoader] = useState<ModLoaderType>('Fabric');
  const [loaderVersions, setLoaderVersions] = useState<LoaderVersionEntry[]>([]);
  const [newLoaderVersion, setNewLoaderVersion] = useState('');
  const [newRamMb, setNewRamMb] = useState(settings.default_ram_mb || 4096);
  const [newJvmPreset, setNewJvmPreset] = useState<JvmPreset>(
    settings.default_jvm_preset || 'AikarG1GC',
  );
  const [newEnableCompanion, setNewEnableCompanion] = useState(true);
  const [creating, setCreating] = useState(false);

  // Inspector data
  const [mods, setMods] = useState<InstalledModFile[]>([]);
  const [selectedModFiles, setSelectedModFiles] = useState<string[]>([]);
  const [modSearchQuery, setModSearchQuery] = useState('');
  const [updatingMods, setUpdatingMods] = useState(false);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [resourcePacks, setResourcePacks] = useState<InstalledModFile[]>([]);
  const [shaderPacks, setShaderPacks] = useState<InstalledModFile[]>([]);
  const [modScanReport, setModScanReport] = useState<ModScanReport | null>(null);
  const [installingPreset, setInstallingPreset] = useState(false);
  const [worlds, setWorlds] = useState<WorldInfo[]>([]);
  const [worldBackups, setWorldBackups] = useState<WorldBackupInfo[]>([]);
  const [backupsList, setBackupsList] = useState<Record<string, string[]>>({});
  const [screenshots, setScreenshots] = useState<ScreenshotInfo[]>([]);
  const [previewShot, setPreviewShot] = useState<ScreenshotInfo | null>(null);
  const [servers, setServers] = useState<ServerEntry[]>([]);
  const [newServerName, setNewServerName] = useState('');
  const [newServerAddress, setNewServerAddress] = useState('');
  const [pingingAddr, setPingingAddr] = useState<string | null>(null);
  const [checkingModUpdates, setCheckingModUpdates] = useState(false);
  const [copiedFolder, setCopiedFolder] = useState(false);

  // Inline Instance Editor state (dead modal removed)
  const [editName, setEditName] = useState('');
  const [editRamMb, setEditRamMb] = useState(4096);
  const [editJvmPreset, setEditJvmPreset] = useState<JvmPreset>('AikarG1GC');
  const [editLoader, setEditLoader] = useState<ModLoaderType>('Vanilla');
  const [editLoaderVersion, setEditLoaderVersion] = useState('');

  // Options.txt Editor state
  const [mcOptions, setMcOptions] = useState<MinecraftOptionsSummary | null>(null);

  // Auto-Translate Mods & Modpack state
  const [translateOptions, setTranslateOptions] = useState<TranslateInstanceOptions>({
    engine: 'AutoFreePool',
    include_kubejs: true,
    include_ftb_quests: true,
    overwrite_existing_vi: false,
    auto_enable_pack: true,
    set_game_lang_vi: true,
    pack_name: 'Auto_Vietnamese_Mods.zip',
  });
  const [translateScan, setTranslateScan] = useState<TranslateScanSummary | null>(null);
  const [scanningTranslate, setScanningTranslate] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translateProgress, setTranslateProgress] =
    useState<TranslateProgressPayload | null>(null);
  const [translateResult, setTranslateResult] =
    useState<TranslateInstanceResult | null>(null);
  const [dragOverImport, setDragOverImport] = useState(false);

  const mrpackInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  const filteredInstances = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    const list = instances.filter((i) => {
      if (loaderFilter !== 'all' && i.loader !== loaderFilter) return false;
      if (!q) return true;
      return (
        i.name.toLowerCase().includes(q) ||
        i.mc_version.toLowerCase().includes(q) ||
        i.loader.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'playtime') return (b.play_time_seconds ?? 0) - (a.play_time_seconds ?? 0);
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'version') return b.mc_version.localeCompare(a.mc_version, undefined, { numeric: true });
      const ta = a.last_played ? Date.parse(a.last_played) : 0;
      const tb = b.last_played ? Date.parse(b.last_played) : 0;
      if (tb !== ta) return tb - ta;
      return Date.parse(b.created_at || '') - Date.parse(a.created_at || '');
    });
  }, [instances, filterQuery, loaderFilter, sortBy]);

  useEffect(() => {
    if (!createOpen && !previewShot) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCreateOpen(false);
        setPreviewShot(null);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [createOpen, previewShot]);

  // Load MC versions when modal opens
  useEffect(() => {
    if (!createOpen) return;
    const includeSnapshots = versionGroup !== 'release';
    tauriClient
      .listMcVersions(includeSnapshots)
      .then((list) => {
        const filtered = list.filter((v) => {
          if (versionGroup === 'release') return v.version_type === 'release';
          if (versionGroup === 'snapshot') return v.version_type === 'snapshot';
          return v.version_type.startsWith('old') || v.version_type === 'alpha' || v.version_type === 'beta';
        });
        const finalList = filtered.length > 0 ? filtered : list;
        setMcVersions(finalList);
        if (finalList.length > 0 && !finalList.some((v) => v.id === newMcVersion)) {
          setNewMcVersion(finalList[0].id);
        }
      })
      .catch(() => {});
  }, [createOpen, versionGroup]);

  // Load Loader versions when loader or mcVersion changes
  useEffect(() => {
    if (!createOpen || newLoader === 'Vanilla') {
      setLoaderVersions([]);
      setNewLoaderVersion('');
      return;
    }
    tauriClient
      .listLoaderVersions(newLoader, newMcVersion)
      .then((list) => {
        setLoaderVersions(list);
        setNewLoaderVersion(list[0]?.version ?? '');
      })
      .catch(() => {
        setLoaderVersions([]);
        setNewLoaderVersion('');
      });
  }, [createOpen, newLoader, newMcVersion]);

  const loadInspectorData = useCallback(async () => {
    if (!selectedInstance) return;
    try {
      const [modList, rpList, spList, worldList, backupList, shotList, serverList, opts] =
        await Promise.all([
          tauriClient.listInstalledMods(selectedInstance.id),
          tauriClient.listInstalledPacks(selectedInstance.id, 'resourcepacks'),
          tauriClient.listInstalledPacks(selectedInstance.id, 'shaderpacks'),
          tauriClient.listInstanceWorlds(selectedInstance.id),
          tauriClient.listWorldBackups(selectedInstance.id),
          tauriClient.listInstanceScreenshots(selectedInstance.id),
          tauriClient.listInstanceServers(selectedInstance.id),
          tauriClient.readInstanceOptions(selectedInstance.id),
        ]);
      setMods(modList);
      setSelectedModFiles([]);
      setConfirmBatchDelete(false);
      setResourcePacks(rpList);
      setShaderPacks(spList);
      setWorlds(worldList);
      setWorldBackups(backupList);
      setScreenshots(shotList);
      setServers(serverList);
      setMcOptions(opts);
      setModScanReport(null);
    } catch {
      // Keep graceful empty defaults
    }
  }, [selectedInstance?.id]);

  useEffect(() => {
    loadInspectorData();
  }, [loadInspectorData]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setActionMsg(null);
    try {
      const created = await createInstance({
        name: newName.trim() || `${newLoader} ${newMcVersion}`,
        mc_version: newMcVersion,
        loader: newLoader,
        loader_version:
          newLoader === 'Vanilla' ? null : newLoaderVersion || null,
        ram_mb: newRamMb,
        jvm_preset: newJvmPreset,
        enable_aetherium_mod: newLoader === 'Fabric' ? newEnableCompanion : false,
      });
      setCreateOpen(false);
      setNewName('');
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã tạo Instance "${created.name}" (${created.mc_version} • ${created.loader})!`
            : `Created instance "${created.name}" (${created.mc_version} • ${created.loader})!`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleMod = async (fileName: string) => {
    if (!selectedInstance) return;
    try {
      const updated = await tauriClient.toggleModFile(
        selectedInstance.id,
        fileName,
      );
      setMods((prev) =>
        prev.map((m) => (m.file_name === fileName ? updated : m)),
      );
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const filteredMods = useMemo(() => {
    const q = modSearchQuery.trim().toLowerCase();
    if (!q) return mods;
    return mods.filter(
      (m) =>
        m.file_name.toLowerCase().includes(q) ||
        (m.display_name ?? '').toLowerCase().includes(q) ||
        m.authors?.some((a) => a.toLowerCase().includes(q)),
    );
  }, [mods, modSearchQuery]);

  const toggleModSelection = (fileName: string) => {
    setConfirmBatchDelete(false);
    setSelectedModFiles((prev) =>
      prev.includes(fileName)
        ? prev.filter((f) => f !== fileName)
        : [...prev, fileName],
    );
  };

  const allFilteredSelected =
    filteredMods.length > 0 &&
    filteredMods.every((m) => selectedModFiles.includes(m.file_name));

  const handleToggleSelectAllMods = () => {
    setConfirmBatchDelete(false);
    if (allFilteredSelected) {
      const visibleSet = new Set(filteredMods.map((m) => m.file_name));
      setSelectedModFiles((prev) => prev.filter((f) => !visibleSet.has(f)));
    } else {
      const merged = new Set([
        ...selectedModFiles,
        ...filteredMods.map((m) => m.file_name),
      ]);
      setSelectedModFiles(Array.from(merged));
    }
  };

  const handleCheckModUpdates = async () => {
    if (!selectedInstance) return;
    setCheckingModUpdates(true);
    setActionMsg(null);
    try {
      const updated = await tauriClient.checkInstanceUpdates(selectedInstance.id);
      setMods(updated);
      const targetSet =
        selectedModFiles.length > 0 ? new Set(selectedModFiles) : null;
      const count = updated.filter(
        (m) => m.update_available && (!targetSet || targetSet.has(m.file_name)),
      ).length;
      setActionMsg({
        type: 'ok',
        text:
          count > 0
            ? language === 'vi'
              ? `Phát hiện ${count} mod có bản cập nhật mới.`
              : `${count} mod update(s) available.`
            : language === 'vi'
              ? 'Toàn bộ mod đang ở phiên bản mới nhất.'
              : 'All installed mods are up to date.',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCheckingModUpdates(false);
    }
  };

  const runModUpdates = async (targetFiles: string[]) => {
    if (!selectedInstance || targetFiles.length === 0) return;
    setUpdatingMods(true);
    setActionMsg(null);
    try {
      const beforeByFile = new Map(mods.map((m) => [m.file_name, m.sha1]));
      const updated = await tauriClient.updateInstanceMods(
        selectedInstance.id,
        targetFiles,
      );
      setMods(updated);
      setSelectedModFiles([]);
      const changedCount = updated.reduce((acc, m) => {
        const prevSha = beforeByFile.get(m.file_name);
        return !prevSha || prevSha !== m.sha1 ? acc + 1 : acc;
      }, 0);
      const removedOrRenamed = Array.from(beforeByFile.keys()).filter(
        (fn) => !updated.some((u) => u.file_name === fn),
      ).length;
      const effectiveUpdated = Math.max(changedCount, removedOrRenamed);

      setActionMsg({
        type: 'ok',
        text:
          effectiveUpdated > 0
            ? language === 'vi'
              ? `Đã cập nhật ${effectiveUpdated} mod lên phiên bản mới nhất!`
              : `Updated ${effectiveUpdated} mod(s) to latest versions!`
            : language === 'vi'
              ? 'Không có mod nào được nâng cấp (mod đã mới nhất hoặc chưa có bản Modrinth tương thích).'
              : 'No mods were upgraded (mods may already be current or lack compatible Modrinth builds).',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setUpdatingMods(false);
    }
  };

  const handleBulkUpdateMods = async () => {
    if (!selectedInstance) return;
    const outdatedSelected =
      selectedModFiles.length > 0
        ? mods
            .filter(
              (m) => m.update_available && selectedModFiles.includes(m.file_name),
            )
            .map((m) => m.file_name)
        : filteredMods.filter((m) => m.update_available).map((m) => m.file_name);

    const targetFiles =
      outdatedSelected.length > 0 ? outdatedSelected : selectedModFiles;

    if (targetFiles.length === 0) {
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? 'Không có mod nào cần cập nhật trong danh sách đã chọn.'
            : 'No outdated mods found in the current selection.',
      });
      return;
    }

    await runModUpdates(targetFiles);
  };

  const handleBulkSetModsEnabled = async (enabled: boolean) => {
    if (!selectedInstance) return;
    const targets =
      selectedModFiles.length > 0
        ? selectedModFiles
        : filteredMods.map((m) => m.file_name);
    if (targets.length === 0) return;
    setActionMsg(null);
    try {
      const updated = await tauriClient.setModFilesEnabled(
        selectedInstance.id,
        targets,
        enabled,
      );
      setMods(updated);
      setSelectedModFiles([]);
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã ${enabled ? 'bật' : 'tắt'} ${targets.length} mod.`
            : `${enabled ? 'Enabled' : 'Disabled'} ${targets.length} mod(s).`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleBulkDeleteMods = async () => {
    if (!selectedInstance || selectedModFiles.length === 0) return;
    setActionMsg(null);
    try {
      const updated = await tauriClient.deleteModFilesBatch(
        selectedInstance.id,
        selectedModFiles,
      );
      const count = selectedModFiles.length;
      setMods(updated);
      setSelectedModFiles([]);
      setConfirmBatchDelete(false);
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã xóa ${count} mod khỏi Instance.`
            : `Deleted ${count} mod(s) from Instance.`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleImportMrpack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedInstance) return;
    setActionMsg(null);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const payload =
            typeof reader.result === 'string' ? reader.result : file.name;
          await tauriClient.importMrpack(selectedInstance.id, payload);
          await loadInspectorData();
          setActionMsg({
            type: 'ok',
            text:
              language === 'vi'
                ? `Đã nhập Modpack "${file.name}" vào ${selectedInstance.name}!`
                : `Imported modpack "${file.name}" into ${selectedInstance.name}!`,
          });
        } catch (err) {
          setActionMsg({
            type: 'err',
            text: err instanceof Error ? err.message : String(err),
          });
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleBackupWorld = async (worldFolder: string) => {
    if (!selectedInstance) return;
    try {
      const zipPath = await tauriClient.backupInstanceWorld(
        selectedInstance.id,
        worldFolder,
      );
      setBackupsList((prev) => ({
        ...prev,
        [worldFolder]: [zipPath, ...(prev[worldFolder] ?? [])],
      }));
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã sao lưu thế giới "${worldFolder}" -> ${zipPath}`
            : `Backed up world "${worldFolder}" -> ${zipPath}`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleRestoreBackupZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedInstance) return;
    if (!worldBackups.some((b) => b.file_name === file.name)) {
      setActionMsg({
        type: 'err',
        text:
          language === 'vi'
            ? `File "${file.name}" chưa nằm trong thư mục backups/ của "${selectedInstance.name}". Hãy chọn khôi phục từ danh sách bản sao lưu bên dưới.`
            : `Archive "${file.name}" is not in "${selectedInstance.name}" backups/. Choose a backup from the list below to restore.`,
      });
      return;
    }
    try {
      await tauriClient.restoreInstanceWorld(selectedInstance.id, file.name);
      await loadInspectorData();
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã khôi phục thế giới từ "${file.name}"!`
            : `Restored world backup from "${file.name}"!`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handlePingServer = async (address: string) => {
    setPingingAddr(address);
    try {
      const result = await tauriClient.pingMcServer(address);
      setServers((prev) =>
        prev.map((s) => (s.address === address ? { ...result, name: s.name } : s)),
      );
    } catch {
      // Keep existing state
    } finally {
      setPingingAddr(null);
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstance) return;
    const addr = newServerAddress.trim();
    if (!addr) return;
    const label = newServerName.trim() || addr;
    setPingingAddr(addr);
    try {
      const pinged = await tauriClient.pingMcServer(addr);
      const next = [
        { ...pinged, name: label, address: addr },
        ...servers.filter((s) => s.address !== addr),
      ];
      setServers(next);
      await tauriClient.saveInstanceServers(selectedInstance.id, next);
      setNewServerName('');
      setNewServerAddress('');
    } finally {
      setPingingAddr(null);
    }
  };

  const handleCopyModsFolder = async () => {
    if (!selectedInstance) return;
    await tauriClient.openInstanceFolder(selectedInstance.id, 'mods');
    setCopiedFolder(true);
    setTimeout(() => setCopiedFolder(false), 1600);
  };

  const handleScanMods = async () => {
    if (!selectedInstance) return;
    const report = await tauriClient.scanInstanceMods(selectedInstance.id);
    setModScanReport(report);
  };

  const handleInstallFpsPreset = async () => {
    if (!selectedInstance) return;
    setInstallingPreset(true);
    setActionMsg(null);
    try {
      const res = await tauriClient.installPerformancePreset(selectedInstance.id);
      await loadInspectorData();
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã cài ${res.length} mod tối ưu FPS cho "${selectedInstance.name}"!`
            : `Installed ${res.length} FPS optimization mods for "${selectedInstance.name}"!`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setInstallingPreset(false);
    }
  };

  const handleScanTranslate = useCallback(
    async (optsOverride?: TranslateInstanceOptions) => {
      if (!selectedInstance) return;
      setScanningTranslate(true);
      try {
        const summary = await tauriClient.scanInstanceTranslatables(
          selectedInstance.id,
          optsOverride ?? translateOptions,
        );
        setTranslateScan(summary);
      } catch (err) {
        setActionMsg({
          type: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setScanningTranslate(false);
      }
    },
    [selectedInstance?.id, translateOptions],
  );

  useEffect(() => {
    setTranslateResult(null);
    setTranslateProgress(null);
  }, [selectedInstance?.id]);

  useEffect(() => {
    if (inspectorTab === 'translate' && selectedInstance) {
      handleScanTranslate();
    }
  }, [
    inspectorTab,
    selectedInstance?.id,
    translateOptions.include_kubejs,
    translateOptions.include_ftb_quests,
    translateOptions.overwrite_existing_vi,
    translateOptions.pack_name,
  ]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    tauriClient
      .listenTranslateProgress((payload) => {
        if (!selectedInstance || payload.instance_id === selectedInstance.id) {
          setTranslateProgress(payload);
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, [selectedInstance?.id]);

  const handleRunTranslate = async () => {
    if (!selectedInstance) return;
    setTranslating(true);
    setTranslateResult(null);
    setTranslateProgress(null);
    setActionMsg(null);
    try {
      const res = await tauriClient.translateInstanceMods(
        selectedInstance.id,
        translateOptions,
      );
      setTranslateResult(res);
      await loadInspectorData();
      await handleScanTranslate();
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã Việt hóa ${res.keys_translated} key (${res.namespaces_written} mod/namespace) vào ${res.pack_file_name}!`
            : `Translated ${res.keys_translated} keys across ${res.namespaces_written} namespaces into ${res.pack_file_name}!`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTranslating(false);
    }
  };

  const handleClearTranslateCache = async () => {
    try {
      const removed = await tauriClient.clearTranslationCache();
      await handleScanTranslate();
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã xóa ${removed} chuỗi khỏi bộ nhớ đệm dịch dùng chung.`
            : `Cleared ${removed} cached strings from shared translation cache.`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const resourceAndShaderItems = useMemo(
    () => [
      ...resourcePacks.map((p) => ({ ...p, packType: 'resourcepacks' as const })),
      ...shaderPacks.map((p) => ({ ...p, packType: 'shaderpacks' as const })),
    ],
    [resourcePacks, shaderPacks],
  );

  const handleDropModpack = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverImport(false);
    const file = e.dataTransfer.files?.[0];
    if (!file || !selectedInstance) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.mrpack') && !lower.endsWith('.zip')) {
      setActionMsg({
        type: 'err',
        text:
          language === 'vi'
            ? 'Chỉ hỗ trợ kéo thả file .mrpack hoặc .zip!'
            : 'Only .mrpack or .zip modpack files are supported!',
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const payload =
          typeof reader.result === 'string' ? reader.result : file.name;
        await tauriClient.importMrpack(selectedInstance.id, payload);
        await loadInspectorData();
        setActionMsg({
          type: 'ok',
          text:
            language === 'vi'
              ? `Đã nhập Modpack "${file.name}" vào ${selectedInstance.name}!`
              : `Imported modpack "${file.name}" into ${selectedInstance.name}!`,
        });
      } catch (err) {
        setActionMsg({
          type: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  useEffect(() => {
    if (!catalogMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (catalogMenuRef.current && !catalogMenuRef.current.contains(e.target as Node)) {
        setCatalogMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [catalogMenuOpen]);

  useEffect(() => {
    let alive = true;
    tauriClient
      .listMcVersions(false)
      .then((list) => {
        if (!alive) return;
        const rels = list
          .filter((v) => v.version_type === 'release')
          .map((v) => v.id);
        setReleaseVersions(rels);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (selectedInstance) {
      setEditName(selectedInstance.name);
      setEditRamMb(selectedInstance.ram_mb);
      setEditJvmPreset(selectedInstance.jvm_preset);
      setEditLoader(selectedInstance.loader);
      setEditLoaderVersion(selectedInstance.loader_version ?? '');
      setEditIconDraft(selectedInstance.icon ?? null);
    }
  }, [selectedInstance?.id, selectedInstance?.name, selectedInstance?.ram_mb, selectedInstance?.jvm_preset, selectedInstance?.loader, selectedInstance?.loader_version, selectedInstance?.icon]);

  const handleInstallCatalogEra = async (era: CatalogVersionEntry, chosenVersion?: string) => {
    const targetVersion = chosenVersion || eraVersionSelection[era.id] || era.mcVersion;
    setInstallingCatalogId(era.id);
    try {
      const created = await createInstance({
        name: `Vanilla ${targetVersion}`,
        mc_version: targetVersion,
        loader: 'Vanilla',
        ram_mb: era.recommendedRamMb,
        jvm_preset: 'Standard',
      });
      setEraVersionSelection((prev) => ({ ...prev, [era.id]: targetVersion }));
      selectInstance(created.id);
      setSelectedCatalogEra(null);
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã tạo hồ sơ "${created.name}" (${created.mc_version} Vanilla)!`
            : `Created profile "${created.name}" (${created.mc_version} Vanilla)!`,
      });
    } catch (err) {
      setActionMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setInstallingCatalogId(null);
    }
  };

  return (
    <div
      className="relative flex h-full min-h-0 flex-col gap-3 overflow-hidden"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOverImport) setDragOverImport(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverImport(false);
      }}
      onDrop={handleDropModpack}
    >
      {dragOverImport && (
        <div
          className="pointer-events-none fixed inset-6 z-50 flex flex-col items-center justify-center gap-2 border-2 border-dashed"
          style={{
            background: 'rgba(10, 14, 24, 0.85)',
            borderColor: 'var(--ui-accent)',
            borderRadius: 'var(--ui-radius-card)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <Upload className="h-10 w-10" style={{ color: 'var(--ui-accent)' }} />
          <div className="font-display text-base font-bold">
            {language === 'vi'
              ? 'Thả file .mrpack / .zip để nhập vào Instance đang chọn'
              : 'Drop .mrpack / .zip to import into the active Instance'}
          </div>
        </div>
      )}
      {/* SINGLE CLEAN LUNAR-STYLE TOOLBAR (hidden in Full Instance Detail Menu) */}
      {!instanceSettingsOpen && (
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {/* 3-Mode Catalog Switcher: Aetherium | Các gói mod | Vanilla */}
        <div ref={catalogMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setCatalogMenuOpen((v) => !v)}
            className="inline-flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-bold transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{
              background: 'var(--ui-bg-surface)',
              border: '1px solid var(--ui-border-strong)',
              color: 'var(--ui-text-primary)',
            }}
          >
            {catalogMode === 'aetherium' ? (
              <AetheriumIcon name="launchpad" className="h-4 w-4" />
            ) : catalogMode === 'modpacks' ? (
              <LayoutGrid className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            ) : (
              <AetheriumIcon name="loader-vanilla" className="h-4 w-4" />
            )}
            <span>
              {catalogMode === 'aetherium'
                ? 'Aetherium'
                : catalogMode === 'modpacks'
                  ? language === 'vi'
                    ? 'Các gói mod'
                    : 'Modpacks'
                  : 'Vanilla'}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 opacity-70 transition-transform ${catalogMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          {catalogMenuOpen && (
            <div
              className="ui-popover-enter absolute left-0 top-[calc(100%+6px)] z-50 w-52 rounded-xl p-1.5 flex flex-col gap-0.5"
              style={{
                background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
                border: '1px solid var(--ui-border-strong)',
                boxShadow: 'var(--ui-shadow-card)',
              }}
            >
              {(
                [
                  { id: 'aetherium' as InstanceCatalogMode, label: 'Aetherium', sub: language === 'vi' ? `${AETHERIUM_MODPACKS.length} gói chính chủ` : `${AETHERIUM_MODPACKS.length} Official Packs`, icon: <AetheriumIcon name="launchpad" className="h-4 w-4" /> },
                  { id: 'modpacks' as InstanceCatalogMode, label: language === 'vi' ? 'Các gói mod' : 'Modpacks', sub: language === 'vi' ? 'Các gói mod đã cài' : 'Installed modpacks', icon: <LayoutGrid className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} /> },
                  { id: 'vanilla' as InstanceCatalogMode, label: 'Vanilla', sub: language === 'vi' ? 'Nguyên bản Mojang' : 'Pure Mojang', icon: <AetheriumIcon name="loader-vanilla" className="h-4 w-4" /> },
                ]
              ).map((opt) => {
                const active = catalogMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setCatalogMode(opt.id);
                      setSelectedCatalogEra(null);
                      setSelectedAetheriumPack(null);
                      setCatalogMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--ui-bg-hover)]"
                    style={{
                      background: active ? 'var(--ui-bg-elevated)' : 'transparent',
                      color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                    }}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {opt.icon}
                      <span className="min-w-0">
                        <span className="block text-xs font-bold leading-tight">{opt.label}</span>
                        <span className="block text-[10px] leading-tight mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>
                          {opt.sub}
                        </span>
                      </span>
                    </span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-success)' }} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 min-w-[160px]">
          <QuestSearchInput
            value={filterQuery}
            onChange={setFilterQuery}
            placeholder={
              catalogMode === 'modpacks'
                ? language === 'vi'
                  ? 'Tìm gói mod đã cài...'
                  : 'Search installed modpacks...'
                : catalogMode === 'vanilla'
                  ? language === 'vi'
                    ? 'Tìm phiên bản Vanilla (1.21.x, 1.8.x)...'
                    : 'Search Vanilla versions (1.21.x, 1.8.x)...'
                  : language === 'vi'
                    ? 'Tìm Aetherium Modpacks...'
                    : 'Search Aetherium Modpacks...'
            }
            shortcutHint=""
          />
        </div>

        <div className="w-[152px] shrink-0">
          <UiverseSelect
            ariaLabel={language === 'vi' ? 'Sắp xếp' : 'Sort'}
            value={sortBy}
            onChange={(val) => setSortBy(val as 'recent' | 'playtime' | 'name' | 'version')}
            options={[
              { value: 'recent', label: language === 'vi' ? 'Chơi gần đây' : 'Recently Played' },
              { value: 'playtime', label: language === 'vi' ? 'Thời gian chơi' : 'Playtime' },
              { value: 'name', label: language === 'vi' ? 'Tên A–Z' : 'Name A–Z' },
              { value: 'version', label: language === 'vi' ? 'Phiên bản MC' : 'MC Version' },
            ]}
            className="w-full"
          />
        </div>

        <TactileButton
          variant="primary"
          size="md"
          onClick={() => setCreateOpen(true)}
          icon={<Plus className="h-4 w-4" />}
        >
          {language === 'vi' ? 'Hồ sơ mới' : 'New Profile'}
        </TactileButton>
      </div>
      )}

      {actionMsg && (
        <div
          className="flex items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-xs font-medium"
          style={{
            background: actionMsg.type === 'err' ? 'rgba(239,68,68,0.12)' : 'rgba(16,185,129,0.12)',
            border: `1px solid ${actionMsg.type === 'err' ? 'rgba(239,68,68,0.35)' : 'rgba(16,185,129,0.35)'}`,
            color: actionMsg.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
          }}
        >
          <span>{actionMsg.text}</span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* MAIN 2-COLUMN LUNAR LAYOUT: POSTER GRID / FULL DETAIL MENU + DOCKED RIGHT INSPECTOR */}
      <div className="flex flex-1 min-h-0 flex-col lg:flex-row gap-4 overflow-hidden">
        {/* Left: Visual Poster Cover Cards Grid (hidden when Full Instance Settings Menu is open) */}
        <div className={instanceSettingsOpen ? 'hidden' : 'flex-1 min-w-0 min-h-0 h-full overflow-y-auto pr-1'}>
          {(() => {
            if (catalogMode === 'aetherium') {
              const q = filterQuery.trim().toLowerCase();
              const visiblePacks = AETHERIUM_MODPACKS.filter(
                (p) =>
                  !q ||
                  p.name.toLowerCase().includes(q) ||
                  p.serverName.toLowerCase().includes(q) ||
                  p.tags.some((t) => t.toLowerCase().includes(q)) ||
                  p.mcVersion.toLowerCase().includes(q),
              );

              if (visiblePacks.length === 0) {
                return (
                  <div
                    className="rounded-2xl py-16 px-6 text-center text-sm"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: '1px solid var(--ui-border-color)',
                      color: 'var(--ui-text-muted)',
                    }}
                  >
                    {language === 'vi'
                      ? 'Không tìm thấy Aetherium Modpack phù hợp.'
                      : 'No matching Aetherium Modpacks found.'}
                  </div>
                );
              }

              return (
                <div className="grid gap-4 p-1.5 grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {visiblePacks.map((pack) => {
                    const installed = instances.find(
                      (i) =>
                        i.id === pack.id ||
                        i.name.trim().toLowerCase() === pack.name.trim().toLowerCase(),
                    );
                    const visual = getPosterVisual(pack.mcVersion, pack.loader);
                    const isInstallingThis = installingAetherium?.id === pack.id;
                    const isRunningThis = Boolean(
                      installed && runningPid !== null && selectedInstance?.id === installed.id,
                    );
                    const isSelected = selectedAetheriumPack
                      ? selectedAetheriumPack.id === pack.id
                      : Boolean(
                          installed && !selectedCatalogEra && installed.id === selectedInstance?.id,
                        );
                    const iconSrc =
                      installed?.icon && !brokenIconIds[installed.id]
                        ? tauriClient.resolveMediaSrc(installed.icon)
                        : pack.iconUrl;

                    return (
                      <div
                        key={pack.id}
                        data-context-instance-id={installed?.id}
                        onDoubleClick={() => {
                          if (!installed) return;
                          selectInstance(installed.id);
                          setSelectedCatalogEra(null);
                          setSelectedAetheriumPack(null);
                          setInstanceSettingsOpen(true);
                        }}
                        className="group flex flex-col min-w-0 rounded-2xl overflow-hidden transition-all duration-200"
                        style={{
                          background: 'var(--ui-bg-surface)',
                          border: isSelected
                            ? installed
                              ? '2px solid var(--ui-success)'
                              : '2px solid var(--ui-accent)'
                            : '1px solid var(--ui-border-color)',
                          boxShadow: isSelected
                            ? activeKit === 'aether-pearl'
                              ? '0 4px 16px rgba(22, 163, 74, 0.18)'
                              : '0 8px 22px rgba(0, 0, 0, 0.42)'
                            : 'var(--ui-shadow-card)',
                        }}
                      >
                        <InstancePosterCover
                          iconSrc={iconSrc}
                          fallbackBannerUrl={findVanillaEraForVersion(pack.mcVersion)?.bannerUrl}
                          name={pack.name}
                          mcVersion={pack.mcVersion}
                          loader={pack.loader}
                          ramMb={pack.ramMb}
                          visual={visual}
                          isLight={activeKit === 'aether-pearl'}
                          onSelect={() => {
                            setSelectedCatalogEra(null);
                            if (installed) {
                              setSelectedAetheriumPack(null);
                              selectInstance(installed.id);
                            } else {
                              setSelectedAetheriumPack(pack);
                            }
                          }}
                          onIconError={() => {
                            if (installed) {
                              setBrokenIconIds((prev) => ({ ...prev, [installed.id]: true }));
                            }
                          }}
                        />

                        <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCatalogEra(null);
                              if (installed) {
                                setSelectedAetheriumPack(null);
                                selectInstance(installed.id);
                              } else {
                                setSelectedAetheriumPack(pack);
                              }
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div
                              className="text-[13px] font-bold leading-tight truncate"
                              style={{
                                color: isSelected
                                  ? 'var(--ui-text-primary)'
                                  : 'var(--ui-text-secondary)',
                              }}
                            >
                              {pack.name}
                            </div>
                            <div
                              className="text-[11px] leading-tight mt-0.5 truncate"
                              style={{ color: 'var(--ui-text-muted)' }}
                            >
                              {isInstallingThis
                                ? language === 'vi'
                                  ? `Đang tải ${installingAetherium.done}/${installingAetherium.total}...`
                                  : `Downloading ${installingAetherium.done}/${installingAetherium.total}...`
                                : installed
                                  ? formatPlayTime(installed.play_time_seconds)
                                  : language === 'vi'
                                    ? `Chưa tải về • ${pack.mods.length} mods`
                                    : `Not downloaded • ${pack.mods.length} mods`}
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={
                              isInstallingThis ||
                              (Boolean(installingAetherium) && !isInstallingThis) ||
                              (Boolean(installed) && !activeAccount && !isRunningThis)
                            }
                            onClick={() => {
                              if (isRunningThis) {
                                stopRunningInstance();
                                return;
                              }
                              if (installed) {
                                setSelectedCatalogEra(null);
                                setSelectedAetheriumPack(null);
                                selectInstance(installed.id);
                                launchInstance(installed.id);
                              } else {
                                void handleInstallAetheriumPack(pack, false);
                              }
                            }}
                            aria-label={
                              isRunningThis
                                ? `Stop ${pack.name}`
                                : installed
                                  ? `Play ${pack.name}`
                                  : `Download ${pack.name}`
                            }
                            title={
                              isRunningThis
                                ? 'Stop'
                                : installed
                                  ? 'Play'
                                  : language === 'vi'
                                    ? 'Tải về'
                                    : 'Download'
                            }
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all disabled:opacity-35 hover:scale-105"
                            style={
                              isRunningThis
                                ? {
                                    background: 'rgba(239,68,68,0.16)',
                                    color: 'var(--ui-danger)',
                                    border: '1px solid rgba(239,68,68,0.35)',
                                  }
                                : {
                                    background: 'var(--ui-install-bg)',
                                    color: 'var(--ui-install-text)',
                                    border: '1px solid var(--ui-install-border)',
                                  }
                            }
                          >
                            {isInstallingThis ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : isRunningThis ? (
                              <AetheriumIcon name="stop" tone="cta" className="h-3 w-3" />
                            ) : installed ? (
                              <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                            ) : (
                              <AetheriumIcon name="download" tone="cta" className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            const q = filterQuery.trim().toLowerCase();
            if (catalogMode === 'modpacks') {
              const installedModpacks = filteredInstances.filter((i) => i.loader !== 'Vanilla');
              if (installedModpacks.length === 0) {
                return (
                  <div
                    className="rounded-2xl py-20 px-6 text-center flex flex-col items-center gap-3"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    <AetheriumIcon name="mods" className="h-10 w-10" />
                    <p className="text-sm font-semibold" style={{ color: 'var(--ui-text-primary)' }}>
                      {language === 'vi'
                        ? 'Chưa có gói mod nào được cài đặt.'
                        : 'No modpacks installed yet.'}
                    </p>
                    <p className="text-xs max-w-sm" style={{ color: 'var(--ui-text-secondary)' }}>
                      {language === 'vi'
                        ? 'Cài đặt từ kho Modrinth / CurseForge hoặc tạo hồ sơ Fabric, Forge, NeoForge mới.'
                        : 'Install from Modrinth / CurseForge or create a new Fabric, Forge, or NeoForge profile.'}
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                      <TactileButton
                        variant="primary"
                        size="sm"
                        onClick={() => setActiveTab('content')}
                      >
                        {language === 'vi' ? 'Khám phá Modpack' : 'Browse Modpacks'}
                      </TactileButton>
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        icon={<Plus className="h-3.5 w-3.5" />}
                        onClick={() => setCreateOpen(true)}
                      >
                        {language === 'vi' ? 'Tạo hồ sơ mới' : 'Create Profile'}
                      </TactileButton>
                    </div>
                  </div>
                );
              }

              return (
                <div className="grid gap-4 p-1.5 grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                  {installedModpacks.map((inst) => {
                    const isSelected = !selectedCatalogEra && inst.id === selectedInstance?.id;
                    const visual = getPosterVisual(inst.mc_version, inst.loader);
                    const isRunningThis = runningPid !== null && isSelected;
                    const iconSrc =
                      inst.icon && !brokenIconIds[inst.id]
                        ? tauriClient.resolveMediaSrc(inst.icon)
                        : null;
                    return (
                      <div
                        key={inst.id}
                        data-context-instance-id={inst.id}
                        onDoubleClick={() => {
                          selectInstance(inst.id);
                          setSelectedCatalogEra(null);
                          setInstanceSettingsOpen(true);
                        }}
                        className="group flex flex-col min-w-0 rounded-2xl overflow-hidden transition-all duration-200"
                        style={{
                          background: 'var(--ui-bg-surface)',
                          border: isSelected
                            ? '2px solid var(--ui-success)'
                            : '1px solid var(--ui-border-color)',
                          boxShadow: isSelected
                            ? activeKit === 'aether-pearl'
                              ? '0 4px 16px rgba(22, 163, 74, 0.18)'
                              : '0 8px 22px rgba(0, 0, 0, 0.42)'
                            : 'var(--ui-shadow-card)',
                        }}
                      >
                        <InstancePosterCover
                          iconSrc={iconSrc}
                          fallbackBannerUrl={findVanillaEraForVersion(inst.mc_version)?.bannerUrl}
                          name={inst.name}
                          mcVersion={inst.mc_version}
                          loader={inst.loader}
                          ramMb={inst.ram_mb}
                          visual={visual}
                          isLight={activeKit === 'aether-pearl'}
                          onSelect={() => {
                            selectInstance(inst.id);
                            setSelectedCatalogEra(null);
                          }}
                          onIconError={() =>
                            setBrokenIconIds((m) => ({ ...m, [inst.id]: true }))
                          }
                        />

                        <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              selectInstance(inst.id);
                              setSelectedCatalogEra(null);
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div
                              className="text-[13px] font-bold leading-tight truncate"
                              style={{
                                color: isSelected
                                  ? 'var(--ui-text-primary)'
                                  : 'var(--ui-text-secondary)',
                              }}
                            >
                              {inst.name}
                            </div>
                            <div
                              className="text-[11px] leading-tight mt-0.5 truncate"
                              style={{ color: 'var(--ui-text-muted)' }}
                            >
                              {formatPlayTime(inst.play_time_seconds)}
                            </div>
                          </button>

                          <button
                            type="button"
                            disabled={!activeAccount && !isRunningThis}
                            onClick={() => {
                              if (isRunningThis) {
                                stopRunningInstance();
                                return;
                              }
                              selectInstance(inst.id);
                              launchInstance(inst.id);
                            }}
                            aria-label={isRunningThis ? `Stop ${inst.name}` : `Play ${inst.name}`}
                            title={isRunningThis ? 'Stop' : 'Play'}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all disabled:opacity-35 hover:scale-105"
                            style={
                              isRunningThis
                                ? {
                                    background: 'rgba(239,68,68,0.16)',
                                    color: 'var(--ui-danger)',
                                    border: '1px solid rgba(239,68,68,0.35)',
                                  }
                                : {
                                    background: 'var(--ui-install-bg)',
                                    color: 'var(--ui-install-text)',
                                    border: '1px solid var(--ui-install-border)',
                                  }
                            }
                          >
                            {isRunningThis ? (
                              <AetheriumIcon name="stop" tone="cta" className="h-3 w-3" />
                            ) : (
                              <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            // catalogMode === 'vanilla'
            const vanillaInstances = filteredInstances.filter((i) => i.loader === 'Vanilla');
            const eraCatalog = VANILLA_ERAS.filter((era) => {
              if (!q) return true;
              const vers = getVersionsForEra(era, releaseVersions);
              return (
                era.title.toLowerCase().includes(q) ||
                era.branchLabel.toLowerCase().includes(q) ||
                era.era.toLowerCase().includes(q) ||
                vers.some((v) => v.toLowerCase().includes(q))
              );
            });
            const extraVanillaInstances = vanillaInstances.filter(
              (inst) => !findVanillaEraForVersion(inst.mc_version),
            );
            const hasAny = eraCatalog.length > 0 || extraVanillaInstances.length > 0;

            return hasAny ? (
              <div className="grid gap-4 p-1.5 grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {eraCatalog.map((era) => {
                  const branchVersions = getVersionsForEra(era, releaseVersions);
                  const installedInBranch = vanillaInstances.filter((i) =>
                    matchesEraBranch(i.mc_version, era.branchPrefix),
                  );
                  const activeSubVersion =
                    eraVersionSelection[era.id] ??
                    installedInBranch[0]?.mc_version ??
                    branchVersions[0] ??
                    era.mcVersion;
                  const matchedInst =
                    vanillaInstances.find((i) => i.mc_version === activeSubVersion) ?? null;
                  const isRunningThis =
                    matchedInst !== null &&
                    runningPid !== null &&
                    selectedInstance?.id === matchedInst.id;
                  const isSel = selectedCatalogEra
                    ? selectedCatalogEra.id === era.id
                    : matchedInst !== null && selectedInstance?.id === matchedInst.id;

                  return (
                    <div
                      key={era.id}
                      onDoubleClick={() => {
                        if (matchedInst) {
                          selectInstance(matchedInst.id);
                          setSelectedCatalogEra(null);
                          setInstanceSettingsOpen(true);
                        }
                      }}
                      className="group flex flex-col min-w-0 rounded-2xl overflow-hidden transition-all duration-200"
                      style={{
                        background: 'var(--ui-bg-surface)',
                        border: isSel
                          ? matchedInst
                            ? '2px solid var(--ui-success)'
                            : '2px solid var(--ui-accent)'
                          : '1px solid var(--ui-border-color)',
                        boxShadow: 'var(--ui-shadow-card)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCatalogEra(era);
                          if (matchedInst) {
                            selectInstance(matchedInst.id);
                          }
                        }}
                        className="relative aspect-[3/4] w-full overflow-hidden text-left p-3 flex flex-col justify-between border-b"
                        style={{ background: era.gradient, borderColor: 'var(--ui-border-color)' }}
                      >
                        <img
                          src={era.bannerUrl}
                          alt={era.title}
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          loading="lazy"
                        />
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-black/25"
                        />

                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold bg-black/55 text-white backdrop-blur-sm border border-white/15">
                            <AetheriumIcon name="loader-vanilla" className="h-3 w-3" />
                            <span>Vanilla</span>
                          </span>
                          {installedInBranch.length > 0 && (
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold backdrop-blur-sm"
                              style={{
                                background: 'rgba(16, 185, 129, 0.85)',
                                color: '#FFFFFF',
                              }}
                            >
                              {language === 'vi' ? 'Đã cài' : 'Installed'}
                            </span>
                          )}
                        </div>

                        <div className="relative z-10 flex flex-col gap-0.5">
                          <span className="font-mono-tech text-[11px] font-extrabold text-white drop-shadow">
                            {era.branchLabel}
                          </span>
                          <span className="text-[9px] font-bold tracking-[0.14em] text-white/80 uppercase drop-shadow truncate">
                            {era.era}
                          </span>
                        </div>
                      </button>

                      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCatalogEra(era);
                            if (matchedInst) {
                              selectInstance(matchedInst.id);
                            }
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="text-[13px] font-bold leading-tight truncate" style={{ color: 'var(--ui-text-primary)' }}>
                            {era.title}
                          </div>
                          <div className="text-[11px] leading-tight mt-0.5 truncate" style={{ color: 'var(--ui-text-muted)' }}>
                            {matchedInst
                              ? `${activeSubVersion} • ${formatPlayTime(matchedInst.play_time_seconds)}`
                              : `${activeSubVersion} • ${language === 'vi' ? 'Chưa cài đặt' : 'Available'}`}
                          </div>
                        </button>

                        {matchedInst ? (
                          <button
                            type="button"
                            disabled={!activeAccount && !isRunningThis}
                            onClick={() => {
                              if (isRunningThis) {
                                stopRunningInstance();
                                return;
                              }
                              selectInstance(matchedInst.id);
                              launchInstance(matchedInst.id);
                            }}
                            aria-label={isRunningThis ? `Stop ${matchedInst.name}` : `Play ${matchedInst.name}`}
                            title={isRunningThis ? 'Stop' : 'Play'}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all disabled:opacity-35 hover:scale-105"
                            style={
                              isRunningThis
                                ? {
                                    background: 'rgba(239,68,68,0.16)',
                                    color: 'var(--ui-danger)',
                                    border: '1px solid rgba(239,68,68,0.35)',
                                  }
                                : {
                                    background: 'var(--ui-install-bg)',
                                    color: 'var(--ui-install-text)',
                                    border: '1px solid var(--ui-install-border)',
                                  }
                            }
                          >
                            {isRunningThis ? (
                              <AetheriumIcon name="stop" tone="cta" className="h-3 w-3" />
                            ) : (
                              <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                            )}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={installingCatalogId === era.id}
                            onClick={() => handleInstallCatalogEra(era, activeSubVersion)}
                            title={language === 'vi' ? `Tạo & cài Vanilla ${activeSubVersion}` : `Create & install Vanilla ${activeSubVersion}`}
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all hover:scale-105 disabled:opacity-40"
                            style={{
                              background: 'var(--ui-accent-soft)',
                              color: 'var(--ui-accent)',
                              border: '1px solid var(--ui-accent)',
                            }}
                          >
                            <AetheriumIcon name="download" className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                {extraVanillaInstances.map((inst) => {
                  const isSelected = !selectedCatalogEra && inst.id === selectedInstance?.id;
                  const visual = getPosterVisual(inst.mc_version, inst.loader);
                  const isRunningThis = runningPid !== null && isSelected;
                  const iconSrc =
                    inst.icon && !brokenIconIds[inst.id]
                      ? tauriClient.resolveMediaSrc(inst.icon)
                      : null;
                  return (
                    <div
                      key={inst.id}
                      data-context-instance-id={inst.id}
                      onDoubleClick={() => {
                        selectInstance(inst.id);
                        setSelectedCatalogEra(null);
                        setInstanceSettingsOpen(true);
                      }}
                      className="group flex flex-col min-w-0 rounded-2xl overflow-hidden transition-all duration-200"
                      style={{
                        background: 'var(--ui-bg-surface)',
                        border: isSelected
                          ? '2px solid var(--ui-success)'
                          : '1px solid var(--ui-border-color)',
                        boxShadow: 'var(--ui-shadow-card)',
                      }}
                    >
                      <InstancePosterCover
                        iconSrc={iconSrc}
                        name={inst.name}
                        mcVersion={inst.mc_version}
                        loader={inst.loader}
                        ramMb={inst.ram_mb}
                        visual={visual}
                        isLight={activeKit === 'aether-pearl'}
                        onSelect={() => {
                          selectInstance(inst.id);
                          setSelectedCatalogEra(null);
                        }}
                        onIconError={() =>
                          setBrokenIconIds((m) => ({ ...m, [inst.id]: true }))
                        }
                      />
                      <div className="flex items-center justify-between gap-2.5 px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            selectInstance(inst.id);
                            setSelectedCatalogEra(null);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="text-[13px] font-bold leading-tight truncate" style={{ color: 'var(--ui-text-primary)' }}>
                            {inst.name}
                          </div>
                          <div className="text-[11px] leading-tight mt-0.5 truncate" style={{ color: 'var(--ui-text-muted)' }}>
                            {formatPlayTime(inst.play_time_seconds)}
                          </div>
                        </button>
                        <button
                          type="button"
                          disabled={!activeAccount && !isRunningThis}
                          onClick={() => {
                            if (isRunningThis) {
                              stopRunningInstance();
                              return;
                            }
                            selectInstance(inst.id);
                            launchInstance(inst.id);
                          }}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all disabled:opacity-35 hover:scale-105"
                          style={
                            isRunningThis
                              ? {
                                  background: 'rgba(239,68,68,0.16)',
                                  color: 'var(--ui-danger)',
                                  border: '1px solid rgba(239,68,68,0.35)',
                                }
                              : {
                                  background: 'var(--ui-install-bg)',
                                  color: 'var(--ui-install-text)',
                                  border: '1px solid var(--ui-install-border)',
                                }
                          }
                        >
                          {isRunningThis ? (
                            <AetheriumIcon name="stop" tone="cta" className="h-3 w-3" />
                          ) : (
                            <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div
                className="rounded-2xl py-20 px-6 text-center flex flex-col items-center gap-3"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <AetheriumIcon name="instances" className="h-10 w-10" />
                <p className="text-sm font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
                  {language === 'vi'
                    ? 'Không tìm thấy phiên bản Vanilla khớp bộ lọc.'
                    : 'No Vanilla versions match your filter.'}
                </p>
                <TactileButton
                  variant="primary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" />}
                  onClick={() => setCreateOpen(true)}
                >
                  {language === 'vi' ? 'Tạo hồ sơ mới' : 'Create Profile'}
                </TactileButton>
              </div>
            );
          })()}
        </div>

        {/* Left-expanded Full Instance Settings Menu / Right Docked Inspector */}
        <aside
          className={
            instanceSettingsOpen
              ? 'flex flex-1 min-w-0 min-h-0 flex-col lg:flex-row gap-4 overflow-hidden'
              : 'w-full h-full min-h-0 shrink-0 rounded-2xl overflow-hidden flex flex-col lg:w-[340px] xl:w-[376px]'
          }
          style={
            instanceSettingsOpen
              ? undefined
              : {
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                  boxShadow: 'var(--ui-shadow-card)',
                }
          }
        >
          {(selectedInstance || selectedCatalogEra || selectedAetheriumPack) ? (() => {
            const selVisual = selectedInstance
              ? getPosterVisual(selectedInstance.mc_version, selectedInstance.loader)
              : selectedCatalogEra
                ? {
                    era: selectedCatalogEra.era,
                    gradient: selectedCatalogEra.gradient,
                    glow: selectedCatalogEra.glow,
                    loaderColor: '#4ADE80',
                    loaderBg: 'rgba(16, 185, 129, 0.2)',
                  }
                : getPosterVisual(selectedAetheriumPack!.mcVersion, selectedAetheriumPack!.loader);
            const isRunningSelected = runningPid !== null && selectedInstance !== null;
            const selIconSrc =
              selectedInstance && selectedInstance.icon && !brokenIconIds[selectedInstance.id]
                ? tauriClient.resolveMediaSrc(selectedInstance.icon)
                : null;
            return (
            <>
              {/* FULL INSTANCE DETAIL WORKSPACE (shown only when Gear is opened and instance exists) */}
              {selectedInstance && (
              <div
                className={
                  instanceSettingsOpen
                    ? 'flex-1 min-w-0 min-h-0 h-full rounded-2xl overflow-hidden flex flex-col'
                    : 'hidden'
                }
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                  boxShadow: 'var(--ui-shadow-card)',
                }}
              >
                {/* Lunar-style Top Header: Instance Title + Horizontal Pill Tabs */}
                <div
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b shrink-0"
                  style={{ borderColor: 'var(--ui-border-color)' }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {selIconSrc ? (
                      <img
                        src={selIconSrc}
                        alt={selectedInstance.name}
                        className="h-7 w-7 rounded-lg object-cover shrink-0"
                      />
                    ) : (
                      <AetheriumIcon name={getLoaderIconName(selectedInstance.loader)} className="h-6 w-6 shrink-0" />
                    )}
                    <h2 className="font-display text-base font-extrabold uppercase tracking-wide truncate" style={{ color: 'var(--ui-text-primary)' }}>
                      {selectedInstance.name}
                    </h2>
                  </div>

                  <nav className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
                    {(
                      [
                        { id: 'mods', label: 'Content', icon: <AetheriumIcon name="folder" className="h-3.5 w-3.5" /> },
                        { id: 'worlds', label: 'Worlds', icon: <Globe className="h-3.5 w-3.5" /> },
                        { id: 'packs', label: 'Packs', icon: <Sparkles className="h-3.5 w-3.5" /> },
                        { id: 'servers', label: language === 'vi' ? 'Máy chủ' : 'Servers', icon: <AetheriumIcon name="servers" className="h-3.5 w-3.5" /> },
                        { id: 'options', label: 'Options', icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
                        { id: 'screenshots', label: language === 'vi' ? 'Thư viện' : 'Gallery', icon: <AetheriumIcon name="screenshots" className="h-3.5 w-3.5" /> },
                        { id: 'translate', label: language === 'vi' ? 'Dịch VI' : 'Translate', icon: <Languages className="h-3.5 w-3.5" /> },
                        { id: 'share', label: 'Share', icon: <Share2 className="h-3.5 w-3.5" /> },
                        { id: 'settings', label: language === 'vi' ? 'Cài đặt' : 'Settings', icon: <AetheriumIcon name="settings" className="h-3.5 w-3.5" /> },
                      ] as Array<{ id: InspectorTab; label: string; icon: React.ReactNode }>
                    ).map((tab) => {
                      const active = inspectorTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setInspectorTab(tab.id)}
                          className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                          style={{
                            background: active ? 'var(--ui-bg-hover)' : 'transparent',
                            color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                            border: active ? '1px solid var(--ui-border-strong)' : '1px solid transparent',
                          }}
                        >
                          {tab.icon}
                          <span>{tab.label}</span>
                        </button>
                      );
                    })}
                  </nav>
                </div>

                {/* Spacious Scrollable Tab Body */}
                <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-3">

              {/* SUB-TAB 1: MODS */}
              {inspectorTab === 'mods' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <TactileButton
                        variant="primary"
                        size="sm"
                        onClick={() => setActiveTab('content')}
                        icon={<AetheriumIcon name="mods" className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? 'Tìm & Cài Mod' : 'Browse Mods'}
                      </TactileButton>

                      <TactileButton
                        variant="secondary"
                        size="sm"
                        loading={checkingModUpdates}
                        onClick={handleCheckModUpdates}
                        icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
                      >
                        {translate(language, 'instances.checkUpdates')}
                      </TactileButton>

                      <input
                        ref={mrpackInputRef}
                        type="file"
                        accept=".mrpack,.zip"
                        onChange={handleImportMrpack}
                        className="hidden"
                      />
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={() => mrpackInputRef.current?.click()}
                        icon={<Upload className="h-3.5 w-3.5" />}
                      >
                        {translate(language, 'instances.importMrpack')}
                      </TactileButton>

                      <TactileButton
                        variant="primary"
                        size="sm"
                        loading={installingPreset}
                        onClick={handleInstallFpsPreset}
                        icon={<Zap className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? '1-Click Tối ưu FPS' : '1-Click FPS Preset'}
                      </TactileButton>

                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={handleScanMods}
                        icon={<AetheriumIcon name="alert" className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? 'Quét Xung đột' : 'Scan Conflicts'}
                      </TactileButton>

                      <TactileButton
                        variant="ghost"
                        size="sm"
                        onClick={handleCopyModsFolder}
                        icon={
                          copiedFolder ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <AetheriumIcon name="folder" className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {language === 'vi' ? 'Mở Thư mục Mods' : 'Open Mods Folder'}
                      </TactileButton>
                    </div>
                  </div>

                  {modScanReport && (
                    <div
                      className="ui-panel p-3 flex flex-col gap-2"
                      style={{
                        borderRadius: 'var(--ui-radius-control)',
                        borderColor:
                          modScanReport.issues.length > 0 ? 'var(--ui-warning)' : 'var(--ui-success)',
                      }}
                    >
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span>
                          {language === 'vi'
                            ? `Đã quét ${modScanReport.total_mods} mod — Phát hiện ${modScanReport.issues.length} vấn đề`
                            : `Scanned ${modScanReport.total_mods} mods — ${modScanReport.issues.length} issue(s) found`}
                        </span>
                        <button type="button" onClick={() => setModScanReport(null)}>×</button>
                      </div>
                      {modScanReport.issues.map((issue, idx) => (
                        <div
                          key={idx}
                          className="text-xs px-2.5 py-1.5"
                          style={{
                            background: 'var(--ui-bg-surface)',
                            color: issue.severity === 'error' ? 'var(--ui-danger)' : 'var(--ui-warning)',
                            borderRadius: 'var(--ui-radius-control)',
                          }}
                        >
                          {language === 'vi' ? issue.message_vi : issue.message_en}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Select All + Search + Bulk Mod Actions */}
                  {mods.length > 0 && (
                    <div
                      className="ui-panel p-3 flex flex-col gap-2.5"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer select-none">
                          <input
                            id="instances-select-all-mods"
                            name="selectAllMods"
                            type="checkbox"
                            checked={allFilteredSelected}
                            onChange={handleToggleSelectAllMods}
                            className="accent-[var(--ui-accent)] h-4 w-4 shrink-0"
                          />
                          <span>
                            {language === 'vi'
                              ? `Chọn tất cả (${selectedModFiles.length}/${filteredMods.length})`
                              : `Select All (${selectedModFiles.length}/${filteredMods.length})`}
                          </span>
                        </label>

                        <input
                          id="instances-mod-search"
                          name="modSearch"
                          type="text"
                          value={modSearchQuery}
                          onChange={(e) => setModSearchQuery(e.target.value)}
                          placeholder={
                            language === 'vi'
                              ? 'Tìm tên mod, tác giả hoặc .jar...'
                              : 'Filter mods by name, author or .jar...'
                          }
                          aria-label={language === 'vi' ? 'Tìm mod đã cài' : 'Filter installed mods'}
                          className="ui-input text-xs min-h-[34px] py-1 max-w-[260px]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--ui-border-color)]">
                        {mods.some((m) => m.update_available) && (
                          <TactileButton
                            variant="primary"
                            size="sm"
                            loading={updatingMods}
                            onClick={handleBulkUpdateMods}
                            icon={<AetheriumIcon name="download" className="h-3.5 w-3.5" />}
                          >
                            {language === 'vi'
                              ? `Cập nhật (${
                                  selectedModFiles.length > 0
                                    ? mods.filter(
                                        (m) =>
                                          m.update_available &&
                                          selectedModFiles.includes(m.file_name),
                                      ).length
                                    : mods.filter((m) => m.update_available).length
                                })`
                              : `Update Outdated`}
                          </TactileButton>
                        )}

                        <TactileButton
                          variant="secondary"
                          size="sm"
                          onClick={() => handleBulkSetModsEnabled(true)}
                          icon={<Power className="h-3.5 w-3.5" />}
                        >
                          {language === 'vi'
                            ? `Bật (${selectedModFiles.length > 0 ? selectedModFiles.length : filteredMods.length})`
                            : `Enable (${selectedModFiles.length > 0 ? selectedModFiles.length : filteredMods.length})`}
                        </TactileButton>

                        <TactileButton
                          variant="secondary"
                          size="sm"
                          onClick={() => handleBulkSetModsEnabled(false)}
                          icon={<PowerOff className="h-3.5 w-3.5" />}
                        >
                          {language === 'vi'
                            ? `Tắt (${selectedModFiles.length > 0 ? selectedModFiles.length : filteredMods.length})`
                            : `Disable (${selectedModFiles.length > 0 ? selectedModFiles.length : filteredMods.length})`}
                        </TactileButton>

                        {selectedModFiles.length > 0 &&
                          (confirmBatchDelete ? (
                            <TactileButton
                              variant="danger"
                              size="sm"
                              onClick={handleBulkDeleteMods}
                              icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                            >
                              {language === 'vi'
                                ? `Xác nhận xóa ${selectedModFiles.length} mod?`
                                : `Confirm Delete (${selectedModFiles.length})`}
                            </TactileButton>
                          ) : (
                            <TactileButton
                              variant="danger"
                              size="sm"
                              onClick={() => setConfirmBatchDelete(true)}
                              icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                            >
                              {language === 'vi'
                                ? `Xóa đã chọn (${selectedModFiles.length})`
                                : `Delete (${selectedModFiles.length})`}
                            </TactileButton>
                          ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-col gap-2">
                    {filteredMods.map((mod) => {
                      const isChecked = selectedModFiles.includes(mod.file_name);
                      const displayTitle = mod.display_name || mod.file_name;
                      return (
                        <div
                          key={mod.file_name}
                          className="ui-panel px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors"
                          style={{
                            borderRadius: 'var(--ui-radius-control)',
                            borderColor: isChecked
                              ? 'var(--ui-accent)'
                              : undefined,
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <input
                              id={`mod-check-${mod.file_name}`}
                              name="selectedMods"
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleModSelection(mod.file_name)}
                              aria-label={`Select ${displayTitle}`}
                              className="accent-[var(--ui-accent)] h-4 w-4 shrink-0 cursor-pointer"
                            />

                            {/* Extracted Mod Icon or Styled Fallback */}
                            <div
                              className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden"
                              style={{
                                borderRadius: 'var(--ui-radius-control)',
                                border: '1px solid var(--ui-border-color)',
                                background: 'var(--ui-bg-surface)',
                                opacity: mod.enabled ? 1 : 0.55,
                              }}
                            >
                              {mod.icon_data_url ? (
                                <img
                                  src={mod.icon_data_url}
                                  alt={displayTitle}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <AetheriumIcon name="mods" className="h-5 w-5" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className="text-xs font-bold truncate"
                                  style={{
                                    opacity: mod.enabled ? 1 : 0.55,
                                    textDecoration: mod.enabled
                                      ? 'none'
                                      : 'line-through',
                                  }}
                                >
                                  {displayTitle}
                                </span>
                                {mod.version && (
                                  <UiverseBadge tone="secondary" className="text-[10px]">
                                    v{mod.version}
                                  </UiverseBadge>
                                )}
                                {mod.authors && mod.authors.length > 0 && (
                                  <span
                                    className="text-[10px] font-medium truncate max-w-[160px]"
                                    style={{ color: 'var(--ui-text-secondary)' }}
                                  >
                                    by {mod.authors.join(', ')}
                                  </span>
                                )}
                                {mod.update_available && (
                                  <UiverseBadge tone="warning">
                                    Update: {mod.latest_version_id ?? 'New'}
                                  </UiverseBadge>
                                )}
                                {!mod.enabled && (
                                  <UiverseBadge tone="neutral">.disabled</UiverseBadge>
                                )}
                              </div>

                              {mod.description && (
                                <p
                                  className="text-[11px] truncate mt-0.5"
                                  style={{ color: 'var(--ui-text-secondary)' }}
                                >
                                  {mod.description}
                                </p>
                              )}

                              <div
                                className="font-mono-tech text-[10px] mt-0.5 truncate"
                                style={{ color: 'var(--ui-text-muted)' }}
                              >
                                {mod.file_name} • {formatBytes(mod.size_bytes)} • SHA-1:{' '}
                                {mod.sha1.slice(0, 10)}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {mod.update_available && (
                              <TactileButton
                                variant="primary"
                                size="sm"
                                disabled={updatingMods}
                                loading={updatingMods}
                                onClick={() => runModUpdates([mod.file_name])}
                                icon={<AetheriumIcon name="download" className="h-3.5 w-3.5" />}
                              >
                                {language === 'vi' ? 'Cập nhật' : 'Update'}
                              </TactileButton>
                            )}
                            <UiverseToggle
                              checked={mod.enabled}
                              onChange={() => handleToggleMod(mod.file_name)}
                            />
                            <TactileButton
                              variant="ghost"
                              size="sm"
                              onClick={async () => {
                                await tauriClient.deleteInstanceContentFile(
                                  selectedInstance.id,
                                  'mods',
                                  mod.file_name,
                                );
                                setMods((prev) => prev.filter((m) => m.file_name !== mod.file_name));
                                setSelectedModFiles((prev) => prev.filter((f) => f !== mod.file_name));
                              }}
                              icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                            />
                          </div>
                        </div>
                      );
                    })}

                    {filteredMods.length === 0 && (
                      <div
                        className="text-xs text-center py-8"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {mods.length === 0
                          ? language === 'vi'
                            ? 'Chưa có file mod (.jar) nào trong Instance này.'
                            : 'No mod (.jar) files installed in this instance yet.'
                          : language === 'vi'
                            ? 'Không có mod nào khớp với từ khóa tìm kiếm.'
                            : 'No installed mods match the current search filter.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 2: WORLDS / SAVES */}
              {inspectorTab === 'worlds' && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs"
                      style={{ color: 'var(--ui-text-secondary)' }}
                    >
                      {language === 'vi'
                        ? 'Sao lưu thế giới (.zip) hoặc vào trực tiếp bằng Quick Play'
                        : 'Backup worlds to .zip or launch directly via Quick Play'}
                    </span>
                    <div>
                      <input
                        ref={restoreInputRef}
                        type="file"
                        accept=".zip"
                        onChange={handleRestoreBackupZip}
                        className="hidden"
                      />
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={() => restoreInputRef.current?.click()}
                        icon={<RotateCcw className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? 'Khôi phục .zip' : 'Restore .zip'}
                      </TactileButton>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {worlds.map((w) => {
                      const worldBackups = backupsList[w.folder_name] ?? [];
                      return (
                        <div
                          key={w.folder_name}
                          className="ui-panel p-3.5 flex flex-col gap-2"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {w.icon_base64 ? (
                                <img
                                  src={
                                    w.icon_base64.startsWith('data:')
                                      ? w.icon_base64
                                      : `data:image/png;base64,${w.icon_base64}`
                                  }
                                  alt={w.display_name}
                                  className="h-11 w-11 shrink-0 object-cover pixelated"
                                  style={{
                                    borderRadius: 'var(--ui-radius-control)',
                                    border: '1px solid var(--ui-border-color)',
                                  }}
                                />
                              ) : (
                                <div
                                  className="flex h-11 w-11 shrink-0 items-center justify-center"
                                  style={{
                                    borderRadius: 'var(--ui-radius-control)',
                                    border: '1px solid var(--ui-border-color)',
                                    background: 'var(--ui-bg-surface)',
                                    color: 'var(--ui-accent)',
                                  }}
                                >
                                  <Globe className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-bold truncate">
                                  {w.display_name}
                                </div>
                                <div
                                  className="font-mono-tech text-[11px] truncate"
                                  style={{ color: 'var(--ui-text-muted)' }}
                                >
                                  {w.folder_name} • {formatBytes(w.size_bytes)}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <TactileButton
                                variant="secondary"
                                size="sm"
                                onClick={() => handleBackupWorld(w.folder_name)}
                                icon={<Archive className="h-3.5 w-3.5" />}
                              >
                                {translate(language, 'instances.backupWorld')}
                              </TactileButton>
                              <TactileButton
                                variant="primary"
                                size="sm"
                                disabled={!activeAccount}
                                onClick={() =>
                                  launchInstance(selectedInstance.id, {
                                    mode: 'singleplayer',
                                    identifier: w.folder_name,
                                  })
                                }
                                icon={<AetheriumIcon name="play" className="h-3.5 w-3.5" />}
                              >
                                {translate(language, 'instances.quickPlayWorld')}
                              </TactileButton>
                            </div>
                          </div>

                          {worldBackups.length > 0 && (
                            <div
                              className="text-[11px] font-mono-tech pt-1.5 border-t border-[var(--ui-border-color)]"
                              style={{ color: 'var(--ui-success)' }}
                            >
                              Latest Backup: {worldBackups[0]}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {worlds.length === 0 && (
                      <div
                        className="text-xs text-center py-8"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {language === 'vi'
                          ? 'Chưa có thế giới nào trong thư mục saves.'
                          : 'No singleplayer worlds found in saves folder.'}
                      </div>
                    )}

                    {worldBackups.length > 0 && (
                      <div className="mt-2 pt-3 border-t border-[var(--ui-border-color)] flex flex-col gap-2">
                        <div className="text-xs font-bold">
                          {language === 'vi'
                            ? `Bản sao lưu Thế giới (${worldBackups.length})`
                            : `World Backups (${worldBackups.length})`}
                        </div>
                        {worldBackups.map((bk) => (
                          <div
                            key={bk.file_name}
                            className="ui-panel px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            style={{ borderRadius: 'var(--ui-radius-control)' }}
                          >
                            <div className="min-w-0">
                              <div className="font-mono-tech truncate">{bk.file_name}</div>
                              <div className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                                {formatBytes(bk.size_bytes)}
                              </div>
                            </div>
                            <TactileButton
                              variant="secondary"
                              size="sm"
                              icon={<RotateCcw className="h-3 w-3" />}
                              onClick={async () => {
                                try {
                                  await tauriClient.restoreInstanceWorld(
                                    selectedInstance.id,
                                    bk.file_name,
                                  );
                                  await loadInspectorData();
                                  setActionMsg({
                                    type: 'ok',
                                    text:
                                      language === 'vi'
                                        ? `Đã khôi phục "${bk.file_name}"!`
                                        : `Restored "${bk.file_name}"!`,
                                  });
                                } catch (err) {
                                  setActionMsg({
                                    type: 'err',
                                    text: err instanceof Error ? err.message : String(err),
                                  });
                                }
                              }}
                            >
                              {language === 'vi' ? 'Khôi phục' : 'Restore'}
                            </TactileButton>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: RESOURCE PACKS & SHADERS */}
              {inspectorTab === 'packs' && (
                <div className="flex flex-col gap-4">
                  <div
                    className="ui-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        {translate(language, 'instances.tabs.packs')}
                      </div>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: 'var(--ui-text-secondary)' }}
                      >
                        {language === 'vi'
                          ? 'Tìm và cài đặt trực tiếp Resource Packs & Shaders từ Modrinth.'
                          : 'Browse and install Resource Packs & Shaders directly from Modrinth.'}
                      </p>
                    </div>
                    <TactileButton
                      variant="primary"
                      size="sm"
                      onClick={() => setActiveTab('content')}
                      icon={<Sparkles className="h-3.5 w-3.5" />}
                    >
                      {language === 'vi' ? 'Mở Trình duyệt Nội dung' : 'Open Content Browser'}
                    </TactileButton>
                  </div>

                  {resourceAndShaderItems.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {resourceAndShaderItems.map((pack) => (
                        <div
                          key={`${pack.packType}-${pack.file_name}`}
                          className="ui-panel px-3.5 py-2.5 flex items-center justify-between gap-3"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="text-xs font-semibold truncate"
                                style={{
                                  opacity: pack.enabled ? 1 : 0.55,
                                  textDecoration: pack.enabled ? 'none' : 'line-through',
                                }}
                              >
                                {pack.file_name}
                              </span>
                              <UiverseBadge tone={pack.packType === 'shaderpacks' ? 'secondary' : 'accent'}>
                                {pack.packType === 'shaderpacks' ? 'Shader' : 'ResourcePack'}
                              </UiverseBadge>
                            </div>
                            <div className="text-[10px] font-mono-tech" style={{ color: 'var(--ui-text-muted)' }}>
                              {formatBytes(pack.size_bytes)}
                            </div>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <UiverseToggle
                              checked={pack.enabled}
                              onChange={async () => {
                                await tauriClient.togglePackFile(
                                  selectedInstance.id,
                                  pack.packType,
                                  pack.file_name,
                                );
                                await loadInspectorData();
                              }}
                            />
                            <TactileButton
                              variant="ghost"
                              size="sm"
                              onClick={async () => {
                                await tauriClient.deleteInstanceContentFile(
                                  selectedInstance.id,
                                  pack.packType,
                                  pack.file_name,
                                );
                                await loadInspectorData();
                              }}
                              icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="text-xs text-center py-6"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {language === 'vi'
                        ? 'Thư mục resourcepacks/ và shaderpacks/ sẽ hiển thị tại đây khi bạn cài gói.'
                        : 'Installed resourcepacks/ and shaderpacks/ archives will appear here.'}
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 4: SCREENSHOTS GALLERY */}
              {inspectorTab === 'screenshots' && (
                <div className="flex flex-col gap-3">
                  {screenshots.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {screenshots.map((shot) => (
                        <button
                          key={shot.file_path}
                          type="button"
                          onClick={() => setPreviewShot(shot)}
                          className="ui-panel p-2 flex flex-col gap-2 text-left transition-transform hover:scale-[1.02]"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          {shot.data_url ? (
                            <img
                              src={shot.data_url}
                              alt={shot.file_name}
                              className="h-28 w-full object-cover"
                              style={{ borderRadius: 'var(--ui-radius-control)' }}
                            />
                          ) : (
                            <div
                              className="h-28 w-full flex items-center justify-center"
                              style={{
                                background: 'var(--ui-bg-surface)',
                                borderRadius: 'var(--ui-radius-control)',
                              }}
                            >
                              <ImageIcon
                                className="h-6 w-6"
                                style={{ color: 'var(--ui-text-muted)' }}
                              />
                            </div>
                          )}
                          <div className="text-[11px] font-mono-tech truncate">
                            {shot.file_name}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                      <AetheriumIcon name="screenshots" className="h-9 w-9" />
                      <span
                        className="text-xs"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {language === 'vi'
                          ? 'Chưa có ảnh chụp màn hình nào trong .minecraft/screenshots (nhấn F2 khi chơi).'
                          : 'No screenshots yet in .minecraft/screenshots (press F2 in-game).'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 5: SERVERS */}
              {inspectorTab === 'servers' && (
                <div className="flex flex-col gap-3">
                  <form
                    onSubmit={handleAddServer}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={newServerName}
                      onChange={(e) => setNewServerName(e.target.value)}
                      placeholder={
                        language === 'vi' ? 'Tên máy chủ...' : 'Server name...'
                      }
                      className="ui-input text-xs sm:col-span-4"
                    />
                    <input
                      type="text"
                      required
                      value={newServerAddress}
                      onChange={(e) => setNewServerAddress(e.target.value)}
                      placeholder="play.hypixel.net"
                      className="ui-input text-xs font-mono-tech sm:col-span-5"
                    />
                    <TactileButton
                      type="submit"
                      variant="primary"
                      size="md"
                      fullWidth
                      className="sm:col-span-3 text-xs"
                      icon={<Plus className="h-3.5 w-3.5" />}
                    >
                      {translate(language, 'instances.addServer')}
                    </TactileButton>
                  </form>

                  <div className="flex flex-col gap-2.5">
                    {servers.map((srv) => (
                      <div
                        key={srv.address}
                        className="ui-panel p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        style={{ borderRadius: 'var(--ui-radius-control)' }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{
                                background: srv.online
                                  ? 'var(--ui-success)'
                                  : 'var(--ui-danger)',
                              }}
                            />
                            <span className="text-sm font-bold truncate">
                              <MinecraftText text={srv.name} />
                            </span>
                            <UiverseBadge tone="neutral">
                              {srv.address}
                            </UiverseBadge>
                            {srv.latency_ms !== undefined &&
                              srv.latency_ms !== null && (
                                <UiverseBadge tone="accent">
                                  {srv.latency_ms} ms
                                </UiverseBadge>
                              )}
                            <UiverseBadge tone="secondary">
                              {srv.players_online}/{srv.players_max}
                            </UiverseBadge>
                          </div>
                          {srv.motd && (
                            <div className="mt-1.5">
                              <MinecraftText text={srv.motd} plate />
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <TactileButton
                            variant="secondary"
                            size="sm"
                            loading={pingingAddr === srv.address}
                            onClick={() => handlePingServer(srv.address)}
                            icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
                          >
                            {translate(language, 'instances.pingServer')}
                          </TactileButton>
                          <TactileButton
                            variant="primary"
                            size="sm"
                            disabled={!activeAccount}
                            onClick={() =>
                              launchInstance(selectedInstance.id, {
                                mode: 'multiplayer',
                                identifier: srv.address,
                              })
                            }
                            icon={<AetheriumIcon name="instances" className="h-3.5 w-3.5" />}
                          >
                            {translate(language, 'instances.quickPlayServer')}
                          </TactileButton>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Quick All-Versions Server Directory */}
                  <div className="mt-2 pt-3 border-t border-[var(--ui-border-color)] flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">
                        {language === 'vi'
                          ? `Danh bạ Máy chủ Nhanh (${CURATED_SERVERS.length} Server • Mọi phiên bản)`
                          : `Quick Server Directory (${CURATED_SERVERS.length} Servers • All Versions)`}
                      </span>
                      <TactileButton
                        variant="ghost"
                        size="sm"
                        onClick={() => setActiveTab('servers')}
                      >
                        {language === 'vi' ? 'Mở trang Máy chủ →' : 'Open Server Page →'}
                      </TactileButton>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {CURATED_SERVERS.map((srv) => (
                        <div
                          key={srv.id}
                          className="ui-panel px-3 py-2 flex items-center justify-between gap-2"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold truncate">{srv.name}</span>
                              <UiverseBadge tone={srv.authMode === 'cracked' ? 'success' : 'secondary'} className="text-[10px]">
                                {srv.authMode === 'cracked' ? 'Offline OK' : 'Premium'}
                              </UiverseBadge>
                            </div>
                            <div className="font-mono-tech text-[10px] truncate" style={{ color: 'var(--ui-accent)' }}>
                              {srv.address} • {srv.versions.join(', ')}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <TactileButton
                              variant="secondary"
                              size="sm"
                              onClick={async () => {
                                try {
                                  const merged = [
                                    {
                                      name: srv.name,
                                      address: srv.address,
                                      online: false,
                                      players_online: 0,
                                      players_max: 0,
                                    },
                                    ...servers.filter((s) => s.address.toLowerCase() !== srv.address.toLowerCase()),
                                  ];
                                  await tauriClient.saveInstanceServers(selectedInstance.id, merged);
                                  setServers(merged);
                                  setActionMsg({
                                    type: 'ok',
                                    text:
                                      language === 'vi'
                                        ? `Đã lưu máy chủ "${srv.name}" vào Instance!`
                                        : `Saved server "${srv.name}" to instance!`,
                                  });
                                } catch (err) {
                                  setActionMsg({
                                    type: 'err',
                                    text: err instanceof Error ? err.message : String(err),
                                  });
                                }
                              }}
                              icon={<Plus className="h-3 w-3" />}
                            >
                              {language === 'vi' ? 'Lưu' : 'Save'}
                            </TactileButton>
                            <TactileButton
                              variant="primary"
                              size="sm"
                              disabled={!activeAccount}
                              onClick={() =>
                                launchInstance(selectedInstance.id, {
                                  mode: 'multiplayer',
                                  identifier: srv.address,
                                })
                              }
                              icon={<AetheriumIcon name="play" className="h-3.5 w-3.5" />}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 6: OPTIONS.TXT EDITOR (Lunar-grade 9-category editor) */}
              {inspectorTab === 'options' && selectedInstance && (
                <InstanceOptionsEditor
                  instance={selectedInstance}
                  allInstances={instances}
                  mcOptions={mcOptions}
                  language={language}
                  onOptionsUpdated={(next) => setMcOptions(next)}
                  onNotify={(msg) => setActionMsg(msg)}
                />
              )}

              {/* SUB-TAB 7: AUTO TRANSLATE MODS & MODPACK (VI_VN) */}
              {inspectorTab === 'translate' && (
                <div className="flex flex-col gap-4">
                  {/* Top Info Banner */}
                  <div
                    className="ui-panel p-3.5 flex flex-wrap items-center justify-between gap-3"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Languages
                        className="h-4 w-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--ui-accent)' }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold">
                          {language === 'vi'
                            ? 'Tự động Việt hóa toàn bộ Mod & Modpack (vi_vn)'
                            : 'Auto-Translate Mods & Modpack to Vietnamese (vi_vn)'}
                        </div>
                        <p
                          className="text-[11px] mt-0.5"
                          style={{ color: 'var(--ui-text-secondary)' }}
                        >
                          {language === 'vi'
                            ? 'Quét các file en_us.json / .lang trong toàn bộ mod JAR, bảo vệ biến (%s, §x, {var}) và thuật ngữ Minecraft, gom lô qua Bing/Edge -> Google GTX -> Lingva kèm Cache dùng chung.'
                            : 'Extracts en_us.json / .lang across all mod JARs, protects placeholders (%s, §x, {var}) and MC terms, and batches via Bing/Edge -> Google GTX -> Lingva with shared cache.'}
                        </p>
                      </div>
                    </div>
                    <UiverseBadge
                      tone={translateScan?.existing_pack_present ? 'success' : 'neutral'}
                    >
                      {translateScan?.existing_pack_present
                        ? language === 'vi'
                          ? 'Đã có Pack Việt hóa'
                          : 'Pack Ready'
                        : language === 'vi'
                          ? 'Chưa tạo Pack'
                          : 'Not Generated'}
                    </UiverseBadge>
                  </div>

                  {/* Scan KPI Cards */}
                  <div
                    className={`grid gap-2.5 ${
                      inspectorExpanded ? 'grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Mod đã quét' : 'Mods Scanned'}
                      </span>
                      <span className="font-mono-tech text-base font-bold">
                        {scanningTranslate && !translateScan
                          ? '...'
                          : (translateScan?.mods_scanned ?? 0)}
                      </span>
                    </div>
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Tổng Key EN' : 'Total EN Keys'}
                      </span>
                      <span className="font-mono-tech text-base font-bold">
                        {translateScan?.total_en_keys ?? 0}
                      </span>
                    </div>
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Sẵn VI trong Mod' : 'Native VI Keys'}
                      </span>
                      <span className="font-mono-tech text-base font-bold" style={{ color: 'var(--ui-success)' }}>
                        {translateScan?.already_vi_keys ?? 0}
                      </span>
                    </div>
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Khớp Cache' : 'Cache Hits'}
                      </span>
                      <span className="font-mono-tech text-base font-bold" style={{ color: 'var(--ui-accent)' }}>
                        {translateScan?.cached_keys ?? 0}
                      </span>
                    </div>
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Chuỗi cần dịch mới' : 'New Unique Strings'}
                      </span>
                      <span className="font-mono-tech text-base font-bold">
                        {translateScan?.missing_unique_strings ?? 0}
                      </span>
                    </div>
                    <div
                      className="ui-card p-3 flex flex-col gap-1"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <span className="text-[10px] uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                        {language === 'vi' ? 'Hệ thống Quest' : 'Quest Mods'}
                      </span>
                      <span className="font-mono-tech text-base font-bold">
                        {`${
                          (translateScan?.ftb_quest_strings ?? 0) +
                          (translateScan?.patchouli_strings ?? 0) +
                          (translateScan?.advancement_strings ?? 0)
                        } (${
                          (translateScan?.ftb_quest_files ?? 0) +
                          (translateScan?.patchouli_files ?? 0) +
                          (translateScan?.advancement_files ?? 0)
                        } file)${
                          translateOptions.include_ftb_quests
                            ? ''
                            : language === 'vi'
                              ? ' • Tắt'
                              : ' • Off'
                        }`}
                      </span>
                      {translateScan?.detected_quest_systems &&
                        translateScan.detected_quest_systems.length > 0 && (
                          <span
                            className="text-[10px] font-mono-tech truncate"
                            style={{ color: 'var(--ui-accent)' }}
                          >
                            {translateScan.detected_quest_systems.join(' + ')}
                          </span>
                        )}
                    </div>
                  </div>

                  {/* Engine & Configuration Panel */}
                  <div
                    className="ui-panel p-4 flex flex-col gap-3.5"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div
                      className={`grid gap-3 ${
                        inspectorExpanded ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      <div className="flex flex-col gap-1.5 text-xs">
                        <span className="font-semibold truncate">
                          {language === 'vi'
                            ? 'Nguồn dịch miễn phí'
                            : 'Translation Engine'}
                        </span>
                        <UiverseSelect
                          ariaLabel="Translation Engine Mode"
                          value={translateOptions.engine}
                          disabled={translating}
                          onChange={(val) =>
                            setTranslateOptions((prev) => ({
                              ...prev,
                              engine: val as TranslateEngineMode,
                            }))
                          }
                          options={[
                            {
                              value: 'AutoFreePool',
                              label:
                                language === 'vi'
                                  ? 'Auto Free Pool (Bing/Edge → Google → Lingva)'
                                  : 'Auto Free Pool (Bing/Edge → Google → Lingva)',
                            },
                            {
                              value: 'BingEdgeOnly',
                              label:
                                language === 'vi'
                                  ? 'Bing / Microsoft Edge Batch'
                                  : 'Bing / Microsoft Edge Batch',
                            },
                            {
                              value: 'GoogleGtxOnly',
                              label:
                                language === 'vi'
                                  ? 'Google Translate GTX'
                                  : 'Google Translate GTX',
                            },
                          ]}
                          className="w-full"
                        />
                      </div>

                      <label className="flex flex-col gap-1.5 text-xs">
                        <span className="font-semibold truncate">
                          {language === 'vi'
                            ? 'File Resource Pack (.zip)'
                            : 'Output Pack (.zip)'}
                        </span>
                        <input
                          type="text"
                          disabled={translating}
                          value={translateOptions.pack_name}
                          onChange={(e) =>
                            setTranslateOptions((prev) => ({
                              ...prev,
                              pack_name: e.target.value,
                            }))
                          }
                          placeholder="Auto_Vietnamese_Mods.zip"
                          className="ui-input text-xs font-mono-tech"
                        />
                      </label>
                    </div>

                    <div className="flex flex-col divide-y divide-[var(--ui-border-color)] pt-1">
                      <UiverseToggle
                        className="py-2.5"
                        checked={translateOptions.include_kubejs}
                        disabled={translating}
                        onChange={(checked) =>
                          setTranslateOptions((prev) => ({
                            ...prev,
                            include_kubejs: checked,
                          }))
                        }
                        label={
                          language === 'vi'
                            ? 'Dịch thêm KubeJS'
                            : 'Include KubeJS Lang Files'
                        }
                        description="kubejs/assets/*/lang"
                      />
                      <UiverseToggle
                        className="py-2.5"
                        checked={translateOptions.include_ftb_quests}
                        disabled={translating}
                        onChange={(checked) =>
                          setTranslateOptions((prev) => ({
                            ...prev,
                            include_ftb_quests: checked,
                          }))
                        }
                        label={
                          language === 'vi'
                            ? 'Dịch Quest, Sách & Thành tựu'
                            : 'Translate Quests, Guidebooks & Advancements'
                        }
                        description={
                          language === 'vi'
                            ? 'FTB Quests, BetterQuesting/GTNH, Heracles, HQM, Bountiful, Patchouli (kèm sao lưu)'
                            : 'FTB Quests, BetterQuesting/GTNH, Heracles, HQM, Bountiful, Patchouli (with backup)'
                        }
                      />
                      <UiverseToggle
                        className="py-2.5"
                        checked={translateOptions.overwrite_existing_vi}
                        disabled={translating}
                        onChange={(checked) =>
                          setTranslateOptions((prev) => ({
                            ...prev,
                            overwrite_existing_vi: checked,
                          }))
                        }
                        label={
                          language === 'vi'
                            ? 'Ghi đè key vi_vn có sẵn'
                            : 'Overwrite existing vi_vn in mods'
                        }
                      />
                      <UiverseToggle
                        className="py-2.5"
                        checked={translateOptions.auto_enable_pack}
                        disabled={translating}
                        onChange={(checked) =>
                          setTranslateOptions((prev) => ({
                            ...prev,
                            auto_enable_pack: checked,
                          }))
                        }
                        label={
                          language === 'vi'
                            ? 'Tự bật Resource Pack'
                            : 'Auto-enable Resource Pack'
                        }
                        description="options.txt"
                      />
                      <UiverseToggle
                        className="py-2.5"
                        checked={translateOptions.set_game_lang_vi}
                        disabled={translating}
                        onChange={(checked) =>
                          setTranslateOptions((prev) => ({
                            ...prev,
                            set_game_lang_vi: checked,
                          }))
                        }
                        label={
                          language === 'vi'
                            ? 'Chuyển ngôn ngữ game sang vi_vn'
                            : 'Set game language to vi_vn'
                        }
                      />
                    </div>
                  </div>

                  {/* Live Translation Progress */}
                  {(translating || translateProgress) && (
                    <div
                      className="ui-panel p-3.5 flex flex-col gap-2"
                      style={{ borderRadius: 'var(--ui-radius-control)' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-semibold">
                          <span>
                            {translateProgress?.message ||
                              (language === 'vi'
                                ? 'Đang chuẩn bị tiến trình dịch...'
                                : 'Preparing translation...')}
                          </span>
                          {translateProgress?.provider &&
                            translateProgress.provider !== 'none' && (
                              <UiverseBadge tone="accent">
                                {translateProgress.provider}
                              </UiverseBadge>
                            )}
                        </div>
                        <span className="font-mono-tech text-[11px]">
                          {translateProgress
                            ? `${translateProgress.completed}/${translateProgress.total} (${Math.round(translateProgress.percent)}%)`
                            : '0%'}
                        </span>
                      </div>
                      <div
                        className="h-2.5 w-full overflow-hidden"
                        style={{
                          background: 'var(--ui-bg-surface)',
                          borderRadius: 'var(--ui-radius-control)',
                          border: '1px solid var(--ui-border-color)',
                        }}
                      >
                        <div
                          className="h-full transition-all duration-200"
                          style={{
                            width: `${Math.min(100, Math.max(4, translateProgress?.percent ?? 5))}%`,
                            background: 'var(--ui-accent)',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <TactileButton
                      variant="primary"
                      size="md"
                      loading={translating}
                      disabled={translating || scanningTranslate}
                      onClick={handleRunTranslate}
                      icon={<Languages className="h-4 w-4" />}
                    >
                      {language === 'vi'
                        ? 'Bắt đầu Việt hóa Tự động'
                        : 'Start Auto-Translate'}
                    </TactileButton>

                    <TactileButton
                      variant="secondary"
                      size="sm"
                      loading={scanningTranslate}
                      disabled={translating}
                      onClick={() => handleScanTranslate()}
                      icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
                    >
                      {language === 'vi' ? 'Quét lại' : 'Rescan'}
                    </TactileButton>

                    <TactileButton
                      variant="secondary"
                      size="sm"
                      disabled={translating}
                      onClick={handleClearTranslateCache}
                      icon={<AetheriumIcon name="storage" className="h-3.5 w-3.5" />}
                    >
                      {language === 'vi' ? 'Xóa Cache Dịch' : 'Clear Cache'}
                    </TactileButton>

                    <TactileButton
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        tauriClient.openInstanceFolder(
                          selectedInstance.id,
                          'resourcepacks',
                        )
                      }
                      icon={<AetheriumIcon name="folder" className="h-3.5 w-3.5" />}
                    >
                      {language === 'vi'
                        ? 'Mở thư mục Resource Packs'
                        : 'Open Resource Packs'}
                    </TactileButton>
                  </div>

                  {/* Result Summary Banner */}
                  {translateResult && (
                    <div
                      className="ui-panel p-4 flex flex-col gap-2.5"
                      style={{
                        borderRadius: 'var(--ui-radius-control)',
                        borderColor: 'var(--ui-success)',
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-bold" style={{ color: 'var(--ui-success)' }}>
                          <CheckCircle2 className="h-4 w-4 shrink-0" />
                          <span>
                            {language === 'vi'
                              ? `Hoàn tất đóng gói: ${translateResult.pack_file_name} (pack_format ${translateResult.pack_format})`
                              : `Pack generated: ${translateResult.pack_file_name} (pack_format ${translateResult.pack_format})`}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {Object.entries(translateResult.provider_usage).map(
                            ([prov, cnt]) => (
                              <UiverseBadge key={prov} tone="accent">
                                {prov}: {cnt}
                              </UiverseBadge>
                            ),
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                        <div>
                          <span style={{ color: 'var(--ui-text-muted)' }}>
                            {language === 'vi' ? 'Mod/Namespace: ' : 'Namespaces: '}
                          </span>
                          <span className="font-mono-tech font-bold">
                            {translateResult.namespaces_written}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--ui-text-muted)' }}>
                            {language === 'vi' ? 'Key đã dịch: ' : 'Translated: '}
                          </span>
                          <span className="font-mono-tech font-bold">
                            {translateResult.keys_translated}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--ui-text-muted)' }}>
                            {language === 'vi' ? 'Từ Cache / Online: ' : 'Cache / Online: '}
                          </span>
                          <span className="font-mono-tech font-bold">
                            {translateResult.keys_from_cache} /{' '}
                            {translateResult.keys_fetched_online}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--ui-text-muted)' }}>
                            {language === 'vi' ? 'options.txt: ' : 'options.txt: '}
                          </span>
                          <span className="font-mono-tech font-bold">
                            {translateResult.options_updated
                              ? language === 'vi'
                                ? 'Đã cập nhật'
                                : 'Updated'
                              : language === 'vi'
                                ? 'Giữ nguyên'
                                : 'Unchanged'}
                          </span>
                        </div>
                      </div>

                      {(translateResult.ftb_quest_files_updated > 0 || translateResult.ftb_backup_path) && (
                        <div className="text-[11px] font-mono-tech truncate" style={{ color: 'var(--ui-text-secondary)' }}>
                          {language === 'vi'
                            ? `Quest In-game (${translateResult.ftb_quest_files_updated} file, ${translateResult.ftb_quest_strings_translated} chuỗi)${
                                translateResult.ftb_backup_path
                                  ? ` • Backup: ${translateResult.ftb_backup_path}`
                                  : ' • Đã xuất lang/vi_vn.snbt'
                              }`
                            : `In-game Quests (${translateResult.ftb_quest_files_updated} files, ${translateResult.ftb_quest_strings_translated} strings)${
                                translateResult.ftb_backup_path
                                  ? ` • Backup: ${translateResult.ftb_backup_path}`
                                  : ' • Generated lang/vi_vn.snbt'
                              }`}
                        </div>
                      )}

                      {((translateResult.patchouli_files_written ?? 0) > 0 ||
                        (translateResult.advancement_files_written ?? 0) > 0) && (
                        <div className="text-[11px] font-mono-tech truncate" style={{ color: 'var(--ui-text-secondary)' }}>
                          {[
                            (translateResult.patchouli_files_written ?? 0) > 0
                              ? language === 'vi'
                                ? `Sách Patchouli: ${translateResult.patchouli_files_written} file (trong Resource Pack)`
                                : `Patchouli Books: ${translateResult.patchouli_files_written} files (in Resource Pack)`
                              : null,
                            (translateResult.advancement_files_written ?? 0) > 0
                              ? language === 'vi'
                                ? `Thành tựu Mod: ${translateResult.advancement_files_written} file (${translateResult.advancement_datapacks_written ?? 0} datapack ZIP)`
                                : `Mod Advancements: ${translateResult.advancement_files_written} files (${translateResult.advancement_datapacks_written ?? 0} datapack ZIPs)`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </div>
                      )}

                      {translateResult.warnings.length > 0 && (
                        <div className="flex flex-col gap-1 pt-1 border-t border-[var(--ui-border-color)]">
                          {translateResult.warnings.slice(0, 5).map((w, idx) => (
                            <div
                              key={idx}
                              className="flex items-center gap-1.5 text-[11px]"
                              style={{ color: 'var(--ui-warning)' }}
                            >
                              <AetheriumIcon name="alert" className="h-3.5 w-3.5" />
                              <span className="truncate">{w}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
              {/* SUB-TAB 8: SHARE & EXPORT */}
              {inspectorTab === 'share' && selectedInstance && (
                <div className="flex flex-col gap-4 max-w-2xl">
                  <div className="ui-panel p-4 rounded-xl flex flex-col gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Share2 className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                      {language === 'vi' ? 'Chia sẻ & Xuất Modpack (.mrpack)' : 'Share & Export Modpack (.mrpack)'}
                    </h3>
                    <p className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                      {language === 'vi'
                        ? `Đóng gói hồ sơ "${selectedInstance.name}" (${mods.length} mod, MC ${selectedInstance.mc_version} ${selectedInstance.loader}) thành file .mrpack để gửi cho bạn bè hoặc sao lưu.`
                        : `Package "${selectedInstance.name}" (${mods.length} mods, MC ${selectedInstance.mc_version} ${selectedInstance.loader}) into a shareable .mrpack archive.`}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-2">
                      <TactileButton
                        variant="primary"
                        size="sm"
                        icon={<AetheriumIcon name="download" className="h-3.5 w-3.5" />}
                        onClick={async () => {
                          try {
                            const out = await tauriClient.exportInstanceMrpack(selectedInstance.id);
                            setActionMsg({
                              type: 'ok',
                              text:
                                language === 'vi'
                                  ? `Đã xuất .mrpack tại: ${out}`
                                  : `Exported .mrpack to: ${out}`,
                            });
                          } catch (err) {
                            setActionMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
                          }
                        }}
                      >
                        {language === 'vi' ? 'Xuất .mrpack' : 'Export .mrpack'}
                      </TactileButton>
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        icon={<AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                        onClick={() => {
                          const summary = [
                            `Profile: ${selectedInstance.name}`,
                            `Version: MC ${selectedInstance.mc_version} (${selectedInstance.loader}${selectedInstance.loader_version ? ` ${selectedInstance.loader_version}` : ''})`,
                            `RAM: ${selectedInstance.ram_mb} MB | JVM: ${selectedInstance.jvm_preset}`,
                            `Mods (${mods.length}):`,
                            ...mods.map((m) => `- ${m.file_name}${m.enabled ? '' : ' [disabled]'}`),
                          ].join('\n');
                          navigator.clipboard?.writeText(summary).catch(() => {});
                          setActionMsg({
                            type: 'ok',
                            text: language === 'vi' ? 'Đã chép danh sách mod & cấu hình!' : 'Copied modlist & config!',
                          });
                        }}
                      >
                        {language === 'vi' ? 'Chép danh sách mod' : 'Copy Modlist'}
                      </TactileButton>
                      <TactileButton
                        variant="ghost"
                        size="sm"
                        icon={<AetheriumIcon name="folder" className="h-3.5 w-3.5" />}
                        onClick={() => tauriClient.openInstanceFolder(selectedInstance.id).catch(() => {})}
                      >
                        {language === 'vi' ? 'Mở thư mục' : 'Open Folder'}
                      </TactileButton>
                    </div>
                  </div>
                </div>
              )}

              {/* SUB-TAB 9: INSTANCE SETTINGS (Inline Cover, Loader, RAM, JVM, Actions) */}
              {inspectorTab === 'settings' && selectedInstance && (
                <div className="flex flex-col gap-4 max-w-2xl pb-4">
                  {/* Cover / Icon Customizer */}
                  <div className="ui-panel p-4 rounded-xl flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="h-16 w-16 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border"
                        style={{
                          background: getPosterVisual(selectedInstance.mc_version, selectedInstance.loader).gradient,
                          borderColor: 'var(--ui-border-strong)',
                        }}
                      >
                        {editIconDraft ? (
                          <img
                            src={tauriClient.resolveMediaSrc(editIconDraft) ?? ''}
                            alt={selectedInstance.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <AetheriumIcon name={getLoaderIconName(selectedInstance.loader)} className="h-7 w-7 text-white" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold">{language === 'vi' ? 'Ảnh bìa / Icon hồ sơ' : 'Profile Cover / Icon'}</div>
                        <div className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
                          {language === 'vi' ? 'Cá nhân hóa ảnh hiển thị trên lưới hồ sơ và trang chủ.' : 'Customize the artwork shown on your grid and Home.'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          const reader = new FileReader();
                          reader.onload = () => {
                            const img = new Image();
                            img.onload = () => {
                              const maxDim = 640;
                              const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                              const canvas = document.createElement('canvas');
                              canvas.width = Math.max(1, Math.round(img.width * scale));
                              canvas.height = Math.max(1, Math.round(img.height * scale));
                              const ctx = canvas.getContext('2d');
                              ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
                              setEditIconDraft(canvas.toDataURL('image/jpeg', 0.86));
                            };
                            img.src = String(reader.result);
                          };
                          reader.readAsDataURL(file);
                        }}
                      />
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        icon={<ImageIcon className="h-3.5 w-3.5" />}
                        onClick={() => coverInputRef.current?.click()}
                      >
                        {language === 'vi' ? 'Đổi ảnh' : 'Upload'}
                      </TactileButton>
                      {editIconDraft && (
                        <TactileButton
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditIconDraft('')}
                        >
                          {language === 'vi' ? 'Mặc định' : 'Reset'}
                        </TactileButton>
                      )}
                    </div>
                  </div>

                  {/* Name & Loader */}
                  <div className="ui-panel p-4 rounded-xl flex flex-col gap-3.5">
                    <label className="flex flex-col gap-1.5 text-xs">
                      <span className="font-semibold">{translate(language, 'instances.instanceName')}</span>
                      <input
                        className="ui-input text-xs"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                      />
                    </label>

                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="font-semibold">
                        {translate(language, 'instances.modLoader')} (MC {selectedInstance.mc_version})
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {LOADERS.map((ldr) => (
                          <button
                            key={ldr}
                            type="button"
                            onClick={() => {
                              if (ldr !== editLoader) {
                                setEditLoader(ldr);
                                setEditLoaderVersion('');
                              }
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            style={{
                              background: editLoader === ldr ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                              border: `1px solid ${editLoader === ldr ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                              color: editLoader === ldr ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                            }}
                          >
                            <AetheriumIcon name={getLoaderIconName(ldr)} className="h-3.5 w-3.5" />
                            <span>{ldr}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex flex-col gap-1.5 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>{language === 'vi' ? 'Cấp phát RAM' : 'Memory Allocation'}</span>
                        <span className="font-mono-tech" style={{ color: 'var(--ui-accent)' }}>
                          {editRamMb} MB ({(editRamMb / 1024).toFixed(1)} GB)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1024}
                        max={16384}
                        step={512}
                        value={editRamMb}
                        onChange={(e) => setEditRamMb(Number(e.target.value))}
                        className="ui-slider"
                      />
                    </label>

                    <div className="flex flex-col gap-1.5 text-xs">
                      <span className="font-semibold">{language === 'vi' ? 'Chế độ JVM / GC' : 'JVM / GC Preset'}</span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                        {JVM_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => setEditJvmPreset(p)}
                            className="rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors"
                            style={{
                              background: editJvmPreset === p ? 'var(--ui-bg-hover)' : 'var(--ui-bg-surface)',
                              border: `1px solid ${editJvmPreset === p ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                              color: editJvmPreset === p ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                            }}
                          >
                            {p}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                      <div className="flex items-center gap-2">
                        <TactileButton
                          variant="secondary"
                          size="sm"
                          icon={<AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                          onClick={async () => {
                            try {
                              const cloned = await duplicateInstance(selectedInstance.id);
                              setActionMsg({
                                type: 'ok',
                                text: language === 'vi' ? `Đã nhân bản thành "${cloned.name}"!` : `Duplicated as "${cloned.name}"!`,
                              });
                            } catch (err) {
                              setActionMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
                            }
                          }}
                        >
                          {language === 'vi' ? 'Nhân bản' : 'Duplicate'}
                        </TactileButton>
                        {confirmDeleteId === selectedInstance.id ? (
                          <TactileButton
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              deleteInstance(selectedInstance.id);
                              setConfirmDeleteId(null);
                              setInstanceSettingsOpen(false);
                            }}
                          >
                            {language === 'vi' ? 'Xác nhận xóa?' : 'Confirm Delete?'}
                          </TactileButton>
                        ) : (
                          <TactileButton
                            variant="ghost"
                            size="sm"
                            icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                            onClick={() => setConfirmDeleteId(selectedInstance.id)}
                          >
                            {language === 'vi' ? 'Xóa hồ sơ' : 'Delete'}
                          </TactileButton>
                        )}
                      </div>

                      <TactileButton
                        variant="primary"
                        size="sm"
                        onClick={async () => {
                          try {
                            await updateInstance({
                              instanceId: selectedInstance.id,
                              name: editName.trim() || selectedInstance.name,
                              ramMb: editRamMb,
                              jvmPreset: editJvmPreset,
                              loader: editLoader,
                              loaderVersion: editLoaderVersion,
                              icon: editIconDraft === null ? undefined : editIconDraft,
                            });
                            setActionMsg({
                              type: 'ok',
                              text: language === 'vi' ? 'Đã lưu cài đặt hồ sơ!' : 'Saved profile settings!',
                            });
                          } catch (err) {
                            setActionMsg({ type: 'err', text: err instanceof Error ? err.message : String(err) });
                          }
                        }}
                      >
                        {language === 'vi' ? 'Lưu thay đổi' : 'Save Changes'}
                      </TactileButton>
                    </div>
                  </div>
                </div>
              )}
              </div>
              </div>
              )}

              {/* RIGHT DOCKED SUMMARY INSPECTOR (clean Lunar-style panel in both Grid & Detail views) */}
              <div
                className={
                  instanceSettingsOpen
                    ? 'w-full lg:w-[336px] xl:w-[368px] shrink-0 h-full min-h-0 rounded-2xl overflow-hidden flex flex-col'
                    : 'flex flex-1 min-h-0 flex-col'
                }
                style={
                  instanceSettingsOpen
                    ? {
                        background: 'var(--ui-bg-surface)',
                        border: '1px solid var(--ui-border-color)',
                        boxShadow: 'var(--ui-shadow-card)',
                      }
                    : undefined
                }
              >
                {/* Cover Card */}
                {(() => {
                  const previewEra = !instanceSettingsOpen ? selectedCatalogEra : null;
                  const previewAetherium = !instanceSettingsOpen ? selectedAetheriumPack : null;
                  const activeEra =
                    !previewAetherium
                      ? previewEra ??
                        (selectedInstance?.loader === 'Vanilla'
                          ? findVanillaEraForVersion(selectedInstance.mc_version)
                          : null)
                      : null;
                  const branchVersions = activeEra
                    ? getVersionsForEra(activeEra, releaseVersions)
                    : [];
                  const chosenSubVersion = activeEra
                    ? previewEra
                      ? eraVersionSelection[activeEra.id] ??
                        instances.find(
                          (i) =>
                            i.loader === 'Vanilla' &&
                            matchesEraBranch(i.mc_version, activeEra.branchPrefix),
                        )?.mc_version ??
                        branchVersions[0] ??
                        activeEra.mcVersion
                      : selectedInstance?.mc_version ?? branchVersions[0] ?? activeEra.mcVersion
                    : previewAetherium
                      ? previewAetherium.mcVersion
                      : selectedInstance?.mc_version ?? '';
                  const matchedVanillaInst = activeEra
                    ? instances.find(
                        (i) => i.loader === 'Vanilla' && i.mc_version === chosenSubVersion,
                      ) ?? null
                    : null;
                  const matchedAetheriumInst = previewAetherium
                    ? instances.find(
                        (i) =>
                          i.id === previewAetherium.id ||
                          i.name.trim().toLowerCase() === previewAetherium.name.trim().toLowerCase(),
                      ) ?? null
                    : null;
                  const targetInst = previewAetherium
                    ? matchedAetheriumInst
                    : activeEra
                      ? matchedVanillaInst
                      : selectedInstance;
                  const showAetheriumInstall = Boolean(previewAetherium && !matchedAetheriumInst);
                  const showInstallAction = Boolean(activeEra && !matchedVanillaInst);
                  const coverBg = previewAetherium
                    ? getPosterVisual(previewAetherium.mcVersion, previewAetherium.loader).gradient
                    : activeEra
                      ? activeEra.gradient
                      : selVisual.gradient;
                  const coverImg = previewAetherium
                    ? previewAetherium.iconUrl
                    : activeEra
                      ? activeEra.bannerUrl
                      : selIconSrc;
                  const displayTitle = previewAetherium
                    ? previewAetherium.name
                    : activeEra
                      ? matchedVanillaInst
                        ? matchedVanillaInst.name
                        : activeEra.title
                      : selectedInstance?.name ?? '';
                  const displayLoader: ModLoaderType = previewAetherium
                    ? previewAetherium.loader
                    : activeEra
                      ? 'Vanilla'
                      : selectedInstance?.loader ?? 'Vanilla';
                  const displayVersion = chosenSubVersion;
                  const displayDesc = previewAetherium
                    ? language === 'vi'
                      ? previewAetherium.descriptionVi
                      : previewAetherium.descriptionEn
                    : activeEra
                      ? language === 'vi'
                        ? activeEra.descriptionVi
                        : activeEra.descriptionEn
                      : selectedInstance
                        ? language === 'vi'
                          ? `Hồ sơ Minecraft ${selectedInstance.mc_version} (${selectedInstance.loader}) với ${mods.length} mod, ${(selectedInstance.ram_mb / 1024).toFixed(1)} GB RAM.`
                          : `Minecraft ${selectedInstance.mc_version} (${selectedInstance.loader}) profile with ${mods.length} mods and ${(selectedInstance.ram_mb / 1024).toFixed(1)} GB RAM.`
                        : '';
                  const isRunningTarget =
                    targetInst !== null &&
                    runningPid !== null &&
                    selectedInstance?.id === targetInst.id;

                  return (
                    <>
                      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 flex flex-col gap-3.5">
                        <div
                          className="relative aspect-[16/9] w-full shrink-0 rounded-xl overflow-hidden flex items-end p-3"
                          style={{ background: coverBg }}
                        >
                          {coverImg && (
                            <img
                              src={coverImg}
                              alt={displayTitle}
                              className="absolute inset-0 h-full w-full object-cover"
                            />
                          )}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
                          />
                          <span className="relative z-10 text-[11px] font-bold text-white/95 drop-shadow truncate">
                            {activeEra ? activeEra.era : selVisual.era}
                          </span>
                        </div>

                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <AetheriumIcon name={getLoaderIconName(displayLoader)} className="h-5 w-5 shrink-0" />
                            <h3 className="font-display text-lg font-extrabold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                              {displayTitle}
                            </h3>
                          </div>

                          {targetInst && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
                              <span>{formatPlayTime(targetInst.play_time_seconds)}</span>
                              {!activeEra && (
                                <>
                                  <span>•</span>
                                  <span>{mods.length} mods</span>
                                </>
                              )}
                              <span>•</span>
                              <span>{(targetInst.ram_mb / 1024).toFixed(1)} GB RAM</span>
                            </div>
                          )}

                          <p className="text-xs leading-relaxed mt-1" style={{ color: 'var(--ui-text-secondary)' }}>
                            {displayDesc}
                          </p>
                        </div>

                        <div className="mt-auto pt-3 flex flex-col gap-2.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span style={{ color: 'var(--ui-text-muted)' }}>
                              {language === 'vi' ? 'Phiên bản' : 'Version'}
                            </span>
                            {activeEra && branchVersions.length > 0 ? (
                              <div className="relative inline-flex items-center">
                                <select
                                  aria-label={language === 'vi' ? 'Chọn phiên bản Vanilla' : 'Select Vanilla version'}
                                  value={displayVersion}
                                  onChange={(e) => {
                                    const nextVer = e.target.value;
                                    setEraVersionSelection((prev) => ({
                                      ...prev,
                                      [activeEra.id]: nextVer,
                                    }));
                                    const instForVer = instances.find(
                                      (i) => i.loader === 'Vanilla' && i.mc_version === nextVer,
                                    );
                                    if (instForVer) {
                                      selectInstance(instForVer.id);
                                      setSelectedCatalogEra(null);
                                    } else {
                                      setSelectedCatalogEra(activeEra);
                                    }
                                  }}
                                  className="appearance-none cursor-pointer rounded-lg pl-2.5 pr-7 py-1 font-mono-tech text-[11px] font-bold transition-colors focus:outline-none focus:ring-1 focus:ring-[var(--ui-accent)]"
                                  style={{
                                    background: 'var(--ui-bg-elevated)',
                                    border: '1px solid var(--ui-border-strong)',
                                    color: 'var(--ui-text-primary)',
                                  }}
                                >
                                  {branchVersions.map((ver) => {
                                    const installed = instances.some(
                                      (i) => i.loader === 'Vanilla' && i.mc_version === ver,
                                    );
                                    return (
                                      <option
                                        key={ver}
                                        value={ver}
                                        style={{
                                          background: 'var(--ui-bg-surface)',
                                          color: 'var(--ui-text-primary)',
                                        }}
                                      >
                                        {installed ? `${ver} ✓` : ver}
                                      </option>
                                    );
                                  })}
                                </select>
                                <ChevronDown
                                  className="pointer-events-none absolute right-2 h-3 w-3 opacity-70"
                                  style={{ color: 'var(--ui-text-secondary)' }}
                                />
                              </div>
                            ) : (
                              <span
                                className="rounded-lg px-2.5 py-1 font-mono-tech text-[11px] font-bold"
                                style={{
                                  background: 'var(--ui-bg-elevated)',
                                  border: '1px solid var(--ui-border-color)',
                                  color: 'var(--ui-text-primary)',
                                }}
                              >
                                {displayVersion}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span style={{ color: 'var(--ui-text-muted)' }}>Loader</span>
                            <span
                              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold"
                              style={{
                                background: 'var(--ui-bg-elevated)',
                                border: '1px solid var(--ui-accent)',
                                color: 'var(--ui-accent)',
                              }}
                            >
                              <AetheriumIcon name={getLoaderIconName(displayLoader)} className="h-3.5 w-3.5" />
                              <span>{displayLoader}</span>
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* BOTTOM PINNED LAUNCH DOCK (Lunar-style) */}
                      <div
                        className="shrink-0 border-t p-3 flex flex-col gap-2"
                        style={{
                          borderColor: 'var(--ui-border-color)',
                          background: 'var(--ui-bg-elevated)',
                        }}
                      >
                        {targetInst && !showInstallAction && (
                          <div
                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px]"
                            style={{
                              background: 'var(--ui-bg-surface)',
                              border: '1px solid var(--ui-border-color)',
                              color: 'var(--ui-success)',
                            }}
                          >
                            <span className="inline-flex items-center gap-1.5 font-medium truncate">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">
                                {language === 'vi' ? 'Hồ sơ riêng biệt' : 'Isolated folder'}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => tauriClient.openInstanceFolder(targetInst.id).catch(() => {})}
                              title={language === 'vi' ? 'Mở thư mục' : 'Open folder'}
                              className="p-0.5 hover:opacity-80"
                              style={{ color: 'var(--ui-text-secondary)' }}
                            >
                              <AetheriumIcon name="folder" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          {instanceSettingsOpen ? (
                            <button
                              type="button"
                              onClick={() => setInstanceSettingsOpen(false)}
                              title={language === 'vi' ? 'Quay lại danh sách' : 'Back to profiles'}
                              aria-label={language === 'vi' ? 'Quay lại danh sách' : 'Back to profiles'}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--ui-bg-hover)]"
                              style={{
                                background: 'var(--ui-bg-surface)',
                                border: '1px solid var(--ui-border-color)',
                                color: 'var(--ui-text-primary)',
                              }}
                            >
                              <ArrowLeft className="h-4 w-4" />
                            </button>
                          ) : targetInst && !showInstallAction ? (
                            <button
                              type="button"
                              onClick={() => {
                                selectInstance(targetInst.id);
                                setSelectedCatalogEra(null);
                                setInspectorTab('mods');
                                setInstanceSettingsOpen(true);
                              }}
                              title={language === 'vi' ? 'Mở menu quản lý & cài đặt hồ sơ' : 'Open instance settings menu'}
                              aria-label={language === 'vi' ? 'Cài đặt hồ sơ' : 'Configure profile'}
                              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors hover:bg-[var(--ui-bg-hover)]"
                              style={{
                                background: 'var(--ui-bg-surface)',
                                border: '1px solid var(--ui-border-color)',
                                color: 'var(--ui-text-primary)',
                              }}
                            >
                              <AetheriumIcon name="settings" className="h-4 w-4" />
                            </button>
                          ) : null}

                          {showAetheriumInstall && previewAetherium ? (
                            <button
                              type="button"
                              disabled={Boolean(installingAetherium)}
                              onClick={() => void handleInstallAetheriumPack(previewAetherium, true)}
                              className="ui-btn ui-btn-play h-10 flex-1 rounded-xl text-sm font-bold"
                            >
                              {installingAetherium?.id === previewAetherium.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <AetheriumIcon name="download" className="h-4 w-4" />
                              )}
                              <span>
                                {installingAetherium?.id === previewAetherium.id
                                  ? language === 'vi'
                                    ? `Đang tải ${installingAetherium.done}/${installingAetherium.total}...`
                                    : `Downloading ${installingAetherium.done}/${installingAetherium.total}...`
                                  : language === 'vi'
                                    ? 'Tải về & chơi'
                                    : 'Download & Play'}
                              </span>
                            </button>
                          ) : showInstallAction && activeEra ? (
                            <button
                              type="button"
                              disabled={installingCatalogId === activeEra.id}
                              onClick={() => handleInstallCatalogEra(activeEra, chosenSubVersion)}
                              className="ui-btn ui-btn-play h-10 flex-1 rounded-xl text-sm font-bold"
                            >
                              <AetheriumIcon name="download" className="h-4 w-4" />
                              <span>
                                {installingCatalogId === activeEra.id
                                  ? language === 'vi'
                                    ? 'Đang tạo...'
                                    : 'Creating...'
                                  : language === 'vi'
                                    ? `Cài Vanilla ${chosenSubVersion}`
                                    : `Install Vanilla ${chosenSubVersion}`}
                              </span>
                            </button>
                          ) : isRunningTarget ? (
                            <button
                              type="button"
                              onClick={() => stopRunningInstance()}
                              className="ui-btn ui-btn-danger h-10 flex-1 rounded-xl text-sm font-bold"
                            >
                              <AetheriumIcon name="stop" tone="cta" className="h-3.5 w-3.5" />
                              <span>{language === 'vi' ? 'Dừng game' : 'Stop Game'}</span>
                            </button>
                          ) : targetInst ? (
                            <button
                              type="button"
                              disabled={!activeAccount || isLaunching}
                              onClick={() => {
                                selectInstance(targetInst.id);
                                launchInstance(targetInst.id);
                              }}
                              className="ui-btn ui-btn-play h-10 flex-1 rounded-xl text-sm font-bold"
                            >
                              <AetheriumIcon name="play" tone="cta" className="h-4 w-4" />
                              <span>
                                {isLaunching
                                  ? language === 'vi'
                                    ? 'Đang mở...'
                                    : 'Launching...'
                                  : language === 'vi'
                                    ? 'Khởi chạy'
                                    : 'Launch'}
                              </span>
                            </button>
                          ) : null}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>
            </>
            );
          })() : (
            <div className="py-20 px-6 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {translate(language, 'dashboard.noInstanceSelected')}
            </div>
          )}
        </aside>
      </div>

      {/* Create Instance Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(6px)' }}
        >
          <UiverseCard
            elevated
            prismatic
            padding="lg"
            className="w-full max-w-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">
                {translate(language, 'instances.createNew')}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 opacity-70 hover:opacity-100"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">
                  {translate(language, 'instances.instanceName')}
                </span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="My Survival 1.21.4"
                  className="ui-input text-sm"
                />
              </label>

              {/* MC Version Category & Select */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {translate(language, 'instances.mcVersion')}
                  </span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'release', label: 'Release' },
                        { id: 'snapshot', label: 'Snapshot' },
                        { id: 'old', label: 'Old' },
                      ] as const
                    ).map((grp) => (
                      <TactileButton
                        key={grp.id}
                        variant={versionGroup === grp.id ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => setVersionGroup(grp.id)}
                      >
                        {grp.label}
                      </TactileButton>
                    ))}
                  </div>
                </div>
                <UiverseSelect
                  ariaLabel="Minecraft Version"
                  value={newMcVersion}
                  onChange={setNewMcVersion}
                  options={mcVersions.map((v) => ({
                    value: v.id,
                    label: `${v.id} (${v.version_type})`,
                  }))}
                  className="w-full"
                />
              </div>

              {/* Mod Loader Selection */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold">
                  {translate(language, 'instances.modLoader')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {LOADERS.map((ldr) => (
                    <TactileButton
                      key={ldr}
                      variant={newLoader === ldr ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => setNewLoader(ldr)}
                    >
                      {ldr}
                    </TactileButton>
                  ))}
                </div>
              </div>

              {newLoader !== 'Vanilla' && (
                <div className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold">
                    {translate(language, 'instances.loaderVersion')}
                  </span>
                  <UiverseSelect
                    ariaLabel="Loader Version"
                    value={newLoaderVersion}
                    onChange={setNewLoaderVersion}
                    options={
                      loaderVersions.length > 0
                        ? loaderVersions.map((lv) => ({
                            value: lv.version,
                            label: `${lv.version} ${lv.stable ? '(Stable)' : '(Beta)'}`,
                          }))
                        : [{ value: '', label: 'Latest Compatible' }]
                    }
                    className="w-full"
                  />
                </div>
              )}

              {/* RAM Slider */}
              <label className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold">
                    {translate(language, 'instances.ramMb')}
                  </span>
                  <span className="font-mono-tech font-bold">{newRamMb} MB</span>
                </div>
                <input
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
                  value={newRamMb}
                  onChange={(e) => setNewRamMb(Number(e.target.value))}
                  className="ui-slider"
                />
              </label>

              {/* JVM Optimizer Preset */}
              <div className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">
                  {translate(language, 'instances.jvmPreset')}
                </span>
                <UiverseSelect
                  ariaLabel="Create Instance JVM Preset"
                  value={newJvmPreset}
                  onChange={(val) => setNewJvmPreset(val as JvmPreset)}
                  options={JVM_PRESETS.map((p) => ({ value: p, label: p }))}
                  className="w-full"
                />
              </div>

              {newLoader === 'Fabric' && (
                <div className="ui-panel p-3 flex flex-col gap-1" style={{ borderRadius: 'var(--ui-radius-control)' }}>
                  <UiverseToggle
                    checked={newEnableCompanion}
                    onChange={setNewEnableCompanion}
                    label={
                      language === 'vi'
                        ? 'Tích hợp Aetherium Built-in Mod (HUD Editor, Mod Manager & QoL)'
                        : 'Enable Aetherium Built-in Mod (HUD Editor, Mod Manager & QoL)'
                    }
                  />
                  <span className="text-[11px] opacity-70 pl-1">
                    {newMcVersion === '26.3' || newMcVersion.startsWith('26.3.')
                      ? (language === 'vi'
                          ? 'Sẵn sàng cho Fabric 26.3 (tự cài khi nhấn Chơi, phím Right Shift).'
                          : 'Ready for Fabric 26.3 (auto-installed on launch, Right Shift key).')
                      : (language === 'vi'
                          ? 'MVP hiện hỗ trợ Fabric 26.3; các bản khác sẽ tự động bật khi bổ sung Stonecutter.'
                          : 'MVP currently targets Fabric 26.3; other versions activate once Stonecutter is added.')}
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                <TactileButton
                  variant="ghost"
                  size="md"
                  onClick={() => setCreateOpen(false)}
                >
                  {language === 'vi' ? 'Hủy' : 'Cancel'}
                </TactileButton>
                <TactileButton
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={creating}
                  icon={<Plus className="h-4 w-4" />}
                >
                  {translate(language, 'instances.create')}
                </TactileButton>
              </div>
            </form>
          </UiverseCard>
        </div>
      )}

      {/* Screenshot Lightbox Preview Modal */}
      {previewShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.78)', backdropFilter: 'blur(6px)' }}
          onClick={() => setPreviewShot(null)}
        >
          <UiverseCard
            elevated
            padding="md"
            className="max-w-3xl w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-xs font-semibold truncate">
                {previewShot.file_name} ({formatBytes(previewShot.size_bytes)})
              </span>
              <button
                type="button"
                onClick={() => setPreviewShot(null)}
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewShot.data_url && (
              <img
                src={previewShot.data_url}
                alt={previewShot.file_name}
                className="max-h-[70vh] w-full object-contain"
                style={{ borderRadius: 'var(--ui-radius-control)' }}
              />
            )}
          </UiverseCard>
        </div>
      )}
    </div>
  );
};
