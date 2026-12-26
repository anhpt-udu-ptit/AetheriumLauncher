import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { useLauncherStore } from '../../store/useLauncherStore';
import { AetheriumIcon, getLoaderIconName } from '../common/AetheriumIcon';

export const RunningInstancesPill: React.FC = () => {
  const runningPid = useLauncherStore((s) => s.runningPid);
  const runningInstanceId = useLauncherStore((s) => s.runningInstanceId);
  const instances = useLauncherStore((s) => s.instances);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const liveMemoryMb = useLauncherStore((s) => s.liveMemoryMb);
  const language = useLauncherStore((s) => s.language);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const stopRunningInstance = useLauncherStore((s) => s.stopRunningInstance);

  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (runningPid === null) return null;

  const inst = instances.find((i) => i.id === runningInstanceId) ?? instances[0];
  const account = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];
  const vi = language === 'vi';

  return (
    <div
      ref={ref}
      className="fixed bottom-3 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2"
    >
      {open && inst && (
        <div
          className="ui-popover-enter w-[280px] rounded-xl p-3 flex flex-col gap-2.5"
          style={{
            background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
            border: '1px solid var(--ui-border-strong)',
            boxShadow: 'var(--ui-shadow-card)',
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: 'var(--ui-text-secondary)' }}>
            <span>{vi ? 'Phiên đang chạy (1)' : 'Running Instances (1)'}</span>
            <span className="font-mono-tech" style={{ color: 'var(--ui-success)' }}>
              {liveMemoryMb > 0 ? `${liveMemoryMb} MB` : 'LIVE'}
            </span>
          </div>

          <div
            className="flex items-center justify-between gap-2 rounded-lg p-2"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: '1px solid var(--ui-border-color)',
            }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <AetheriumIcon name={getLoaderIconName(inst.loader)} className="h-5 w-5 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                  {inst.name}
                </div>
                <div className="text-[10px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
                  {account?.username ?? 'Player'} • {inst.mc_version}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                title={vi ? 'Mở Console' : 'Open Console'}
                onClick={() => {
                  setOpen(false);
                  setActiveTab('console');
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-[var(--ui-bg-hover)] transition-colors"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                title={vi ? 'Dừng game' : 'Stop instance'}
                onClick={() => {
                  setOpen(false);
                  stopRunningInstance();
                }}
                className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-red-500/20 transition-colors"
                style={{ color: 'var(--ui-danger)' }}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 items-center gap-2.5 rounded-full px-4 text-xs font-semibold transition-all hover:brightness-110 active:scale-95"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-strong)',
          boxShadow: 'var(--ui-shadow-card)',
          color: 'var(--ui-text-primary)',
          backdropFilter: 'var(--ui-backdrop-blur)',
        }}
      >
        <AetheriumIcon name="launchpad" className="h-3.5 w-3.5" />
        <span>{vi ? 'Phiên đang chạy' : 'Running Instances'}</span>
        <span className="h-3.5 w-[1px]" style={{ background: 'var(--ui-border-strong)' }} />
        <span className="relative flex h-5 w-5 items-center justify-center">
          <AetheriumIcon
            name={getLoaderIconName(inst?.loader ?? 'Vanilla')}
            className="h-4 w-4"
          />
          <span
            className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2"
            style={{ background: 'var(--ui-success)', '--tw-ring-color': 'var(--ui-bg-surface)' } as React.CSSProperties}
          />
        </span>
      </button>
    </div>
  );
};
