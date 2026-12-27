import React, { Suspense, useEffect, useState } from 'react';
import { AetheriumBootSplash } from './components/common/AetheriumLogo';
import { AuthGateScreen } from './components/auth/AuthGateScreen';
import { ContextMenu } from './components/layout/ContextMenu';
import { CrashFixModal } from './components/layout/CrashFixModal';
import { CreateProfileModal } from './components/layout/CreateProfileModal';
import { DownloadTaskbar } from './components/layout/DownloadTaskbar';
import { RunningInstancesPill } from './components/layout/RunningInstancesPill';
import { SeasonalAmbientCanvas } from './components/layout/SeasonalAmbientCanvas';
import { Sidebar } from './components/layout/Sidebar';
import { UpdateModal } from './components/layout/UpdateModal';
import { WindowTitlebar } from './components/layout/WindowTitlebar';
import { translate } from './i18n';
import { useLauncherStore } from './store/useLauncherStore';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[Aetherium ErrorBoundary]', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="flex flex-1 min-h-0 items-center justify-center p-6"
          role="alert"
        >
          <div
            className="ui-card max-w-md w-full p-6 flex flex-col gap-3 text-center"
            style={{ color: 'var(--ui-text-primary)' }}
          >
            <h2 className="font-display text-base font-bold">
              Đã xảy ra lỗi hiển thị / Rendering Error
            </h2>
            <p className="text-xs break-words" style={{ color: 'var(--ui-text-secondary)' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ error: null })}
              className="ui-btn ui-btn-primary h-9 px-4 text-xs self-center"
            >
              Thử lại / Retry
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const DashboardPage = React.lazy(() =>
  import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })),
);
const ProfilePage = React.lazy(() =>
  import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })),
);
const InstancesPage = React.lazy(() =>
  import('./pages/InstancesPage').then((m) => ({ default: m.InstancesPage })),
);
const ServersPage = React.lazy(() =>
  import('./pages/ServersPage').then((m) => ({ default: m.ServersPage })),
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
const SettingsPage = React.lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const PageFallback: React.FC = () => (
  <div className="flex flex-1 min-h-0 items-center justify-center">
    <div
      className="ui-card px-5 py-3 text-sm font-medium"
      style={{ color: 'var(--ui-text-secondary)' }}
    >
      Loading...
    </div>
  </div>
);

export const App: React.FC = () => {
  const initialized = useLauncherStore((s) => s.initialized);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeTab = useLauncherStore((s) => s.activeTab);
  const language = useLauncherStore((s) => s.language);
  const initialize = useLauncherStore((s) => s.initialize);
  const currentMediaThumb = useLauncherStore((s) => s.currentMediaThumb);
  const isHibernating = useLauncherStore((s) => s.isHibernating);
  const [createModalOpen, setCreateModalOpen] = useState(false);

  useEffect(() => {
    initialize();
  }, [initialize]);

  useEffect(() => {
    document.documentElement.lang = language;
    document.title =
      translate(language, 'app.windowTitle') || 'Aetherium Launcher';
  }, [language]);

  const renderActivePage = () => {
    switch (activeTab) {
      case 'dashboard':
        return <DashboardPage onOpenCreateModal={() => setCreateModalOpen(true)} />;
      case 'profile':
        return <ProfilePage />;
      case 'instances':
        return <InstancesPage />;
      case 'servers':
        return <ServersPage />;
      case 'content':
        return <ContentBrowserPage />;
      case 'accounts':
        return <AccountsSkinPage />;
      case 'console':
        return <ConsoleLogsPage />;
      case 'settings':
        return <SettingsPage />;
      default:
        return <DashboardPage onOpenCreateModal={() => setCreateModalOpen(true)} />;
    }
  };

  const showAuthGate = initialized && accounts.length === 0;

  return (
    <div className="ui-grid-bg relative flex h-screen w-screen flex-col overflow-hidden">
      {/* Startup Brand Splash (mounted once at top level so login transition never replays it) */}
      <AetheriumBootSplash />

      {/* Live Playing Media Cover Art Blurred Backdrop (sits behind wallpaper & app chrome) */}
      {!showAuthGate && !isHibernating && currentMediaThumb && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden transition-opacity duration-700"
        >
          <img
            src={currentMediaThumb}
            alt=""
            className="h-full w-full scale-125 object-cover opacity-30 blur-3xl saturate-150"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(ellipse 90% 80% at 50% 0%, transparent 0%, var(--ui-bg-canvas) 95%)',
            }}
          />
        </div>
      )}

      {/* Custom User Wallpaper Layer */}
      {!showAuthGate && <div className="ui-wallpaper-layer" aria-hidden="true" />}

      {/* 4-Season Ambient Particle Engine (auto-paused in game / hidden tab / reduced motion) */}
      <SeasonalAmbientCanvas />

      {!initialized ? (
        <div className="flex flex-1 min-h-0 items-center justify-center">
          <div
            className="ui-card px-5 py-3 text-sm font-medium"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            {language === 'vi' ? 'Đang khởi tạo...' : 'Initializing...'}
          </div>
        </div>
      ) : showAuthGate ? (
        <AuthGateScreen />
      ) : (
        <>
          {/* Single Unified 46px Frameless Titlebar + Top Navigation Chrome */}
          <WindowTitlebar />

          {/* Body: Slim 64px Icon Rail + Spacious Main Canvas */}
          <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
            <Sidebar onOpenCreateModal={() => setCreateModalOpen(true)} />

            <main className="flex-1 min-w-0 min-h-0 overflow-hidden px-3 py-3 sm:px-5 sm:py-4">
              <div className="mx-auto flex h-full w-full max-w-[1680px] min-h-0 flex-col">
                <div key={activeTab} className="ui-page-enter flex h-full min-h-0 flex-col">
                  <AppErrorBoundary>
                    <Suspense fallback={<PageFallback />}>{renderActivePage()}</Suspense>
                  </AppErrorBoundary>
                </div>
              </div>
            </main>
          </div>

          {/* Floating Download / Launch / Crash Status Pill (hidden when idle) */}
          <DownloadTaskbar />

          {/* Floating Running Instances Pill (shown while Minecraft is running) */}
          <RunningInstancesPill />

          {/* Quick Create Profile Modal */}
          <CreateProfileModal
            open={createModalOpen}
            onClose={() => setCreateModalOpen(false)}
          />

          {/* Auto-Updater Modal */}
          <UpdateModal />

          {/* Smart Crash & Mod Incompatibility Auto-Fix Modal */}
          <CrashFixModal />

          {/* Custom Theme-Synced Context Menu */}
          <ContextMenu />
        </>
      )}
    </div>
  );
};

export default App;
