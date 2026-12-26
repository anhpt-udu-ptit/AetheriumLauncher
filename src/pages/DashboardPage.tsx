import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Film,
  Flame,
  FolderOpen,
  KeyRound,
  Play,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings,
  Square,
  Terminal,
  Trash2,
  Trophy,
} from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  GlobalServerItem,
  ModLoaderType,
  PlayActivitySummary,
  PlayerServerStatsReport,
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
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const stopRunningInstance = useLauncherStore((s) => s.stopRunningInstance);
  const pollRunningTelemetry = useLauncherStore((s) => s.pollRunningTelemetry);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const isHibernating = useLauncherStore((s) => s.isHibernating);
  const runningPid = useLauncherStore((s) => s.runningPid);
  const settings = useLauncherStore((s) => s.settings);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);

  const [quickServers, setQuickServers] = useState<GlobalServerItem[]>([]);
  const [quickIpOpen, setQuickIpOpen] = useState(false);
  const [quickIp, setQuickIp] = useState('');
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [pickingBg, setPickingBg] = useState(false);
  const [browserBgPreview, setBrowserBgPreview] = useState<{ url: string; kind: 'video' | 'image' } | null>(null);

  const [activity, setActivity] = useState<PlayActivitySummary | null>(null);
  const [statsQuery, setStatsQuery] = useState('');
  const [statsReport, setStatsReport] = useState<PlayerServerStatsReport | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const switcherRef = useRef<HTMLDivElement | null>(null);
  const ipRef = useRef<HTMLDivElement | null>(null);
  const browserFileRef = useRef<HTMLInputElement | null>(null);

  const vi = language === 'vi';
  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;
  const selectedInstance =
    instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null;

  useEffect(() => {
    tauriClient
      .searchGlobalServers({ sort: 'popular', pageSize: 6 })
      .then((res) => setQuickServers(res.servers.slice(0, 6)))
      .catch(() => {});
  }, []);

  const refreshActivity = useCallback(() => {
    tauriClient
      .getPlayerActivity()
      .then(setActivity)
      .catch(() => {});
  }, []);

  useEffect(() => {
    refreshActivity();
  }, [refreshActivity, instances.length, settings.total_sessions, runningPid]);

  const fetchStatsFor = useCallback(
    async (username: string, uuid?: string | null) => {
      const clean = username.trim();
      if (!clean) return;
      setLoadingStats(true);
      try {
        const report = await tauriClient.getPlayerServerStats(clean, uuid);
        setStatsReport(report);
      } catch {
        // leave previous report intact on transient errors
      } finally {
        setLoadingStats(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeAccount?.username) {
      setStatsQuery(activeAccount.username);
      fetchStatsFor(activeAccount.username, activeAccount.uuid);
    }
  }, [activeAccount?.id, activeAccount?.username, activeAccount?.uuid, fetchStatsFor]);

  useEffect(() => {
    if (!runningPid) return;
    pollRunningTelemetry();
    const id = setInterval(pollRunningTelemetry, 3000);
    return () => clearInterval(id);
  }, [runningPid, pollRunningTelemetry]);

  useEffect(() => {
    if (!switcherOpen && !quickIpOpen) return;
    const onOutside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (switcherRef.current && !switcherRef.current.contains(t)) setSwitcherOpen(false);
      if (ipRef.current && !ipRef.current.contains(t)) setQuickIpOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setQuickIpOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [switcherOpen, quickIpOpen]);

  const heroBgUrl = browserBgPreview?.url ?? tauriClient.resolveMediaSrc(settings.hero_background_path);
  const heroBgKind = browserBgPreview?.kind ?? (settings.hero_background_kind === 'image' ? 'image' : 'video');
  const hasCustomBg = Boolean(heroBgUrl);

  const handlePickHeroBackground = async () => {
    if (!isTauriRuntime()) {
      browserFileRef.current?.click();
      return;
    }
    setPickingBg(true);
    try {
      const updated = await tauriClient.pickHeroBackground();
      if (updated) {
        useLauncherStore.setState({ settings: updated });
      }
    } catch {
      // ignore cancelled dialog
    } finally {
      setPickingBg(false);
    }
  };

  const handleBrowserBgFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (browserBgPreview?.url) URL.revokeObjectURL(browserBgPreview.url);
    const kind: 'video' | 'image' = file.type.startsWith('video/') ? 'video' : 'image';
    setBrowserBgPreview({ url: URL.createObjectURL(file), kind });
  };

  const handleClearHeroBackground = async () => {
    if (browserBgPreview?.url) {
      URL.revokeObjectURL(browserBgPreview.url);
      setBrowserBgPreview(null);
    }
    if (isTauriRuntime()) {
      try {
        const updated = await tauriClient.clearHeroBackground();
        useLauncherStore.setState({ settings: updated });
      } catch {
        // ignore
      }
    }
  };

  const handleQuickJoin = (addr: string) => {
    if (!selectedInstance || !activeAccount || !addr.trim()) return;
    launchInstance(selectedInstance.id, {
      mode: 'multiplayer',
      identifier: addr.trim(),
    });
  };

  const topPlayedInstances = useMemo(() => {
    return [...instances]
      .sort((a, b) => (b.play_time_seconds ?? 0) - (a.play_time_seconds ?? 0))
      .slice(0, 4);
  }, [instances]);

  const maxInstancePlaytime = Math.max(
    1,
    topPlayedInstances[0]?.play_time_seconds ?? 0,
  );

  return (
    <div className="mx-auto max-w-[1440px] flex flex-col gap-6">
      {/* Hidden browser preview file picker fallback */}
      <input
        ref={browserFileRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp"
        onChange={handleBrowserBgFile}
        className="hidden"
      />

      {/* CLEAN TOP ROW: Active Player + Streak Pill | Quick-Join Real Server Logos */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {activeAccount && (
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
          )}

          {activity && (
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold tabular-nums"
              style={{
                background:
                  activity.current_streak > 0
                    ? 'rgba(245, 158, 11, 0.14)'
                    : 'var(--ui-bg-surface)',
                color:
                  activity.current_streak > 0
                    ? '#FBBF24'
                    : 'var(--ui-text-muted)',
                border: `1px solid ${
                  activity.current_streak > 0
                    ? 'rgba(245, 158, 11, 0.3)'
                    : 'var(--ui-border-color)'
                }`,
              }}
              title={
                vi
                  ? `Chuỗi ngày chơi hiện tại (Kỷ lục: ${activity.longest_streak} ngày)`
                  : `Current play streak (Best: ${activity.longest_streak} days)`
              }
            >
              <Flame className="h-3.5 w-3.5" />
              <span>
                {activity.current_streak} {vi ? 'ngày' : 'd'}
              </span>
            </span>
          )}
        </div>

        {/* Right: Quick-Join Real Server Logos only (RAM pill removed per request) */}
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
      </div>

      {/* FULL-WIDTH CINEMATIC HERO (Supports custom Video / Image background, auto-paused in hibernation) */}
      <section
        className="relative overflow-hidden rounded-2xl min-h-[410px] flex flex-col items-center justify-center p-6"
        style={{
          background:
            'linear-gradient(145deg, #07090F 0%, #0B121E 48%, #071A16 100%)',
          border: '1px solid var(--ui-border-strong)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.4)',
        }}
      >
        {hasCustomBg && !isHibernating ? (
          heroBgKind === 'video' ? (
            <video
              key={heroBgUrl}
              src={heroBgUrl!}
              autoPlay
              loop
              muted
              playsInline
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          ) : (
            <img
              src={heroBgUrl!}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />
          )
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)',
              backgroundSize: '36px 36px',
              maskImage:
                'radial-gradient(ellipse 75% 70% at 50% 50%, black 20%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 75% 70% at 50% 50%, black 20%, transparent 100%)',
            }}
          />
        )}

        {/* Scrim gradient keeps Emerald Play CTA crisp over bright videos/images */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: hasCustomBg
              ? 'radial-gradient(circle at 50% 52%, rgba(6,8,14,0.28) 0%, rgba(6,8,14,0.52) 65%, rgba(6,8,14,0.72) 100%)'
              : 'radial-gradient(circle at 50% 52%, rgba(16,185,129,0.22) 0%, rgba(56,189,248,0.08) 32%, rgba(6,8,14,0.62) 66%, rgba(6,8,14,0.92) 100%)',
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
                    {vi ? 'DỪNG GAME' : 'STOP GAME'}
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
                      ? vi
                        ? 'ĐANG MỞ...'
                        : 'LAUNCHING...'
                      : vi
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
                    <span>{vi ? 'Tạo mới' : 'New Profile'}</span>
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
              <span>{vi ? 'TẠO HỒ SƠ MỚI' : 'CREATE PROFILE'}</span>
            </button>
          )}
        </div>

        {/* Bottom-Right Circular Glass Action Icons (Video/Image BG Picker + Folder + Settings) */}
        <div className="absolute bottom-4 right-4 z-10 flex items-center gap-2">
          <button
            type="button"
            disabled={pickingBg}
            onClick={handlePickHeroBackground}
            title={vi ? 'Đổi nền Video / Ảnh' : 'Set Video / Image Background'}
            aria-label={vi ? 'Đổi nền Video hoặc Ảnh' : 'Set Video or Image Background'}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white disabled:opacity-50"
          >
            <Film className="h-4 w-4" />
          </button>

          {hasCustomBg && (
            <button
              type="button"
              onClick={handleClearHeroBackground}
              title={vi ? 'Xóa nền tùy chỉnh' : 'Reset background'}
              aria-label={vi ? 'Xóa nền tùy chỉnh' : 'Reset background'}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-red-300 transition-colors hover:bg-red-600/80 hover:text-white"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}

          {selectedInstance && (
            <>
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
                title={vi ? 'Mở thư mục' : 'Open Folder'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
              >
                <FolderOpen className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('instances')}
                title={vi ? 'Tùy chỉnh' : 'Configure'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
              >
                <Settings className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </section>

      {/* COMPACT 1-ROW PROFILES STRIP */}
      {instances.length > 0 && (
        <section className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
              {vi ? 'Hồ sơ' : 'Profiles'}
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('instances')}
              className="text-xs font-medium inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              <span>{vi ? 'Tất cả' : 'All'}</span>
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

      {/* 2-COLUMN ACTIVITY & FAMOUS SERVER STATS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Play Streak & Profile Playtime Stats */}
        <div
          className="lg:col-span-5 rounded-2xl p-5 flex flex-col gap-5"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Flame className="h-4 w-4 text-amber-400" />
              <span>{vi ? 'Chuỗi ngày & Giờ chơi' : 'Streak & Playtime'}</span>
            </h2>
            {activity && (
              <span className="text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
                {vi ? `Kỷ lục: ${activity.longest_streak} ngày` : `Best: ${activity.longest_streak}d`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-xl p-3" style={{ background: 'var(--ui-bg-elevated)' }}>
              <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                {vi ? 'Chuỗi' : 'Streak'}
              </div>
              <div className="font-display text-xl font-extrabold mt-0.5 tabular-nums" style={{ color: '#FBBF24' }}>
                {activity?.current_streak ?? 0}
                <span className="text-xs font-semibold ml-1">{vi ? 'ngày' : 'd'}</span>
              </div>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--ui-bg-elevated)' }}>
              <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                {vi ? 'Giờ chơi' : 'Playtime'}
              </div>
              <div className="font-display text-xl font-extrabold mt-0.5 tabular-nums">
                {formatPlayTime(activity?.total_play_time_seconds ?? 0)}
              </div>
            </div>
            <div className="rounded-xl p-3" style={{ background: 'var(--ui-bg-elevated)' }}>
              <div className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ui-text-muted)' }}>
                {vi ? 'Lượt chơi' : 'Sessions'}
              </div>
              <div className="font-display text-xl font-extrabold mt-0.5 tabular-nums">
                {activity?.total_sessions ?? 0}
              </div>
            </div>
          </div>

          {/* 7-Day Activity Strip */}
          {activity && (
            <div className="flex flex-col gap-2">
              <div className="text-[11px] font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                {vi ? '7 ngày gần nhất' : 'Last 7 days'}
              </div>
              <div className="grid grid-cols-7 gap-2">
                {activity.last_7_days.map((day) => (
                  <div
                    key={day.date}
                    title={day.date}
                    className="flex flex-col items-center gap-1.5 rounded-xl py-2"
                    style={{
                      background: day.active
                        ? 'var(--ui-install-bg)'
                        : 'var(--ui-bg-elevated)',
                      border: `1px solid ${
                        day.active
                          ? 'var(--ui-install-border)'
                          : 'var(--ui-border-color)'
                      }`,
                    }}
                  >
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${day.active ? 'bg-emerald-400' : 'bg-white/15'}`}
                    />
                    <span
                      className="text-[10px] font-bold"
                      style={{
                        color: day.active
                          ? 'var(--ui-install-text)'
                          : 'var(--ui-text-muted)',
                      }}
                    >
                      {day.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Top Profiles Playtime Bars */}
          {topPlayedInstances.length > 0 && (
            <div className="flex flex-col gap-2.5 pt-2 border-t" style={{ borderColor: 'var(--ui-border-color)' }}>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
                <Clock className="h-3.5 w-3.5" />
                <span>{vi ? 'Thời gian theo hồ sơ' : 'Playtime by profile'}</span>
              </div>
              {topPlayedInstances.map((inst) => {
                const pct = Math.max(
                  inst.play_time_seconds > 0 ? 6 : 0,
                  Math.round(((inst.play_time_seconds ?? 0) / maxInstancePlaytime) * 100),
                );
                return (
                  <div key={inst.id} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium truncate">{inst.name}</span>
                      <span className="font-mono-tech text-[11px] shrink-0" style={{ color: 'var(--ui-text-muted)' }}>
                        {formatPlayTime(inst.play_time_seconds)}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full overflow-hidden" style={{ background: 'var(--ui-bg-elevated)' }}>
                      <div
                        className="h-full rounded-full transition-all"
                        style={{
                          width: `${pct}%`,
                          background: 'linear-gradient(90deg, #22C55E, #10B981)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Famous Server Ranks & Stats */}
        <div
          className="lg:col-span-7 rounded-2xl p-5 flex flex-col gap-4"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <h2 className="font-display text-sm font-bold flex items-center gap-2">
              <Trophy className="h-4 w-4 text-sky-400" />
              <span>{vi ? 'Rank & Stat Máy chủ' : 'Server Ranks & Stats'}</span>
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                fetchStatsFor(statsQuery);
              }}
              className="flex items-center gap-1.5"
            >
              <div
                className="flex items-center gap-1.5 h-8 rounded-lg px-2.5"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
                <input
                  type="text"
                  value={statsQuery}
                  onChange={(e) => setStatsQuery(e.target.value)}
                  placeholder={vi ? 'Tên người chơi...' : 'Username...'}
                  aria-label="Lookup player server stats"
                  className="w-32 sm:w-40 bg-transparent text-xs focus:outline-none"
                  style={{ color: 'var(--ui-text-primary)' }}
                />
              </div>
              <button
                type="submit"
                disabled={loadingStats || !statsQuery.trim()}
                title={vi ? 'Làm mới' : 'Refresh'}
                className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-45"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-border-color)',
                  color: 'var(--ui-text-secondary)',
                }}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(statsReport?.servers ?? [
              { server_id: 'hypixel', server_name: 'Hypixel', status: 'not_found', metrics: [] },
              { server_id: 'wynncraft', server_name: 'Wynncraft', status: 'not_found', metrics: [] },
              { server_id: 'minehut', server_name: 'Minehut', status: 'not_found', metrics: [] },
              { server_id: '2b2t', server_name: '2b2t', status: 'not_found', metrics: [] },
            ]).map((srv) => (
              <div
                key={srv.server_id}
                className={`rounded-xl p-3.5 flex flex-col justify-between gap-2.5 min-h-[106px] ${
                  loadingStats ? 'opacity-60' : ''
                }`}
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-xs font-bold truncate">{srv.server_name}</span>
                    {srv.online && (
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" title="Online" />
                    )}
                  </div>
                  {srv.rank && (
                    <span
                      className="rounded-md px-2 py-0.5 text-[10px] font-extrabold tracking-wide shrink-0"
                      style={{
                        background: `${srv.rank_color || '#38BDF8'}22`,
                        color: srv.rank_color || '#38BDF8',
                        border: `1px solid ${srv.rank_color || '#38BDF8'}44`,
                      }}
                    >
                      {srv.rank}
                    </span>
                  )}
                </div>

                {srv.status === 'found' && srv.metrics.length > 0 ? (
                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                    {srv.metrics.slice(0, 4).map((m) => (
                      <div key={m.label} className="flex flex-col min-w-0">
                        <span className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                          {m.label}
                        </span>
                        <span className="font-mono-tech text-xs font-bold truncate">
                          {m.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : srv.status === 'needs_key' ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] leading-snug" style={{ color: 'var(--ui-text-muted)' }}>
                      {srv.note || (vi ? 'Cần API Key' : 'API Key needed')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('settings')}
                      className="shrink-0 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-bold hover:brightness-110"
                      style={{
                        background: 'var(--ui-accent-soft)',
                        color: 'var(--ui-accent)',
                      }}
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>{vi ? 'Thêm' : 'Add'}</span>
                    </button>
                  </div>
                ) : (
                  <span className="text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
                    {loadingStats
                      ? vi
                        ? 'Đang tải...'
                        : 'Loading...'
                      : srv.note || (vi ? 'Chưa có dữ liệu' : 'No data yet')}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
};
