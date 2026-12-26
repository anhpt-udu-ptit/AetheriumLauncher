import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { SystemMediaAction, SystemMediaSession } from '../../types';

export const TitlebarMediaWidget: React.FC = React.memo(() => {
  const isHibernating = useLauncherStore((s) => s.isHibernating);
  const [session, setSession] = useState<SystemMediaSession | null>(null);
  const [busy, setBusy] = useState(false);
  const mountedRef = useRef(true);

  const refresh = useCallback(async () => {
    if (!isTauriRuntime() || document.hidden || isHibernating) return;
    const next = await tauriClient.getSystemMediaSession();
    if (mountedRef.current) {
      setSession(next);
    }
  }, [isHibernating]);

  useEffect(() => {
    mountedRef.current = true;
    if (!isTauriRuntime() || isHibernating) return;

    refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden && !isHibernating) {
        refresh();
      }
    }, 2500);

    const onFocus = () => refresh();
    const onVisibility = () => {
      if (!document.hidden) refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mountedRef.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh, isHibernating]);

  const handleAction = async (action: SystemMediaAction) => {
    if (!session || busy) return;
    setBusy(true);
    if (action === 'play_pause') {
      setSession((prev) =>
        prev ? { ...prev, is_playing: !prev.is_playing } : prev,
      );
    }
    try {
      await tauriClient.controlSystemMedia(action);
    } finally {
      setBusy(false);
      window.setTimeout(() => {
        if (mountedRef.current) refresh();
      }, 180);
    }
  };

  if (!session || !session.title.trim()) {
    return null;
  }

  const tooltip = [
    session.title,
    session.artist ? `— ${session.artist}` : '',
    session.source_app ? `(${session.source_app})` : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      data-no-drag
      title={tooltip}
      className="flex h-8 max-w-[360px] items-center gap-2 rounded-lg px-1.5 transition-colors"
      style={{
        background: 'var(--ui-bg-elevated)',
        border: '1px solid var(--ui-border-color)',
      }}
    >
      {session.thumbnail_data_url ? (
        <img
          src={session.thumbnail_data_url}
          alt={session.title}
          className="h-6 w-6 shrink-0 rounded-md object-cover"
        />
      ) : (
        <span
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md"
          style={{
            background: 'var(--ui-bg-hover)',
            color: 'var(--ui-text-muted)',
          }}
        >
          <Music2 className="h-3.5 w-3.5" />
        </span>
      )}

      <div className="min-w-0 flex-1 leading-tight pr-0.5">
        <div
          className="truncate text-[11px] font-semibold"
          style={{ color: 'var(--ui-text-primary)' }}
        >
          {session.title}
        </div>
        {(session.artist || session.source_app) && (
          <div
            className="truncate text-[10px]"
            style={{ color: 'var(--ui-text-muted)' }}
          >
            {session.artist || session.source_app}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          disabled={!session.can_previous || busy}
          onClick={() => handleAction('previous')}
          aria-label="Previous track"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-35"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          <SkipBack className="h-3 w-3" />
        </button>

        <button
          type="button"
          disabled={!session.can_play_pause || busy}
          onClick={() => handleAction('play_pause')}
          aria-label={session.is_playing ? 'Pause' : 'Play'}
          className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-35"
          style={{ color: 'var(--ui-text-primary)' }}
        >
          {session.is_playing ? (
            <Pause className="h-3 w-3 fill-current" />
          ) : (
            <Play className="h-3 w-3 fill-current ml-[1px]" />
          )}
        </button>

        <button
          type="button"
          disabled={!session.can_next || busy}
          onClick={() => handleAction('next')}
          aria-label="Next track"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors hover:bg-[var(--ui-bg-hover)] disabled:opacity-35"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          <SkipForward className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
});

TitlebarMediaWidget.displayName = 'TitlebarMediaWidget';
