import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Flame,
  Trophy,
} from 'lucide-react';
import { AetheriumIcon } from '../components/common/AetheriumIcon';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  HeatmapDay,
  ModLoaderType,
  PlayActivitySummary,
  PlayerServerStatsReport,
  ServerStatCard,
} from '../types';
import { PlayerHeadAvatar } from '../components/layout/WindowTitlebar';

function formatPlayTime(seconds: number): string {
  if (!seconds || seconds <= 0) return '0m';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function formatDateVi(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

const LOADER_ACCENT: Record<ModLoaderType, { color: string; bg: string; short: string }> = {
  Fabric: { color: '#38BDF8', bg: 'rgba(56, 189, 248, 0.14)', short: 'F' },
  Quilt: { color: '#A78BFA', bg: 'rgba(167, 139, 250, 0.14)', short: 'Q' },
  Forge: { color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.14)', short: 'Fg' },
  NeoForge: { color: '#FB7185', bg: 'rgba(251, 113, 133, 0.14)', short: 'NF' },
  Vanilla: { color: '#22C55E', bg: 'rgba(34, 197, 94, 0.14)', short: 'V' },
};

const HEATMAP_COLORS_DARK = ['#161B22', '#0E4429', '#006D32', '#26A641', '#39D353'] as const;
const HEATMAP_COLORS_LIGHT = ['#EBEDF0', '#9BE9A8', '#40C463', '#30A14E', '#216E39'] as const;

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_VI = ['Th1', 'Th2', 'Th3', 'Th4', 'Th5', 'Th6', 'Th7', 'Th8', 'Th9', 'Th10', 'Th11', 'Th12'];

const DEFAULT_SERVER_CARDS: ServerStatCard[] = [
  { server_id: 'hypixel', server_name: 'Hypixel', status: 'not_found', metrics: [] },
  { server_id: 'wynncraft', server_name: 'Wynncraft', status: 'not_found', metrics: [] },
  { server_id: 'minehut', server_name: 'Minehut', status: 'not_found', metrics: [] },
  { server_id: '2b2t', server_name: '2b2t', status: 'not_found', metrics: [] },
];

export const ProfilePage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const instances = useLauncherStore((s) => s.instances);
  const settings = useLauncherStore((s) => s.settings);
  const runningPid = useLauncherStore((s) => s.runningPid);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);

  const vi = language === 'vi';
  const isLight = activeKit === 'aether-pearl';
  const palette = isLight ? HEATMAP_COLORS_LIGHT : HEATMAP_COLORS_DARK;
  const monthNames = vi ? MONTHS_VI : MONTHS_EN;

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  const [activity, setActivity] = useState<PlayActivitySummary | null>(null);
  const [hoveredDay, setHoveredDay] = useState<HeatmapDay | null>(null);
  const [copiedUuid, setCopiedUuid] = useState(false);
  const [brokenIcons, setBrokenIcons] = useState<Record<string, boolean>>({});

  const [statsQuery, setStatsQuery] = useState('');
  const [statsReport, setStatsReport] = useState<PlayerServerStatsReport | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const refreshActivity = useCallback(() => {
    tauriClient
      .getPlayerActivity(activeAccount?.uuid)
      .then(setActivity)
      .catch(() => {});
  }, [activeAccount?.uuid]);

  useEffect(() => {
    refreshActivity();
  }, [refreshActivity, instances.length, settings.total_sessions, runningPid]);

  const fetchStatsFor = useCallback(
    async (username: string, uuid?: string | null, forceRefresh = false) => {
      const clean = username.trim();
      if (!clean) return;
      setLoadingStats(true);
      try {
        const report = await tauriClient.getPlayerServerStats(clean, uuid, forceRefresh);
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

  // Group heatmap_days (Sunday-aligned) into week columns of 7 rows
  const { weekColumns, monthLabels } = useMemo(() => {
    const days = activity?.heatmap_days ?? [];
    const cols: Array<Array<HeatmapDay | null>> = [];
    for (let i = 0; i < days.length; i += 7) {
      const col: Array<HeatmapDay | null> = [];
      for (let r = 0; r < 7; r++) {
        col.push(days[i + r] ?? null);
      }
      cols.push(col);
    }

    const rawLabels: Array<{ col: number; text: string }> = [];
    let lastMonth = -1;
    cols.forEach((col, colIdx) => {
      const sample = col.find((d) => d !== null);
      if (!sample) return;
      const monthIdx = Number(sample.date.slice(5, 7)) - 1;
      if (monthIdx >= 0 && monthIdx < 12 && monthIdx !== lastMonth) {
        lastMonth = monthIdx;
        rawLabels.push({ col: colIdx, text: monthNames[monthIdx] });
      }
    });

    // Drop the very first label if it collides with the second (< 2 columns apart)
    const filteredLabels =
      rawLabels.length >= 2 && rawLabels[1].col - rawLabels[0].col < 2
        ? rawLabels.slice(1)
        : rawLabels;

    return { weekColumns: cols, monthLabels: filteredLabels };
  }, [activity?.heatmap_days, monthNames]);

  const topPlayedInstances = useMemo(() => {
    const perAccount = activity?.instance_play_seconds ?? {};
    return [...instances]
      .map((inst) => ({
        inst,
        seconds:
          perAccount[inst.id] !== undefined
            ? perAccount[inst.id]
            : accounts.length <= 1
              ? inst.play_time_seconds ?? 0
              : 0,
      }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 6);
  }, [instances, activity?.instance_play_seconds, accounts.length]);

  const maxInstancePlaytime = Math.max(1, topPlayedInstances[0]?.seconds ?? 0);

  const shortUuid = activeAccount?.uuid
    ? `${activeAccount.uuid.slice(0, 8)}…${activeAccount.uuid.slice(-4)}`
    : '';

  const handleCopyUuid = () => {
    if (!activeAccount?.uuid) return;
    navigator.clipboard?.writeText(activeAccount.uuid).catch(() => {});
    setCopiedUuid(true);
    setTimeout(() => setCopiedUuid(false), 1600);
  };

  return (
    <div className="mx-auto flex h-full w-full max-w-[1440px] min-h-0 flex-col gap-3 overflow-y-auto pr-1">
      {/* SECTION 1: PLAYER HEADER CARD */}
      <section
        className="rounded-2xl p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-color)',
          boxShadow: 'var(--ui-shadow-card)',
        }}
      >
        <div className="flex items-center gap-4 min-w-0">
          <div
            className="rounded-xl p-1 shrink-0"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-strong)',
            }}
          >
            <PlayerHeadAvatar
              username={activeAccount?.username}
              skinUrl={activeAccount?.skin_url}
              size={56}
            />
          </div>

          <div className="min-w-0 flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1
                className="font-display text-xl sm:text-2xl font-extrabold leading-none truncate"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeAccount?.username ?? (vi ? 'Hồ sơ người chơi' : 'Player Profile')}
              </h1>
              <span
                className="inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold leading-none"
                style={{
                  background: 'var(--ui-install-bg)',
                  color: 'var(--ui-install-text)',
                  border: '1px solid var(--ui-install-border)',
                }}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                {activeAccount ? 'Microsoft Licensed' : 'Microsoft'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {activeAccount?.uuid && (
                <button
                  type="button"
                  onClick={handleCopyUuid}
                  title={activeAccount.uuid}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 font-mono-tech text-[11px] transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: 'var(--ui-bg-elevated)',
                    border: '1px solid var(--ui-border-color)',
                  }}
                >
                  <span>{shortUuid}</span>
                  {copiedUuid ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <AetheriumIcon name="copy" className="h-3 w-3" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveTab('accounts')}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  color: 'var(--ui-accent)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <AetheriumIcon name="accounts" className="h-3.5 w-3.5" />
                <span>{vi ? 'Đổi skin / áo choàng' : 'Skin & Cape Studio'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 Summary Metric Tiles */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full lg:w-[464px] shrink-0">
          <div
            className="rounded-xl px-3.5 py-2.5 flex flex-col justify-between"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider leading-none" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Chuỗi' : 'Streak'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display text-lg font-extrabold leading-none tabular-nums" style={{ color: '#F59E0B' }}>
              <Flame className="h-3.5 w-3.5 shrink-0 self-center" />
              <span>{activity?.current_streak ?? 0}</span>
              <span className="text-[11px] font-semibold">{vi ? 'ngày' : 'd'}</span>
            </div>
          </div>

          <div
            className="rounded-xl px-3.5 py-2.5 flex flex-col justify-between"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider leading-none" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Kỷ lục' : 'Best'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display text-lg font-extrabold leading-none tabular-nums">
              <span>{activity?.longest_streak ?? 0}</span>
              <span className="text-[11px] font-semibold" style={{ color: 'var(--ui-text-muted)' }}>
                {vi ? 'ngày' : 'd'}
              </span>
            </div>
          </div>

          <div
            className="rounded-xl px-3.5 py-2.5 flex flex-col justify-between"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider leading-none" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Tổng giờ' : 'Total Time'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display text-lg font-extrabold leading-none tabular-nums">
              {formatPlayTime(activity?.total_play_time_seconds ?? 0)}
            </div>
          </div>

          <div
            className="rounded-xl px-3.5 py-2.5 flex flex-col justify-between"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider leading-none" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Lượt chơi' : 'Sessions'}
            </div>
            <div className="mt-1.5 flex items-baseline gap-1 font-display text-lg font-extrabold leading-none tabular-nums">
              {activity?.total_sessions ?? 0}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: GITHUB-STYLE DAILY PLAYTIME HEATMAP */}
      <section
        className="rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-color)',
          boxShadow: 'var(--ui-shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AetheriumIcon name="instances" className="h-4 w-4" />
            <h2 className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
              {vi
                ? 'Biểu đồ giờ chơi theo ngày (53 tuần)'
                : 'Daily Playtime Heatmap (53 weeks)'}
            </h2>
          </div>

          <div
            className="text-xs font-medium min-h-[20px]"
            style={{ color: hoveredDay ? 'var(--ui-text-primary)' : 'var(--ui-text-muted)' }}
          >
            {hoveredDay ? (
              <span className="font-mono-tech">
                {formatDateVi(hoveredDay.date)} •{' '}
                {hoveredDay.seconds > 0 || hoveredDay.sessions > 0
                  ? `${formatPlayTime(hoveredDay.seconds)}${
                      hoveredDay.sessions > 0
                        ? ` (${hoveredDay.sessions} ${vi ? 'lượt' : 'sessions'})`
                        : ''
                    }`
                  : vi
                    ? 'Chưa chơi'
                    : 'No playtime'}
              </span>
            ) : (
              <span>
                {vi
                  ? `${activity?.active_days_year ?? 0} ngày hoạt động • ${formatPlayTime(activity?.year_play_time_seconds ?? 0)} trong năm qua`
                  : `${activity?.active_days_year ?? 0} active days • ${formatPlayTime(activity?.year_play_time_seconds ?? 0)} in the past year`}
              </span>
            )}
          </div>
        </div>

        {/* Fluid Heatmap Grid (zero horizontal scroll) */}
        <div
          className="rounded-xl p-3"
          style={{
            background: isLight ? '#F8FAFC' : '#0D1117',
            border: `1px solid ${isLight ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.07)'}`,
          }}
        >
          <div className="flex flex-col gap-1.5 w-full">
            {/* Month Labels Row */}
            <div className="relative h-4 ml-8 text-[10px] font-medium" style={{ color: 'var(--ui-text-muted)' }}>
              {monthLabels.map((m) => (
                <span
                  key={`${m.col}-${m.text}`}
                  className="absolute whitespace-nowrap"
                  style={{ left: `${(m.col / Math.max(1, weekColumns.length)) * 100}%` }}
                >
                  {m.text}
                </span>
              ))}
            </div>

            {/* Weekday Labels + 53 Week Columns */}
            <div className="flex gap-2 w-full">
              <div
                className="grid grid-rows-7 gap-[2px] sm:gap-[3px] text-[9px] sm:text-[10px] font-medium w-6 shrink-0 select-none items-center"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                <span />
                <span className="leading-none">{vi ? 'T2' : 'Mon'}</span>
                <span />
                <span className="leading-none">{vi ? 'T4' : 'Wed'}</span>
                <span />
                <span className="leading-none">{vi ? 'T6' : 'Fri'}</span>
                <span />
              </div>

              <div
                className="flex-1 min-w-0 grid gap-[2px] sm:gap-[3px]"
                style={{
                  gridTemplateColumns: `repeat(${Math.max(1, weekColumns.length)}, minmax(0, 1fr))`,
                }}
              >
                {weekColumns.map((col, colIdx) => (
                  <div key={colIdx} className="flex flex-col gap-[2px] sm:gap-[3px]">
                    {col.map((day, rowIdx) => {
                      if (!day) {
                        return <span key={rowIdx} className="w-full aspect-square" />;
                      }
                      const fill = palette[day.level] ?? palette[0];
                      const titleText =
                        day.seconds > 0 || day.sessions > 0
                          ? `${formatDateVi(day.date)} • ${formatPlayTime(day.seconds)} (${day.sessions} ${vi ? 'lượt' : 'sessions'})`
                          : `${formatDateVi(day.date)} • ${vi ? 'Chưa chơi' : 'No playtime'}`;
                      return (
                        <button
                          key={day.date}
                          type="button"
                          title={titleText}
                          aria-label={titleText}
                          onMouseEnter={() => setHoveredDay(day)}
                          onMouseLeave={() => setHoveredDay(null)}
                          onFocus={() => setHoveredDay(day)}
                          className="w-full aspect-square rounded-[2px] transition-transform hover:scale-125 focus:outline-none"
                          style={{
                            background: fill,
                            outline:
                              hoveredDay?.date === day.date
                                ? '1px solid var(--ui-text-primary)'
                                : `1px solid ${
                                    isLight
                                      ? 'rgba(27,31,35,0.06)'
                                      : 'rgba(255,255,255,0.04)'
                                  }`,
                          }}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer: Account UUID Persistence Note + Less..More Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
          <span>
            {vi
              ? 'Dữ liệu chuỗi ngày & giờ chơi được lưu riêng theo UUID của từng tài khoản Microsoft trên máy này.'
              : 'Streak and playtime history are stored separately per Microsoft account UUID on this device.'}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span>{vi ? 'Ít hơn' : 'Less'}</span>
            {palette.map((color, idx) => (
              <span
                key={idx}
                className="h-[11px] w-[11px] rounded-[2px]"
                style={{
                  background: color,
                  border: `1px solid ${isLight ? 'rgba(27,31,35,0.08)' : 'rgba(255,255,255,0.06)'}`,
                }}
              />
            ))}
            <span>{vi ? 'Nhiều hơn' : 'More'}</span>
          </div>
        </div>
      </section>

      {/* SECTION 3: 2-COLUMN PLAYTIME BY PROFILE & SERVER RANKS/STATS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Playtime by profile */}
        <div
          className="lg:col-span-5 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
            boxShadow: 'var(--ui-shadow-card)',
          }}
        >
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
              {vi ? 'Thời gian theo hồ sơ' : 'Playtime by profile'}
            </h2>
          </div>

          {topPlayedInstances.length > 0 ? (
            <div className="flex flex-col gap-3">
              {topPlayedInstances.map(({ inst, seconds }) => {
                const lm = LOADER_ACCENT[inst.loader] ?? LOADER_ACCENT.Vanilla;
                const iconSrc =
                  inst.icon && !brokenIcons[inst.id]
                    ? tauriClient.resolveMediaSrc(inst.icon)
                    : null;
                const pct = Math.max(
                  seconds > 0 ? 6 : 0,
                  Math.round((seconds / maxInstancePlaytime) * 100),
                );
                return (
                  <div key={inst.id} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        {iconSrc ? (
                          <img
                            src={iconSrc}
                            alt={inst.name}
                            onError={() =>
                              setBrokenIcons((m) => ({ ...m, [inst.id]: true }))
                            }
                            className="h-6 w-6 rounded-md object-cover shrink-0"
                          />
                        ) : (
                          <span
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold"
                            style={{ background: lm.bg, color: lm.color }}
                          >
                            {lm.short}
                          </span>
                        )}
                        <span className="font-semibold truncate">{inst.name}</span>
                      </div>
                      <span
                        className="font-mono-tech text-[11px] shrink-0"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {formatPlayTime(seconds)}
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-full rounded-full overflow-hidden"
                      style={{ background: 'var(--ui-bg-elevated)' }}
                    >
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
          ) : (
            <div className="py-8 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Chưa có hồ sơ Minecraft nào.' : 'No Minecraft profiles yet.'}
            </div>
          )}
        </div>

        {/* Right: Famous Server Ranks & Stats */}
        <div
          className="lg:col-span-7 rounded-2xl p-3.5 sm:p-4 flex flex-col gap-3"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
            boxShadow: 'var(--ui-shadow-card)',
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
                fetchStatsFor(statsQuery, undefined, true);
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
                <AetheriumIcon name="search" className="h-3.5 w-3.5" />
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
                <AetheriumIcon name="refresh" className={`h-3.5 w-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(statsReport?.servers ?? DEFAULT_SERVER_CARDS).map((srv) => (
              <div
                key={srv.server_id}
                className={`rounded-xl p-3 flex flex-col justify-between gap-2 min-h-[86px] ${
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
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0"
                        title="Online"
                      />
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
