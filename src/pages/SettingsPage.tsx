import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  Gauge,
  Globe,
  KeyRound,
  Lock,
  Package,
  Palette,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Terminal,
  Zap,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  HibernationMode,
  JavaVendorSource,
  JvmFlagValidationResult,
  JvmPreset,
  OsBoostStatus,
  PerfPresetId,
  ProcessPriorityLevel,
} from '../types';
import {
  PrecisionGauge,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseToggle,
} from '../components/common/UiverseComponents';
import { AetheriumLogo } from '../components/common/AetheriumLogo';

const JVM_PRESETS: Array<{ id: JvmPreset; label: string; hint: string }> = [
  {
    id: 'PvpLowLatency',
    label: 'PvP Low-Latency (G1GC 35ms)',
    hint: 'Client-tuned for stable 1% low FPS',
  },
  { id: 'AikarG1GC', label: "Aikar's Flags (G1GC)", hint: 'Best all-around for modded MC' },
  {
    id: 'GenerationalZGC',
    label: 'Generational ZGC (Java 21+)',
    hint: 'Ultra-low pause times on Java 21+',
  },
  { id: 'Shenandoah', label: 'Shenandoah GC', hint: 'Low-latency concurrent collector' },
  { id: 'Standard', label: 'Standard G1GC', hint: 'Lightweight default flags' },
  { id: 'Custom', label: 'Custom', hint: 'Use instance custom JVM args' },
];

export const SettingsPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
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
  const updateInfo = useLauncherStore((s) => s.updateInfo);
  const checkingUpdate = useLauncherStore((s) => s.checkingUpdate);
  const checkForUpdate = useLauncherStore((s) => s.checkForUpdate);
  const setUpdateModalOpen = useLauncherStore((s) => s.setUpdateModalOpen);

  const [scanningJava, setScanningJava] = useState(false);
  const [installingMajor, setInstallingMajor] = useState<number | null>(null);
  const [javaMsg, setJavaMsg] = useState<string | null>(null);
  const [scanningHw, setScanningHw] = useState(false);
  const [applyingPreset, setApplyingPreset] = useState<PerfPresetId | null>(null);
  const [applyOptionsWithPreset, setApplyOptionsWithPreset] = useState(true);
  const [osBoostStatus, setOsBoostStatus] = useState<OsBoostStatus | null>(null);
  const [jvmValidation, setJvmValidation] = useState<JvmFlagValidationResult | null>(null);

  const [dataRootInput, setDataRootInput] = useState(settings.data_root);
  const [updateRepoInput, setUpdateRepoInput] = useState(settings.update_repo || 'anhpt-udu-ptit/AetheriumLauncher');
  const [msClientIdInput, setMsClientIdInput] = useState(
    settings.microsoft_client_id ?? '',
  );
  const [cfApiKeyInput, setCfApiKeyInput] = useState(
    settings.curseforge_api_key ?? '',
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [copiedFlags, setCopiedFlags] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'system' | 'theme'>('system');
  const [hasBuiltinCfKey, setHasBuiltinCfKey] = useState(false);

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
    setDataRootInput(settings.data_root);
    setUpdateRepoInput(settings.update_repo || 'anhpt-udu-ptit/AetheriumLauncher');
    setMsClientIdInput(settings.microsoft_client_id ?? '');
    setCfApiKeyInput(settings.curseforge_api_key ?? '');
  }, [
    settings.data_root,
    settings.update_repo,
    settings.microsoft_client_id,
    settings.curseforge_api_key,
  ]);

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
          ? `Đã cài đặt Java ${installed.major_version} (${installed.version})!`
          : `Installed Java ${installed.major_version} (${installed.version})!`,
      );
    } catch (err) {
      setJavaMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstallingMajor(null);
    }
  };

  const handleSaveApiKeys = async () => {
    setErrorNotice(null);
    try {
      await updateSettings({
        microsoft_client_id: msClientIdInput.trim() || null,
        curseforge_api_key: cfApiKeyInput.trim() || null,
      });
      setSavedNotice(
        language === 'vi'
          ? 'Đã lưu cấu hình API Keys!'
          : 'Saved API Keys configuration!',
      );
      setTimeout(() => setSavedNotice(null), 2200);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveDataRoot = async () => {
    setErrorNotice(null);
    const trimmed = dataRootInput.trim();
    if (!trimmed) {
      setErrorNotice(
        language === 'vi'
          ? 'Đường dẫn thư mục dữ liệu không được để trống.'
          : 'Data root directory cannot be empty.',
      );
      return;
    }
    try {
      await updateSettings({ data_root: trimmed });
      setSavedNotice(
        language === 'vi'
          ? 'Đã cập nhật thư mục dữ liệu!'
          : 'Updated data root directory!',
      );
      setTimeout(() => setSavedNotice(null), 2200);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveUpdateRepo = async () => {
    setErrorNotice(null);
    const trimmed = updateRepoInput.trim();
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(trimmed)) {
      setErrorNotice(
        language === 'vi'
          ? 'Repository phải có định dạng owner/repo hợp lệ.'
          : 'Repository must be in valid owner/repo format.',
      );
      return;
    }
    try {
      await updateSettings({ update_repo: trimmed });
      setSavedNotice(
        language === 'vi'
          ? 'Đã cập nhật repository GitHub!'
          : 'Updated GitHub update repository!',
      );
      setTimeout(() => setSavedNotice(null), 2200);
    } catch (err) {
      setErrorNotice(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyFlags = () => {
    navigator.clipboard?.writeText(jvmPreviewFlags.join(' ')).catch(() => {});
    setCopiedFlags(true);
    setTimeout(() => setCopiedFlags(false), 1600);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-lg font-bold">
            {translate(language, 'settings.title')}
          </h1>
          {savedNotice && (
            <UiverseBadge tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
              {savedNotice}
            </UiverseBadge>
          )}
          {errorNotice && (
            <UiverseBadge tone="danger">
              {errorNotice}
            </UiverseBadge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 w-full sm:w-auto sm:min-w-[280px]">
          <TactileButton
            variant={settingsSection === 'system' ? 'primary' : 'secondary'}
            size="sm"
            fullWidth
            onClick={() => setSettingsSection('system')}
            icon={<Sliders className="h-3.5 w-3.5" />}
          >
            {language === 'vi' ? 'Hệ thống & Java' : 'System & Java'}
          </TactileButton>
          <TactileButton
            variant={settingsSection === 'theme' ? 'primary' : 'secondary'}
            size="sm"
            fullWidth
            onClick={() => setSettingsSection('theme')}
            icon={<Palette className="h-3.5 w-3.5" />}
          >
            {language === 'vi' ? 'Giao diện & Theme' : 'Theme & UI Kit'}
          </TactileButton>
        </div>
      </div>

      {settingsSection === 'theme' ? (
        <UiverseCard prismatic padding="lg" className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-sm font-bold uppercase tracking-wide">
              {language === 'vi' ? 'Chế độ Giao diện (Tối / Sáng)' : 'Appearance (Dark / Light)'}
            </h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setUiKit('aether-prismatic')}
              className="rounded-xl p-4 text-left flex flex-col gap-3 transition-all hover:bg-[var(--ui-bg-hover)]"
              style={{
                background: 'var(--ui-bg-elevated)',
                border: `2px solid ${activeKit === 'aether-prismatic' ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
              }}
            >
              {/* Mini UI preview swatch */}
              <div className="h-20 w-full rounded-lg overflow-hidden flex border border-white/10" style={{ background: '#0B0C10' }}>
                <div className="w-5 h-full" style={{ background: '#0D0E13', borderRight: '1px solid rgba(255,255,255,0.06)' }} />
                <div className="flex-1 p-2 flex flex-col justify-between">
                  <div className="h-2 w-16 rounded-full" style={{ background: 'rgba(255,255,255,0.16)' }} />
                  <div className="flex items-center justify-center flex-1">
                    <div className="h-5 w-16 rounded-md" style={{ background: 'linear-gradient(135deg,#22C55E,#10B981)' }} />
                  </div>
                  <div className="flex gap-1.5">
                    <div className="h-3 flex-1 rounded" style={{ background: '#13151C' }} />
                    <div className="h-3 flex-1 rounded" style={{ background: '#13151C' }} />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold">Obsidian Dark</span>
                <UiverseBadge tone={activeKit === 'aether-prismatic' ? 'success' : 'neutral'}>
                  {activeKit === 'aether-prismatic' ? 'ACTIVE' : 'DARK'}
                </UiverseBadge>
              </div>
              <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Nền tối nhám Obsidian tinh gọn với nút khởi chạy Emerald nổi bật.'
                  : 'Matte Obsidian dark gaming theme with signature Emerald play CTA.'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setUiKit('aether-pearl')}
              className="rounded-xl p-4 text-left flex flex-col gap-3 transition-all hover:bg-[var(--ui-bg-hover)]"
              style={{
                background: 'var(--ui-bg-elevated)',
                border: `2px solid ${activeKit === 'aether-pearl' ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
              }}
            >
              {/* Mini UI preview swatch */}
              <div className="h-20 w-full rounded-lg overflow-hidden flex border border-slate-200" style={{ background: '#F2F4F8' }}>
                <div className="w-5 h-full" style={{ background: '#EAECEF', borderRight: '1px solid rgba(15,23,42,0.08)' }} />
                <div className="flex-1 p-2 flex flex-col justify-between">
                  <div className="h-2 w-16 rounded-full" style={{ background: 'rgba(15,23,42,0.18)' }} />
                  <div className="flex items-center justify-center flex-1">
                    <div className="h-5 w-16 rounded-md" style={{ background: 'linear-gradient(135deg,#22C55E,#10B981)' }} />
                  </div>
                  <div className="flex gap-1.5">
                    <div className="h-3 flex-1 rounded" style={{ background: '#FFFFFF' }} />
                    <div className="h-3 flex-1 rounded" style={{ background: '#FFFFFF' }} />
                  </div>
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-display text-sm font-bold">Pearl Light</span>
                <UiverseBadge tone={activeKit === 'aether-pearl' ? 'success' : 'neutral'}>
                  {activeKit === 'aether-pearl' ? 'ACTIVE' : 'LIGHT'}
                </UiverseBadge>
              </div>
              <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Nền sáng tối giản, sắc nét với điểm nhấn Emerald dịu mắt.'
                  : 'Clean minimal light interface with crisp contrast and Emerald CTA.'}
              </span>
            </button>
          </div>
        </UiverseCard>
      ) : (
        <>

      {/* 0. Hardware Profiler & 1-Click FPS Auto-Tune */}
      <UiverseCard prismatic padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Gauge className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {language === 'vi'
                ? 'Hồ sơ Phần cứng & Auto-Tune FPS (1-Click)'
                : 'Hardware Profiler & 1-Click FPS Auto-Tune'}
            </h2>
          </div>
          <TactileButton
            variant="secondary"
            size="sm"
            loading={scanningHw}
            onClick={async () => {
              setScanningHw(true);
              await scanHardwareProfile(true);
              setScanningHw(false);
            }}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            {language === 'vi' ? 'Quét lại Phần cứng' : 'Rescan Hardware'}
          </TactileButton>
        </div>

        {hardwareProfile && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="ui-panel p-3 flex flex-col gap-1" style={{ borderRadius: 'var(--ui-radius-control)' }}>
              <span className="font-mono-tech text-[10px] uppercase" style={{ color: 'var(--ui-text-muted)' }}>
                CPU
              </span>
              <span className="font-semibold truncate" title={hardwareProfile.cpu.brand}>
                {hardwareProfile.cpu.brand}
              </span>
              <span className="font-mono-tech text-[11px]" style={{ color: 'var(--ui-text-secondary)' }}>
                {hardwareProfile.cpu.physical_cores}C / {hardwareProfile.cpu.logical_threads}T
                {hardwareProfile.cpu.is_hybrid
                  ? ` • Hybrid (${hardwareProfile.cpu.p_core_threads}P / ${hardwareProfile.cpu.e_core_threads}E)`
                  : ''}
              </span>
            </div>

            <div className="ui-panel p-3 flex flex-col gap-1" style={{ borderRadius: 'var(--ui-radius-control)' }}>
              <span className="font-mono-tech text-[10px] uppercase" style={{ color: 'var(--ui-text-muted)' }}>
                RAM
              </span>
              <span className="font-semibold font-mono-tech">
                {hardwareProfile.total_ram_mb} MB Total
              </span>
              <span className="font-mono-tech text-[11px]" style={{ color: 'var(--ui-text-secondary)' }}>
                {hardwareProfile.available_ram_mb} MB {language === 'vi' ? 'khả dụng' : 'available'}
              </span>
            </div>

            <div className="ui-panel p-3 flex flex-col gap-1" style={{ borderRadius: 'var(--ui-radius-control)' }}>
              <span className="font-mono-tech text-[10px] uppercase" style={{ color: 'var(--ui-text-muted)' }}>
                GPU ({hardwareProfile.has_discrete_gpu ? 'dGPU Ready' : 'iGPU'})
              </span>
              {hardwareProfile.gpus.length > 0 ? (
                hardwareProfile.gpus.map((g, idx) => (
                  <span key={`${g.name}-${idx}`} className="font-semibold truncate text-[11px]">
                    {g.is_discrete ? '⚡ ' : ''}
                    {g.name} {g.vram_mb > 0 ? `(${g.vram_mb} MB)` : ''}
                  </span>
                ))
              ) : (
                <span style={{ color: 'var(--ui-text-muted)' }}>N/A</span>
              )}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? `Áp dụng Preset cho Instance đang chọn (${instances.find((i) => i.id === selectedInstanceId)?.name ?? instances[0]?.name ?? 'N/A'}):`
                : `Apply 1-Click Auto-Tune to Active Instance (${instances.find((i) => i.id === selectedInstanceId)?.name ?? instances[0]?.name ?? 'N/A'}):`}
            </span>
            <UiverseToggle
              checked={applyOptionsWithPreset}
              onChange={setApplyOptionsWithPreset}
              label={
                language === 'vi'
                  ? 'Cũng tối ưu options.txt (tự động sao lưu bản gốc)'
                  : 'Also optimize options.txt (auto-backup original)'
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                {
                  id: 'Potato',
                  title: 'Potato / Low-End',
                  desc: language === 'vi' ? 'iGPU / <= 8GB RAM • Tối ưu FPS tối đa' : 'iGPU / <=8GB RAM • Max FPS',
                },
                {
                  id: 'Balanced',
                  title: 'Balanced',
                  desc: language === 'vi' ? 'Cân bằng FPS & tầm nhìn (Render 10)' : 'Balanced FPS & clarity',
                },
                {
                  id: 'CompetitivePvp',
                  title: 'Competitive PvP',
                  desc: language === 'vi' ? 'Ưu tiên 1% Low FPS & độ trễ thấp' : '1% Low FPS & minimal GC pause',
                },
              ] as Array<{ id: PerfPresetId; title: string; desc: string }>
            ).map((preset) => {
              const targetId = selectedInstanceId ?? instances[0]?.id;
              return (
                <TactileButton
                  key={preset.id}
                  variant={preset.id === 'CompetitivePvp' ? 'primary' : 'secondary'}
                  size="md"
                  fullWidth
                  loading={applyingPreset === preset.id}
                  disabled={!targetId}
                  icon={<Zap className="h-3.5 w-3.5" />}
                  subtitle={preset.desc}
                  onClick={async () => {
                    if (!targetId) return;
                    setApplyingPreset(preset.id);
                    try {
                      const updated = await applyPerfPreset(
                        targetId,
                        preset.id,
                        applyOptionsWithPreset,
                      );
                      setSavedNotice(
                        language === 'vi'
                          ? `Đã Auto-Tune ${updated.name}: ${updated.ram_mb} MB (${updated.jvm_preset})`
                          : `Auto-Tuned ${updated.name}: ${updated.ram_mb} MB (${updated.jvm_preset})`,
                      );
                      setTimeout(() => setSavedNotice(null), 2600);
                    } finally {
                      setApplyingPreset(null);
                    }
                  }}
                >
                  {preset.title}
                </TactileButton>
              );
            })}
          </div>
        </div>
      </UiverseCard>

      {/* 1. Java Runtime Manager */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {translate(language, 'settings.javaManager')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TactileButton
              variant="secondary"
              size="sm"
              loading={scanningJava}
              onClick={handleScanJava}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              {translate(language, 'settings.scanJava')}
            </TactileButton>
            {[8, 17, 21].map((major) => {
              const hasMajor = javaList.some((j) => j.major_version === major);
              return (
                <TactileButton
                  key={major}
                  variant={hasMajor ? 'secondary' : 'primary'}
                  size="sm"
                  loading={installingMajor === major}
                  onClick={() => handleInstallJava(major)}
                  icon={
                    hasMajor ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {translate(language, 'settings.installJava', { major })}
                </TactileButton>
              );
            })}
          </div>
        </div>

        {javaMsg && (
          <div
            className="text-xs font-mono-tech px-3 py-2"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-accent)',
              borderRadius: 'var(--ui-radius-control)',
              color: 'var(--ui-text-primary)',
            }}
          >
            {javaMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 ui-panel px-3.5 py-2.5 text-xs" style={{ borderRadius: 'var(--ui-radius-control)' }}>
          <span className="font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi' ? 'Nguồn tải Java Runtime:' : 'Managed Java Runtime Vendor:'}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'Adoptium', label: 'Eclipse Adoptium (Mặc định)' },
                { id: 'AzulZulu', label: 'Azul Zulu (Shenandoah/ZGC)' },
              ] as Array<{ id: JavaVendorSource; label: string }>
            ).map((v) => (
              <TactileButton
                key={v.id}
                variant={(settings.preferred_java_vendor ?? 'Adoptium') === v.id ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => updateSettings({ preferred_java_vendor: v.id })}
              >
                {v.label}
              </TactileButton>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {javaList.map((java) => (
            <div
              key={java.path}
              className="ui-panel px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <UiverseBadge tone="accent">Java {java.major_version}</UiverseBadge>
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">
                    {java.vendor} ({java.version}) • {java.arch}
                  </div>
                  <div
                    className="font-mono-tech text-[11px] truncate"
                    style={{ color: 'var(--ui-text-muted)' }}
                  >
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
            <p className="text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {language === 'vi'
                ? 'Chưa phát hiện Java nào. Nhấn "Quét Java" hoặc "Tải Java 21" ở trên.'
                : 'No Java installations detected yet. Click Scan or Install Java 21 above.'}
            </p>
          )}
        </div>
      </UiverseCard>

      {/* 2. Memory & JVM Optimizer */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
          <h2 className="font-display text-xs font-bold uppercase tracking-wide">
            {translate(language, 'settings.memoryOptimizer')}
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="flex flex-col gap-4">
            <PrecisionGauge
              label={translate(language, 'settings.defaultRam')}
              value={settings.default_ram_mb}
              max={32768}
              unit="MB"
              tone="accent"
            />
            <input
              id="settings-default-ram"
              name="defaultRam"
              type="range"
              min={1024}
              max={32768}
              step={512}
              value={settings.default_ram_mb}
              onChange={(e) =>
                updateSettings({ default_ram_mb: Number(e.target.value) })
              }
              className="ui-slider"
              aria-label="Default RAM Allocation"
            />
            <div
              className="flex justify-between font-mono-tech text-[10px]"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              <span>1024 MB</span>
              <span>8192 MB</span>
              <span>16384 MB</span>
              <span>32768 MB</span>
            </div>

            <div className="flex flex-col gap-2">
              <span
                className="text-xs font-semibold"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {translate(language, 'instances.jvmPreset')}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {JVM_PRESETS.map((preset) => {
                  const selected = settings.default_jvm_preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        updateSettings({ default_jvm_preset: preset.id })
                      }
                      className="ui-panel p-2.5 text-left transition-all"
                      style={{
                        borderRadius: 'var(--ui-radius-control)',
                        borderColor: selected
                          ? 'var(--ui-accent)'
                          : 'var(--ui-border-color)',
                        boxShadow: selected ? 'var(--ui-glow-accent)' : 'none',
                      }}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div
                        className="text-[11px] mt-0.5"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {preset.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span
                className="text-xs font-semibold"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {translate(language, 'settings.jvmPreview')}
              </span>
              <button
                type="button"
                onClick={handleCopyFlags}
                className="inline-flex items-center gap-1 font-mono-tech text-[11px] hover:underline"
                style={{ color: 'var(--ui-accent)' }}
              >
                {copiedFlags ? (
                  <>
                    <Check className="h-3 w-3" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>Copy Flags</span>
                  </>
                )}
              </button>
            </div>
            <div
              className="p-3 font-mono-tech text-xs leading-relaxed break-all max-h-60 overflow-y-auto"
              style={{
                background: 'var(--ui-bg-canvas)',
                border: '1px solid var(--ui-border-color)',
                borderRadius: 'var(--ui-radius-control)',
                color: 'var(--ui-text-secondary)',
              }}
            >
              {jvmPreviewFlags.join(' ')}
            </div>
            {jvmValidation && (jvmValidation.warnings.length > 0 || jvmValidation.conflicts_resolved.length > 0) && (
              <div
                className="p-2.5 text-[11px] font-mono-tech flex flex-col gap-1"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-warning)',
                  borderRadius: 'var(--ui-radius-control)',
                  color: 'var(--ui-warning)',
                }}
              >
                {jvmValidation.warnings.map((w, i) => (
                  <div key={`w-${i}`}>⚠ {w}</div>
                ))}
                {jvmValidation.conflicts_resolved.map((c, i) => (
                  <div key={`c-${i}`}>✓ {c}</div>
                ))}
              </div>
            )}
          </div>
        </div>
      </UiverseCard>

      {/* 2B. OS, GPU Boost & Launcher Hibernation */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {language === 'vi'
                ? 'Tối ưu OS / GPU Windows & Launcher Hibernation'
                : 'Windows OS / GPU Boost & Launcher Hibernation'}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {osBoostStatus?.game_mode_enabled !== null && osBoostStatus?.game_mode_enabled !== undefined && (
              <UiverseBadge tone={osBoostStatus.game_mode_enabled ? 'success' : 'warning'}>
                Windows Game Mode: {osBoostStatus.game_mode_enabled ? 'ON' : 'OFF'}
              </UiverseBadge>
            )}
              <TactileButton
              variant="secondary"
              size="sm"
              icon={<RotateCcw className="h-3.5 w-3.5" />}
              onClick={async () => {
                setErrorNotice(null);
                try {
                  const count = await tauriClient.restoreOsGpuPreferences();
                  const st = await tauriClient.getOsBoostStatus().catch(() => null);
                  if (st) setOsBoostStatus(st);
                  setSavedNotice(
                    language === 'vi'
                      ? `Đã khôi phục ${count} mục GPU Preference & Power Plan mặc định!`
                      : `Restored ${count} GPU preference entries & default Power Plan!`,
                  );
                  setTimeout(() => setSavedNotice(null), 2400);
                } catch (err) {
                  setErrorNotice(err instanceof Error ? err.message : String(err));
                }
              }}
            >
              {language === 'vi' ? 'Khôi phục mặc định OS/GPU' : 'Restore OS/GPU Defaults'}
            </TactileButton>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="ui-panel p-3.5 flex flex-col gap-3" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <UiverseToggle
              checked={settings.os_boost?.prefer_discrete_gpu ?? true}
              onChange={(checked) =>
                updateSettings({
                  os_boost: {
                    ...(settings.os_boost ?? {
                      prefer_discrete_gpu: true,
                      process_priority: 'AboveNormal',
                      pin_p_cores: false,
                      high_performance_power_plan: false,
                      enable_gc_diagnostics: false,
                    }),
                    prefer_discrete_gpu: checked,
                  },
                })
              }
              label={
                language === 'vi'
                  ? 'Ép Java chạy trên GPU rời (High Performance GPU - HKCU, không cần Admin)'
                  : 'Force High Performance GPU for Java (HKCU, no Admin needed)'
              }
            />
            <UiverseToggle
              checked={settings.os_boost?.pin_p_cores ?? false}
              onChange={(checked) =>
                updateSettings({
                  os_boost: {
                    ...(settings.os_boost ?? {
                      prefer_discrete_gpu: true,
                      process_priority: 'AboveNormal',
                      pin_p_cores: false,
                      high_performance_power_plan: false,
                      enable_gc_diagnostics: false,
                    }),
                    pin_p_cores: checked,
                  },
                })
              }
              label={
                language === 'vi'
                  ? 'Gắn tiến trình lên P-Cores (chỉ áp dụng CPU Hybrid >= 4 P-threads)'
                  : 'Pin Java process to P-Cores (Hybrid CPUs >= 4 P-threads only)'
              }
            />
            <UiverseToggle
              checked={settings.os_boost?.high_performance_power_plan ?? false}
              onChange={(checked) =>
                updateSettings({
                  os_boost: {
                    ...(settings.os_boost ?? {
                      prefer_discrete_gpu: true,
                      process_priority: 'AboveNormal',
                      pin_p_cores: false,
                      high_performance_power_plan: false,
                      enable_gc_diagnostics: false,
                    }),
                    high_performance_power_plan: checked,
                  },
                })
              }
              label={
                language === 'vi'
                  ? 'Tạm bật Power Plan High Performance khi chơi (tự khôi phục khi thoát)'
                  : 'Switch to High Performance Power Plan while playing (auto-restores)'
              }
            />
            <UiverseToggle
              checked={settings.os_boost?.enable_gc_diagnostics ?? false}
              onChange={(checked) =>
                updateSettings({
                  os_boost: {
                    ...(settings.os_boost ?? {
                      prefer_discrete_gpu: true,
                      process_priority: 'AboveNormal',
                      pin_p_cores: false,
                      high_performance_power_plan: false,
                      enable_gc_diagnostics: false,
                      high_res_timer: true,
                    }),
                    enable_gc_diagnostics: checked,
                  },
                })
              }
              label={
                language === 'vi'
                  ? 'Ghi log đo Benchmark GC Pause (-Xlog:gc*)'
                  : 'Enable GC Pause Benchmark Diagnostics (-Xlog:gc*)'
              }
            />
            <UiverseToggle
              checked={settings.os_boost?.high_res_timer ?? true}
              onChange={(checked) =>
                updateSettings({
                  os_boost: {
                    ...(settings.os_boost ?? {
                      prefer_discrete_gpu: true,
                      process_priority: 'AboveNormal',
                      pin_p_cores: false,
                      high_performance_power_plan: false,
                      enable_gc_diagnostics: false,
                      high_res_timer: true,
                    }),
                    high_res_timer: checked,
                  },
                })
              }
              label={
                language === 'vi'
                  ? 'Bật Windows 1ms Timer Resolution khi chơi (giảm micro-stutter & ổn định frametime)'
                  : 'Enable Windows 1ms Timer Resolution in-game (reduces micro-stutter)'
              }
            />
          </div>

          <div className="ui-panel p-3.5 flex flex-col gap-3" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Độ ưu tiên tiến trình Game (Process Priority — khóa an toàn)'
                  : 'Game Process Priority (Safe-capped)'}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(['Normal', 'AboveNormal', 'High'] as ProcessPriorityLevel[]).map((prio) => (
                  <TactileButton
                    key={prio}
                    variant={(settings.os_boost?.process_priority ?? 'AboveNormal') === prio ? 'primary' : 'secondary'}
                    size="sm"
                    fullWidth
                    onClick={() =>
                      updateSettings({
                        os_boost: {
                          ...(settings.os_boost ?? {
                            prefer_discrete_gpu: true,
                            process_priority: 'AboveNormal',
                            pin_p_cores: false,
                            high_performance_power_plan: false,
                            enable_gc_diagnostics: false,
                          }),
                          process_priority: prio,
                        },
                      })
                    }
                  >
                    {prio}
                  </TactileButton>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Chế độ Hạ tải Launcher khi vào game (Hibernation)'
                  : 'Launcher Hibernation Mode In-Game'}
              </span>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'MinimizeToTray', label: language === 'vi' ? 'Thu gọn vào Tray (Khuyên dùng)' : 'Minimize to Tray' },
                    { id: 'LightHibernate', label: language === 'vi' ? 'Hạ tải nhẹ (Giữ cửa sổ)' : 'Light Hibernate' },
                    { id: 'None', label: language === 'vi' ? 'Tắt hạ tải' : 'Disabled' },
                    { id: 'CloseLauncher', label: language === 'vi' ? 'Ẩn hoàn toàn' : 'Hide Completely' },
                  ] as Array<{ id: HibernationMode; label: string }>
                ).map((mode) => (
                  <TactileButton
                    key={mode.id}
                    variant={(settings.hibernation_mode ?? 'MinimizeToTray') === mode.id ? 'primary' : 'secondary'}
                    size="sm"
                    fullWidth
                    onClick={() =>
                      updateSettings({
                        hibernation_mode: mode.id,
                        close_launcher_on_play: mode.id === 'CloseLauncher',
                      })
                    }
                  >
                    {mode.label}
                  </TactileButton>
                ))}
              </div>
            </div>
          </div>
        </div>

        {osBoostStatus?.background_fps_hogs && osBoostStatus.background_fps_hogs.length > 0 && (
          <div
            className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-warning)',
              borderRadius: 'var(--ui-radius-control)',
              color: 'var(--ui-warning)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>
                {language === 'vi'
                  ? `Phát hiện ứng dụng chạy nền có thể ngốn GPU/FPS: ${osBoostStatus.background_fps_hogs.join(', ')}. Nên tạm tắt hoặc tắt Hardware Acceleration khi chơi.`
                  : `Background apps detected that may impact GPU/FPS: ${osBoostStatus.background_fps_hogs.join(', ')}. Consider closing or disabling Hardware Acceleration while playing.`}
              </span>
            </div>
          </div>
        )}
      </UiverseCard>

      {/* 3. API Keys & Auth Config */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {translate(language, 'settings.apiKeys')}
            </h2>
          </div>
          <UiverseBadge tone="success" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
            {language === 'vi'
              ? 'Microsoft Auth, Modrinth, FTB, Technic, ATLauncher: Không cần Key'
              : 'Microsoft Auth, Modrinth, FTB, Technic, ATLauncher: Zero Keys Needed'}
          </UiverseBadge>
        </div>

        <div
          className="p-3 text-xs flex items-start gap-2.5"
          style={{
            background: 'var(--ui-bg-elevated)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
            color: 'var(--ui-text-secondary)',
          }}
        >
          <ShieldCheck
            className="h-4 w-4 shrink-0 mt-0.5"
            style={{ color: 'var(--ui-success)' }}
          />
          <span>{translate(language, 'settings.noKeysNeeded')}</span>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                Microsoft Azure Client ID ({language === 'vi' ? 'Tùy chọn' : 'Optional'})
              </span>
              <UiverseBadge
                tone={settings.microsoft_client_id ? 'success' : 'neutral'}
              >
                {settings.microsoft_client_id ? 'Custom ID' : 'Built-in Fallback'}
              </UiverseBadge>
            </div>
            <input
              id="settings-ms-client-id"
              name="microsoftClientId"
              type="text"
              value={msClientIdInput}
              onChange={(e) => setMsClientIdInput(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              aria-label="Microsoft Azure Client ID"
              className="ui-input font-mono-tech text-xs"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                CurseForge Core API Key (x-api-key)
              </span>
              <UiverseBadge
                tone={settings.curseforge_api_key || hasBuiltinCfKey ? 'success' : 'neutral'}
              >
                {settings.curseforge_api_key
                  ? language === 'vi'
                    ? 'Đã cấu hình (Custom)'
                    : 'Configured (Custom)'
                  : hasBuiltinCfKey
                    ? language === 'vi'
                      ? 'Tích hợp sẵn (Build)'
                      : 'Built-in (Local Build)'
                    : language === 'vi'
                      ? 'Chưa đặt'
                      : 'Not Set'}
              </UiverseBadge>
            </div>
            <input
              id="settings-cf-api-key"
              name="curseforgeApiKey"
              type="password"
              value={cfApiKeyInput}
              onChange={(e) => setCfApiKeyInput(e.target.value)}
              placeholder="$2a$10$..."
              aria-label="CurseForge Core API Key"
              className="ui-input font-mono-tech text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <TactileButton variant="primary" size="sm" onClick={handleSaveApiKeys}>
            {language === 'vi' ? 'Lưu API Keys' : 'Save API Keys'}
          </TactileButton>
        </div>
      </UiverseCard>

      {/* 4. Data Directory & General Settings */}
      <UiverseCard padding="lg" className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
          <h2 className="font-display text-xs font-bold uppercase tracking-wide">
            {translate(language, 'settings.general')}
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="flex flex-col gap-2 min-w-0">
            <label htmlFor="settings-data-root" className="text-xs font-semibold">
              {translate(language, 'settings.dataRoot')}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="settings-data-root"
                name="dataRoot"
                type="text"
                value={dataRootInput}
                onChange={(e) => setDataRootInput(e.target.value)}
                className="ui-input font-mono-tech text-xs flex-1 min-w-[160px]"
              />
              <TactileButton variant="secondary" size="md" onClick={handleSaveDataRoot}>
                {language === 'vi' ? 'Lưu' : 'Save'}
              </TactileButton>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex justify-between text-xs">
              <span className="font-semibold">
                {translate(language, 'settings.concurrentDownloads')}
              </span>
              <span className="font-mono-tech font-bold">
                {settings.concurrent_downloads} threads
              </span>
            </div>
            <input
              id="settings-concurrent-downloads"
              name="concurrentDownloads"
              type="range"
              min={1}
              max={64}
              step={1}
              value={settings.concurrent_downloads}
              onChange={(e) =>
                updateSettings({ concurrent_downloads: Number(e.target.value) })
              }
              className="ui-slider"
              aria-label="Concurrent Downloads"
            />
          </div>

          <div className="flex items-center justify-between gap-3 ui-panel p-3" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <span className="text-xs font-semibold">
                {translate(language, 'settings.language')}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 shrink-0">
              <TactileButton
                variant={language === 'vi' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => setLanguage('vi')}
              >
                Tiếng Việt
              </TactileButton>
              <TactileButton
                variant={language === 'en' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => setLanguage('en')}
              >
                English
              </TactileButton>
            </div>
          </div>

          <div className="ui-panel p-3" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <UiverseToggle
              checked={settings.close_launcher_on_play}
              onChange={(checked) =>
                updateSettings({ close_launcher_on_play: checked })
              }
              label={translate(language, 'settings.closeOnPlay')}
            />
          </div>
        </div>
      </UiverseCard>

      {/* 5. Launcher Updates & Code Signing */}
      <UiverseCard padding="lg" className="flex flex-col gap-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
            <h2 className="font-display text-xs font-bold uppercase tracking-wide">
              {language === 'vi' ? 'Tự động Cập nhật & Code Signing' : 'Auto-Updater & Code Signing'}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <TactileButton
              variant="primary"
              size="sm"
              loading={checkingUpdate}
              onClick={() => checkForUpdate(true)}
              icon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Kiểm tra Cập nhật Ngay' : 'Check for Updates Now'}
            </TactileButton>

            {updateInfo?.update_available && (
              <TactileButton
                variant="secondary"
                size="sm"
                onClick={() => setUpdateModalOpen(true)}
                icon={<ArrowUpCircle className="h-3.5 w-3.5 text-[var(--ui-accent)]" />}
              >
                {language === 'vi' ? 'Xem Bản Cập Nhật' : 'View Update'}
              </TactileButton>
            )}
          </div>
        </div>

        {/* Update Configuration Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="ui-panel p-3.5 flex flex-col justify-between gap-3" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <UiverseToggle
              checked={settings.auto_check_updates}
              onChange={(checked) =>
                updateSettings({ auto_check_updates: checked })
              }
              label={
                language === 'vi'
                  ? 'Tự động kiểm tra bản cập nhật khi mở Launcher'
                  : 'Automatically check for updates on startup'
              }
            />
            <p className="text-[11px] font-mono-tech opacity-70">
              {language === 'vi'
                ? 'Khi có bản mới, cửa sổ cập nhật sẽ tự động xuất hiện với danh sách tính năng mới.'
                : 'When a new version is released, the update dialog will appear with release notes.'}
            </p>
          </div>

          <div className="ui-panel p-3.5 flex flex-col justify-between gap-2" style={{ borderRadius: 'var(--ui-radius-control)' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold">
                {language === 'vi' ? 'Định dạng gói cập nhật ưu tiên' : 'Preferred installer package'}
              </span>
              <span className="text-[10px] font-mono-tech px-2 py-0.5 rounded bg-[var(--ui-bg-surface)] border border-[var(--ui-border-color)] text-[var(--ui-accent)]">
                {settings.preferred_installer_type === 'msi' ? 'MSI (Windows Installer)' : 'EXE (NSIS Setup)'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <TactileButton
                variant={settings.preferred_installer_type === 'msi' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => updateSettings({ preferred_installer_type: 'msi' })}
                icon={<Package className="h-3.5 w-3.5" />}
              >
                MSI (.msi)
              </TactileButton>
              <TactileButton
                variant={settings.preferred_installer_type === 'exe' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => updateSettings({ preferred_installer_type: 'exe' })}
                icon={<Terminal className="h-3.5 w-3.5" />}
              >
                Setup (.exe)
              </TactileButton>
            </div>
          </div>

          <div className="md:col-span-2 flex flex-col gap-2 min-w-0">
            <label htmlFor="settings-update-repo" className="text-xs font-semibold">
              {language === 'vi' ? 'GitHub Update Repository' : 'GitHub Update Repository'}
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                id="settings-update-repo"
                name="updateRepo"
                type="text"
                value={updateRepoInput}
                onChange={(e) => setUpdateRepoInput(e.target.value)}
                placeholder="owner/repo (vd: anhpt-udu-ptit/AetheriumLauncher)"
                className="ui-input font-mono-tech text-xs flex-1 min-w-[200px]"
              />
              <TactileButton variant="secondary" size="md" onClick={handleSaveUpdateRepo}>
                {language === 'vi' ? 'Lưu' : 'Save'}
              </TactileButton>
            </div>
            <span className="text-[11px] font-mono-tech opacity-60 break-all">
              API: https://api.github.com/repos/{updateRepoInput || 'anhpt-udu-ptit/AetheriumLauncher'}/releases/latest
            </span>
          </div>
        </div>

        {/* Code Signing Certificate Guide */}
        <div className="p-4 rounded-xl border border-[var(--ui-border-color)] bg-[var(--ui-bg-surface)] flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[var(--ui-accent)] shrink-0" />
              <span className="font-bold text-xs">
                {language === 'vi'
                  ? 'Chứng chỉ Ký mã nguồn (Code Signing Certificate)'
                  : 'Code Signing Certificate Guide'}
              </span>
            </div>
            <UiverseBadge tone="secondary">Authenticode</UiverseBadge>
          </div>

          <p className="text-xs text-[var(--ui-text-secondary)] leading-relaxed">
            {language === 'vi'
              ? 'Chứng chỉ Code Signing giúp loại bỏ cảnh báo "Windows protected your PC / Unknown Publisher" khi cài đặt tệp .msi hoặc .exe. Dưới đây là 4 giải pháp khả thi:'
              : 'Code signing removes the "Windows protected your PC / Unknown Publisher" warning. Here are the 4 viable methods:'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-lg border border-[var(--ui-border-color)] bg-[var(--ui-bg-canvas)] flex flex-col gap-1.5">
              <div className="font-bold text-[var(--ui-accent)] flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" /> 1. Self-Signed
              </div>
              <div className="text-[11px] text-[var(--ui-text-secondary)]">
                {language === 'vi'
                  ? 'Miễn phí, tạo bằng script PowerShell nội bộ. Cần cài .cer vào Trusted Root trên máy để test.'
                  : 'Free, generated via local script. Install .cer to Trusted Root on target machine.'}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[var(--ui-border-color)] bg-[var(--ui-bg-canvas)] flex flex-col gap-1.5">
              <div className="font-bold text-[var(--ui-success)] flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" /> 2. SignPath.io
              </div>
              <div className="text-[11px] text-[var(--ui-text-secondary)]">
                {language === 'vi'
                  ? 'Miễn phí 100% cho dự án Open Source trên GitHub. Cung cấp chứng thực Windows SmartScreen hợp lệ.'
                  : '100% Free for GitHub Open Source. Provides trusted Authenticode signatures.'}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[var(--ui-border-color)] bg-[var(--ui-bg-canvas)] flex flex-col gap-1.5">
              <div className="font-bold text-sky-400 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" /> 3. Azure Signing
              </div>
              <div className="text-[11px] text-[var(--ui-text-secondary)]">
                {language === 'vi'
                  ? 'Microsoft Trusted Signing ($9.99/tháng). Ký qua Cloud CI/CD, không cần USB HSM vật lý.'
                  : 'Microsoft Trusted Signing ($9.99/mo). Cloud-based signing, no hardware token required.'}
              </div>
            </div>

            <div className="p-3 rounded-lg border border-[var(--ui-border-color)] bg-[var(--ui-bg-canvas)] flex flex-col gap-1.5">
              <div className="font-bold text-amber-400 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" /> 4. Commercial CA
              </div>
              <div className="text-[11px] text-[var(--ui-text-secondary)]">
                {language === 'vi'
                  ? 'Sectigo / DigiCert (~$200-$400/năm). Đòi hỏi xác minh danh tính tổ chức/cá nhân và USB Token.'
                  : 'Sectigo / DigiCert ($200-$400/yr). Requires identity verification and FIPS USB token.'}
              </div>
            </div>
          </div>

          <div className="mt-1 p-2.5 rounded-lg bg-[var(--ui-bg-elevated)] border border-[var(--ui-border-color)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tech min-w-0">
            <span className="truncate min-w-0 flex-1 opacity-80">
              powershell -ExecutionPolicy Bypass -File scripts\setup-code-signing.ps1
            </span>
            <TactileButton
              variant="secondary"
              size="sm"
              className="shrink-0"
              onClick={() => {
                navigator.clipboard?.writeText('powershell -ExecutionPolicy Bypass -File scripts\\setup-code-signing.ps1');
                setSavedNotice(language === 'vi' ? 'Đã sao chép lệnh script ký mã nguồn!' : 'Copied signing script command!');
                setTimeout(() => setSavedNotice(null), 2000);
              }}
              icon={<Copy className="h-3 w-3" />}
            >
              {language === 'vi' ? 'Sao chép lệnh' : 'Copy'}
            </TactileButton>
          </div>
        </div>
      </UiverseCard>

      {/* 6. About Aetherium Launcher & Brand Identity */}
      <UiverseCard prismatic padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <AetheriumLogo
            variant="master"
            size="lg"
            showWordmark
            showSubtitle
            subtitleText={translate(language, 'app.subtitle')}
          />
          <div className="flex flex-wrap items-center gap-2">
            <UiverseBadge tone="accent">v{updateInfo?.current_version || '0.8.0'}</UiverseBadge>
            <UiverseBadge tone="secondary">Multi-Kit Morphing Engine</UiverseBadge>
            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => setSettingsSection('theme')}
              icon={<Palette className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Mở Theme Studio' : 'Open Theme Studio'}
            </TactileButton>
          </div>
        </div>

        <div
          className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-3 border-t text-xs"
          style={{ borderColor: 'var(--ui-border-color)' }}
        >
          <div
            className="ui-panel p-3 flex flex-col gap-1"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <span
              className="font-mono-tech text-[10px] uppercase tracking-wider"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              {language === 'vi' ? 'Kiến trúc Thương hiệu' : 'Brand Architecture'}
            </span>
            <span className="font-semibold" style={{ color: 'var(--ui-text-primary)' }}>
              Aetherium Glass
            </span>
            <span style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Giao diện gaming hiện đại với 2 chế độ Tối (Prismatic Dark) và Sáng (Frosted Pearl).'
                : 'Modern gaming interface with Dark (Prismatic Dark) and Light (Frosted Pearl) modes.'}
            </span>
          </div>

          <div
            className="ui-panel p-3 flex flex-col gap-1"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <span
              className="font-mono-tech text-[10px] uppercase tracking-wider"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              {language === 'vi' ? 'Định dạng Theme' : 'Theme Package Format'}
            </span>
            <span className="font-mono-tech font-semibold" style={{ color: 'var(--ui-accent)' }}>
              .aetherium.json
            </span>
            <span style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Hỗ trợ xuất/nhập chuẩn mới và tương thích ngược hoàn toàn file .mctheme.json.'
                : 'Native export/import with full backward compatibility for .mctheme.json files.'}
            </span>
          </div>

          <div
            className="ui-panel p-3 flex flex-col gap-1"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <span
              className="font-mono-tech text-[10px] uppercase tracking-wider"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              {language === 'vi' ? 'Tương thích Dữ liệu' : 'Data Compatibility'}
            </span>
            <span className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--ui-success)' }}>
              <ShieldCheck className="h-3.5 w-3.5" />
              {language === 'vi' ? 'Bảo toàn Instance & Account' : 'Instances & Accounts Preserved'}
            </span>
            <span style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Giữ nguyên dữ liệu tại thư mục gốc hiện tại mà không cần di chuyển thủ công.'
                : 'Preserves existing AppData instances, mods, skins, and accounts automatically.'}
            </span>
          </div>
        </div>
      </UiverseCard>
        </>
      )}
    </div>
  );
};
