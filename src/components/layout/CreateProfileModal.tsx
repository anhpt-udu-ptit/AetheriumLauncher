import React, { useEffect, useRef, useState } from 'react';
import {
  FolderInput,
  Layers,
  Loader2,
  Plus,
  Sparkles,
  X,
} from 'lucide-react';
import { tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import { AetheriumIcon } from '../common/AetheriumIcon';

export interface CreateProfileModalProps {
  open: boolean;
  onClose: () => void;
}

export const CreateProfileModal: React.FC<CreateProfileModalProps> = ({
  open,
  onClose,
}) => {
  const language = useLauncherStore((s) => s.language);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const setGlobalSearchQuery = useLauncherStore((s) => s.setGlobalSearchQuery);
  const refreshInstances = useLauncherStore((s) => s.refreshInstances);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const appendLog = useLauncherStore((s) => s.appendLog);

  const [quickQuery, setQuickQuery] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setImportError(null);
    setQuickQuery('');
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuery.trim()) return;
    setGlobalSearchQuery(quickQuery.trim());
    setActiveTab('content');
    onClose();
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportError(null);
    try {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      // Chunked conversion avoids O(N^2) string concatenation / call stack overflow on large modpacks.
      const CHUNK = 0x8000;
      const chunks: string[] = [];
      for (let i = 0; i < bytes.length; i += CHUNK) {
        chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)));
      }
      const base64 = btoa(chunks.join(''));
      const created = await tauriClient.importMrpackAsInstance(file.name, base64);
      await refreshInstances();
      selectInstance(created.id);
      appendLog(`[Import] Đã nhập hồ sơ "${created.name}" từ ${file.name}`);
      setActiveTab('instances');
      onClose();
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const tiles = [
    {
      id: 'custom',
      icon: Plus,
      title: language === 'vi' ? 'Tạo Instance tùy chỉnh' : 'Custom Instance',
      desc:
        language === 'vi'
          ? 'Chọn phiên bản Minecraft, Fabric / NeoForge / Forge / Quilt và RAM.'
          : 'Pick any Minecraft version, loader, and RAM allocation.',
      onClick: () => {
        setActiveTab('instances');
        onClose();
      },
    },
    {
      id: 'modpack',
      icon: null,
      customIcon: 'download' as const,
      title: language === 'vi' ? 'Cài Modpack (5 nguồn)' : 'Install Modpack',
      desc:
        language === 'vi'
          ? 'Duyệt Modrinth, CurseForge, FTB, Technic và ATLauncher chỉ với 1 click.'
          : 'Browse Modrinth, CurseForge, FTB, Technic, and ATLauncher.',
      onClick: () => {
        setActiveTab('content');
        onClose();
      },
    },
    {
      id: 'import',
      icon: importing ? Loader2 : FolderInput,
      spin: importing,
      title: language === 'vi' ? 'Nhập từ máy tính' : 'Import from File',
      desc:
        language === 'vi'
          ? 'Hỗ trợ tệp modpack định dạng .mrpack và .zip.'
          : 'Supports .mrpack and .zip modpack archives.',
      onClick: () => {
        if (!importing) fileInputRef.current?.click();
      },
    },
    {
      id: 'manage',
      icon: Layers,
      title:
        language === 'vi' ? 'Quản lý & Tối ưu Instances' : 'Manage & Optimize',
      desc:
        language === 'vi'
          ? 'Quản lý mods, thế giới, tự động dịch tiếng Việt và tối ưu FPS.'
          : 'Manage mods, worlds, auto-translate Vietnamese, and tune FPS.',
      onClick: () => {
        setActiveTab('instances');
        onClose();
      },
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={language === 'vi' ? 'Tạo hồ sơ mới' : 'Create new profile'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[660px] rounded-2xl p-6 shadow-2xl flex flex-col gap-5"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-strong)',
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              className="font-display text-lg font-bold"
              style={{ color: 'var(--ui-text-primary)' }}
            >
              {language === 'vi' ? 'Tạo hồ sơ mới' : 'Create New Profile'}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? 'Tạo mới hoặc nhập modpack vào Aetherium Launcher.'
                : 'Create a custom instance or import an existing modpack.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{ color: 'var(--ui-text-secondary)' }}
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleQuickSearch} className="flex flex-col gap-2">
          <label
            htmlFor="create-profile-search"
            className="text-xs font-semibold flex items-center gap-1.5"
            style={{ color: 'var(--ui-text-secondary)' }}
          >
            <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
            <span>
              {language === 'vi'
                ? 'Đã biết modpack hoặc mod muốn chơi?'
                : 'Already know what you want to play?'}
            </span>
          </label>
          <div className="ui-search-quest">
            <AetheriumIcon name="search" className="h-4 w-4" />
            <input
              ref={inputRef}
              id="create-profile-search"
              type="text"
              value={quickQuery}
              onChange={(e) => setQuickQuery(e.target.value)}
              placeholder={
                language === 'vi'
                  ? 'Tìm mods, modpacks... (Nhấn Enter)'
                  : 'Search mods, modpacks... (Press Enter)'
              }
              className="w-full bg-transparent text-sm outline-none border-0"
              style={{ color: 'var(--ui-text-primary)' }}
            />
          </div>
        </form>

        <div className="flex items-center gap-3 text-[11px] uppercase tracking-wider" style={{ color: 'var(--ui-text-muted)' }}>
          <span className="h-px flex-1" style={{ background: 'var(--ui-border-color)' }} />
          <span>{language === 'vi' ? 'hoặc' : 'or'}</span>
          <span className="h-px flex-1" style={{ background: 'var(--ui-border-color)' }} />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".mrpack,.zip"
          onChange={handleFileImport}
          className="hidden"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {tiles.map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.id}
                type="button"
                onClick={tile.onClick}
                className="flex flex-col items-center justify-center text-center gap-2 rounded-xl px-5 py-6 transition-all hover:bg-[var(--ui-bg-hover)]"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <div
                  className="flex h-11 w-11 items-center justify-center rounded-xl"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    color: 'var(--ui-text-primary)',
                  }}
                >
                  {tile.customIcon ? (
                    <AetheriumIcon name={tile.customIcon} className="h-5 w-5" />
                  ) : Icon ? (
                    <Icon className={`h-5 w-5 ${tile.spin ? 'animate-spin' : ''}`} />
                  ) : null}
                </div>
                <div
                  className="text-sm font-bold"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  {tile.title}
                </div>
                <div
                  className="text-xs leading-relaxed"
                  style={{ color: 'var(--ui-text-secondary)' }}
                >
                  {tile.desc}
                </div>
              </button>
            );
          })}
        </div>

        {importError && (
          <div
            className="rounded-lg px-3 py-2 text-xs"
            style={{
              background: 'rgba(239, 68, 68, 0.12)',
              color: 'var(--ui-danger)',
              border: '1px solid rgba(239, 68, 68, 0.25)',
            }}
          >
            {importError}
          </div>
        )}
      </div>
    </div>
  );
};
