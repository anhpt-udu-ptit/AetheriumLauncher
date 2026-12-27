import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  Film,
  Image as ImageIcon,
  Monitor,
  RotateCcw,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { AetheriumIcon, type AetheriumIconName } from '../components/common/AetheriumIcon';
import { tauriClient } from '../services/tauriClient';
import {
  FONT_PAIRINGS,
  UIVERSE_KIT_PRESETS,
  exportAetheriumThemeJson,
  getRadiusPresetTokens,
} from '../services/themeEngine';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  HibernationMode,
  JavaVendorSource,
  JvmFlagValidationResult,
  JvmPreset,
  OsBoostStatus,
  PerfPresetId,
  ProcessPriorityLevel,
  SeasonalEffectIntensity,
  SeasonalEffectMode,
  ThemeFontPairing,
  ThemeShadowStyle,
} from '../types';
import {
  TactileButton,
  UiverseBadge,
  UiverseToggle,
} from '../components/common/UiverseComponents';

type SettingsTab = 'game' | 'performance' | 'appearance' | 'network';

const JVM_PRESETS_SIMPLE: Array<{ id: JvmPreset; labelVi: string; labelEn: string; hintVi: string; hintEn: string }> = [
  { id: 'GenerationalZGC', labelVi: 'Chống giật tối đa', labelEn: 'Smooth / Low-Stutter', hintVi: 'Giảm khựng khi tải map • Khuyên dùng Java 21+', hintEn: 'Minimal map-load stutters • Best on Java 21+' },
  { id: 'AikarG1GC', labelVi: 'Ổn định Modpack', labelEn: 'Modpack Stable', hintVi: 'Quản lý RAM tốt khi chơi nhiều mod', hintEn: 'Balanced memory for heavy modpacks' },
  { id: 'Standard', labelVi: 'Mặc định nhẹ', labelEn: 'Standard Default', hintVi: 'Cài đặt gốc, tương thích mọi phiên bản', hintEn: 'Lightweight & universally compatible' },
];

const JVM_PRESETS_ADVANCED: Array<{ id: JvmPreset; labelVi: string; labelEn: string; hintVi: string; hintEn: string }> = [
  { id: 'PvpLowLatency', labelVi: 'PvP Giảm trễ', labelEn: 'PvP Low-Latency', hintVi: 'G1GC 35ms • giữ khung hình ổn định', hintEn: 'G1GC 35ms • stable 1% lows' },
  { id: 'Shenandoah', labelVi: 'Shenandoah GC', labelEn: 'Shenandoah GC', hintVi: 'Dọn bộ nhớ song song ít khựng', hintEn: 'Concurrent low-latency GC' },
  { id: 'Custom', labelVi: 'Tùy chỉnh riêng', labelEn: 'Custom Args', hintVi: 'Dùng cờ JVM tự nhập của hồ sơ', hintEn: 'Use instance custom args' },
];

const RESOLUTION_PRESETS = [
  { label: '720p', w: 1280, h: 720 },
  { label: '900p', w: 1600, h: 900 },
  { label: '1080p', w: 1920, h: 1080 },
  { label: '1440p', w: 2560, h: 1440 },
];

const SEARCH_KEYWORDS: Record<SettingsTab, string[]> = {
  game: [
    'game', 'tro choi', 'trò chơi', 'ram', 'memory', 'bo nho', 'bộ nhớ', 'allocation',
    'resolution', 'do phan giai', 'độ phân giải', 'window', 'width', 'height',
    'hibernate', 'hibernation', 'tray', 'auto hide', 'tu an', 'tự ẩn',
    'storage', 'luu tru', 'lưu trữ', 'data root', 'thu muc', 'thư mục', 'download', 'luong', 'threads',
    'java', 'runtime', 'jdk', 'jre', 'adoptium', 'zulu', 'azul', 'scan', 'quet', 'quét',
    'install', 'java 8', 'java 17', 'java 21', 'managed',
  ],
  performance: [
    'performance', 'hieu nang', 'hiệu năng', 'fps', 'auto tune', 'hardware', 'phan cung', 'phần cứng',
    'cpu', 'gpu', 'potato', 'balanced', 'pvp', 'jvm', 'flags', 'gc', 'aikar', 'zgc', 'shenandoah',
    'windows', 'os boost', 'p-core', 'power plan', 'timer', 'priority', 'uu tien', 'ưu tiên',
  ],
  appearance: [
    'appearance', 'giao dien', 'giao diện', 'theme', 'dark', 'light', 'obsidian', 'pearl',
    'sang', 'sáng', 'toi', 'tối', 'language', 'ngon ngu', 'ngôn ngữ', 'vietnamese', 'english',
    'mua', 'mùa', 'xuan', 'xuân', 'ha', 'hạ', 'thu', 'dong', 'đông', 'hoa dao', 'hoa đào',
    'dom dom', 'đom đóm', 'la vang', 'lá vàng', 'tuyet', 'tuyết', 'season', 'sakura',
    'fireflies', 'autumn', 'snow',
  ],
  network: [
    'update', 'cap nhat', 'cập nhật',
    'github', 'repo', 'msi', 'exe', 'installer',
  ],
};

const ACCENT_SWATCHES = [
  { hex: '#38BDF8', label: 'Sky' },
  { hex: '#22C55E', label: 'Emerald' },
  { hex: '#A78BFA', label: 'Violet' },
  { hex: '#F472B6', label: 'Rose' },
  { hex: '#F59E0B', label: 'Amber' },
  { hex: '#EF4444', label: 'Crimson' },
  { hex: '#6366F1', label: 'Indigo' },
  { hex: '#14B8A6', label: 'Teal' },
];

export const SettingsPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
  const customTokens = useLauncherStore((s) => s.customTokens);
  const setCustomTokens = useLauncherStore((s) => s.setCustomTokens);
  const resetThemeTokens = useLauncherStore((s) => s.resetThemeTokens);
  const importThemeJson = useLauncherStore((s) => s.importThemeJson);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const themeImportRef = useRef<HTMLInputElement | null>(null);
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const javaList = useLauncherStore((s) => s.javaList);
  const scanJava = useLauncherStore((s) => s.scanJava);
  const installJava = useLauncherStore((s) => s.installJava);
  const hardwareProfile = useLauncherStore((s) => s.hardwareProfile);
  const scanHardwareProfile = useLauncherStore((s) => s.scanHardwareProfile);
  const applyPerfPreset = useLauncherStore((s) => s.applyPerfPreset);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const instances = useLauncherStore((s) => s.instances);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const updateInfo = useLauncherStore((s) => s.updateInfo);
  const checkingUpdate = useLauncherStore((s) => s.checkingUpdate);
  const checkForUpdate = useLauncherStore((s) => s.checkForUpdate);
  const setUpdateModalOpen = useLauncherStore((s) => s.setUpdateModalOpen);

  const [activeTab, setActiveTab] = useState<SettingsTab>('game');
  const [searchQuery, setSearchQuery] = useState('');

  const [scanningJava, setScanningJava] = useState(false);
  const [installingMajor, setInstallingMajor] = useState<number | null>(null);
  const [javaMsg, setJavaMsg] = useState<string | null>(null);
  const [scanningHw, setScanningHw] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState<PerfPresetId | null>(null);
  const [selectedPerfPreset, setSelectedPerfPreset] = useState<PerfPresetId>('Balanced');
  const [applyOptionsWithPreset, setApplyOptionsWithPreset] = useState(true);
  const [osBoostStatus, setOsBoostStatus] = useState<OsBoostStatus | null>(null);
  const [jvmValidation, setJvmValidation] = useState<JvmFlagValidationResult | null>(null);
  const [showAdvancedJvm, setShowAdvancedJvm] = useState(false);

  const [dataRootInput, setDataRootInput] = useState(settings.data_root);
  const [ramDraft, setRamDraft] = useState(String(settings.default_ram_mb));
  const [resW, setResW] = useState('1280');
  const [resH, setResH] = useState('720');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [copiedFlags, setCopiedFlags] = useState(false);

  const activeInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  useEffect(() => {
    setDataRootInput(settings.data_root);
  }, [settings.data_root]);

  useEffect(() => {
    setRamDraft(String(settings.default_ram_mb));
  }, [settings.default_ram_mb]);

  useEffect(() => {
    if (activeInstance) {
      setResW(String(activeInstance.resolution_width || 1280));
      setResH(String(activeInstance.resolution_height || 720));
      let saved: string | null = null;
      try {
        saved = localStorage.getItem(`ae_perf_preset_${activeInstance.id}`);
      } catch {
        // ignore storage failures
      }
      if (saved === 'Potato' || saved === 'Balanced' || saved === 'CompetitivePvp') {
        setSelectedPerfPreset(saved);
      } else if (activeInstance.jvm_preset === 'PvpLowLatency') {
        setSelectedPerfPreset('CompetitivePvp');
      } else {
        setSelectedPerfPreset('Balanced');
      }
    }
  }, [activeInstance?.id, activeInstance?.resolution_width, activeInstance?.resolution_height, activeInstance?.jvm_preset]);

  const maxRamMb = useMemo(() => {
    const sysMb = hardwareProfile?.total_ram_mb;
    if (sysMb && sysMb > 2048) {
      return Math.max(4096, Math.floor(sysMb / 512) * 512);
    }
    return 16384;
  }, [hardwareProfile?.total_ram_mb]);

  const tickCount = 12;

  const jvmPreviewFlags = useMemo(
    () =>
      jvmValidation?.flags ??
      tauriClient.buildJvmFlagsPreview(
        settings.default_jvm_preset,
        settings.default_ram_mb,
        21,
        [],
      ),
    [jvmValidation, settings.default_jvm_preset, settings.default_ram_mb],
  );

  useEffect(() => {
    let active = true;
    tauriClient
      .previewJvmFlags(settings.default_jvm_preset, settings.default_ram_mb, 21, [], true)
      .then((res) => {
        if (active) setJvmValidation(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [settings.default_jvm_preset, settings.default_ram_mb]);

  useEffect(() => {
    tauriClient
      .getOsBoostStatus()
      .then(setOsBoostStatus)
      .catch(() => {});
  }, []);

  const flashSaved = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(null), 2400);
  };

  const commitRamValue = (raw: string) => {
    const num = Math.round(Number(raw));
    if (!Number.isFinite(num)) {
      setRamDraft(String(settings.default_ram_mb));
      return;
    }
    const clamped = Math.min(maxRamMb, Math.max(512, num));
    setRamDraft(String(clamped));
    updateSettings({ default_ram_mb: clamped });
  };

  const applyRecommendedRam = () => {
    const sysMb = hardwareProfile?.total_ram_mb ?? 16384;
    const rec = Math.min(
      Math.max(2048, Math.floor((sysMb * 0.35) / 512) * 512),
      8192,
    );
    updateSettings({ default_ram_mb: rec });
    flashSaved(
      language === 'vi'
        ? `Đã đặt RAM đề xuất: ${rec} MB`
        : `Set recommended RAM: ${rec} MB`,
    );
  };

  const commitResolution = async (wVal: number, hVal: number) => {
    if (!activeInstance) return;
    const w = Math.max(640, Math.min(7680, Math.round(wVal) || 1280));
    const h = Math.max(480, Math.min(4320, Math.round(hVal) || 720));
    setResW(String(w));
    setResH(String(h));
    try {
      await updateInstance({
        instanceId: activeInstance.id,
        resolutionWidth: w,
        resolutionHeight: h,
      });
      flashSaved(
        language === 'vi'
          ? `Đã lưu độ phân giải ${w}×${h} cho ${activeInstance.name}`
          : `Saved ${w}×${h} for ${activeInstance.name}`,
      );
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleScanJava = async () => {
    setScanningJava(true);
    setJavaMsg(null);
    try {
      await scanJava();
      setJavaMsg(
        language === 'vi'
          ? 'Đã quét xong các phiên bản Java trên máy.'
          : 'Finished scanning local Java runtimes.',
      );
    } finally {
      setScanningJava(false);
    }
  };

  const handleInstallJava = async (major: number) => {
    setInstallingMajor(major);
    setJavaMsg(null);
    try {
      const installed = await installJava(major);
      setJavaMsg(
        language === 'vi'
          ? `Đã cài đặt Java ${installed.major_version} (${installed.version}).`
          : `Installed Java ${installed.major_version} (${installed.version}).`,
      );
    } catch (err) {
      setJavaMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingMajor(null);
    }
  };

  const handleSaveDataRoot = async () => {
    setErrorNotice(null);
    const trimmed = dataRootInput.trim();
    if (!trimmed) {
      setErrorNotice(
        language === 'vi'
          ? 'Đường dẫn thư mục không được để trống.'
          : 'Directory path cannot be empty.',
      );
      return;
    }
    try {
      await updateSettings({ data_root: trimmed });
      flashSaved(
        language === 'vi' ? 'Đã cập nhật thư mục dữ liệu.' : 'Updated data root.',
      );
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyFlags = () => {
    navigator.clipboard?.writeText(jvmPreviewFlags.join(' ')).catch(() => {});
    setCopiedFlags(true);
    setTimeout(() => setCopiedFlags(false), 1600);
  };

  const navItems: Array<{
    id: SettingsTab;
    labelVi: string;
    labelEn: string;
    iconName: AetheriumIconName;
  }> = [
    { id: 'game', labelVi: 'Trò chơi', labelEn: 'Game', iconName: 'instances' },
    { id: 'performance', labelVi: 'Hiệu năng & FPS', labelEn: 'Performance', iconName: 'ram-cpu' },
    { id: 'appearance', labelVi: 'Giao diện', labelEn: 'Appearance', iconName: 'palette' },
    { id: 'network', labelVi: 'Cập nhật', labelEn: 'Updates', iconName: 'update' },
  ];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visibleTabs = useMemo(() => {
    if (!normalizedQuery) return [activeTab];
    return navItems
      .filter(
        (item) =>
          item.labelVi.toLowerCase().includes(normalizedQuery) ||
          item.labelEn.toLowerCase().includes(normalizedQuery) ||
          SEARCH_KEYWORDS[item.id].some((kw) => kw.includes(normalizedQuery)),
      )
      .map((item) => item.id);
  }, [normalizedQuery, activeTab]);

  const currentOsBoost = settings.os_boost ?? {
    prefer_discrete_gpu: true,
    process_priority: 'AboveNormal' as ProcessPriorityLevel,
    pin_p_cores: false,
    high_performance_power_plan: false,
    enable_gc_diagnostics: false,
    high_res_timer: true,
  };

  const totalRamGb = hardwareProfile?.total_ram_mb
    ? (hardwareProfile.total_ram_mb / 1024).toFixed(1)
    : null;
  const freeRamGb = hardwareProfile?.available_ram_mb
    ? (hardwareProfile.available_ram_mb / 1024).toFixed(1)
    : null;

  const renderSectionGame = () => (
    <div className="flex flex-col">
      {/* Memory Allocation (Lunar-style numeric input + free readout + ticked slider) */}
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="storage" className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Cấp phát bộ nhớ (RAM)' : 'Memory Allocation'}
            </h3>
          </div>
          <button
            type="button"
            onClick={applyRecommendedRam}
            className="text-xs font-semibold inline-flex items-center gap-1 hover:underline"
            style={{ color: 'var(--ui-accent)' }}
          >
            <Zap className="h-3 w-3" />
            <span>{language === 'vi' ? 'Đề xuất tự động' : 'Detect'}</span>
          </button>
        </div>

        <p className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
          {language === 'vi'
            ? 'RAM mặc định cấp phát cho các hồ sơ mới.'
            : 'Default memory allocated for new profiles.'}
        </p>

        <div className="flex flex-wrap items-center gap-4 mt-1">
          <div
            className="inline-flex items-center gap-2 rounded-xl px-3 h-10"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-strong)',
            }}
          >
            <AetheriumIcon name="storage" className="h-3.5 w-3.5" />
            <input
              type="number"
              min={512}
              max={maxRamMb}
              step={256}
              value={ramDraft}
              onChange={(e) => setRamDraft(e.target.value)}
              onBlur={() => commitRamValue(ramDraft)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitRamValue(ramDraft);
              }}
              aria-label="Default RAM MB"
              className="w-16 bg-transparent font-mono-tech text-sm font-semibold text-center focus:outline-none tabular-nums"
              style={{ color: 'var(--ui-text-primary)' }}
            />
            <span className="text-xs font-medium" style={{ color: 'var(--ui-text-muted)' }}>
              MB
            </span>
          </div>

          <div className="text-xs leading-relaxed" style={{ color: 'var(--ui-text-secondary)' }}>
            {totalRamGb ? (
              <>
                <div>
                  {language === 'vi'
                    ? `Máy tính có ${totalRamGb} GB bộ nhớ.`
                    : `Your computer has ${totalRamGb} GB of memory.`}
                </div>
                {freeRamGb && (
                  <div style={{ color: 'var(--ui-text-muted)' }}>
                    {language === 'vi'
                      ? `Còn trống ${freeRamGb} GB để cấp phát.`
                      : `${freeRamGb} GB currently available.`}
                  </div>
                )}
              </>
            ) : (
              <div style={{ color: 'var(--ui-text-muted)' }}>
                {language === 'vi'
                  ? 'Khuyến nghị 4096–6144 MB cho hầu hết modpack.'
                  : 'Recommended 4096–6144 MB for most modpacks.'}
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 flex flex-col gap-2">
          <input
            id="settings-default-ram"
            type="range"
            min={512}
            max={maxRamMb}
            step={256}
            value={Math.min(maxRamMb, Math.max(512, settings.default_ram_mb))}
            onChange={(e) => updateSettings({ default_ram_mb: Number(e.target.value) })}
            className="ui-slider"
            aria-label="Default RAM Slider"
          />
          <div className="flex items-center justify-between px-0.5" aria-hidden="true">
            {Array.from({ length: tickCount }).map((_, idx) => (
              <span
                key={idx}
                className="h-1 w-1 rounded-full"
                style={{ background: 'var(--ui-border-strong)' }}
              />
            ))}
          </div>
          <div
            className="flex justify-between font-mono-tech text-[11px]"
            style={{ color: 'var(--ui-text-muted)' }}
          >
            <span>512 MB</span>
            <span>{(maxRamMb / 1024).toFixed(1)} GB</span>
          </div>
        </div>
      </section>

      {/* Game Resolution (Lunar-style fused W x H input + quick presets) */}
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Monitor className="h-4 w-4" style={{ color: 'var(--ui-text-secondary)' }} />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Độ phân giải trò chơi' : 'Game Resolution'}
            </h3>
          </div>
          {activeInstance && (
            <span className="text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
              {language === 'vi'
                ? `Áp dụng cho: ${activeInstance.name}`
                : `Active profile: ${activeInstance.name}`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            className="inline-flex items-center rounded-xl px-3 h-10 gap-2"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-strong)',
              opacity: activeInstance ? 1 : 0.5,
            }}
          >
            <span className="text-[11px] font-bold" style={{ color: 'var(--ui-text-muted)' }}>
              W
            </span>
            <input
              type="number"
              disabled={!activeInstance}
              min={640}
              max={7680}
              value={resW}
              onChange={(e) => setResW(e.target.value)}
              onBlur={() => commitResolution(Number(resW), Number(resH))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitResolution(Number(resW), Number(resH));
              }}
              aria-label="Window width"
              className="w-14 bg-transparent font-mono-tech text-sm font-semibold text-center focus:outline-none tabular-nums"
              style={{ color: 'var(--ui-text-primary)' }}
            />
            <span className="text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              ×
            </span>
            <span className="text-[11px] font-bold" style={{ color: 'var(--ui-text-muted)' }}>
              H
            </span>
            <input
              type="number"
              disabled={!activeInstance}
              min={480}
              max={4320}
              value={resH}
              onChange={(e) => setResH(e.target.value)}
              onBlur={() => commitResolution(Number(resW), Number(resH))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitResolution(Number(resW), Number(resH));
              }}
              aria-label="Window height"
              className="w-14 bg-transparent font-mono-tech text-sm font-semibold text-center focus:outline-none tabular-nums"
              style={{ color: 'var(--ui-text-primary)' }}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {RESOLUTION_PRESETS.map((p) => {
              const isCur = Number(resW) === p.w && Number(resH) === p.h;
              return (
                <button
                  key={p.label}
                  type="button"
                  disabled={!activeInstance}
                  onClick={() => commitResolution(p.w, p.h)}
                  className="h-8 px-2.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40"
                  style={{
                    background: isCur ? 'var(--ui-accent-soft)' : 'var(--ui-bg-elevated)',
                    color: isCur ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                    border: `1px solid ${isCur ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Hibernation / Launcher Behavior */}
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <h3 className="text-sm font-bold">
          {language === 'vi' ? 'Khi mở trò chơi' : 'While Playing'}
        </h3>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'MinimizeToTray', label: language === 'vi' ? 'Thu gọn Tray' : 'Minimize to Tray' },
              { id: 'LightHibernate', label: language === 'vi' ? 'Hạ tải nhẹ' : 'Light Hibernate' },
              { id: 'CloseLauncher', label: language === 'vi' ? 'Ẩn hoàn toàn' : 'Hide Completely' },
              { id: 'None', label: language === 'vi' ? 'Giữ nguyên' : 'Keep Open' },
            ] as Array<{ id: HibernationMode; label: string }>
          ).map((mode) => {
            const active = (settings.hibernation_mode ?? 'MinimizeToTray') === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() =>
                  updateSettings({
                    hibernation_mode: mode.id,
                    close_launcher_on_play: mode.id === 'CloseLauncher',
                  })
                }
                className="h-9 px-3.5 rounded-xl text-xs font-semibold transition-colors"
                style={{
                  background: active ? 'var(--ui-bg-hover)' : 'var(--ui-bg-elevated)',
                  color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                  border: `1px solid ${active ? 'var(--ui-border-strong)' : 'var(--ui-border-color)'}`,
                }}
              >
                {mode.label}
              </button>
            );
          })}
        </div>
        <div className="pt-1">
          <UiverseToggle
            checked={settings.close_launcher_on_play}
            onChange={(checked) =>
              updateSettings({
                close_launcher_on_play: checked,
                hibernation_mode: checked ? 'CloseLauncher' : 'MinimizeToTray',
              })
            }
            label={
              language === 'vi'
                ? 'Tự ẩn Launcher khi Minecraft chạy để giải phóng RAM/GPU'
                : 'Auto-hide Launcher while Minecraft is running'
            }
          />
        </div>
      </section>

      {/* Storage & Downloads */}
      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <AetheriumIcon name="folder" className="h-4 w-4" />
          <h3 className="text-sm font-bold">
            {language === 'vi' ? 'Lưu trữ & Tải xuống' : 'Storage & Downloads'}
          </h3>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="settings-data-root" className="text-xs font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Thư mục dữ liệu gốc (Instances, Java, Cache)' : 'Root Data Directory'}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="settings-data-root"
              type="text"
              value={dataRootInput}
              onChange={(e) => setDataRootInput(e.target.value)}
              className="ui-input font-mono-tech text-xs flex-1 min-w-[200px]"
            />
            <TactileButton variant="secondary" size="md" onClick={handleSaveDataRoot}>
              {language === 'vi' ? 'Lưu' : 'Save'}
            </TactileButton>
          </div>
        </div>

        <div className="flex flex-col gap-2 max-w-md pt-1">
          <div className="flex items-center justify-between text-xs">
            <span style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi' ? 'Luồng tải song song' : 'Concurrent Downloads'}
            </span>
            <span className="font-mono-tech font-bold tabular-nums">
              {settings.concurrent_downloads} threads
            </span>
          </div>
          <input
            id="settings-concurrent-downloads"
            type="range"
            min={1}
            max={64}
            step={1}
            value={settings.concurrent_downloads}
            onChange={(e) => updateSettings({ concurrent_downloads: Number(e.target.value) })}
            className="ui-slider"
            aria-label="Concurrent Downloads"
          />
        </div>
      </section>

      {/* Merged Java Runtime Section */}
      <section className="pt-6 mt-6 border-t border-[var(--ui-border-color)] flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="console" className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Java Runtime (Tự quản lý)' : 'Java Runtime (Managed)'}
            </h3>
          </div>
          <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: 'var(--ui-bg-elevated)' }}>
            {(
              [
                { id: 'Adoptium', label: 'Adoptium' },
                { id: 'AzulZulu', label: 'Azul Zulu' },
              ] as Array<{ id: JavaVendorSource; label: string }>
            ).map((v) => {
              const active = (settings.preferred_java_vendor ?? 'Adoptium') === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => updateSettings({ preferred_java_vendor: v.id })}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
                  style={{
                    background: active ? 'var(--ui-bg-surface)' : 'transparent',
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                  }}
                >
                  {v.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TactileButton
            variant="secondary"
            size="sm"
            loading={scanningJava}
            onClick={handleScanJava}
            icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
          >
            {language === 'vi' ? 'Quét máy' : 'Scan Local'}
          </TactileButton>
          {[8, 17, 21].map((major) => {
            const hasMajor = javaList.some((j) => j.major_version === major);
            return (
              <TactileButton
                key={major}
                variant={hasMajor ? 'secondary' : 'install'}
                size="sm"
                loading={installingMajor === major}
                onClick={() => handleInstallJava(major)}
                icon={
                  hasMajor ? (
                    <CheckCircle2 className="h-3.5 w-3.5" style={{ color: 'var(--ui-success)' }} />
                  ) : (
                    <AetheriumIcon name="download" className="h-3.5 w-3.5" />
                  )
                }
              >
                Java {major}
              </TactileButton>
            );
          })}
        </div>

        {javaMsg && (
          <div
            className="text-xs px-3.5 py-2.5 rounded-xl"
            style={{
              background: 'var(--ui-accent-soft)',
              color: 'var(--ui-accent)',
            }}
          >
            {javaMsg}
          </div>
        )}

        <div className="flex flex-col divide-y divide-[var(--ui-border-color)]">
          {javaList.map((java) => (
            <div key={java.path} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <UiverseBadge tone="accent">Java {java.major_version}</UiverseBadge>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {java.vendor} ({java.version}) • {java.arch}
                  </div>
                  <div className="font-mono-tech text-[11px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
                    {java.path}
                  </div>
                </div>
              </div>
              <UiverseBadge tone={java.is_managed ? 'success' : 'neutral'}>
                {java.is_managed ? 'Managed' : 'System'}
              </UiverseBadge>
            </div>
          ))}
          {javaList.length === 0 && (
            <p className="text-xs py-4 text-center" style={{ color: 'var(--ui-text-muted)' }}>
              {language === 'vi'
                ? 'Chưa phát hiện Java. Nhấn "Quét máy" hoặc cài nhanh Java 21 ở trên.'
                : 'No Java runtime found. Click Scan Local or install Java 21 above.'}
            </p>
          )}
        </div>
      </section>
    </div>
  );

  const renderSectionPerformance = () => (
    <div className="flex flex-col">
      {/* Hardware Profiler & 1-Click Auto-Tune */}
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="ram-cpu" className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Phần cứng & Auto-Tune FPS' : 'Hardware & FPS Auto-Tune'}
            </h3>
          </div>
          <TactileButton
            variant="secondary"
            size="sm"
            loading={scanningHw}
            icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
            onClick={async () => {
              setScanningHw(true);
              await scanHardwareProfile(true);
              setScanningHw(false);
            }}
          >
            {language === 'vi' ? 'Quét lại' : 'Rescan'}
          </TactileButton>
        </div>

        {hardwareProfile && (
          <div
            className="grid grid-cols-1 md:grid-cols-3 gap-4 py-3 px-4 rounded-xl text-xs"
            style={{ background: 'var(--ui-bg-elevated)' }}
          >
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
                CPU
              </div>
              <div className="font-semibold truncate mt-0.5" title={hardwareProfile.cpu.brand}>
                {hardwareProfile.cpu.brand}
              </div>
              <div className="font-mono-tech text-[11px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>
                {hardwareProfile.cpu.physical_cores}C / {hardwareProfile.cpu.logical_threads}T
                {hardwareProfile.cpu.is_hybrid ? ` • Hybrid` : ''}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
                RAM
              </div>
              <div className="font-mono-tech font-semibold mt-0.5">
                {hardwareProfile.total_ram_mb} MB
              </div>
              <div className="font-mono-tech text-[11px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>
                {hardwareProfile.available_ram_mb} MB {language === 'vi' ? 'khả dụng' : 'free'}
              </div>
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
                GPU ({hardwareProfile.has_discrete_gpu ? 'dGPU' : 'iGPU'})
              </div>
              <div className="font-semibold truncate mt-0.5">
                {hardwareProfile.gpus[0]?.name || 'N/A'}
              </div>
              {hardwareProfile.gpus[0]?.vram_mb ? (
                <div className="font-mono-tech text-[11px] mt-0.5" style={{ color: 'var(--ui-text-muted)' }}>
                  {hardwareProfile.gpus[0].vram_mb} MB VRAM
                </div>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? `Áp dụng nhanh cho: ${activeInstance?.name ?? 'Chưa có hồ sơ'}`
                : `Apply to: ${activeInstance?.name ?? 'No profile'}`}
            </span>
            <UiverseToggle
              checked={applyOptionsWithPreset}
              onChange={setApplyOptionsWithPreset}
              label={
                language === 'vi'
                  ? 'Tự tối ưu cài đặt trong game (options.txt)'
                  : 'Auto-tune in-game options.txt'
              }
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(
              [
                {
                  id: 'Potato',
                  titleVi: 'Máy yếu / Tiết kiệm',
                  titleEn: 'Low-End / Max FPS',
                  descVi: 'Giảm đồ họa, ưu tiên FPS cao nhất',
                  descEn: 'Lowest graphics, highest FPS',
                },
                {
                  id: 'Balanced',
                  titleVi: 'Cân bằng',
                  titleEn: 'Balanced',
                  descVi: 'Mượt mà, giữ hình ảnh & tầm nhìn đẹp',
                  descEn: 'Smooth gameplay & crisp visuals',
                },
                {
                  id: 'CompetitivePvp',
                  titleVi: 'Thi đấu / Mượt tối đa',
                  titleEn: 'Ultra Smooth / PvP',
                  descVi: 'Giảm khựng khung hình & độ trễ thấp nhất',
                  descEn: 'Minimal frame drops & lowest latency',
                },
              ] as Array<{ id: PerfPresetId; titleVi: string; titleEn: string; descVi: string; descEn: string }>
            ).map((preset) => (
              <TactileButton
                key={preset.id}
                variant={selectedPerfPreset === preset.id ? 'install' : 'secondary'}
                size="md"
                fullWidth
                loading={applyingPreset === preset.id}
                disabled={!activeInstance}
                icon={<Zap className="h-3.5 w-3.5" />}
                subtitle={language === 'vi' ? preset.descVi : preset.descEn}
                onClick={async () => {
                  if (!activeInstance) return;
                  const prevPreset = selectedPerfPreset;
                  setSelectedPerfPreset(preset.id);
                  setApplyingPreset(preset.id);
                  try {
                    localStorage.setItem(`ae_perf_preset_${activeInstance.id}`, preset.id);
                  } catch {
                    // ignore storage failures
                  }
                  try {
                    const updated = await applyPerfPreset(
                      activeInstance.id,
                      preset.id,
                      applyOptionsWithPreset,
                    );
                    flashSaved(
                      language === 'vi'
                        ? `Auto-Tune ${updated.name}: ${updated.ram_mb} MB (${updated.jvm_preset})`
                        : `Auto-Tuned ${updated.name}: ${updated.ram_mb} MB (${updated.jvm_preset})`,
                    );
                  } catch {
                    setSelectedPerfPreset(prevPreset);
                    try {
                      localStorage.setItem(`ae_perf_preset_${activeInstance.id}`, prevPreset);
                    } catch {
                      // ignore storage failures
                    }
                  } finally {
                    setApplyingPreset(null);
                  }
                }}
              >
                {language === 'vi' ? preset.titleVi : preset.titleEn}
              </TactileButton>
            ))}
          </div>
        </div>
      </section>

      {/* Simplified Memory / Anti-Stutter Mode (Advanced JVM hidden behind toggle) */}
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="console" className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Chế độ quản lý RAM (Chống giật)' : 'Memory Mode (Anti-Stutter)'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAdvancedJvm((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
            style={{ color: 'var(--ui-accent)' }}
          >
            <span>
              {language === 'vi' ? 'Tùy chọn nâng cao (Cờ JVM)' : 'Advanced JVM Options'}
            </span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvancedJvm ? 'rotate-180' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {JVM_PRESETS_SIMPLE.map((preset) => {
            const selected = settings.default_jvm_preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => updateSettings({ default_jvm_preset: preset.id })}
                className="rounded-xl p-3 text-left transition-colors"
                style={{
                  background: selected ? 'var(--ui-accent-soft)' : 'var(--ui-bg-elevated)',
                  border: `1px solid ${selected ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                }}
              >
                <div className="text-xs font-bold" style={{ color: selected ? 'var(--ui-accent)' : 'var(--ui-text-primary)' }}>
                  {language === 'vi' ? preset.labelVi : preset.labelEn}
                </div>
                <div className="text-[11px] mt-0.5 leading-snug" style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? preset.hintVi : preset.hintEn}
                </div>
              </button>
            );
          })}
        </div>

        {showAdvancedJvm && (
          <div className="flex flex-col gap-3 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {JVM_PRESETS_ADVANCED.map((preset) => {
                const selected = settings.default_jvm_preset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => updateSettings({ default_jvm_preset: preset.id })}
                    className="rounded-xl p-2.5 text-left transition-colors"
                    style={{
                      background: selected ? 'var(--ui-accent-soft)' : 'var(--ui-bg-elevated)',
                      border: `1px solid ${selected ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    <div className="text-xs font-bold" style={{ color: selected ? 'var(--ui-accent)' : 'var(--ui-text-primary)' }}>
                      {language === 'vi' ? preset.labelVi : preset.labelEn}
                    </div>
                    <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--ui-text-muted)' }}>
                      {language === 'vi' ? preset.hintVi : preset.hintEn}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <UiverseToggle
                checked={currentOsBoost.enable_gc_diagnostics}
                onChange={(checked) =>
                  updateSettings({ os_boost: { ...currentOsBoost, enable_gc_diagnostics: checked } })
                }
                label={
                  language === 'vi'
                    ? 'Ghi log chẩn đoán bộ nhớ (GC Log)'
                    : 'Enable GC pause diagnostics (-Xlog:gc*)'
                }
              />
              <button
                type="button"
                onClick={handleCopyFlags}
                className="inline-flex items-center gap-1.5 text-xs font-medium hover:underline shrink-0"
                style={{ color: 'var(--ui-accent)' }}
              >
                {copiedFlags ? <Check className="h-3.5 w-3.5" /> : <AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                <span>{copiedFlags ? (language === 'vi' ? 'Đã chép' : 'Copied') : (language === 'vi' ? 'Sao chép flags' : 'Copy flags')}</span>
              </button>
            </div>

            <div
              className="rounded-xl p-3 font-mono-tech text-[11px] leading-relaxed break-all max-h-28 overflow-y-auto"
              style={{
                background: 'var(--ui-bg-canvas)',
                border: '1px solid var(--ui-border-color)',
                color: 'var(--ui-text-secondary)',
              }}
            >
              {jvmPreviewFlags.join(' ')}
            </div>

            {jvmValidation &&
              (jvmValidation.warnings.length > 0 || jvmValidation.conflicts_resolved.length > 0) && (
                <div className="flex flex-col gap-1.5 text-[11px]">
                  {jvmValidation.warnings.map((w, i) => (
                    <div key={`w-${i}`} className="flex items-start gap-2" style={{ color: 'var(--ui-warning)' }}>
                      <AetheriumIcon name="alert" className="h-3.5 w-3.5 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                  {jvmValidation.conflicts_resolved.map((c, i) => (
                    <div key={`c-${i}`} className="flex items-start gap-2" style={{ color: 'var(--ui-success)' }}>
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                      <span>{c}</span>
                    </div>
                  ))}
                </div>
              )}
          </div>
        )}
      </section>

      {/* Windows OS & GPU Boost */}
      <section className="flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4" style={{ color: 'var(--ui-text-secondary)' }} />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Tối ưu Windows OS & GPU' : 'Windows OS & GPU Boost'}
            </h3>
            {osBoostStatus?.game_mode_enabled !== null &&
              osBoostStatus?.game_mode_enabled !== undefined && (
                <UiverseBadge tone={osBoostStatus.game_mode_enabled ? 'success' : 'warning'}>
                  Game Mode: {osBoostStatus.game_mode_enabled ? 'ON' : 'OFF'}
                </UiverseBadge>
              )}
          </div>
          <TactileButton
            variant="ghost"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={async () => {
              setErrorNotice(null);
              try {
                const count = await tauriClient.restoreOsGpuPreferences();
                const st = await tauriClient.getOsBoostStatus().catch(() => null);
                if (st) setOsBoostStatus(st);
                flashSaved(
                  language === 'vi'
                    ? `Đã khôi phục ${count} thiết lập OS/GPU mặc định.`
                    : `Restored ${count} OS/GPU defaults.`,
                );
              } catch (err) {
                setErrorNotice(err instanceof Error ? err.message : String(err));
              }
            }}
          >
            {language === 'vi' ? 'Khôi phục mặc định' : 'Restore defaults'}
          </TactileButton>
        </div>

        <div className="flex flex-col gap-3">
          <UiverseToggle
            checked={currentOsBoost.prefer_discrete_gpu}
            onChange={(checked) =>
              updateSettings({ os_boost: { ...currentOsBoost, prefer_discrete_gpu: checked } })
            }
            label={
              language === 'vi'
                ? 'Dùng card đồ họa rời (GPU) cho Minecraft'
                : 'Use Dedicated GPU for Minecraft'
            }
          />
          <UiverseToggle
            checked={currentOsBoost.pin_p_cores}
            onChange={(checked) =>
              updateSettings({ os_boost: { ...currentOsBoost, pin_p_cores: checked } })
            }
            label={
              language === 'vi'
                ? 'Ưu tiên nhân CPU hiệu năng cao'
                : 'Prioritize High-Performance CPU Cores'
            }
          />
          <UiverseToggle
            checked={currentOsBoost.high_performance_power_plan}
            onChange={(checked) =>
              updateSettings({
                os_boost: { ...currentOsBoost, high_performance_power_plan: checked },
              })
            }
            label={
              language === 'vi'
                ? 'Chế độ nguồn Hiệu năng cao khi chơi'
                : 'High-Performance Power Mode while playing'
            }
          />
          <UiverseToggle
            checked={currentOsBoost.high_res_timer ?? true}
            onChange={(checked) =>
              updateSettings({ os_boost: { ...currentOsBoost, high_res_timer: checked } })
            }
            label={
              language === 'vi'
                ? 'Giảm độ trễ khung hình Windows (1ms)'
                : 'Low-Latency Frame Timing (1ms)'
            }
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-xs font-medium" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Độ ưu tiên tiến trình' : 'Process Priority'}
          </span>
          <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: 'var(--ui-bg-elevated)' }}>
            {(
              [
                { id: 'Normal', vi: 'Bình thường', en: 'Normal' },
                { id: 'AboveNormal', vi: 'Cao', en: 'High' },
                { id: 'High', vi: 'Tối đa', en: 'Max' },
              ] as Array<{ id: ProcessPriorityLevel; vi: string; en: string }>
            ).map((prio) => {
              const active = (currentOsBoost.process_priority ?? 'AboveNormal') === prio.id;
              return (
                <button
                  key={prio.id}
                  type="button"
                  onClick={() =>
                    updateSettings({ os_boost: { ...currentOsBoost, process_priority: prio.id } })
                  }
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
                  style={{
                    background: active ? 'var(--ui-bg-surface)' : 'transparent',
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                  }}
                >
                  {language === 'vi' ? prio.vi : prio.en}
                </button>
              );
            })}
          </div>
        </div>

        {osBoostStatus?.background_fps_hogs && osBoostStatus.background_fps_hogs.length > 0 && (
          <div
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs"
            style={{
              background: 'rgba(245, 158, 11, 0.1)',
              color: 'var(--ui-warning)',
            }}
          >
            <AetheriumIcon name="alert" className="h-4 w-4" />
            <span>
              {language === 'vi'
                ? `Ứng dụng nền có thể ảnh hưởng FPS: ${osBoostStatus.background_fps_hogs.join(', ')}.`
                : `Background apps impacting FPS: ${osBoostStatus.background_fps_hogs.join(', ')}.`}
            </span>
          </div>
        )}
      </section>
    </div>
  );

  const renderSectionAppearance = () => (
    <div className="flex flex-col">
      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <h3 className="text-sm font-bold">
          {language === 'vi' ? 'Chế độ màu sắc' : 'Color Theme'}
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
          {(
            [
              {
                id: 'aether-prismatic' as const,
                name: 'Obsidian Dark',
                tag: 'DARK',
                descVi: 'Nền tối nhám tương phản cao, dịu mắt ban đêm.',
                descEn: 'Matte dark surface with crisp contrast.',
                bg: '#0B0C10',
                rail: '#0D0E13',
                card: '#151822',
                bar: 'rgba(255,255,255,0.16)',
                border: 'rgba(255,255,255,0.08)',
              },
              {
                id: 'aether-pearl' as const,
                name: 'Pearl Light',
                tag: 'LIGHT',
                descVi: 'Nền sáng sạch sẽ, sắc nét cho ban ngày.',
                descEn: 'Clean light interface with sharp legibility.',
                bg: '#F2F4F8',
                rail: '#EAECEF',
                card: '#FFFFFF',
                bar: 'rgba(15,23,42,0.18)',
                border: 'rgba(15,23,42,0.1)',
              },
            ]
          ).map((theme) => {
            const active = activeKit === theme.id;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => setUiKit(theme.id)}
                className="rounded-xl p-3.5 text-left flex flex-col gap-3 transition-colors"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: `2px solid ${active ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                }}
              >
                <div
                  className="h-20 w-full rounded-lg overflow-hidden flex"
                  style={{ background: theme.bg, border: `1px solid ${theme.border}` }}
                >
                  <div className="w-5 h-full" style={{ background: theme.rail, borderRight: `1px solid ${theme.border}` }} />
                  <div className="flex-1 p-2 flex flex-col justify-between">
                    <div className="h-2 w-14 rounded-full" style={{ background: theme.bar }} />
                    <div className="flex items-center justify-center flex-1">
                      <div
                        className="h-5 w-16 rounded-md"
                        style={{ background: 'linear-gradient(135deg,#22C55E,#10B981)' }}
                      />
                    </div>
                    <div className="flex gap-1.5">
                      <div className="h-3 flex-1 rounded" style={{ background: theme.card }} />
                      <div className="h-3 flex-1 rounded" style={{ background: theme.card }} />
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{theme.name}</span>
                  <UiverseBadge tone={active ? 'success' : 'neutral'}>
                    {active ? 'ACTIVE' : theme.tag}
                  </UiverseBadge>
                </div>
                <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                  {language === 'vi' ? theme.descVi : theme.descEn}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Màu nhấn giao diện' : 'Accent Color'}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Tự động đồng bộ màu nhấn nút bấm, viền chọn và các điểm nhấn giao diện.'
                : 'Syncs buttons, active highlights, and interface accent elements.'}
            </p>
          </div>
          {customTokens.accent && (
            <TactileButton
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = { ...customTokens };
                delete next.accent;
                delete next.accentHover;
                setCustomTokens(next);
              }}
            >
              {language === 'vi' ? 'Màu gốc' : 'Default'}
            </TactileButton>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {ACCENT_SWATCHES.map((sw) => {
            const currentAccent = customTokens.accent ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.accent;
            const active = currentAccent.toLowerCase() === sw.hex.toLowerCase();
            return (
              <button
                key={sw.hex}
                type="button"
                title={sw.label}
                onClick={() => setCustomTokens({ accent: sw.hex, accentHover: sw.hex })}
                className="flex h-9 w-9 items-center justify-center rounded-xl transition-transform hover:scale-105 active:scale-95"
                style={{
                  background: sw.hex,
                  border: active ? '2px solid var(--ui-text-primary)' : '2px solid transparent',
                  boxShadow: active ? `0 0 0 2px var(--ui-bg-surface), 0 0 14px ${sw.hex}66` : 'none',
                }}
              >
                {active && <Check className="h-4 w-4 text-white drop-shadow" />}
              </button>
            );
          })}
          <label
            className="inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-semibold cursor-pointer transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <input
              type="color"
              value={
                (customTokens.accent ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.accent).startsWith('#')
                  ? (customTokens.accent ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.accent)
                  : '#38BDF8'
              }
              onChange={(e) => setCustomTokens({ accent: e.target.value, accentHover: e.target.value })}
              className="h-5 w-5 rounded border-0 bg-transparent cursor-pointer"
            />
            <span className="font-mono-tech uppercase">
              {customTokens.accent ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.accent}
            </span>
          </label>
        </div>
      </section>

      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Hình nền & Hiệu ứng Kính' : 'Wallpaper & Glassmorphism'}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Tải ảnh nền riêng cho toàn bộ Launcher hoặc Video/Ảnh nền cho màn hình Home.'
                : 'Set a global launcher wallpaper or custom Hero video/image on Home.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={wallpaperInputRef}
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
                    const maxDim = 1920;
                    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(img.width * scale));
                    canvas.height = Math.max(1, Math.round(img.height * scale));
                    const ctx = canvas.getContext('2d');
                    ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
                    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
                    setCustomTokens({
                      wallpaperUrl: dataUrl,
                      wallpaperOpacity: customTokens.wallpaperOpacity ?? 0.24,
                    });
                    flashSaved(language === 'vi' ? 'Đã áp dụng hình nền!' : 'Wallpaper applied!');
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
              onClick={() => wallpaperInputRef.current?.click()}
            >
              {language === 'vi' ? 'Chọn ảnh nền' : 'Upload Wallpaper'}
            </TactileButton>
            {customTokens.wallpaperUrl && (
              <TactileButton
                variant="ghost"
                size="sm"
                onClick={() => setCustomTokens({ wallpaperUrl: '' })}
              >
                {language === 'vi' ? 'Xóa ảnh' : 'Clear'}
              </TactileButton>
            )}
            <TactileButton
              variant="secondary"
              size="sm"
              icon={<Film className="h-3.5 w-3.5" />}
              onClick={async () => {
                try {
                  const next = await tauriClient.pickHeroBackground();
                  if (next) {
                    await updateSettings({
                      hero_background_path: next.hero_background_path ?? null,
                      hero_background_kind: next.hero_background_kind ?? null,
                    });
                    flashSaved(language === 'vi' ? 'Đã đổi nền Hero Home!' : 'Home Hero background updated!');
                  }
                } catch (err) {
                  setErrorNotice(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              {language === 'vi' ? 'Nền Hero (Video/Ảnh)' : 'Home Hero BG'}
            </TactileButton>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
          <label className="rounded-xl p-3.5 flex flex-col gap-2 text-xs" style={{ background: 'var(--ui-bg-elevated)', border: '1px solid var(--ui-border-color)' }}>
            <div className="flex justify-between font-semibold">
              <span>{language === 'vi' ? 'Độ rõ ảnh nền' : 'Wallpaper Opacity'}</span>
              <span className="font-mono-tech">
                {Math.round((customTokens.wallpaperOpacity ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.wallpaperOpacity ?? 0.22) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={0.65}
              step={0.02}
              value={customTokens.wallpaperOpacity ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.wallpaperOpacity ?? 0.22}
              onChange={(e) => setCustomTokens({ wallpaperOpacity: Number(e.target.value) })}
              className="ui-slider"
            />
          </label>

          <label className="rounded-xl p-3.5 flex flex-col gap-2 text-xs" style={{ background: 'var(--ui-bg-elevated)', border: '1px solid var(--ui-border-color)' }}>
            <div className="flex justify-between font-semibold">
              <span>{language === 'vi' ? 'Độ nhòe kính (Blur)' : 'Glass Blur'}</span>
              <span className="font-mono-tech">
                {customTokens.backdropBlurAmount ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.backdropBlurAmount}px
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={32}
              step={2}
              value={customTokens.backdropBlurAmount ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.backdropBlurAmount}
              onChange={(e) => {
                const amt = Number(e.target.value);
                setCustomTokens({ backdropBlurEnabled: amt > 0, backdropBlurAmount: amt });
              }}
              className="ui-slider"
            />
          </label>
        </div>
      </section>

      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
            {language === 'vi' ? 'Bo góc' : 'Corner Radius'}
          </h4>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'sharp' as const, vi: 'Sắc nét', en: 'Sharp', r: 8 },
                { id: 'rounded' as const, vi: 'Mềm mại', en: 'Rounded', r: 16 },
                { id: 'pill' as const, vi: 'Viên thuốc', en: 'Pill', r: 24 },
                { id: 'pixel' as const, vi: 'Vuông Pixel', en: 'Pixel', r: 4 },
              ]
            ).map((rp) => {
              const active = (customTokens.radiusCard ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.radiusCard) === rp.r;
              return (
                <button
                  key={rp.id}
                  type="button"
                  onClick={() => setCustomTokens(getRadiusPresetTokens(rp.id))}
                  className="rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: active ? 'var(--ui-bg-hover)' : 'var(--ui-bg-elevated)',
                    border: `1px solid ${active ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                  }}
                >
                  {language === 'vi' ? rp.vi : rp.en}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
            {language === 'vi' ? 'Chiều sâu & Bóng' : 'Depth & Shadow'}
          </h4>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'flat' as ThemeShadowStyle, vi: 'Phẳng', en: 'Flat' },
                { id: 'prismatic-glow' as ThemeShadowStyle, vi: 'Ánh kính', en: 'Glow' },
                { id: 'frosted-bevel' as ThemeShadowStyle, vi: 'Nổi khối', en: 'Frosted' },
                { id: 'pixel-offset' as ThemeShadowStyle, vi: 'Pixel 16-bit', en: 'Pixel' },
              ]
            ).map((sh) => {
              const active = (customTokens.shadowStyle ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.shadowStyle) === sh.id;
              return (
                <button
                  key={sh.id}
                  type="button"
                  onClick={() => setCustomTokens({ shadowStyle: sh.id })}
                  className="rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: active ? 'var(--ui-bg-hover)' : 'var(--ui-bg-elevated)',
                    border: `1px solid ${active ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                  }}
                >
                  {language === 'vi' ? sh.vi : sh.en}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
            {language === 'vi' ? 'Kiểu chữ (Font)' : 'Typography'}
          </h4>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(FONT_PAIRINGS) as ThemeFontPairing[]).map((fp) => {
              const active = (customTokens.fontPairing ?? UIVERSE_KIT_PRESETS[activeKit].defaultTokens.fontPairing) === fp;
              const labelMap: Record<ThemeFontPairing, { vi: string; en: string }> = {
                editorial: { vi: 'Editorial', en: 'Editorial' },
                modern: { vi: 'Hiện đại', en: 'Modern' },
                hud: { vi: 'HUD Kỹ thuật', en: 'HUD' },
                pixel: { vi: 'Pixel RPG', en: 'Pixel' },
              };
              return (
                <button
                  key={fp}
                  type="button"
                  onClick={() => setCustomTokens({ fontPairing: fp })}
                  className="rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: active ? 'var(--ui-bg-hover)' : 'var(--ui-bg-elevated)',
                    border: `1px solid ${active ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                  }}
                >
                  {language === 'vi' ? labelMap[fp].vi : labelMap[fp].en}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="pb-6 mb-6 border-b border-[var(--ui-border-color)] flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Hiệu ứng nền 4 mùa' : '4-Season Background Effects'}
            </h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Tự động tạm dừng khi vào game để giữ 100% FPS.'
                : 'Automatically paused while Minecraft runs for zero FPS impact.'}
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: 'var(--ui-bg-elevated)' }}>
            {(
              [
                { id: 'subtle' as SeasonalEffectIntensity, vi: 'Nhẹ', en: 'Subtle' },
                { id: 'balanced' as SeasonalEffectIntensity, vi: 'Vừa', en: 'Balanced' },
                { id: 'vivid' as SeasonalEffectIntensity, vi: 'Đậm', en: 'Vivid' },
              ]
            ).map((lvl) => {
              const active = (settings.seasonal_intensity ?? 'balanced') === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => updateSettings({ seasonal_intensity: lvl.id })}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
                  style={{
                    background: active ? 'var(--ui-bg-surface)' : 'transparent',
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                  }}
                >
                  {language === 'vi' ? lvl.vi : lvl.en}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {(
            [
              { id: 'auto' as SeasonalEffectMode, vi: 'Tự động', en: 'Auto', subVi: 'Theo tháng', subEn: 'By month', iconName: null as AetheriumIconName | null },
              { id: 'spring' as SeasonalEffectMode, vi: 'Xuân', en: 'Spring', subVi: 'Hoa đào rơi', subEn: 'Sakura', iconName: 'season-spring' as AetheriumIconName | null },
              { id: 'summer' as SeasonalEffectMode, vi: 'Hạ', en: 'Summer', subVi: 'Đom đóm', subEn: 'Fireflies', iconName: 'season-summer' as AetheriumIconName | null },
              { id: 'autumn' as SeasonalEffectMode, vi: 'Thu', en: 'Autumn', subVi: 'Lá vàng rơi', subEn: 'Maple', iconName: 'season-autumn' as AetheriumIconName | null },
              { id: 'winter' as SeasonalEffectMode, vi: 'Đông', en: 'Winter', subVi: 'Tuyết rơi', subEn: 'Snow', iconName: 'season-winter' as AetheriumIconName | null },
              { id: 'off' as SeasonalEffectMode, vi: 'Tắt', en: 'Off', subVi: 'Thuần nền', subEn: 'Disabled', iconName: 'offline' as AetheriumIconName | null },
            ]
          ).map(({ id, vi, en, subVi, subEn, iconName }) => {
            const active = (settings.seasonal_effect ?? 'auto') === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => updateSettings({ seasonal_effect: id })}
                className="rounded-xl p-3 text-left flex flex-col gap-1.5 transition-all hover:bg-[var(--ui-bg-hover)]"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: `2px solid ${active ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                }}
              >
                {iconName ? (
                  <AetheriumIcon name={iconName} className="h-5 w-5" />
                ) : (
                  <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                )}
                <div className="text-xs font-bold">{language === 'vi' ? vi : en}</div>
                <div className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? subVi : subEn}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-bold">
            {language === 'vi' ? 'Ngôn ngữ hiển thị' : 'Display Language'}
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Áp dụng ngay lập tức.' : 'Applies immediately.'}
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: 'var(--ui-bg-elevated)' }}>
          {(['vi', 'en'] as const).map((lang) => (
            <button
              key={lang}
              type="button"
              onClick={() => setLanguage(lang)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors"
              style={{
                background: language === lang ? 'var(--ui-bg-surface)' : 'transparent',
                color: language === lang ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
              }}
            >
              {lang === 'vi' ? 'Tiếng Việt' : 'English'}
            </button>
          ))}
        </div>
      </section>

      <section className="pt-6 mt-6 border-t border-[var(--ui-border-color)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold">
            {language === 'vi' ? 'Gói Giao diện (.aetherium.json)' : 'Theme Preset (.aetherium.json)'}
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi'
              ? 'Chia sẻ hoặc nhập cấu hình màu sắc, phông chữ, độ nhòe kính của bạn.'
              : 'Export or import your full color, typography, and glass setup.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={themeImportRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              f.text()
                .then((raw) => {
                  const imported = importThemeJson(raw);
                  flashSaved(
                    language === 'vi'
                      ? `Đã nhập giao diện "${imported.name}"!`
                      : `Imported theme "${imported.name}"!`,
                  );
                })
                .catch((err) => setErrorNotice(err instanceof Error ? err.message : String(err)));
            }}
          />
          <TactileButton
            variant="secondary"
            size="sm"
            icon={<Upload className="h-3.5 w-3.5" />}
            onClick={() => themeImportRef.current?.click()}
          >
            {language === 'vi' ? 'Nhập Theme' : 'Import'}
          </TactileButton>
          <TactileButton
            variant="secondary"
            size="sm"
            icon={<Download className="h-3.5 w-3.5" />}
            onClick={() => {
              const json = exportAetheriumThemeJson(
                `Aetherium ${activeKit === 'aether-pearl' ? 'Light' : 'Dark'}`,
                'Player',
                activeKit,
                customTokens,
              );
              const blob = new Blob([json], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = 'my-theme.aetherium.json';
              a.click();
              URL.revokeObjectURL(url);
            }}
          >
            {language === 'vi' ? 'Xuất Theme' : 'Export'}
          </TactileButton>
          <TactileButton
            variant="ghost"
            size="sm"
            icon={<RotateCcw className="h-3.5 w-3.5" />}
            onClick={() => {
              resetThemeTokens();
              flashSaved(language === 'vi' ? 'Đã đặt lại giao diện mặc định!' : 'Reset theme to defaults!');
            }}
          >
            {language === 'vi' ? 'Đặt lại' : 'Reset'}
          </TactileButton>
        </div>
      </section>
    </div>
  );

  const renderSectionNetwork = () => (
    <div className="flex flex-col">
      {/* Updates */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="update" className="h-4 w-4" />
            <h3 className="text-sm font-bold">
              {language === 'vi' ? 'Cập nhật Launcher' : 'Launcher Updates'}
            </h3>
            <UiverseBadge tone="neutral">
              v{updateInfo?.current_version || '0.9.10'}
            </UiverseBadge>
          </div>
          <div className="flex items-center gap-2">
            {updateInfo?.update_available && (
              <TactileButton
                variant="install"
                size="sm"
                onClick={() => setUpdateModalOpen(true)}
                icon={<AetheriumIcon name="update" className="h-3.5 w-3.5" />}
              >
                {language === 'vi' ? 'Cập nhật ngay' : 'Install Update'}
              </TactileButton>
            )}
            <TactileButton
              variant="secondary"
              size="sm"
              loading={checkingUpdate}
              onClick={() => checkForUpdate(true)}
              icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Kiểm tra' : 'Check Now'}
            </TactileButton>
          </div>
        </div>

        <UiverseToggle
          checked={settings.auto_check_updates}
          onChange={(checked) => updateSettings({ auto_check_updates: checked })}
          label={
            language === 'vi'
              ? 'Tự động kiểm tra bản mới khi khởi động'
              : 'Automatically check for updates on startup'
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3 max-w-xl">
          <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Định dạng gói cài đặt ưu tiên' : 'Preferred Installer'}
          </span>
          <div className="flex items-center gap-1 rounded-xl p-1" style={{ background: 'var(--ui-bg-elevated)' }}>
            {(['msi', 'exe'] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => updateSettings({ preferred_installer_type: kind })}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold uppercase transition-colors"
                style={{
                  background: settings.preferred_installer_type === kind ? 'var(--ui-bg-surface)' : 'transparent',
                  color: settings.preferred_installer_type === kind ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)',
                }}
              >
                {kind === 'msi' ? 'MSI (.msi)' : 'Setup (.exe)'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 max-w-xl">
          <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Nguồn cập nhật chính thức' : 'Official Update Source'}
          </span>
          <span
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono-tech text-xs select-all"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
              color: 'var(--ui-text-secondary)',
            }}
          >
            anhpt-udu-ptit/AetheriumLauncher
          </span>
        </div>
      </section>
    </div>
  );

  const sectionRenderers: Record<SettingsTab, () => React.ReactNode> = {
    game: renderSectionGame,
    performance: renderSectionPerformance,
    appearance: renderSectionAppearance,
    network: renderSectionNetwork,
  };

  const activeNav = navItems.find((i) => i.id === activeTab) ?? navItems[0];

  return (
    <div
      className="h-full min-h-0 w-full mx-auto max-w-[1280px] rounded-2xl overflow-hidden flex flex-col md:flex-row"
      style={{
        background: 'var(--ui-bg-surface)',
        border: '1px solid var(--ui-border-color)',
        boxShadow: 'var(--ui-shadow-card)',
      }}
    >
      {/* Left Navigation Rail (Lunar 2-pane Settings) */}
      <aside
        className="w-full md:w-[224px] shrink-0 p-3 flex flex-col justify-between gap-3 border-b md:border-b-0 md:border-r md:overflow-y-auto"
        style={{
          background: 'var(--ui-bg-rail)',
          borderColor: 'var(--ui-border-color)',
        }}
      >
        <div className="flex flex-col gap-3">
          {/* Live Search Input */}
          <div
            className="flex items-center gap-2 rounded-xl px-3 h-9"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <AetheriumIcon name="search" className="h-3.5 w-3.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={language === 'vi' ? 'Tìm cài đặt...' : 'Search settings...'}
              aria-label={language === 'vi' ? 'Tìm cài đặt' : 'Search settings'}
              className="flex-1 min-w-0 bg-transparent text-xs focus:outline-none"
              style={{ color: 'var(--ui-text-primary)' }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <nav className="flex md:flex-col gap-1 overflow-x-auto md:overflow-visible" aria-label="Settings Categories">
            {navItems.map((item) => {
              const isSelected = !normalizedQuery && activeTab === item.id;
              const matchesSearch = normalizedQuery && visibleTabs.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveTab(item.id);
                  }}
                  className="flex items-center gap-2.5 rounded-xl px-3 h-10 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
                  style={{
                    background: isSelected || matchesSearch ? 'var(--ui-bg-hover)' : 'transparent',
                    color:
                      isSelected || matchesSearch
                        ? 'var(--ui-text-primary)'
                        : 'var(--ui-text-secondary)',
                  }}
                >
                  <AetheriumIcon name={item.iconName} className="h-[18px] w-[18px]" />
                  <span>{language === 'vi' ? item.labelVi : item.labelEn}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden md:flex flex-col gap-0.5 px-2 pt-3 text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
          <span className="font-semibold">
            Aetherium v{updateInfo?.current_version || '0.9.10'}
          </span>
          <span>
            {language === 'vi' ? 'Mã nguồn mở • Không quảng cáo' : 'Open source • Zero ads'}
          </span>
        </div>
      </aside>

      {/* Right Content Pane */}
      <div className="flex-1 min-w-0 min-h-0 p-5 lg:p-6 overflow-y-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <h1 className="font-display text-lg font-bold">
            {normalizedQuery
              ? language === 'vi'
                ? `Kết quả cho "${searchQuery}"`
                : `Results for "${searchQuery}"`
              : language === 'vi'
                ? activeNav.labelVi
                : activeNav.labelEn}
          </h1>

          <div className="flex items-center gap-2">
            {savedNotice && (
              <UiverseBadge tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
                {savedNotice}
              </UiverseBadge>
            )}
            {errorNotice && <UiverseBadge tone="danger">{errorNotice}</UiverseBadge>}
            {normalizedQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="text-xs font-medium hover:underline"
                style={{ color: 'var(--ui-accent)' }}
              >
                {language === 'vi' ? 'Xóa lọc' : 'Clear'}
              </button>
            )}
          </div>
        </div>

        {visibleTabs.length === 0 ? (
          <div className="py-16 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
            {language === 'vi'
              ? 'Không tìm thấy mục cài đặt phù hợp.'
              : 'No matching settings found.'}
          </div>
        ) : normalizedQuery ? (
          <div className="flex flex-col gap-8">
            {visibleTabs.map((tabId) => {
              const meta = navItems.find((n) => n.id === tabId)!;
              return (
                <div key={tabId} className="pb-6 border-b border-[var(--ui-border-color)] last:border-b-0">
                  <div
                    className="text-[11px] font-bold uppercase tracking-wider mb-4"
                    style={{ color: 'var(--ui-accent)' }}
                  >
                    {language === 'vi' ? meta.labelVi : meta.labelEn}
                  </div>
                  {sectionRenderers[tabId]()}
                </div>
              );
            })}
          </div>
        ) : (
          sectionRenderers[activeTab]()
        )}
      </div>
    </div>
  );
};
