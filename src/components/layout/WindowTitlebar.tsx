import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Layers,
  Menu,
  Minus,
  Moon,
  Search,
  Settings,
  Square,
  Sun,
  Terminal,
  User,
  X,
} from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { NavTabId } from '../../types';
import { AetheriumLogo } from '../common/AetheriumLogo';

const TAB_LABELS: Record<NavTabId, { vi: string; en: string }> = {
  dashboard: { vi: 'Launchpad', en: 'Launchpad' },
  instances: { vi: 'Instances', en: 'Instances' },
  content: { vi: 'Khám phá / Mods', en: 'Discover / Mods' },
  servers: { vi: 'Máy chủ', en: 'Servers' },
  accounts: { vi: 'Tài khoản & Skin', en: 'Accounts & Skin' },
  console: { vi: 'Console', en: 'Console' },
  settings: { vi: 'Cài đặt', en: 'Settings' },
};

export const PlayerHeadAvatar: React.FC<{
  username?: string | null;
  size?: number;
  className?: string;
}> = ({ username, size = 22, className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [username]);

  if (username && !imgFailed) {
    return (
      <img
        src={`https://mc-heads.net/avatar/${encodeURIComponent(username)}/${size * 2}`}
        alt={username}
        width={size}
        height={size}
        onError={() => setImgFailed(true)}
        className={`rounded-[5px] object-cover shrink-0 ${className}`}
        style={{ width: size, height: size, imageRendering: 'pixelated' }}
      />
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
      {username ? username.slice(0, 1) : <User className="h-3 w-3" />}
    </span>
  );
};

export const WindowTitlebar: React.FC = () => {
  const activeKit = useLauncherStore((s) => s.activeKit);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const setMobileNavOpen = useLauncherStore((s) => s.setMobileNavOpen);
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const globalSearchQuery = useLauncherStore((s) => s.globalSearchQuery);
  const setGlobalSearchQuery = useLauncherStore((s) => s.setGlobalSearchQuery);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const setActiveAccount = useLauncherStore((s) => s.setActiveAccount);
  const updateInfo = useLauncherStore((s) => s.updateInfo);
  const setUpdateModalOpen = useLauncherStore((s) => s.setUpdateModalOpen);

  const [isMaximized, setIsMaximized] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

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
        searchRef.current?.focus();
      }
      if (e.key === 'Escape' && accountMenuOpen) {
        setAccountMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountMenuOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(e.target as Node)
      ) {
        setAccountMenuOpen(false);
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

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && globalSearchQuery.trim()) {
      if (activeTab === 'dashboard' || activeTab === 'settings') {
        setActiveTab('content');
      }
    }
  };

  const isLight = activeKit === 'aether-pearl';
  const sectionLabel = TAB_LABELS[activeTab]?.[language] ?? 'Launchpad';

  return (
    <header
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={handleToggleMaximize}
      className="relative z-30 flex h-[46px] shrink-0 items-center justify-between gap-2 px-3 select-none"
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
            <ArrowUpCircle className="h-3 w-3" />
            <span>v{updateInfo.latest_version}</span>
          </button>
        )}
      </div>

      {/* Right: Search + Utilities + Account Pill + Flat Window Controls */}
      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0" data-no-drag>
        {/* Compact Expandable Search */}
        <div
          className="hidden md:flex items-center gap-1.5 h-8 rounded-lg px-2.5 transition-all"
          style={{
            width: searchFocused || globalSearchQuery ? 230 : 176,
            background:
              searchFocused || globalSearchQuery
                ? 'var(--ui-bg-hover)'
                : 'var(--ui-bg-surface)',
            border: `1px solid ${searchFocused ? 'var(--ui-border-strong)' : 'var(--ui-border-color)'}`,
          }}
        >
          <Search
            className="h-3.5 w-3.5 shrink-0"
            style={{ color: 'var(--ui-text-muted)' }}
          />
          <input
            ref={searchRef}
            id="titlebar-global-search"
            name="globalSearch"
            type="text"
            value={globalSearchQuery}
            onChange={(e) => setGlobalSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            placeholder={language === 'vi' ? 'Tìm kiếm...' : 'Search...'}
            aria-label={language === 'vi' ? 'Tìm kiếm toàn cục' : 'Global search'}
            className="w-full bg-transparent text-xs outline-none border-0"
            style={{ color: 'var(--ui-text-primary)' }}
          />
          {globalSearchQuery ? (
            <button
              type="button"
              onClick={() => setGlobalSearchQuery('')}
              className="p-0.5 rounded hover:bg-white/10"
              style={{ color: 'var(--ui-text-muted)' }}
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          ) : (
            <kbd
              className="font-mono-tech text-[9px] px-1 py-0.5 rounded whitespace-nowrap"
              style={{
                color: 'var(--ui-text-muted)',
                background: 'var(--ui-bg-elevated)',
              }}
            >
              Ctrl K
            </kbd>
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
          {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>

        {/* Language Toggle */}
        <button
          type="button"
          onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
          title={language === 'vi' ? 'Đổi ngôn ngữ' : 'Switch language'}
          aria-label="Toggle language"
          className="inline-flex h-8 items-center justify-center rounded-lg px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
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
            <PlayerHeadAvatar username={activeAccount?.username} size={20} />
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
              className="absolute right-0 top-[calc(100%+6px)] z-50 w-64 rounded-xl p-1.5 shadow-2xl"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-strong)',
              }}
            >
              {/* Active account summary */}
              <div
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 mb-1"
                style={{ background: 'var(--ui-bg-elevated)' }}
              >
                <PlayerHeadAvatar username={activeAccount?.username} size={32} />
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
              </div>

              {/* Quick Switch Accounts */}
              {accounts.length > 1 && (
                <div
                  className="mb-1 pb-1"
                  style={{ borderBottom: '1px solid var(--ui-border-color)' }}
                >
                  <div
                    className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--ui-text-muted)' }}
                  >
                    {language === 'vi' ? 'Chuyển tài khoản' : 'Switch Account'}
                  </div>
                  {accounts.map((acc) => {
                    const isCur = acc.id === activeAccount?.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => {
                          setActiveAccount(acc.id);
                          setAccountMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs transition-colors hover:bg-[var(--ui-bg-hover)]"
                        style={{ color: 'var(--ui-text-primary)' }}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <PlayerHeadAvatar username={acc.username} size={18} />
                          <span className="truncate">{acc.username}</span>
                        </span>
                        {isCur && (
                          <Check
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: 'var(--ui-success)' }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Quick Navigation Links */}
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('accounts');
                    setAccountMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  <User className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-muted)' }} />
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
                  <Layers className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-muted)' }} />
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
                  <Terminal className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-muted)' }} />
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
                  <Settings className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-muted)' }} />
                  <span>
                    {language === 'vi' ? 'Cài đặt launcher' : 'Launcher Settings'}
                  </span>
                </button>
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
    </header>
  );
};
