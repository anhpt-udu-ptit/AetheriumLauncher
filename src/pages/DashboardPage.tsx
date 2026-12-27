import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  Film,
  Flame,
  Loader2,
  Plus,
} from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  GlobalServerItem,
  ModLoaderType,
  PlayActivitySummary,
} from '../types';
import { AetheriumIcon, getLoaderIconName } from '../components/common/AetheriumIcon';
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
  const currentMediaThumb = useLauncherStore((s) => s.currentMediaThumb);
  const [heroBgFailed, setHeroBgFailed] = useState(false);
  const [heroBgError, setHeroBgError] = useState<string | null>(null);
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
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});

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
      .getPlayerActivity(activeAccount?.uuid)
      .then(setActivity)
      .catch(() => {});
  }, [activeAccount?.uuid]);

  useEffect(() => {
    refreshActivity();
  }, [refreshActivity, instances.length, settings.total_sessions, runningPid]);

  useEffect(() => {
    if (!runningPid || isHibernating) return;
    pollRunningTelemetry();
    const id = setInterval(() => {
      if (!document.hidden) pollRunningTelemetry();
    }, 10_000);
    return () => clearInterval(id);
  }, [runningPid, isHibernating, pollRunningTelemetry]);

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
  const hasCustomBg = Boolean(heroBgUrl) && !heroBgFailed;

  useEffect(() => {
    setHeroBgFailed(false);
    setHeroBgError(null);
  }, [heroBgUrl]);

  const handlePickHeroBackground = async () => {
    if (!isTauriRuntime()) {
      browserFileRef.current?.click();
      return;
    }
    setPickingBg(true);
    setHeroBgError(null);
    try {
      const updated = await tauriClient.pickHeroBackground();
      if (updated) {
        setHeroBgFailed(false);
        useLauncherStore.setState({ settings: updated });
      }
    } catch (err) {
      setHeroBgError(err instanceof Error ? err.message : String(err));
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

  useEffect(() => {
    const url = browserBgPreview?.url;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [browserBgPreview?.url]);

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

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] min-h-0 flex-col gap-3 sm:gap-4 p-0.5">
      {/* Hidden browser preview file picker fallback */}
      <input
        ref={browserFileRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp"
        onChange={handleBrowserBgFile}
        className="hidden"
      />

      {/* CLEAN TOP ROW: Active Player + Streak Pill | Quick-Join Real Server Logos */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          {activeAccount && (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="inline-flex h-9 items-center gap-2.5 rounded-xl px-2 transition-colors hover:bg-[var(--ui-bg-hover)]"
              title={vi ? 'Mở hồ sơ & thống kê' : 'Open profile & stats'}
            >
              <PlayerHeadAvatar
                username={activeAccount.username}
                skinUrl={activeAccount.skin_url}
                size={24}
              />
              <span
                className="font-display text-base font-bold leading-none truncate max-w-[200px]"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeAccount.username}
              </span>
              <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            </button>
          )}

          {activity && (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-bold leading-none tabular-nums transition-opacity hover:opacity-90"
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
                  ? `Chuỗi ngày chơi hiện tại (Kỷ lục: ${activity.longest_streak} ngày) — Nhấn để xem hồ sơ`
                  : `Current play streak (Best: ${activity.longest_streak} days) — Click to view profile`
              }
            >
              <Flame className="h-3.5 w-3.5" />
              <span>
                {activity.current_streak} {vi ? 'ngày' : 'd'}
              </span>
            </button>
          )}
        </div>

        {/* Right: Quick-Join Real Server Logos only (RAM pill removed per request) */}
        {quickServers.length > 0 && (
          <div
            className="hidden sm:flex h-9 items-center gap-1 rounded-xl p-1"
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
                className="flex h-7 w-7 items-center justify-center rounded-lg overflow-hidden transition-transform hover:scale-110 disabled:opacity-40"
                style={{ background: 'var(--ui-bg-elevated)' }}
              >
                {srv.logo_url ? (
                  <img
                    src={srv.logo_url}
                    alt={srv.name}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <AetheriumIcon name="servers" className="h-4 w-4" />
                )}
              </button>
            ))}

            <div ref={ipRef} className="relative">
              <button
                type="button"
                onClick={() => setQuickIpOpen((v) => !v)}
                title="Join IP"
                className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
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
                  className="absolute right-0 top-[calc(100%+8px)] z-50 flex w-64 gap-1.5 rounded-xl p-2"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: '1px solid var(--ui-border-strong)',
                    boxShadow: 'var(--ui-shadow-popover)',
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
                    <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                  </TactileButton>
                </form>
              )}
            </div>
          </div>
        )}
      </div>

      {/* FULL-WIDTH CINEMATIC HERO (Supports custom Video / Image background, auto-paused in hibernation) */}
      <section
        className="relative flex-1 min-h-[200px] overflow-visible rounded-2xl flex flex-col items-center justify-center p-5 sm:p-6"
        style={{
          background:
            'linear-gradient(145deg, #07090F 0%, #0B121E 48%, #071A16 100%)',
          border: '1px solid var(--ui-border-color)',
        }}
      >
        {/* Clipped background media wrapper so rounded corners clip media while dropdown overflows freely */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
        {/* Live Music/Video Cover Art Blurred Glow behind Hero Background */}
        {currentMediaThumb && !isHibernating && (
          <img
            src={currentMediaThumb}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 h-full w-full scale-125 object-cover opacity-50 blur-2xl saturate-150 transition-opacity duration-700"
          />
        )}
        {hasCustomBg && !isHibernating ? (
          heroBgKind === 'video' ? (
            <video
              key={heroBgUrl}
              src={heroBgUrl!}
              autoPlay
              loop
              muted
              playsInline
              onError={() => {
                setHeroBgFailed(true);
                setHeroBgError(
                  vi
                    ? 'Không thể phát video nền này (hãy thử MP4 H.264 hoặc WebM).'
                    : 'Could not play this background video (try MP4 H.264 or WebM).',
                );
              }}
              className={`pointer-events-none absolute inset-0 z-[1] h-full w-full object-cover ${
                currentMediaThumb ? 'opacity-90' : 'opacity-100'
              }`}
            />
          ) : (
            <img
              src={heroBgUrl!}
              alt=""
              aria-hidden="true"
              onError={() => {
                setHeroBgFailed(true);
                setHeroBgError(
                  vi
                    ? 'Không thể tải ảnh nền này.'
                    : 'Could not load this background image.',
                );
              }}
              className={`pointer-events-none absolute inset-0 z-[1] h-full w-full object-cover ${
                currentMediaThumb ? 'opacity-90' : 'opacity-100'
              }`}
            />
          )
        ) : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] opacity-[0.07]"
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

        {/* Scrim gradient only on default backdrop; custom user images/videos stay crisp without vignette */}
        {!hasCustomBg && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[2]"
            style={{
              background: currentMediaThumb
                ? 'radial-gradient(circle at 50% 52%, rgba(16,185,129,0.16) 0%, rgba(6,8,14,0.45) 60%, rgba(6,8,14,0.78) 100%)'
                : 'radial-gradient(circle at 50% 52%, rgba(16,185,129,0.22) 0%, rgba(56,189,248,0.08) 32%, rgba(6,8,14,0.62) 66%, rgba(6,8,14,0.92) 100%)',
            }}
          />
        )}
        </div>
        {heroBgError && (
          <div
            className="absolute bottom-3 left-3 z-20 rounded-lg px-2.5 py-1 text-[11px] font-medium"
            style={{
              background: 'rgba(220, 38, 38, 0.22)',
              border: '1px solid rgba(248, 113, 113, 0.45)',
              color: '#FECACA',
            }}
          >
            {heroBgError}
          </div>
        )}

        {/* CENTERPIECE EMERALD SPLIT LAUNCH BUTTON */}
        <div className="relative z-20 flex flex-col items-center">
          {selectedInstance ? (
            <div ref={switcherRef} className="relative flex flex-col items-center">
            <div
              className="flex items-stretch overflow-hidden rounded-2xl transition-transform duration-150 hover:-translate-y-[1px]"
              style={{
                background: runningPid
                  ? 'linear-gradient(135deg, #EF4444, #DC2626)'
                  : 'linear-gradient(135deg, var(--ui-play-from), var(--ui-play-to))',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                boxShadow: runningPid
                  ? 'inset 0 1px 0 rgba(255,255,255,0.24), 0 8px 22px rgba(239,68,68,0.32)'
                  : 'inset 0 1px 0 rgba(255,255,255,0.28), 0 8px 22px rgba(16,185,129,0.32)',
              }}
            >
              {runningPid ? (
                <button
                  type="button"
                  onClick={() => stopRunningInstance()}
                  className="ui-btn ui-btn-split-item h-[66px] sm:h-[74px] min-w-[240px] sm:min-w-[310px] flex-col justify-center gap-1 rounded-none bg-transparent text-white px-6 sm:px-8 hover:bg-black/10"
                >
                  <span className="flex items-center gap-2 font-display text-lg sm:text-xl font-extrabold tracking-wide leading-none">
                    <AetheriumIcon name="stop" tone="cta" className="h-4 w-4" />
                    {vi ? 'DỪNG GAME' : 'STOP GAME'}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-medium text-white/90 truncate max-w-[230px] sm:max-w-[270px]">
                    <AetheriumIcon name={getLoaderIconName(selectedInstance.loader)} className="h-3.5 w-3.5" />
                    <span className="truncate">{selectedInstance.name}</span>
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
                  className="ui-btn ui-btn-split-item h-[66px] sm:h-[74px] min-w-[240px] sm:min-w-[310px] flex-col justify-center gap-1 rounded-none bg-transparent text-white px-6 sm:px-8 hover:bg-black/10 disabled:opacity-100 disabled:cursor-wait"
                  style={{ opacity: 1, color: '#FFFFFF' }}
                >
                  <span className="flex items-center gap-2.5 font-display text-lg sm:text-xl font-extrabold tracking-wide leading-none text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]">
                    {isLaunching ? (
                      <Loader2 className="h-5 w-5 animate-spin text-white" />
                    ) : (
                      <AetheriumIcon name="play" tone="cta" className="h-5 w-5" />
                    )}
                    {isLaunching
                      ? vi
                        ? 'ĐANG MỞ...'
                        : 'LAUNCHING...'
                      : vi
                        ? 'KHỞI CHẠY'
                        : 'LAUNCH'}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white/95 drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)] truncate max-w-[230px] sm:max-w-[270px]">
                    <AetheriumIcon name={getLoaderIconName(selectedInstance.loader)} className="h-3.5 w-3.5" />
                    <span className="truncate">
                      {selectedInstance.name} • {selectedInstance.mc_version} {selectedInstance.loader}
                    </span>
                  </span>
                </button>
              )}

              <button
                type="button"
                aria-label="Switch instance"
                onClick={() => setSwitcherOpen((v) => !v)}
                className="flex h-[66px] sm:h-[74px] w-11 sm:w-12 items-center justify-center border-l border-white/25 bg-transparent text-white transition-colors hover:bg-black/15"
              >
                <ChevronDown className={`h-4 w-4 transition-transform ${switcherOpen ? 'rotate-180' : ''}`} />
              </button>
            </div>

              {switcherOpen && (
                <div
                  className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 rounded-xl p-1.5 max-h-64 overflow-y-auto"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: '1px solid var(--ui-border-strong)',
                    boxShadow: 'var(--ui-shadow-popover)',
                  }}
                >
                  {instances.map((inst) => {
                    const isCur = inst.id === selectedInstance.id;
                    const lm = LOADER_ACCENT[inst.loader] ?? LOADER_ACCENT.Vanilla;
                    const iconSrc =
                      inst.icon && !brokenIcons[inst.id]
                        ? tauriClient.resolveMediaSrc(inst.icon)
                        : null;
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
                          {iconSrc ? (
                            <img
                              src={iconSrc}
                              alt={inst.name}
                              onError={() =>
                                setBrokenIcons((m) => ({ ...m, [inst.id]: true }))
                              }
                              className="h-7 w-7 shrink-0 rounded-md object-cover"
                            />
                          ) : (
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md"
                              style={{ background: lm.bg, color: lm.color }}
                            >
                              <AetheriumIcon name={getLoaderIconName(inst.loader)} className="h-4 w-4" />
                            </span>
                          )}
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
              <AetheriumIcon name="trash" className="h-4 w-4" />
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
                  <AetheriumIcon name="console" className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => tauriClient.openInstanceFolder(selectedInstance.id).catch(() => {})}
                title={vi ? 'Mở thư mục' : 'Open Folder'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
              >
                <AetheriumIcon name="folder" className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => useLauncherStore.getState().openInstanceSettings(selectedInstance.id)}
                title={vi ? 'Tùy chỉnh' : 'Configure'}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-black/45 backdrop-blur-md border border-white/15 text-white/85 transition-colors hover:bg-black/70 hover:text-white"
              >
                <AetheriumIcon name="settings" className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </section>

      {/* COMPACT 1-ROW PROFILES STRIP */}
      {instances.length > 0 && (
        <section className="shrink-0 flex flex-col gap-2">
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

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {instances.slice(0, 4).map((inst) => {
              const isSel = inst.id === selectedInstance?.id;
              const lm = LOADER_ACCENT[inst.loader] ?? LOADER_ACCENT.Vanilla;
              const iconSrc =
                inst.icon && !brokenIcons[inst.id]
                  ? tauriClient.resolveMediaSrc(inst.icon)
                  : null;
              return (
                <div
                  key={inst.id}
                  className="group flex items-center justify-between gap-2.5 rounded-xl p-2.5 transition-all hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: `1px solid ${isSel ? 'var(--ui-border-strong)' : 'var(--ui-border-color)'}`,
                    boxShadow: 'var(--ui-shadow-card)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => selectInstance(inst.id)}
                    className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                  >
                    {iconSrc ? (
                      <img
                        src={iconSrc}
                        alt={inst.name}
                        onError={() =>
                          setBrokenIcons((m) => ({ ...m, [inst.id]: true }))
                        }
                        className="h-9 w-9 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{ background: lm.bg, color: lm.color }}
                      >
                        <AetheriumIcon name={getLoaderIconName(inst.loader)} className="h-5 w-5" />
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate" style={{ color: 'var(--ui-text-primary)' }}>
                        {inst.name}
                      </div>
                      <div className="text-[11px] leading-tight mt-0.5 truncate" style={{ color: 'var(--ui-text-muted)' }}>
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
                    className="ui-btn ui-btn-play ui-btn-split-item flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-all hover:brightness-110 active:scale-95 disabled:opacity-35"
                  >
                    <AetheriumIcon name="play" tone="cta" className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
