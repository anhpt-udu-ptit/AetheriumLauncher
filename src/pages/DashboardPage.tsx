import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FolderOpen,
  HardDrive,
  Play,
  Plus,
  Server,
  Settings,
  Square,
  Terminal,
  Zap,
} from 'lucide-react';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  GlobalServerItem,
  ModLoaderType,
  NewsArticleItem,
} from '../types';
import { TactileButton } from '../components/common/UiverseComponents';
import { PlayerHeadAvatar } from '../components/layout/WindowTitlebar';

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

const LOADER_ACCENT: Record<ModLoaderType, { color: string; bg: string; short: string }> = {
  Fabric: { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)', short: 'F' },
  Quilt: { color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)', short: 'Q' },
  Forge: { color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)', short: 'Fg' },
  NeoForge: { color: '#FB7185', bg: 'rgba(251, 113, 133, 0.14)', short: 'NF' },
  Vanilla: { color: '#22C55E', bg: 'rgba(34, 197, 94, 0.14)', short: 'V' },
};

export interface DashboardPageProps {
  onOpenCreateModal?: () => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  onOpenCreateModal,
}) => {
  const language = useLauncherStore((s) => s.language);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const stopRunningInstance = useLauncherStore((s) => s.stopRunningInstance);
  const pollRunningTelemetry = useLauncherStore((s) => s.pollRunningTelemetry);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const runningPid = useLauncherStore((s) => s.runningPid);
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const hardwareProfile = useLauncherStore((s) => s.hardwareProfile);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);

  const [newsItems, setNewsItems] = useState<NewsArticleItem[]>([]);
  const [quickServers, setQuickServers] = useState<GlobalServerItem[]>([]);
  const [quickIpOpen, setQuickIpOpen] = useState(false);
  const [quickIp, setQuickIp] = useState('');
  const [ramOpen, setRamOpen] = useState(false);
  const [detectingRam, setDetectingRam] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  const switcherRef = useRef<HTMLDivElement | null>(null);
  const ramRef = useRef<HTMLDivElement | null>(null);
  const ipRef = useRef<HTMLDivElement | null>(null);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;
  const selectedInstance =
    instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null;

  useEffect(() => {
    tauriClient
      .getMinecraftNews(6)
      .then(setNewsItems)
      .catch(() => {});
    tauriClient
      .searchGlobalServers({ sort: 'popular', pageSize: 6 })
      .then((res) => setQuickServers(res.servers.slice(0, 6)))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!runningPid) return;
    pollRunningTelemetry();
    const id = setInterval(pollRunningTelemetry, 3000);
    return () => clearInterval(id);
  }, [runningPid, pollRunningTelemetry]);

  useEffect(() => {
    if (!switcherOpen && !ramOpen && !quickIpOpen) return;
    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (switcherRef.current && !switcherRef.current.contains(t)) setSwitcherOpen(false);
      if (ramRef.current && !ramRef.current.contains(t)) setRamOpen(false);
      if (ipRef.current && !ipRef.current.contains(t)) setQuickIpOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setRamOpen(false);
        setQuickIpOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [switcherOpen, ramOpen, quickIpOpen]);

  const maxRamMb = useMemo(() => {
    const sysMb = hardwareProfile?.total_ram_mb;
    if (sysMb && sysMb > 4096) {
      return Math.min(24576, Math.max(8192, Math.floor(sysMb / 512) * 512));
    }
    return 16384;
  }, [hardwareProfile?.total_ram_mb]);

  const ramValueMb = selectedInstance?.ram_mb ?? settings.default_ram_mb;
  const autoCloseEnabled = settings.hibernation_mode === 'CloseLauncher';
  const heroArtUrl = newsItems[0]?.image_url ?? null;

  const handleQuickJoin = (addr: string) => {
    if (!selectedInstance || !activeAccount || !addr.trim()) return;
    launchInstance(selectedInstance.id, {
      mode: 'multiplayer',
      identifier: addr.trim(),
    });
  };

  const handleDetectRam = async () => {
    if (!selectedInstance) return;
    setDetectingRam(true);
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
    } catch {
      // ignore
    } finally {
      setDetectingRam(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] flex flex-col gap-6">
      {/* SINGLE CLEAN TOP ROW: Greeting + Real-Logo Quick-Join + RAM Pill */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {activeAccount ? (
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className="inline-flex items-center gap-2.5 rounded-xl px-2 py-1 transition-colors hover:bg-[var(--ui-bg-hover)]"
            >
              <PlayerHeadAvatar username={activeAccount.username} size={24} />
              <span
                className="font-display text-lg font-bold truncate max-w-[200px]"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeAccount.username}
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('accounts')}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                background: 'rgba(245, 158, 11, 0.14)',
                color: 'var(--ui-warning)',
              }}
            >
              <span>{language === 'vi' ? 'Đăng nhập Microsoft' : 'Sign in'}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Right: Quick-Join Real Server Logos + Compact RAM Pill */}
        <div className="flex items-center gap-2">
          {quickServers.length > 0 && (
            <div
              className="hidden sm:flex items-center gap-1 rounded-xl p-1"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              {quickServers.map((srv) => (
                <button
                  key={srv.id}
                  type="button"
                  disabled={!selectedInstance || !activeAccount}
                  onClick={() => handleQuickJoin(srv.address)}
                  title={`${srv.name} — ${srv.address}`}
                  className="flex h-8 w-8 items-center justify-center rounded-lg overflow-hidden transition-transform hover:scale-110 disabled:opacity-40"
                  style={{ background: 'var(--ui-bg-elevated)' }}
                >
                  {srv.logo_url ? (
                    <img
                      src={srv.logo_url}
                      alt={srv.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Server className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-muted)' }} />
                  )}
                </button>
              ))}

              <div ref={ipRef} className="relative">
                <button
                  type="button"
                  onClick={() => setQuickIpOpen((v) => !v)}
                  title="Join IP"
                  className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-muted)' }}
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                {quickIpOpen && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleQuickJoin(quickIp);
                      setQuickIpOpen(false);
                    }}
                    className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-64 gap-1.5 rounded-xl p-2 shadow-2xl"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: '1px solid var(--ui-border-strong)',
                    }}
                  >
                    <input
                      type="text"
                      autoFocus
                      value={quickIp}
                      onChange={(e) => setQuickIp(e.target.value)}
                      placeholder="play.hypixel.net"
                      className="ui-input text-xs min-h-[34px] py-1 flex-1"
                    />
                    <TactileButton variant="play" size="sm" type="submit" disabled={!selectedInstance || !activeAccount}>
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </TactileButton>
                  </form>
                )}
              </div>
            </div>
          )}

          {/* Compact RAM Pill */}
          <div ref={ramRef} className="relative">
            <button
              type="button"
              onClick={() => setRamOpen((v) => !v)}
              className="flex h-10 items-center gap-2 rounded-xl px-3 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-color)',
                color: 'var(--ui-text-primary)',
              }}
            >
              <HardDrive className="h-3.5 w-3.5" style={{ color: 'var(--ui-success)' }} />
              <span className="font-mono-tech tabular-nums">{(ramValueMb / 1024).toFixed(1)} GB</span>
            </button>

            {ramOpen && (
              <div
                className="absolute right-0 top-[calc(100%+8px)] z-50 w-72 rounded-xl p-4 shadow-2xl flex flex-col gap-3"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-strong)',
                }}
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span style={{ color: 'var(--ui-text-secondary)' }}>RAM</span>
                  <span className="font-mono-tech" style={{ color: 'var(--ui-text-primary)' }}>
                    {(ramValueMb / 1024).toFixed(1)} / {(maxRamMb / 1024).toFixed(0)} GB
                  </span>
                </div>
                <input
                  type="range"
                  min={1024}
                  max={maxRamMb}
                  step={512}
                  value={ramValueMb}
                  disabled={!selectedInstance}
                  onChange={(e) => {
                    if (!selectedInstance) return;
                    updateInstance({
                      instanceId: selectedInstance.id,
                      ramMb: Number(e.target.value),
                    });
                  }}
                  className="ui-slider w-full"
                />
                <div className="flex items-center justify-between gap-2">
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    loading={detectingRam}
                    disabled={!selectedInstance}
                    icon={<Zap className="h-3.5 w-3.5" />}
                    onClick={handleDetectRam}
                  >
                    Detect
                  </TactileButton>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        hibernation_mode: autoCloseEnabled ? 'MinimizeToTray' : 'CloseLauncher',
                        close_launcher_on_play: !autoCloseEnabled,
                      })
                    }
                    className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold"
                    style={{
                      background: autoCloseEnabled ? 'var(--ui-install-bg)' : 'var(--ui-bg-elevated)',
                      color: autoCloseEnabled ? 'var(--ui-install-text)' : 'var(--ui-text-secondary)',
                    }}
                  >
                    {autoCloseEnabled
                      ? language === 'vi'
                        ? 'Tự ẩn: BẬT'
                        : 'Auto-Hide: ON'
                      : language === 'vi'
                        ? 'Tự ẩn: TẮT'
                        : 'Auto-Hide: OFF'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* FULL-WIDTH CINEMATIC HERO */}
      <section
        className="relative overflow-hidden rounded-2xl min-h-[370px] flex flex-col items-center justify-center p-6"
        style={{
          background: 'linear-gradient(135deg, #06080E 0%, #0C121D 50%, #071915 100%)',
          border: '1px solid var(--ui-border-strong)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.4)',
        }}
      >
        {heroArtUrl ? (
          <img
            src={heroArtUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35 scale-105 blur-[2px]"
          />
        ) : null}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 52%, rgba(16,185,129,0.22) 0%, rgba(6,8,14,0.72) 55%, rgba(6,8,14,0.92) 100%)',
          }}
        />

        {/* CENTERPIECE EMERALD SPLIT LAUNCH BUTTON */}
        <div className="relative z-20 flex flex-col items-center">
          {selectedInstance ? (
            <div ref={switcherRef} className="relative flex items-stretch shadow-2xl rounded-xl">
              {runningPid ? (
                <button
                  type="button"
                  onClick={() => stopRunningInstance()}
                  className="ui-btn ui-btn-danger h-[76px] min-w-[280px] sm:min-w-[330px] flex-col justify-center gap-0.5 rounded-l-xl rounded-r-none px-8"
                >
                  <span className="flex items-center gap-2 font-display text-xl font-extrabold tracking-wide">
                    <Square className="h-4 w-4 fill-current" />
                    {language === 'vi' ? 'DỪNG GAME' : 'STOP GAME'}
                  </span>
                  <span className="text-xs font-medium text-white/85 truncate max-w-[260px]">
                    {selectedInstance.name}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isLaunching}
                  onClick={() => {
                    if (!activeAccount) {
                      setActiveTab('accounts');
                      return;
                    }
                    launchInstance(selectedInstance.id);
                  }}
                  className="ui-btn ui-btn-play h-[76px] min-w-[280px] sm:min-w-[330px] flex-col justify-center gap-0.5 rounded-l-xl rounded-r-none px-8"
                >
                  <span className="flex items-center gap-2.5 font-display text-xl font-extrabold tracking-wide">
                    <Play className="h-5 w-5 fill-current" />
                    {isLaunching
                      ? language === 'vi'
                        ? 'ĐANG MỞ...'
                        : 'LAUNCHING...'
                      : language === 'vi'
                        ? 'KHỞI CHẠY'
                        : 'LAUNCH'}
                  </span>
                  <span className="text-xs font-medium text-white/90 truncate max-w-[260px]">
                    {selectedInstance.name} • {selectedInstance.mc_version} {selectedInstance.loader}
                  </span>
                </button>
              )}

              <button
                type="button"
                aria-label="Switch instance"
                onClick={() => setSwitcherOpen((v) => !v)}
                className={`flex h-[76px] w-12 items-center justify-center rounded-r-xl border-l border-white/20 text-white ${
                  runningPid ? 'ui-btn-danger rounded-l-none' : 'ui-btn-play rounded-l-none'
                }`}
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${switcherOpen ? 'rotate-180' : ''}`} />
              </button>

              {switcherOpen && (
                <div
                  className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-xl p-1.5 shadow-2xl max-h-64 overflow-y-auto"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: '1px solid var(--ui-border-strong)',
                  }}
                >
                  {instances.map((inst) => {
                    const isCur = inst.id === selectedInstance.id;
                    const lm = LOADER_ACCENT[inst.loader] ?? LOADER_ACCENT.Vanilla;
                    return (
                      <button
                        key={inst.id}
                        type="button"
                        onClick={() => {
                          selectInstance(inst.id);
                          setSwitcherOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-[var(--ui-bg-hover)]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[10px] font-bold"
                            style={{ background: lm.bg, color: lm.color }}
                          >
                            {lm.short}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                              {inst.name}
                            </div>
                            <div className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                              {inst.mc_version} • {inst.loader}
                            </div>
                          </div>
                        </div>
                        {isCur && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-success)' }} />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onOpenCreateModal?.();
                    }}
                    className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold hover:bg-[var(--ui-bg-hover)]"
                    style={{ color: 'var(--ui-accent)', borderTop: '1px solid var(--ui-border-color)' }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{language === 'vi' ? 'Tạo mới' : 'New Profile'}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenCreateModal?.()}
              className="ui-btn ui-btn-play h-[68px] min-w-[280px] rounded-xl px-8 flex items-center gap-2.5 font-display text-lg font-extrabold tracking-wide shadow-2xl"
            >
              <Plus className="h-5 w-5" />
              <span>{language === 'vi' ? 'TẠO HỒ SƠ MỚI' : 'CREATE PROFILE'}</span>
            </button>
          )}
        </div>

        {/* Minimal Bottom-Right Circular Glass Icons */}
        {selectedInstance && (
          <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
            {runningPid && (
              <button
                type="button"
                onClick={() => setActiveTab('console')}
                title="Console"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
              >
                <Terminal className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => tauriClient.openInstanceFolder(selectedInstance.id).catch(() => {})}
              title={language === 'vi' ? 'Mở thư mục' : 'Open Folder'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
            >
              <FolderOpen className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('instances')}
              title={language === 'vi' ? 'Tùy chỉnh' : 'Configure'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>
          </div>
        )}
      </section>

      {/* COMPACT 1-ROW PROFILES STRIP */}
      {instances.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
              {language === 'vi' ? 'Hồ sơ' : 'Profiles'}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('instances')}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              <span>{language === 'vi' ? 'Tất cả' : 'All'}</span>
              <ArrowRight className="h-3 w-3" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {instances.slice(0, 4).map((inst) => {
              const isSel = inst.id === selectedInstance?.id;
              const lm = LOADER_ACCENT[inst.loader] ?? LOADER_ACCENT.Vanilla;
              return (
                <div
                  key={inst.id}
                  className="group flex items-center justify-between gap-2.5 rounded-xl p-3 transition-all hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: `1px solid ${isSel ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => selectInstance(inst.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
                      style={{ background: lm.bg, color: lm.color }}
                    >
                      {lm.short}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                        {inst.name}
                      </div>
                      <div className="text-[11px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
                        {inst.mc_version} • {formatPlayTime(inst.play_time_seconds)}
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={!activeAccount}
                    onClick={() => {
                      selectInstance(inst.id);
                      launchInstance(inst.id);
                    }}
                    aria-label={`Play ${inst.name}`}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all hover:brightness-110 disabled:opacity-35"
                    style={{
                      background: 'var(--ui-install-bg)',
                      color: 'var(--ui-install-text)',
                    }}
                  >
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* PURE 3-COLUMN 16:9 FULL-BLEED NEWS GRID */}
      {newsItems.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
            {language === 'vi' ? 'Tin mới' : 'News'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {newsItems.map((article) => (
              <button
                key={article.id}
                type="button"
                onClick={() => {
                  if (article.read_more_url) {
                    tauriClient.openExternalUrl(article.read_more_url);
                  }
                }}
                className="group relative aspect-[16/9] w-full overflow-hidden rounded-xl text-left cursor-pointer"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                {article.image_url && (
                  <img
                    src={article.image_url}
                    alt={article.title}
                    className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    loading="lazy"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/25 to-transparent" />
                <span className="absolute top-3 left-3 h-2.5 w-2.5 rounded-full bg-emerald-400 shadow" />
                <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-3.5">
                  <h3 className="text-sm font-bold leading-snug text-white line-clamp-2 drop-shadow">
                    {article.title}
                  </h3>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg transition-transform duration-200 group-hover:translate-x-0.5">
                    <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
