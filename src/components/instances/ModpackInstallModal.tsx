import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Download,
  FileArchive,
  Folder,
  Sparkles,
  X,
} from 'lucide-react';
import { tauriClient } from '../../services/tauriClient';
import { useLauncherStore } from '../../store/useLauncherStore';
import type {
  ContentItem,
  ContentProjectVersion,
  InstanceConfig,
  ModLoaderType,
} from '../../types';
import { AetheriumIcon, getLoaderIconName } from '../common/AetheriumIcon';
import { TactileButton, UiverseSelect } from '../common/UiverseComponents';

export interface ModpackInstallModalProps {
  item: ContentItem | null;
  onClose: () => void;
  onInstalled?: (inst: InstanceConfig) => void;
  onViewContents?: (item: ContentItem) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function formatDownloads(n: number): string {
  if (!n || n <= 0) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(2)}K`;
  return String(n);
}

function formatRelativeDate(iso: string, vi: boolean): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  if (days === 0) return vi ? 'Hôm nay' : 'Today';
  if (days === 1) return vi ? '1 ngày trước' : '1 day ago';
  if (days < 30) return vi ? `${days} ngày trước` : `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return vi ? `${months} tháng trước` : `${months} mo ago`;
  return vi ? `${Math.floor(months / 12)} năm trước` : `${Math.floor(months / 12)}y ago`;
}

function normalizeLoader(raw: string): ModLoaderType {
  const l = raw.toLowerCase();
  if (l.includes('neoforge')) return 'NeoForge';
  if (l.includes('forge')) return 'Forge';
  if (l.includes('quilt')) return 'Quilt';
  if (l.includes('vanilla')) return 'Vanilla';
  return 'Fabric';
}

export const ModpackInstallModal: React.FC<ModpackInstallModalProps> = ({
  item,
  onClose,
  onInstalled,
  onViewContents,
}) => {
  const language = useLauncherStore((s) => s.language);
  const instances = useLauncherStore((s) => s.instances);
  const installModpackAsInstance = useLauncherStore((s) => s.installModpackAsInstance);
  const updateInstance = useLauncherStore((s) => s.updateInstance);
  const vi = language === 'vi';

  const [versions, setVersions] = useState<ContentProjectVersion[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedMcVersion, setSelectedMcVersion] = useState('');
  const [selectedLoader, setSelectedLoader] = useState<ModLoaderType>('Fabric');
  const [selectedVersionId, setSelectedVersionId] = useState('');
  const [isolateProfile, setIsolateProfile] = useState(true);
  const [targetInstanceId, setTargetInstanceId] = useState('');
  const [applyAetheriumOpt, setApplyAetheriumOpt] = useState(true);
  const [installing, setInstalling] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    let alive = true;
    setLoading(true);
    setErrMsg(null);
    setIsolateProfile(true);
    setApplyAetheriumOpt(true);
    setTargetInstanceId(instances[0]?.id ?? '');

    tauriClient
      .listContentProjectVersions(item.id, item)
      .then((list) => {
        if (!alive) return;
        const fallbackList: ContentProjectVersion[] =
          list && list.length > 0
            ? list
            : [
                {
                  id: item.latest_version_id || `${item.slug}-latest`,
                  project_id: item.id,
                  name: `${item.title} (${item.game_versions?.[0] || '1.21.4'})`,
                  version_number: item.latest_version_id || 'latest',
                  version_type: 'release',
                  game_versions: item.game_versions?.length ? item.game_versions : ['1.21.4'],
                  loaders: item.loaders?.length ? item.loaders : ['fabric'],
                  date_published: item.updated_at || new Date().toISOString(),
                  downloads: item.downloads || 0,
                  featured: true,
                  files: [],
                  dependencies: [],
                },
              ];
        setVersions(fallbackList);
        const firstGv =
          fallbackList[0]?.game_versions?.[0] || item.game_versions?.[0] || '1.21.4';
        const firstLoader = normalizeLoader(
          fallbackList[0]?.loaders?.[0] || item.loaders?.[0] || 'fabric',
        );
        setSelectedMcVersion(firstGv);
        setSelectedLoader(firstLoader);
      })
      .catch(() => {
        if (!alive) return;
        const fallback: ContentProjectVersion = {
          id: item.latest_version_id || `${item.slug}-latest`,
          project_id: item.id,
          name: `${item.title} (${item.game_versions?.[0] || '1.21.4'})`,
          version_number: item.latest_version_id || 'latest',
          version_type: 'release',
          game_versions: item.game_versions?.length ? item.game_versions : ['1.21.4'],
          loaders: item.loaders?.length ? item.loaders : ['fabric'],
          date_published: item.updated_at || new Date().toISOString(),
          downloads: item.downloads || 0,
          featured: true,
          files: [],
          dependencies: [],
        };
        setVersions([fallback]);
        setSelectedMcVersion(fallback.game_versions[0]);
        setSelectedLoader(normalizeLoader(fallback.loaders[0]));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, [item?.id]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  const gameVersionOptions = useMemo(() => {
    const set = new Set<string>();
    for (const v of versions) {
      for (const gv of v.game_versions) set.add(gv);
    }
    return Array.from(set);
  }, [versions]);

  const loaderOptions = useMemo(() => {
    const set = new Set<ModLoaderType>();
    for (const v of versions) {
      if (!selectedMcVersion || v.game_versions.includes(selectedMcVersion)) {
        for (const l of v.loaders) set.add(normalizeLoader(l));
      }
    }
    if (set.size === 0) set.add('Fabric');
    return Array.from(set);
  }, [versions, selectedMcVersion]);

  const compatibleVersions = useMemo(() => {
    return versions.filter((v) => {
      const matchGv = !selectedMcVersion || v.game_versions.includes(selectedMcVersion);
      const matchLdr =
        v.loaders.length === 0 ||
        v.loaders.some((l) => normalizeLoader(l) === selectedLoader);
      return matchGv && matchLdr;
    });
  }, [versions, selectedMcVersion, selectedLoader]);

  useEffect(() => {
    if (compatibleVersions.length > 0) {
      if (!compatibleVersions.some((v) => v.id === selectedVersionId)) {
        setSelectedVersionId(compatibleVersions[0].id);
      }
    } else {
      setSelectedVersionId('');
    }
  }, [compatibleVersions, selectedVersionId]);

  if (!item) return null;

  const handleInstall = async () => {
    setInstalling(true);
    setErrMsg(null);
    try {
      const chosenVer =
        compatibleVersions.find((v) => v.id === selectedVersionId) ?? compatibleVersions[0];
      const created = await installModpackAsInstance(
        {
          ...item,
          selected_version_id: chosenVer?.id ?? item.latest_version_id ?? null,
        },
        isolateProfile ? null : targetInstanceId || null,
        selectedMcVersion || null,
        selectedLoader,
      );
      if (isolateProfile && applyAetheriumOpt && created.loader !== 'Vanilla') {
        await updateInstance({
          instanceId: created.id,
          jvmPreset: 'AikarG1GC',
        }).catch(() => {});
      }
      onInstalled?.(created);
      onClose();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0, 0, 0, 0.72)', backdropFilter: 'blur(6px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-[560px] rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
        style={{
          background: 'var(--ui-bg-surface)',
          border: '1px solid var(--ui-border-strong)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 pt-5 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            {item.icon_url ? (
              <img
                src={item.icon_url}
                alt={item.title}
                className="h-9 w-9 rounded-lg object-cover shrink-0 ring-1 ring-white/15"
              />
            ) : (
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                style={{ background: 'var(--ui-bg-elevated)' }}
              >
                <AetheriumIcon name="mods" className="h-5 w-5" />
              </span>
            )}
            <h2 className="font-display text-lg font-extrabold truncate" style={{ color: 'var(--ui-text-primary)' }}>
              {vi ? `Cài đặt ${item.title}` : `Install ${item.title}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg opacity-70 hover:opacity-100 hover:bg-[var(--ui-bg-hover)] transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 pb-5 flex flex-col gap-4 overflow-y-auto">
          {/* Safety Warning Banner */}
          <div
            className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
            style={{
              background: 'rgba(245, 158, 11, 0.12)',
              border: '1px solid rgba(245, 158, 11, 0.30)',
              color: '#FBBF24',
            }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {vi
                ? 'Aetherium Launcher không kiểm duyệt mod từ Modrinth hay CurseForge. Chỉ cài đặt nội dung từ nguồn bạn tin cậy.'
                : 'Aetherium Launcher does not review mods from Modrinth or CurseForge. Only install content from sources you trust.'}
            </span>
          </div>

          {/* 2-Column Version & Loader Selectors */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold" style={{ color: 'var(--ui-text-primary)' }}>
                {vi ? 'Phiên bản trò chơi' : 'Game Version'}
              </span>
              <UiverseSelect
                ariaLabel={vi ? 'Phiên bản trò chơi' : 'Game Version'}
                value={selectedMcVersion}
                onChange={setSelectedMcVersion}
                options={gameVersionOptions.map((gv) => ({
                  value: gv,
                  label: `Minecraft ${gv}`,
                }))}
                className="w-full"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold" style={{ color: 'var(--ui-text-primary)' }}>
                {vi ? 'Trình khởi chạy' : 'Mod Loader'}
              </span>
              <UiverseSelect
                ariaLabel={vi ? 'Trình khởi chạy' : 'Mod Loader'}
                value={selectedLoader}
                onChange={(val) => setSelectedLoader(val as ModLoaderType)}
                options={loaderOptions.map((ldr) => ({
                  value: ldr,
                  label: ldr,
                }))}
                className="w-full"
              />
            </div>
          </div>

          {/* Compatible Versions List */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--ui-text-secondary)' }}>
              {vi
                ? `Phiên bản tương thích (${compatibleVersions.length})`
                : `Compatible versions (${compatibleVersions.length})`}
            </div>

            <div className="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto pr-1">
              {loading ? (
                <div className="py-8 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
                  {vi ? 'Đang tải danh sách phiên bản...' : 'Loading compatible versions...'}
                </div>
              ) : compatibleVersions.length === 0 ? (
                <div className="py-6 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
                  {vi
                    ? 'Không tìm thấy bản tương thích cho lựa chọn này.'
                    : 'No compatible versions for this selection.'}
                </div>
              ) : (
                compatibleVersions.map((ver, idx) => {
                  const active = ver.id === selectedVersionId;
                  const fileSize = ver.files?.[0]?.size ?? 0;
                  return (
                    <button
                      key={ver.id}
                      type="button"
                      onClick={() => setSelectedVersionId(ver.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--ui-bg-hover)]"
                      style={{
                        background: active ? 'var(--ui-bg-elevated)' : 'transparent',
                        border: `1px solid ${active ? 'var(--ui-border-strong)' : 'var(--ui-border-color)'}`,
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                            {ver.name || ver.version_number}
                          </span>
                          {idx === 0 && (
                            <span
                              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold"
                              style={{
                                background: 'var(--ui-accent-soft)',
                                color: 'var(--ui-accent)',
                              }}
                            >
                              <Sparkles className="h-2.5 w-2.5" />
                              {vi ? 'Gợi ý' : 'Recommended'}
                            </span>
                          )}
                        </div>
                        <div
                          className="flex flex-wrap items-center gap-2 text-[11px] mt-1 font-mono-tech"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          <span className="inline-flex items-center gap-1">
                            <Download className="h-3 w-3" />
                            {formatDownloads(ver.downloads)}
                          </span>
                          {ver.date_published && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {formatRelativeDate(ver.date_published, vi)}
                              </span>
                            </>
                          )}
                          {fileSize > 0 && (
                            <>
                              <span>•</span>
                              <span className="inline-flex items-center gap-1">
                                <FileArchive className="h-3 w-3" />
                                {formatBytes(fileSize)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <span
                        className="flex h-4.5 w-4.5 h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2"
                        style={{
                          borderColor: active ? 'var(--ui-text-primary)' : 'var(--ui-border-strong)',
                          background: active ? 'var(--ui-text-primary)' : 'transparent',
                        }}
                      >
                        {active && (
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: 'var(--ui-bg-surface)' }}
                          />
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {errMsg && (
            <div
              className="rounded-lg px-3 py-2 text-xs"
              style={{
                background: 'rgba(239,68,68,0.12)',
                border: '1px solid rgba(239,68,68,0.35)',
                color: 'var(--ui-danger)',
              }}
            >
              {errMsg}
            </div>
          )}

          {/* Bottom Checkboxes + Actions */}
          <div className="pt-2 border-t border-[var(--ui-border-color)] flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-col gap-2 min-w-0 flex-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isolateProfile}
                    onChange={(e) => setIsolateProfile(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--ui-accent)]"
                  />
                  <Folder className="h-3.5 w-3.5 opacity-75" />
                  <span>{vi ? 'Tách riêng hồ sơ' : 'Isolate profile'}</span>
                </label>

                {!isolateProfile && instances.length > 0 && (
                  <UiverseSelect
                    ariaLabel="Target instance"
                    value={targetInstanceId}
                    onChange={setTargetInstanceId}
                    options={instances.map((i) => ({ value: i.id, label: i.name }))}
                    className="max-w-[260px]"
                  />
                )}

                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={applyAetheriumOpt}
                    onChange={(e) => setApplyAetheriumOpt(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--ui-accent)]"
                  />
                  <AetheriumIcon name={getLoaderIconName(selectedLoader)} className="h-3.5 w-3.5" />
                  <span>
                    {vi
                      ? 'Tự động áp dụng tối ưu FPS Aetherium'
                      : 'Apply Aetherium FPS optimization'}
                  </span>
                </label>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-end">
                <TactileButton
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    if (onViewContents) {
                      onViewContents(item);
                      onClose();
                    } else {
                      tauriClient
                        .openExternalUrl(`https://modrinth.com/modpack/${item.slug}`)
                        .catch(() => {});
                    }
                  }}
                >
                  {vi ? 'Xem nội dung' : 'View contents'}
                </TactileButton>

                <button
                  type="button"
                  disabled={installing || (!isolateProfile && !targetInstanceId)}
                  onClick={handleInstall}
                  className="ui-btn ui-btn-play h-10 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-45"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    {installing
                      ? vi
                        ? 'Đang cài...'
                        : 'Installing...'
                      : vi
                        ? 'Cài đặt'
                        : 'Install'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
