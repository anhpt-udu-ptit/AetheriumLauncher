import React, { Suspense, useEffect } from 'react';
import { AetheriumBootSplash } from './components/common/AetheriumLogo';
import { ContextMenu } from './components/layout/ContextMenu';
import { DownloadTaskbar } from './components/layout/DownloadTaskbar';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { UpdateModal } from './components/layout/UpdateModal';
import { WindowTitlebar } from './components/layout/WindowTitlebar';
import { translate } from './i18n';
import { useLauncherStore } from './store/useLauncherStore';

const DashboardPage = React.lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const InstancesPage = React.lazy(() =>
  import('./pages/InstancesPage').then((m) => ({ default: m.InstancesPage })),
);
const BedrockPage = React.lazy(() =>
  import('./pages/BedrockPage').then((m) => ({ default: m.BedrockPage })),
);
const ServersPage = React.lazy(() =>
  import('./pages/ServersPage').then((m) => ({ default: m.ServersPage })),
);
const McToolsPage = React.lazy(() =>
  import('./pages/McToolsPage').then((m) => ({ default: m.McToolsPage })),
);
const ContentBrowserPage = React.lazy(() =>
  import('./pages/ContentBrowserPage').then((m) => ({
    default: m.ContentBrowserPage,
  })),
);
const AccountsSkinPage = React.lazy(() =>
  import('./pages/AccountsSkinPage').then((m) => ({
    default: m.AccountsSkinPage,
  })),
);
const ConsoleLogsPage = React.lazy(() =>
  import('./pages/ConsoleLogsPage').then((m) => ({
    default: m.ConsoleLogsPage,
  })),
);
const ThemeStudioPage = React.lazy(() =>
  import('./pages/ThemeStudioPage').then((m) => ({
    default: m.ThemeStudioPage,
  })),
);
const SettingsPage = React.lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PageFallback: React.FC = () => (
  <div className="flex h-64 items-center justify-center">
    <div
      className="ui-card px-5 py-3 text-sm font-medium"
      style={{ color: 'var(--ui-text-secondary)' }}
    >
      Loading...
    </div>
  </div>
);

export const App: React.FC = () => {
  const activeTab = useLauncherStore((s) => s.activeTab);
  const language = useLauncherStore((s) => s.language);
  const initialize = useLauncherStore((s) => s.initialize);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    document.title =
      translate(language, 'app.windowTitle') || 'Aetherium Launcher';
  }, [language]);

  const renderActivePage = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardPage />;
      case 'instances':
        return <InstancesPage />;
      case 'bedrock':
        return <BedrockPage />;
      case 'servers':
        return <ServersPage />;
      case 'mc-tools':
        return <McToolsPage />;
      case 'content':
        return <ContentBrowserPage />;
      case 'accounts':
        return <AccountsSkinPage />;
      case 'console':
        return <ConsoleLogsPage />;
      case 'theme-studio':
        return <ThemeStudioPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <div className="ui-grid-bg relative flex h-screen w-screen flex-col overflow-hidden">
      {/* Startup Brand Splash */}
      <AetheriumBootSplash />

      {/* Custom User Wallpaper Layer */}
      <div className="ui-wallpaper-layer" aria-hidden="true" />

      {/* Custom Frameless Window Titlebar */}
      <WindowTitlebar />

      {/* Body: Left Sidebar + Main Content Shell */}
      <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <Topbar />

          <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-5 md:p-6">
            <div className="mx-auto max-w-7xl">
              <Suspense fallback={<PageFallback />}>{renderActivePage()}</Suspense>
            </div>
          </main>

          <DownloadTaskbar />
        </div>
      </div>

      {/* Auto-Updater Modal */}
      <UpdateModal />

      {/* Custom Theme-Synced Context Menu (replaces browser Inspect menu) */}
      <ContextMenu />
    </div>
  );
};

export default App;
