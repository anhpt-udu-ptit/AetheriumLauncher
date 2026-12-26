import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Loader2,
  Play,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import mcAuthBanner from '../../assets/mc-auth-banner.jpg';
import { tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { InstalledModFile } from '../../types';
import { AetheriumIcon, getLoaderIconName } from '../common/AetheriumIcon';

export const CrashFixModal: React.FC = () => {
  const latestCrash = useLauncherStore((s) => s.latestCrash);
  const lastLaunchInstanceId = useLauncherStore((s) => s.lastLaunchInstanceId);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const instances = useLauncherStore((s) => s.instances);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);
  const language = useLauncherStore((s) => s.language);
  const logs = useLauncherStore((s) => s.logs);
  const autoCheckModsBeforeLaunch = useLauncherStore((s) => s.autoCheckModsBeforeLaunch);
  const setAutoCheckModsBeforeLaunch = useLauncherStore((s) => s.setAutoCheckModsBeforeLaunch);
  const dismissCrash = useLauncherStore((s) => s.dismissCrash);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const installJava = useLauncherStore((s) => s.installJava);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const openInstanceSettings = useLauncherStore((s) => s.openInstanceSettings);

  const vi = language === 'vi';
  const [installedMods, setInstalledMods] = useState<InstalledModFile[]>([]);
  const [fixingKey, setFixingKey] = useState<string | null>(null);
  const [fixDoneMsg, setFixDoneMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const targetInstance = useMemo(
    () =>
      instances.find((i) => i.id === lastLaunchInstanceId) ??
      instances.find((i) => i.id === selectedInstanceId) ??
      instances[0] ??
      null,
    [instances, lastLaunchInstanceId, selectedInstanceId],
  );

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  useEffect(() => {
    if (!latestCrash || !targetInstance) return;
    let alive = true;
    setFixDoneMsg(null);
    setCopied(false);
    tauriClient
      .listInstalledMods(targetInstance.id)
      .then((list) => {
        if (alive) setInstalledMods(list);
      })
      .catch(() => {
        if (alive) setInstalledMods([]);
      });
    return () => {
      alive = false;
    };
  }, [latestCrash, targetInstance?.id]);

  useEffect(() => {
    if (!latestCrash) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissCrash();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [latestCrash, dismissCrash]);

  if (!latestCrash) return null;

  const isModError =
    latestCrash.category === 'MOD_DEPENDENCY_ERROR' ||
    latestCrash.category === 'MIXIN_CONFLICT';

  const matchedMods = latestCrash.offending_mods.length > 0
    ? installedMods.filter((m) =>
        latestCrash.offending_mods.some((off) => {
          const lowOff = off.toLowerCase();
          return (
            m.file_name.toLowerCase().includes(lowOff) ||
            (m.mod_id?.toLowerCase().includes(lowOff) ?? false) ||
            (m.display_name?.toLowerCase().includes(lowOff) ?? false)
          );
        }),
      )
    : [];

  const title = (() => {
    switch (latestCrash.category) {
      case 'MOD_DEPENDENCY_ERROR':
      case 'MIXIN_CONFLICT':
        return vi ? 'Các mod của bạn không tương thích' : 'Your mods are incompatible';
      case 'OUT_OF_MEMORY':
        return vi ? 'Trò chơi bị tràn bộ nhớ RAM' : 'Minecraft ran out of memory';
      case 'JAVA_VERSION_MISMATCH':
        return vi ? 'Phiên bản Java không tương thích' : 'Incompatible Java version';
      case 'JVM_FLAG_ERROR':
        return vi ? 'Cấu hình cờ JVM không hợp lệ' : 'Invalid JVM flags detected';
      default:
        return vi ? 'Trò chơi vừa gặp sự cố' : 'Minecraft crashed unexpectedly';
    }
  })();

  const handleUpdateMod = async (mod: InstalledModFile) => {
    if (!targetInstance) return;
    setFixingKey(mod.file_name);
    try {
      await tauriClient.updateInstanceMods(targetInstance.id, [mod.file_name]);
      setFixDoneMsg(
        vi
          ? `Đã cập nhật ${mod.file_name}! Nhấn Khởi chạy lại để kiểm tra.`
          : `Updated ${mod.file_name}! Click Relaunch to verify.`,
      );
      const refreshed = await tauriClient.listInstalledMods(targetInstance.id);
      setInstalledMods(refreshed);
    } catch (err) {
      setFixDoneMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setFixingKey(null);
    }
  };

  const handleDisableMod = async (mod: InstalledModFile) => {
    if (!targetInstance) return;
    setFixingKey(mod.file_name);
    try {
      await tauriClient.setModFilesEnabled(targetInstance.id, [mod.file_name], false);
      setFixDoneMsg(
        vi
          ? `Đã tắt ${mod.file_name}! Nhấn Khởi chạy lại để thử.`
          : `Disabled ${mod.file_name}! Click Relaunch to retry.`,
      );
      const refreshed = await tauriClient.listInstalledMods(targetInstance.id);
      setInstalledMods(refreshed);
    } catch (err) {
      setFixDoneMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setFixingKey(null);
    }
  };

  const handleBoostRam = async () => {
    if (!targetInstance) return;
    const nextRam = Math.min(16384, targetInstance.ram_mb + 2048);
    setFixingKey('ram');
    try {
      await updateInstance({ instanceId: targetInstance.id, ramMb: nextRam });
      setFixDoneMsg(
        vi
          ? `Đã tăng RAM lên ${nextRam} MB! Nhấn Khởi chạy lại.`
          : `Boosted RAM to ${nextRam} MB! Click Relaunch.`,
      );
    } finally {
      setFixingKey(null);
    }
  };

  const handleInstallJava21 = async () => {
    setFixingKey('java');
    try {
      const installed = await installJava(21);
      if (targetInstance) {
        await updateInstance({ instanceId: targetInstance.id, javaPath: installed.path });
      }
      setFixDoneMsg(
        vi
          ? `Đã cài & gán Java ${installed.major_version}! Nhấn Khởi chạy lại.`
          : `Installed & linked Java ${installed.major_version}! Click Relaunch.`,
      );
    } finally {
      setFixingKey(null);
    }
  };

  const handleResetJvm = async () => {
    if (!targetInstance) return;
    setFixingKey('jvm');
    try {
      await updateInstance({
        instanceId: targetInstance.id,
        jvmPreset: 'Standard',
        customJvmArgs: [],
      });
      setFixDoneMsg(
        vi
          ? 'Đã đặt lại cờ JVM về chế độ an toàn Standard!'
          : 'Reset JVM flags to safe Standard defaults!',
      );
    } finally {
      setFixingKey(null);
    }
  };

  const handleCopyDetails = () => {
    const text = [
      `Aetherium Crash Report`,
      `Category: ${latestCrash.category} (code ${latestCrash.error_code})`,
      `Profile: ${targetInstance?.name ?? 'Unknown'} (${targetInstance?.mc_version ?? ''} ${targetInstance?.loader ?? ''})`,
      `Account: ${activeAccount?.username ?? 'Unknown'}`,
      `Summary: ${vi ? latestCrash.summary_vi : latestCrash.summary_en}`,
      `Causes:\n${latestCrash.causes.map((c) => `- ${c}`).join('\n')}`,
      `Excerpt:\n${latestCrash.raw_excerpt}`,
      `Recent Logs:\n${logs.slice(-25).join('\n')}`,
    ].join('\n');
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0, 0, 0, 0.78)', backdropFilter: 'blur(8px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismissCrash();
      }}
    >
      <div
        className="w-full max-w-[520px] rounded-2xl overflow-hidden flex flex-col max-h-[92vh]"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-strong)',
          boxShadow: '0 28px 70px rgba(0, 0, 0, 0.65)',
        }}
      >
        {/* Dramatic Grayscale Header Strip with Red Alert Glow */}
        <div className="relative h-[108px] w-full shrink-0 overflow-hidden">
          <img
            src={mcAuthBanner}
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover grayscale contrast-125 brightness-50"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 85%, rgba(239,68,68,0.55) 0%, rgba(11,12,16,0.35) 55%, var(--ui-bg-surface) 100%)',
            }}
          />
          <button
            type="button"
            onClick={dismissCrash}
            aria-label="Close"
            className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-lg bg-black/45 text-white/85 hover:bg-black/75 hover:text-white transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="px-6 pb-5 pt-2 flex flex-col items-center text-center gap-4 overflow-y-auto">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-xl font-extrabold" style={{ color: 'var(--ui-text-primary)' }}>
              {title}
            </h2>
            <p className="text-xs leading-relaxed max-w-[420px]" style={{ color: 'var(--ui-text-secondary)' }}>
              {vi ? latestCrash.summary_vi : latestCrash.summary_en}
            </p>
          </div>

          {/* Auto-Fix Actions */}
          <div className="w-full flex flex-col items-center gap-2">
            <div className="text-[10px] font-bold uppercase tracking-widest" style={{ color: 'var(--ui-text-muted)' }}>
              {vi ? 'Sửa nhanh đề xuất' : 'Suggested Fixes'}
            </div>

            {isModError && matchedMods.length > 0 && (
              <div className="w-full flex flex-col gap-1.5">
                {matchedMods.slice(0, 3).map((m) => (
                  <div
                    key={m.file_name}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs"
                    style={{
                      background: 'var(--ui-bg-elevated)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tech font-semibold truncate max-w-[170px]" style={{ color: 'var(--ui-text-primary)' }}>
                        {m.display_name || m.file_name}
                      </span>
                      <ArrowRight className="h-3 w-3 shrink-0 opacity-50" />
                      <span className="font-mono-tech truncate max-w-[120px]" style={{ color: 'var(--ui-accent)' }}>
                        {m.update_available ? m.latest_version_id || 'Latest' : vi ? 'Tạm tắt' : 'Disable'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={fixingKey === m.file_name}
                      onClick={() => (m.update_available ? handleUpdateMod(m) : handleDisableMod(m))}
                      className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-bold transition-colors hover:brightness-110 disabled:opacity-50"
                      style={{
                        background: 'var(--ui-accent-soft)',
                        color: 'var(--ui-accent)',
                        border: '1px solid var(--ui-accent)',
                      }}
                    >
                      {fixingKey === m.file_name ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Wrench className="h-3 w-3" />
                      )}
                      <span>
                        {fixingKey === m.file_name
                          ? vi
                            ? 'Đang sửa...'
                            : 'Fixing...'
                          : m.update_available
                            ? vi
                              ? 'Cập nhật'
                              : 'Update'
                            : vi
                              ? 'Tắt mod'
                              : 'Disable'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            )}

            {isModError && matchedMods.length === 0 && latestCrash.offending_mods.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {latestCrash.offending_mods.slice(0, 3).map((name) => (
                  <span
                    key={name}
                    className="rounded-lg px-2.5 py-1 font-mono-tech text-[11px] font-semibold"
                    style={{
                      background: 'rgba(239,68,68,0.14)',
                      color: 'var(--ui-danger)',
                      border: '1px solid rgba(239,68,68,0.35)',
                    }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            )}

            {latestCrash.category === 'OUT_OF_MEMORY' && targetInstance && (
              <button
                type="button"
                disabled={fixingKey === 'ram'}
                onClick={handleBoostRam}
                className="inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold"
                style={{
                  background: 'var(--ui-accent-soft)',
                  color: 'var(--ui-accent)',
                  border: '1px solid var(--ui-accent)',
                }}
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>
                  {vi
                    ? `Tăng RAM (${targetInstance.ram_mb} MB → ${Math.min(16384, targetInstance.ram_mb + 2048)} MB)`
                    : `Boost RAM (${targetInstance.ram_mb} MB → ${Math.min(16384, targetInstance.ram_mb + 2048)} MB)`}
                </span>
              </button>
            )}

            {latestCrash.category === 'JAVA_VERSION_MISMATCH' && (
              <button
                type="button"
                disabled={fixingKey === 'java'}
                onClick={handleInstallJava21}
                className="inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold"
                style={{
                  background: 'var(--ui-accent-soft)',
                  color: 'var(--ui-accent)',
                  border: '1px solid var(--ui-accent)',
                }}
              >
                {fixingKey === 'java' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wrench className="h-3.5 w-3.5" />
                )}
                <span>{vi ? 'Tự động cài Java 21' : 'Auto-install Java 21'}</span>
              </button>
            )}

            {latestCrash.category === 'JVM_FLAG_ERROR' && (
              <button
                type="button"
                disabled={fixingKey === 'jvm'}
                onClick={handleResetJvm}
                className="inline-flex h-9 items-center gap-2 rounded-xl px-4 text-xs font-bold"
                style={{
                  background: 'var(--ui-accent-soft)',
                  color: 'var(--ui-accent)',
                  border: '1px solid var(--ui-accent)',
                }}
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>{vi ? 'Đặt lại cờ JVM an toàn' : 'Reset to Safe JVM Flags'}</span>
              </button>
            )}

            {fixDoneMsg && (
              <div className="w-full rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-center gap-2" style={{ background: 'rgba(16,185,129,0.14)', color: 'var(--ui-success)', border: '1px solid rgba(16,185,129,0.35)' }}>
                <Check className="h-3.5 w-3.5" />
                <span>{fixDoneMsg}</span>
              </div>
            )}

            {targetInstance && (
              <button
                type="button"
                onClick={() => {
                  const id = targetInstance.id;
                  dismissCrash();
                  launchInstance(id, undefined, true);
                }}
                className="text-xs font-medium hover:underline mt-1"
                style={{ color: 'var(--ui-text-secondary)' }}
              >
                {fixDoneMsg
                  ? vi
                    ? 'Khởi chạy lại ngay'
                    : 'Relaunch now'
                  : vi
                    ? 'Vẫn khởi chạy (Launch anyway)'
                    : 'Launch anyway'}
              </button>
            )}
          </div>

          <div className="flex items-start gap-2 text-[11px] leading-snug max-w-[400px]" style={{ color: '#FBBF24' }}>
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
            <span>
              {vi
                ? 'Quá trình sửa có thể cần khởi chạy lại vài lần để xử lý triệt để mọi xung đột.'
                : 'This can take a few relaunches to fully fix. Keep applying fixes and relaunching until the game starts.'}
            </span>
          </div>

          {/* Profile & Account Context */}
          <div className="w-full flex flex-col gap-2 pt-2 border-t border-[var(--ui-border-color)] text-xs">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span style={{ color: 'var(--ui-text-muted)' }}>Profile:</span>
              <span
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-semibold"
                style={{ background: 'var(--ui-bg-elevated)', border: '1px solid var(--ui-border-color)' }}
              >
                <AetheriumIcon name={getLoaderIconName(targetInstance?.loader ?? 'Vanilla')} className="h-3.5 w-3.5" />
                <span>{targetInstance?.name ?? '—'}</span>
              </span>
            </div>
            <div className="flex items-center justify-center gap-3 flex-wrap">
              <span className="inline-flex items-center gap-1.5">
                <span style={{ color: 'var(--ui-text-muted)' }}>Info:</span>
                <span className="rounded-md px-2 py-0.5 font-mono-tech text-[11px]" style={{ background: 'var(--ui-bg-elevated)' }}>
                  {latestCrash.category} • {latestCrash.error_code}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span style={{ color: 'var(--ui-text-muted)' }}>Account:</span>
                <span className="rounded-md px-2 py-0.5 font-semibold" style={{ background: 'var(--ui-bg-elevated)' }}>
                  {activeAccount?.username ?? '—'}
                </span>
              </span>
            </div>
          </div>

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={handleCopyDetails}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors"
              style={
                copied
                  ? {
                      background: 'rgba(16,185,129,0.16)',
                      color: 'var(--ui-success)',
                      border: '1px solid rgba(16,185,129,0.40)',
                    }
                  : {
                      background: 'var(--ui-bg-elevated)',
                      color: 'var(--ui-text-primary)',
                      border: '1px solid var(--ui-border-color)',
                    }
              }
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>
                {copied
                  ? vi
                    ? 'Đã chép chi tiết'
                    : 'Details copied'
                  : vi
                    ? 'Copy Details'
                    : 'Copy Details'}
              </span>
            </button>

            {targetInstance && (
              <button
                type="button"
                onClick={() => {
                  const id = targetInstance.id;
                  dismissCrash();
                  openInstanceSettings(id);
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
                style={{
                  background: 'var(--ui-bg-elevated)',
                  color: 'var(--ui-text-primary)',
                  border: '1px solid var(--ui-border-color)',
                }}
              >
                <Play className="h-3.5 w-3.5" />
                <span>{vi ? 'Quản lý Mods' : 'Manage Mods'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                dismissCrash();
                setActiveTab('console');
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)]"
              style={{
                background: 'var(--ui-bg-elevated)',
                color: 'var(--ui-text-primary)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span>{vi ? 'Mở Console' : 'Open Console'}</span>
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] cursor-pointer select-none" style={{ color: 'var(--ui-text-secondary)' }}>
            <input
              type="checkbox"
              checked={autoCheckModsBeforeLaunch}
              onChange={(e) => setAutoCheckModsBeforeLaunch(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-[var(--ui-accent)]"
            />
            <span>
              {vi
                ? 'Tự động kiểm tra xung đột mod trước khi khởi chạy'
                : 'Auto-check mod conflicts before launch'}
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};
