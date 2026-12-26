import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Gamepad2,
  Gauge,
  HardDrive,
  Layers,
  Newspaper,
  Play,
  Plus,
  Radio,
  Server,
  Shield,
  Sparkles,
  Square,
  Terminal,
  UserCheck,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type { NewsArticleItem, PerfComparisonSummary, ServerEntry } from '../types';
import { CURATED_SERVERS } from './ServersPage';
import {
  LoaderBadge,
  PrecisionGauge,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
} from '../components/common/UiverseComponents';
import { SkinViewer3D } from '../components/skin/SkinViewer3D';

function requiredJavaMajorForMc(mcVersion: string): number {
  const snap = /^(\d{2})w\d{2}[a-z]$/i.exec(mcVersion.trim());
  if (snap) {
    const yy = parseInt(snap[1], 10);
    return yy >= 24 ? 21 : yy >= 21 ? 17 : 8;
  }
  const parts = mcVersion.split('.').map((p) => parseInt(p, 10));
  const minor = Number.isNaN(parts[1]) ? 21 : parts[1];
  const patch = Number.isNaN(parts[2]) ? 0 : parts[2];
  if (minor <= 16) return 8;
  if (minor < 20 || (minor === 20 && patch <= 4)) return 17;
  return 21;
}

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export const DashboardPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const settings = useLauncherStore((s) => s.settings);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const setActiveAccount = useLauncherStore((s) => s.setActiveAccount);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const runningPid = useLauncherStore((s) => s.runningPid);
  const liveMemoryMb = useLauncherStore((s) => s.liveMemoryMb);
  const stopRunningInstance = useLauncherStore((s) => s.stopRunningInstance);
  const pollRunningTelemetry = useLauncherStore((s) => s.pollRunningTelemetry);
  const isHibernating = useLauncherStore((s) => s.isHibernating);
  const clearSafeFallback = useLauncherStore((s) => s.clearSafeFallback);
  const javaList = useLauncherStore((s) => s.javaList);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const globalSearchQuery = useLauncherStore((s) => s.globalSearchQuery);

  const [quickServerAddress, setQuickServerAddress] = useState('');
  const [favoriteServers, setFavoriteServers] = useState<ServerEntry[]>([]);
  const [copiedUuid, setCopiedUuid] = useState(false);
  const [perfMetrics, setPerfMetrics] = useState<PerfComparisonSummary | null>(null);
  const [newsItems, setNewsItems] = useState<NewsArticleItem[]>([]);
  const [detectingRam, setDetectingRam] = useState(false);
  const [ramTip, setRamTip] = useState<string | null>(null);

  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  useEffect(() => {
    if (!runningPid || isHibernating) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    pollRunningTelemetry();
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      pollRunningTelemetry();
    }, 5000);
    return () => clearInterval(timer);
  }, [runningPid, isHibernating, pollRunningTelemetry]);

  useEffect(() => {
    let active = true;
    tauriClient
      .getMinecraftNews(6)
      .then((list) => {
        if (active) setNewsItems(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!selectedInstance) {
      setPerfMetrics(null);
      return;
    }
    tauriClient
      .getInstancePerfMetrics(selectedInstance.id)
      .then((res) => {
        if (active) setPerfMetrics(res);
      })
      .catch(() => {
        if (active) setPerfMetrics(null);
      });
    return () => {
      active = false;
    };
  }, [selectedInstance?.id, runningPid]);

  useEffect(() => {
    let active = true;
    if (!selectedInstance) {
      setFavoriteServers([]);
      return;
    }
    tauriClient
      .listInstanceServers(selectedInstance.id)
      .then((list) => {
        if (active) setFavoriteServers(list);
      })
      .catch(() => {
        if (active) setFavoriteServers([]);
      });
    return () => {
      active = false;
    };
  }, [selectedInstance?.id]);

  const filteredInstances = useMemo(() => {
    const q = globalSearchQuery.trim().toLowerCase();
    if (!q) return instances;
    return instances.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.mc_version.toLowerCase().includes(q) ||
        i.loader.toLowerCase().includes(q),
    );
  }, [instances, globalSearchQuery]);

  const requiredJava = selectedInstance
    ? requiredJavaMajorForMc(selectedInstance.mc_version)
    : 21;

  const matchedJava = useMemo(() => {
    if (selectedInstance?.java_path) {
      const explicit = javaList.find((j) => j.path === selectedInstance.java_path);
      if (explicit) return explicit;
    }
    return (
      javaList.find((j) => j.major_version === requiredJava) ??
      javaList.find((j) => j.major_version >= requiredJava) ??
      null
    );
  }, [javaList, requiredJava, selectedInstance?.java_path]);

  const launchModeInfo = useMemo(() => {
    if (!activeAccount) {
      return {
        label: translate(language, 'topbar.noAccount'),
        subtitle:
          language === 'vi'
            ? 'Đăng nhập tài khoản Microsoft bản quyền để chơi'
            : 'Sign in with a licensed Microsoft account to launch',
        tone: 'warning' as const,
      };
    }
    return {
      label: translate(language, 'dashboard.launchModeOnline'),
      subtitle: `${activeAccount.username} • Microsoft Licensed`,
      tone: 'success' as const,
    };
  }, [activeAccount, language]);

  const handleCopyUuid = () => {
    if (!activeAccount) return;
    navigator.clipboard?.writeText(activeAccount.uuid).catch(() => {});
    setCopiedUuid(true);
    setTimeout(() => setCopiedUuid(false), 1600);
  };

  const handleQuickPlay = (address?: string) => {
    if (!selectedInstance) return;
    const target = (address ?? quickServerAddress).trim();
    if (!target) return;
    launchInstance(selectedInstance.id, {
      mode: 'multiplayer',
      identifier: target,
    });
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
      {/* Left 8 Columns: Hero Launch Banner, Quick Play, Telemetry, Recent Instances, UI Kits */}
      <div className="xl:col-span-8 flex flex-col gap-5 min-w-0">
        {/* Hero Launch Banner */}
        <UiverseCard prismatic elevated padding="lg" className="relative overflow-hidden">
          {selectedInstance ? (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex items-start gap-4 min-w-0">
                  <div
                    className="flex h-16 w-16 shrink-0 items-center justify-center"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: 'var(--ui-border-width) solid var(--ui-border-strong)',
                      borderRadius: 'var(--ui-radius-card)',
                      boxShadow: 'var(--ui-shadow-control)',
                      color: 'var(--ui-accent)',
                    }}
                  >
                    <Layers className="h-7 w-7" />
                  </div>
                  <div className="min-w-0 flex flex-col gap-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="font-mono-tech text-[11px] uppercase tracking-wider font-semibold"
                        style={{ color: 'var(--ui-accent)' }}
                      >
                        {translate(language, 'dashboard.heroTitle')}
                      </span>
                      {runningPid && (
                        <UiverseBadge tone="success" icon={<Radio className="h-3 w-3" />}>
                          PID {runningPid}
                        </UiverseBadge>
                      )}
                    </div>
                    <h1
                      className="font-display text-lg md:text-xl font-bold leading-snug truncate"
                      style={{ color: 'var(--ui-text-primary)' }}
                    >
                      {selectedInstance.name}
                    </h1>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <UiverseBadge tone="neutral">
                        MC {selectedInstance.mc_version}
                      </UiverseBadge>
                      <LoaderBadge
                        loader={selectedInstance.loader}
                        version={selectedInstance.loader_version}
                      />
                      <UiverseBadge
                        tone="secondary"
                        icon={<HardDrive className="h-3 w-3" />}
                      >
                        {selectedInstance.ram_mb} MB ({selectedInstance.jvm_preset})
                      </UiverseBadge>
                      <UiverseBadge
                        tone={matchedJava ? 'success' : 'warning'}
                        icon={<Cpu className="h-3 w-3" />}
                      >
                        {matchedJava
                          ? `Java ${matchedJava.major_version}`
                          : `Java ${requiredJava} Required`}
                      </UiverseBadge>
                    </div>
                  </div>
                </div>

                {/* Quick Instance Selector */}
                <div className="flex items-center gap-2 shrink-0">
                  <UiverseSelect
                    ariaLabel="Select Active Instance"
                    value={selectedInstance.id}
                    onChange={(val) => selectInstance(val)}
                    options={instances.map((inst) => ({
                      value: inst.id,
                      label: `${inst.name} (${inst.mc_version})`,
                    }))}
                    className="min-w-[180px]"
                  />
                </div>
              </div>

              {/* Safe Fallback Warning Banner */}
              {selectedInstance.perf_config?.safe_fallback_pending && (
                <div
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 text-xs"
                  style={{
                    background: 'var(--ui-bg-elevated)',
                    border: '1px solid var(--ui-warning)',
                    borderRadius: 'var(--ui-radius-control)',
                  }}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--ui-warning)' }} />
                    <div>
                      <div className="font-bold" style={{ color: 'var(--ui-warning)' }}>
                        {language === 'vi'
                          ? 'Chế độ An toàn (Safe Fallback) đang chờ cho lần chạy kế tiếp'
                          : 'Safe Fallback Mode armed for next launch'}
                      </div>
                      <div style={{ color: 'var(--ui-text-secondary)' }}>
                        {language === 'vi'
                          ? `Lý do: ${selectedInstance.perf_config.last_fallback_reason || 'JVM / Early Crash'}. Lần mở tiếp theo sẽ tự dùng G1GC chuẩn.`
                          : `Reason: ${selectedInstance.perf_config.last_fallback_reason || 'JVM / Early Crash'}. Next launch will use standard G1GC safely.`}
                      </div>
                    </div>
                  </div>
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    onClick={() => clearSafeFallback(selectedInstance.id)}
                  >
                    {language === 'vi' ? 'Gỡ Safe Mode' : 'Clear Safe Mode'}
                  </TactileButton>
                </div>
              )}

              {/* Smart RAM Slider + Detect Recommended (Lunar-style Clean Home) */}
              <div
                className="ui-panel p-3.5 flex flex-col gap-2.5"
                style={{ borderRadius: 'var(--ui-radius-control)' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
                    <span>
                      {language === 'vi'
                        ? 'RAM cấp phát cho Game'
                        : 'Allocated Game RAM'}
                    </span>
                    <span className="font-mono-tech" style={{ color: 'var(--ui-accent)' }}>
                      {selectedInstance.ram_mb} MB ({(selectedInstance.ram_mb / 1024).toFixed(1)} GB)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <TactileButton
                      variant="secondary"
                      size="sm"
                      loading={detectingRam}
                      icon={<Zap className="h-3.5 w-3.5" />}
                      onClick={async () => {
                        setDetectingRam(true);
                        setRamTip(null);
                        try {
                          const rec = await tauriClient.computeAutoTune(
                            selectedInstance.id,
                            selectedInstance.perf_config?.perf_preset ?? 'Balanced',
                          );
                          await updateInstance({
                            instanceId: selectedInstance.id,
                            ramMb: rec.recommended_ram_mb,
                            jvmPreset: rec.recommended_jvm_preset,
                          });
                          setRamTip(
                            language === 'vi' ? rec.summary_vi : rec.summary_en,
                          );
                        } catch {
                          // ignore
                        } finally {
                          setDetectingRam(false);
                        }
                      }}
                    >
                      {language === 'vi'
                        ? 'Detect Recommended'
                        : 'Detect Recommended'}
                    </TactileButton>
                    <TactileButton
                      variant={
                        settings.hibernation_mode === 'CloseLauncher'
                          ? 'primary'
                          : 'ghost'
                      }
                      size="sm"
                      onClick={() =>
                        updateSettings({
                          hibernation_mode:
                            settings.hibernation_mode === 'CloseLauncher'
                              ? 'MinimizeToTray'
                              : 'CloseLauncher',
                          close_launcher_on_play:
                            settings.hibernation_mode !== 'CloseLauncher',
                        })
                      }
                    >
                      {language === 'vi'
                        ? settings.hibernation_mode === 'CloseLauncher'
                          ? 'Tự ẩn khi chơi: BẬT'
                          : 'Tự ẩn khi chơi: TẮT'
                        : settings.hibernation_mode === 'CloseLauncher'
                          ? 'Auto-Close: ON'
                          : 'Auto-Close: OFF'}
                    </TactileButton>
                    {runningPid && (
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        icon={<Terminal className="h-3.5 w-3.5" />}
                        onClick={() => setActiveTab('console')}
                      >
                        Console
                      </TactileButton>
                    )}
                  </div>
                </div>
                <input
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
                  value={selectedInstance.ram_mb}
                  onChange={(e) =>
                    updateInstance({
                      instanceId: selectedInstance.id,
                      ramMb: Number(e.target.value),
                    })
                  }
                  className="ui-slider w-full"
                />
                {ramTip && (
                  <div className="text-[11px]" style={{ color: 'var(--ui-success)' }}>
                    {ramTip}
                  </div>
                )}
              </div>

              {/* Compact Benchmark Summary & Bottleneck Diagnosis (Before / After) */}
              {perfMetrics?.latest && (
                <div
                  className="flex flex-col gap-2 px-3 py-2.5 text-[11px] font-mono-tech"
                  style={{
                    background: 'var(--ui-bg-elevated)',
                    border: '1px solid var(--ui-border-color)',
                    borderRadius: 'var(--ui-radius-control)',
                    color: 'var(--ui-text-secondary)',
                  }}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--ui-accent)' }}>
                      <Gauge className="h-3.5 w-3.5" />
                      {language === 'vi' ? 'Đo lường gần nhất:' : 'Last Session:'}
                    </span>
                    <span>Prep {perfMetrics.latest.prepare_ms}ms</span>
                    {perfMetrics.latest.time_to_window_ms && (
                      <span>Boot {(perfMetrics.latest.time_to_window_ms / 1000).toFixed(1)}s</span>
                    )}
                    {perfMetrics.latest.game_ram_peak_mb > 0 && (
                      <span>Peak Game {perfMetrics.latest.game_ram_peak_mb} MB</span>
                    )}
                    {typeof perfMetrics.latest.gc_max_pause_ms === 'number' && (
                      <span>
                        GC Max {perfMetrics.latest.gc_max_pause_ms.toFixed(1)}ms
                        {typeof perfMetrics.gc_pause_delta_ms === 'number' &&
                          perfMetrics.gc_pause_delta_ms !== 0 && (
                            <span
                              style={{
                                color:
                                  perfMetrics.gc_pause_delta_ms < 0
                                    ? 'var(--ui-success)'
                                    : 'var(--ui-warning)',
                              }}
                            >
                              {' '}
                              ({perfMetrics.gc_pause_delta_ms > 0 ? '+' : ''}
                              {perfMetrics.gc_pause_delta_ms.toFixed(1)}ms)
                            </span>
                          )}
                      </span>
                    )}
                    {typeof perfMetrics.launcher_ram_saved_mb === 'number' && perfMetrics.launcher_ram_saved_mb > 0 && (
                      <span style={{ color: 'var(--ui-success)' }}>
                        Launcher -{perfMetrics.launcher_ram_saved_mb} MB (Hibernated)
                      </span>
                    )}
                  </div>
                  {perfMetrics.bottleneck_code && perfMetrics.bottleneck_code !== 'insufficient_data' && (
                    <div className="flex items-center gap-2">
                      <UiverseBadge
                        tone={perfMetrics.bottleneck_code === 'healthy' ? 'success' : 'warning'}
                      >
                        {language === 'vi'
                          ? perfMetrics.bottleneck_vi
                          : perfMetrics.bottleneck_en}
                      </UiverseBadge>
                    </div>
                  )}
                </div>
              )}

              {/* Launch Action Row */}
              <div
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4"
                style={{ borderTop: '1px solid var(--ui-border-color)' }}
              >
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <UiverseBadge
                      tone={launchModeInfo.tone}
                      icon={
                        activeAccount?.account_type === 'Microsoft' ? (
                          <Wifi className="h-3 w-3" />
                        ) : activeAccount?.account_type === 'Offline' ? (
                          <WifiOff className="h-3 w-3" />
                        ) : (
                          <Shield className="h-3 w-3" />
                        )
                      }
                    >
                      {launchModeInfo.label}
                    </UiverseBadge>
                  </div>
                  <p
                    className="text-xs font-mono-tech truncate"
                    style={{ color: 'var(--ui-text-secondary)' }}
                  >
                    {language === 'vi' ? 'Thời gian chơi:' : 'Play time:'}{' '}
                    {formatPlayTime(selectedInstance.play_time_seconds)} •{' '}
                    {selectedInstance.resolution_width}x{selectedInstance.resolution_height}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto sm:shrink-0">
                  <TactileButton
                    variant="secondary"
                    size="md"
                    onClick={() => setActiveTab('instances')}
                    icon={<Layers className="h-4 w-4" />}
                  >
                    {language === 'vi' ? 'Chi tiết' : 'Inspect'}
                  </TactileButton>
                  {runningPid ? (
                    <TactileButton
                      variant="danger"
                      size="xl"
                      onClick={() => stopRunningInstance()}
                      icon={<Square className="h-5 w-5 fill-current" />}
                      subtitle={
                        liveMemoryMb > 0
                          ? `PID ${runningPid} • ${liveMemoryMb} MB RAM`
                          : `PID ${runningPid}`
                      }
                      className="flex-1 sm:flex-none sm:min-w-[210px]"
                    >
                      {language === 'vi' ? 'DỪNG GAME' : 'STOP GAME'}
                    </TactileButton>
                  ) : (
                    <TactileButton
                      variant="primary"
                      size="xl"
                      loading={isLaunching}
                      disabled={!activeAccount}
                      onClick={() => launchInstance(selectedInstance.id)}
                      icon={<Play className="h-5 w-5 fill-current" />}
                      subtitle={launchModeInfo.subtitle}
                      className="flex-1 sm:flex-none sm:min-w-[210px]"
                    >
                      {isLaunching
                        ? translate(language, 'dashboard.launching')
                        : translate(language, 'dashboard.playNow')}
                    </TactileButton>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-8 text-center gap-3">
              <Layers className="h-10 w-10" style={{ color: 'var(--ui-text-muted)' }} />
              <div className="font-display text-sm font-bold">
                {translate(language, 'dashboard.noInstanceSelected')}
              </div>
              <TactileButton
                variant="primary"
                onClick={() => setActiveTab('instances')}
                icon={<Plus className="h-4 w-4" />}
              >
                {translate(language, 'dashboard.createFirstInstance')}
              </TactileButton>
            </div>
          )}
        </UiverseCard>

        {/* Quick Play Server Bar */}
        <UiverseCard padding="md" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gamepad2 className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2
                className="font-display text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {translate(language, 'dashboard.quickPlayTitle')}
              </h2>
            </div>
            <span
              className="font-mono-tech text-[11px]"
              style={{ color: 'var(--ui-text-muted)' }}
            >
              --quickPlayMultiplayer
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="dashboard-quick-server-address"
              name="quickServerAddress"
              type="text"
              aria-label={translate(language, 'dashboard.quickPlayPlaceholder')}
              value={quickServerAddress}
              onChange={(e) => setQuickServerAddress(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleQuickPlay();
              }}
              placeholder={translate(language, 'dashboard.quickPlayPlaceholder')}
              className="ui-input flex-1 text-sm"
            />
            <TactileButton
              variant="primary"
              size="md"
              disabled={!selectedInstance || !quickServerAddress.trim() || !activeAccount}
              onClick={() => handleQuickPlay()}
              icon={<Play className="h-4 w-4" />}
            >
              {translate(language, 'dashboard.quickPlayConnect')}
            </TactileButton>
          </div>

          {/* Partner / Featured Servers (Lunar-style Quick Join) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-2">
            {CURATED_SERVERS.slice(0, 3).map((srv) => (
              <button
                key={srv.id}
                type="button"
                disabled={!selectedInstance || !activeAccount}
                onClick={() => handleQuickPlay(srv.address)}
                className="ui-panel p-2.5 flex items-center justify-between gap-2 text-left transition-all hover:brightness-110 disabled:opacity-50"
                style={{ borderRadius: 'var(--ui-radius-control)' }}
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{srv.name}</div>
                  <div
                    className="font-mono-tech text-[10px] truncate"
                    style={{ color: 'var(--ui-accent)' }}
                  >
                    {srv.address}
                  </div>
                </div>
                <Play className="h-3.5 w-3.5 shrink-0 fill-current" style={{ color: 'var(--ui-accent)' }} />
              </button>
            ))}
          </div>

          {favoriteServers.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {favoriteServers.map((srv) => (
                <button
                  key={srv.address}
                  type="button"
                  disabled={!selectedInstance || !activeAccount}
                  onClick={() => handleQuickPlay(srv.address)}
                  className="ui-pill-surface inline-flex items-center gap-2 px-3 py-1.5 text-xs transition-transform hover:scale-[1.02] disabled:opacity-50"
                >
                  <span
                    className="h-2 w-2 rounded-full shrink-0"
                    style={{
                      background: srv.online ? 'var(--ui-success)' : 'var(--ui-danger)',
                    }}
                  />
                  <span className="font-semibold">{srv.name}</span>
                  <span
                    className="font-mono-tech text-[11px]"
                    style={{ color: 'var(--ui-text-muted)' }}
                  >
                    {srv.address}
                  </span>
                  {srv.latency_ms !== undefined && srv.latency_ms !== null && (
                    <span
                      className="font-mono-tech text-[10px]"
                      style={{ color: 'var(--ui-accent)' }}
                    >
                      {srv.latency_ms}ms
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </UiverseCard>

        {/* Official Minecraft News Feed (Lunar-style) */}
        {newsItems.length > 0 && (
          <UiverseCard padding="md" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Newspaper className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                  {language === 'vi'
                    ? 'Tin tức Minecraft Chính thức'
                    : 'Official Minecraft News'}
                </h2>
              </div>
              <UiverseBadge tone="accent">Mojang Feed</UiverseBadge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {newsItems.map((article) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => {
                    if (article.read_more_url) {
                      tauriClient.openExternalUrl(article.read_more_url);
                    }
                  }}
                  className="ui-panel overflow-hidden flex flex-col text-left transition-transform hover:scale-[1.015] cursor-pointer"
                  style={{ borderRadius: 'var(--ui-radius-control)' }}
                >
                  {article.image_url && (
                    <img
                      src={article.image_url}
                      alt={article.title}
                      className="h-28 w-full object-cover"
                      loading="lazy"
                    />
                  )}
                  <div className="p-3 flex flex-col gap-1.5 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <UiverseBadge tone="neutral">{article.category}</UiverseBadge>
                      <span
                        className="font-mono-tech text-[10px]"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {article.date.slice(0, 10)}
                      </span>
                    </div>
                    <div className="text-xs font-bold line-clamp-2">
                      {article.title}
                    </div>
                    <p
                      className="text-[11px] line-clamp-2 mt-auto"
                      style={{ color: 'var(--ui-text-secondary)' }}
                    >
                      {article.text}
                    </p>
                    {article.read_more_url && (
                      <span
                        className="inline-flex items-center gap-1 text-[10px] font-mono-tech pt-1"
                        style={{ color: 'var(--ui-accent)' }}
                      >
                        <span>{language === 'vi' ? 'Đọc thêm' : 'Read more'}</span>
                        <ExternalLink className="h-3 w-3" />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </UiverseCard>
        )}

        {/* System Telemetry Gauges */}
        <UiverseCard padding="md" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2
                className="font-display text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {translate(language, 'dashboard.telemetryTitle')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="text-xs font-mono-tech inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ui-accent)' }}
            >
              <span>{language === 'vi' ? 'Cấu hình' : 'Configure'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div
              className="ui-panel p-3 flex flex-col gap-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <PrecisionGauge
                label={translate(language, 'dashboard.ramAllocated')}
                value={selectedInstance?.ram_mb ?? settings.default_ram_mb}
                max={16384}
                unit="MB"
                tone="accent"
              />
              <span
                className="font-mono-tech text-[11px]"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                Preset: {selectedInstance?.jvm_preset ?? settings.default_jvm_preset}
              </span>
            </div>

            <div
              className="ui-panel p-3 flex flex-col gap-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <PrecisionGauge
                label={translate(language, 'dashboard.javaRuntime')}
                value={matchedJava ? 100 : 30}
                max={100}
                displayValue={
                  matchedJava
                    ? `JDK ${matchedJava.major_version} (${matchedJava.version})`
                    : `Need Java ${requiredJava}`
                }
                tone={matchedJava ? 'success' : 'warning'}
              />
              <span
                className="font-mono-tech text-[11px]"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {javaList.length}{' '}
                {language === 'vi' ? 'phiên bản đã phát hiện' : 'runtimes detected'}
              </span>
            </div>

            <div
              className="ui-panel p-3 flex flex-col gap-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <PrecisionGauge
                label={language === 'vi' ? 'Trạng thái Xác thực' : 'Auth Status'}
                value={activeAccount ? 100 : 0}
                max={100}
                displayValue={activeAccount ? 'Microsoft OK' : 'Not Signed In'}
                tone={activeAccount ? 'accent' : 'secondary'}
              />
              <span
                className="font-mono-tech text-[11px] flex items-center gap-1"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                <Server className="h-3 w-3" />
                {language === 'vi' ? 'Tài khoản bản quyền Mojang/XSTS' : 'Licensed Microsoft / XSTS'}
              </span>
            </div>
          </div>
        </UiverseCard>

        {/* Recent Instances Grid */}
        <UiverseCard padding="md" className="flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2
                className="font-display text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {translate(language, 'dashboard.recentInstances')}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('instances')}
              className="text-xs font-mono-tech inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ui-accent)' }}
            >
              <span>{language === 'vi' ? 'Tất cả Instances' : 'Manage All'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {filteredInstances.slice(0, 6).map((inst) => {
              const isSelected = inst.id === selectedInstance?.id;
              return (
                <div
                  key={inst.id}
                  className="ui-panel p-3.5 flex flex-col justify-between gap-3 transition-all hover:brightness-105"
                  style={{
                    borderRadius: 'var(--ui-radius-control)',
                    borderColor: isSelected
                      ? 'var(--ui-accent)'
                      : 'var(--ui-border-color)',
                    boxShadow: isSelected ? 'var(--ui-glow-accent)' : 'none',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => selectInstance(inst.id)}
                    className="flex flex-col gap-1.5 min-w-0 w-full text-left cursor-pointer focus-visible:outline-none"
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="font-semibold text-sm truncate">
                        {inst.name}
                      </span>
                      {isSelected && (
                        <UiverseBadge tone="accent" className="text-[10px]">
                          {language === 'vi' ? 'Chọn' : 'Active'}
                        </UiverseBadge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <UiverseBadge tone="neutral">{inst.mc_version}</UiverseBadge>
                      <LoaderBadge loader={inst.loader} />
                    </div>
                  </button>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                    <span
                      className="font-mono-tech text-[11px] truncate"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {inst.ram_mb} MB • {formatPlayTime(inst.play_time_seconds)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        selectInstance(inst.id);
                        launchInstance(inst.id);
                      }}
                      disabled={!activeAccount}
                      className="ui-btn ui-btn-primary h-8 w-8 p-0 text-[11px] shrink-0"
                      aria-label={`Play ${inst.name}`}
                    >
                      <Play className="h-3 w-3 fill-current" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </UiverseCard>
      </div>

      {/* Right 4 Columns: 3D Character Card & Quick Account Switcher */}
      <div className="xl:col-span-4 flex flex-col gap-5 min-w-0">
        <UiverseCard prismatic padding="md" className="flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2
                className="font-display text-xs font-bold uppercase tracking-wide"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeAccount ? activeAccount.username : translate(language, 'topbar.noAccount')}
              </h2>
            </div>
            {activeAccount && (
              <UiverseBadge
                tone={
                  activeAccount.account_type === 'Microsoft'
                    ? 'success'
                    : activeAccount.account_type === 'Offline'
                      ? 'warning'
                      : 'accent'
                }
              >
                {activeAccount.account_type}
              </UiverseBadge>
            )}
          </div>

          {/* 3D Skin Stage */}
          <div
            className="flex flex-col items-center justify-center py-3 relative overflow-hidden"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: 'var(--ui-border-width) solid var(--ui-border-color)',
              borderRadius: 'var(--ui-radius-card)',
            }}
          >
            <SkinViewer3D
              skinUrl={activeAccount?.skin_url ?? undefined}
              capeUrl={activeAccount?.cape_url ?? undefined}
              variant={activeAccount?.skin_variant ?? 'Classic'}
              width={230}
              height={290}
              animation="idle"
              autoRotate
            />
          </div>

          {/* Account UUID & Skin Server Status */}
          {activeAccount && (
            <div
              className="ui-panel p-3 flex flex-col gap-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="font-mono-tech text-[10px] uppercase"
                  style={{ color: 'var(--ui-text-muted)' }}
                >
                  UUID ({activeAccount.skin_variant})
                </span>
                <button
                  type="button"
                  onClick={handleCopyUuid}
                  className="inline-flex items-center gap-1 font-mono-tech text-[10px] hover:underline"
                  style={{ color: 'var(--ui-accent)' }}
                >
                  {copiedUuid ? (
                    <>
                      <Check className="h-3 w-3" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <div
                className="font-mono-tech text-[11px] truncate select-all"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {activeAccount.uuid}
              </div>
            </div>
          )}

          {/* Quick Account Switcher */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span
                className="font-display text-[11px] font-bold uppercase"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {translate(language, 'dashboard.switchAccount')}
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="text-xs font-mono-tech inline-flex items-center gap-1 hover:underline"
                style={{ color: 'var(--ui-accent)' }}
              >
                <span>{language === 'vi' ? 'Quản lý Skin' : 'Skin Studio'}</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-0.5">
              {accounts.map((acc) => {
                const isSelected = acc.id === activeAccount?.id;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => setActiveAccount(acc.id)}
                    className="ui-panel flex items-center justify-between gap-2 px-3 py-2 text-left transition-all hover:brightness-105"
                    style={{
                      borderRadius: 'var(--ui-radius-control)',
                      borderColor: isSelected
                        ? 'var(--ui-accent)'
                        : 'var(--ui-border-color)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className="flex h-7 w-7 shrink-0 items-center justify-center font-display text-[10px] font-bold uppercase"
                        style={{
                          background: isSelected
                            ? 'var(--ui-accent)'
                            : 'var(--ui-bg-surface)',
                          color: isSelected
                            ? 'var(--ui-accent-contrast)'
                            : 'var(--ui-text-primary)',
                          borderRadius: 'var(--ui-radius-control)',
                          border: '1px solid var(--ui-border-color)',
                        }}
                      >
                        {acc.username.slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">
                          {acc.username}
                        </div>
                        <div
                          className="font-mono-tech text-[10px] truncate"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          {acc.account_type}
                        </div>
                      </div>
                    </div>
                    {isSelected && (
                      <UserCheck
                        className="h-4 w-4 shrink-0"
                        style={{ color: 'var(--ui-accent)' }}
                      />
                    )}
                  </button>
                );
              })}

              {accounts.length === 0 && (
                <TactileButton
                  variant="secondary"
                  size="sm"
                  fullWidth
                  onClick={() => setActiveTab('accounts')}
                  icon={<Plus className="h-3.5 w-3.5" />}
                >
                  {language === 'vi' ? 'Thêm tài khoản ngay' : 'Add Account'}
                </TactileButton>
              )}
            </div>
          </div>
        </UiverseCard>
      </div>
    </div>
  );
};
