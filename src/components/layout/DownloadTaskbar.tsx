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
    ) ?? null;

  // Render nothing when idle — zero wasted screen space
  if (!activeTask && !isLaunching && !latestCrash) {
    return null;
  }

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
    <div
      className="ui-popover-enter fixed bottom-4 right-4 z-40 flex items-center gap-3 rounded-xl px-4 py-2.5 text-xs shadow-2xl max-w-[440px]"
      style={{
        background: 'var(--ui-bg-surface)',
        border: '1px solid var(--ui-border-strong)',
        color: 'var(--ui-text-secondary)',
      }}
    >
      {activeTask ? (
        <>
          {activeTask.status === 'completed' ? (
            <CheckCircle2
              className="h-4 w-4 shrink-0"
              style={{ color: 'var(--ui-success)' }}
            />
          ) : (
            <DownloadCloud
              className="h-4 w-4 shrink-0 animate-pulse"
              style={{ color: 'var(--ui-play-to)' }}
            />
          )}
          <div className="flex flex-col gap-1 min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span
                className="font-semibold truncate"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {activeTask.title}
              </span>
              <span className="font-mono-tech text-[10px] shrink-0">
                {progressPct}%
                {activeTask.speed_bps > 0
                  ? ` • ${formatSpeed(activeTask.speed_bps)}`
                  : ''}
              </span>
            </div>
            <div
              className="h-1.5 w-full overflow-hidden rounded-full"
              style={{ background: 'var(--ui-bg-hover)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progressPct}%`,
                  background:
                    activeTask.status === 'error'
                      ? 'var(--ui-danger)'
                      : 'var(--ui-play-to)',
                }}
              />
            </div>
          </div>
        </>
      ) : isLaunching ? (
        <div className="flex items-center gap-2">
          <Activity
            className="h-4 w-4 shrink-0 animate-pulse"
            style={{ color: 'var(--ui-play-to)' }}
          />
          <span
            className="font-semibold"
            style={{ color: 'var(--ui-text-primary)' }}
          >
            {translate(language, 'dashboard.launching')}
          </span>
        </div>
      ) : latestCrash ? (
        <button
          type="button"
          onClick={() => setActiveTab('console')}
          className="flex items-center gap-2 font-semibold hover:underline"
          style={{ color: 'var(--ui-danger)' }}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="truncate">
            {language === 'vi'
              ? `Phát hiện Crash: ${latestCrash.category}`
              : `Crash Detected: ${latestCrash.category}`}
          </span>
          <Terminal className="h-3.5 w-3.5 shrink-0 ml-1" />
        </button>
      ) : null}
    </div>
  );
};
