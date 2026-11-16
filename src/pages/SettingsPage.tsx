import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  KeyRound,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Terminal,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type { JvmPreset } from '../types';
import { ThemeStudioPage } from './ThemeStudioPage';
import {
  PrecisionGauge,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseToggle,
} from '../components/common/UiverseComponents';
import { AetheriumLogo } from '../components/common/AetheriumLogo';

const JVM_PRESETS: Array<{ id: JvmPreset; label: string; hint: string }> = [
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
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const javaList = useLauncherStore((s) => s.javaList);
  const scanJava = useLauncherStore((s) => s.scanJava);
  const installJava = useLauncherStore((s) => s.installJava);

  const [scanningJava, setScanningJava] = useState(false);
  const [installingMajor, setInstallingMajor] = useState<number | null>(null);
  const [javaMsg, setJavaMsg] = useState<string | null>(null);

  const [dataRootInput, setDataRootInput] = useState(settings.data_root);
  const [msClientIdInput, setMsClientIdInput] = useState(
    settings.microsoft_client_id ?? '',
  );
  const [cfApiKeyInput, setCfApiKeyInput] = useState(
    settings.curseforge_api_key ?? '',
  );
  const [showCfKey, setShowCfKey] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copiedFlags, setCopiedFlags] = useState(false);
  const [settingsSection, setSettingsSection] = useState<'system' | 'theme'>('system');

  useEffect(() => {
    setDataRootInput(settings.data_root);
    setMsClientIdInput(settings.microsoft_client_id ?? '');
    setCfApiKeyInput(settings.curseforge_api_key ?? '');
  }, [
    settings.data_root,
    settings.microsoft_client_id,
    settings.curseforge_api_key,
  ]);

  const jvmPreviewFlags = useMemo(
    () =>
      tauriClient.buildJvmFlagsPreview(
        settings.default_jvm_preset,
        settings.default_ram_mb,
        21,
        [],
      ),
    [settings.default_jvm_preset, settings.default_ram_mb],
  );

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
  };

  const handleSaveDataRoot = async () => {
    await updateSettings({ data_root: dataRootInput.trim() });
    setSavedNotice(
      language === 'vi'
        ? 'Đã cập nhật thư mục dữ liệu!'
        : 'Updated data root directory!',
    );
    setTimeout(() => setSavedNotice(null), 2200);
  };

  const handleCopyFlags = () => {
    navigator.clipboard?.writeText(jvmPreviewFlags.join(' ')).catch(() => {});
    setCopiedFlags(true);
    setTimeout(() => setCopiedFlags(false), 1600);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="font-display text-lg font-bold">
            {translate(language, 'settings.title')}
          </h1>
          {savedNotice && (
            <UiverseBadge tone="success" icon={<CheckCircle2 className="h-3.5 w-3.5" />}>
              {savedNotice}
            </UiverseBadge>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:w-auto min-w-[280px]">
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
        <ThemeStudioPage embedded />
      ) : (
        <>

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
          </div>
        </div>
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
              ? 'Offline, Skin Server, Modrinth: Không cần Key'
              : 'Offline, Skin Server, Modrinth: Zero Keys Needed'}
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

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
              type="text"
              value={msClientIdInput}
              onChange={(e) => setMsClientIdInput(e.target.value)}
              placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
              className="ui-input font-mono-tech text-xs"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">
                CurseForge Core API Key (x-api-key)
              </span>
              <UiverseBadge
                tone={settings.curseforge_api_key ? 'success' : 'warning'}
              >
                {settings.curseforge_api_key ? 'Configured' : 'Not Set'}
              </UiverseBadge>
            </div>
            <div className="flex items-center gap-2">
              <input
                type={showCfKey ? 'text' : 'password'}
                value={cfApiKeyInput}
                onChange={(e) => setCfApiKeyInput(e.target.value)}
                placeholder="$2a$10$..."
                className="ui-input font-mono-tech text-xs flex-1"
              />
              <TactileButton
                variant="secondary"
                size="md"
                onClick={() => setShowCfKey((v) => !v)}
                aria-label="Toggle CurseForge key visibility"
                className="w-10 px-0 shrink-0"
                icon={
                  showCfKey ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )
                }
              />
            </div>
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
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold">
              {translate(language, 'settings.dataRoot')}
            </span>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={dataRootInput}
                onChange={(e) => setDataRootInput(e.target.value)}
                className="ui-input font-mono-tech text-xs flex-1"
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

      {/* 5. About Aetherium Launcher & Brand Identity */}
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
            <UiverseBadge tone="accent">v0.1.0</UiverseBadge>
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
              Aether Tesseract Cube
            </span>
            <span style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Logo biến hình 3 hình thái (16-Bit Pixel, Optical Glass, Technical HUD) theo 6 UI Kits.'
                : '3-mode morphing emblem (16-Bit Pixel, Optical Glass, Technical HUD) across 6 UI Kits.'}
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
