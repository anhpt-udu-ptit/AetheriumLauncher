import React, { useEffect } from 'react';
import clsx from 'clsx';
import {
  Gamepad2,
  Globe,
  Package,
  PlusCircle,
  Rocket,
  Settings,
  Terminal,
  User,
  X,
} from 'lucide-react';
import { translate } from '../../i18n';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { NavTabId } from '../../types';

const NAV_ITEMS: Array<{
  id: NavTabId;
  labelKey: string;
  labelVi: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', labelKey: 'nav.dashboard', labelVi: 'Launchpad', labelEn: 'Launchpad', icon: Rocket },
  { id: 'instances', labelKey: 'nav.instances', labelVi: 'Instances', labelEn: 'Instances', icon: Gamepad2 },
  { id: 'content', labelKey: 'nav.content', labelVi: 'Mods & Modpacks', labelEn: 'Mods & Modpacks', icon: Package },
  { id: 'servers', labelKey: 'nav.servers', labelVi: 'Máy chủ', labelEn: 'Servers', icon: Globe },
  { id: 'accounts', labelKey: 'nav.accounts', labelVi: 'Tài khoản & Skin', labelEn: 'Accounts & Skin', icon: User },
  { id: 'console', labelKey: 'nav.console', labelVi: 'Console & Crash', labelEn: 'Console & Crash', icon: Terminal },
];

export interface SidebarProps {
  onOpenCreateModal?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onOpenCreateModal }) => {
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const mobileNavOpen = useLauncherStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useLauncherStore((s) => s.setMobileNavOpen);
  const language = useLauncherStore((s) => s.language);
  const latestCrash = useLauncherStore((s) => s.latestCrash);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, setMobileNavOpen]);

  const railStyle: React.CSSProperties = {
    background: 'var(--ui-bg-rail)',
    borderRight: '1px solid var(--ui-border-color)',
  };

  const renderDesktopRailButton = (
    id: NavTabId | 'create',
    label: string,
    Icon: React.ComponentType<{ className?: string }>,
    isActive: boolean,
    onClick: () => void,
    showDot = false,
  ) => {
    const isContentHighlight = id === 'content';
    return (
    <div key={id} className="group relative flex w-full items-center justify-center">
      {isActive && (
        <span
          className="absolute left-0 h-5 w-[3px] rounded-r-full transition-all duration-200"
          style={{
            background: isContentHighlight ? 'var(--ui-accent)' : 'var(--ui-text-primary)',
            boxShadow: '0 0 10px rgba(56, 189, 248, 0.35)',
          }}
        />
      )}
      <button
        type="button"
        onClick={onClick}
        aria-label={label}
        title={label}
        className={clsx(
          'relative flex h-11 w-11 items-center justify-center rounded-xl transition-all duration-150',
          isActive
            ? 'shadow-sm'
            : 'hover:bg-[var(--ui-bg-hover)] hover:scale-105 active:scale-95',
        )}
        style={{
          background: isActive
            ? isContentHighlight
              ? 'var(--ui-accent-soft)'
              : 'var(--ui-bg-hover)'
            : isContentHighlight
              ? 'var(--ui-accent-soft)'
              : undefined,
          color: isActive
            ? isContentHighlight
              ? 'var(--ui-accent)'
              : 'var(--ui-text-primary)'
            : isContentHighlight
              ? 'var(--ui-accent)'
              : 'var(--ui-text-secondary)',
          border: isContentHighlight
            ? isActive
              ? '1px solid var(--ui-accent)'
              : '1px solid rgba(56, 189, 248, 0.24)'
            : undefined,
        }}
      >
        <Icon className="h-[19px] w-[19px]" />
        {showDot && (
          <span
            className="absolute top-2 right-2 h-2 w-2 rounded-full animate-pulse"
            style={{ background: 'var(--ui-danger)' }}
          />
        )}
      </button>

      {/* Instant right-side tooltip */}
      <span
        className="pointer-events-none absolute left-[calc(100%+10px)] z-50 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-medium opacity-0 -translate-x-1 shadow-xl transition-all duration-150 group-hover:opacity-100 group-hover:translate-x-0"
        style={{
          background: 'var(--ui-bg-elevated)',
          color: 'var(--ui-text-primary)',
          border: '1px solid var(--ui-border-strong)',
        }}
      >
        {label}
      </span>
    </div>
    );
  };

  return (
    <>
      {/* Desktop Ultra-Slim 64px Icon Rail */}
      <aside
        className="relative z-20 hidden md:flex h-full w-[64px] shrink-0 flex-col items-center justify-between py-3 select-none"
        style={railStyle}
      >
        <nav className="flex w-full flex-col items-center gap-1.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) =>
            renderDesktopRailButton(
              item.id,
              language === 'vi' ? item.labelVi : item.labelEn,
              item.icon,
              activeTab === item.id,
              () => setActiveTab(item.id),
              item.id === 'console' && latestCrash !== null,
            ),
          )}
        </nav>

        <div className="flex w-full flex-col items-center gap-1.5 pt-3">
          {renderDesktopRailButton(
            'create',
            language === 'vi' ? 'Tạo hồ sơ mới' : 'Create Profile',
            PlusCircle,
            false,
            () => {
              if (onOpenCreateModal) onOpenCreateModal();
              else setActiveTab('instances');
            },
          )}
          {renderDesktopRailButton(
            'settings',
            language === 'vi' ? 'Cài đặt' : 'Settings',
            Settings,
            activeTab === 'settings',
            () => setActiveTab('settings'),
          )}
        </div>
      </aside>

      {/* Mobile Drawer Fallback */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation Menu"
        >
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside
            className="relative z-10 flex h-full w-64 max-w-[80vw] flex-col justify-between p-4 select-none shadow-2xl"
            style={railStyle}
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--ui-border-color)' }}>
                <span className="font-display text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                  Aetherium
                </span>
                <button
                  type="button"
                  onClick={() => setMobileNavOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--ui-bg-hover)]"
                  style={{ color: 'var(--ui-text-secondary)' }}
                  aria-label="Close navigation menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <nav className="flex flex-col gap-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors"
                      style={{
                        background: isActive ? 'var(--ui-bg-hover)' : 'transparent',
                        color: isActive ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                      }}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{translate(language, item.labelKey)}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-col gap-1 pt-3" style={{ borderTop: '1px solid var(--ui-border-color)' }}>
              <button
                type="button"
                onClick={() => {
                  setMobileNavOpen(false);
                  if (onOpenCreateModal) onOpenCreateModal();
                  else setActiveTab('instances');
                }}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-[var(--ui-bg-hover)]"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                <PlusCircle className="h-4 w-4 shrink-0" />
                <span>{language === 'vi' ? 'Tạo hồ sơ mới' : 'Create Profile'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium"
                style={{
                  background: activeTab === 'settings' ? 'var(--ui-bg-hover)' : 'transparent',
                  color: activeTab === 'settings' ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                }}
              >
                <Settings className="h-4 w-4 shrink-0" />
                <span>{translate(language, 'nav.settings')}</span>
              </button>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
