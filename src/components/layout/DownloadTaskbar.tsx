import React from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  DownloadCloud,
  Terminal,
} from 'lucide-react';
import { translate } from '../../i18n';
import { useLauncherStore } from '../../store/useLauncherStore';

function formatSpeed(bps: number): string {
  if (bps <= 0) return '0 B/s';
  if (bps >= 1_048_576) return `${(bps / 1_048_576).toFixed(1)} MB/s`;
  if (bps >= 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${bps} B/s`;
}

export const DownloadTaskbar: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const downloads = useLauncherStore((s) => s.downloads);
  const latestCrash = useLauncherStore((s) => s.latestCrash);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);

  const activeTask =
    downloads.find(
      (d) => d.status === 'downloading' || d.status === 'verifying',
    ) ?? downloads[0] ?? null;

  const progressPct = activeTask
    ? activeTask.total_bytes > 0
      ? Math.min(
          100,
          Math.round(
            (activeTask.bytes_downloaded / activeTask.total_bytes) * 100,
          ),
        )
      : activeTask.total_files > 0
        ? Math.min(
            100,
            Math.round(
              (activeTask.completed_files / activeTask.total_files) * 100,
            ),
          )
        : 100
    : 0;

  return (
    <footer
      className="relative z-10 flex h-10 shrink-0 items-center justify-between gap-4 px-5 text-xs"
      style={{
        background: 'var(--ui-bg-surface)',
        backdropFilter: 'var(--ui-backdrop-blur)',
        WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
        borderTop: 'var(--ui-border-width) solid var(--ui-border-color)',
        color: 'var(--ui-text-secondary)',
      }}
    >
      {/* Left: Task Status */}
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {activeTask ? (
          <>
            {activeTask.status === 'completed' ? (
              <CheckCircle2
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: 'var(--ui-success)' }}
              />
            ) : (
              <DownloadCloud
                className="h-3.5 w-3.5 shrink-0 animate-bounce"
                style={{ color: 'var(--ui-accent)' }}
              />
            )}
            <span
              className="font-medium truncate max-w-[240px]"
              style={{ color: 'var(--ui-text-primary)' }}
            >
              {activeTask.title}
            </span>
            <div
              className="hidden sm:block w-36 h-1.5 overflow-hidden shrink-0"
              style={{
                background: 'var(--ui-bg-elevated)',
                borderRadius: 'var(--ui-radius-pill)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              <div
                className="h-full transition-all duration-300"
                style={{
                  width: `${progressPct}%`,
                  background:
                    activeTask.status === 'error'
                      ? 'var(--ui-danger)'
                      : 'var(--ui-accent)',
                }}
              />
            </div>
            <span className="font-mono-tech text-[11px] shrink-0">
              {activeTask.completed_files}/{activeTask.total_files} •{' '}
              {progressPct}%
              {activeTask.speed_bps > 0
                ? ` • ${formatSpeed(activeTask.speed_bps)}`
                : ''}
            </span>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Activity
              className="h-3.5 w-3.5 shrink-0"
              style={{
                color: isLaunching
                  ? 'var(--ui-accent)'
                  : 'var(--ui-success)',
              }}
            />
            <span className="font-mono-tech text-[11px]">
              {isLaunching
                ? translate(language, 'dashboard.launching')
                : translate(language, 'taskbar.idle')}
            </span>
          </div>
        )}
      </div>

      {/* Right: Crash Indicator & Console Link */}
      <div className="flex items-center gap-3 shrink-0">
        {latestCrash && (
          <button
            type="button"
            onClick={() => setActiveTab('console')}
            className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] font-semibold hover:underline"
            style={{ color: 'var(--ui-danger)' }}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>{latestCrash.category}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('console')}
          className="inline-flex items-center gap-1.5 font-mono-tech text-[11px] hover:underline"
          style={{ color: 'var(--ui-text-primary)' }}
        >
          <Terminal className="h-3.5 w-3.5" />
          <span>{translate(language, 'taskbar.logsLink')}</span>
        </button>
      </div>
    </footer>
  );
};
