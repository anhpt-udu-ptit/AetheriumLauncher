import React from 'react';
import clsx from 'clsx';
import {
  Home,
  Layers,
  Package,
  Settings,
  Shield,
  Terminal,
  UserCheck,
  Wifi,
  WifiOff,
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
  { id: 'content', labelKey: 'nav.content', icon: Package },
  { id: 'accounts', labelKey: 'nav.accounts', icon: UserCheck },
  { id: 'console', labelKey: 'nav.console', icon: Terminal },
  { id: 'settings', labelKey: 'nav.settings', icon: Settings },
];

export const Sidebar: React.FC = () => {
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const latestCrash = useLauncherStore((s) => s.latestCrash);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  return (
    <aside
      className="relative z-10 flex h-full w-64 shrink-0 flex-col justify-between p-3.5 select-none"
      style={{
        background: 'var(--ui-bg-surface)',
        backdropFilter: 'var(--ui-backdrop-blur)',
        WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
        borderRight: 'var(--ui-border-width) solid var(--ui-border-color)',
      }}
    >
      <div className="flex flex-col gap-4">
        {/* Brand Header */}
        <div
          className="px-2 py-2"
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
            className="w-full"
          />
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
      <div className="flex flex-col gap-2.5 pt-3">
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
    </aside>
  );
};
