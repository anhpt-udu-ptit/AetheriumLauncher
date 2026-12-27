import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Sparkles,
  Square,
  Users,
  X,
} from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type {
  DeviceCodeResponse,
  NavTabId,
  SeasonalEffectIntensity,
  SeasonalEffectMode,
} from '../../types';
import { AetheriumIcon, type AetheriumIconName } from '../common/AetheriumIcon';
import { AetheriumLogo } from '../common/AetheriumLogo';
import { CommandPaletteModal } from './CommandPaletteModal';
import { resolveActiveSeason } from './SeasonalAmbientCanvas';
import { TitlebarMediaWidget } from './TitlebarMediaWidget';

const TAB_LABELS: Record<NavTabId, { vi: string; en: string }> = {
  dashboard: { vi: 'Launchpad', en: 'Launchpad' },
  profile: { vi: 'Hồ sơ', en: 'Profile' },
  instances: { vi: 'Instances', en: 'Instances' },
  content: { vi: 'Khám phá / Mods', en: 'Discover / Mods' },
  servers: { vi: 'Máy chủ', en: 'Servers' },
  accounts: { vi: 'Tài khoản & Skin', en: 'Accounts & Skin' },
  console: { vi: 'Console', en: 'Console' },
  settings: { vi: 'Cài đặt', en: 'Settings' },
};

export const PlayerHeadAvatar: React.FC<{
  username?: string | null;
  skinUrl?: string | null;
  size?: number;
  className?: string;
}> = React.memo(({ username, skinUrl, size = 22, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [skinUrl, username]);

  // Privacy: never auto-fetch avatars from third-party mc-heads.net; render local/cached Mojang skin head when provided.
  if (skinUrl && !imgFailed) {
    return (
      <span
        role="img"
        aria-label={username ?? 'Player avatar'}
        className={`inline-block rounded-[5px] shrink-0 overflow-hidden ${className}`}
        style={{
          width: size,
          height: size,
          backgroundImage: `url("${skinUrl}")`,
          backgroundSize: `${size * 8}px ${size * 8}px`,
          backgroundPosition: `-${size}px -${size}px`,
          imageRendering: 'pixelated',
        }}
      >
        <img
          src={skinUrl}
          alt=""
          className="hidden"
          onError={() => setImgFailed(true)}
        />
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-[5px] font-bold uppercase shrink-0 ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(9, Math.floor(size * 0.44)),
        background: 'var(--ui-bg-hover)',
        color: 'var(--ui-text-secondary)',
      }}
    >
      {username ? username.slice(0, 1) : <AetheriumIcon name="accounts" className="h-3.5 w-3.5" />}
    </span>
  );
});
PlayerHeadAvatar.displayName = 'PlayerHeadAvatar';

export const WindowTitlebar: React.FC = () => {
  const activeKit = useLauncherStore((s) => s.activeKit);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const setMobileNavOpen = useLauncherStore((s) => s.setMobileNavOpen);
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const setActiveAccount = useLauncherStore((s) => s.setActiveAccount);
  const removeAccount = useLauncherStore((s) => s.removeAccount);
  const loginMicrosoftPopup = useLauncherStore((s) => s.loginMicrosoftPopup);
  const startMicrosoftLogin = useLauncherStore((s) => s.startMicrosoftLogin);
  const pollMicrosoftLogin = useLauncherStore((s) => s.pollMicrosoftLogin);
  const updateInfo = useLauncherStore((s) => s.updateInfo);
  const setUpdateModalOpen = useLauncherStore((s) => s.setUpdateModalOpen);
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);

  const [isMaximized, setIsMaximized] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [addingPopup, setAddingPopup] = useState(false);
  const [deviceModalData, setDeviceModalData] = useState<DeviceCodeResponse | null>(null);
  const [devicePolling, setDevicePolling] = useState(false);
  const [deviceError, setDeviceError] = useState<string | null>(null);
  const [deviceCopied, setDeviceCopied] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const seasonMenuRef = useRef<HTMLDivElement | null>(null);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    tauriClient.windowIsMaximized().then((max) => {
      if (active) setIsMaximized(max);
    });

    import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        if (!active) return;
        const win = getCurrentWindow();
        unlisten = await win.onResized(async () => {
          const max = await win.isMaximized();
          if (active) setIsMaximized(max);
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
      if (e.key === 'Escape') {
        if (accountMenuOpen) setAccountMenuOpen(false);
        if (seasonMenuOpen) setSeasonMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountMenuOpen, seasonMenuOpen]);

  useEffect(() => {
    if (!seasonMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        seasonMenuRef.current &&
        !seasonMenuRef.current.contains(e.target as Node)
      ) {
        setSeasonMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [seasonMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) {
      setSwitcherOpen(false);
      return;
    }
    const onClickOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
        setSwitcherOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, [accountMenuOpen]);

  const handleDragMouseDown = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.detail === 2) return;
    if ((e.target as HTMLElement).closest('button, a, input, select, [data-no-drag]'))
      return;
    if (!isTauriRuntime()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    } catch {
      // fallback to data-tauri-drag-region
    }
  };

  const handleToggleMaximize = async () => {
    const next = await tauriClient.windowToggleMaximize();
    setIsMaximized(next);
  };

  const isLight = activeKit === 'aether-pearl';
  const sectionLabel = TAB_LABELS[activeTab]?.[language] ?? 'Launchpad';
  const seasonalMode: SeasonalEffectMode = settings.seasonal_effect ?? 'auto';
  const seasonalIntensity: SeasonalEffectIntensity =
    settings.seasonal_intensity ?? 'balanced';
  const resolvedSeason = resolveActiveSeason(seasonalMode);
  const seasonIconName: AetheriumIconName =
    resolvedSeason === 'spring'
      ? 'season-spring'
      : resolvedSeason === 'summer'
        ? 'season-summer'
        : resolvedSeason === 'autumn'
          ? 'season-autumn'
          : resolvedSeason === 'winter'
            ? 'season-winter'
            : 'offline';

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={(e) => {
        if ((e.target as HTMLElement | null)?.closest?.('[data-no-drag]')) return;
        handleToggleMaximize();
      }}
      className="relative z-30 flex h-[46px] w-full max-w-full shrink-0 items-center justify-between gap-1.5 sm:gap-2 px-2 sm:px-3 overflow-x-clip select-none"
      style={{
        background: 'var(--ui-bg-rail)',
        borderBottom: '1px solid var(--ui-border-color)',
      }}
    >
      {/* Left: Mobile Menu + Brand + Breadcrumb */}
      <div data-tauri-drag-region className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg md:hidden transition-colors"
          style={{ color: 'var(--ui-text-secondary)' }}
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-colors hover:bg-[var(--ui-bg-hover)]"
        >
          <AetheriumLogo kitId={activeKit} size="xs" />
          <span
            className="hidden sm:inline text-[13px] font-semibold tracking-tight whitespace-nowrap"
            style={{ color: 'var(--ui-text-primary)' }}
          >
            Aetherium
          </span>
        </button>

        <ChevronRight
          className="hidden sm:block h-3.5 w-3.5 shrink-0"
          style={{ color: 'var(--ui-text-muted)' }}
        />

        <span
          data-tauri-drag-region
          className="hidden sm:inline text-[13px] font-medium truncate"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          {sectionLabel}
        </span>

        {updateInfo?.update_available && (
          <button
            type="button"
            onClick={() => setUpdateModalOpen(true)}
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition-opacity hover:opacity-90"
            style={{
              background: 'rgba(56, 189, 248, 0.14)',
              color: 'var(--ui-accent)',
            }}
          >
            <AetheriumIcon name="update" className="h-3.5 w-3.5" />
            <span>v{updateInfo.latest_version}</span>
          </button>
        )}
      </div>

      {/* Center: System Media Controls (Spotify / Browser / Music) */}
      <div
        data-tauri-drag-region
        className="hidden lg:flex flex-1 min-w-0 items-center justify-center px-2"
      >
        <TitlebarMediaWidget />
      </div>

      {/* Right: Search + Utilities + Account Pill + Flat Window Controls */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" data-no-drag>
        {/* Minimal Magnifying Glass Trigger -> Command Palette (Ctrl+K) */}
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          title={language === 'vi' ? 'Tìm kiếm (Ctrl+K)' : 'Search (Ctrl+K)'}
          aria-label={language === 'vi' ? 'Tìm kiếm nhanh' : 'Quick search'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          <AetheriumIcon name="search" className="h-4 w-4" />
        </button>

        {/* 4-Season Ambient Effect Quick Switcher */}
        <div ref={seasonMenuRef} className="relative hidden sm:block">
          <button
            type="button"
            onClick={() => setSeasonMenuOpen((v) => !v)}
            title={language === 'vi' ? 'Hiệu ứng nền 4 mùa' : '4-Season Background Effects'}
            aria-label={language === 'vi' ? 'Hiệu ứng nền 4 mùa' : 'Seasonal effects'}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{
              background: seasonMenuOpen ? 'var(--ui-bg-hover)' : undefined,
              color: 'var(--ui-text-secondary)',
            }}
          >
            <AetheriumIcon name={seasonIconName} className="h-4 w-4" />
          </button>

          {seasonMenuOpen && (
            <div
              className="ui-popover-enter absolute right-0 top-[calc(100%+6px)] z-50 w-56 rounded-xl p-1.5 flex flex-col gap-0.5"
              style={{
                background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
                border: '1px solid var(--ui-border-strong)',
                boxShadow: 'var(--ui-shadow-popover)',
              }}
            >
              <div
                className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {language === 'vi' ? 'Hiệu ứng 4 mùa' : 'Seasonal Effects'}
              </div>
              {(
                [
                  { id: 'auto' as const, vi: 'Tự động theo tháng', en: 'Auto by month', iconName: null as AetheriumIconName | null },
                  { id: 'spring' as const, vi: 'Xuân • Hoa đào rơi', en: 'Spring • Sakura', iconName: 'season-spring' as AetheriumIconName | null },
                  { id: 'summer' as const, vi: 'Hạ • Đom đóm', en: 'Summer • Fireflies', iconName: 'season-summer' as AetheriumIconName | null },
                  { id: 'autumn' as const, vi: 'Thu • Lá vàng rơi', en: 'Autumn • Maple', iconName: 'season-autumn' as AetheriumIconName | null },
                  { id: 'winter' as const, vi: 'Đông • Tuyết rơi', en: 'Winter • Snow', iconName: 'season-winter' as AetheriumIconName | null },
                  { id: 'off' as const, vi: 'Tắt hiệu ứng', en: 'Off', iconName: 'offline' as AetheriumIconName | null },
                ]
              ).map(({ id, vi, en, iconName }) => {
                const active = seasonalMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => updateSettings({ seasonal_effect: id })}
                    className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                    style={{
                      background: active ? 'var(--ui-bg-elevated)' : undefined,
                      color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {iconName ? (
                        <AetheriumIcon name={iconName} className="h-4 w-4" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-accent)' }} />
                      )}
                      <span className="truncate">{language === 'vi' ? vi : en}</span>
                    </span>
                    {active && <Check className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-success)' }} />}
                  </button>
                );
              })}

              <div
                className="mt-1 pt-1.5 px-1 flex flex-col gap-1"
                style={{ borderTop: '1px solid var(--ui-border-color)' }}
              >
                <span className="px-1.5 text-[10px] font-semibold" style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? 'Mật độ hạt' : 'Density'}
                </span>
                <div className="grid grid-cols-3 gap-0.5 rounded-lg p-0.5" style={{ background: 'var(--ui-bg-elevated)' }}>
                  {(
                    [
                      { id: 'subtle' as const, vi: 'Nhẹ', en: 'Low' },
                      { id: 'balanced' as const, vi: 'Vừa', en: 'Med' },
                      { id: 'vivid' as const, vi: 'Đậm', en: 'High' },
                    ]
                  ).map((lvl) => {
                    const active = seasonalIntensity === lvl.id;
                    return (
                      <button
                        key={lvl.id}
                        type="button"
                        onClick={() => updateSettings({ seasonal_intensity: lvl.id })}
                        className="rounded-md py-1 text-[10px] font-semibold transition-colors"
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
            </div>
          )}
        </div>

        {/* Theme Switcher Icon */}
        <button
          type="button"
          onClick={() => setUiKit(isLight ? 'aether-prismatic' : 'aether-pearl')}
          title={
            language === 'vi'
              ? isLight
                ? 'Chuyển sang giao diện Tối'
                : 'Chuyển sang giao diện Sáng'
              : isLight
                ? 'Switch to Dark Mode'
                : 'Switch to Light Mode'
          }
          aria-label="Toggle theme"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          <AetheriumIcon name={isLight ? 'moon' : 'sun'} className="h-4 w-4" />
        </button>

        {/* Language Toggle */}
        <button
          type="button"
          onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
          title={language === 'vi' ? 'Đổi ngôn ngữ' : 'Switch language'}
          aria-label="Toggle language"
          className="hidden sm:inline-flex h-8 items-center justify-center rounded-lg px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          {language === 'vi' ? 'VI' : 'EN'}
        </button>

        {/* Divider */}
        <span
          className="mx-0.5 h-4 w-px hidden sm:block"
          style={{ background: 'var(--ui-border-strong)' }}
        />

        {/* Lunar-Style Account Pill & Popover */}
        <div ref={accountMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setAccountMenuOpen((o) => !o)}
            className="flex h-8 items-center gap-2 rounded-lg px-2 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{
              background: accountMenuOpen ? 'var(--ui-bg-hover)' : 'transparent',
              color: 'var(--ui-text-primary)',
            }}
          >
            <PlayerHeadAvatar
              username={activeAccount?.username}
              skinUrl={activeAccount?.skin_url}
              size={20}
            />
            <span className="hidden sm:inline max-w-[116px] truncate">
              {activeAccount
                ? activeAccount.username
                : language === 'vi'
                  ? 'Đăng nhập'
                  : 'Sign In'}
            </span>
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{
                background: activeAccount
                  ? 'var(--ui-success)'
                  : 'var(--ui-warning)',
              }}
            />
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 transition-transform ${accountMenuOpen ? 'rotate-180' : ''}`}
              style={{ color: 'var(--ui-text-muted)' }}
            />
          </button>

          {accountMenuOpen && (
            <div
              className="ui-popover-enter absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-xl p-1.5"
              style={{
                background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
                border: '1px solid var(--ui-border-strong)',
                boxShadow: 'var(--ui-shadow-popover)',
              }}
            >
              {/* Active account summary -> opens Profile page */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profile');
                  setAccountMenuOpen(false);
                }}
                title={language === 'vi' ? 'Mở hồ sơ & thống kê' : 'Open profile & stats'}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 mb-1 text-left transition-colors hover:bg-[var(--ui-bg-hover)]"
                style={{ background: 'var(--ui-bg-elevated)' }}
              >
                <PlayerHeadAvatar
                  username={activeAccount?.username}
                  skinUrl={activeAccount?.skin_url}
                  size={32}
                />
                <div className="min-w-0 flex-1">
                  <div
                    className="text-xs font-bold truncate"
                    style={{ color: 'var(--ui-text-primary)' }}
                  >
                    {activeAccount
                      ? activeAccount.username
                      : language === 'vi'
                        ? 'Chưa đăng nhập'
                        : 'Not Signed In'}
                  </div>
                  <div
                    className="text-[10px] flex items-center gap-1"
                    style={{ color: 'var(--ui-text-muted)' }}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        background: activeAccount
                          ? 'var(--ui-success)'
                          : 'var(--ui-warning)',
                      }}
                    />
                    {activeAccount ? 'Microsoft Licensed' : 'Microsoft Required'}
                  </div>
                </div>
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: 'var(--ui-text-muted)' }}
                />
              </button>

              {/* Quick Switch Accounts Trigger + Left Flyout (Lunar Client style) */}
              <div className="relative flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => setSwitcherOpen((v) => !v)}
                  onMouseEnter={() => setSwitcherOpen(true)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{
                    background: switcherOpen ? 'var(--ui-bg-hover)' : undefined,
                    color: 'var(--ui-text-primary)',
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Users className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
                    <span>{language === 'vi' ? 'Chuyển tài khoản' : 'Switch account'}</span>
                  </span>
                  <ChevronLeft className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
                </button>

                {switcherOpen && (
                  <div
                    className="ui-popover-enter absolute right-[calc(100%+8px)] top-0 z-50 w-64 rounded-xl p-1.5"
                    style={{
                      background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
                      border: '1px solid var(--ui-border-strong)',
                      boxShadow: 'var(--ui-shadow-popover)',
                    }}
                  >
                    <div
                      className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {language === 'vi'
                        ? `Tài khoản (${accounts.length})`
                        : `Accounts (${accounts.length})`}
                    </div>

                    <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto">
                      {accounts.map((acc) => {
                        const isCur = acc.id === activeAccount?.id;
                        return (
                          <div
                            key={acc.id}
                            className="group flex items-center justify-between gap-1 rounded-lg px-2 py-1.5 transition-colors hover:bg-[var(--ui-bg-hover)]"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActiveAccount(acc.id);
                                setSwitcherOpen(false);
                                setAccountMenuOpen(false);
                              }}
                              className="flex flex-1 items-center gap-2 min-w-0 text-left text-xs font-semibold"
                              style={{ color: 'var(--ui-text-primary)' }}
                            >
                              <PlayerHeadAvatar
                                username={acc.username}
                                skinUrl={acc.skin_url}
                                size={22}
                              />
                              <span className="truncate">{acc.username}</span>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              {isCur && (
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ background: 'var(--ui-success)' }}
                                />
                              )}
                              {accounts.length > 1 && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    removeAccount(acc.id);
                                  }}
                                  title={language === 'vi' ? 'Gỡ tài khoản' : 'Remove account'}
                                  aria-label={`Remove ${acc.username}`}
                                  className="opacity-0 group-hover:opacity-100 inline-flex h-5 w-5 items-center justify-center rounded hover:bg-red-500/20 text-red-400 transition-opacity"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div
                      className="mt-1 pt-1 flex flex-col gap-0.5"
                      style={{ borderTop: '1px solid var(--ui-border-color)' }}
                    >
                      <button
                        type="button"
                        disabled={addingPopup}
                        onClick={async () => {
                          setAddingPopup(true);
                          setSwitcherOpen(false);
                          setAccountMenuOpen(false);
                          try {
                            await loginMicrosoftPopup();
                          } catch {
                            // user closed popup or cancelled
                          } finally {
                            setAddingPopup(false);
                          }
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-50"
                        style={{ color: 'var(--ui-text-primary)' }}
                      >
                        {addingPopup ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                        ) : (
                          <AetheriumIcon name="create" className="h-4 w-4" />
                        )}
                        <span>{language === 'vi' ? 'Thêm tài khoản' : 'Add account'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          setSwitcherOpen(false);
                          setAccountMenuOpen(false);
                          setDeviceError(null);
                          try {
                            const data = await startMicrosoftLogin();
                            setDeviceModalData(data);
                            tauriClient.openExternalUrl(data.verification_uri).catch(() => {});
                            setDevicePolling(true);
                            await pollMicrosoftLogin(data.device_code);
                            setDeviceModalData(null);
                          } catch (err) {
                            setDeviceError(err instanceof Error ? err.message : String(err));
                          } finally {
                            setDevicePolling(false);
                          }
                        }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                        style={{ color: 'var(--ui-text-secondary)' }}
                      >
                        <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
                        <span>
                          {language === 'vi' ? 'Thêm tài khoản (bằng mã)' : 'Add account (code)'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Quick Navigation Links */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('accounts');
                    setAccountMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  <AetheriumIcon name="accounts" className="h-4 w-4" />
                  <span>
                    {language === 'vi'
                      ? 'Đổi skin / áo choàng'
                      : 'Skin & Cape Studio'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('instances');
                    setAccountMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  <AetheriumIcon name="instances" className="h-4 w-4" />
                  <span>
                    {language === 'vi' ? 'Quản lý Instances' : 'Manage Instances'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('console');
                    setAccountMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  <AetheriumIcon name="console" className="h-4 w-4" />
                  <span>
                    {language === 'vi' ? 'Console & Crash' : 'Console & Crash'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('settings');
                    setAccountMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  <AetheriumIcon name="settings" className="h-4 w-4" />
                  <span>
                    {language === 'vi' ? 'Cài đặt launcher' : 'Launcher Settings'}
                  </span>
                </button>

                {activeAccount && (
                  <button
                    type="button"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      removeAccount(activeAccount.id);
                    }}
                    className="mt-1 pt-2 flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold text-red-400 transition-colors hover:bg-red-500/15"
                    style={{ borderTop: '1px solid var(--ui-border-color)' }}
                  >
                    <LogOut className="h-3.5 w-3.5 shrink-0" />
                    <span>{language === 'vi' ? 'Đăng xuất' : 'Sign out'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Flat Borderless Native Window Controls */}
        <div className="flex items-center ml-1">
          <button
            type="button"
            onClick={() => tauriClient.windowMinimize()}
            title={language === 'vi' ? 'Thu nhỏ' : 'Minimize'}
            aria-label={language === 'vi' ? 'Thu nhỏ' : 'Minimize'}
            className="inline-flex h-8 w-9 items-center justify-center rounded-md transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleToggleMaximize}
            title={
              isMaximized
                ? language === 'vi'
                  ? 'Khôi phục'
                  : 'Restore'
                : language === 'vi'
                  ? 'Phóng to'
                  : 'Maximize'
            }
            aria-label={isMaximized ? 'Restore' : 'Maximize'}
            className="inline-flex h-8 w-9 items-center justify-center rounded-md transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            {isMaximized ? (
              <Copy className="h-3 w-3" />
            ) : (
              <Square className="h-3 w-3" />
            )}
          </button>

          <button
            type="button"
            onClick={() => tauriClient.windowClose()}
            title={language === 'vi' ? 'Đóng' : 'Close'}
            aria-label={language === 'vi' ? 'Đóng' : 'Close'}
            className="inline-flex h-8 w-9 items-center justify-center rounded-md transition-colors hover:bg-red-500 hover:text-white"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {createPortal(
        <>
          <CommandPaletteModal
            open={paletteOpen}
            onClose={() => setPaletteOpen(false)}
          />

          {deviceModalData && (
            <div
              className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
              role="dialog"
              aria-modal="true"
              data-no-drag
            >
              <div
                className="w-full max-w-[380px] rounded-2xl p-5 flex flex-col gap-3"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-strong)',
                  boxShadow: 'var(--ui-shadow-popover)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                    {language === 'vi' ? 'Thêm tài khoản Microsoft' : 'Add Microsoft Account'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDeviceModalData(null);
                      setDeviceError(null);
                    }}
                    className="opacity-70 hover:opacity-100"
                    aria-label="Close"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 rounded-lg px-3 py-2 text-center font-mono-tech text-lg font-extrabold tracking-[0.2em] select-text"
                    style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-accent)' }}
                  >
                    {deviceModalData.user_code}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(deviceModalData.user_code).catch(() => {});
                      setDeviceCopied(true);
                      setTimeout(() => setDeviceCopied(false), 1600);
                    }}
                    className="h-11 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                    style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-text-primary)' }}
                  >
                    {deviceCopied ? <Check className="h-3.5 w-3.5" /> : <AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                    <span>{deviceCopied ? 'OK' : language === 'vi' ? 'Chép' : 'Copy'}</span>
                  </button>
                </div>
                {deviceError && (
                  <div className="text-xs text-red-400">{deviceError}</div>
                )}
                <div className="flex items-center justify-between text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                  <span className="inline-flex items-center gap-1.5">
                    {devicePolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{language === 'vi' ? 'Đang chờ xác nhận...' : 'Waiting for confirmation...'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => tauriClient.openExternalUrl(deviceModalData.verification_uri)}
                    className="inline-flex items-center gap-1 font-semibold hover:underline"
                    style={{ color: 'var(--ui-accent)' }}
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>{language === 'vi' ? 'Mở lại' : 'Open'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </>,
        document.body
      )}
    </header>
  );
};
