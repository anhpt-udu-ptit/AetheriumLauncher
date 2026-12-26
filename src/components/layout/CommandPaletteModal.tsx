import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CornerDownLeft, X } from 'lucide-react';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { NavTabId } from '../../types';
import { AetheriumIcon, type AetheriumIconName } from '../common/AetheriumIcon';

interface PaletteItem {
  id: string;
  group: 'profiles' | 'suggestions' | 'search';
  title: string;
  subtitle: string;
  meta?: string;
  iconName: AetheriumIconName;
  onSelect: () => void;
  onSecondary?: () => void;
}

export interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
}) => {
  const language = useLauncherStore((s) => s.language);
  const instances = useLauncherStore((s) => s.instances);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const setGlobalSearchQuery = useLauncherStore((s) => s.setGlobalSearchQuery);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const vi = language === 'vi';

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(t);
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();

    const profileItems: PaletteItem[] = instances
      .filter(
        (inst) =>
          !q ||
          inst.name.toLowerCase().includes(q) ||
          inst.mc_version.toLowerCase().includes(q) ||
          inst.loader.toLowerCase().includes(q),
      )
      .slice(0, 6)
      .map((inst) => ({
        id: `profile-${inst.id}`,
        group: 'profiles',
        title: inst.name,
        subtitle: vi
          ? `Khởi chạy ${inst.mc_version} với ${inst.loader}`
          : `Launch ${inst.mc_version} with ${inst.loader}`,
        meta: inst.mc_version,
        iconName: 'launchpad',
        onSelect: () => {
          selectInstance(inst.id);
          launchInstance(inst.id);
          onClose();
        },
        onSecondary: () => {
          selectInstance(inst.id);
          setActiveTab('instances');
          onClose();
        },
      }));

    const navDefs: Array<{
      id: NavTabId;
      title: string;
      subtitle: string;
      iconName: AetheriumIconName;
      kw: string;
    }> = [
      {
        id: 'dashboard',
        title: 'Launchpad',
        subtitle: vi ? 'Màn hình chính & khởi chạy nhanh' : 'Home screen & quick launch',
        iconName: 'launchpad',
        kw: 'home dashboard launchpad trang chu',
      },
      {
        id: 'profile',
        title: vi ? 'Hồ sơ & Thống kê' : 'Profile & Stats',
        subtitle: vi ? 'Chuỗi ngày chơi, biểu đồ nhiệt & rank máy chủ' : 'Play streak, heatmap & server stats',
        iconName: 'accounts',
        kw: 'profile stats streak heatmap rank ho so thong ke chuoi ngay',
      },
      {
        id: 'instances',
        title: vi ? 'Phiên bản / Instances' : 'Versions / Instances',
        subtitle: vi ? 'Quản lý hồ sơ, mod, thế giới & Việt hóa' : 'Manage profiles, mods, worlds & translate',
        iconName: 'instances',
        kw: 'instances versions profiles mods worlds ho so phien ban',
      },
      {
        id: 'content',
        title: vi ? 'Khám phá Mod & Modpack' : 'Explore Mods & Modpacks',
        subtitle: vi ? 'Tìm từ Modrinth, CurseForge, FTB, Technic, ATLauncher' : 'Browse 5 mod and modpack sources',
        iconName: 'mods',
        kw: 'explore mods modpacks shaders resource packs kham pha',
      },
      {
        id: 'servers',
        title: vi ? 'Máy chủ' : 'Servers',
        subtitle: vi ? 'Danh bạ 1.500+ máy chủ Minecraft toàn cầu' : 'Browse 1,500+ global Minecraft servers',
        iconName: 'servers',
        kw: 'servers multiplayer may chu hypixel',
      },
      {
        id: 'accounts',
        title: vi ? 'Tài khoản & Skin 3D' : 'Accounts & Skin Studio',
        subtitle: vi ? 'Đổi skin, áo choàng & quản lý tài khoản' : 'Change skins, capes & accounts',
        iconName: 'accounts',
        kw: 'accounts skin cape tai khoan ao choang',
      },
      {
        id: 'console',
        title: 'Console & Crash',
        subtitle: vi ? 'Theo dõi log trực tiếp & phân tích crash' : 'Live game logs & crash analyzer',
        iconName: 'console',
        kw: 'console logs crash debug',
      },
      {
        id: 'settings',
        title: vi ? 'Cài đặt' : 'Settings',
        subtitle: vi ? 'RAM, độ phân giải, Java, FPS & giao diện' : 'RAM, resolution, Java, FPS & theme',
        iconName: 'settings',
        kw: 'settings config ram java theme cai dat giao dien',
      },
    ];

    const suggestionItems: PaletteItem[] = navDefs
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.subtitle.toLowerCase().includes(q) ||
          n.kw.includes(q),
      )
      .map((n) => ({
        id: `nav-${n.id}`,
        group: 'suggestions',
        title: n.title,
        subtitle: n.subtitle,
        iconName: n.iconName,
        onSelect: () => {
          setActiveTab(n.id);
          onClose();
        },
      }));

    const searchItems: PaletteItem[] = q
      ? [
          {
            id: 'search-mods',
            group: 'search',
            title: vi ? `Tìm "${query.trim()}" trong Mods & Modpacks` : `Search "${query.trim()}" in Mods & Modpacks`,
            subtitle: 'Modrinth / CurseForge / FTB / Technic / ATLauncher',
            iconName: 'mods',
            onSelect: () => {
              setGlobalSearchQuery(query.trim());
              setActiveTab('content');
              onClose();
            },
          },
          {
            id: 'search-servers',
            group: 'search',
            title: vi ? `Tìm "${query.trim()}" trong Máy chủ` : `Search "${query.trim()}" in Servers`,
            subtitle: vi ? 'Mở danh bạ máy chủ' : 'Open server browser',
            iconName: 'servers',
            onSelect: () => {
              setActiveTab('servers');
              onClose();
            },
          },
        ]
      : [];

    return [...profileItems, ...suggestionItems, ...searchItems];
  }, [instances, query, vi, selectInstance, launchInstance, setActiveTab, setGlobalSearchQuery, onClose]);

  useEffect(() => {
    setSelectedIndex((prev) => (items.length === 0 ? 0 : Math.min(prev, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onSelect();
      } else if (e.key === 'Tab' && items[selectedIndex]?.onSecondary) {
        e.preventDefault();
        items[selectedIndex].onSecondary!();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, selectedIndex, onClose]);

  if (!open) return null;

  const profiles = items.filter((i) => i.group === 'profiles');
  const suggestions = items.filter((i) => i.group === 'suggestions');
  const searches = items.filter((i) => i.group === 'search');

  const renderRow = (item: PaletteItem, idx: number) => {
    const active = idx === selectedIndex;
    return (
      <button
        key={item.id}
        type="button"
        onMouseEnter={() => setSelectedIndex(idx)}
        onClick={item.onSelect}
        className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors"
        style={{
          background: active ? 'var(--ui-bg-hover)' : 'transparent',
        }}
      >
        <div className="flex items-center gap-3 min-w-0">
          <AetheriumIcon name={item.iconName} className="h-[18px] w-[18px]" />
          <div className="min-w-0">
            <div className="text-[13px] font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
              {item.title}
            </div>
            <div className="text-[11px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
              {item.subtitle}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {item.meta && (
            <span className="font-mono-tech text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
              {item.meta}
            </span>
          )}
          {active && (
            <CornerDownLeft className="h-3.5 w-3.5" style={{ color: 'var(--ui-text-secondary)' }} />
          )}
        </div>
      </button>
    );
  };

  let runningIdx = 0;

  return (
    <div
      className="ui-modal-backdrop fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/60 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={vi ? 'Tìm kiếm nhanh' : 'Command Palette'}
    >
      <div
        className="ui-modal-panel w-full max-w-[580px] rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[72vh]"
        style={{
          background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
          border: '1px solid var(--ui-border-strong)',
        }}
      >
        {/* Top search input */}
        <div
          className="flex items-center gap-3 px-4 h-12 border-b shrink-0"
          style={{ borderColor: 'var(--ui-border-color)' }}
        >
          <AetheriumIcon name="search" className="h-4 w-4" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder={
              vi
                ? 'Tìm trang, hồ sơ, mod và cài đặt...'
                : 'Search pages, profiles, settings and more...'
            }
            className="flex-1 min-w-0 bg-transparent text-sm focus:outline-none"
            style={{ color: 'var(--ui-text-primary)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="opacity-60 hover:opacity-100"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Scrollable groups */}
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-3">
          {profiles.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div
                className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {vi ? 'Hồ sơ' : 'Profiles'}
              </div>
              {profiles.map((item) => renderRow(item, runningIdx++))}
            </div>
          )}

          {suggestions.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div
                className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {vi ? 'Đề xuất' : 'Suggestions'}
              </div>
              {suggestions.map((item) => renderRow(item, runningIdx++))}
            </div>
          )}

          {searches.length > 0 && (
            <div className="flex flex-col gap-0.5">
              <div
                className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {vi ? 'Tìm kiếm' : 'Search'}
              </div>
              {searches.map((item) => renderRow(item, runningIdx++))}
            </div>
          )}

          {items.length === 0 && (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Không tìm thấy kết quả phù hợp.' : 'No matching results.'}
            </div>
          )}
        </div>

        {/* Bottom keyboard shortcut hints */}
        <div
          className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t text-[11px]"
          style={{
            borderColor: 'var(--ui-border-color)',
            background: 'var(--ui-bg-rail)',
            color: 'var(--ui-text-muted)',
          }}
        >
          <div className="flex items-center gap-3">
            <span>
              <kbd className="font-mono-tech px-1.5 py-0.5 rounded bg-white/10 text-[10px] mr-1">↑↓</kbd>
              {vi ? 'Di chuyển' : 'Navigate'}
            </span>
            <span>
              <kbd className="font-mono-tech px-1.5 py-0.5 rounded bg-white/10 text-[10px] mr-1">↵</kbd>
              {vi ? 'Mở' : 'Open'}
            </span>
            <span>
              <kbd className="font-mono-tech px-1.5 py-0.5 rounded bg-white/10 text-[10px] mr-1">tab</kbd>
              {vi ? 'Tùy chọn' : 'Actions'}
            </span>
          </div>
          <span>
            <kbd className="font-mono-tech px-1.5 py-0.5 rounded bg-white/10 text-[10px] mr-1">esc</kbd>
            {vi ? 'Đóng' : 'Close'}
          </span>
        </div>
      </div>
    </div>
  );
};
