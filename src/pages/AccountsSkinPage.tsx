import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Check,
  ExternalLink,
  EyeOff,
  Feather,
  Link2,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { AetheriumIcon } from '../components/common/AetheriumIcon';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  DeviceCodeResponse,
  MojangCapeInfo,
  SavedSkinOutfit,
  SkinVariant,
} from '../types';
import { TactileButton } from '../components/common/UiverseComponents';
import {
  OFFICIAL_DEFAULT_ALEX_URL,
  OFFICIAL_DEFAULT_STEVE_URL,
  SkinViewer3D,
} from '../components/skin/SkinViewer3D';
import {
  CapeThumbnailPreview,
  SkinCharacterCardPreview,
} from '../components/skin/SkinThumbnails';
import { PlayerHeadAvatar } from '../components/layout/WindowTitlebar';

type StudioTab = 'skins' | 'capes' | 'outfits';

interface DefaultSkinDef {
  id: string;
  name: string;
  variant: SkinVariant;
  url: string;
}

const DEFAULT_SKINS_BASE =
  'https://raw.githubusercontent.com/InventivetalentDev/minecraft-assets/1.21/assets/minecraft/textures/entity/player';

const DEFAULT_MINECRAFT_SKINS: DefaultSkinDef[] = [
  { id: 'steve', name: 'Steve', variant: 'Classic', url: `${DEFAULT_SKINS_BASE}/wide/steve.png` },
  { id: 'alex', name: 'Alex', variant: 'Slim', url: `${DEFAULT_SKINS_BASE}/slim/alex.png` },
  { id: 'zuri', name: 'Zuri', variant: 'Classic', url: `${DEFAULT_SKINS_BASE}/wide/zuri.png` },
  { id: 'sunny', name: 'Sunny', variant: 'Classic', url: `${DEFAULT_SKINS_BASE}/wide/sunny.png` },
  { id: 'noor', name: 'Noor', variant: 'Slim', url: `${DEFAULT_SKINS_BASE}/slim/noor.png` },
  { id: 'makena', name: 'Makena', variant: 'Slim', url: `${DEFAULT_SKINS_BASE}/slim/makena.png` },
  { id: 'kai', name: 'Kai', variant: 'Classic', url: `${DEFAULT_SKINS_BASE}/wide/kai.png` },
  { id: 'efe', name: 'Efe', variant: 'Slim', url: `${DEFAULT_SKINS_BASE}/slim/efe.png` },
  { id: 'ari', name: 'Ari', variant: 'Classic', url: `${DEFAULT_SKINS_BASE}/wide/ari.png` },
];

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Failed to read file'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('File read error'));
    reader.readAsDataURL(file);
  });
}

export const AccountsSkinPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const activeKit = useLauncherStore((s) => s.activeKit);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const loginMicrosoftPopup = useLauncherStore((s) => s.loginMicrosoftPopup);
  const startMicrosoftLogin = useLauncherStore((s) => s.startMicrosoftLogin);
  const pollMicrosoftLogin = useLauncherStore((s) => s.pollMicrosoftLogin);
  const removeAccount = useLauncherStore((s) => s.removeAccount);
  const setActiveAccount = useLauncherStore((s) => s.setActiveAccount);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  const [tab, setTab] = useState<StudioTab>('skins');
  const [searchInput, setSearchInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  // Draft preview state (shown live on the right 3D stage)
  const [draftSkinUrl, setDraftSkinUrl] = useState<string | undefined>(undefined);
  const [draftSkinB64, setDraftSkinB64] = useState<string | null>(null);
  const [draftVariant, setDraftVariant] = useState<SkinVariant>('Classic');
  const [applyingSkin, setApplyingSkin] = useState(false);
  const [resettingSkin, setResettingSkin] = useState(false);

  // Capes state
  const [capes, setCapes] = useState<MojangCapeInfo[]>([]);
  const [activeCapeId, setActiveCapeId] = useState<string | null>(null);
  const [activeCapeUrl, setActiveCapeUrl] = useState<string | undefined>(undefined);
  const [loadingCapes, setLoadingCapes] = useState(false);
  const [updatingCapeId, setUpdatingCapeId] = useState<string | null>(null);
  const [showElytra, setShowElytra] = useState(false);

  // Outfits state
  const [outfits, setOutfits] = useState<SavedSkinOutfit[]>([]);
  const [saveOutfitOpen, setSaveOutfitOpen] = useState(false);
  const [outfitName, setOutfitName] = useState('');
  const [savingOutfit, setSavingOutfit] = useState(false);

  // Account manager modal state
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [msDeviceData, setMsDeviceData] = useState<DeviceCodeResponse | null>(null);
  const [msLoading, setMsLoading] = useState(false);
  const [msPolling, setMsPolling] = useState(false);
  const [msCopiedCode, setMsCopiedCode] = useState(false);

  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>({
    width: 280,
    height: 340,
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      setStageSize({ width: rect.width, height: rect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const flash = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  };

  // Sync draft state when active account changes
  useEffect(() => {
    const initialVariant: SkinVariant = activeAccount?.skin_variant ?? 'Classic';
    const fallbackUrl =
      initialVariant === 'Slim'
        ? OFFICIAL_DEFAULT_ALEX_URL
        : OFFICIAL_DEFAULT_STEVE_URL;
    setDraftSkinUrl(activeAccount?.skin_url || fallbackUrl);
    setDraftSkinB64(null);
    setDraftVariant(initialVariant);
    setActiveCapeUrl(activeAccount?.cape_url ?? undefined);
    setActiveCapeId(null);
    setCapes([]);

    if (!activeAccount) return;
    setLoadingCapes(true);
    tauriClient
      .getMojangCosmetics(activeAccount.id)
      .then((res) => {
        setCapes(res.capes);
        setActiveCapeId(res.active_cape_id ?? null);
        if (res.skin_url) {
          setDraftSkinUrl(res.skin_url);
        }
        setDraftVariant(res.skin_variant);
        const equipped = res.capes.find((c) => c.id === res.active_cape_id);
        setActiveCapeUrl(equipped?.url ?? undefined);
      })
      .catch(() => {
        // Silent when offline or token expired
      })
      .finally(() => setLoadingCapes(false));
  }, [activeAccount?.id]);

  // Load saved outfits
  useEffect(() => {
    tauriClient
      .listSkinOutfits()
      .then(setOutfits)
      .catch(() => {});
  }, []);

  const isDirty = Boolean(
    draftSkinB64 ||
      (draftSkinUrl && draftSkinUrl !== (activeAccount?.skin_url ?? undefined)) ||
      (activeAccount && draftVariant !== activeAccount.skin_variant),
  );

  const handleLookupOrUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const raw = searchInput.trim();
    if (!raw) return;

    // Direct URL support
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      setDraftSkinUrl(raw);
      setDraftSkinB64(null);
      flash('ok', language === 'vi' ? 'Đã xem trước skin từ URL' : 'Previewing skin from URL');
      return;
    }

    setLookingUp(true);
    try {
      const res = await tauriClient.lookupMojangSkin(raw);
      setDraftSkinUrl(res.skin_url);
      setDraftSkinB64(null);
      setDraftVariant(res.variant);
      flash(
        'ok',
        language === 'vi'
          ? `Đã tải skin của ${res.username}`
          : `Loaded ${res.username}'s skin`,
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setLookingUp(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const b64 = await readFileAsBase64(file);
      setDraftSkinB64(b64);
      setDraftSkinUrl(`data:image/png;base64,${b64}`);
      flash('ok', language === 'vi' ? `Đã chọn ${file.name}` : `Loaded ${file.name}`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplySkin = async () => {
    if (!activeAccount) {
      setAccountModalOpen(true);
      return;
    }
    if (!draftSkinB64 && !draftSkinUrl) return;
    setApplyingSkin(true);
    try {
      const updated = await tauriClient.applyMojangSkin(
        activeAccount.id,
        draftVariant,
        draftSkinB64,
        draftSkinB64 ? null : draftSkinUrl,
      );
      useLauncherStore.setState((s) => ({
        accounts: s.accounts.map((a) => (a.id === updated.id ? updated : a)),
      }));
      setDraftSkinB64(null);
      if (updated.skin_url) setDraftSkinUrl(updated.skin_url);
      flash('ok', language === 'vi' ? 'Đã áp dụng skin lên Mojang' : 'Skin applied to Mojang');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setApplyingSkin(false);
    }
  };

  const handleResetSkin = async () => {
    if (!activeAccount) {
      setAccountModalOpen(true);
      return;
    }
    setResettingSkin(true);
    try {
      const updated = await tauriClient.resetMojangSkin(activeAccount.id);
      useLauncherStore.setState((s) => ({
        accounts: s.accounts.map((a) => (a.id === updated.id ? updated : a)),
      }));
      setDraftSkinB64(null);
      setDraftSkinUrl(undefined);
      setDraftVariant('Classic');
      flash('ok', language === 'vi' ? 'Đã đặt lại về mặc định' : 'Reset to default skin');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setResettingSkin(false);
    }
  };

  const handleSelectCape = async (cape: MojangCapeInfo | null) => {
    if (!activeAccount) {
      setAccountModalOpen(true);
      return;
    }
    const targetId = cape?.id ?? null;
    setUpdatingCapeId(targetId ?? '__none__');
    try {
      const updated = await tauriClient.setMojangCape(
        activeAccount.id,
        targetId,
        cape?.url ?? null,
      );
      useLauncherStore.setState((s) => ({
        accounts: s.accounts.map((a) => (a.id === updated.id ? updated : a)),
      }));
      setActiveCapeId(targetId);
      setActiveCapeUrl(cape?.url ?? undefined);
      flash(
        'ok',
        cape
          ? language === 'vi'
            ? `Đã trang bị ${cape.alias}`
            : `Equipped ${cape.alias}`
          : language === 'vi'
            ? 'Đã ẩn áo choàng'
            : 'Cape hidden',
      );
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setUpdatingCapeId(null);
    }
  };

  const handleConfirmSaveOutfit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const urlToSave = draftSkinUrl;
    if (!urlToSave) {
      flash('err', language === 'vi' ? 'Chưa có skin để lưu' : 'No skin to save');
      return;
    }
    setSavingOutfit(true);
    try {
      const equippedCape = capes.find((c) => c.id === activeCapeId) ?? null;
      const outfit: SavedSkinOutfit = {
        id: `outfit-${Date.now()}`,
        name: outfitName.trim() || `${activeAccount?.username ?? 'Skin'} #${outfits.length + 1}`,
        skin_url: urlToSave,
        variant: draftVariant,
        cape_id: equippedCape?.id ?? null,
        cape_url: equippedCape?.url ?? activeCapeUrl ?? null,
        cape_alias: equippedCape?.alias ?? null,
        created_at: new Date().toISOString(),
      };
      const next = await tauriClient.saveSkinOutfit(outfit);
      setOutfits(next);
      setOutfitName('');
      setSaveOutfitOpen(false);
      setTab('outfits');
      flash('ok', language === 'vi' ? 'Đã lưu diện mạo' : 'Outfit saved');
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setSavingOutfit(false);
    }
  };

  const handleApplyOutfit = async (outfit: SavedSkinOutfit) => {
    setDraftSkinUrl(outfit.skin_url);
    setDraftSkinB64(outfit.skin_url.startsWith('data:') ? outfit.skin_url : null);
    setDraftVariant(outfit.variant);
    if (outfit.cape_url) setActiveCapeUrl(outfit.cape_url);
    if (activeAccount) {
      try {
        const isData = outfit.skin_url.startsWith('data:');
        const updated = await tauriClient.applyMojangSkin(
          activeAccount.id,
          outfit.variant,
          isData ? outfit.skin_url : null,
          isData ? null : outfit.skin_url,
        );
        useLauncherStore.setState((s) => ({
          accounts: s.accounts.map((a) => (a.id === updated.id ? updated : a)),
        }));
        if (outfit.cape_id) {
          await tauriClient.setMojangCape(activeAccount.id, outfit.cape_id, outfit.cape_url);
          setActiveCapeId(outfit.cape_id);
        }
        flash('ok', language === 'vi' ? `Đã áp dụng "${outfit.name}"` : `Applied "${outfit.name}"`);
      } catch (err) {
        flash('err', err instanceof Error ? err.message : String(err));
      }
    }
  };

  const handleDeleteOutfit = async (id: string) => {
    try {
      const next = await tauriClient.deleteSkinOutfit(id);
      setOutfits(next);
    } catch {
      // ignore
    }
  };

  const handleDirectPopupLogin = async () => {
    setMsLoading(true);
    try {
      const acc = await loginMicrosoftPopup();
      setAccountModalOpen(false);
      flash('ok', `${acc.username} connected`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setMsLoading(false);
    }
  };

  const handleStartMicrosoft = async () => {
    setMsLoading(true);
    try {
      const data = await startMicrosoftLogin();
      setMsDeviceData(data);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setMsLoading(false);
    }
  };

  const handlePollMicrosoft = async () => {
    if (!msDeviceData) return;
    setMsPolling(true);
    try {
      const acc = await pollMicrosoftLogin(msDeviceData.device_code);
      setMsDeviceData(null);
      flash('ok', `${acc.username} connected`);
    } catch (err) {
      flash('err', err instanceof Error ? err.message : String(err));
    } finally {
      setMsPolling(false);
    }
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 lg:grid-cols-[1fr_300px] xl:grid-cols-[1fr_340px] gap-4 overflow-hidden">
      {/* LEFT WORKSPACE */}
      <div className="flex h-full min-h-0 min-w-0 flex-col gap-3.5 overflow-y-auto pr-1">
        {toast && (
          <div
            className="flex items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-xs font-medium"
            style={{
              background:
                toast.type === 'ok'
                  ? 'rgba(16, 185, 129, 0.14)'
                  : 'rgba(239, 68, 68, 0.14)',
              border: `1px solid ${toast.type === 'ok' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
              color: toast.type === 'ok' ? '#6EE7B7' : '#FCA5A5',
            }}
          >
            <span>{toast.text}</span>
            <button type="button" onClick={() => setToast(null)}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* TAB: GIAO DIỆN (SKINS) */}
        {tab === 'skins' && (
          <div className="flex flex-col gap-5">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1
                className="font-display text-xl font-bold tracking-tight"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {language === 'vi' ? 'Đổi giao diện' : 'Change Skin'}
              </h1>
              <div className="flex items-center gap-2">
                <TactileButton
                  variant="secondary"
                  size="sm"
                  loading={resettingSkin}
                  onClick={handleResetSkin}
                  icon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  {language === 'vi' ? 'Đặt lại về mặc định' : 'Reset'}
                </TactileButton>
                <TactileButton
                  variant={isDirty ? 'play' : 'install'}
                  size="sm"
                  loading={applyingSkin}
                  onClick={handleApplySkin}
                >
                  {language === 'vi' ? 'Áp dụng giao diện' : 'Apply Skin'}
                </TactileButton>
              </div>
            </div>

            {/* Unified Search / URL / File Picker Bar */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <form
                onSubmit={handleLookupOrUrl}
                className="flex flex-1 items-center gap-2 rounded-xl px-3 h-10"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-strong)',
                }}
              >
                <AetheriumIcon name="search" className="h-4 w-4" />
                <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={
                    language === 'vi'
                      ? 'Nhập tên người chơi Minecraft hoặc URL...'
                      : 'Minecraft username or skin URL...'
                  }
                  className="flex-1 bg-transparent text-sm outline-none border-0"
                  style={{ color: 'var(--ui-text-primary)' }}
                />
                <button
                  type="submit"
                  disabled={lookingUp || !searchInput.trim()}
                  className="rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-45"
                  style={{
                    background: 'rgba(56, 189, 248, 0.14)',
                    color: 'var(--ui-accent)',
                  }}
                >
                  {lookingUp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : language === 'vi' ? (
                    'Tìm kiếm'
                  ) : (
                    'Search'
                  )}
                </button>
              </form>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png"
                onChange={handleFileSelect}
                className="hidden"
              />
              <TactileButton
                variant="secondary"
                size="md"
                onClick={() => fileInputRef.current?.click()}
                icon={<Upload className="h-4 w-4" />}
                className="h-10 px-4 rounded-xl"
              >
                {language === 'vi' ? 'Chọn tệp' : 'Upload PNG'}
              </TactileButton>
            </div>

            {/* Model Variant */}
            <div className="flex flex-col gap-2 pb-4" style={{ borderBottom: '1px solid var(--ui-border-color)' }}>
              <div className="text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                {language === 'vi' ? 'Loại người mẫu' : 'Model Type'}
              </div>
              <p className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Cổ điển có tay rộng 4px, Thon có tay nhỏ 3px.'
                  : 'Classic uses 4px arms, Slim uses 3px arms.'}
              </p>
              <div
                className="inline-flex w-fit rounded-xl p-1 gap-0.5 mt-1"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                {(
                  [
                    { id: 'Classic', vi: 'Cổ điển', en: 'Classic' },
                    { id: 'Slim', vi: 'Thon', en: 'Slim' },
                  ] as const
                ).map((m) => {
                  const active = draftVariant === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setDraftVariant(m.id)}
                      className="rounded-lg px-4 py-1.5 text-xs font-semibold transition-all"
                      style={{
                        background: active ? 'var(--ui-bg-hover)' : 'transparent',
                        color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                      }}
                    >
                      {language === 'vi' ? m.vi : m.en}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 9 Official Default Minecraft Skins */}
            <div className="flex flex-col gap-3">
              <div>
                <div className="text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                  {language === 'vi' ? 'Skin mặc định' : 'Default Skins'}
                </div>
                <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
                  {language === 'vi'
                    ? '9 skin chính thức của Minecraft.'
                    : '9 official Minecraft default skins.'}
                </p>
              </div>

              <div className="grid grid-cols-3 md:grid-cols-5 xl:grid-cols-6 gap-2.5">
                {DEFAULT_MINECRAFT_SKINS.map((skin) => {
                  const isSelected = draftSkinUrl === skin.url;
                  return (
                    <button
                      key={skin.id}
                      type="button"
                      onClick={() => {
                        setDraftSkinUrl(skin.url);
                        setDraftSkinB64(null);
                        setDraftVariant(skin.variant);
                      }}
                      className="group flex flex-col items-center gap-1.5 rounded-xl p-2.5 transition-all hover:bg-[var(--ui-bg-hover)]"
                      style={{
                        background: 'var(--ui-bg-surface)',
                        border: `1.5px solid ${isSelected ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                      }}
                    >
                      <div
                        className="flex h-[92px] w-full items-center justify-center rounded-lg"
                        style={{ background: 'var(--ui-bg-elevated)' }}
                      >
                        <SkinCharacterCardPreview
                          skinUrl={skin.url}
                          variant={skin.variant}
                          width={46}
                          height={84}
                        />
                      </div>
                      <div className="text-center">
                        <div
                          className="text-xs font-bold"
                          style={{ color: isSelected ? 'var(--ui-success)' : 'var(--ui-text-primary)' }}
                        >
                          {skin.name}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                          {skin.variant === 'Classic'
                            ? language === 'vi'
                              ? 'Cổ điển'
                              : 'Classic'
                            : language === 'vi'
                              ? 'Thon'
                              : 'Slim'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB: ÁO CHOÀNG (CAPES) */}
        {tab === 'capes' && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h1
                className="font-display text-xl font-bold tracking-tight"
                style={{ color: 'var(--ui-text-primary)' }}
              >
                {language === 'vi' ? 'Áo choàng' : 'Capes'}
              </h1>
              <span className="text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? 'Chọn áo choàng Minecraft sở hữu để trang bị.'
                  : 'Select an owned Minecraft cape to equip.'}
              </span>
            </div>

            {loadingCapes ? (
              <div className="flex items-center gap-2 text-xs py-8" style={{ color: 'var(--ui-text-muted)' }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{language === 'vi' ? 'Đang tải áo choàng từ Mojang...' : 'Loading Mojang capes...'}</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {/* No Cape option */}
                <button
                  type="button"
                  disabled={updatingCapeId !== null}
                  onClick={() => handleSelectCape(null)}
                  className="flex flex-col items-center gap-2.5 rounded-xl p-3.5 transition-all hover:bg-[var(--ui-bg-hover)] disabled:opacity-60"
                  style={{
                    background: 'var(--ui-bg-surface)',
                    border: `1.5px solid ${!activeCapeId ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                  }}
                >
                  <div
                    className="flex h-[126px] w-full items-center justify-center rounded-lg"
                    style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-text-muted)' }}
                  >
                    <EyeOff className="h-7 w-7" />
                  </div>
                  <span
                    className="text-xs font-bold"
                    style={{ color: !activeCapeId ? 'var(--ui-success)' : 'var(--ui-text-primary)' }}
                  >
                    {language === 'vi' ? 'Không có áo choàng' : 'No Cape'}
                  </span>
                </button>

                {capes.map((cape) => {
                  const isEquipped = activeCapeId === cape.id;
                  return (
                    <button
                      key={cape.id}
                      type="button"
                      disabled={updatingCapeId !== null}
                      onClick={() => handleSelectCape(cape)}
                      className="flex flex-col items-center gap-2.5 rounded-xl p-3.5 transition-all hover:bg-[var(--ui-bg-hover)] disabled:opacity-60"
                      style={{
                        background: 'var(--ui-bg-surface)',
                        border: `1.5px solid ${isEquipped ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                      }}
                    >
                      <div
                        className="flex h-[126px] w-full items-center justify-center rounded-lg"
                        style={{ background: 'var(--ui-bg-elevated)' }}
                      >
                        <CapeThumbnailPreview capeUrl={cape.url} />
                      </div>
                      <span
                        className="text-xs font-bold truncate max-w-full"
                        style={{ color: isEquipped ? 'var(--ui-success)' : 'var(--ui-text-primary)' }}
                      >
                        {cape.alias}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {!loadingCapes && capes.length === 0 && (
              <div
                className="rounded-xl p-5 text-xs"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                  color: 'var(--ui-text-secondary)',
                }}
              >
                {activeAccount
                  ? language === 'vi'
                    ? 'Tài khoản này chưa sở hữu áo choàng Minecraft nào hoặc cần đăng nhập lại.'
                    : 'No owned Minecraft capes found for this account.'
                  : language === 'vi'
                    ? 'Đăng nhập tài khoản Microsoft để xem áo choàng.'
                    : 'Sign in with Microsoft to load your capes.'}
              </div>
            )}
          </div>
        )}

        {/* TAB: KIỂU DÁNG (SAVED OUTFITS) */}
        {tab === 'outfits' && (
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h1
                  className="font-display text-xl font-bold tracking-tight"
                  style={{ color: 'var(--ui-text-primary)' }}
                >
                  {language === 'vi' ? 'Diện mạo đã lưu' : 'Saved Outfits'}
                </h1>
                <p className="text-xs mt-0.5" style={{ color: 'var(--ui-text-secondary)' }}>
                  {language === 'vi'
                    ? 'Áp dụng skin và áo choàng chỉ với một lần nhấn.'
                    : 'Apply saved skin & cape combos in one click.'}
                </p>
              </div>
              <TactileButton
                variant="install"
                size="sm"
                icon={<Bookmark className="h-3.5 w-3.5" />}
                onClick={() => setSaveOutfitOpen(true)}
              >
                {language === 'vi' ? 'Lưu diện mạo' : 'Save Outfit'}
              </TactileButton>
            </div>

            {outfits.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center gap-3 rounded-2xl py-16 px-6 text-center"
                style={{
                  background: 'var(--ui-bg-surface)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-full"
                  style={{ background: 'rgba(56, 189, 248, 0.14)', color: 'var(--ui-accent)' }}
                >
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="text-sm font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                  {language === 'vi' ? 'Lưu diện mạo đầu tiên' : 'Save your first outfit'}
                </div>
                <p className="text-xs max-w-sm" style={{ color: 'var(--ui-text-secondary)' }}>
                  {language === 'vi'
                    ? 'Chọn skin và áo choàng rồi lưu lại để đổi nhanh bất cứ lúc nào.'
                    : 'Pick a skin and cape, then save it for 1-click switching.'}
                </p>
                <TactileButton
                  variant="install"
                  size="sm"
                  icon={<Bookmark className="h-3.5 w-3.5" />}
                  onClick={() => setSaveOutfitOpen(true)}
                >
                  {language === 'vi' ? 'Lưu diện mạo' : 'Save Outfit'}
                </TactileButton>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {outfits.map((outfit) => (
                  <div
                    key={outfit.id}
                    className="group flex flex-col gap-2.5 rounded-xl p-3"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyOutfit(outfit)}
                      className="flex flex-col items-center gap-2 w-full"
                    >
                      <div
                        className="flex h-[126px] w-full items-center justify-center rounded-lg"
                        style={{ background: 'var(--ui-bg-elevated)' }}
                      >
                        <SkinCharacterCardPreview
                          skinUrl={outfit.skin_url}
                          variant={outfit.variant}
                          width={54}
                          height={108}
                        />
                      </div>
                      <div className="text-center w-full">
                        <div className="text-xs font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                          {outfit.name}
                        </div>
                        <div className="text-[10px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
                          {outfit.variant}
                          {outfit.cape_alias ? ` • ${outfit.cape_alias}` : ''}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-1.5 pt-1" style={{ borderTop: '1px solid var(--ui-border-color)' }}>
                      <button
                        type="button"
                        onClick={() => handleApplyOutfit(outfit)}
                        className="flex-1 rounded-lg py-1 text-[11px] font-semibold transition-colors"
                        style={{
                          background: 'var(--ui-install-bg)',
                          color: 'var(--ui-install-text)',
                        }}
                      >
                        {language === 'vi' ? 'Áp dụng' : 'Apply'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOutfit(outfit.id)}
                        aria-label="Delete outfit"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-red-500/15 hover:text-red-400"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        <AetheriumIcon name="trash" className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* RIGHT STICKY 3D STAGE */}
      <aside className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden">
        <div
          className="flex-1 min-h-0 rounded-2xl p-2 flex flex-col gap-2 overflow-hidden"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
            boxShadow: 'var(--ui-shadow-card)',
          }}
        >
          {/* 3-Tab Segmented Switch */}
          <div
            className="grid shrink-0 grid-cols-3 rounded-xl p-1 gap-0.5"
            style={{ background: 'var(--ui-bg-elevated)' }}
          >
            {(
              [
                { id: 'skins', vi: 'Giao diện', en: 'Skins' },
                { id: 'capes', vi: 'Áo choàng', en: 'Capes' },
                { id: 'outfits', vi: 'Kiểu dáng', en: 'Outfits' },
              ] as const
            ).map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className="rounded-lg py-2 text-xs font-semibold transition-all whitespace-nowrap"
                  style={{
                    background: active ? 'var(--ui-bg-hover)' : 'transparent',
                    color: active ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
                  }}
                >
                  {language === 'vi' ? t.vi : t.en}
                </button>
              );
            })}
          </div>

          {/* Tall Full-Body 3D Studio Stage (opaque studio lighting cone so wallpaper never bleeds through) */}
          <div
            ref={stageRef}
            className="relative flex-1 min-h-0 flex flex-col items-center justify-center rounded-xl overflow-hidden"
            style={{
              background:
                activeKit === 'aether-pearl'
                  ? 'radial-gradient(ellipse 85% 60% at 50% 0%, #FFFFFF 0%, #EEF2F8 46%, #DFE6F1 100%)'
                  : 'radial-gradient(ellipse 85% 62% at 50% 0%, #243044 0%, #121826 48%, #0B0E14 100%)',
            }}
          >
            {/* Subtle overhead studio softbox beam */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-44"
              style={{
                background:
                  activeKit === 'aether-pearl'
                    ? 'radial-gradient(ellipse 60% 100% at 50% -10%, rgba(255,255,255,0.9) 0%, rgba(255,255,255,0) 75%)'
                    : 'radial-gradient(ellipse 60% 100% at 50% -10%, rgba(186,230,253,0.18) 0%, rgba(186,230,253,0) 75%)',
              }}
            />
            <div className="relative z-10">
              <SkinViewer3D
                skinUrl={draftSkinUrl}
                capeUrl={activeCapeUrl}
                variant={draftVariant}
                width={Math.max(200, Math.min(310, Math.floor(stageSize.width - 8)))}
                height={Math.max(190, Math.min(440, Math.floor(stageSize.height - 8)))}
                animation="idle"
                showOuterLayer
                showElytra={showElytra}
                autoRotate={false}
                showTexturePreview={false}
              />
            </div>
          </div>

          {/* Elytra toggle on Capes tab */}
          {tab === 'capes' && activeCapeUrl && (
            <button
              type="button"
              onClick={() => setShowElytra((v) => !v)}
              className="mx-auto shrink-0 inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors"
              style={{
                background: showElytra ? 'rgba(56, 189, 248, 0.16)' : 'var(--ui-bg-elevated)',
                color: showElytra ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              <Feather className="h-3.5 w-3.5" />
              <span>{language === 'vi' ? 'Hiển thị Elytra' : 'Preview Elytra'}</span>
            </button>
          )}
        </div>

        {/* Save Outfit Pill / Inline Form */}
        {saveOutfitOpen ? (
          <form onSubmit={handleConfirmSaveOutfit} className="flex shrink-0 gap-1.5">
            <input
              type="text"
              autoFocus
              value={outfitName}
              onChange={(e) => setOutfitName(e.target.value)}
              placeholder={language === 'vi' ? 'Tên diện mạo...' : 'Outfit name...'}
              className="ui-input text-xs min-h-[38px] flex-1"
            />
            <TactileButton variant="play" size="sm" type="submit" loading={savingOutfit}>
              <Check className="h-4 w-4" />
            </TactileButton>
            <TactileButton variant="secondary" size="sm" onClick={() => setSaveOutfitOpen(false)}>
              <X className="h-4 w-4" />
            </TactileButton>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setSaveOutfitOpen(true)}
            className="flex shrink-0 h-10 w-full items-center justify-center gap-2 rounded-xl text-xs font-semibold transition-colors hover:brightness-110"
            style={{
              background: 'rgba(56, 189, 248, 0.13)',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              color: 'var(--ui-accent)',
            }}
          >
            <Bookmark className="h-3.5 w-3.5" />
            <span>{language === 'vi' ? 'Lưu diện mạo' : 'Save Outfit'}</span>
          </button>
        )}

        {/* Active Account Switcher Trigger */}
        <button
          type="button"
          onClick={() => setAccountModalOpen(true)}
          className="flex shrink-0 h-10 w-full items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
            color: 'var(--ui-text-primary)',
          }}
        >
          <PlayerHeadAvatar
            username={activeAccount?.username}
            skinUrl={activeAccount?.skin_url}
            size={20}
          />
          <span className="truncate max-w-[180px]">
            {activeAccount
              ? activeAccount.username
              : language === 'vi'
                ? 'Đăng nhập Microsoft'
                : 'Sign in with Microsoft'}
          </span>
          <Pencil className="h-3 w-3 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />
        </button>
      </aside>

      {/* MICROSOFT ACCOUNTS MODAL */}
      {accountModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAccountModalOpen(false);
          }}
        >
          <div
            className="w-full max-w-[460px] rounded-2xl p-5 flex flex-col gap-4"
            style={{
              background: 'var(--ui-bg-surface)',
              border: '1px solid var(--ui-border-strong)',
              boxShadow: 'var(--ui-shadow-popover)',
            }}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold" style={{ color: 'var(--ui-text-primary)' }}>
                {language === 'vi' ? 'Tài khoản Microsoft' : 'Microsoft Accounts'}
              </h2>
              <button
                type="button"
                onClick={() => setAccountModalOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--ui-bg-hover)]"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
              {accounts.map((acc) => {
                const active = acc.id === activeAccount?.id;
                return (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-xl px-3 py-2.5"
                    style={{
                      background: active ? 'var(--ui-bg-hover)' : 'var(--ui-bg-elevated)',
                      border: `1px solid ${active ? 'var(--ui-success)' : 'var(--ui-border-color)'}`,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveAccount(acc.id);
                        setAccountModalOpen(false);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <PlayerHeadAvatar
                        username={acc.username}
                        skinUrl={acc.skin_url}
                        size={28}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                          {acc.username}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--ui-text-muted)' }}>
                          Microsoft Licensed
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeAccount(acc.id)}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg hover:bg-red-500/15 hover:text-red-400"
                      style={{ color: 'var(--ui-text-muted)' }}
                      aria-label={`Remove ${acc.username}`}
                    >
                      <AetheriumIcon name="trash" className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}

              {accounts.length === 0 && (
                <p className="text-xs text-center py-4" style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi' ? 'Chưa đăng nhập tài khoản nào.' : 'No Microsoft accounts yet.'}
                </p>
              )}
            </div>

            {msDeviceData ? (
              <div
                className="rounded-xl p-4 flex flex-col gap-3"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-xl font-bold tracking-widest" style={{ color: 'var(--ui-accent)' }}>
                    {msDeviceData.user_code}
                  </span>
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    icon={msCopiedCode ? <Check className="h-3.5 w-3.5" /> : <AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                    onClick={() => {
                      navigator.clipboard?.writeText(msDeviceData.user_code).catch(() => {});
                      setMsCopiedCode(true);
                      setTimeout(() => setMsCopiedCode(false), 1800);
                    }}
                  >
                    {msCopiedCode ? 'Copied' : 'Copy'}
                  </TactileButton>
                </div>
                <div className="flex gap-2">
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    fullWidth
                    icon={<ExternalLink className="h-3.5 w-3.5" />}
                    onClick={() => tauriClient.openExternalUrl(msDeviceData.verification_uri)}
                  >
                    microsoft.com/link
                  </TactileButton>
                  <TactileButton
                    variant="play"
                    size="sm"
                    fullWidth
                    loading={msPolling}
                    onClick={handlePollMicrosoft}
                  >
                    {language === 'vi' ? 'Xác nhận' : 'Verify'}
                  </TactileButton>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <TactileButton
                  variant="play"
                  size="md"
                  fullWidth
                  loading={msLoading}
                  icon={accounts.length > 0 ? <Plus className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                  onClick={handleDirectPopupLogin}
                >
                  {language === 'vi' ? 'Thêm tài khoản Microsoft' : 'Add Microsoft Account'}
                </TactileButton>
                <button
                  type="button"
                  disabled={msLoading}
                  onClick={handleStartMicrosoft}
                  className="self-center text-[11px] font-medium underline underline-offset-4 opacity-70 hover:opacity-100 disabled:opacity-40"
                  style={{ color: 'var(--ui-text-secondary)' }}
                >
                  {language === 'vi' ? 'Dùng mã đăng nhập thay thế' : 'Use an alternative sign-in code'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
