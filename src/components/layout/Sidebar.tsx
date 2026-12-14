import React, { useEffect } from 'react';
import clsx from 'clsx';
import {
  Gamepad2,
  Home,
  Layers,
  Package,
  Palette,
  Server,
  Settings,
  Shield,
  Terminal,
  UserCheck,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { translate } from '../../i18n';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { NavTabId } from '../../types';
import { UiverseBadge } from '../common/UiverseComponents';
import { AetheriumLogo } from '../common/AetheriumLogo';

const NAV_ITEMS: Array<{
  id: NavTabId;
  labelKey: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', labelKey: 'nav.dashboard', icon: Home },
  { id: 'instances', labelKey: 'nav.instances', icon: Layers },
  { id: 'bedrock', labelKey: 'nav.bedrock', icon: Gamepad2 },
  { id: 'servers', labelKey: 'nav.servers', icon: Server },
  { id: 'mc-tools', labelKey: 'nav.mcTools', icon: Wrench },
  { id: 'content', labelKey: 'nav.content', icon: Package },
  { id: 'accounts', labelKey: 'nav.accounts', icon: UserCheck },
  { id: 'console', labelKey: 'nav.console', icon: Terminal },
  { id: 'theme-studio', labelKey: 'nav.themeStudio', icon: Palette },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings },
];

export const Sidebar: React.FC = () => {
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const mobileNavOpen = useLauncherStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useLauncherStore((s) => s.setMobileNavOpen);
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const latestCrash = useLauncherStore((s) => s.latestCrash);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, setMobileNavOpen]);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  const asideStyle: React.CSSProperties = {
    background: 'var(--ui-bg-surface)',
    backdropFilter: 'var(--ui-backdrop-blur)',
    WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
    borderRight: 'var(--ui-border-width) solid var(--ui-border-color)',
  };

  const renderSidebarInner = (isMobileDrawer: boolean) => (
    <>
      <div className="flex flex-col gap-4 min-h-0 overflow-y-auto">
        {/* Brand Header */}
        <div
          className="px-2 py-2 flex items-center justify-between gap-2"
          style={{
            borderBottom: '1px solid var(--ui-border-color)',
            paddingBottom: '0.85rem',
          }}
        >
          <AetheriumLogo
            kitId={activeKit}
            size="md"
            showWordmark
            showSubtitle
            subtitleText={translate(language, 'app.subtitle')}
            interactive
            onClick={() => setActiveTab('settings')}
            title={
              language === 'vi'
                ? 'Aetherium — Nhấn để mở Cài đặt & Giao diện'
                : 'Aetherium — Click to open Settings & Themes'
            }
            className="flex-1 min-w-0"
          />
          {isMobileDrawer && (
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="ui-btn ui-btn-ghost h-8 w-8 p-0 shrink-0"
              aria-label="Close navigation menu"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Navigation Links */}
        <nav className="flex flex-col gap-1.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const showCrashDot = item.id === 'console' && latestCrash !== null;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={clsx(
                  'group flex min-h-[42px] w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-sm font-medium transition-all',
                  isActive ? 'ui-btn-primary' : 'ui-btn-ghost',
                )}
                style={{
                  borderRadius: 'var(--ui-radius-control)',
                  borderWidth: isActive ? 'var(--ui-border-width)' : '1px',
                  borderStyle: 'solid',
                  borderColor: isActive
                    ? 'var(--ui-border-strong)'
                    : 'transparent',
                  boxShadow: isActive ? 'var(--ui-shadow-control)' : 'none',
                  fontFamily: isActive
                    ? 'var(--ui-font-display)'
                    : 'var(--ui-font-body)',
                }}
              >
                <span className="flex items-center gap-2.5 min-w-0 leading-none">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate text-[13px] leading-snug">
                    {translate(language, item.labelKey)}
                  </span>
                </span>
                {showCrashDot && (
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full animate-pulse"
                    style={{ background: 'var(--ui-danger)' }}
                    title="Crash Detected"
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom Controls: Active Account Pill */}
      <div className="flex flex-col gap-2.5 pt-3 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className="ui-pill-surface flex min-h-[52px] items-center justify-between gap-2.5 px-3 py-2 text-left transition-all hover:brightness-105"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-8 w-8 shrink-0 items-center justify-center font-display text-xs font-bold uppercase"
              style={{
                background: 'var(--ui-accent)',
                color: 'var(--ui-accent-contrast)',
                borderRadius: 'var(--ui-radius-control)',
              }}
            >
              {activeAccount ? activeAccount.username.slice(0, 2) : 'MC'}
            </div>
            <div className="min-w-0">
              <div
                className="text-xs font-semibold truncate"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeAccount
                  ? activeAccount.username
                  : translate(language, 'topbar.noAccount')}
              </div>
              <div className="flex items-center gap-1 mt-0.5">
                {activeAccount?.account_type === 'Microsoft' ? (
                  <Wifi
                    className="h-3 w-3 shrink-0"
                    style={{ color: 'var(--ui-success)' }}
                  />
                ) : activeAccount?.account_type === 'Offline' ? (
                  <WifiOff
                    className="h-3 w-3 shrink-0"
                    style={{ color: 'var(--ui-accent-secondary)' }}
                  />
                ) : (
                  <Shield
                    className="h-3 w-3 shrink-0"
                    style={{ color: 'var(--ui-accent)' }}
                  />
                )}
                <span
                  className="font-mono-tech text-[10px] truncate"
                  style={{ color: 'var(--ui-text-muted)' }}
                >
                  {activeAccount ? activeAccount.account_type : 'Guest'}
                </span>
              </div>
            </div>
          </div>
          {activeAccount?.local_skin_enabled && (
            <UiverseBadge tone="accent" className="text-[10px] px-1.5 py-0.5">
              SKIN
            </UiverseBadge>
          )}
        </button>
      </div>
    </>
  );

  return (
    <>
      <aside
        className="relative z-10 hidden md:flex h-full w-64 shrink-0 flex-col justify-between p-3.5 select-none"
        style={asideStyle}
      >
        {renderSidebarInner(false)}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true" aria-label="Navigation Menu">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            className="relative z-10 flex h-full w-64 max-w-[82vw] flex-col justify-between p-3.5 select-none shadow-2xl"
            style={asideStyle}
          >
            {renderSidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
};
