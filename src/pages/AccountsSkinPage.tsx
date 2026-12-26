import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Footprints,
  Layers,
  Loader2,
  RefreshCw,
  Server,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Wifi,
  WifiOff,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type { DeviceCodeResponse, SkinVariant } from '../types';
import {
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseToggle,
} from '../components/common/UiverseComponents';
import { SkinViewer3D } from '../components/skin/SkinViewer3D';

type AnimMode = 'idle' | 'walk' | 'run' | 'fly';

const POPULAR_SKINS = ['Notch', 'Dream', 'Technoblade', 'Grian', 'Mumbo'];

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
  const settings = useLauncherStore((s) => s.settings);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const startMicrosoftLogin = useLauncherStore((s) => s.startMicrosoftLogin);
  const pollMicrosoftLogin = useLauncherStore((s) => s.pollMicrosoftLogin);
  const removeAccount = useLauncherStore((s) => s.removeAccount);
  const setActiveAccount = useLauncherStore((s) => s.setActiveAccount);
  const updateAccountSkin = useLauncherStore((s) => s.updateAccountSkin);
  const cloneMojangSkin = useLauncherStore((s) => s.cloneMojangSkin);

  // Microsoft Device Code modal state
  const [msFlowOpen, setMsFlowOpen] = useState(false);
  const [msDeviceData, setMsDeviceData] = useState<DeviceCodeResponse | null>(null);
  const [msLoading, setMsLoading] = useState(false);
  const [msPolling, setMsPolling] = useState(false);
  const [msCopiedCode, setMsCopiedCode] = useState(false);

  // 3D Skin & Cape Studio state
  const [animMode, setAnimMode] = useState<AnimMode>('idle');
  const [showOuterLayer, setShowOuterLayer] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [studioVariant, setStudioVariant] = useState<SkinVariant>('Classic');
  const [mojangCloneName, setMojangCloneName] = useState('');
  const [cloningSkin, setCloningSkin] = useState(false);
  const [uploadingSkin, setUploadingSkin] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  const skinInputRef = useRef<HTMLInputElement | null>(null);
  const capeInputRef = useRef<HTMLInputElement | null>(null);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  useEffect(() => {
    if (activeAccount) {
      setStudioVariant(activeAccount.skin_variant);
    }
  }, [activeAccount?.id, activeAccount?.skin_variant]);

  const handleStartMicrosoft = async () => {
    setMsLoading(true);
    setFeedback(null);
    try {
      const data = await startMicrosoftLogin();
      setMsDeviceData(data);
      setMsFlowOpen(true);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setMsLoading(false);
    }
  };

  const handlePollMicrosoft = async () => {
    if (!msDeviceData) return;
    setMsPolling(true);
    setFeedback(null);
    try {
      const profile = await pollMicrosoftLogin(msDeviceData.device_code);
      setMsFlowOpen(false);
      setMsDeviceData(null);
      setFeedback({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đăng nhập Microsoft thành công: ${profile.username}`
            : `Signed in with Microsoft: ${profile.username}`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setMsPolling(false);
    }
  };

  const handleCopyDeviceCode = () => {
    if (!msDeviceData) return;
    navigator.clipboard?.writeText(msDeviceData.user_code).catch(() => {});
    setMsCopiedCode(true);
    setTimeout(() => setMsCopiedCode(false), 1800);
  };

  const handleOpenMicrosoftLink = async () => {
    if (!msDeviceData) return;
    navigator.clipboard?.writeText(msDeviceData.user_code).catch(() => {});
    setMsCopiedCode(true);
    setTimeout(() => setMsCopiedCode(false), 1800);
    try {
      await tauriClient.openExternalUrl(msDeviceData.verification_uri);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleUploadTexture = async (
    e: React.ChangeEvent<HTMLInputElement>,
    isCape: boolean,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeAccount) return;
    setUploadingSkin(true);
    setFeedback(null);
    try {
      const base64 = await readFileAsBase64(file);
      await updateAccountSkin(activeAccount.id, base64, isCape, studioVariant);
      setFeedback({
        type: 'ok',
        text: isCape
          ? language === 'vi'
            ? 'Đã cập nhật áo choàng (.png) cho Local Skin Server!'
            : 'Updated Cape (.png) on Local Skin Server!'
          : language === 'vi'
            ? 'Đã cập nhật Skin (.png) cho Local Skin Server!'
            : 'Updated Skin (.png) on Local Skin Server!',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setUploadingSkin(false);
    }
  };

  const handleCloneMojang = async (targetName?: string) => {
    const name = (targetName ?? mojangCloneName).trim();
    if (!name || !activeAccount) return;
    setCloningSkin(true);
    setFeedback(null);
    try {
      await cloneMojangSkin(activeAccount.id, name);
      setMojangCloneName(name);
      setFeedback({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã sao chép skin Mojang của "${name}" cho ${activeAccount.username}!`
            : `Cloned Mojang skin from "${name}" to ${activeAccount.username}!`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCloningSkin(false);
    }
  };

  const handleVariantSwitch = async (nextVariant: SkinVariant) => {
    setStudioVariant(nextVariant);
    if (activeAccount) {
      try {
        await updateAccountSkin(
          activeAccount.id,
          '',
          false,
          nextVariant,
        );
      } catch {
        // Keep preview variant active
      }
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <h1 className="font-display text-lg font-bold">
          {translate(language, 'accounts.title')}
        </h1>
        <UiverseBadge tone="success" icon={<Wifi className="h-3.5 w-3.5" />}>
          {language === 'vi' ? 'Chỉ hỗ trợ tài khoản Microsoft bản quyền' : 'Licensed Microsoft Accounts Only'}
        </UiverseBadge>
      </div>

      {feedback && (
        <UiverseCard
          padding="sm"
          className="flex items-center justify-between gap-3"
          style={{
            borderColor:
              feedback.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
          }}
        >
          <span
            className="text-xs font-medium"
            style={{
              color:
                feedback.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
            }}
          >
            {feedback.text}
          </span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-mono-tech underline"
          >
            OK
          </button>
        </UiverseCard>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left 7 Cols: Saved Accounts & 3 Auth Engines */}
        <div className="xl:col-span-7 flex flex-col gap-5 min-w-0">
          {/* Saved Accounts */}
          <UiverseCard padding="md" className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                  {language === 'vi'
                    ? `Tài khoản đã lưu (${accounts.length})`
                    : `Saved Accounts (${accounts.length})`}
                </h2>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {accounts.map((acc) => {
                const isSelected = acc.id === activeAccount?.id;
                return (
                  <div
                    key={acc.id}
                    className="ui-panel p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{
                      borderRadius: 'var(--ui-radius-control)',
                      borderColor: isSelected
                        ? 'var(--ui-accent)'
                        : 'var(--ui-border-color)',
                      boxShadow: isSelected ? 'var(--ui-glow-accent)' : 'none',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center font-display text-xs font-bold uppercase"
                        style={{
                          background: isSelected
                            ? 'var(--ui-accent)'
                            : 'var(--ui-bg-surface)',
                          color: isSelected
                            ? 'var(--ui-accent-contrast)'
                            : 'var(--ui-text-primary)',
                          borderRadius: 'var(--ui-radius-control)',
                          border: '1px solid var(--ui-border-color)',
                        }}
                      >
                        {acc.username.slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold truncate">
                            {acc.username}
                          </span>
                          <UiverseBadge
                            tone={
                              acc.account_type === 'Microsoft'
                                ? 'success'
                                : acc.account_type === 'Offline'
                                  ? 'warning'
                                  : 'accent'
                            }
                            icon={<Wifi className="h-3 w-3" />}
                          >
                            Microsoft
                          </UiverseBadge>
                        </div>
                        <div
                          className="font-mono-tech text-[11px] truncate mt-0.5"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          UUID: {acc.uuid}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isSelected ? (
                        <UiverseBadge tone="accent" icon={<Check className="h-3 w-3" />}>
                          {translate(language, 'accounts.activeAccount')}
                        </UiverseBadge>
                      ) : (
                        <TactileButton
                          variant="secondary"
                          size="sm"
                          onClick={() => setActiveAccount(acc.id)}
                        >
                          {language === 'vi' ? 'Chọn' : 'Select'}
                        </TactileButton>
                      )}
                      <TactileButton
                        variant="ghost"
                        size="sm"
                        onClick={() => removeAccount(acc.id)}
                        aria-label={`Remove ${acc.username}`}
                        icon={<Trash2 className="h-3.5 w-3.5" />}
                      />
                    </div>
                  </div>
                );
              })}

              {accounts.length === 0 && (
                <p className="text-xs py-3" style={{ color: 'var(--ui-text-muted)' }}>
                  {language === 'vi'
                    ? 'Chưa có tài khoản nào. Hãy tạo tài khoản Offline hoặc đăng nhập bên dưới.'
                    : 'No accounts added yet. Create an Offline account or sign in below.'}
                </p>
              )}
            </div>
          </UiverseCard>

          {/* Microsoft Official Authentication */}
          <UiverseCard padding="lg" className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                  {language === 'vi'
                    ? 'Đăng nhập Tài khoản Microsoft / Minecraft Bản quyền'
                    : 'Sign In with Microsoft / Licensed Minecraft Account'}
                </h2>
              </div>
              <UiverseBadge tone="success" icon={<Wifi className="h-3 w-3" />}>
                Official OAuth2
              </UiverseBadge>
            </div>

            <div className="flex flex-col gap-4">
              <div
                className="ui-panel p-4 flex flex-col gap-2 text-xs leading-relaxed"
                style={{
                  borderRadius: 'var(--ui-radius-control)',
                  color: 'var(--ui-text-secondary)',
                }}
              >
                <p>
                  {language === 'vi'
                    ? 'Launcher chỉ hỗ trợ tài khoản Microsoft/Minecraft bản quyền qua Microsoft Device Code Flow (OAuth2 -> Xbox Live -> XSTS -> Minecraft Services). Bạn có thể đăng nhập nhiều tài khoản và chuyển đổi nhanh.'
                    : 'This launcher requires a licensed Minecraft account via Microsoft Device Code Flow (OAuth2 -> Xbox Live -> XSTS -> Minecraft Services). Multiple Microsoft accounts are supported for quick switching.'}
                </p>
                <p className="font-mono-tech text-[11px]" style={{ color: 'var(--ui-text-muted)' }}>
                  Client ID:{' '}
                  {settings.microsoft_client_id
                    ? settings.microsoft_client_id
                    : 'Built-in Public Client ID'}
                </p>
              </div>

              <div className="flex justify-start">
                <TactileButton
                  variant="primary"
                  size="md"
                  loading={msLoading}
                  onClick={handleStartMicrosoft}
                  icon={<Wifi className="h-4 w-4" />}
                >
                  {translate(language, 'accounts.startMicrosoftFlow')}
                </TactileButton>
              </div>
            </div>
          </UiverseCard>
        </div>

        {/* Right 5 Cols: 3D Skin & Cape Studio */}
        <UiverseCard
          prismatic
          padding="lg"
          className="xl:col-span-5 flex flex-col gap-4 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
              <h2 className="font-display text-xs font-bold uppercase tracking-wide">
                {translate(language, 'accounts.skinStudio')}
              </h2>
            </div>
            {activeAccount && (
              <UiverseBadge tone="accent">{activeAccount.username}</UiverseBadge>
            )}
          </div>

          {/* Interactive 3D Viewport */}
          <div
            className="flex flex-col items-center justify-center py-3 relative"
            style={{
              background: 'var(--ui-bg-elevated)',
              border: 'var(--ui-border-width) solid var(--ui-border-color)',
              borderRadius: 'var(--ui-radius-card)',
            }}
          >
            <SkinViewer3D
              skinUrl={activeAccount?.skin_url ?? undefined}
              capeUrl={activeAccount?.cape_url ?? undefined}
              variant={studioVariant}
              width={250}
              height={310}
              animation={animMode}
              showOuterLayer={showOuterLayer}
              autoRotate={autoRotate}
            />
          </div>

          {/* Animation & Layer Controls */}
          <div className="grid grid-cols-4 gap-2">
            {(
              [
                { id: 'idle', label: 'Idle', icon: User },
                { id: 'walk', label: 'Walk', icon: Footprints },
                { id: 'run', label: 'Run', icon: Zap },
                { id: 'fly', label: 'Fly', icon: Wind },
              ] as Array<{
                id: AnimMode;
                label: string;
                icon: React.ComponentType<{ className?: string }>;
              }>
            ).map((anim) => {
              const Icon = anim.icon;
              return (
                <TactileButton
                  key={anim.id}
                  variant={animMode === anim.id ? 'primary' : 'secondary'}
                  size="sm"
                  fullWidth
                  onClick={() => setAnimMode(anim.id)}
                  icon={<Icon className="h-3.5 w-3.5" />}
                >
                  {anim.label}
                </TactileButton>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div
              className="ui-panel px-3 py-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <UiverseToggle
                checked={showOuterLayer}
                onChange={setShowOuterLayer}
                label={translate(language, 'accounts.outerLayer')}
              />
            </div>
            <div
              className="ui-panel px-3 py-2"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <UiverseToggle
                checked={autoRotate}
                onChange={setAutoRotate}
                label={language === 'vi' ? 'Tự xoay 3D' : 'Auto-Rotate'}
              />
            </div>
          </div>

          {/* Arm Variant Classic vs Slim */}
          <div className="flex flex-col gap-2">
            <span
              className="text-xs font-semibold flex items-center gap-1.5"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              <Layers className="h-3.5 w-3.5" />
              {language === 'vi' ? 'Kiểu tay nhân vật:' : 'Arm Model:'}
            </span>
            <div className="grid grid-cols-2 gap-2.5">
              <TactileButton
                variant={studioVariant === 'Classic' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => handleVariantSwitch('Classic')}
              >
                {translate(language, 'accounts.armClassic')}
              </TactileButton>
              <TactileButton
                variant={studioVariant === 'Slim' ? 'primary' : 'secondary'}
                size="sm"
                fullWidth
                onClick={() => handleVariantSwitch('Slim')}
              >
                {translate(language, 'accounts.armSlim')}
              </TactileButton>
            </div>
          </div>

          {/* Local PNG Skin & Cape Upload */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-stretch">
            <input
              ref={skinInputRef}
              type="file"
              accept="image/png"
              onChange={(e) => handleUploadTexture(e, false)}
              className="hidden"
            />
            <input
              ref={capeInputRef}
              type="file"
              accept="image/png"
              onChange={(e) => handleUploadTexture(e, true)}
              className="hidden"
            />
            <TactileButton
              variant="primary"
              size="md"
              fullWidth
              loading={uploadingSkin}
              disabled={!activeAccount}
              onClick={() => skinInputRef.current?.click()}
              icon={<Upload className="h-3.5 w-3.5" />}
              className="text-xs px-3"
            >
              {translate(language, 'accounts.uploadSkin')}
            </TactileButton>
            <TactileButton
              variant="secondary"
              size="md"
              fullWidth
              loading={uploadingSkin}
              disabled={!activeAccount}
              onClick={() => capeInputRef.current?.click()}
              icon={<Upload className="h-3.5 w-3.5" />}
              className="text-xs px-3"
            >
              {translate(language, 'accounts.uploadCape')}
            </TactileButton>
          </div>

          {/* Clone Skin by Mojang Username */}
          <div
            className="ui-panel p-3.5 flex flex-col gap-2.5"
            style={{ borderRadius: 'var(--ui-radius-control)' }}
          >
            <div className="text-xs font-semibold flex items-center gap-1.5">
              <Download className="h-3.5 w-3.5" style={{ color: 'var(--ui-accent)' }} />
              <span>{translate(language, 'accounts.cloneMojang')}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                id="accounts-mojang-clone"
                name="mojangCloneName"
                type="text"
                value={mojangCloneName}
                onChange={(e) => setMojangCloneName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCloneMojang();
                }}
                placeholder={translate(language, 'accounts.clonePlaceholder')}
                aria-label={translate(language, 'accounts.clonePlaceholder')}
                className="ui-input text-xs flex-1"
              />
              <TactileButton
                variant="primary"
                size="md"
                loading={cloningSkin}
                disabled={!activeAccount || !mojangCloneName.trim()}
                onClick={() => handleCloneMojang()}
                className="text-xs shrink-0"
              >
                {translate(language, 'accounts.cloneBtn')}
              </TactileButton>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {POPULAR_SKINS.map((name) => (
                <button
                  key={name}
                  type="button"
                  disabled={!activeAccount || cloningSkin}
                  onClick={() => handleCloneMojang(name)}
                  className="ui-badge hover:border-[var(--ui-accent)] transition-colors cursor-pointer"
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </UiverseCard>
      </div>

      {/* Microsoft Device Code Flow Modal */}
      {msFlowOpen && msDeviceData && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(6px)' }}
        >
          <UiverseCard
            elevated
            prismatic
            padding="lg"
            className="w-full max-w-lg flex flex-col gap-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold">
                Microsoft Device Code Login
              </h3>
              <button
                type="button"
                onClick={() => setMsFlowOpen(false)}
                className="inline-flex h-8 w-8 items-center justify-center rounded opacity-70 hover:opacity-100"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs leading-relaxed" style={{ color: 'var(--ui-text-secondary)' }}>
              {language === 'vi'
                ? '1. Sao chép mã gồm 8 ký tự bên dưới, mở trang microsoft.com/link và dán mã để xác nhận.'
                : '1. Copy the 8-character code below, open microsoft.com/link, and authorize this launcher.'}
            </p>

            <div
              className="ui-panel p-4 flex items-center justify-between gap-3"
              style={{ borderRadius: 'var(--ui-radius-control)' }}
            >
              <span
                className="font-mono-tech text-2xl font-bold tracking-widest select-all"
                style={{ color: 'var(--ui-accent)' }}
              >
                {msDeviceData.user_code}
              </span>
              <TactileButton
                variant="secondary"
                size="sm"
                onClick={handleCopyDeviceCode}
                icon={
                  msCopiedCode ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
              >
                {msCopiedCode ? 'Copied' : 'Copy'}
              </TactileButton>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-stretch">
              <TactileButton
                variant="secondary"
                size="md"
                fullWidth
                onClick={handleOpenMicrosoftLink}
                icon={<ExternalLink className="h-4 w-4" />}
                className="text-xs px-3"
              >
                {translate(language, 'accounts.openMicrosoftLink')}
              </TactileButton>
              <TactileButton
                variant="primary"
                size="md"
                fullWidth
                loading={msPolling}
                onClick={handlePollMicrosoft}
                icon={
                  msPolling ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )
                }
                className="text-xs px-3"
              >
                {translate(language, 'accounts.pollMicrosoft')}
              </TactileButton>
            </div>
          </UiverseCard>
        </div>
      )}
    </div>
  );
};
