import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Music2, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { SystemMediaAction, SystemMediaSession } from '../../types';

function formatMediaTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export const TitlebarMediaWidget: React.FC = React.memo(() => {
  const isHibernating = useLauncherStore((s) => s.isHibernating);
  const setCurrentMediaThumb = useLauncherStore((s) => s.setCurrentMediaThumb);
  const language = useLauncherStore((s) => s.language);
  const vi = language === 'vi';

  const [session, setSession] = useState<SystemMediaSession | null>(null);
  const [busy, setBusy] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [displayPosMs, setDisplayPosMs] = useState(0);
  const [seekingPosMs, setSeekingPosMs] = useState<number | null>(null);

  const mountedRef = useRef(true);
  const closeTimerRef = useRef<number | null>(null);
  const basePosRef = useRef(0);
  const syncedAtRef = useRef(Date.now());

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const handleMouseEnter = useCallback(() => {
    clearCloseTimer();
    setHoverOpen(true);
  }, [clearCloseTimer]);

  const handleMouseLeave = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setHoverOpen(false);
    }, 160);
  }, [clearCloseTimer]);

  const refresh = useCallback(async () => {
    if (!isTauriRuntime() || document.hidden || isHibernating) return;
    const next = await tauriClient.getSystemMediaSession();
    if (mountedRef.current) {
      setSession((prev) => {
        if (prev?.thumbnail_data_url !== next?.thumbnail_data_url) {
          setImgError(false);
        }
        return next;
      });
      if (next) {
        setCurrentMediaThumb(next.thumbnail_data_url ?? null);
        const pos = Math.max(0, next.position_ms ?? 0);
        basePosRef.current = pos;
        syncedAtRef.current = Date.now();
        setDisplayPosMs(pos);
      } else {
        setCurrentMediaThumb(null);
        setHoverOpen(false);
      }
    }
  }, [isHibernating, setCurrentMediaThumb]);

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHoverOpen(false);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      mountedRef.current = false;
      clearCloseTimer();
      setCurrentMediaThumb(null);
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [refresh, isHibernating, clearCloseTimer, setCurrentMediaThumb]);

  const durationMs = Math.max(0, session?.duration_ms ?? 0);
  const isPlaying = Boolean(session?.is_playing);

  // Smoothly interpolate playback position between GSMTC polls
  useEffect(() => {
    if (!isPlaying || durationMs <= 0 || seekingPosMs !== null) return;
    const tick = window.setInterval(() => {
      const next = Math.min(durationMs, basePosRef.current + (Date.now() - syncedAtRef.current));
      setDisplayPosMs(next);
    }, 500);
    return () => window.clearInterval(tick);
  }, [isPlaying, durationMs, seekingPosMs]);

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

  const commitSeek = async (targetMs: number) => {
    const clamped = Math.max(0, Math.min(durationMs, Math.round(targetMs)));
    basePosRef.current = clamped;
    syncedAtRef.current = Date.now();
    setDisplayPosMs(clamped);
    setSeekingPosMs(null);
    await handleAction(`seek:${clamped}`);
  };

  if (!session || !session.title.trim()) {
    return null;
  }

  const albumTrimmed = session.album?.trim() ?? '';
  const hasThumb = Boolean(session.thumbnail_data_url) && !imgError;
  const showAlbum =
    Boolean(albumTrimmed) &&
    albumTrimmed.toLowerCase() !== session.title.trim().toLowerCase() &&
    albumTrimmed.toLowerCase() !== (session.artist?.trim() ?? '').toLowerCase();

  const effectivePosMs = seekingPosMs !== null ? seekingPosMs : displayPosMs;
  const progressPct =
    durationMs > 0 ? Math.min(100, Math.max(0, (effectivePosMs / durationMs) * 100)) : 0;

  return (
    <div
      data-no-drag
      className="relative w-full max-w-[360px]"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      {/* Compact Titlebar Media Pill (same exact width as drop-down popup) */}
      <div
        data-media-pill
        className="relative flex h-8 w-full items-center gap-2 overflow-hidden rounded-lg px-1.5 transition-colors cursor-default"
        style={{
          background: hasThumb ? 'rgba(10, 12, 18, 0.92)' : 'var(--ui-bg-elevated)',
          border: `1px solid ${
            hoverOpen
              ? 'var(--ui-border-strong)'
              : hasThumb
                ? 'rgba(255, 255, 255, 0.14)'
                : 'var(--ui-border-color)'
          }`,
        }}
      >
        {hasThumb && (
          <>
            <img
              src={session.thumbnail_data_url!}
              alt=""
              aria-hidden="true"
              onError={() => setImgError(true)}
              className="pointer-events-none absolute inset-0 h-full w-full scale-150 object-cover opacity-70 blur-lg saturate-150"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(135deg, rgba(8, 10, 16, 0.56) 0%, rgba(8, 10, 16, 0.72) 100%)',
              }}
            />
          </>
        )}

        <div className="relative z-10 flex w-full min-w-0 items-center gap-2">
        {hasThumb ? (
          <img
            src={session.thumbnail_data_url!}
            alt=""
            onError={() => setImgError(true)}
            className="h-6 w-6 shrink-0 rounded-md object-cover shadow-sm ring-1 ring-white/15"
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
            style={{ color: hasThumb ? '#FFFFFF' : 'var(--ui-text-primary)' }}
          >
            {session.title}
          </div>
          {(session.artist || session.source_app) && (
            <div
              className="truncate text-[10px]"
              style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.80)' : 'var(--ui-text-muted)' }}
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
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors disabled:opacity-35 ${
              hasThumb ? 'hover:bg-white/15' : 'hover:bg-[var(--ui-bg-hover)]'
            }`}
            style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.88)' : 'var(--ui-text-secondary)' }}
          >
            <SkipBack className="h-3 w-3" />
          </button>

          <button
            type="button"
            disabled={!session.can_play_pause || busy}
            onClick={() => handleAction('play_pause')}
            aria-label={session.is_playing ? 'Pause' : 'Play'}
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors disabled:opacity-35 ${
              hasThumb ? 'hover:bg-white/15' : 'hover:bg-[var(--ui-bg-hover)]'
            }`}
            style={{ color: hasThumb ? '#FFFFFF' : 'var(--ui-text-primary)' }}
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
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition-colors disabled:opacity-35 ${
              hasThumb ? 'hover:bg-white/15' : 'hover:bg-[var(--ui-bg-hover)]'
            }`}
            style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.88)' : 'var(--ui-text-secondary)' }}
          >
            <SkipForward className="h-3 w-3" />
          </button>
        </div>
        </div>

        {/* Hairline live progress bar along bottom edge of top pill */}
        {durationMs > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[2px]"
            style={{ background: hasThumb ? 'rgba(255, 255, 255, 0.22)' : 'var(--ui-border-color)' }}
          >
            <div
              className="h-full transition-[width] duration-300 ease-linear"
              style={{
                width: `${progressPct}%`,
                background: 'var(--ui-accent)',
              }}
            />
          </div>
        )}
      </div>

      {/* Hover Drop-Down Full Media Flyout — exact 100% same width as top pill */}
      {hoverOpen && (
        <div
          data-no-drag
          className="absolute inset-x-0 top-full pt-2 z-50 w-full"
        >
          <div
            data-media-popup
            className="ui-popover-enter relative w-full overflow-hidden rounded-2xl p-3.5"
            style={{
              background: hasThumb ? 'rgba(10, 12, 18, 0.94)' : 'var(--ui-bg-popover, var(--ui-bg-surface))',
              border: `1px solid ${hasThumb ? 'rgba(255, 255, 255, 0.16)' : 'var(--ui-border-strong)'}`,
              boxShadow: '0 18px 44px rgba(0, 0, 0, 0.48)',
            }}
          >
            {hasThumb && (
              <>
                <img
                  src={session.thumbnail_data_url!}
                  alt=""
                  aria-hidden="true"
                  onError={() => setImgError(true)}
                  className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-65 blur-2xl saturate-150"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(155deg, rgba(8, 10, 16, 0.54) 0%, rgba(8, 10, 16, 0.78) 100%)',
                  }}
                />
              </>
            )}

            <div className="relative z-10 flex flex-col gap-3">
              {/* Top status row */}
              <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{
                    color: session.is_playing
                      ? 'var(--ui-success)'
                      : 'var(--ui-text-muted)',
                  }}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${session.is_playing ? 'animate-pulse' : ''}`}
                    style={{
                      background: session.is_playing
                        ? 'var(--ui-success)'
                        : 'var(--ui-text-muted)',
                    }}
                  />
                  <span>
                    {session.is_playing
                      ? vi
                        ? 'Đang phát'
                        : 'Now Playing'
                      : vi
                        ? 'Tạm dừng'
                        : 'Paused'}
                  </span>
                </span>

                {session.source_app && (
                  <span
                    className="rounded-md px-1.5 py-0.5 normal-case font-semibold tracking-normal"
                    style={{
                      background: hasThumb ? 'rgba(255, 255, 255, 0.14)' : 'var(--ui-bg-elevated)',
                      color: hasThumb ? '#F8FAFC' : 'var(--ui-text-secondary)',
                      border: `1px solid ${hasThumb ? 'rgba(255, 255, 255, 0.18)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    {session.source_app}
                  </span>
                )}
              </div>

              {/* Cover Art + Full Untruncated Metadata */}
              <div className="flex items-start gap-3">
                {hasThumb ? (
                  <img
                    src={session.thumbnail_data_url!}
                    alt=""
                    onError={() => setImgError(true)}
                    className="h-[68px] w-[68px] shrink-0 rounded-xl object-cover shadow-md ring-1 ring-white/10"
                  />
                ) : (
                  <span
                    className="flex h-[68px] w-[68px] shrink-0 items-center justify-center rounded-xl"
                    style={{
                      background: 'var(--ui-bg-elevated)',
                      color: 'var(--ui-text-muted)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    <Music2 className="h-6 w-6" />
                  </span>
                )}

                <div className="min-w-0 flex-1 select-text">
                  <div
                    className="text-[13px] font-bold leading-snug break-words"
                    style={{ color: hasThumb ? '#FFFFFF' : 'var(--ui-text-primary)' }}
                  >
                    {session.title}
                  </div>
                  {session.artist && (
                    <div
                      className="text-xs font-medium leading-snug mt-1 break-words"
                      style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.85)' : 'var(--ui-text-secondary)' }}
                    >
                      {session.artist}
                    </div>
                  )}
                  {showAlbum && (
                    <div
                      className="text-[11px] leading-snug mt-0.5 break-words"
                      style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.68)' : 'var(--ui-text-muted)' }}
                    >
                      {albumTrimmed}
                    </div>
                  )}
                </div>
              </div>

              {/* Progress Bar + Timestamps */}
              {durationMs > 0 && (
                <div className="flex flex-col gap-1">
                  <div className="relative flex h-4 items-center">
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full"
                      style={{ background: 'var(--ui-bg-hover)' }}
                    >
                      <div
                        className="h-full rounded-full transition-[width] duration-200 ease-linear"
                        style={{
                          width: `${progressPct}%`,
                          background: 'var(--ui-accent)',
                        }}
                      />
                    </div>
                    {session.can_seek && (
                      <input
                        type="range"
                        min={0}
                        max={durationMs}
                        step={1000}
                        value={Math.min(durationMs, Math.max(0, effectivePosMs))}
                        aria-label="Seek playback position"
                        onChange={(e) => setSeekingPosMs(Number(e.target.value))}
                        onMouseUp={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
                        onTouchEnd={(e) => commitSeek(Number((e.target as HTMLInputElement).value))}
                        onKeyUp={(e) => {
                          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                            commitSeek(Number((e.target as HTMLInputElement).value));
                          }
                        }}
                        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                      />
                    )}
                  </div>
                  <div
                    className="flex items-center justify-between font-mono-tech text-[10px] tabular-nums"
                    style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.78)' : 'var(--ui-text-muted)' }}
                  >
                    <span>{formatMediaTime(effectivePosMs)}</span>
                    <span>{formatMediaTime(durationMs)}</span>
                  </div>
                </div>
              )}

              {/* Enlarged Playback Controls */}
              <div
                className="flex items-center justify-center gap-3 pt-2 border-t"
                style={{ borderColor: 'var(--ui-border-color)' }}
              >
                <button
                  type="button"
                  disabled={!session.can_previous || busy}
                  onClick={() => handleAction('previous')}
                  aria-label="Previous track"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors disabled:opacity-35 ${
                    hasThumb ? 'hover:bg-white/15' : 'hover:bg-[var(--ui-bg-hover)]'
                  }`}
                  style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.90)' : 'var(--ui-text-secondary)' }}
                >
                  <SkipBack className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  disabled={!session.can_play_pause || busy}
                  onClick={() => handleAction('play_pause')}
                  aria-label={session.is_playing ? 'Pause' : 'Play'}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full shadow-md transition-transform hover:scale-105 active:scale-95 disabled:opacity-35"
                  style={{
                    background: hasThumb ? '#FFFFFF' : 'var(--ui-text-primary)',
                    color: hasThumb ? '#0B0C10' : 'var(--ui-bg-surface)',
                  }}
                >
                  {session.is_playing ? (
                    <Pause className="h-4 w-4 fill-current" />
                  ) : (
                    <Play className="h-4 w-4 fill-current ml-[2px]" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={!session.can_next || busy}
                  onClick={() => handleAction('next')}
                  aria-label="Next track"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-xl transition-colors disabled:opacity-35 ${
                    hasThumb ? 'hover:bg-white/15' : 'hover:bg-[var(--ui-bg-hover)]'
                  }`}
                  style={{ color: hasThumb ? 'rgba(255, 255, 255, 0.90)' : 'var(--ui-text-secondary)' }}
                >
                  <SkipForward className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

TitlebarMediaWidget.displayName = 'TitlebarMediaWidget';
