import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowUpCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { TactileButton, UiverseBadge, UiverseCard } from '../common/UiverseComponents';
import { useLauncherStore } from '../../store/useLauncherStore';
import type { UpdateAssetInfo } from '../../types';

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return '0 KB/s';
  if (bps > 1024 * 1024) {
    return `${(bps / (1024 * 1024)).toFixed(1)} MB/s`;
  }
  return `${(bps / 1024).toFixed(0)} KB/s`;
}

export const UpdateModal: React.FC = () => {
  const {
    updateModalOpen,
    setUpdateModalOpen,
    updateInfo,
    checkingUpdate,
    installingUpdate,
    updateProgress,
    checkForUpdate,
    installAvailableUpdate,
    language,
  } = useLauncherStore();

  const [selectedAsset, setSelectedAsset] = useState<UpdateAssetInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!updateModalOpen) return null;

  const currentAsset = selectedAsset || updateInfo?.selected_asset || updateInfo?.assets[0] || null;
  const isVietnamese = language === 'vi';

  const handleInstall = async () => {
    if (!currentAsset) return;
    setErrorMessage(null);
    try {
      await installAvailableUpdate(currentAsset);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : isVietnamese
            ? 'Đã xảy ra lỗi khi tải hoặc cài đặt bản cập nhật.'
            : 'An error occurred while downloading or installing the update.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 animate-fadeIn"
      style={{ background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(6px)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !installingUpdate) {
          setUpdateModalOpen(false);
        }
      }}
    >
      <UiverseCard
        elevated
        prismatic
        padding="lg"
        className="w-full max-w-xl flex flex-col gap-4 border"
        style={{ borderColor: 'var(--ui-border)' }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b pb-3" style={{ borderColor: 'var(--ui-border)' }}>
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center"
              style={{
                background: updateInfo?.update_available ? 'var(--ui-accent-ghost)' : 'var(--ui-surface)',
                color: updateInfo?.update_available ? 'var(--ui-accent)' : 'var(--ui-text-muted)',
              }}
            >
              {updateInfo?.update_available ? (
                <ArrowUpCircle className="w-5 h-5" />
              ) : (
                <Sparkles className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="font-display text-sm font-bold tracking-wide">
                {updateInfo?.update_available
                  ? isVietnamese
                    ? 'Bản cập nhật mới sẵn sàng!'
                    : 'New Update Available!'
                  : isVietnamese
                    ? 'Kiểm tra bản cập nhật'
                    : 'Check for Updates'}
              </h3>
              <p className="text-[11px] font-mono-tech opacity-75">
                Aetherium Launcher Auto-Updater
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={installingUpdate}
            onClick={() => setUpdateModalOpen(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded opacity-70 hover:opacity-100 disabled:opacity-30 transition-opacity"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Status / Version Bar */}
        {updateInfo ? (
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-[var(--ui-surface)] border border-[var(--ui-border)] text-xs">
            <div className="flex items-center gap-2">
              <span className="font-mono-tech text-[11px] opacity-80">
                {isVietnamese ? 'Hiện tại:' : 'Current:'} <span className="font-bold text-[var(--ui-text-primary)]">v{updateInfo.current_version}</span>
              </span>
              <span className="opacity-40">→</span>
              <span className="font-mono-tech text-[11px]">
                {isVietnamese ? 'Mới nhất:' : 'Latest:'}{' '}
                <span
                  className="font-bold"
                  style={{
                    color: updateInfo.update_available ? 'var(--ui-accent)' : 'var(--ui-success)',
                  }}
                >
                  v{updateInfo.latest_version}
                </span>
              </span>
            </div>

            {updateInfo.update_available ? (
              <UiverseBadge tone="accent">
                {isVietnamese ? 'Có bản cập nhật mới' : 'Update Available'}
              </UiverseBadge>
            ) : (
              <UiverseBadge tone="success" icon={<CheckCircle2 className="w-3.5 h-3.5" />}>
                {isVietnamese ? 'Đang ở bản mới nhất' : 'Up to Date'}
              </UiverseBadge>
            )}
          </div>
        ) : null}

        {/* Error message banner */}
        {errorMessage && (
          <div className="p-3 rounded-lg bg-[var(--ui-danger-ghost)] border border-[var(--ui-danger)] text-xs text-[var(--ui-danger)] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Update Content or Up-to-Date info */}
        {updateInfo?.update_available ? (
          <>
            {/* Release Notes */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--ui-text-primary)]">
                  {updateInfo.release_title || `Phiên bản v${updateInfo.latest_version}`}
                </span>
                {updateInfo.published_at && (
                  <span className="text-[11px] font-mono-tech opacity-60">
                    {new Date(updateInfo.published_at).toLocaleDateString()}
                  </span>
                )}
              </div>
              <div
                className="max-h-40 overflow-y-auto p-3 rounded-lg bg-[var(--ui-bg)] border border-[var(--ui-border)] text-xs text-[var(--ui-text-secondary)] whitespace-pre-wrap leading-relaxed font-sans"
                style={{ fontSize: '12px' }}
              >
                {updateInfo.release_notes?.trim() ||
                  (isVietnamese
                    ? 'Bản cập nhật bao gồm các cải tiến hiệu năng, sửa lỗi giao diện và cập nhật tính năng mới.'
                    : 'This release contains performance optimizations, bug fixes, and new features.')}
              </div>
            </div>

            {/* Installer Format Selector */}
            {updateInfo.assets && updateInfo.assets.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-[var(--ui-text-primary)]">
                  {isVietnamese ? 'Chọn định dạng cài đặt:' : 'Select installer package:'}
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {updateInfo.assets
                    .filter((a) => a.kind === 'msi' || a.kind === 'exe')
                    .map((asset) => {
                      const isSelected = (currentAsset?.download_url === asset.download_url);
                      const isMsi = asset.kind === 'msi';
                      return (
                        <button
                          key={asset.download_url}
                          type="button"
                          disabled={installingUpdate}
                          onClick={() => setSelectedAsset(asset)}
                          className={`p-2.5 rounded-lg border text-left flex items-center justify-between transition-all ${
                            isSelected
                              ? 'border-[var(--ui-accent)] bg-[var(--ui-accent-ghost)] text-[var(--ui-accent)]'
                              : 'border-[var(--ui-border)] bg-[var(--ui-surface)] hover:border-[var(--ui-border-hover)] text-[var(--ui-text-secondary)]'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <Package className="w-4 h-4 shrink-0" />
                            <div>
                              <div className="font-bold text-xs">
                                {isMsi ? 'MSI Installer' : 'NSIS Setup (.exe)'}
                                {isMsi && (
                                  <span className="ml-1 text-[10px] font-mono-tech opacity-80 text-[var(--ui-accent)]">
                                    ({isVietnamese ? 'Khuyên dùng' : 'Recommended'})
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] font-mono-tech opacity-70">
                                {formatFileSize(asset.size)}
                              </div>
                            </div>
                          </div>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-[var(--ui-accent)] shrink-0" />}
                        </button>
                      );
                    })}
                </div>
              </div>
            )}

            {/* Download Progress Bar */}
            {installingUpdate && (
              <div className="p-3 rounded-lg bg-[var(--ui-surface)] border border-[var(--ui-border)] flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-mono-tech">
                  <span className="flex items-center gap-1.5 text-[var(--ui-accent)]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {updateProgress?.status === 'ready_to_install'
                      ? isVietnamese
                        ? 'Đang khởi chạy trình cài đặt & đóng launcher...'
                        : 'Launching installer & closing launcher...'
                      : isVietnamese
                        ? 'Đang tải bản cập nhật...'
                        : 'Downloading update...'}
                  </span>
                  <span>{updateProgress ? `${updateProgress.percentage.toFixed(1)}%` : '0%'}</span>
                </div>

                <div className="w-full h-2 bg-[var(--ui-bg)] rounded-full overflow-hidden border border-[var(--ui-border)]">
                  <div
                    className="h-full bg-[var(--ui-accent)] transition-all duration-200"
                    style={{ width: `${updateProgress?.percentage || 0}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono-tech opacity-75">
                  <span>
                    {formatFileSize(updateProgress?.bytes_downloaded || 0)} /{' '}
                    {formatFileSize(updateProgress?.total_bytes || currentAsset?.size || 0)}
                  </span>
                  <span>{formatSpeed(updateProgress?.speed_bps || 0)}</span>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
            <CheckCircle2 className="w-10 h-10 text-[var(--ui-success)]" />
            <div className="font-semibold text-sm text-[var(--ui-text-primary)]">
              {isVietnamese ? 'Bạn đang sử dụng phiên bản mới nhất' : 'You are using the latest version'}
            </div>
            <p className="text-xs text-[var(--ui-text-secondary)] max-w-sm">
              {updateInfo?.release_notes ||
                (isVietnamese
                  ? 'Aetherium Launcher không phát hiện bản cập nhật mới nào. Bạn đã sẵn sàng chơi game!'
                  : 'Aetherium Launcher has no pending updates. Everything is ready!')}
            </p>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t" style={{ borderColor: 'var(--ui-border)' }}>
          <div className="text-[11px] font-mono-tech opacity-70">
            {updateInfo?.assets?.length
              ? `${updateInfo.assets.length} ${isVietnamese ? 'tệp đính kèm' : 'assets'}`
              : ''}
          </div>

          <div className="flex items-center gap-2">
            <TactileButton
              variant="secondary"
              size="sm"
              disabled={installingUpdate}
              onClick={() => checkForUpdate(true)}
              icon={checkingUpdate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            >
              {isVietnamese ? 'Kiểm tra lại' : 'Check Again'}
            </TactileButton>

            {updateInfo?.update_available ? (
              <TactileButton
                variant="primary"
                size="sm"
                loading={installingUpdate}
                disabled={!currentAsset || installingUpdate}
                onClick={handleInstall}
                icon={<ArrowUpCircle className="w-4 h-4" />}
              >
                {isVietnamese ? 'Cập nhật & Khởi động lại' : 'Update & Restart'}
              </TactileButton>
            ) : (
              <TactileButton
                variant="secondary"
                size="sm"
                onClick={() => setUpdateModalOpen(false)}
              >
                {isVietnamese ? 'Đóng' : 'Close'}
              </TactileButton>
            )}
          </div>
        </div>
      </UiverseCard>
    </div>
  );
};
