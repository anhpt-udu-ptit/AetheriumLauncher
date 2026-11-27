import React, { useEffect, useRef } from 'react';
import { Globe, Menu, Server, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { translate } from '../../i18n';
import { useLauncherStore } from '../../store/useLauncherStore';
import { QuestSearchInput, UiverseBadge } from '../common/UiverseComponents';

export const Topbar: React.FC = () => {
  const searchRef = useRef<HTMLInputElement | null>(null);
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const globalSearchQuery = useLauncherStore((s) => s.globalSearchQuery);
  const setGlobalSearchQuery = useLauncherStore((s) => s.setGlobalSearchQuery);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const activeTab = useLauncherStore((s) => s.activeTab);
  const setMobileNavOpen = useLauncherStore((s) => s.setMobileNavOpen);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const settings = useLauncherStore((s) => s.settings);

  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && globalSearchQuery.trim()) {
      if (activeTab === 'dashboard') {
        setActiveTab('content');
      }
    }
  };

  const authBadge = (() => {
    if (!activeAccount) {
      return {
        label: translate(language, 'topbar.noAccount'),
        tone: 'neutral' as const,
        icon: <WifiOff className="h-3 w-3" />,
      };
    }
    if (activeAccount.account_type === 'Microsoft') {
      return {
        label: translate(language, 'topbar.onlineMode'),
        tone: 'success' as const,
        icon: <Wifi className="h-3 w-3" />,
      };
    }
    if (activeAccount.account_type === 'Offline') {
      return {
        label: translate(language, 'topbar.offlineMode'),
        tone: 'warning' as const,
        icon: <WifiOff className="h-3 w-3" />,
      };
    }
    return {
      label: `${translate(language, 'topbar.yggdrasilMode')} (${activeAccount.account_type})`,
      tone: 'accent' as const,
      icon: <ShieldCheck className="h-3 w-3" />,
    };
  })();

  const skinPort = settings.local_skin_server_port || 25585;

  return (
    <header
      className="relative z-10 flex h-16 shrink-0 items-center justify-between gap-2 sm:gap-4 px-3 sm:px-5 min-w-0"
      style={{
        background: 'var(--ui-bg-glass)',
        backdropFilter: 'var(--ui-backdrop-blur)',
        WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
        borderBottom: 'var(--ui-border-width) solid var(--ui-border-color)',
      }}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1 max-w-xl">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="ui-btn ui-btn-secondary h-9 w-9 p-0 shrink-0 md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Quest-Log Global Search */}
        <div className="flex-1 min-w-0">
          <QuestSearchInput
            ref={searchRef}
            id="topbar-global-search"
            name="globalSearch"
            value={globalSearchQuery}
            onChange={setGlobalSearchQuery}
            onKeyDown={handleSearchKeyDown}
            placeholder={translate(language, 'topbar.searchPlaceholder')}
            shortcutHint="Ctrl+K"
          />
        </div>
      </div>

      {/* Right Status Pills */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('accounts')}
          className="inline-flex h-9 items-center cursor-pointer transition-transform hover:scale-[1.02] max-w-[115px] sm:max-w-none"
          title="Account Mode"
        >
          <UiverseBadge
            tone={authBadge.tone}
            icon={authBadge.icon}
            className="h-9 px-2.5 sm:px-3 truncate"
          >
            <span className="truncate">{authBadge.label}</span>
          </UiverseBadge>
        </button>

        <UiverseBadge
          tone="secondary"
          icon={<Server className="h-3 w-3" />}
          className="hidden md:inline-flex h-9 px-3"
          title="Built-in Local Yggdrasil Skin & Session Server"
        >
          {translate(language, 'topbar.skinServerPort')}: :{skinPort}
        </UiverseBadge>

        <button
          type="button"
          onClick={() => setLanguage(language === 'vi' ? 'en' : 'vi')}
          className="ui-btn ui-btn-secondary h-9 px-3 text-xs font-mono-tech"
          aria-label="Toggle Language"
        >
          <Globe className="h-3.5 w-3.5" />
          <span>{language === 'vi' ? 'VI' : 'EN'}</span>
        </button>
      </div>
    </header>
  );
};
