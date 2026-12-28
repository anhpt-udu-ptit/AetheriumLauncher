import { create } from 'zustand';
import type {
  AccountProfile,
  ContentItem,
  CrashAnalysisReport,
  CustomThemeFile,
  DeviceCodeResponse,
  DownloadTaskProgress,
  HardwareProfile,
  InstanceConfig,
  JavaInstallation,
  LauncherSettings,
  ModLoaderType,
  NavTabId,
  PerfPresetId,
  QuickPlayTarget,
  SkinVariant,
  ThemeTokens,
  UiverseKitId,
  UpdateAssetInfo,
  UpdateCheckResult,
  UpdaterProgressPayload,
} from '../types';
import {
  applyThemeToDocument,
  normalizeKitId,
  parseAetheriumThemeJson,
} from '../services/themeEngine';
import {
  tauriClient,
  type CreateInstanceInput,
  type UpdateInstanceInput,
} from '../services/tauriClient';

export interface LauncherState {
  initialized: boolean;
  activeTab: NavTabId;
  language: 'vi' | 'en';
  globalSearchQuery: string;
  settings: LauncherSettings;

  accounts: AccountProfile[];
  activeAccountId: string | null;

  instances: InstanceConfig[];
  selectedInstanceId: string | null;
  isLaunching: boolean;
  runningPid: number | null;
  runningInstanceId: string | null;
  runningAccountUuid: string | null;
  runningLastFlushedAt: number | null;
  liveMemoryMb: number;
  runningStartedAt: number | null;

  javaList: JavaInstallation[];
  hardwareProfile: HardwareProfile | null;
  isHibernating: boolean;
  currentMediaThumb: string | null;
  setCurrentMediaThumb: (url: string | null) => void;
  downloads: DownloadTaskProgress[];
  logs: string[];
  latestCrash: CrashAnalysisReport | null;
  lastLaunchInstanceId: string | null;
  autoCheckModsBeforeLaunch: boolean;
  setAutoCheckModsBeforeLaunch: (enabled: boolean) => void;
  dismissCrash: () => void;

  activeKit: UiverseKitId;
  customTokens: Partial<ThemeTokens>;

  updateInfo: UpdateCheckResult | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateProgress: UpdaterProgressPayload | null;
  updateModalOpen: boolean;
  setUpdateModalOpen: (open: boolean) => void;
  checkForUpdate: (showModalIfNoUpdate?: boolean) => Promise<UpdateCheckResult | null>;
  installAvailableUpdate: (asset?: UpdateAssetInfo) => Promise<void>;

  initialize: () => Promise<void>;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  instanceSettingsOpen: boolean;
  setInstanceSettingsOpen: (open: boolean) => void;
  openInstanceSettings: (instanceId?: string | null) => void;
  setActiveTab: (tab: NavTabId) => void;
  setLanguage: (lang: 'vi' | 'en') => void;
  setGlobalSearchQuery: (query: string) => void;
  updateSettings: (partial: Partial<LauncherSettings>) => Promise<void>;

  loginMicrosoftPopup: () => Promise<AccountProfile>;
  startMicrosoftLogin: () => Promise<DeviceCodeResponse>;
  pollMicrosoftLogin: (deviceCode: string) => Promise<AccountProfile>;
  removeAccount: (id: string) => Promise<void>;
  setActiveAccount: (id: string) => Promise<void>;
  updateAccountSkin: (
    id: string,
    pngBase64: string,
    isCape: boolean,
    variant?: SkinVariant,
  ) => Promise<AccountProfile>;
  cloneMojangSkin: (
    id: string,
    mojangUsername: string,
  ) => Promise<AccountProfile>;

  selectInstance: (id: string | null) => void;
  refreshInstances: () => Promise<void>;
  createInstance: (input: CreateInstanceInput) => Promise<InstanceConfig>;
  installModpackAsInstance: (
    item: ContentItem,
    targetInstanceId?: string | null,
    preferredMcVersion?: string | null,
    preferredLoader?: ModLoaderType | null,
  ) => Promise<InstanceConfig>;
  updateInstance: (input: UpdateInstanceInput) => Promise<InstanceConfig>;
  duplicateInstance: (id: string, newName?: string) => Promise<InstanceConfig>;
  deleteInstance: (id: string) => Promise<void>;
  launchInstance: (
    id: string,
    quickPlay?: QuickPlayTarget,
    skipPrecheck?: boolean,
  ) => Promise<void>;
  stopRunningInstance: () => Promise<void>;
  pollRunningTelemetry: () => Promise<void>;

  scanJava: () => Promise<void>;
  installJava: (major: number) => Promise<JavaInstallation>;
  scanHardwareProfile: (forceRefresh?: boolean) => Promise<HardwareProfile | null>;
  applyPerfPreset: (
    instanceId: string,
    preset: PerfPresetId,
    applyOptionsTxt?: boolean,
  ) => Promise<InstanceConfig>;
  clearSafeFallback: (instanceId: string) => Promise<void>;

  upsertDownload: (task: DownloadTaskProgress) => void;
  appendLog: (line: string) => void;
  clearLogs: () => void;
  simulateCrashTest: (
    type: 'java' | 'oom' | 'mixin' | 'dependency' | 'jvm',
  ) => void;

  setUiKit: (kitId: UiverseKitId) => void;
  setCustomTokens: (tokens: Partial<Record<keyof ThemeTokens, ThemeTokens[keyof ThemeTokens] | null>>) => void;
  resetThemeTokens: () => void;
  importThemeJson: (raw: string) => CustomThemeFile;
}

const DEFAULT_SETTINGS: LauncherSettings = {
  data_root: '',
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
  hero_background_path: null,
  hero_background_kind: null,
  play_dates: [],
  total_sessions: 0,
  hypixel_api_key: null,
  seasonal_effect: 'auto',
  seasonal_intensity: 'balanced',
};

let eventsBound = false;
let initPromise: Promise<void> | null = null;
let intentionalStopPids = new Set<number>();
let eventUnlisteners: Array<() => void> = [];
let logBatchBuffer: string[] = [];
let logFlushTimer: ReturnType<typeof setTimeout> | null = null;
let playtimeFlushTimer: ReturnType<typeof setInterval> | null = null;

function clearPlaytimeFlushTimer() {
  if (playtimeFlushTimer !== null) {
    clearInterval(playtimeFlushTimer);
    playtimeFlushTimer = null;
  }
}

function safeLocalStorageGet(key: string): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeLocalStorageSet(key: string, value: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota/privacy failures
  }
}

export const LAST_PLAYED_INSTANCE_KEY = 'ae_last_played_instance_id';

export function pickLastPlayedInstanceId(
  instances: InstanceConfig[],
  fallbackId?: string | null,
): string | null {
  if (instances.length === 0) return null;

  let bestId: string | null = null;
  let bestTs = -Infinity;

  for (const inst of instances) {
    if (!inst.last_played) continue;
    const ts = Date.parse(inst.last_played);
    if (!Number.isFinite(ts)) continue;
    if (ts > bestTs || (ts === bestTs && fallbackId && inst.id === fallbackId)) {
      bestTs = ts;
      bestId = inst.id;
    }
  }

  if (bestId) return bestId;
  if (fallbackId && instances.some((i) => i.id === fallbackId)) {
    return fallbackId;
  }
  return instances[0].id;
}

function bindLauncherEvents(
  get: () => LauncherState,
  set: (partial: Partial<LauncherState> | ((state: LauncherState) => Partial<LauncherState>)) => void,
) {
  if (eventsBound) return;
  eventsBound = true;
  const register = (p: Promise<() => void>) => {
    p.then((unlisten) => {
      eventUnlisteners.push(unlisten);
    }).catch(() => {});
  };
  register(tauriClient.listenGameLog((line) => get().appendLog(line)));
  register(
    tauriClient.listenGameExit((report) => {
      clearPlaytimeFlushTimer();
      const currentPid = get().runningPid;
      const wasIntentionalStop =
        currentPid !== null && intentionalStopPids.has(currentPid);
      if (currentPid !== null) {
        intentionalStopPids.delete(currentPid);
      }
      if (!wasIntentionalStop) {
        const lastFlushed = get().runningLastFlushedAt ?? get().runningStartedAt;
        const instId = get().runningInstanceId ?? get().selectedInstanceId;
        const accUuid = get().runningAccountUuid;
        if (lastFlushed && instId) {
          const elapsedSec = Math.max(1, Math.round((Date.now() - lastFlushed) / 1000));
          tauriClient
            .recordInstancePlaytime(instId, elapsedSec, accUuid)
            .then((total) => {
              set((state) => ({
                instances: state.instances.map((i) =>
                  i.id === instId ? { ...i, play_time_seconds: total } : i,
                ),
              }));
            })
            .catch(() => {});
        }
      }
      set({
        isLaunching: false,
        runningPid: null,
        runningInstanceId: null,
        runningAccountUuid: null,
        runningLastFlushedAt: null,
        liveMemoryMb: 0,
        runningStartedAt: null,
        latestCrash: !wasIntentionalStop && report.error_code !== 0 ? report : null,
      });
      get().appendLog(
        `[Launcher] Minecraft exited with code ${report.error_code} (${report.category}).`,
      );
    }),
  );
  register(tauriClient.listenDownloadProgress((progress) => get().upsertDownload(progress)));
  register(tauriClient.listenUpdaterProgress((progress) => set({ updateProgress: progress })));
  register(
    tauriClient.listenLauncherHibernate((hibernating) => {
      set({ isHibernating: hibernating });
      if (typeof document !== 'undefined') {
        if (hibernating) {
          document.documentElement.setAttribute('data-hibernating', 'true');
        } else {
          document.documentElement.removeAttribute('data-hibernating');
        }
      }
    }),
  );
}

export const useLauncherStore = create<LauncherState>((set, get) => ({
  initialized: false,
  activeTab: 'dashboard',
  mobileNavOpen: false,
  instanceSettingsOpen: false,
  language: 'vi',
  globalSearchQuery: '',
  settings: DEFAULT_SETTINGS,

  accounts: [],
  activeAccountId: null,

  instances: [],
  selectedInstanceId: null,
  isLaunching: false,
  runningPid: null,
  runningInstanceId: null,
  runningAccountUuid: null,
  runningLastFlushedAt: null,
  liveMemoryMb: 0,
  runningStartedAt: null,

  javaList: [],
  hardwareProfile: null,
  isHibernating: false,
  currentMediaThumb: null,
  setCurrentMediaThumb: (url) =>
    set((state) => (state.currentMediaThumb === url ? state : { currentMediaThumb: url })),
  downloads: [],
  logs: [
    '[Aetherium] Aetherium Launcher initialized. Ready to play.',
    '[Aetherium] Ready — Select an instance and press PLAY to start.',
  ],
  latestCrash: null,
  lastLaunchInstanceId: null,
  autoCheckModsBeforeLaunch: safeLocalStorageGet('ae_auto_check_mods') !== '0',
  setAutoCheckModsBeforeLaunch: (enabled) => {
    safeLocalStorageSet('ae_auto_check_mods', enabled ? '1' : '0');
    set({ autoCheckModsBeforeLaunch: enabled });
  },
  dismissCrash: () => set({ latestCrash: null }),

  activeKit: 'aether-prismatic',
  customTokens: {},

  updateInfo: null,
  checkingUpdate: false,
  installingUpdate: false,
  updateProgress: null,
  updateModalOpen: false,
  setUpdateModalOpen: (open) => set({ updateModalOpen: open }),

  initialize: async () => {
    if (get().initialized) return;
    if (initPromise) return initPromise;

    initPromise = (async () => {
    try {
      const [settings, accounts, instances] = await Promise.all([
        tauriClient.getSettings(),
        tauriClient.listAccounts(),
        tauriClient.listInstances(),
      ]);

      const kit = normalizeKitId(settings.active_ui_kit);
      const tokens =
        settings.custom_theme_tokens &&
        typeof settings.custom_theme_tokens === 'object'
          ? (settings.custom_theme_tokens as Partial<ThemeTokens>)
          : {};
      const lang: 'vi' | 'en' = settings.language === 'en' ? 'en' : 'vi';

      applyThemeToDocument(kit, tokens);

      set({
        initialized: true,
        settings: { ...settings, active_ui_kit: kit, language: lang },
        language: lang,
        activeKit: kit,
        customTokens: tokens,
        accounts,
        activeAccountId: accounts[0]?.id ?? null,
        instances,
        selectedInstanceId: pickLastPlayedInstanceId(
          instances,
          safeLocalStorageGet(LAST_PLAYED_INSTANCE_KEY),
        ),
      });

      bindLauncherEvents(get, set);

      // Non-blocking background Java & hardware scans for instant cold startup
      tauriClient
        .scanJavaInstallations()
        .then((javaList) => set({ javaList }))
        .catch(() => {});
      tauriClient
        .getHardwareProfile(false)
        .then((hw) => set({ hardwareProfile: hw }))
        .catch(() => {});

      if (settings.auto_check_updates !== false) {
        setTimeout(() => {
          get().checkForUpdate(false).catch(() => {});
        }, 1500);
      }
    } catch (err) {
      applyThemeToDocument(get().activeKit, get().customTokens);
      bindLauncherEvents(get, set);
      set({ initialized: true });
      get().appendLog(
        `[Launcher/WARN] Initialization fallback active: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      initPromise = null;
    }
    })();
    return initPromise;
  },

  setActiveTab: (tab) => set({ activeTab: tab, mobileNavOpen: false }),
  setMobileNavOpen: (open) => set({ mobileNavOpen: open }),
  setInstanceSettingsOpen: (open) => set({ instanceSettingsOpen: open }),
  openInstanceSettings: (instanceId) =>
    set((state) => ({
      activeTab: 'instances',
      mobileNavOpen: false,
      selectedInstanceId: instanceId !== undefined ? instanceId : state.selectedInstanceId,
      instanceSettingsOpen: true,
    })),

  setLanguage: (lang) => {
    const updated: LauncherSettings = { ...get().settings, language: lang };
    set({ language: lang, settings: updated });
    tauriClient.updateSettings(updated).catch(() => {});
  },

  setGlobalSearchQuery: (query) => set({ globalSearchQuery: query }),

  updateSettings: async (partial) => {
    const prevSettings = get().settings;
    const prevLanguage = get().language;
    const merged: LauncherSettings = { ...prevSettings, ...partial };
    set({ settings: merged });
    if (partial.language) {
      set({ language: partial.language === 'en' ? 'en' : 'vi' });
    }
    try {
      const saved = await tauriClient.updateSettings(merged);
      set({ settings: saved });
    } catch (err) {
      set({ settings: prevSettings, language: prevLanguage });
      throw err;
    }
  },

  loginMicrosoftPopup: async () => {
    const profile = await tauriClient.loginMicrosoftPopup();
    const accounts = await tauriClient.listAccounts();
    set({ accounts, activeAccountId: profile.id });
    return profile;
  },

  startMicrosoftLogin: async () => {
    return tauriClient.startMicrosoftDeviceLogin(
      get().settings.microsoft_client_id,
    );
  },

  pollMicrosoftLogin: async (deviceCode) => {
    const profile = await tauriClient.pollMicrosoftDeviceLogin(
      deviceCode,
      get().settings.microsoft_client_id,
    );
    set((state) => ({
      accounts: [...state.accounts.filter((a) => a.id !== profile.id), profile],
      activeAccountId: profile.id,
    }));
    return profile;
  },

  removeAccount: async (id) => {
    await tauriClient.removeAccount(id);
    set((state) => {
      const next = state.accounts.filter((a) => a.id !== id);
      const nextActive =
        state.activeAccountId === id
          ? (next[0]?.id ?? null)
          : state.activeAccountId;
      return { accounts: next, activeAccountId: nextActive };
    });
  },

  setActiveAccount: async (id) => {
    await tauriClient.setActiveAccount(id);
    set({ activeAccountId: id });
  },

  updateAccountSkin: async (id, pngBase64, isCape, variant) => {
    const updated = await tauriClient.updateAccountSkin(
      id,
      pngBase64,
      isCape,
      variant,
    );
    set((state) => ({
      accounts: state.accounts.map((a) => (a.id === id ? updated : a)),
    }));
    return updated;
  },

  cloneMojangSkin: async (id, mojangUsername) => {
    const updated = await tauriClient.cloneMojangSkin(id, mojangUsername);
    set((state) => ({
      accounts: state.accounts.map((a) => (a.id === id ? updated : a)),
    }));
    return updated;
  },

  selectInstance: (id) => set({ selectedInstanceId: id }),

  refreshInstances: async () => {
    const list = await tauriClient.listInstances();
    set((state) => ({
      instances: list,
      selectedInstanceId:
        state.selectedInstanceId && list.some((i) => i.id === state.selectedInstanceId)
          ? state.selectedInstanceId
          : (list[0]?.id ?? null),
    }));
  },

  createInstance: async (input) => {
    const created = await tauriClient.createInstance(input);
    set((state) => ({
      instances: [created, ...state.instances],
      selectedInstanceId: created.id,
    }));
    return created;
  },

  installModpackAsInstance: async (
    item,
    targetInstanceId,
    preferredMcVersion,
    preferredLoader,
  ) => {
    const resultInst = await tauriClient.installModpackAsInstance(
      item,
      targetInstanceId,
      preferredMcVersion,
      preferredLoader,
    );
    const list = await tauriClient.listInstances();
    set({
      instances: list.length > 0 ? list : [resultInst],
      selectedInstanceId: resultInst.id,
    });
    get().appendLog(
      `[Modpack] Đã cài đặt Modpack "${item.title}" -> Instance "${resultInst.name}" (${resultInst.mc_version} / ${resultInst.loader}).`,
    );
    return resultInst;
  },

  updateInstance: async (input) => {
    const updated = await tauriClient.updateInstanceConfig(input);
    set((state) => ({
      instances: state.instances.map((i) =>
        i.id === updated.id ? updated : i,
      ),
    }));
    return updated;
  },

  duplicateInstance: async (id, newName) => {
    const cloned = await tauriClient.duplicateInstance(id, newName);
    set((state) => ({
      instances: [cloned, ...state.instances],
      selectedInstanceId: cloned.id,
    }));
    return cloned;
  },

  deleteInstance: async (id) => {
    await tauriClient.deleteInstance(id);
    set((state) => {
      const next = state.instances.filter((i) => i.id !== id);
      const nextSelected =
        state.selectedInstanceId === id
          ? pickLastPlayedInstanceId(next, safeLocalStorageGet(LAST_PLAYED_INSTANCE_KEY))
          : state.selectedInstanceId;
      return { instances: next, selectedInstanceId: nextSelected };
    });
  },

  launchInstance: async (id, quickPlay, skipPrecheck) => {
    if (get().isLaunching || get().runningPid !== null) return;
    const instance = get().instances.find((i) => i.id === id);
    const activeAcc = get().accounts.find(
      (a) => a.id === get().activeAccountId,
    );
    if (!instance) return;

    set({ isLaunching: true, latestCrash: null, lastLaunchInstanceId: id });
    get().appendLog(
      `[Launcher] Preparing "${instance.name}" (${instance.mc_version} / ${instance.loader})...`,
    );

    if (!skipPrecheck && get().autoCheckModsBeforeLaunch && instance.loader !== 'Vanilla') {
      const scan = await tauriClient.scanInstanceMods(id).catch(() => null);
      const errIssues = scan?.issues?.filter((x) => x.severity === 'error') ?? [];
      if (errIssues.length > 0) {
        const offending = Array.from(
          new Set(
            errIssues.flatMap((x) =>
              x.files && x.files.length > 0 ? x.files : [x.mod_id],
            ),
          ),
        ).filter(Boolean);
        set({
          isLaunching: false,
          latestCrash: {
            error_code: -2,
            category: 'MOD_DEPENDENCY_ERROR',
            summary_vi: errIssues[0].message_vi,
            summary_en: errIssues[0].message_en,
            causes: errIssues.map((x) =>
              get().language === 'vi' ? x.message_vi : x.message_en,
            ),
            recommendations: [
              get().language === 'vi'
                ? 'Cập nhật hoặc tạm tắt mod gây xung đột rồi nhấn Khởi chạy lại.'
                : 'Update or disable conflicting mods, then relaunch.',
            ],
            offending_mods: offending,
            raw_excerpt: errIssues.map((x) => `[${x.issue_type}] ${x.mod_id}`).join('\n'),
          },
        });
        return;
      }
    }

    if (activeAcc) {
      get().appendLog(
        `[Auth] Active player: ${activeAcc.username} [Microsoft XSTS]`,
      );
    }

    if (quickPlay) {
      get().appendLog(
        `[QuickPlay] Target ${quickPlay.mode}: ${quickPlay.identifier}`,
      );
    }

    try {
      const pid = await tauriClient.launchInstance(id, quickPlay);
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const accUuid = activeAcc?.uuid ?? null;
      safeLocalStorageSet(LAST_PLAYED_INSTANCE_KEY, id);
      set((state) => ({
        isLaunching: !tauriClient.isTauriRuntime(),
        runningPid: pid,
        runningInstanceId: id,
        selectedInstanceId: id,
        instances: state.instances.map((i) =>
          i.id === id ? { ...i, last_played: nowIso } : i,
        ),
        runningAccountUuid: accUuid,
        runningStartedAt: nowMs,
        runningLastFlushedAt: nowMs,
      }));
      clearPlaytimeFlushTimer();
      playtimeFlushTimer = setInterval(() => {
        const st = get();
        if (!st.runningPid || !st.runningInstanceId || !st.runningLastFlushedAt) return;
        const delta = Math.floor((Date.now() - st.runningLastFlushedAt) / 1000);
        if (delta < 10) return;
        const targetId = st.runningInstanceId;
        const targetAcc = st.runningAccountUuid;
        set({ runningLastFlushedAt: Date.now() });
        tauriClient
          .recordInstancePlaytime(targetId, delta, targetAcc)
          .then((total) => {
            set((cur) => ({
              instances: cur.instances.map((i) =>
                i.id === targetId ? { ...i, play_time_seconds: total } : i,
              ),
            }));
          })
          .catch(() => {});
      }, 60_000);
      get().appendLog(
        `[Launcher] Game process started (PID ${pid}). Streaming console output...`,
      );

      if (!tauriClient.isTauriRuntime()) {
        const taskId = `launch-${Date.now()}`;
        get().upsertDownload({
          task_id: taskId,
          title: `Verify ${instance.mc_version} (${instance.loader})`,
          completed_files: 12,
          total_files: 24,
          bytes_downloaded: 18_400_000,
          total_bytes: 34_200_000,
          speed_bps: 14_500_000,
          status: 'downloading',
        });

        setTimeout(() => {
          get().upsertDownload({
            task_id: taskId,
            title: `Verify ${instance.mc_version} (${instance.loader})`,
            completed_files: 24,
            total_files: 24,
            bytes_downloaded: 34_200_000,
            total_bytes: 34_200_000,
            speed_bps: 0,
            status: 'completed',
          });
          get().appendLog(
            `[Render thread/INFO]: Setting user: ${activeAcc?.username ?? 'Steve'}`,
          );
          get().appendLog(
            `[Render thread/INFO]: LWJGL 3.3.3 initialized | RAM: ${instance.ram_mb} MB (${instance.jvm_preset})`,
          );
          set({ isLaunching: false });
        }, 1200);
      }
    } catch (err) {
      clearPlaytimeFlushTimer();
      set({
        isLaunching: false,
        runningPid: null,
        runningInstanceId: null,
        runningAccountUuid: null,
        runningLastFlushedAt: null,
        liveMemoryMb: 0,
        runningStartedAt: null,
      });
      get().appendLog(
        `[Launcher/ERROR] Launch failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  },

  stopRunningInstance: async () => {
    const pid = get().runningPid;
    if (!pid) return;
    intentionalStopPids.add(pid);
    clearPlaytimeFlushTimer();
    const lastFlushed = get().runningLastFlushedAt ?? get().runningStartedAt;
    const instId = get().runningInstanceId;
    const accUuid = get().runningAccountUuid;
    try {
      await tauriClient.stopRunningInstance(pid);
    } finally {
      if (lastFlushed && instId) {
        const elapsedSec = Math.max(1, Math.round((Date.now() - lastFlushed) / 1000));
        tauriClient
          .recordInstancePlaytime(instId, elapsedSec, accUuid)
          .then((total) => {
            set((state) => ({
              instances: state.instances.map((i) =>
                i.id === instId ? { ...i, play_time_seconds: total } : i,
              ),
            }));
          })
          .catch(() => {});
      }
      set({
        runningPid: null,
        runningInstanceId: null,
        runningAccountUuid: null,
        runningLastFlushedAt: null,
        isLaunching: false,
        liveMemoryMb: 0,
        runningStartedAt: null,
      });
      get().appendLog(`[Launcher] Stopped Minecraft process (PID ${pid}).`);
    }
  },

  pollRunningTelemetry: async () => {
    const pid = get().runningPid;
    if (!pid) return;
    try {
      const tel = await tauriClient.getProcessTelemetry(pid);
      if (tel.running) {
        set({ liveMemoryMb: tel.memory_mb });
      } else {
        clearPlaytimeFlushTimer();
        set({
          isLaunching: false,
          runningPid: null,
          runningInstanceId: null,
          runningAccountUuid: null,
          runningLastFlushedAt: null,
          liveMemoryMb: 0,
          runningStartedAt: null,
        });
      }
    } catch {
      // ignore transient telemetry errors
    }
  },

  scanJava: async () => {
    const list = await tauriClient.scanJavaInstallations();
    set({ javaList: list });
  },

  scanHardwareProfile: async (forceRefresh = false) => {
    try {
      const profile = await tauriClient.getHardwareProfile(forceRefresh);
      set({ hardwareProfile: profile });
      return profile;
    } catch {
      return null;
    }
  },

  applyPerfPreset: async (instanceId, preset, applyOptionsTxt = true) => {
    const updated = await tauriClient.applyPerfPresetToInstance(
      instanceId,
      preset,
      applyOptionsTxt,
    );
    const refreshedSettings = await tauriClient.getSettings().catch(() => get().settings);
    set((state) => ({
      settings: refreshedSettings,
      instances: state.instances.map((i) => (i.id === updated.id ? updated : i)),
    }));
    get().appendLog(
      `[Performance] Applied preset "${preset}" to "${updated.name}" (${updated.ram_mb} MB / ${updated.jvm_preset}).`,
    );
    return updated;
  },

  clearSafeFallback: async (instanceId) => {
    const updated = await tauriClient.clearSafeFallback(instanceId);
    set((state) => ({
      instances: state.instances.map((i) => (i.id === updated.id ? updated : i)),
    }));
  },

  installJava: async (major) => {
    const taskId = `java-${major}-${Date.now()}`;
    get().upsertDownload({
      task_id: taskId,
      title: `Eclipse Temurin Java ${major} JRE`,
      completed_files: 0,
      total_files: 1,
      bytes_downloaded: 12_000_000,
      total_bytes: 42_000_000,
      speed_bps: 16_000_000,
      status: 'downloading',
    });
    const installed = await tauriClient.installJavaRuntime(major);
    get().upsertDownload({
      task_id: taskId,
      title: `Eclipse Temurin Java ${major} JRE`,
      completed_files: 1,
      total_files: 1,
      bytes_downloaded: 42_000_000,
      total_bytes: 42_000_000,
      speed_bps: 0,
      status: 'completed',
    });
    set((state) => ({
      javaList: [
        ...state.javaList.filter((j) => j.path !== installed.path),
        installed,
      ],
    }));
    return installed;
  },

  upsertDownload: (task) => {
    set((state) => {
      const idx = state.downloads.findIndex((d) => d.task_id === task.task_id);
      if (idx === -1) {
        return { downloads: [task, ...state.downloads].slice(0, 8) };
      }
      const next = [...state.downloads];
      next[idx] = task;
      return { downloads: next };
    });
  },

  appendLog: (line) => {
    logBatchBuffer.push(line);
    if (!logFlushTimer) {
      logFlushTimer = setTimeout(() => {
        const batch = logBatchBuffer;
        logBatchBuffer = [];
        logFlushTimer = null;
        if (batch.length === 0) return;
        set((state) => ({
          logs: [...state.logs, ...batch].slice(-2500),
        }));
      }, 80);
    }
  },

  clearLogs: () => set({ logs: [], latestCrash: null }),

  simulateCrashTest: (type) => {
    const report = tauriClient.analyzeCrashSimulated(type);
    set({ latestCrash: report });
    get().appendLog(`[Game/ERROR] ${report.raw_excerpt}`);
    get().appendLog(
      `[CrashAnalyzer] Category=${report.category}: ${
        get().language === 'vi' ? report.summary_vi : report.summary_en
      }`,
    );
  },

  setUiKit: (kitId) => {
    const prevKit = get().activeKit;
    const prevTokens = get().customTokens;
    const validKit = normalizeKitId(kitId);
    const preservedWallpaper: Partial<ThemeTokens> = prevTokens.wallpaperUrl
      ? {
          wallpaperUrl: prevTokens.wallpaperUrl,
          wallpaperOpacity: prevTokens.wallpaperOpacity,
        }
      : {};
    applyThemeToDocument(validKit, preservedWallpaper);
    set({ activeKit: validKit, customTokens: preservedWallpaper });
    get()
      .updateSettings({
        active_ui_kit: validKit,
        custom_theme_tokens: preservedWallpaper,
      })
      .catch(() => {
        applyThemeToDocument(prevKit, prevTokens);
        set({ activeKit: prevKit, customTokens: prevTokens });
      });
  },

  setCustomTokens: (tokens) => {
    const prevTokens = get().customTokens;
    const merged: Partial<ThemeTokens> = { ...prevTokens };
    for (const [k, v] of Object.entries(tokens) as Array<[keyof ThemeTokens, unknown]>) {
      if (v === null || v === undefined || v === '') {
        delete merged[k];
      } else {
        (merged as Record<string, unknown>)[k] = v;
      }
    }
    applyThemeToDocument(get().activeKit, merged);
    set({ customTokens: merged });
    get()
      .updateSettings({ custom_theme_tokens: merged })
      .catch(() => {
        applyThemeToDocument(get().activeKit, prevTokens);
        set({ customTokens: prevTokens });
      });
  },

  resetThemeTokens: () => {
    const prevTokens = get().customTokens;
    applyThemeToDocument(get().activeKit, {});
    set({ customTokens: {} });
    get()
      .updateSettings({ custom_theme_tokens: {} })
      .catch(() => {
        applyThemeToDocument(get().activeKit, prevTokens);
        set({ customTokens: prevTokens });
      });
  },

  importThemeJson: (raw) => {
    const prevKit = get().activeKit;
    const prevTokens = get().customTokens;
    const parsed = parseAetheriumThemeJson(raw);
    applyThemeToDocument(parsed.base_kit, parsed.tokens);
    set({ activeKit: parsed.base_kit, customTokens: parsed.tokens });
    get()
      .updateSettings({
        active_ui_kit: parsed.base_kit,
        custom_theme_tokens: parsed.tokens,
      })
      .catch(() => {
        applyThemeToDocument(prevKit, prevTokens);
        set({ activeKit: prevKit, customTokens: prevTokens });
      });
    return parsed;
  },

  checkForUpdate: async (showModalIfNoUpdate = false) => {
    set({ checkingUpdate: true });
    try {
      const settings = get().settings;
      const res = await tauriClient.checkLauncherUpdate(
        settings.update_repo,
        settings.preferred_installer_type,
      );
      const skippedVersion = safeLocalStorageGet('aetherium_skipped_update_version');
      const shouldOpenModal =
        showModalIfNoUpdate ||
        (res.update_available && skippedVersion !== res.latest_version);
      set({
        updateInfo: res,
        checkingUpdate: false,
        updateModalOpen: shouldOpenModal,
      });
      if (res.update_available) {
        get().appendLog(`[Updater] Phát hiện bản cập nhật mới: v${res.latest_version}`);
      } else {
        get().appendLog(`[Updater] Đang sử dụng phiên bản mới nhất: v${res.current_version}`);
      }
      return res;
    } catch (err) {
      set({ checkingUpdate: false });
      const errorMsg = err instanceof Error ? err.message : String(err);
      get().appendLog(`[Updater/ERROR] Không thể kiểm tra cập nhật: ${errorMsg}`);
      return null;
    }
  },

  installAvailableUpdate: async (overrideAsset?: UpdateAssetInfo) => {
    const info = get().updateInfo;
    const asset = overrideAsset || info?.selected_asset;
    if (!asset) {
      throw new Error('Không tìm thấy tệp cài đặt phù hợp.');
    }

    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('aetherium_skipped_update_version');
      } catch {
        // ignore storage failures
      }
    }

    set({ installingUpdate: true, updateProgress: null });
    get().appendLog(`[Updater] Bắt đầu tải bản cập nhật: ${asset.name} (${asset.kind})...`);

    try {
      const msg = await tauriClient.installLauncherUpdate(
        asset.download_url,
        asset.name,
        asset.kind,
        true,
      );
      get().appendLog(`[Updater] ${msg}`);
    } catch (err) {
      set({ installingUpdate: false });
      const errorMsg = err instanceof Error ? err.message : String(err);
      get().appendLog(`[Updater/ERROR] Lỗi khi cập nhật: ${errorMsg}`);
      throw err;
    }
  },
}));
