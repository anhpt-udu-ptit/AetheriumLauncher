import { invoke, isTauri } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type {
  AccountProfile,
  AccountType,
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
  WorldInfo,
  ContentItem,
  ContentSearchFilters,
} from '../types';

const MOCK_STORAGE_KEY = 'aethercraft_mock_state_v1';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || isTauri();
}

/** Minimal RFC-1321 MD5 implementation in pure TypeScript for deterministic Minecraft OfflinePlayer UUID v3 in browser dev mode */
function md5Bytes(input: string): Uint8Array {
  const utf8 = new TextEncoder().encode(input);
  const origBitLen = utf8.length * 8;
  const padLen = ((56 - ((utf8.length + 1) % 64)) + 64) % 64;
  const msg = new Uint8Array(utf8.length + 1 + padLen + 8);
  msg.set(utf8, 0);
  msg[utf8.length] = 0x80;
  const view = new DataView(msg.buffer);
  view.setUint32(msg.length - 8, origBitLen >>> 0, true);
  view.setUint32(msg.length - 4, Math.floor(origBitLen / 0x100000000), true);

  const s = [
    7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
  ];
  const K = new Uint32Array(64);
  for (let i = 0; i < 64; i++) {
    K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let chunk = 0; chunk < msg.length; chunk += 64) {
    const M = new Uint32Array(16);
    for (let j = 0; j < 16; j++) {
      M[j] = view.getUint32(chunk + j * 4, true);
    }
    let A = a0;
    let B = b0;
    let C = c0;
    let D = d0;

    for (let i = 0; i < 64; i++) {
      let F = 0;
      let g = 0;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) % 16;
      }
      F = (F + A + K[i] + M[g]) >>> 0;
      A = D;
      D = C;
      C = B;
      const rot = s[i];
      B = (B + ((F << rot) | (F >>> (32 - rot)))) >>> 0;
    }

    a0 = (a0 + A) >>> 0;
    b0 = (b0 + B) >>> 0;
    c0 = (c0 + C) >>> 0;
    d0 = (d0 + D) >>> 0;
  }

  const out = new Uint8Array(16);
  const outView = new DataView(out.buffer);
  outView.setUint32(0, a0, true);
  outView.setUint32(4, b0, true);
  outView.setUint32(8, c0, true);
  outView.setUint32(12, d0, true);
  return out;
}

export function generateOfflineUuidBrowser(username: string): string {
  const bytes = md5Bytes(`OfflinePlayer:${username}`);
  bytes[6] = (bytes[6] & 0x0f) | 0x30;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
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
  const defaultAccountId = 'offline-steve';
  const defaultUuid = generateOfflineUuidBrowser('Steve');
  return {
    settings: {
      data_root: 'C:\\Users\\Player\\AppData\\Roaming\\mc-launcher',
      default_ram_mb: 4096,
      default_jvm_preset: 'AikarG1GC',
      concurrent_downloads: 16,
      language: 'vi',
      active_ui_kit: 'overworld-rpg',
      custom_theme_tokens: {},
      microsoft_client_id: null,
      curseforge_api_key: null,
      close_launcher_on_play: false,
      local_skin_server_port: 25585,
    },
    accounts: [
      {
        id: defaultAccountId,
        username: 'Steve',
        uuid: defaultUuid,
        account_type: 'Offline',
        access_token: 'offline-local-token',
        refresh_token: null,
        expires_at: null,
        skin_url: null,
        cape_url: null,
        skin_variant: 'Classic',
        yggdrasil_auth_url: null,
        local_skin_enabled: true,
      },
    ],
    activeAccountId: defaultAccountId,
    instances: [
      {
        id: 'fabric-1-21-4',
        name: 'Overworld SMP (Fabric)',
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
          display_name: 'Overworld Citadel',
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
          motd: 'Overworld Friends Survival SMP',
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

export function buildJvmFlagsPreview(
  preset: JvmPreset,
  ramMb: number,
  javaMajor: number,
  customArgs: string[] = [],
): string[] {
  const ram = Math.max(512, ramMb);
  const flags: string[] = [];

  if (preset === 'AikarG1GC') {
    const highMem = ram >= 12288;
    flags.push(
      `-Xms${ram}M`,
      `-Xmx${ram}M`,
      '-XX:+UseG1GC',
      '-XX:+ParallelRefProcEnabled',
      '-XX:MaxGCPauseMillis=200',
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+DisableExplicitGC',
      '-XX:+AlwaysPreTouch',
      `-XX:G1NewSizePercent=${highMem ? 40 : 30}`,
      `-XX:G1MaxNewSizePercent=${highMem ? 50 : 40}`,
      `-XX:G1HeapRegionSize=${highMem ? '16M' : '8M'}`,
      `-XX:G1ReservePercent=${highMem ? 15 : 20}`,
      '-XX:G1HeapWastePercent=5',
      '-XX:G1MixedGCCountTarget=4',
      `-XX:InitiatingHeapOccupancyPercent=${highMem ? 20 : 15}`,
      '-XX:G1MixedGCLiveThresholdPercent=90',
      '-XX:G1RSetUpdatingPauseTimePercent=5',
      '-XX:SurvivorRatio=32',
      '-XX:+PerfDisableSharedMem',
      '-XX:MaxTenuringThreshold=1',
      '-Dusing.aikars.flags=https://mcflags.emc.gs',
      '-Daikars.new.flags=true',
    );
  } else if (preset === 'GenerationalZGC') {
    flags.push(`-Xms${ram}M`, `-Xmx${ram}M`);
    if (javaMajor >= 21) {
      flags.push(
        '-XX:+UseZGC',
        '-XX:+ZGenerational',
        '-XX:+AlwaysPreTouch',
        '-XX:+DisableExplicitGC',
      );
    } else {
      flags.push(
        '-XX:+UseG1GC',
        '-XX:+ParallelRefProcEnabled',
        '-XX:MaxGCPauseMillis=200',
        '-XX:+UnlockExperimentalVMOptions',
        '-XX:+DisableExplicitGC',
        '-XX:+AlwaysPreTouch',
      );
    }
  } else if (preset === 'Shenandoah') {
    flags.push(
      `-Xms${ram}M`,
      `-Xmx${ram}M`,
      '-XX:+UnlockExperimentalVMOptions',
      '-XX:+UseShenandoahGC',
      '-XX:ShenandoahGCHeuristics=adaptive',
      '-XX:+AlwaysPreTouch',
      '-XX:+DisableExplicitGC',
    );
  } else if (preset === 'Standard') {
    const xms = Math.max(512, Math.min(ram, 1024));
    flags.push(`-Xms${xms}M`, `-Xmx${ram}M`, '-XX:+UseG1GC');
  } else {
    const hasXms = customArgs.some((a) => a.trim().startsWith('-Xms'));
    const hasXmx = customArgs.some((a) => a.trim().startsWith('-Xmx'));
    if (!hasXms) flags.push(`-Xms${Math.max(512, Math.min(ram, 1024))}M`);
    if (!hasXmx) flags.push(`-Xmx${ram}M`);
  }

  for (const arg of customArgs) {
    const trimmed = arg.trim();
    if (trimmed) flags.push(trimmed);
  }
  return flags;
}

export function analyzeCrashSimulated(
  type: 'java' | 'oom' | 'mixin' | 'dependency',
): CrashAnalysisReport {
  switch (type) {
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

export async function createOfflineAccount(
  username: string,
  skinVariant: SkinVariant = 'Classic',
  localSkinEnabled = true,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('create_offline_account', {
      username,
      skinVariant,
      localSkinEnabled,
    });
  }
  const state = loadMockState();
  const cleanName = username.trim() || 'Player';
  const profile: AccountProfile = {
    id: `offline-${Date.now()}`,
    username: cleanName,
    uuid: generateOfflineUuidBrowser(cleanName),
    account_type: 'Offline',
    access_token: 'offline-local-token',
    refresh_token: null,
    expires_at: null,
    skin_url: null,
    cape_url: null,
    skin_variant: skinVariant,
    yggdrasil_auth_url: null,
    local_skin_enabled: localSkinEnabled,
  };
  state.accounts.push(profile);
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
    yggdrasil_auth_url: null,
    local_skin_enabled: false,
  };
  state.accounts.push(profile);
  state.activeAccountId = profile.id;
  saveMockState(state);
  return profile;
}

export async function loginYggdrasil(
  provider: AccountType,
  usernameOrEmail: string,
  password: string,
  customUrl?: string | null,
): Promise<AccountProfile> {
  if (isTauriRuntime()) {
    return invoke<AccountProfile>('login_yggdrasil', {
      provider,
      usernameOrEmail,
      password,
      customUrl: customUrl ?? null,
    });
  }
  const state = loadMockState();
  const name = usernameOrEmail.split('@')[0] || 'YggPlayer';
  const authUrl =
    provider === 'ElyBy'
      ? 'https://authserver.ely.by'
      : provider === 'LittleSkin'
        ? 'https://littleskin.cn/api/yggdrasil'
        : customUrl || 'https://auth.example.com/api/yggdrasil';

  const profile: AccountProfile = {
    id: `ygg-${Date.now()}`,
    username: name,
    uuid: generateOfflineUuidBrowser(`${provider}:${name}`),
    account_type: provider,
    access_token: 'yggdrasil-token-demo',
    refresh_token: null,
    expires_at: null,
    skin_url: null,
    cape_url: null,
    skin_variant: 'Classic',
    yggdrasil_auth_url: authUrl,
    local_skin_enabled: true,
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
  const dataUrl = pngBase64.startsWith('data:')
    ? pngBase64
    : `data:image/png;base64,${pngBase64}`;
  if (isCape) {
    target.cape_url = dataUrl;
  } else {
    target.skin_url = dataUrl;
  }
  if (skinVariant) {
    target.skin_variant = skinVariant;
  }
  target.local_skin_enabled = true;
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
  target.local_skin_enabled = true;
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
  source: 'Modrinth' | 'CurseForge',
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
  const fileName = `${item.slug}-${item.latest_version_id ?? '1.0.0'}.jar`;
  const installed: InstalledModFile = {
    file_name: fileName,
    enabled: true,
    size_bytes: 1_048_576,
    sha1: `mock-${item.id}`,
    update_available: false,
    latest_version_id: item.latest_version_id ?? '1.0.0',
    latest_file_url: null,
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
  };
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

export const tauriClient = {
  isTauriRuntime,
  getSettings,
  updateSettings,
  listAccounts,
  createOfflineAccount,
  startMicrosoftDeviceLogin,
  pollMicrosoftDeviceLogin,
  loginYggdrasil,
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
  searchContent,
  installContentItem,
  listInstalledMods,
  toggleModFile,
  checkInstanceUpdates,
  importMrpack,
  listInstanceWorlds,
  backupInstanceWorld,
  listInstanceScreenshots,
  listInstanceServers,
  pingMcServer,
  openExternalUrl,
  windowMinimize,
  windowToggleMaximize,
  windowIsMaximized,
  windowClose,
  buildJvmFlagsPreview,
  analyzeCrashSimulated,
  listenGameLog,
  listenGameExit,
  listenDownloadProgress,
};
