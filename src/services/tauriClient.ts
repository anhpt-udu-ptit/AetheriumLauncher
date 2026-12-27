import { convertFileSrc, invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AccountProfile,
  CrashAnalysisReport,
  DeviceCodeResponse,
  DownloadTaskProgress,
  InstalledModFile,
  InstanceConfig,
  JavaInstallation,
  JvmPreset,
  LauncherSettings,
  LoaderVersionEntry,
  McVersionEntry,
  ModLoaderType,
  QuickPlayTarget,
  ScreenshotInfo,
  ServerEntry,
  SkinVariant,
  WorldBackupInfo,
  WorldInfo,
  ModScanReport,
  ProcessTelemetry,
  MinecraftOptionsSummary,
  ContentItem,
  ContentProjectDetails,
  ContentProjectVersion,
  ContentSearchFilters,
  CurseForgeCategoryItem,
  UpdateCheckResult,
  UpdaterProgressPayload,
  HardwareProfile,
  AutoTuneRecommendation,
  PerfPresetId,
  JvmFlagValidationResult,
  OsBoostStatus,
  PerfComparisonSummary,
  JavaVendorSource,
  TranslateInstanceOptions,
  TranslateScanSummary,
  TranslateProgressPayload,
  TranslateInstanceResult,
  MojangCosmeticsProfile,
  PlayActivitySummary,
  PlayerServerStatsReport,
  MojangSkinLookupResult,
  SavedSkinOutfit,
  GlobalServerItem,
  GlobalServerSearchResponse,
  SystemMediaAction,
  SystemMediaSession,
} from '../types';

const MOCK_STORAGE_KEY = 'aethercraft_mock_state_v1';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || isTauri();
}

interface MockState {
  settings: LauncherSettings;
  accounts: AccountProfile[];
  activeAccountId: string | null;
  instances: InstanceConfig[];
  javaList: JavaInstallation[];
  modsByInstance: Record<string, InstalledModFile[]>;
  worldsByInstance: Record<string, WorldInfo[]>;
  serversByInstance: Record<string, ServerEntry[]>;
  screenshotsByInstance: Record<string, ScreenshotInfo[]>;
}

function createInitialMockState(): MockState {
  return {
    settings: {
      data_root: 'C:\\Users\\Player\\AppData\\Roaming\\mc-launcher',
      default_ram_mb: 4096,
      default_jvm_preset: 'AikarG1GC',
      concurrent_downloads: 16,
      language: 'vi',
      active_ui_kit: 'aether-prismatic',
      custom_theme_tokens: {},
      microsoft_client_id: null,
      curseforge_api_key: null,
      close_launcher_on_play: false,
      auto_check_updates: true,
      preferred_installer_type: 'msi',
      update_repo: 'anhpt-udu-ptit/AetheriumLauncher',
      seasonal_effect: 'auto',
      seasonal_intensity: 'balanced',
    },
    accounts: [],
    activeAccountId: null,
    instances: [
      {
        id: 'fabric-1-21-4',
        name: 'Survival SMP (Fabric)',
        mc_version: '1.21.4',
        loader: 'Fabric',
        loader_version: '0.16.10',
        icon: null,
        java_path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-21\\bin\\javaw.exe',
        ram_mb: 4096,
        jvm_preset: 'AikarG1GC',
        custom_jvm_args: [],
        resolution_width: 1280,
        resolution_height: 720,
        last_played: new Date().toISOString(),
        play_time_seconds: 14520,
        created_at: new Date().toISOString(),
      },
      {
        id: 'neoforge-1-21-1',
        name: 'Create Industrial (NeoForge)',
        mc_version: '1.21.1',
        loader: 'NeoForge',
        loader_version: '21.1.119',
        icon: null,
        java_path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-21\\bin\\javaw.exe',
        ram_mb: 6144,
        jvm_preset: 'GenerationalZGC',
        custom_jvm_args: [],
        resolution_width: 1920,
        resolution_height: 1080,
        last_played: null,
        play_time_seconds: 5400,
        created_at: new Date().toISOString(),
      },
      {
        id: 'vanilla-1-20-4',
        name: 'Pure Survival 1.20.4',
        mc_version: '1.20.4',
        loader: 'Vanilla',
        loader_version: null,
        icon: null,
        java_path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-17\\bin\\javaw.exe',
        ram_mb: 2048,
        jvm_preset: 'Standard',
        custom_jvm_args: [],
        resolution_width: 1280,
        resolution_height: 720,
        last_played: null,
        play_time_seconds: 1200,
        created_at: new Date().toISOString(),
      },
    ],
    javaList: [
      {
        path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-21.0.5\\bin\\javaw.exe',
        version: '21.0.5',
        major_version: 21,
        arch: 'x64',
        vendor: 'Eclipse Temurin',
        is_managed: true,
      },
      {
        path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-17.0.13\\bin\\javaw.exe',
        version: '17.0.13',
        major_version: 17,
        arch: 'x64',
        vendor: 'Eclipse Temurin',
        is_managed: true,
      },
      {
        path: 'C:\\Program Files\\Eclipse Adoptium\\jdk-8u432\\bin\\javaw.exe',
        version: '1.8.0_432',
        major_version: 8,
        arch: 'x64',
        vendor: 'Eclipse Temurin',
        is_managed: false,
      },
    ],
    modsByInstance: {
      'fabric-1-21-4': [
        {
          file_name: 'fabric-api-0.114.0+1.21.4.jar',
          enabled: true,
          size_bytes: 2145280,
          sha1: 'a1b2c3d4e5f6',
          update_available: false,
          latest_version_id: 'v0.114.0',
          latest_file_url: null,
        },
        {
          file_name: 'sodium-fabric-0.6.5+mc1.21.4.jar',
          enabled: true,
          size_bytes: 1245184,
          sha1: 'f6e5d4c3b2a1',
          update_available: true,
          latest_version_id: '0.6.6+mc1.21.4',
          latest_file_url: 'https://cdn.modrinth.com/data/AANobbMI/versions/latest',
        },
        {
          file_name: 'iris-fabric-1.8.5+mc1.21.4.jar',
          enabled: true,
          size_bytes: 3014656,
          sha1: '112233445566',
          update_available: false,
          latest_version_id: '1.8.5',
          latest_file_url: null,
        },
      ],
    },
    worldsByInstance: {
      'fabric-1-21-4': [
        {
          folder_name: 'New_Survival_2026',
          display_name: 'Survival Citadel',
          last_played: new Date().toISOString(),
          size_bytes: 48_234_496,
          icon_base64: null,
        },
        {
          folder_name: 'Redstone_Lab',
          display_name: 'Redstone Test Lab',
          last_played: null,
          size_bytes: 12_582_912,
          icon_base64: null,
        },
      ],
    },
    serversByInstance: {
      'fabric-1-21-4': [
        {
          name: 'Hypixel Network',
          address: 'mc.hypixel.net',
          online: true,
          players_online: 34210,
          players_max: 200000,
          latency_ms: 42,
          motd: 'Hypixel Network [1.8-1.21] — SkyBlock & BedWars',
        },
        {
          name: 'Local SMP Realm',
          address: '127.0.0.1:25565',
          online: true,
          players_online: 3,
          players_max: 20,
          latency_ms: 4,
          motd: 'Friends Survival SMP',
        },
      ],
    },
    screenshotsByInstance: {},
  };
}

function loadMockState(): MockState {
  if (typeof localStorage === 'undefined') {
    return createInitialMockState();
  }
  try {
    const raw = localStorage.getItem(MOCK_STORAGE_KEY);
    if (!raw) {
      const initial = createInitialMockState();
      localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return { ...createInitialMockState(), ...JSON.parse(raw) };
  } catch {
    return createInitialMockState();
  }
}

function saveMockState(state: MockState): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(MOCK_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota exceeded in browser preview
  }
}

const CURATED_MC_VERSIONS: McVersionEntry[] = [
  { id: '1.21.4', version_type: 'release', url: '', release_time: '2024-12-03T00:00:00Z' },
  { id: '1.21.3', version_type: 'release', url: '', release_time: '2024-10-23T00:00:00Z' },
  { id: '1.21.1', version_type: 'release', url: '', release_time: '2024-08-08T00:00:00Z' },
  { id: '1.20.6', version_type: 'release', url: '', release_time: '2024-04-29T00:00:00Z' },
  { id: '1.20.4', version_type: 'release', url: '', release_time: '2023-12-07T00:00:00Z' },
  { id: '1.20.1', version_type: 'release', url: '', release_time: '2023-06-12T00:00:00Z' },
  { id: '1.19.4', version_type: 'release', url: '', release_time: '2023-03-14T00:00:00Z' },
  { id: '1.18.2', version_type: 'release', url: '', release_time: '2022-02-28T00:00:00Z' },
  { id: '1.16.5', version_type: 'release', url: '', release_time: '2021-01-15T00:00:00Z' },
  { id: '1.12.2', version_type: 'release', url: '', release_time: '2017-09-18T00:00:00Z' },
  { id: '1.8.9', version_type: 'release', url: '', release_time: '2015-12-09T00:00:00Z' },
  { id: '25w08a', version_type: 'snapshot', url: '', release_time: '2025-02-19T00:00:00Z' },
  { id: '24w45a', version_type: 'snapshot', url: '', release_time: '2024-11-06T00:00:00Z' },
];

const CURATED_CONTENT_CATALOG: ContentItem[] = [
  {
    id: 'AANobbMI',
    slug: 'sodium',
    title: 'Sodium',
    description: 'Modern rendering engine and client-side optimization mod for Minecraft.',
    author: 'jellysquid3',
    downloads: 94_500_000,
    follows: 185_000,
    updated_at: '2025-02-12T10:00:00Z',
    client_side: 'required',
    server_side: 'unsupported',
    icon_url: 'https://cdn.modrinth.com/data/AANobbMI/icon.png',
    project_type: 'mod',
    source: 'Modrinth',
    latest_version_id: 'mc1.21.4-0.6.5',
    categories: ['optimization'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
    loaders: ['fabric', 'neoforge'],
  },
  {
    id: 'YL57xq9U',
    slug: 'iris',
    title: 'Iris Shaders',
    description: 'Modern shaders mod for Minecraft intended to be compatible with existing OptiFine shader packs.',
    author: 'coderbot',
    downloads: 61_200_000,
    follows: 142_000,
    updated_at: '2025-02-10T10:00:00Z',
    client_side: 'required',
    server_side: 'unsupported',
    icon_url: 'https://cdn.modrinth.com/data/YL57xq9U/icon.png',
    project_type: 'mod',
    source: 'Modrinth',
    latest_version_id: '1.8.5+1.21.4',
    categories: ['optimization', 'utility'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
    loaders: ['fabric', 'neoforge'],
  },
  {
    id: 'P7dR8mSH',
    slug: 'fabric-api',
    title: 'Fabric API',
    description: 'Essential hooks and APIs for Fabric mods.',
    author: 'modmuss50',
    downloads: 132_000_000,
    follows: 98_000,
    updated_at: '2025-02-15T10:00:00Z',
    client_side: 'optional',
    server_side: 'optional',
    icon_url: 'https://cdn.modrinth.com/data/P7dR8mSH/icon.png',
    project_type: 'mod',
    source: 'Modrinth',
    latest_version_id: '0.114.0+1.21.4',
    categories: ['library'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
    loaders: ['fabric'],
  },
  {
    id: 'gvQqBUqZ',
    slug: 'lithium',
    title: 'Lithium',
    description: 'General-purpose optimization mod improving game physics, mob AI, and chunk ticking.',
    author: 'jellysquid3',
    downloads: 68_900_000,
    follows: 110_000,
    updated_at: '2025-02-11T10:00:00Z',
    client_side: 'optional',
    server_side: 'optional',
    icon_url: 'https://cdn.modrinth.com/data/gvQqBUqZ/icon.png',
    project_type: 'mod',
    source: 'Modrinth',
    latest_version_id: 'mc1.21.4-0.14.7',
    categories: ['optimization'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
    loaders: ['fabric', 'neoforge'],
  },
  {
    id: '1KVo5zza',
    slug: 'fabulously-optimized',
    title: 'Fabulously Optimized',
    description: 'A simple Fabric modpack focused on performance and graphics enhancements.',
    author: 'robotkoer',
    downloads: 18_400_000,
    follows: 52_000,
    updated_at: '2025-02-14T10:00:00Z',
    client_side: 'required',
    server_side: 'optional',
    icon_url: null,
    project_type: 'modpack',
    source: 'Modrinth',
    latest_version_id: '6.3.0',
    categories: ['optimization', 'lightweight'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4'],
    loaders: ['fabric'],
  },
  {
    id: 'HVnmMxH1',
    slug: 'complementary-reimagined',
    title: 'Complementary Shaders - Reimagined',
    description: 'Preserves the distinct Minecraft visual identity with crisp shadows, water, and lighting.',
    author: 'EminGT',
    downloads: 24_100_000,
    follows: 78_000,
    updated_at: '2025-02-09T10:00:00Z',
    client_side: 'required',
    server_side: 'unsupported',
    icon_url: null,
    project_type: 'shader',
    source: 'Modrinth',
    latest_version_id: 'r5.4',
    categories: ['atmosphere', 'vanilla-like', 'high', 'medium'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4'],
    loaders: ['iris', 'optifine'],
  },
  {
    id: 'faithful-32x',
    slug: 'faithful-32x',
    title: 'Faithful 32x',
    description: 'Double-resolution vanilla Minecraft textures preserving the classic pixel charm.',
    author: 'Faithful Team',
    downloads: 14_700_000,
    follows: 41_000,
    updated_at: '2025-02-01T10:00:00Z',
    client_side: 'required',
    server_side: 'optional',
    icon_url: null,
    project_type: 'resourcepack',
    source: 'Modrinth',
    latest_version_id: '1.21.4',
    categories: ['vanilla-like', '32x'],
    game_versions: ['1.21.4', '1.21.1', '1.20.4', '1.20.1'],
    loaders: [],
  },
];

// Minimal browser-only preview fallback; Tauri runtime invokes `preview_jvm_flags` in Rust.
export function buildJvmFlagsPreview(
  preset: JvmPreset,
  ramMb: number,
  javaMajor: number,
  customArgs: string[] = [],
): string[] {
  const ram = Math.max(512, ramMb);
  const xms = preset === 'Standard' || preset === 'Custom' ? Math.max(512, Math.min(ram, 1024)) : ram;
  const gcFlag =
    preset === 'GenerationalZGC' && javaMajor >= 21
      ? '-XX:+UseZGC'
      : preset === 'Shenandoah' && javaMajor >= 17
        ? '-XX:+UseShenandoahGC'
        : preset === 'Custom'
          ? null
          : '-XX:+UseG1GC';
  const flags = [`-Xms${xms}M`, `-Xmx${ram}M`];
  if (gcFlag) flags.push(gcFlag);
  for (const arg of customArgs) {
    const trimmed = arg.trim();
    if (trimmed) flags.push(trimmed);
  }
  return flags;
}

export function analyzeCrashSimulated(
  type: 'java' | 'oom' | 'mixin' | 'dependency' | 'jvm',
): CrashAnalysisReport {
  switch (type) {
    case 'jvm':
      return {
        error_code: 1,
        category: 'JVM_FLAG_ERROR',
        summary_vi:
          'Lỗi cờ JVM/GC hoặc cấu hình bộ nhớ không tương thích với phiên bản Java hiện tại. Chế độ An toàn (Safe Fallback) đã được kích hoạt.',
        summary_en:
          'Incompatible JVM/GC flag or heap configuration detected. Safe Fallback Mode has been armed.',
        causes: [
          "Unrecognized VM option 'ZGenerational' or conflicting GC flags",
          'Could not create the Java Virtual Machine',
        ],
        recommendations: [
          'Nhấn CHƠI lại để chạy ở Safe Fallback Mode hoặc đặt lại cờ JVM sang PvpLowLatency / Reset JVM flags to PvpLowLatency.',
        ],
        offending_mods: [],
        raw_excerpt:
          "Unrecognized VM option 'ZGenerational'\nError: Could not create the Java Virtual Machine.",
      };
    case 'java':
      return {
        error_code: 1,
        category: 'JAVA_VERSION_MISMATCH',
        summary_vi:
          'Phiên bản Java hiện tại không tương thích với Minecraft hoặc mod đang cài (cần Java 21 trở lên).',
        summary_en:
          'The current Java runtime is too old for this Minecraft version or installed mods (requires Java 21 or newer).',
        causes: [
          'java.lang.UnsupportedClassVersionError detected in runtime log',
          'Class file version 65.0 requires Java 21 runtime support',
        ],
        recommendations: [
          'Chuyển sang Java 21 trong Cài đặt Instance hoặc tải tự động tại Cài đặt / Switch to Java 21 in Settings.',
        ],
        offending_mods: [],
        raw_excerpt:
          'Exception in thread "main" java.lang.UnsupportedClassVersionError: net/minecraft/bundler/Main has been compiled by a more recent version of the Java Runtime (class file version 65.0)',
      };
    case 'oom':
      return {
        error_code: -1,
        category: 'OUT_OF_MEMORY',
        summary_vi:
          'Minecraft bị tràn bộ nhớ RAM (OutOfMemoryError) khi tải modpack hoặc thế giới.',
        summary_en:
          'Minecraft ran out of allocated JVM memory (OutOfMemoryError).',
        causes: [
          'Allocated -Xmx RAM is insufficient for loaded mods/resource packs',
          'Java Heap Space exceeded during chunk meshing',
        ],
        recommendations: [
          'Tăng mức RAM cấp phát lên 4096 MB – 8192 MB trong cấu hình Instance / Increase RAM allocation.',
          'Sử dụng Preset JVM AikarG1GC hoặc GenerationalZGC / Switch to AikarG1GC or GenerationalZGC.',
        ],
        offending_mods: [],
        raw_excerpt:
          '[Render thread/ERROR]: Caught exception: java.lang.OutOfMemoryError: Java heap space',
      };
    case 'mixin':
      return {
        error_code: 1,
        category: 'MIXIN_CONFLICT',
        summary_vi:
          'Xung đột Mixin giữa các mod hoặc giữa mod với phiên bản Minecraft/Loader.',
        summary_en:
          'A Mixin injection or transformation conflict occurred between mods or game bytecode.',
        causes: [
          'MixinTransformerError during class transformation',
          'Critical injection failure in sodium-fabric-0.6.5+mc1.21.4.jar',
        ],
        recommendations: [
          'Kiểm tra danh sách mod nghi vấn bên dưới và thử tạm tắt từng mod trong tab Mods / Disable suspected mod temporarily.',
          'Cập nhật toàn bộ mod lên bản mới nhất / Batch update mods.',
        ],
        offending_mods: ['sodium-fabric-0.6.5+mc1.21.4.jar', 'sodium'],
        raw_excerpt:
          'org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: Critical injection failure from mod sodium in sodium-fabric-0.6.5+mc1.21.4.jar',
      };
    case 'dependency':
    default:
      return {
        error_code: 1,
        category: 'MOD_DEPENDENCY_ERROR',
        summary_vi:
          'Thiếu mod phụ thuộc (dependency) hoặc phiên bản mod không tương thích với Loader/Minecraft.',
        summary_en:
          'Missing required mod dependencies or incompatible mod/loader versions detected.',
        causes: [
          'ModResolutionException: Incompatible mods found',
          "Missing mandatory dependency 'fabric-api'",
        ],
        recommendations: [
          'Tìm và cài fabric-api trên tab Mods & Nội dung / Install fabric-api in Content Browser.',
        ],
        offending_mods: ['fabric-api'],
        raw_excerpt:
          "net.fabricmc.loader.impl.FormattedException: Mod resolution failed — Missing mod 'fabric-api'",
      };
  }
}

export async function getSettings(): Promise<LauncherSettings> {
  if (isTauriRuntime()) {
    return invoke<LauncherSettings>('get_settings');
  }
  return loadMockState().settings;
}

export async function updateSettings(
  settings: LauncherSettings,
): Promise<LauncherSettings> {
  if (isTauriRuntime()) {
    return invoke<LauncherSettings>('update_settings', { settings });
  }
  const state = loadMockState();
  state.settings = settings;
  saveMockState(state);
  return settings;
}

export async function listAccounts(): Promise<AccountProfile[]> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile[]>('list_accounts');
  }
  return loadMockState().accounts;
}

export async function loginMicrosoftPopup(): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('login_microsoft_popup');
  }
  const state = loadMockState();
  const profile: AccountProfile = {
    id: `ms-${Date.now()}`,
    username: 'AetheriumPlayer',
    uuid: '8667ba71-b85a-4004-af54-457a9734eed7',
    account_type: 'Microsoft',
    access_token: '',
    skin_variant: 'Classic',
  };
  state.accounts = [profile, ...state.accounts.filter((a) => a.uuid !== profile.uuid)];
  state.activeAccountId = profile.id;
  saveMockState(state);
  return profile;
}

export async function startMicrosoftDeviceLogin(
  clientId?: string | null,
): Promise<DeviceCodeResponse> {
  if (isTauriRuntime()) {
    return invoke<DeviceCodeResponse>('start_microsoft_device_login', {
      clientId: clientId ?? null,
    });
  }
  return {
    user_code: 'MC7X-92KP',
    device_code: `mock-device-${Date.now()}`,
    verification_uri: 'https://www.microsoft.com/link',
    expires_in: 900,
    interval: 5,
  };
}

export async function pollMicrosoftDeviceLogin(
  deviceCode: string,
  clientId?: string | null,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('poll_microsoft_device_login', {
      deviceCode,
      clientId: clientId ?? null,
    });
  }
  const state = loadMockState();
  const profile: AccountProfile = {
    id: `ms-${Date.now()}`,
    username: 'AlexOnline',
    uuid: '8667ba71-b85a-4004-af54-457a9734eed7',
    account_type: 'Microsoft',
    access_token: `ms-token-${deviceCode.slice(-6)}`,
    refresh_token: 'ms-refresh-demo',
    expires_at: Math.floor(Date.now() / 1000) + 86400,
    skin_url: null,
    cape_url: null,
    skin_variant: 'Slim',
  };
  state.accounts.push(profile);
  state.activeAccountId = profile.id;
  saveMockState(state);
  return profile;
}

export async function removeAccount(accountId: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('remove_account', { accountId });
    return;
  }
  const state = loadMockState();
  state.accounts = state.accounts.filter((a) => a.id !== accountId);
  if (state.activeAccountId === accountId) {
    state.activeAccountId = state.accounts[0]?.id ?? null;
  }
  saveMockState(state);
}

export async function setActiveAccount(accountId: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('set_active_account', { accountId });
    return;
  }
  const state = loadMockState();
  state.activeAccountId = accountId;
  saveMockState(state);
}

export async function updateAccountSkin(
  accountId: string,
  pngBase64: string,
  isCape: boolean,
  skinVariant?: SkinVariant,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('update_account_skin', {
      accountId,
      pngBase64,
      isCape,
      skinVariant: skinVariant ?? null,
    });
  }
  const state = loadMockState();
  const target = state.accounts.find((a) => a.id === accountId);
  if (!target) {
    throw new Error('Account not found');
  }
  const trimmed = pngBase64.trim();
  if (trimmed) {
    const dataUrl = trimmed.startsWith('data:')
      ? trimmed
      : `data:image/png;base64,${trimmed}`;
    if (isCape) {
      target.cape_url = dataUrl;
    } else {
      target.skin_url = dataUrl;
    }
  } else if (!skinVariant) {
    throw new Error('Skin PNG data cannot be empty');
  }
  if (skinVariant) {
    target.skin_variant = skinVariant;
  }
  saveMockState(state);
  return { ...target };
}

export async function cloneMojangSkin(
  accountId: string,
  mojangUsername: string,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('clone_mojang_skin', {
      accountId,
      mojangUsername,
    });
  }
  const state = loadMockState();
  const target = state.accounts.find((a) => a.id === accountId);
  if (!target) {
    throw new Error('Account not found');
  }
  // Use public Minotar/Crafthead CORS-friendly skin texture endpoints in browser preview
  const cleanUser = encodeURIComponent(mojangUsername.trim() || 'Notch');
  target.skin_url = `https://minotar.net/skin/${cleanUser}`;
  saveMockState(state);
  return { ...target };
}

export async function scanJavaInstallations(): Promise<JavaInstallation[]> {
  if (isTauriRuntime()) {
    return invoke<JavaInstallation[]>('scan_java_installations');
  }
  return loadMockState().javaList;
}

export async function installJavaRuntime(
  majorVersion: number,
): Promise<JavaInstallation> {
  if (isTauriRuntime()) {
    return invoke<JavaInstallation>('install_java_runtime', { majorVersion });
  }
  const state = loadMockState();
  const existing = state.javaList.find((j) => j.major_version === majorVersion);
  if (existing) return existing;
  const installed: JavaInstallation = {
    path: `C:\\Users\\Player\\AppData\\Roaming\\mc-launcher\\shared\\runtimes\\java-${majorVersion}\\bin\\javaw.exe`,
    version: `${majorVersion}.0.0`,
    major_version: majorVersion,
    arch: 'x64',
    vendor: 'Eclipse Temurin (Managed)',
    is_managed: true,
  };
  state.javaList.push(installed);
  saveMockState(state);
  return installed;
}

export async function listMcVersions(
  includeSnapshots = false,
): Promise<McVersionEntry[]> {
  if (isTauriRuntime()) {
    return invoke<McVersionEntry[]>('list_mc_versions', { includeSnapshots });
  }
  return includeSnapshots
    ? CURATED_MC_VERSIONS
    : CURATED_MC_VERSIONS.filter((v) => v.version_type === 'release');
}

export async function listLoaderVersions(
  loader: ModLoaderType,
  mcVersion: string,
): Promise<LoaderVersionEntry[]> {
  if (isTauriRuntime()) {
    return invoke<LoaderVersionEntry[]>('list_loader_versions', {
      loader,
      mcVersion,
    });
  }
  switch (loader) {
    case 'Fabric':
      return [
        { version: '0.16.10', stable: true },
        { version: '0.16.9', stable: true },
        { version: '0.16.5', stable: true },
      ];
    case 'Quilt':
      return [
        { version: '0.27.1', stable: true },
        { version: '0.26.4', stable: true },
      ];
    case 'Forge':
      return [
        { version: `${mcVersion}-53.0.12`, stable: true },
        { version: `${mcVersion}-52.0.38`, stable: true },
      ];
    case 'NeoForge':
      return [
        { version: '21.4.85-beta', stable: false },
        { version: '21.1.119', stable: true },
      ];
    case 'Vanilla':
    default:
      return [];
  }
}

export async function listInstances(): Promise<InstanceConfig[]> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig[]>('list_instances');
  }
  return loadMockState().instances;
}

export interface CreateInstanceInput {
  name: string;
  mc_version: string;
  loader: ModLoaderType;
  loader_version?: string | null;
  ram_mb?: number;
  jvm_preset?: JvmPreset;
  java_path?: string | null;
  custom_jvm_args?: string[];
  resolution_width?: number;
  resolution_height?: number;
  enable_aetherium_mod?: boolean;
}

export async function createInstance(
  input: CreateInstanceInput,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('create_instance', {
      name: input.name,
      mcVersion: input.mc_version,
      loader: input.loader,
      loaderVersion: input.loader_version ?? null,
      ramMb: input.ram_mb ?? 4096,
      jvmPreset: input.jvm_preset ?? 'AikarG1GC',
      javaPath: input.java_path ?? null,
      customJvmArgs: input.custom_jvm_args ?? [],
      resolutionWidth: input.resolution_width ?? 1280,
      resolutionHeight: input.resolution_height ?? 720,
      enableAetheriumMod: input.enable_aetherium_mod ?? null,
    });
  }
  const state = loadMockState();
  const slug = input.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const created: InstanceConfig = {
    id: `${slug || 'instance'}-${Date.now()}`,
    name: input.name.trim() || `Minecraft ${input.mc_version}`,
    mc_version: input.mc_version,
    loader: input.loader,
    loader_version: input.loader_version ?? null,
    icon: null,
    java_path: input.java_path ?? null,
    ram_mb: input.ram_mb ?? state.settings.default_ram_mb,
    jvm_preset: input.jvm_preset ?? state.settings.default_jvm_preset,
    custom_jvm_args: input.custom_jvm_args ?? [],
    resolution_width: input.resolution_width ?? 1280,
    resolution_height: input.resolution_height ?? 720,
    last_played: null,
    play_time_seconds: 0,
    created_at: new Date().toISOString(),
  };
  state.instances.unshift(created);
  saveMockState(state);
  return created;
}

export async function deleteInstance(instanceId: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('delete_instance', { instanceId });
    return;
  }
  const state = loadMockState();
  state.instances = state.instances.filter((i) => i.id !== instanceId);
  saveMockState(state);
}

export async function launchInstance(
  instanceId: string,
  quickPlay?: QuickPlayTarget | null,
): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('launch_instance', {
      instanceId,
      quickPlay: quickPlay ?? null,
    });
  }
  const state = loadMockState();
  const inst = state.instances.find((i) => i.id === instanceId);
  if (inst) {
    inst.last_played = new Date().toISOString();
    saveMockState(state);
  }
  return Math.floor(10000 + Math.random() * 40000);
}

export async function analyzeLatestCrash(
  instanceId: string,
  logLines: string[],
): Promise<CrashAnalysisReport> {
  if (isTauriRuntime()) {
    return invoke<CrashAnalysisReport>('analyze_latest_crash', {
      instanceId,
      logLines,
    });
  }
  const joined = logLines.join('\n').toLowerCase();
  if (joined.includes('unsupportedclassversionerror')) {
    return analyzeCrashSimulated('java');
  }
  if (joined.includes('outofmemoryerror') || joined.includes('java heap space')) {
    return analyzeCrashSimulated('oom');
  }
  if (joined.includes('mixin')) {
    return analyzeCrashSimulated('mixin');
  }
  if (joined.includes('missing mod') || joined.includes('modresolution')) {
    return analyzeCrashSimulated('dependency');
  }
  return {
    error_code: 0,
    category: 'NORMAL_EXIT',
    summary_vi: 'Không phát hiện lỗi crash trong log hiện tại.',
    summary_en: 'No crash signature found in the provided log lines.',
    causes: [],
    recommendations: [],
    offending_mods: [],
    raw_excerpt: logLines.slice(-10).join('\n'),
  };
}

const MODRINTH_LOADER_TAGS = new Set([
  'fabric',
  'forge',
  'neoforge',
  'quilt',
  'iris',
  'optifine',
  'canvas',
  'liteloader',
  'rift',
]);

export async function searchContent(
  query: string,
  source: 'Modrinth' | string,
  projectType: 'mod' | 'modpack' | 'resourcepack' | 'shader',
  mcVersion?: string | null,
  loader?: ModLoaderType | null,
  limitOrFilters: number | ContentSearchFilters = 24,
): Promise<ContentItem[]> {
  const filters: ContentSearchFilters =
    typeof limitOrFilters === 'number'
      ? { limit: limitOrFilters }
      : limitOrFilters;

  const limit = filters.limit ?? 24;
  const offset = filters.offset ?? 0;
  const sortBy = filters.sortBy ?? 'relevance';
  const environment = filters.environment ?? 'all';
  const mcVersions = (
    filters.mcVersions && filters.mcVersions.length > 0
      ? filters.mcVersions
      : mcVersion
        ? [mcVersion]
        : []
  )
    .map((v) => v.trim())
    .filter(Boolean);
  const loaders = (
    filters.loaders && filters.loaders.length > 0
      ? filters.loaders
      : loader && loader !== 'Vanilla'
        ? [loader.toLowerCase()]
        : []
  )
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && (projectType === 'shader' || l !== 'vanilla'));
  const categories = (filters.categories ?? [])
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);

  if (isTauriRuntime()) {
    return invoke<ContentItem[]>('search_content', {
      query,
      source,
      projectType,
      mcVersion: mcVersion ?? null,
      loader: loader ?? null,
      mcVersions: mcVersions.length > 0 ? mcVersions : null,
      loaders: loaders.length > 0 ? loaders : null,
      categories: categories.length > 0 ? categories : null,
      environment: environment !== 'all' ? environment : null,
      sortBy,
      offset,
      limit,
    });
  }

  if (source === 'Modrinth') {
    try {
      const facets: string[][] = [[`project_type:${projectType}`]];
      if (mcVersions.length > 0) {
        facets.push(mcVersions.map((v) => `versions:${v}`));
      }
      if (
        loaders.length > 0 &&
        (projectType === 'mod' ||
          projectType === 'modpack' ||
          projectType === 'shader')
      ) {
        facets.push(loaders.map((l) => `categories:${l}`));
      }
      for (const cat of categories) {
        facets.push([`categories:${cat}`]);
      }
      if (environment === 'client' || environment === 'both') {
        facets.push(['client_side:required', 'client_side:optional']);
      }
      if (environment === 'server' || environment === 'both') {
        facets.push(['server_side:required', 'server_side:optional']);
      }

      const params = new URLSearchParams({
        query: query.trim(),
        index: sortBy,
        offset: String(offset),
        limit: String(limit),
        facets: JSON.stringify(facets),
      });
      const resp = await fetch(`https://api.modrinth.com/v2/search?${params}`);
      if (resp.ok) {
        const data = (await resp.json()) as {
          hits?: Array<{
            project_id: string;
            slug: string;
            title: string;
            description: string;
            author: string;
            downloads: number;
            follows?: number;
            date_modified?: string;
            client_side?: string;
            server_side?: string;
            icon_url?: string;
            project_type: string;
            latest_version?: string;
            categories?: string[];
            display_categories?: string[];
            versions?: string[];
          }>;
        };
        if (Array.isArray(data.hits)) {
          return data.hits.map((h) => {
            const rawCats = h.categories ?? [];
            const isLoader = (c: string) =>
              MODRINTH_LOADER_TAGS.has(c.toLowerCase()) ||
              (h.project_type === 'shader' && c.toLowerCase() === 'vanilla');
            const hitLoaders = rawCats.filter(isLoader);
            const displayCats = (h.display_categories ?? rawCats).filter(
              (c) => !isLoader(c),
            );
            return {
              id: h.project_id,
              slug: h.slug,
              title: h.title,
              description: h.description,
              author: h.author,
              downloads: h.downloads,
              follows: h.follows ?? 0,
              updated_at: h.date_modified ?? null,
              client_side: h.client_side ?? null,
              server_side: h.server_side ?? null,
              icon_url: h.icon_url ?? null,
              project_type: h.project_type,
              source: 'Modrinth',
              latest_version_id: h.latest_version ?? null,
              categories: displayCats,
              game_versions: h.versions ?? [],
              loaders: hitLoaders,
            };
          });
        }
      }
    } catch {
      // Fallback to curated offline catalog below
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = CURATED_CONTENT_CATALOG.filter((item) => {
    if (item.project_type !== projectType) return false;
    if (
      q &&
      !item.title.toLowerCase().includes(q) &&
      !item.description.toLowerCase().includes(q) &&
      !item.slug.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (
      mcVersions.length > 0 &&
      item.game_versions &&
      item.game_versions.length > 0 &&
      !mcVersions.some((v) => item.game_versions!.includes(v))
    ) {
      return false;
    }
    if (
      loaders.length > 0 &&
      (projectType === 'mod' ||
        projectType === 'modpack' ||
        projectType === 'shader') &&
      !loaders.some((l) => (item.loaders ?? []).includes(l))
    ) {
      return false;
    }
    if (
      categories.length > 0 &&
      !categories.every((c) => item.categories.includes(c))
    ) {
      return false;
    }
    if (environment === 'client' || environment === 'both') {
      if (item.client_side !== 'required' && item.client_side !== 'optional') {
        return false;
      }
    }
    if (environment === 'server' || environment === 'both') {
      if (item.server_side !== 'required' && item.server_side !== 'optional') {
        return false;
      }
    }
    return true;
  }).map((item) => ({ ...item, source }));

  if (sortBy === 'downloads') {
    filtered.sort((a, b) => b.downloads - a.downloads);
  } else if (sortBy === 'follows') {
    filtered.sort((a, b) => (b.follows ?? 0) - (a.follows ?? 0));
  } else if (sortBy === 'updated' || sortBy === 'newest') {
    filtered.sort((a, b) =>
      (b.updated_at ?? '').localeCompare(a.updated_at ?? ''),
    );
  }

  return filtered.slice(offset, offset + limit);
}

export async function hasBuiltinCurseForgeKey(): Promise<boolean> {
  if (isTauriRuntime()) {
    return invoke<boolean>('has_builtin_curseforge_key');
  }
  return true;
}

export async function listCurseForgeCategories(
  projectType: 'mod' | 'modpack' | 'resourcepack' | 'shader',
): Promise<CurseForgeCategoryItem[]> {
  if (isTauriRuntime()) {
    return invoke<CurseForgeCategoryItem[]>('list_curseforge_categories', {
      projectType,
    });
  }
  const classIdMap: Record<typeof projectType, number> = {
    mod: 6,
    modpack: 4471,
    resourcepack: 12,
    shader: 6552,
  };
  const classId = classIdMap[projectType];
  if (projectType === 'modpack') {
    return [
      { id: 4472, name: 'Tech', slug: 'tech', class_id: classId },
      { id: 4473, name: 'Magic', slug: 'magic', class_id: classId },
      { id: 4475, name: 'Adventure and RPG', slug: 'adventure-rpg', class_id: classId },
      { id: 4478, name: 'Quests', slug: 'quests', class_id: classId },
      { id: 4480, name: 'Sci-Fi', slug: 'sci-fi', class_id: classId },
    ];
  }
  if (projectType === 'resourcepack') {
    return [
      { id: 393, name: '16x', slug: '16x', class_id: classId },
      { id: 394, name: '32x', slug: '32x', class_id: classId },
      { id: 395, name: '64x', slug: '64x', class_id: classId },
      { id: 400, name: 'Traditional', slug: 'traditional', class_id: classId },
    ];
  }
  if (projectType === 'shader') {
    return [
      { id: 6553, name: 'Realistic', slug: 'realistic', class_id: classId },
      { id: 6554, name: 'Fantasy', slug: 'fantasy', class_id: classId },
      { id: 6555, name: 'Vanilla', slug: 'vanilla', class_id: classId },
    ];
  }
  return [
    { id: 412, name: 'Technology', slug: 'technology', class_id: classId },
    { id: 419, name: 'Magic', slug: 'magic', class_id: classId },
    { id: 422, name: 'Adventure and RPG', slug: 'adventure-rpg', class_id: classId },
    { id: 406, name: 'World Gen', slug: 'world-gen', class_id: classId },
    { id: 420, name: 'Storage', slug: 'storage', class_id: classId },
    { id: 421, name: 'API and Library', slug: 'library-api', class_id: classId },
  ];
}

export async function getContentProjectDetails(
  projectIdOrSlug: string,
  fallbackItem?: ContentItem,
): Promise<ContentProjectDetails> {
  if (isTauriRuntime()) {
    return invoke<ContentProjectDetails>('get_content_project_details', {
      projectId: projectIdOrSlug,
      source: fallbackItem?.source ?? null,
    });
  }

  if (fallbackItem?.source !== 'CurseForge') {
    try {
      const resp = await fetch(
        `https://api.modrinth.com/v2/project/${encodeURIComponent(projectIdOrSlug)}`,
      );
      if (resp.ok) {
        const p = (await resp.json()) as {
          id: string;
          slug: string;
          title: string;
          description: string;
          body?: string;
          project_type: string;
          downloads?: number;
          followers?: number;
          categories?: string[];
          additional_categories?: string[];
          loaders?: string[];
          game_versions?: string[];
          client_side?: string;
          server_side?: string;
          icon_url?: string;
          published?: string;
          updated?: string;
          license?: { id?: string; name?: string };
          source_url?: string;
          issues_url?: string;
          wiki_url?: string;
          discord_url?: string;
          gallery?: Array<{
            url: string;
            title?: string;
            description?: string;
            featured?: boolean;
            ordering?: number;
          }>;
        };
        return {
          id: p.id,
          slug: p.slug,
          title: p.title,
          description: p.description,
          body: p.body ?? p.description,
          project_type: p.project_type,
          downloads: p.downloads ?? 0,
          followers: p.followers ?? 0,
          categories: p.categories ?? [],
          additional_categories: p.additional_categories ?? [],
          loaders: p.loaders ?? [],
          game_versions: p.game_versions ?? [],
          client_side: p.client_side ?? null,
          server_side: p.server_side ?? null,
          icon_url: p.icon_url ?? null,
          published: p.published ?? null,
          updated: p.updated ?? null,
          license_id: p.license?.id ?? null,
          license_name: p.license?.name ?? null,
          source_url: p.source_url ?? null,
          issues_url: p.issues_url ?? null,
          wiki_url: p.wiki_url ?? null,
          discord_url: p.discord_url ?? null,
          gallery: p.gallery ?? [],
        };
      }
    } catch {
      // Fallback below when offline
    }
  }

  const base =
    fallbackItem ??
    CURATED_CONTENT_CATALOG.find(
      (c) => c.id === projectIdOrSlug || c.slug === projectIdOrSlug,
    );
  if (!base) {
    throw new Error(`Project '${projectIdOrSlug}' details unavailable offline.`);
  }
  return {
    id: base.id,
    slug: base.slug,
    title: base.title,
    description: base.description,
    body: `# ${base.title}\n\n${base.description}\n\n- **Author**: ${base.author}\n- **Loaders**: ${(base.loaders ?? []).join(', ') || 'Vanilla'}\n- **Minecraft Versions**: ${(base.game_versions ?? []).join(', ') || '1.21.4'}`,
    project_type: base.project_type,
    downloads: base.downloads,
    followers: base.follows ?? 0,
    categories: base.categories,
    additional_categories: [],
    loaders: base.loaders ?? [],
    game_versions: base.game_versions ?? [],
    client_side: base.client_side ?? null,
    server_side: base.server_side ?? null,
    icon_url: base.icon_url ?? null,
    published: base.updated_at ?? null,
    updated: base.updated_at ?? null,
    license_id: 'MIT',
    license_name: 'MIT License',
    source_url: null,
    issues_url: null,
    wiki_url: null,
    discord_url: null,
    gallery: [],
  };
}

export async function listContentProjectVersions(
  projectIdOrSlug: string,
  fallbackItem?: ContentItem,
): Promise<ContentProjectVersion[]> {
  if (isTauriRuntime()) {
    return invoke<ContentProjectVersion[]>('list_content_project_versions', {
      projectId: projectIdOrSlug,
      source: fallbackItem?.source ?? null,
    });
  }

  if (fallbackItem?.source !== 'CurseForge') {
    try {
      const resp = await fetch(
        `https://api.modrinth.com/v2/project/${encodeURIComponent(projectIdOrSlug)}/version`,
      );
      if (resp.ok) {
        const list = (await resp.json()) as Array<{
          id: string;
          project_id: string;
          name?: string;
          version_number: string;
          changelog?: string;
          version_type?: string;
          game_versions?: string[];
          loaders?: string[];
          date_published: string;
          downloads?: number;
          featured?: boolean;
          files?: Array<{
            url: string;
            filename: string;
            primary?: boolean;
            size?: number;
          }>;
          dependencies?: Array<{
            version_id?: string;
            project_id?: string;
            dependency_type?: string;
          }>;
        }>;
        if (Array.isArray(list)) {
          return list.map((v) => ({
            id: v.id,
            project_id: v.project_id,
            name: v.name?.trim() ? v.name : v.version_number,
            version_number: v.version_number,
            changelog: v.changelog ?? null,
            version_type: v.version_type ?? 'release',
            game_versions: v.game_versions ?? [],
            loaders: v.loaders ?? [],
            date_published: v.date_published,
            downloads: v.downloads ?? 0,
            featured: Boolean(v.featured),
            files: (v.files ?? []).map((f) => ({
              url: f.url,
              filename: f.filename,
              primary: Boolean(f.primary),
              size: f.size ?? 0,
            })),
            dependencies: (v.dependencies ?? []).map((d) => ({
              version_id: d.version_id ?? null,
              project_id: d.project_id ?? null,
              dependency_type: d.dependency_type ?? 'required',
            })),
          }));
        }
      }
    } catch {
      // Fallback below when offline
    }
  }

  const base =
    fallbackItem ??
    CURATED_CONTENT_CATALOG.find(
      (c) => c.id === projectIdOrSlug || c.slug === projectIdOrSlug,
    );
  if (!base) return [];
  const mcVersions =
    base.game_versions && base.game_versions.length > 0
      ? base.game_versions
      : ['1.21.4', '1.21.1'];
  const ext = base.project_type === 'modpack' ? 'mrpack' : base.project_type === 'mod' ? 'jar' : 'zip';
  const latestNum = base.latest_version_id || '1.0.0';
  return mcVersions.map((gv, idx) => ({
    id: `${base.id}-v-${idx}`,
    project_id: base.id,
    name: `${base.title} ${idx === 0 ? latestNum : `${latestNum}-mc${gv}`}`,
    version_number: idx === 0 ? latestNum : `${latestNum}-mc${gv}`,
    changelog:
      idx === 0
        ? `Release build compatible with Minecraft ${gv}.`
        : `Compatibility build for Minecraft ${gv}.`,
    version_type: idx === 0 ? 'release' : 'beta',
    game_versions: [gv],
    loaders: base.loaders ?? [],
    date_published: base.updated_at ?? new Date().toISOString(),
    downloads: Math.max(1000, Math.floor(base.downloads / (idx + 2))),
    featured: idx === 0,
    files: [
      {
        url: `https://cdn.modrinth.com/data/${base.id}/versions/${base.slug}-${gv}.${ext}`,
        filename: `${base.slug}-${idx === 0 ? latestNum : `${latestNum}-mc${gv}`}.${ext}`,
        primary: true,
        size: 1_048_576,
      },
    ],
    dependencies: [],
  }));
}

export async function installContentItem(
  instanceId: string,
  item: ContentItem,
): Promise<InstalledModFile> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile>('install_content_item', {
      instanceId,
      item,
    });
  }
  const state = loadMockState();
  const list = state.modsByInstance[instanceId] ?? [];
  const chosenVer = item.selected_version_id || item.latest_version_id || '1.0.0';
  const fileName = `${item.slug}-${chosenVer}.jar`;
  const installed: InstalledModFile = {
    file_name: fileName,
    enabled: true,
    size_bytes: 1_048_576,
    sha1: `mock-${item.id}-${chosenVer}`,
    update_available: false,
    latest_version_id: chosenVer,
    latest_file_url: null,
    display_name: item.title,
    version: chosenVer,
  };
  if (!list.some((m) => m.file_name === fileName)) {
    list.push(installed);
  }
  state.modsByInstance[instanceId] = list;
  saveMockState(state);
  return installed;
}

export async function listInstalledMods(
  instanceId: string,
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('list_installed_mods', { instanceId });
  }
  return loadMockState().modsByInstance[instanceId] ?? [];
}

export async function toggleModFile(
  instanceId: string,
  fileName: string,
): Promise<InstalledModFile> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile>('toggle_mod_file', {
      instanceId,
      fileName,
    });
  }
  const state = loadMockState();
  const list = state.modsByInstance[instanceId] ?? [];
  const mod = list.find((m) => m.file_name === fileName);
  if (!mod) throw new Error('Mod file not found');
  mod.enabled = !mod.enabled;
  saveMockState(state);
  return { ...mod };
}

export async function checkInstanceUpdates(
  instanceId: string,
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('check_instance_updates', { instanceId });
  }
  return loadMockState().modsByInstance[instanceId] ?? [];
}

export async function installModpackAsInstance(
  item: ContentItem,
  targetInstanceId?: string | null,
  preferredMcVersion?: string | null,
  preferredLoader?: ModLoaderType | null,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('install_modpack_as_instance', {
      item,
      targetInstanceId: targetInstanceId ?? null,
      preferredMcVersion: preferredMcVersion ?? null,
      preferredLoader: preferredLoader ?? null,
    });
  }
  const state = loadMockState();
  const created = await createInstance({
    name: item.title,
    mc_version: preferredMcVersion || item.game_versions?.[0] || '1.21.1',
    loader: preferredLoader || 'Fabric',
  });
  state.instances = [created, ...state.instances.filter((i) => i.id !== created.id)];
  saveMockState(state);
  return created;
}

export async function setModFilesEnabled(
  instanceId: string,
  fileNames: string[],
  enabled: boolean,
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('set_mod_files_enabled', {
      instanceId,
      fileNames,
      enabled,
    });
  }
  const state = loadMockState();
  const list = state.modsByInstance[instanceId] ?? [];
  const targetSet = new Set(fileNames);
  for (const mod of list) {
    if (targetSet.has(mod.file_name)) {
      mod.enabled = enabled;
    }
  }
  saveMockState(state);
  return [...list];
}

export async function deleteModFilesBatch(
  instanceId: string,
  fileNames: string[],
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('delete_mod_files_batch', {
      instanceId,
      fileNames,
    });
  }
  const state = loadMockState();
  const targetSet = new Set(fileNames);
  state.modsByInstance[instanceId] = (state.modsByInstance[instanceId] ?? []).filter(
    (m) => !targetSet.has(m.file_name),
  );
  saveMockState(state);
  return [...state.modsByInstance[instanceId]];
}

export async function updateInstanceMods(
  instanceId: string,
  fileNames: string[],
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('update_instance_mods', {
      instanceId,
      fileNames,
    });
  }
  const state = loadMockState();
  const list = state.modsByInstance[instanceId] ?? [];
  const targetSet = new Set(fileNames);
  for (const mod of list) {
    if (targetSet.size === 0 || targetSet.has(mod.file_name)) {
      if (mod.update_available) {
        mod.update_available = false;
        if (mod.latest_version_id) {
          mod.version = mod.latest_version_id;
        }
      }
    }
  }
  saveMockState(state);
  return [...list];
}

export async function importMrpack(
  instanceId: string,
  mrpackPathOrBase64: string,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('import_mrpack', {
      instanceId,
      mrpackPath: mrpackPathOrBase64,
    });
  }
  const state = loadMockState();
  const inst =
    state.instances.find((i) => i.id === instanceId) ?? state.instances[0];
  if (!inst) throw new Error('Instance not found');
  return inst;
}

export async function importMrpackAsInstance(
  fileName: string,
  mrpackPathOrBase64: string,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('import_mrpack_as_instance', {
      fileName,
      mrpackPath: mrpackPathOrBase64,
    });
  }
  const state = loadMockState();
  const name = fileName.replace(/\.(mrpack|zip)$/i, '').trim() || 'Imported Modpack';
  const created: InstanceConfig = {
    id: `imported-${Date.now()}`,
    name,
    mc_version: '1.21.4',
    loader: 'Fabric',
    loader_version: '0.16.10',
    icon: null,
    java_path: null,
    ram_mb: state.settings.default_ram_mb || 4096,
    jvm_preset: state.settings.default_jvm_preset || 'AikarG1GC',
    custom_jvm_args: [],
    resolution_width: 1280,
    resolution_height: 720,
    last_played: null,
    play_time_seconds: 0,
    created_at: new Date().toISOString(),
  };
  state.instances = [created, ...state.instances];
  saveMockState(state);
  return created;
}

export async function listInstanceWorlds(
  instanceId: string,
): Promise<WorldInfo[]> {
  if (isTauriRuntime()) {
    return invoke<WorldInfo[]>('list_instance_worlds', { instanceId });
  }
  return loadMockState().worldsByInstance[instanceId] ?? [];
}

export async function backupInstanceWorld(
  instanceId: string,
  worldFolder: string,
): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('backup_instance_world', {
      instanceId,
      worldFolder,
    });
  }
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  return `instances/${instanceId}/backups/${worldFolder}_${ts}.zip`;
}

export async function listInstanceScreenshots(
  instanceId: string,
): Promise<ScreenshotInfo[]> {
  if (isTauriRuntime()) {
    return invoke<ScreenshotInfo[]>('list_instance_screenshots', { instanceId });
  }
  return loadMockState().screenshotsByInstance[instanceId] ?? [];
}

export async function listInstanceServers(
  instanceId: string,
): Promise<ServerEntry[]> {
  if (isTauriRuntime()) {
    return invoke<ServerEntry[]>('list_instance_servers', { instanceId });
  }
  return loadMockState().serversByInstance[instanceId] ?? [];
}

export async function pingMcServer(address: string): Promise<ServerEntry> {
  if (isTauriRuntime()) {
    return invoke<ServerEntry>('ping_mc_server', { address });
  }
  return {
    name: address,
    address,
    online: true,
    players_online: 18,
    players_max: 100,
    latency_ms: 28,
    motd: `Minecraft Server @ ${address}`,
    version_name: '1.21.4',
    favicon_base64: null,
  };
}

export async function pingServersBatch(
  addresses: string[],
  forceRefresh = false,
): Promise<ServerEntry[]> {
  if (isTauriRuntime()) {
    return invoke<ServerEntry[]>('ping_servers_batch', { addresses, forceRefresh });
  }
  return addresses.map((address, idx) => ({
    name: address,
    address,
    online: idx % 7 !== 6,
    players_online: 45 + ((idx * 173) % 1200),
    players_max: 2000,
    latency_ms: 18 + ((idx * 19) % 140),
    motd: `Online Community Server @ ${address}`,
    version_name: '1.20.4 - 1.21.4',
    favicon_base64: null,
  }));
}

export async function saveInstanceServers(
  instanceId: string,
  servers: ServerEntry[],
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('save_instance_servers', { instanceId, servers });
    return;
  }
  const state = loadMockState();
  state.serversByInstance[instanceId] = servers;
  saveMockState(state);
}

export async function listWorldBackups(
  instanceId: string,
  worldFolder?: string,
): Promise<WorldBackupInfo[]> {
  if (isTauriRuntime()) {
    return invoke<WorldBackupInfo[]>('list_world_backups', {
      instanceId,
      worldFolder: worldFolder ?? null,
    });
  }
  return [];
}

export async function restoreInstanceWorld(
  instanceId: string,
  backupFileName: string,
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('restore_instance_world', {
      instanceId,
      backupFileName,
    });
  }
}

export interface UpdateInstanceInput {
  instanceId: string;
  name?: string;
  ramMb?: number;
  jvmPreset?: JvmPreset;
  loader?: ModLoaderType;
  loaderVersion?: string;
  javaPath?: string;
  customJvmArgs?: string[];
  resolutionWidth?: number;
  resolutionHeight?: number;
  autoTuneOptionsOnLaunch?: boolean;
  enableAetheriumMod?: boolean;
  icon?: string | null;
}

export async function updateInstanceConfig(
  input: UpdateInstanceInput,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('update_instance', {
      instanceId: input.instanceId,
      name: input.name ?? null,
      ramMb: input.ramMb ?? null,
      jvmPreset: input.jvmPreset ?? null,
      loader: input.loader ?? null,
      loaderVersion: input.loaderVersion ?? null,
      javaPath: input.javaPath ?? null,
      customJvmArgs: input.customJvmArgs ?? null,
      resolutionWidth: input.resolutionWidth ?? null,
      resolutionHeight: input.resolutionHeight ?? null,
      autoTuneOptionsOnLaunch: input.autoTuneOptionsOnLaunch ?? null,
      enableAetheriumMod: input.enableAetheriumMod ?? null,
      icon: input.icon === undefined ? null : (input.icon ?? ''),
    });
  }
  const state = loadMockState();
  const target = state.instances.find((i) => i.id === input.instanceId);
  if (!target) throw new Error('Instance not found');
  if (input.name) target.name = input.name;
  if (input.ramMb) target.ram_mb = input.ramMb;
  if (input.jvmPreset) target.jvm_preset = input.jvmPreset;
  if (input.loader) {
    target.loader = input.loader;
    if (input.loader === 'Vanilla') target.loader_version = null;
  }
  if (input.loaderVersion !== undefined) {
    target.loader_version =
      target.loader === 'Vanilla' || !input.loaderVersion.trim()
        ? null
        : input.loaderVersion.trim();
  }
  if (input.javaPath !== undefined) target.java_path = input.javaPath || null;
  if (input.customJvmArgs) target.custom_jvm_args = input.customJvmArgs;
  if (input.resolutionWidth) target.resolution_width = input.resolutionWidth;
  if (input.resolutionHeight) target.resolution_height = input.resolutionHeight;
  if (input.enableAetheriumMod !== undefined) {
    target.enable_aetherium_mod = input.enableAetheriumMod;
  }
  if (input.icon !== undefined) {
    target.icon = input.icon && input.icon.trim() ? input.icon.trim() : null;
  }
  if (input.autoTuneOptionsOnLaunch !== undefined) {
    target.perf_config = {
      ...(target.perf_config ?? {
        auto_tune_options_on_launch: false,
        safe_fallback_pending: false,
      }),
      auto_tune_options_on_launch: input.autoTuneOptionsOnLaunch,
    };
  }
  saveMockState(state);
  return { ...target };
}

export async function duplicateInstance(
  instanceId: string,
  newName?: string,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('duplicate_instance', {
      instanceId,
      newName: newName ?? null,
    });
  }
  const state = loadMockState();
  const src = state.instances.find((i) => i.id === instanceId);
  if (!src) throw new Error('Instance not found');
  const cloned: InstanceConfig = {
    ...src,
    id: `${src.id}-${Date.now().toString(36)}`,
    name: newName?.trim() || `${src.name} (Copy)`,
    created_at: new Date().toISOString(),
    last_played: null,
    play_time_seconds: 0,
  };
  state.instances.unshift(cloned);
  saveMockState(state);
  return cloned;
}

export async function exportInstanceMrpack(instanceId: string): Promise<string> {
  if (isTauriRuntime()) {
    return invoke<string>('export_instance_mrpack', { instanceId });
  }
  return `exports/${instanceId}.mrpack`;
}

export async function stopRunningInstance(pid: number): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('stop_running_instance', { pid });
  }
}

export async function getProcessTelemetry(pid: number): Promise<ProcessTelemetry> {
  if (isTauriRuntime()) {
    return invoke<ProcessTelemetry>('get_process_telemetry', { pid });
  }
  return { pid, running: pid > 0, memory_mb: pid > 0 ? 1420 : 0 };
}

export async function recordInstancePlaytime(
  instanceId: string,
  elapsedSeconds: number,
  accountUuid?: string | null,
): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('record_instance_playtime', {
      instanceId,
      elapsedSeconds,
      accountUuid: accountUuid ?? null,
    });
  }
  return elapsedSeconds;
}

export async function scanInstanceMods(instanceId: string): Promise<ModScanReport> {
  if (isTauriRuntime()) {
    return invoke<ModScanReport>('scan_instance_mods', { instanceId });
  }
  const mods = loadMockState().modsByInstance[instanceId] ?? [];
  return {
    total_mods: mods.length,
    scanned_mods: mods.map((m) => ({
      file_name: m.file_name,
      mod_id: m.file_name.replace(/\.jar.*$/, ''),
      name: m.file_name,
      version: '1.0.0',
      loader: 'Fabric',
      depends: [],
    })),
    issues: [],
  };
}

export async function installPerformancePreset(
  instanceId: string,
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('install_performance_preset', { instanceId });
  }
  return [];
}

export async function listInstalledPacks(
  instanceId: string,
  packType: 'mods' | 'resourcepacks' | 'shaderpacks',
): Promise<InstalledModFile[]> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile[]>('list_installed_packs', {
      instanceId,
      packType,
    });
  }
  if (packType === 'mods') return loadMockState().modsByInstance[instanceId] ?? [];
  return [];
}

export async function togglePackFile(
  instanceId: string,
  packType: 'mods' | 'resourcepacks' | 'shaderpacks',
  fileName: string,
): Promise<InstalledModFile> {
  if (isTauriRuntime()) {
    return invoke<InstalledModFile>('toggle_pack_file', {
      instanceId,
      packType,
      fileName,
    });
  }
  return toggleModFile(instanceId, fileName);
}

export async function deleteInstanceContentFile(
  instanceId: string,
  packType: 'mods' | 'resourcepacks' | 'shaderpacks',
  fileName: string,
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('delete_instance_content_file', {
      instanceId,
      packType,
      fileName,
    });
    return;
  }
  if (packType === 'mods') {
    const state = loadMockState();
    state.modsByInstance[instanceId] = (state.modsByInstance[instanceId] ?? []).filter(
      (m) => m.file_name !== fileName,
    );
    saveMockState(state);
  }
}

export async function openInstanceFolder(
  instanceId: string,
  subpath?: string,
): Promise<void> {
  if (isTauriRuntime()) {
    await invoke<void>('open_instance_folder', {
      instanceId,
      subpath: subpath ?? null,
    });
  }
}

export async function readInstanceOptions(
  instanceId: string,
): Promise<MinecraftOptionsSummary> {
  if (isTauriRuntime()) {
    return invoke<MinecraftOptionsSummary>('read_instance_options', { instanceId });
  }
  return {
    fov: 90,
    gamma: 1.0,
    render_distance: 12,
    simulation_distance: 12,
    max_fps: 165,
    gui_scale: 0,
    vsync: false,
    master_volume: 0.85,
    keybind_count: 28,
    raw_entries: {},
  };
}

export async function writeInstanceOptions(
  instanceId: string,
  opts: {
    fov: number;
    gamma: number;
    render_distance: number;
    simulation_distance: number;
    max_fps: number;
    gui_scale: number;
    vsync: boolean;
    master_volume: number;
  },
): Promise<MinecraftOptionsSummary> {
  if (isTauriRuntime()) {
    return invoke<MinecraftOptionsSummary>('write_instance_options', {
      instanceId,
      fov: opts.fov,
      gamma: opts.gamma,
      renderDistance: opts.render_distance,
      simulationDistance: opts.simulation_distance,
      maxFps: opts.max_fps,
      guiScale: opts.gui_scale,
      vsync: opts.vsync,
      masterVolume: opts.master_volume,
    });
  }
  return {
    ...opts,
    keybind_count: 28,
    raw_entries: {},
  };
}

export async function writeInstanceOptionsEntries(
  instanceId: string,
  entries: Record<string, string>,
): Promise<MinecraftOptionsSummary> {
  if (isTauriRuntime()) {
    return invoke<MinecraftOptionsSummary>('write_instance_options_entries', {
      instanceId,
      entries,
    });
  }
  const fovRaw = entries.fov !== undefined ? Number(entries.fov) : 0.5;
  return {
    fov: Number.isFinite(fovRaw) ? Math.round(Math.min(110, Math.max(30, fovRaw * 40 + 70))) : 90,
    gamma: entries.gamma !== undefined ? Number(entries.gamma) || 0 : 1.0,
    render_distance: entries.renderDistance !== undefined ? Number(entries.renderDistance) || 12 : 12,
    simulation_distance:
      entries.simulationDistance !== undefined ? Number(entries.simulationDistance) || 12 : 12,
    max_fps: entries.maxFps !== undefined ? Number(entries.maxFps) || 165 : 165,
    gui_scale: entries.guiScale !== undefined ? Number(entries.guiScale) || 0 : 0,
    vsync: entries.enableVsync ? entries.enableVsync === 'true' : false,
    master_volume:
      entries.soundCategory_master !== undefined ? Number(entries.soundCategory_master) || 0 : 0.85,
    keybind_count: Object.keys(entries).filter((k) => k.startsWith('key_')).length || 28,
    entity_shadows: entries.entityShadows ? entries.entityShadows === 'true' : true,
    raw_entries: { ...entries },
  };
}

export async function copyInstanceKeybinds(
  sourceInstanceId: string,
  targetInstanceId: string,
): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('copy_instance_keybinds', {
      sourceInstanceId,
      targetInstanceId,
    });
  }
  return 28;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (!url) return;
  if (isTauriRuntime()) {
    await invoke<void>('open_external_url', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function windowMinimize(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().minimize();
  } catch {
    await invoke<void>('window_minimize');
  }
}

export async function windowToggleMaximize(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const win = getCurrentWindow();
    await win.toggleMaximize();
    return await win.isMaximized();
  } catch {
    return invoke<boolean>('window_toggle_maximize');
  }
}

export async function windowIsMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    return await getCurrentWindow().isMaximized();
  } catch {
    return false;
  }
}

export async function windowClose(): Promise<void> {
  if (!isTauriRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().close();
  } catch {
    await invoke<void>('window_close');
  }
}

export async function listenGameLog(
  handler: (line: string) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<string>('game-log', (event) => handler(event.payload));
}

export async function listenGameExit(
  handler: (report: CrashAnalysisReport) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<CrashAnalysisReport>('game-exit', (event) =>
    handler(event.payload),
  );
}

export async function listenDownloadProgress(
  handler: (progress: DownloadTaskProgress) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<DownloadTaskProgress>('download-progress', (event) =>
    handler(event.payload),
  );
}

export async function checkLauncherUpdate(
  repo?: string,
  preferredKind?: 'msi' | 'exe',
): Promise<UpdateCheckResult> {
  if (!isTauriRuntime()) {
    return {
      current_version: '0.8.0',
      latest_version: '0.8.0',
      update_available: false,
      release_title: 'v0.8.0 (Bản mới nhất)',
      release_notes: 'Bạn đang sử dụng phiên bản mới nhất của Aetherium Launcher.',
      published_at: new Date().toISOString(),
      assets: [
        {
          name: 'Aetherium-Launcher-v0.8.0-windows-x64.msi',
          download_url: 'https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/download/v0.8.0/Aetherium-Launcher-v0.8.0-windows-x64.msi',
          size: 78500000,
          kind: 'msi',
        },
        {
          name: 'Aetherium-Launcher-v0.8.0-windows-x64-setup.exe',
          download_url: 'https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/download/v0.8.0/Aetherium-Launcher-v0.8.0-windows-x64-setup.exe',
          size: 82300000,
          kind: 'exe',
        },
      ],
      selected_asset: {
        name: 'Aetherium-Launcher-v0.8.0-windows-x64.msi',
        download_url: 'https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/download/v0.8.0/Aetherium-Launcher-v0.8.0-windows-x64.msi',
        size: 78500000,
        kind: 'msi',
      },
    };
  }

  return invoke<UpdateCheckResult>('check_launcher_update', {
    repo: repo ?? null,
    preferredKind: preferredKind ?? null,
  });
}

export async function installLauncherUpdate(
  downloadUrl: string,
  fileName: string,
  kind: string,
  relaunch = true,
): Promise<string> {
  if (!isTauriRuntime()) {
    return `[Mock] Bắt đầu tải và cài đặt ${fileName}`;
  }

  return invoke<string>('install_launcher_update', {
    downloadUrl,
    fileName,
    kind,
    relaunch,
  });
}

export async function listenUpdaterProgress(
  handler: (progress: UpdaterProgressPayload) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<UpdaterProgressPayload>('launcher-update-progress', (event) =>
    handler(event.payload),
  );
}

export async function getHardwareProfile(
  forceRefresh = false,
): Promise<HardwareProfile> {
  if (isTauriRuntime()) {
    return invoke<HardwareProfile>('get_hardware_profile', { forceRefresh });
  }
  return {
    cpu: {
      brand: 'Intel Core i5-13400F (Mock)',
      physical_cores: 10,
      logical_threads: 16,
      is_hybrid: true,
      p_core_threads: 12,
      e_core_threads: 4,
      p_core_mask: 0x0fff,
    },
    total_ram_mb: 16384,
    available_ram_mb: 9800,
    gpus: [
      {
        name: 'NVIDIA GeForce RTX 4060',
        vendor: 'NVIDIA',
        vendor_id: 0x10de,
        vram_mb: 8192,
        is_discrete: true,
      },
    ],
    has_discrete_gpu: true,
    os_name: 'windows',
    os_arch: 'x86_64',
    detected_at: new Date().toISOString(),
  };
}

export async function computeAutoTune(
  instanceId: string | null,
  preset: PerfPresetId,
): Promise<AutoTuneRecommendation> {
  if (isTauriRuntime()) {
    return invoke<AutoTuneRecommendation>('compute_auto_tune', {
      instanceId,
      preset,
    });
  }
  const ram = preset === 'Potato' ? 2048 : preset === 'CompetitivePvp' ? 3072 : 4096;
  const jvm: JvmPreset = preset === 'Potato' ? 'PvpLowLatency' : 'GenerationalZGC';
  return {
    preset,
    recommended_ram_mb: ram,
    recommended_jvm_preset: jvm,
    recommended_priority: 'AboveNormal',
    recommended_pin_p_cores: true,
    recommended_prefer_dgpu: true,
    recommended_render_distance: preset === 'Potato' ? 6 : preset === 'CompetitivePvp' ? 8 : 10,
    recommended_simulation_distance: preset === 'Balanced' ? 8 : 5,
    summary_vi: `Mock Auto-Tune (${preset}): ${ram} MB RAM, ${jvm}`,
    summary_en: `Mock Auto-Tune (${preset}): ${ram} MB RAM, ${jvm}`,
    notes: [],
  };
}

export async function applyPerfPresetToInstance(
  instanceId: string,
  preset: PerfPresetId,
  applyOptionsTxt = true,
): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('apply_perf_preset_to_instance', {
      instanceId,
      preset,
      applyOptionsTxt,
    });
  }
  const rec = await computeAutoTune(instanceId, preset);
  const state = loadMockState();
  const target = state.instances.find((i) => i.id === instanceId) ?? state.instances[0];
  target.ram_mb = rec.recommended_ram_mb;
  target.jvm_preset = rec.recommended_jvm_preset;
  target.perf_config = {
    perf_preset: preset,
    auto_tune_options_on_launch: false,
    safe_fallback_pending: false,
    last_fallback_reason: null,
  };
  saveMockState(state);
  return target;
}

export async function previewJvmFlags(
  preset: JvmPreset,
  ramMb: number,
  javaMajor: number,
  customArgs: string[] = [],
  supportsShenandoah = true,
): Promise<JvmFlagValidationResult> {
  if (isTauriRuntime()) {
    return invoke<JvmFlagValidationResult>('preview_jvm_flags', {
      preset,
      ramMb,
      javaMajor,
      customArgs,
      supportsShenandoah,
    });
  }
  return {
    flags: buildJvmFlagsPreview(preset, ramMb, javaMajor, customArgs),
    warnings: [],
    conflicts_resolved: [],
  };
}

export async function installJavaRuntimeWithVendor(
  majorVersion: number,
  vendor: JavaVendorSource = 'Adoptium',
): Promise<JavaInstallation> {
  if (isTauriRuntime()) {
    return invoke<JavaInstallation>('install_java_runtime', {
      majorVersion,
      vendor,
    });
  }
  return installJavaRuntime(majorVersion);
}

export async function applyInstanceOptionsPreset(
  instanceId: string,
  preset: PerfPresetId,
): Promise<MinecraftOptionsSummary> {
  if (isTauriRuntime()) {
    return invoke<MinecraftOptionsSummary>('apply_instance_options_preset', {
      instanceId,
      preset,
    });
  }
  return readInstanceOptions(instanceId);
}

export async function restoreInstanceOptionsBackup(
  instanceId: string,
  target: 'original' | 'latest' = 'original',
): Promise<MinecraftOptionsSummary> {
  if (isTauriRuntime()) {
    return invoke<MinecraftOptionsSummary>('restore_instance_options_backup', {
      instanceId,
      target,
    });
  }
  return readInstanceOptions(instanceId);
}

export async function getOsBoostStatus(): Promise<OsBoostStatus> {
  if (isTauriRuntime()) {
    return invoke<OsBoostStatus>('get_os_boost_status');
  }
  return {
    game_mode_enabled: true,
    gpu_pref_entries_backed_up: 0,
    active_power_plan_guid: null,
    pending_power_plan_restore: false,
    background_fps_hogs: [],
  };
}

export async function restoreOsGpuPreferences(): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('restore_os_gpu_preferences');
  }
  return 0;
}

export async function getInstancePerfMetrics(
  instanceId: string,
): Promise<PerfComparisonSummary> {
  if (isTauriRuntime()) {
    return invoke<PerfComparisonSummary>('get_instance_perf_metrics', { instanceId });
  }
  return {
    total_sessions: 0,
    latest: null,
    baseline: null,
    launcher_ram_saved_mb: null,
    prepare_ms_delta: null,
    gc_pause_delta_ms: null,
    bottleneck_code: 'insufficient_data',
    bottleneck_vi: '',
    bottleneck_en: '',
  };
}

export async function clearSafeFallback(instanceId: string): Promise<InstanceConfig> {
  if (isTauriRuntime()) {
    return invoke<InstanceConfig>('clear_safe_fallback', { instanceId });
  }
  const state = loadMockState();
  const target = state.instances.find((i) => i.id === instanceId) ?? state.instances[0];
  if (target.perf_config) {
    target.perf_config.safe_fallback_pending = false;
    target.perf_config.last_fallback_reason = null;
  }
  saveMockState(state);
  return target;
}

export async function listenLauncherHibernate(
  handler: (hibernating: boolean) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<boolean>('launcher-hibernate-state', (event) => handler(event.payload));
}

export async function scanInstanceTranslatables(
  instanceId: string,
  options?: Partial<TranslateInstanceOptions>,
): Promise<TranslateScanSummary> {
  const fullOptions: TranslateInstanceOptions = {
    engine: 'AutoFreePool',
    include_kubejs: true,
    include_ftb_quests: true,
    overwrite_existing_vi: false,
    auto_enable_pack: true,
    set_game_lang_vi: true,
    pack_name: 'Auto_Vietnamese_Mods.zip',
    ...options,
  };
  if (isTauriRuntime()) {
    return invoke<TranslateScanSummary>('scan_instance_translatables', {
      instanceId,
      options: fullOptions,
    });
  }
  const mods = loadMockState().modsByInstance[instanceId] ?? [];
  return {
    mods_scanned: mods.length,
    namespaces_found: Math.max(0, mods.length),
    total_en_keys: mods.length * 42,
    already_vi_keys: mods.length * 4,
    cached_keys: mods.length * 10,
    missing_unique_strings: mods.length * 28,
    kubejs_keys: 0,
    ftb_quest_files: 0,
    ftb_quest_strings: 0,
    patchouli_files: 0,
    patchouli_strings: 0,
    advancement_files: 0,
    advancement_strings: 0,
    detected_quest_systems: [],
    existing_pack_present: false,
    existing_pack_path: `instances/${instanceId}/.minecraft/resourcepacks/${fullOptions.pack_name}`,
  };
}

export async function translateInstanceMods(
  instanceId: string,
  options?: Partial<TranslateInstanceOptions>,
): Promise<TranslateInstanceResult> {
  const fullOptions: TranslateInstanceOptions = {
    engine: 'AutoFreePool',
    include_kubejs: true,
    include_ftb_quests: true,
    overwrite_existing_vi: false,
    auto_enable_pack: true,
    set_game_lang_vi: true,
    pack_name: 'Auto_Vietnamese_Mods.zip',
    ...options,
  };
  if (isTauriRuntime()) {
    return invoke<TranslateInstanceResult>('translate_instance_mods', {
      instanceId,
      options: fullOptions,
    });
  }
  return {
    pack_path: `instances/${instanceId}/.minecraft/resourcepacks/${fullOptions.pack_name}`,
    pack_file_name: fullOptions.pack_name,
    pack_format: 34,
    mods_processed: 0,
    namespaces_written: 0,
    keys_translated: 0,
    keys_from_cache: 0,
    keys_fetched_online: 0,
    keys_skipped_existing_vi: 0,
    ftb_quest_files_updated: 0,
    ftb_quest_strings_translated: 0,
    ftb_backup_path: null,
    patchouli_files_written: 0,
    advancement_files_written: 0,
    advancement_datapacks_written: 0,
    options_updated: true,
    provider_usage: {},
    warnings: [],
  };
}

export async function clearTranslationCache(): Promise<number> {
  if (isTauriRuntime()) {
    return invoke<number>('clear_translation_cache');
  }
  return 0;
}

export async function listenTranslateProgress(
  handler: (payload: TranslateProgressPayload) => void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {};
  return listen<TranslateProgressPayload>('translate-progress', (event) =>
    handler(event.payload),
  );
}

export function resolveMediaSrc(path?: string | null): string | null {
  if (!path) return null;
  if (
    path.startsWith('blob:') ||
    path.startsWith('data:') ||
    path.startsWith('http://') ||
    path.startsWith('https://')
  ) {
    return path;
  }
  return isTauriRuntime() ? convertFileSrc(path) : path;
}

export async function pickHeroBackground(): Promise<LauncherSettings | null> {
  if (isTauriRuntime()) {
    return invoke<LauncherSettings | null>('pick_hero_background');
  }
  return null;
}

export async function clearHeroBackground(): Promise<LauncherSettings> {
  if (isTauriRuntime()) {
    return invoke<LauncherSettings>('clear_hero_background');
  }
  const state = loadMockState();
  state.settings.hero_background_path = null;
  state.settings.hero_background_kind = null;
  saveMockState(state);
  return state.settings;
}

export async function getPlayerActivity(
  accountUuid?: string | null,
): Promise<PlayActivitySummary> {
  if (isTauriRuntime()) {
    return invoke<PlayActivitySummary>('get_player_activity', {
      accountUuid: accountUuid ?? null,
    });
  }
  const state = loadMockState();
  const totalSec = state.instances.reduce((acc, i) => acc + (i.play_time_seconds ?? 0), 0);
  const now = new Date();
  const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (6 - i));
    return {
      date: d.toISOString().slice(0, 10),
      label: labels[d.getDay()],
      active: i >= 4,
    };
  });
  // Align 53-week mock heatmap to start on Sunday
  const daysSinceSun = now.getDay();
  const start = new Date(now);
  start.setDate(now.getDate() - (daysSinceSun + 52 * 7));
  const heatmapDays: PlayActivitySummary['heatmap_days'] = [];
  let activeDays = 0;
  let yearSec = 0;
  const cursor = new Date(start);
  let idx = 0;
  while (cursor <= now) {
    const iso = cursor.toISOString().slice(0, 10);
    const activeMock = (idx > 280 && (idx % 3 === 0 || idx % 5 === 0)) || idx >= 360;
    const seconds = activeMock ? ((idx * 1731) % 12600) + 900 : 0;
    const sessions = activeMock ? ((idx % 3) + 1) : 0;
    const level: 0 | 1 | 2 | 3 | 4 =
      seconds === 0
        ? 0
        : seconds < 1800
          ? 1
          : seconds < 5400
            ? 2
            : seconds < 10800
              ? 3
              : 4;
    if (level > 0) {
      activeDays += 1;
      yearSec += seconds;
    }
    heatmapDays.push({ date: iso, seconds, sessions, level });
    cursor.setDate(cursor.getDate() + 1);
    idx += 1;
  }
  return {
    account_key: accountUuid ?? null,
    current_streak: 3,
    longest_streak: 7,
    played_today: true,
    total_sessions: state.settings.total_sessions ?? 12,
    total_play_time_seconds: totalSec,
    active_days_year: activeDays,
    year_play_time_seconds: yearSec,
    instance_play_seconds: Object.fromEntries(
      state.instances.map((i) => [i.id, i.play_time_seconds ?? 0]),
    ),
    last_7_days: last7,
    heatmap_days: heatmapDays,
  };
}

export async function getPlayerServerStats(
  username: string,
  uuid?: string | null,
  forceRefresh = false,
): Promise<PlayerServerStatsReport> {
  if (isTauriRuntime()) {
    return invoke<PlayerServerStatsReport>('get_player_server_stats', {
      username,
      uuid: uuid ?? null,
      forceRefresh,
    });
  }
  return {
    username: username || 'Player',
    uuid: uuid ?? null,
    fetched_at: new Date().toISOString(),
    servers: [
      {
        server_id: 'hypixel',
        server_name: 'Hypixel',
        status: 'found',
        rank: 'MVP+',
        rank_color: '#38BDF8',
        metrics: [
          { label: 'Level', value: '124' },
          { label: 'BedWars', value: '412' },
        ],
      },
      {
        server_id: 'wynncraft',
        server_name: 'Wynncraft',
        status: 'not_found',
        metrics: [],
        note: 'Chưa từng vào máy chủ',
      },
      {
        server_id: 'minehut',
        server_name: 'Minehut',
        status: 'found',
        rank: 'Member',
        rank_color: '#94A3B8',
        metrics: [{ label: 'Cosmetics', value: '0' }],
      },
      {
        server_id: '2b2t',
        server_name: '2b2t',
        status: 'not_found',
        metrics: [],
        note: 'Chưa từng vào máy chủ',
      },
    ],
  };
}

export async function getMojangCosmetics(
  accountId: string,
): Promise<MojangCosmeticsProfile> {
  if (isTauriRuntime()) {
    return invoke<MojangCosmeticsProfile>('get_mojang_cosmetics', { accountId });
  }
  const acc = loadMockState().accounts.find((a) => a.id === accountId);
  return {
    skin_url: acc?.skin_url ?? null,
    skin_variant: acc?.skin_variant ?? 'Classic',
    capes: [],
    active_cape_id: null,
  };
}

export async function lookupMojangSkin(
  username: string,
): Promise<MojangSkinLookupResult> {
  if (isTauriRuntime()) {
    return invoke<MojangSkinLookupResult>('lookup_mojang_skin', { username });
  }
  const clean = username.trim() || 'Notch';
  return {
    username: clean,
    uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5',
    skin_url: `https://minotar.net/skin/${encodeURIComponent(clean)}`,
    variant: 'Classic',
  };
}

export async function applyMojangSkin(
  accountId: string,
  variant: SkinVariant,
  pngBase64?: string | null,
  skinUrl?: string | null,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('apply_mojang_skin', {
      accountId,
      variant,
      pngBase64: pngBase64 ?? null,
      skinUrl: skinUrl ?? null,
    });
  }
  const state = loadMockState();
  const target = state.accounts.find((a) => a.id === accountId);
  if (!target) {
    throw new Error('Account not found');
  }
  if (pngBase64 && pngBase64.trim()) {
    target.skin_url = pngBase64.startsWith('data:')
      ? pngBase64
      : `data:image/png;base64,${pngBase64}`;
  } else if (skinUrl && skinUrl.trim()) {
    target.skin_url = skinUrl.trim();
  }
  target.skin_variant = variant;
  saveMockState(state);
  return { ...target };
}

export async function resetMojangSkin(accountId: string): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('reset_mojang_skin', { accountId });
  }
  const state = loadMockState();
  const target = state.accounts.find((a) => a.id === accountId);
  if (!target) {
    throw new Error('Account not found');
  }
  target.skin_url = null;
  target.skin_variant = 'Classic';
  saveMockState(state);
  return { ...target };
}

export async function setMojangCape(
  accountId: string,
  capeId?: string | null,
  capeUrl?: string | null,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('set_mojang_cape', {
      accountId,
      capeId: capeId ?? null,
      capeUrl: capeUrl ?? null,
    });
  }
  const state = loadMockState();
  const target = state.accounts.find((a) => a.id === accountId);
  if (!target) {
    throw new Error('Account not found');
  }
  target.cape_url = capeId ? (capeUrl ?? null) : null;
  saveMockState(state);
  return { ...target };
}

const MOCK_OUTFITS_KEY = 'aetherium_mock_outfits_v1';

export async function listSkinOutfits(): Promise<SavedSkinOutfit[]> {
  if (isTauriRuntime()) {
    return invoke<SavedSkinOutfit[]>('list_skin_outfits');
  }
  try {
    const raw = localStorage.getItem(MOCK_OUTFITS_KEY);
    return raw ? (JSON.parse(raw) as SavedSkinOutfit[]) : [];
  } catch {
    return [];
  }
}

export async function saveSkinOutfit(
  outfit: SavedSkinOutfit,
): Promise<SavedSkinOutfit[]> {
  if (isTauriRuntime()) {
    return invoke<SavedSkinOutfit[]>('save_skin_outfit', { outfit });
  }
  const current = await listSkinOutfits();
  const next = [outfit, ...current.filter((o) => o.id !== outfit.id)];
  try {
    localStorage.setItem(MOCK_OUTFITS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function deleteSkinOutfit(
  outfitId: string,
): Promise<SavedSkinOutfit[]> {
  if (isTauriRuntime()) {
    return invoke<SavedSkinOutfit[]>('delete_skin_outfit', { outfitId });
  }
  const current = await listSkinOutfits();
  const next = current.filter((o) => o.id !== outfitId);
  try {
    localStorage.setItem(MOCK_OUTFITS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

let browserServerCatalogCache: GlobalServerItem[] | null = null;

export async function searchGlobalServers(params?: {
  query?: string;
  region?: string;
  gamemode?: string;
  sort?: 'popular' | 'players' | 'name';
  onlyCrossplay?: boolean;
  page?: number;
  pageSize?: number;
}): Promise<GlobalServerSearchResponse> {
  const query = params?.query ?? '';
  const region = params?.region ?? 'ALL';
  const gamemode = params?.gamemode ?? 'ALL';
  const sort = params?.sort ?? 'popular';
  const onlyCrossplay = params?.onlyCrossplay ?? false;
  const page = params?.page ?? 0;
  const pageSize = params?.pageSize ?? 24;

  if (isTauriRuntime()) {
    return invoke<GlobalServerSearchResponse>('search_global_servers', {
      query,
      region,
      gamemode,
      sort,
      onlyCrossplay,
      page,
      pageSize,
    });
  }

  // Browser preview fallback: directly load ServerMappings JSON (CORS-enabled CDN)
  if (!browserServerCatalogCache) {
    try {
      const resp = await fetch('https://servermappings.lunarclientcdn.com/servers.json');
      if (resp.ok) {
        const arr = (await resp.json()) as Array<Record<string, unknown>>;
        browserServerCatalogCache = arr
          .filter((it) => !it.inactive && (it.primaryAddress || Array.isArray(it.addresses)))
          .map((it) => {
            const imgs = (it.images as Record<string, string> | undefined) ?? {};
            const locs = (it.localizedDescriptions as Record<string, string> | undefined) ?? {};
            const addrs = Array.isArray(it.addresses) ? (it.addresses as string[]) : [];
            const regions = Array.isArray(it.regions)
              ? (it.regions as string[]).map((r) => String(r).toUpperCase())
              : [];
            return {
              id: String(it.id ?? ''),
              name: String(it.name ?? it.id ?? ''),
              address: String(it.primaryAddress ?? addrs[0] ?? ''),
              description: String(it.description ?? ''),
              description_vi: locs['vi-VN'] ?? locs['vi'] ?? null,
              logo_url: imgs['logo-128'] ?? imgs['logo-256'] ?? imgs['logo'] ?? null,
              background_url: imgs['background-720'] ?? imgs['background-480'] ?? imgs['background'] ?? null,
              primary_color: typeof it.primaryColor === 'string' ? it.primaryColor : null,
              secondary_color: typeof it.secondaryColor === 'string' ? it.secondaryColor : null,
              region: String(it.primaryRegion ?? regions[0] ?? 'GLOBAL').toUpperCase(),
              regions,
              gamemodes: Array.isArray(it.gameTypes) ? (it.gameTypes as string[]) : [],
              versions: Array.isArray(it.minecraftVersions) ? (it.minecraftVersions as string[]) : [],
              crossplay: Boolean(it.crossplay),
              players_online: null,
              players_max: null,
              source: 'servermappings',
            } satisfies GlobalServerItem;
          })
          .filter((s) => Boolean(s.address));
      }
    } catch {
      browserServerCatalogCache = [];
    }
  }

  const all = browserServerCatalogCache ?? [];
  const q = query.trim().toLowerCase();
  const reg = region.trim().toUpperCase();
  const gm = gamemode.trim().toLowerCase();

  const regionSet = new Set<string>();
  const gmCounts = new Map<string, number>();
  for (const s of all) {
    if (s.region && s.region !== 'GLOBAL') regionSet.add(s.region);
    for (const r of s.regions) if (r && r !== 'GLOBAL') regionSet.add(r);
    for (const g of s.gamemodes) gmCounts.set(g, (gmCounts.get(g) ?? 0) + 1);
  }

  const featuredRank = (id: string) => {
    const order = [
      'hypixel', 'donutsmp', 'wynncraft', 'cubecraft', 'mccisland', 'hoplite',
      'complex', 'pikanetwork', 'jartexnetwork', '2b2t', 'blocksmc', 'minemen',
      'pvplegacy', 'minehut', 'opblocks', 'gommehd',
    ];
    const idx = order.indexOf(id.toLowerCase());
    return idx === -1 ? 0 : (order.length - idx) * 20000;
  };

  const filtered = all
    .filter((s) => {
      if (onlyCrossplay && !s.crossplay) return false;
      if (reg && reg !== 'ALL' && s.region !== reg && !s.regions.includes(reg)) return false;
      if (gm && gm !== 'all' && !s.gamemodes.some((g) => g.toLowerCase() === gm)) return false;
      if (q) {
        const hit =
          s.name.toLowerCase().includes(q) ||
          s.address.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          (s.description_vi?.toLowerCase().includes(q) ?? false) ||
          s.gamemodes.some((g) => g.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      const sa = featuredRank(a.id) + (a.background_url ? 10000 : 0) + (a.logo_url ? 2000 : 0) + (a.players_online ?? 0);
      const sb = featuredRank(b.id) + (b.background_url ? 10000 : 0) + (b.logo_url ? 2000 : 0) + (b.players_online ?? 0);
      return sb - sa || a.name.localeCompare(b.name);
    });

  return {
    total: filtered.length,
    page,
    page_size: pageSize,
    available_regions: Array.from(regionSet).sort(),
    available_gamemodes: Array.from(gmCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 24)
      .map(([k]) => k),
    servers: filtered.slice(page * pageSize, (page + 1) * pageSize),
  };
}

export async function getSystemMediaSession(): Promise<SystemMediaSession | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<SystemMediaSession | null>('get_system_media_session');
  } catch {
    return null;
  }
}

export async function controlSystemMedia(
  action: SystemMediaAction,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  try {
    return await invoke<boolean>('control_system_media', { action });
  } catch {
    return false;
  }
}

export const tauriClient = {
  isTauriRuntime,
  getSettings,
  updateSettings,
  listAccounts,
  loginMicrosoftPopup,
  startMicrosoftDeviceLogin,
  pollMicrosoftDeviceLogin,
  removeAccount,
  setActiveAccount,
  updateAccountSkin,
  cloneMojangSkin,
  scanJavaInstallations,
  installJavaRuntime,
  listMcVersions,
  listLoaderVersions,
  listInstances,
  createInstance,
  deleteInstance,
  launchInstance,
  analyzeLatestCrash,
  hasBuiltinCurseForgeKey,
  listCurseForgeCategories,
  searchContent,
  getContentProjectDetails,
  listContentProjectVersions,
  installContentItem,
  installModpackAsInstance,
  listInstalledMods,
  toggleModFile,
  setModFilesEnabled,
  deleteModFilesBatch,
  checkInstanceUpdates,
  updateInstanceMods,
  importMrpack,
  importMrpackAsInstance,
  listInstanceWorlds,
  backupInstanceWorld,
  listInstanceScreenshots,
  listInstanceServers,
  pingMcServer,
  pingServersBatch,
  saveInstanceServers,
  listWorldBackups,
  restoreInstanceWorld,
  updateInstanceConfig,
  duplicateInstance,
  exportInstanceMrpack,
  stopRunningInstance,
  getProcessTelemetry,
  recordInstancePlaytime,
  scanInstanceMods,
  installPerformancePreset,
  listInstalledPacks,
  togglePackFile,
  deleteInstanceContentFile,
  openInstanceFolder,
  readInstanceOptions,
  writeInstanceOptions,
  writeInstanceOptionsEntries,
  copyInstanceKeybinds,
  openExternalUrl,
  windowMinimize,
  windowToggleMaximize,
  windowIsMaximized,
  windowClose,
  checkLauncherUpdate,
  installLauncherUpdate,
  listenUpdaterProgress,
  buildJvmFlagsPreview,
  analyzeCrashSimulated,
  listenGameLog,
  listenGameExit,
  listenDownloadProgress,
  listenLauncherHibernate,
  getHardwareProfile,
  computeAutoTune,
  applyPerfPresetToInstance,
  previewJvmFlags,
  installJavaRuntimeWithVendor,
  applyInstanceOptionsPreset,
  restoreInstanceOptionsBackup,
  getOsBoostStatus,
  restoreOsGpuPreferences,
  getInstancePerfMetrics,
  clearSafeFallback,
  scanInstanceTranslatables,
  translateInstanceMods,
  clearTranslationCache,
  listenTranslateProgress,
  resolveMediaSrc,
  pickHeroBackground,
  clearHeroBackground,
  getPlayerActivity,
  getPlayerServerStats,
  getMojangCosmetics,
  lookupMojangSkin,
  applyMojangSkin,
  resetMojangSkin,
  setMojangCape,
  listSkinOutfits,
  saveSkinOutfit,
  deleteSkinOutfit,
  searchGlobalServers,
  getSystemMediaSession,
  controlSystemMedia,
};
