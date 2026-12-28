import React, { useEffect, useRef, useState } from 'react';
import {
  Clipboard,
  ClipboardCopy,
  ExternalLink,
  Globe,
  Layers,
  Scissors,
  Trash2,
} from 'lucide-react';
import { tauriClient } from '../../services/tauriClient';
import { UIVERSE_KIT_PRESETS } from '../../services/themeEngine';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { NavTabId, UiverseKitId } from '../../types';
import { AetheriumIcon } from '../common/AetheriumIcon';

const KIT_ORDER: UiverseKitId[] = [
  'aether-prismatic',
  'aether-pearl',
];

interface ContextTargetMeta {
  x: number;
  y: number;
  isEditable: boolean;
  inputEl: HTMLInputElement | HTMLTextAreaElement | null;
  selectedText: string;
  instanceId: string | null;
  contentSlug: string | null;
  contentType: string | null;
  contentTitle: string | null;
}

interface MenuItemDef {
  id: string;
  label: string;
  icon: React.ReactNode;
  shortcut?: string;
  disabled?: boolean;
  accent?: boolean;
  danger?: boolean;
  onClick: () => unknown;
}

function setNativeInputValue(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(el, nextValue);
  } else {
    el.value = nextValue;
  }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

export const ContextMenu: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const setUiKit = useLauncherStore((s) => s.setUiKit);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const duplicateInstance = useLauncherStore((s) => s.duplicateInstance);
  const deleteInstance = useLauncherStore((s) => s.deleteInstance);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const checkForUpdate = useLauncherStore((s) => s.checkForUpdate);

  const [menu, setMenu] = useState<ContextTargetMeta | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const isVi = language === 'vi';
  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;
  const activeInstance =
    instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null;

  useEffect(() => {
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const target = e.target as HTMLElement | null;
      const inputEl =
        target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
          ? target
          : null;
      const isEditable = Boolean(inputEl && !inputEl.readOnly && !inputEl.disabled);
      const selectedText = window.getSelection()?.toString() ?? '';

      const instanceCard = target?.closest('[data-context-instance-id]') as HTMLElement | null;
      const contentCard = target?.closest('[data-context-content-id]') as HTMLElement | null;

      setMenu({
        x: e.clientX,
        y: e.clientY,
        isEditable,
        inputEl,
        selectedText,
        instanceId: instanceCard?.dataset.contextInstanceId ?? null,
        contentSlug: contentCard?.dataset.contextContentSlug ?? null,
        contentType: contentCard?.dataset.contextContentType ?? null,
        contentTitle: contentCard?.dataset.contextContentTitle ?? null,
      });
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Block WebView2 Inspect Element & DevTools shortcuts
      if (
        e.key === 'F12' ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        (ctrlOrMeta && key === 'u')
      ) {
        e.preventDefault();
        e.stopPropagation();
      } else if (e.key === 'Escape') {
        setMenu(null);
      }
    };

    const closeMenu = () => setMenu(null);
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu(null);
      }
    };

    window.addEventListener('contextmenu', handleContextMenu, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);
    window.addEventListener('scroll', closeMenu, true);

    return () => {
      window.removeEventListener('contextmenu', handleContextMenu, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('blur', closeMenu);
      window.removeEventListener('resize', closeMenu);
      window.removeEventListener('scroll', closeMenu, true);
    };
  }, []);

  useEffect(() => {
    if (!pendingDelete) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deleting) {
        setPendingDelete(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingDelete, deleting]);

  if (!menu && !pendingDelete) return null;

  const confirmModal = pendingDelete ? (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-4 animate-fadeIn"
      style={{ background: 'rgba(0, 0, 0, 0.55)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !deleting) {
          setPendingDelete(null);
        }
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        aria-describedby="confirm-delete-desc"
        className="ui-popover-enter w-full max-w-[340px] p-4 flex flex-col gap-3"
        style={{
          background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
          backdropFilter: 'var(--ui-backdrop-blur)',
          WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
          border: 'var(--ui-border-width) solid var(--ui-border-strong)',
          borderRadius: 'var(--ui-radius-card)',
          boxShadow: 'var(--ui-shadow-card), 0 18px 40px rgba(0, 0, 0, 0.45)',
          color: 'var(--ui-text-primary)',
        }}
      >
        <div className="flex items-center gap-2">
          <span
            className="flex h-7 w-7 shrink-0 items-center justify-center"
            style={{
              borderRadius: 'var(--ui-radius-control)',
              background: 'rgba(239, 68, 68, 0.14)',
              color: 'var(--ui-danger)',
            }}
          >
            <Trash2 className="h-4 w-4" />
          </span>
          <h3 id="confirm-delete-title" className="text-sm font-semibold">
            {isVi ? 'Xóa Instance' : 'Delete Instance'}
          </h3>
        </div>
        <p
          id="confirm-delete-desc"
          className="text-xs leading-relaxed break-words"
          style={{ color: 'var(--ui-text-secondary)' }}
        >
          {isVi
            ? `Xóa "${pendingDelete.name}"? Hành động này không thể hoàn tác.`
            : `Delete "${pendingDelete.name}"? This cannot be undone.`}
        </p>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            autoFocus
            disabled={deleting}
            onClick={() => setPendingDelete(null)}
            className="ui-btn ui-btn-secondary h-8 px-3 text-xs"
          >
            {isVi ? 'Hủy' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={async () => {
              setDeleting(true);
              try {
                await deleteInstance(pendingDelete.id);
              } finally {
                setDeleting(false);
                setPendingDelete(null);
              }
            }}
            className="ui-btn ui-btn-danger h-8 px-3 text-xs"
          >
            {deleting
              ? isVi
                ? 'Đang xóa...'
                : 'Deleting...'
              : isVi
                ? 'Xóa'
                : 'Delete'}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  if (!menu) return confirmModal;

  const targetInstance = menu.instanceId
    ? instances.find((i) => i.id === menu.instanceId) ?? null
    : activeInstance;

  const groups: MenuItemDef[][] = [];

  // 1. Editable Input / Text Selection Actions
  if (menu.isEditable || menu.selectedText) {
    const editGroup: MenuItemDef[] = [];
    const currentInput = menu.inputEl;

    if (menu.selectedText || (currentInput && currentInput.selectionStart !== currentInput.selectionEnd)) {
      editGroup.push({
        id: 'copy',
        label: isVi ? 'Sao chép' : 'Copy',
        shortcut: 'Ctrl+C',
        icon: <ClipboardCopy className="h-3.5 w-3.5" />,
        onClick: () => {
          const textToCopy =
            menu.selectedText ||
            (currentInput
              ? currentInput.value.slice(
                  currentInput.selectionStart ?? 0,
                  currentInput.selectionEnd ?? 0,
                )
              : '');
          if (textToCopy) {
            navigator.clipboard?.writeText(textToCopy).catch(() => {});
          }
        },
      });
    }

    if (menu.isEditable && currentInput) {
      if (currentInput.selectionStart !== currentInput.selectionEnd) {
        editGroup.push({
          id: 'cut',
          label: isVi ? 'Cắt' : 'Cut',
          shortcut: 'Ctrl+X',
          icon: <Scissors className="h-3.5 w-3.5" />,
          onClick: () => {
            const start = currentInput.selectionStart ?? 0;
            const end = currentInput.selectionEnd ?? 0;
            const cutText = currentInput.value.slice(start, end);
            if (cutText) {
              navigator.clipboard?.writeText(cutText).catch(() => {});
              const nextVal =
                currentInput.value.slice(0, start) + currentInput.value.slice(end);
              setNativeInputValue(currentInput, nextVal);
              currentInput.setSelectionRange(start, start);
            }
          },
        });
      }

      editGroup.push({
        id: 'paste',
        label: isVi ? 'Dán' : 'Paste',
        shortcut: 'Ctrl+V',
        icon: <Clipboard className="h-3.5 w-3.5" />,
        onClick: async () => {
          try {
            const clip = await navigator.clipboard.readText();
            const start = currentInput.selectionStart ?? currentInput.value.length;
            const end = currentInput.selectionEnd ?? currentInput.value.length;
            const nextVal =
              currentInput.value.slice(0, start) +
              clip +
              currentInput.value.slice(end);
            currentInput.focus();
            setNativeInputValue(currentInput, nextVal);
            const caret = start + clip.length;
            currentInput.setSelectionRange(caret, caret);
          } catch {
            // Clipboard permission denied
          }
        },
      });

      editGroup.push({
        id: 'select-all',
        label: isVi ? 'Chọn tất cả' : 'Select All',
        shortcut: 'Ctrl+A',
        icon: <Layers className="h-3.5 w-3.5" />,
        onClick: () => {
          currentInput.focus();
          currentInput.select();
        },
      });
    }

    if (editGroup.length > 0) groups.push(editGroup);
  }

  // 2. Content Card Contextual Actions
  if (menu.contentSlug && menu.contentType) {
    const slug = menu.contentSlug;
    const pType = menu.contentType;
    const title = menu.contentTitle ?? slug;
    groups.push([
      {
        id: 'open-modrinth-page',
        label: isVi ? `Mở "${title}" trên Modrinth` : `Open "${title}" on Modrinth`,
        icon: <ExternalLink className="h-3.5 w-3.5" />,
        accent: true,
        onClick: () =>
          tauriClient.openExternalUrl(`https://modrinth.com/${pType}/${slug}`),
      },
      {
        id: 'copy-project-title',
        label: isVi ? 'Sao chép tên dự án' : 'Copy Project Name',
        icon: <AetheriumIcon name="copy" className="h-3.5 w-3.5" />,
        onClick: () => {
          navigator.clipboard?.writeText(title).catch(() => {});
        },
      },
    ]);
  }

  // 3. Instance Actions
  if (targetInstance) {
    const instGroup: MenuItemDef[] = [
      {
        id: 'launch-instance',
        label: isVi
          ? `Chơi ngay: ${targetInstance.name}`
          : `Play: ${targetInstance.name}`,
        icon: <AetheriumIcon name="play" className="h-3.5 w-3.5" />,
        accent: true,
        disabled: !activeAccount,
        onClick: () => {
          selectInstance(targetInstance.id);
          return launchInstance(targetInstance.id);
        },
      },
      {
        id: 'open-mc-folder',
        label: isVi ? 'Mở thư mục .minecraft' : 'Open .minecraft Folder',
        icon: <AetheriumIcon name="folder" className="h-3.5 w-3.5" />,
        onClick: () => tauriClient.openInstanceFolder(targetInstance.id),
      },
      {
        id: 'manage-instance-mods',
        label: isVi ? 'Quản lý Mods của Instance' : 'Manage Instance Mods',
        icon: <AetheriumIcon name="mods" className="h-3.5 w-3.5" />,
        onClick: () => {
          selectInstance(targetInstance.id);
          setActiveTab('instances');
        },
      },
    ];
    if (menu.instanceId) {
      instGroup.push({
        id: 'duplicate-instance',
        label: isVi ? 'Nhân bản Instance' : 'Duplicate Instance',
        icon: <AetheriumIcon name="copy" className="h-3.5 w-3.5" />,
        onClick: () => duplicateInstance(targetInstance.id),
      });
      instGroup.push({
        id: 'delete-instance',
        label: isVi ? 'Xóa Instance' : 'Delete Instance',
        icon: <Trash2 className="h-3.5 w-3.5" />,
        danger: true,
        onClick: () => {
          setPendingDelete({ id: targetInstance.id, name: targetInstance.name });
        },
      });
    }
    groups.push(instGroup);
  }

  // 4. Quick Navigation
  const navItems: Array<{ tab: NavTabId; vi: string; en: string; icon: React.ReactNode }> = [
    { tab: 'dashboard', vi: 'Trang chủ', en: 'Dashboard', icon: <AetheriumIcon name="launchpad" className="h-3.5 w-3.5" /> },
    { tab: 'instances', vi: 'Instances', en: 'Instances', icon: <AetheriumIcon name="instances" className="h-3.5 w-3.5" /> },
    { tab: 'servers', vi: 'Danh bạ Máy chủ', en: 'Servers', icon: <AetheriumIcon name="servers" className="h-3.5 w-3.5" /> },
    { tab: 'content', vi: 'Kho Mods & Modpack', en: 'Mods & Modpacks', icon: <AetheriumIcon name="mods" className="h-3.5 w-3.5" /> },
    { tab: 'accounts', vi: 'Tài khoản & Skin 3D', en: 'Accounts & Skins', icon: <AetheriumIcon name="accounts" className="h-3.5 w-3.5" /> },
    { tab: 'settings', vi: 'Cài đặt', en: 'Settings', icon: <AetheriumIcon name="settings" className="h-3.5 w-3.5" /> },
  ];
  groups.push(
    navItems.map((n) => ({
      id: `nav-${n.tab}`,
      label: isVi ? n.vi : n.en,
      icon: n.icon,
      onClick: () => setActiveTab(n.tab),
    })),
  );

  // 5. Launcher Utilities (Theme / Update / Language)
  const nextKit =
    KIT_ORDER[(KIT_ORDER.indexOf(activeKit) + 1) % KIT_ORDER.length];
  groups.push([
    {
      id: 'cycle-theme',
      label: isVi
        ? `Đổi Theme → ${UIVERSE_KIT_PRESETS[nextKit].name}`
        : `Switch Theme → ${UIVERSE_KIT_PRESETS[nextKit].name}`,
      icon: <AetheriumIcon name="palette" className="h-3.5 w-3.5" />,
      onClick: () => setUiKit(nextKit),
    },
    {
      id: 'check-updates',
      label: isVi ? 'Kiểm tra cập nhật Launcher' : 'Check Launcher Updates',
      icon: <AetheriumIcon name="update" className="h-3.5 w-3.5" />,
      onClick: () => {
        checkForUpdate(true);
      },
    },
    {
      id: 'toggle-lang',
      label: isVi ? 'Chuyển sang Tiếng Anh (EN)' : 'Switch to Vietnamese (VI)',
      icon: <Globe className="h-3.5 w-3.5" />,
      onClick: () => setLanguage(isVi ? 'en' : 'vi'),
    },
  ]);

  const menuWidth = 276;
  const estHeight = Math.min(540, groups.flat().length * 32 + groups.length * 10);
  const clampedX = Math.max(8, Math.min(menu.x, window.innerWidth - menuWidth - 10));
  const clampedY = Math.max(8, Math.min(menu.y, window.innerHeight - estHeight - 10));

  return (
    <>
      <div
        ref={menuRef}
        role="menu"
        className="ui-popover-enter fixed z-[100] flex flex-col gap-1 p-1.5 overflow-y-auto"
      style={{
        left: clampedX,
        top: clampedY,
        width: menuWidth,
        maxHeight: 'calc(100vh - 20px)',
        background: 'var(--ui-bg-popover, var(--ui-bg-surface))',
        backdropFilter: 'var(--ui-backdrop-blur)',
        WebkitBackdropFilter: 'var(--ui-backdrop-blur)',
        border: 'var(--ui-border-width) solid var(--ui-border-strong)',
        borderRadius: 'var(--ui-radius-card)',
        boxShadow: 'var(--ui-shadow-card), 0 16px 36px rgba(0, 0, 0, 0.42)',
      }}
    >
      {groups.map((group, gIdx) => (
        <React.Fragment key={gIdx}>
          {gIdx > 0 && (
            <div
              className="my-0.5 h-[1px]"
              style={{ background: 'var(--ui-border-color)' }}
            />
          )}
          <div className="flex flex-col gap-0.5">
            {group.map((item) => (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setMenu(null);
                  item.onClick();
                }}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs text-left transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                style={{
                  borderRadius: 'var(--ui-radius-control)',
                  color: item.danger
                    ? 'var(--ui-danger)'
                    : item.accent
                      ? 'var(--ui-accent)'
                      : 'var(--ui-text-primary)',
                  fontWeight: item.accent || item.danger ? 600 : 500,
                }}
                onMouseEnter={(e) => {
                  if (!item.disabled) {
                    e.currentTarget.style.background = item.danger
                      ? 'rgba(239, 68, 68, 0.14)'
                      : 'var(--ui-bg-elevated)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'transparent';
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="shrink-0"
                    style={{
                      color: item.danger
                        ? 'var(--ui-danger)'
                        : item.accent
                          ? 'var(--ui-accent)'
                          : 'var(--ui-text-secondary)',
                    }}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.shortcut && (
                  <span
                    className="font-mono-tech text-[10px] shrink-0 opacity-60"
                  >
                    {item.shortcut}
                  </span>
                )}
              </button>
            ))}
          </div>
        </React.Fragment>
      ))}
      </div>
      {confirmModal}
    </>
  );
};
