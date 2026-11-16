import React, { useEffect } from 'react';
import { AetheriumBootSplash } from './components/common/AetheriumLogo';
import { DownloadTaskbar } from './components/layout/DownloadTaskbar';
import { Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { WindowTitlebar } from './components/layout/WindowTitlebar';
import { translate } from './i18n';
import { AccountsSkinPage } from './pages/AccountsSkinPage';
import { ConsoleLogsPage } from './pages/ConsoleLogsPage';
import { ContentBrowserPage } from './pages/ContentBrowserPage';
import { DashboardPage } from './pages/DashboardPage';
import { InstancesPage } from './pages/InstancesPage';
import { SettingsPage } from './pages/SettingsPage';
import { useLauncherStore } from './store/useLauncherStore';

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
      case 'content':
        return <ContentBrowserPage />;
      case 'accounts':
        return <AccountsSkinPage />;
      case 'console':
        return <ConsoleLogsPage />;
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

          <main className="flex-1 overflow-y-auto overflow-x-hidden p-5 md:p-6">
            <div className="mx-auto max-w-7xl">{renderActivePage()}</div>
          </main>

          <DownloadTaskbar />
        </div>
      </div>
    </div>
  );
};

export default App;
