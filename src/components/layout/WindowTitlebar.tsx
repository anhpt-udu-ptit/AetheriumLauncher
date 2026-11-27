import React, { useEffect, useState } from 'react';
import { ArrowUpCircle, Copy, Minus, Square, X } from 'lucide-react';
import { UIVERSE_KIT_PRESETS } from '../../services/themeEngine';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import { AetheriumLogo } from '../common/AetheriumLogo';

export const WindowTitlebar: React.FC = () => {
  const activeKit = useLauncherStore((s) => s.activeKit);
  const language = useLauncherStore((s) => s.language);
  const updateInfo = useLauncherStore((s) => s.updateInfo);
  const setUpdateModalOpen = useLauncherStore((s) => s.setUpdateModalOpen);
  const [isMaximized, setIsMaximized] = useState(false);

  const currentPreset = UIVERSE_KIT_PRESETS[activeKit];

  useEffect(() => {
    if (!isTauriRuntime()) return;
    let active = true;
    let unlisten: (() => void) | null = null;

    const syncMaximized = async () => {
      const max = await tauriClient.windowIsMaximized();
      if (active) setIsMaximized(max);
    };

    syncMaximized();

    import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        if (!active) return;
        const win = getCurrentWindow();
        unlisten = await win.onResized(async () => {
          const max = await win.isMaximized();
          if (active) setIsMaximized(max);
        });
      })
      .catch(() => {});

    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const handleDragMouseDown = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.detail === 2) return;
    if ((e.target as HTMLElement).closest('button, a, input, select')) return;
    if (!isTauriRuntime()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    } catch {
      // data-tauri-drag-region handles native dragging as fallback
    }
  };

  const handleToggleMaximize = async () => {
    const next = await tauriClient.windowToggleMaximize();
    setIsMaximized(next);
  };

  return (
    <div
      data-tauri-drag-region
      onMouseDown={handleDragMouseDown}
      onDoubleClick={handleToggleMaximize}
      className="relative z-30 flex h-10 shrink-0 items-center justify-between gap-3 px-3 select-none"
      style={{
        background: 'var(--ui-bg-surface)',
        backdropFilter: 'var(--ui-backdrop-blur)',
        WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
        borderBottom: 'var(--ui-border-width) solid var(--ui-border-color)',
      }}
    >
      {/* Left: Brand Tesseract Logo + App Title + UI Kit Badge */}
      <div
        data-tauri-drag-region
        className="flex items-center gap-2.5 min-w-0"
      >
        <AetheriumLogo
          kitId={activeKit}
          size="xs"
          showWordmark
          className="pointer-events-none"
        />
        <span
          data-tauri-drag-region
          className="hidden sm:inline-flex items-center px-2 py-0.5 font-mono-tech text-[10px] font-semibold leading-none"
          style={{
            background: 'var(--ui-bg-elevated)',
            color: 'var(--ui-accent)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-pill)',
          }}
        >
          {currentPreset.badge}
        </span>

        {updateInfo?.update_available && (
          <button
            type="button"
            onClick={() => setUpdateModalOpen(true)}
            title={language === 'vi' ? `Có bản cập nhật v${updateInfo.latest_version}` : `Update v${updateInfo.latest_version} available`}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 font-mono-tech text-[10px] font-bold leading-none animate-pulse hover:animate-none transition-transform active:scale-95 cursor-pointer"
            style={{
              background: 'var(--ui-accent-ghost)',
              color: 'var(--ui-accent)',
              border: '1px solid var(--ui-accent)',
              borderRadius: 'var(--ui-radius-pill)',
            }}
          >
            <ArrowUpCircle className="w-3 h-3" />
            <span>v{updateInfo.latest_version}</span>
          </button>
        )}
      </div>

      {/* Right: Synchronized Window Controls (Minimize / Maximize / Close) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => tauriClient.windowMinimize()}
          title={language === 'vi' ? 'Thu nhỏ' : 'Minimize'}
          aria-label={language === 'vi' ? 'Thu nhỏ' : 'Minimize'}
          className="inline-flex h-7 w-8 items-center justify-center transition-colors"
          style={{
            background: 'var(--ui-bg-elevated)',
            color: 'var(--ui-text-secondary)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--ui-accent)';
            e.currentTarget.style.color = 'var(--ui-text-primary)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--ui-border-color)';
            e.currentTarget.style.color = 'var(--ui-text-secondary)';
          }}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={handleToggleMaximize}
          title={
            isMaximized
              ? language === 'vi'
                ? 'Khôi phục kích thước'
                : 'Restore'
              : language === 'vi'
                ? 'Phóng to'
                : 'Maximize'
          }
          aria-label={
            isMaximized
              ? language === 'vi'
                ? 'Khôi phục kích thước'
                : 'Restore'
              : language === 'vi'
                ? 'Phóng to'
                : 'Maximize'
          }
          className="inline-flex h-7 w-8 items-center justify-center transition-colors"
          style={{
            background: 'var(--ui-bg-elevated)',
            color: 'var(--ui-text-secondary)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = 'var(--ui-accent)';
            e.currentTarget.style.color = 'var(--ui-text-primary)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = 'var(--ui-border-color)';
            e.currentTarget.style.color = 'var(--ui-text-secondary)';
          }}
        >
          {isMaximized ? (
            <Copy className="h-3 w-3" />
          ) : (
            <Square className="h-3 w-3" />
          )}
        </button>

        <button
          type="button"
          onClick={() => tauriClient.windowClose()}
          title={language === 'vi' ? 'Đóng' : 'Close'}
          aria-label={language === 'vi' ? 'Đóng' : 'Close'}
          className="inline-flex h-7 w-8 items-center justify-center transition-colors"
          style={{
            background: 'var(--ui-bg-elevated)',
            color: 'var(--ui-text-secondary)',
            border: '1px solid var(--ui-border-color)',
            borderRadius: 'var(--ui-radius-control)',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--ui-danger)';
            e.currentTarget.style.borderColor = 'var(--ui-danger)';
            e.currentTarget.style.color = '#FFFFFF';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'var(--ui-bg-elevated)';
            e.currentTarget.style.borderColor = 'var(--ui-border-color)';
            e.currentTarget.style.color = 'var(--ui-text-secondary)';
          }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
