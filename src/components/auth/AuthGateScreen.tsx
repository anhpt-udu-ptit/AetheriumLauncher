import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Layers,
  Loader2,
  Minus,
  Sparkles,
  Square,
  X,
  Zap,
} from 'lucide-react';
import { AetheriumIcon } from '../common/AetheriumIcon';
import { AetheriumLogo } from '../common/AetheriumLogo';
import mcAuthBanner from '../../assets/mc-auth-banner.jpg';
import { isTauriRuntime, tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { DeviceCodeResponse } from '../../types';

const MicrosoftIcon: React.FC<{ className?: string }> = ({ className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 21 21" className={className} aria-hidden="true">
    <rect x="1" y="1" width="9" height="9" fill="#F25022" />
    <rect x="11" y="1" width="9" height="9" fill="#7FBA00" />
    <rect x="1" y="11" width="9" height="9" fill="#00A4EF" />
    <rect x="11" y="11" width="9" height="9" fill="#FFB900" />
  </svg>
);

export const AuthGateScreen: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const setLanguage = useLauncherStore((s) => s.setLanguage);
  const loginMicrosoftPopup = useLauncherStore((s) => s.loginMicrosoftPopup);
  const startMicrosoftLogin = useLauncherStore((s) => s.startMicrosoftLogin);
  const pollMicrosoftLogin = useLauncherStore((s) => s.pollMicrosoftLogin);

  const [deviceData, setDeviceData] = useState<DeviceCodeResponse | null>(null);
  const [popupPending, setPopupPending] = useState(false);
  const [starting, setStarting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const cancelRef = useRef(false);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    tauriClient.windowIsMaximized().then(setIsMaximized).catch(() => {});
  }, []);

  const handleDragMouseDown = async (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.detail === 2) return;
    if ((e.target as HTMLElement).closest('button, a, input, [data-no-drag]')) return;
    if (!isTauriRuntime()) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    } catch {
      // ignore
    }
  };

  const handleToggleMaximize = async () => {
    const next = await tauriClient.windowToggleMaximize();
    setIsMaximized(next);
  };

  const handleDirectPopupLogin = async () => {
    setErrorMsg(null);
    setPopupPending(true);
    try {
      await loginMicrosoftPopup();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setPopupPending(false);
    }
  };

  const handleBeginLogin = async () => {
    cancelRef.current = false;
    setErrorMsg(null);
    setStarting(true);
    try {
      const data = await startMicrosoftLogin();
      if (cancelRef.current) return;
      setDeviceData(data);
      // Open Microsoft verification page automatically
      tauriClient.openExternalUrl(data.verification_uri).catch(() => {});
      setStarting(false);
      setPolling(true);
      await pollMicrosoftLogin(data.device_code);
    } catch (err) {
      if (!cancelRef.current) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : String(err),
        );
      }
    } finally {
      if (!cancelRef.current) {
        setStarting(false);
        setPolling(false);
      }
    }
  };

  const handleCancelFlow = () => {
    cancelRef.current = true;
    setDeviceData(null);
    setStarting(false);
    setPolling(false);
    setErrorMsg(null);
  };

  const handleCopyCode = () => {
    if (!deviceData?.user_code) return;
    navigator.clipboard?.writeText(deviceData.user_code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const vi = language === 'vi';

  return (
    <div
      className="relative z-10 flex h-screen w-screen overflow-hidden select-none"
      style={{ background: '#0B0D12', color: '#F3F5F8' }}
    >
      {/* LEFT OFFICIAL MINECRAFT KEY ART BANNER (bundled offline) */}
      <div
        data-tauri-drag-region
        onMouseDown={handleDragMouseDown}
        className="relative hidden lg:flex flex-1 flex-col justify-between overflow-hidden p-10 bg-[#0B0D12]"
      >
        <img
          src={mcAuthBanner}
          alt="Minecraft Java Edition"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/15"
        />

        {/* Top-left emblem */}
        <div className="relative z-10 inline-flex items-center gap-2.5 self-start rounded-full px-3.5 py-1.5 text-xs font-semibold backdrop-blur-md"
          style={{
            background: 'rgba(6, 10, 16, 0.45)',
            border: '1px solid rgba(255,255,255,0.14)',
          }}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>Aetherium Launcher • Java Edition</span>
        </div>

        {/* Bottom-left hero copy */}
        <div className="relative z-10 max-w-md flex flex-col gap-3">
          <h1 className="font-display text-4xl font-extrabold tracking-tight leading-tight text-white drop-shadow-lg">
            {vi ? 'Khởi chạy Minecraft nhanh, gọn và sạch hơn.' : 'Launch Minecraft faster, cleaner, and ad-free.'}
          </h1>
          <p className="text-sm text-white/75 leading-relaxed">
            {vi
              ? 'Không quảng cáo, không cửa hàng làm rối mắt. Đầy đủ 5 kho mod, cô lập từng hồ sơ và tự động Việt hóa Quest.'
              : 'Zero ads or store clutter. Five mod sources, isolated instances, and automated FPS optimization.'}
          </p>
        </div>
      </div>

      {/* RIGHT LOGIN PANEL (Lunar-inspired feature highlights + mandatory Microsoft auth) */}
      <div
        className="flex w-full lg:w-[468px] xl:w-[500px] shrink-0 flex-col justify-between p-5 sm:p-7 overflow-y-auto border-l"
        style={{
          background: '#11131A',
          borderColor: 'rgba(255,255,255,0.07)',
        }}
      >
        {/* Top bar (draggable + window controls) */}
        <div
          data-tauri-drag-region
          onMouseDown={handleDragMouseDown}
          className="flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2.5">
            <AetheriumLogo size="sm" />
            <span className="font-display text-base font-bold tracking-tight">
              Aetherium
            </span>
          </div>

          <div className="flex items-center gap-1" data-no-drag>
            <button
              type="button"
              onClick={() => setLanguage(vi ? 'en' : 'vi')}
              className="h-7 px-2 rounded-md text-[11px] font-semibold text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              {vi ? 'VI' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => tauriClient.windowMinimize()}
              aria-label="Minimize"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleToggleMaximize}
              aria-label="Maximize"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white transition-colors"
            >
              {isMaximized ? <Copy className="h-3 w-3" /> : <Square className="h-3 w-3" />}
            </button>
            <button
              type="button"
              onClick={() => tauriClient.windowClose()}
              aria-label="Close"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-400 hover:bg-red-500 hover:text-white transition-colors"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center 4 Feature Rows (matching Lunar rhythm) */}
        <div className="my-6 flex flex-col gap-5">
          {/* Row 1: FPS Boost */}
          <div className="grid grid-cols-[1fr_148px] items-center gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Zap className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                {vi ? 'Tăng cường FPS' : 'Boosted Frames'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {vi ? 'Tự tinh chỉnh JVM, GPU & OS Windows.' : 'Auto-tuned JVM, GPU & OS priority.'}
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="h-5 w-full rounded-md bg-gradient-to-r from-emerald-500 to-green-400 px-2 flex items-center justify-end text-[10px] font-bold text-slate-950">
                400+ FPS
              </div>
              <div className="h-4 w-[58%] self-end rounded-md bg-white/10 px-2 flex items-center justify-end text-[9px] font-semibold text-slate-300">
                150 FPS
              </div>
            </div>
          </div>

          {/* Row 2: Skin 3D & Capes */}
          <div className="grid grid-cols-[1fr_148px] items-center gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                {vi ? 'Skin 3D & Áo choàng' : '3D Skin & Capes'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {vi ? 'Xem trước 3D, đổi skin Mojang & lưu diện mạo.' : 'Live 3D preview, capes & saved outfits.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-1.5">
              {['#38BDF8', '#22C55E', '#A78BFA'].map((c) => (
                <div
                  key={c}
                  className="h-9 w-9 rounded-lg flex items-center justify-center"
                  style={{ background: `${c}22`, border: `1px solid ${c}44` }}
                >
                  <Sparkles className="h-4 w-4" style={{ color: c }} />
                </div>
              ))}
            </div>
          </div>

          {/* Row 3: 5 Mod Sources + Translate */}
          <div className="grid grid-cols-[1fr_148px] items-center gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <AetheriumIcon name="mods" className="h-4 w-4" />
                {vi ? '5 kho Mod & Việt hóa' : '5 Sources & Translate'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {vi ? 'Tích hợp sẵn CurseForge, Modrinth & dịch Quest.' : 'Built-in CurseForge, Modrinth & Quests.'}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-1">
              {['Modrinth', 'CurseForge', 'FTB', 'Technic'].map((s) => (
                <span
                  key={s}
                  className="rounded-md px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
                  style={{ background: 'rgba(255,255,255,0.07)' }}
                >
                  {s}
                </span>
              ))}
            </div>
          </div>

          {/* Row 4: Isolated Versions */}
          <div className="grid grid-cols-[1fr_148px] items-center gap-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                <Layers className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                {vi ? 'Đa phiên bản cô lập' : 'Isolated Versions'}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                {vi ? 'Chơi 1.8 đến 1.21+ không xung đột mod.' : 'Run 1.8 to 1.21+ with zero conflicts.'}
              </p>
            </div>
            <div className="flex items-center justify-end gap-1">
              {['1.8', '1.12', '1.20', '1.21'].map((v) => (
                <span
                  key={v}
                  className="h-9 flex-1 rounded-md flex items-center justify-center font-mono-tech text-[10px] font-bold text-white"
                  style={{
                    background:
                      v === '1.21'
                        ? 'linear-gradient(155deg, #1E3A4C, #7C3F1E)'
                        : v === '1.20'
                          ? 'linear-gradient(155deg, #4C1D42, #8A4F2B)'
                          : 'rgba(255,255,255,0.09)',
                  }}
                >
                  {v}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom Mandatory Microsoft Sign-In Action */}
        <div className="flex flex-col gap-3">
          {errorMsg && (
            <div
              className="rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
              style={{
                background: 'rgba(239,68,68,0.12)',
                border: '1px solid rgba(239,68,68,0.32)',
                color: '#FCA5A5',
              }}
            >
              {errorMsg}
            </div>
          )}

          {!deviceData ? (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={popupPending || starting}
                onClick={handleDirectPopupLogin}
                className="h-12 w-full rounded-xl flex items-center justify-center gap-2.5 text-sm font-bold text-white shadow-lg transition-all hover:brightness-110 active:scale-[0.99] disabled:opacity-60"
                style={{
                  background: 'linear-gradient(135deg, #0EA5E9 0%, #0284C7 100%)',
                  boxShadow: '0 8px 24px rgba(14,165,233,0.32)',
                }}
              >
                {popupPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MicrosoftIcon className="h-4 w-4" />
                )}
                <span>
                  {popupPending
                    ? vi
                      ? 'Đang chờ đăng nhập trong cửa sổ Microsoft...'
                      : 'Waiting for Microsoft window...'
                    : vi
                      ? 'Đăng nhập bằng tài khoản Microsoft'
                      : 'Sign in with Microsoft'}
                </span>
              </button>

              <button
                type="button"
                disabled={popupPending || starting}
                onClick={handleBeginLogin}
                className="self-start text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors underline underline-offset-4 disabled:opacity-40"
              >
                {starting
                  ? vi
                    ? 'Đang tạo mã...'
                    : 'Creating code...'
                  : vi
                    ? 'Dùng mã đăng nhập thay thế'
                    : 'Use an alternative sign-in code'}
              </button>
            </div>
          ) : (
            <div
              className="rounded-xl p-4 flex flex-col gap-3"
              style={{
                background: '#181B24',
                border: '1px solid rgba(56,189,248,0.35)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-300">
                  {vi ? 'Nhập mã này tại Microsoft:' : 'Enter this code on Microsoft:'}
                </span>
                <button
                  type="button"
                  onClick={handleCancelFlow}
                  className="text-[11px] font-medium text-slate-400 hover:text-white"
                >
                  {vi ? 'Hủy' : 'Cancel'}
                </button>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 rounded-lg bg-black/40 px-3 py-2 text-center font-mono-tech text-lg font-extrabold tracking-[0.2em] text-sky-300 select-text">
                  {deviceData.user_code}
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="h-11 px-3 rounded-lg bg-white/10 text-xs font-semibold text-white hover:bg-white/20 inline-flex items-center gap-1.5"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
                  <span>{copied ? (vi ? 'Đã chép' : 'Copied') : (vi ? 'Chép' : 'Copy')}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-slate-300">
                  {polling && <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-400" />}
                  <span>
                    {vi ? 'Đang chờ xác nhận từ trình duyệt...' : 'Waiting for browser confirmation...'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => tauriClient.openExternalUrl(deviceData.verification_uri)}
                  className="inline-flex items-center gap-1 font-semibold text-sky-400 hover:underline shrink-0"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{vi ? 'Mở lại' : 'Open'}</span>
                </button>
              </div>

              {!polling && (
                <button
                  type="button"
                  onClick={handleBeginLogin}
                  className="h-9 w-full rounded-lg bg-sky-500/20 text-sky-300 text-xs font-semibold hover:bg-sky-500/30 inline-flex items-center justify-center gap-1.5"
                >
                  <AetheriumIcon name="refresh" className="h-3.5 w-3.5" />
                  <span>{vi ? 'Lấy mã mới' : 'Get new code'}</span>
                </button>
              )}
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500 pt-1 text-center">
            <AetheriumIcon name="verified" className="h-3.5 w-3.5" />
            <span>
              {vi
                ? 'Yêu cầu tài khoản Microsoft bản quyền • Không thuộc Mojang hay Microsoft'
                : 'Microsoft account required • Not affiliated with Mojang or Microsoft'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
