import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  Globe,
  Layers,
  Package,
  Play,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  BedrockAddonSearchItem,
  BedrockEditionKind,
  BedrockEnvironmentStatus,
  HorizonReleaseInfo,
  InstalledBedrockPack,
} from '../types';
import {
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
} from '../components/common/UiverseComponents';

function formatDownloads(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const BedrockPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const settings = useLauncherStore((s) => s.settings);
  const updateSettings = useLauncherStore((s) => s.updateSettings);

  const [envStatus, setEnvStatus] = useState<BedrockEnvironmentStatus | null>(null);
  const [targetEdition, setTargetEdition] = useState<BedrockEditionKind>('Release');
  const [subTab, setSubTab] = useState<'browse' | 'installed'>('browse');

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<
    'all' | 'addons' | 'resourcepacks' | 'worlds'
  >('all');
  const [addons, setAddons] = useState<BedrockAddonSearchItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [installingId, setInstallingId] = useState<number | null>(null);

  const [installedPacks, setInstalledPacks] = useState<InstalledBedrockPack[]>([]);
  const [loadingInstalled, setLoadingInstalled] = useState(false);

  const [horizonRelease, setHorizonRelease] = useState<HorizonReleaseInfo | null>(null);
  const [checkingHorizon, setCheckingHorizon] = useState(false);
  const [horizonPathInput, setHorizonPathInput] = useState(
    settings.horizon_exe_path ?? '',
  );

  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHorizonPathInput(settings.horizon_exe_path ?? '');
  }, [settings.horizon_exe_path]);

  const loadEnvironment = useCallback(async () => {
    try {
      const st = await tauriClient.getBedrockEnvironmentStatus();
      setEnvStatus(st);
    } catch {
      // Ignore
    }
  }, []);

  const loadInstalled = useCallback(async () => {
    setLoadingInstalled(true);
    try {
      const list = await tauriClient.listInstalledBedrockPacks(targetEdition);
      setInstalledPacks(list);
    } catch {
      setInstalledPacks([]);
    } finally {
      setLoadingInstalled(false);
    }
  }, [targetEdition]);

  const runSearch = useCallback(
    async (q = searchQuery, cat = categoryFilter) => {
      setSearching(true);
      setNotice(null);
      try {
        const res = await tauriClient.searchBedrockAddons(q, cat, 0, 24);
        setAddons(res);
      } catch (err) {
        setNotice({
          type: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
      } finally {
        setSearching(false);
      }
    },
    [searchQuery, categoryFilter],
  );

  useEffect(() => {
    loadEnvironment();
    runSearch('', 'all');
  }, []);

  useEffect(() => {
    loadInstalled();
  }, [loadInstalled]);

  const handleInstallAddon = async (item: BedrockAddonSearchItem) => {
    if (!item.latest_file_id || !item.latest_file_name) {
      setNotice({
        type: 'err',
        text:
          language === 'vi'
            ? 'Addon này chưa có tệp tải hợp lệ.'
            : 'This addon has no downloadable file.',
      });
      return;
    }
    setInstallingId(item.id);
    setNotice(null);
    try {
      const res = await tauriClient.installBedrockAddonFromCf(
        targetEdition,
        item.id,
        item.latest_file_id,
        item.latest_download_url,
        item.latest_file_name,
      );
      await loadInstalled();
      setNotice({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã cài "${item.name}" (${res.installed_packs.join(', ')}) vào Bedrock ${targetEdition}!`
            : `Installed "${item.name}" (${res.installed_packs.join(', ')}) to Bedrock ${targetEdition}!`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setInstallingId(null);
    }
  };

  const handleImportLocalAddon = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Failed to read selected file'));
        reader.readAsDataURL(file);
      });
      const res = await tauriClient.installLocalBedrockPack(
        targetEdition,
        file.name,
        dataUrl,
      );
      await loadInstalled();
      setNotice({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã nhập ${file.name} -> ${res.installed_packs.join(', ')}`
            : `Imported ${file.name} -> ${res.installed_packs.join(', ')}`,
      });
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleCheckHorizonRelease = async () => {
    setCheckingHorizon(true);
    try {
      const rel = await tauriClient.getHorizonLatestRelease();
      setHorizonRelease(rel);
    } catch (err) {
      setNotice({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCheckingHorizon(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Gamepad2 className="h-5 w-5" style={{ color: 'var(--ui-accent)' }} />
          <h1 className="font-display text-lg font-bold">
            {language === 'vi'
              ? 'Minecraft Bedrock (BE / PE Windows) & Horizon'
              : 'Minecraft Bedrock (Windows BE / PE) & Horizon'}
          </h1>
        </div>
        <TactileButton
          variant="secondary"
          size="sm"
          onClick={loadEnvironment}
          icon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          {language === 'vi' ? 'Quét lại hệ thống' : 'Rescan System'}
        </TactileButton>
      </div>

      {notice && (
        <UiverseCard
          padding="sm"
          className="flex items-center justify-between gap-3"
          style={{
            borderColor:
              notice.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
          }}
        >
          <span
            className="text-xs font-medium"
            style={{
              color:
                notice.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
            }}
          >
            {notice.text}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-mono-tech underline"
          >
            OK
          </button>
        </UiverseCard>
      )}

      {/* 3 Windows Edition Launch Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Card 1: Bedrock Release */}
        <UiverseCard elevated padding="md" className="flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Box className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <span className="font-display text-sm font-bold">
                  Bedrock Edition (BE / PE)
                </span>
              </div>
              <UiverseBadge tone={envStatus?.release_installed ? 'success' : 'neutral'}>
                {envStatus?.release_installed
                  ? envStatus.release_version || 'Installed'
                  : language === 'vi'
                    ? 'Chưa phát hiện'
                    : 'Not Found'}
              </UiverseBadge>
            </div>
            <p className="text-[11px] font-mono-tech truncate" style={{ color: 'var(--ui-text-muted)' }}>
              {envStatus?.release_data_dir || 'Microsoft.MinecraftUWP • com.mojang'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TactileButton
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  await tauriClient.launchBedrockEdition('Release');
                } catch (err) {
                  setNotice({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
              icon={<Play className="h-3.5 w-3.5 fill-current" />}
            >
              {language === 'vi' ? 'Chơi BE Windows' : 'Launch BE'}
            </TactileButton>
            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => tauriClient.openBedrockFolder('Release')}
              icon={<FolderOpen className="h-3.5 w-3.5" />}
            >
              com.mojang
            </TactileButton>
          </div>
        </UiverseCard>

        {/* Card 2: Bedrock Preview */}
        <UiverseCard elevated padding="md" className="flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <span className="font-display text-sm font-bold">
                  Bedrock Preview
                </span>
              </div>
              <UiverseBadge tone={envStatus?.preview_installed ? 'success' : 'neutral'}>
                {envStatus?.preview_installed
                  ? envStatus.preview_version || 'Installed'
                  : language === 'vi'
                    ? 'Chưa phát hiện'
                    : 'Not Found'}
              </UiverseBadge>
            </div>
            <p className="text-[11px] font-mono-tech truncate" style={{ color: 'var(--ui-text-muted)' }}>
              {envStatus?.preview_data_dir || 'Microsoft.MinecraftWindowsBeta • com.mojang'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TactileButton
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  await tauriClient.launchBedrockEdition('Preview');
                } catch (err) {
                  setNotice({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
              icon={<Play className="h-3.5 w-3.5 fill-current" />}
            >
              {language === 'vi' ? 'Chơi Preview' : 'Launch Preview'}
            </TactileButton>
            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => tauriClient.openBedrockFolder('Preview')}
              icon={<FolderOpen className="h-3.5 w-3.5" />}
            >
              com.mojang
            </TactileButton>
          </div>
        </UiverseCard>

        {/* Card 3: Horizon Client (Windows) */}
        <UiverseCard elevated padding="md" className="flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4" style={{ color: 'var(--ui-accent)' }} />
                <span className="font-display text-sm font-bold">
                  Horizon (Windows)
                </span>
              </div>
              <UiverseBadge tone={envStatus?.horizon_installed ? 'success' : 'warning'}>
                {envStatus?.horizon_installed
                  ? language === 'vi'
                    ? 'Sẵn sàng'
                    : 'Ready'
                  : language === 'vi'
                    ? 'Chưa cài'
                    : 'Not Installed'}
              </UiverseBadge>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={horizonPathInput}
                onChange={(e) => setHorizonPathInput(e.target.value)}
                placeholder={
                  envStatus?.horizon_exe_path || 'C:\\...\\Horizon.exe'
                }
                className="ui-input text-[11px] font-mono-tech flex-1 min-w-0"
              />
              <TactileButton
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await updateSettings({
                    horizon_exe_path: horizonPathInput.trim() || null,
                  });
                  await loadEnvironment();
                }}
              >
                {language === 'vi' ? 'Lưu' : 'Save'}
              </TactileButton>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <TactileButton
              variant="primary"
              size="sm"
              onClick={async () => {
                try {
                  const p = await tauriClient.launchHorizonClient();
                  setNotice({
                    type: 'ok',
                    text:
                      language === 'vi'
                        ? `Đã khởi chạy Horizon: ${p}`
                        : `Launched Horizon: ${p}`,
                  });
                } catch (err) {
                  setNotice({
                    type: 'err',
                    text: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
              icon={<Play className="h-3.5 w-3.5 fill-current" />}
            >
              {language === 'vi' ? 'Chơi Horizon' : 'Launch Horizon'}
            </TactileButton>
            <TactileButton
              variant="secondary"
              size="sm"
              loading={checkingHorizon}
              onClick={handleCheckHorizonRelease}
              icon={<Download className="h-3.5 w-3.5" />}
            >
              {horizonRelease ? horizonRelease.version : 'GitHub'}
            </TactileButton>
            <TactileButton
              variant="ghost"
              size="sm"
              onClick={() =>
                tauriClient.openExternalUrl(
                  horizonRelease?.windows_download_url ||
                    horizonRelease?.html_url ||
                    'https://playhorizon.dev',
                )
              }
              icon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              playhorizon.dev
            </TactileButton>
          </div>
        </UiverseCard>
      </div>

      {/* Addon Browser & Installed Manager */}
      <UiverseCard padding="md" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <TactileButton
              variant={subTab === 'browse' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSubTab('browse')}
              icon={<Search className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Tìm & Cài Addon' : 'Browse & Install Addons'}
            </TactileButton>
            <TactileButton
              variant={subTab === 'installed' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setSubTab('installed')}
              icon={<Package className="h-3.5 w-3.5" />}
            >
              {language === 'vi'
                ? `Đã cài (${installedPacks.length})`
                : `Installed (${installedPacks.length})`}
            </TactileButton>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs" style={{ color: 'var(--ui-text-muted)' }}>
              {language === 'vi' ? 'Cài vào:' : 'Target:'}
            </span>
            {(['Release', 'Preview'] as BedrockEditionKind[]).map((ed) => (
              <TactileButton
                key={ed}
                variant={targetEdition === ed ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setTargetEdition(ed)}
              >
                BE {ed}
              </TactileButton>
            ))}

            <input
              ref={fileInputRef}
              type="file"
              accept=".mcpack,.mcaddon,.mcworld,.zip"
              onChange={handleImportLocalAddon}
              className="hidden"
            />
            <TactileButton
              variant="secondary"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              icon={<Upload className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Import .mcpack/.mcaddon' : 'Import Local'}
            </TactileButton>
          </div>
        </div>

        {subTab === 'browse' ? (
          <div className="flex flex-col gap-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(searchQuery, categoryFilter);
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <QuestSearchInput
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder={
                  language === 'vi'
                    ? 'Tìm Addon, Shader/Texture, Map Bedrock trên CurseForge...'
                    : 'Search Bedrock Addons, Resource Packs, Worlds on CurseForge...'
                }
                containerClassName="flex-1"
                shortcutHint=""
              />
              <TactileButton
                type="submit"
                variant="primary"
                size="md"
                loading={searching}
                icon={<Search className="h-4 w-4" />}
              >
                {language === 'vi' ? 'Tìm kiếm' : 'Search'}
              </TactileButton>
            </form>

            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'all', label: language === 'vi' ? 'Tất cả' : 'All' },
                  { id: 'addons', label: 'Addons / Behavior' },
                  { id: 'resourcepacks', label: 'Texture / Resource' },
                  { id: 'worlds', label: 'Worlds / Maps' },
                ] as const
              ).map((cat) => (
                <TactileButton
                  key={cat.id}
                  variant={categoryFilter === cat.id ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => {
                    setCategoryFilter(cat.id);
                    runSearch(searchQuery, cat.id);
                  }}
                >
                  {cat.label}
                </TactileButton>
              ))}
            </div>

            {addons.length === 0 && !searching ? (
              <div
                className="py-10 text-center text-xs"
                style={{ color: 'var(--ui-text-muted)' }}
              >
                {language === 'vi'
                  ? 'Không có kết quả. Kiểm tra CurseForge API Key trong Cài đặt hoặc thử từ khóa khác.'
                  : 'No results found. Check your CurseForge API Key in Settings or try another query.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {addons.map((item) => (
                  <div
                    key={item.id}
                    className="ui-panel p-3.5 flex flex-col justify-between gap-3"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {item.icon_url ? (
                        <img
                          src={item.icon_url}
                          alt={item.name}
                          className="h-12 w-12 shrink-0 object-cover"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        />
                      ) : (
                        <div
                          className="h-12 w-12 shrink-0 flex items-center justify-center"
                          style={{
                            background: 'var(--ui-bg-surface)',
                            borderRadius: 'var(--ui-radius-control)',
                          }}
                        >
                          <Package className="h-5 w-5" style={{ color: 'var(--ui-accent)' }} />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold truncate">{item.name}</div>
                        <div
                          className="text-[11px] truncate"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          {item.author} • {formatDownloads(item.download_count)} DL
                        </div>
                        <p
                          className="text-[11px] mt-1 line-clamp-2"
                          style={{ color: 'var(--ui-text-secondary)' }}
                        >
                          {item.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <UiverseBadge tone="accent">{item.category}</UiverseBadge>
                        {item.game_versions[0] && (
                          <UiverseBadge tone="neutral">{item.game_versions[0]}</UiverseBadge>
                        )}
                      </div>
                      <TactileButton
                        variant="primary"
                        size="sm"
                        loading={installingId === item.id}
                        disabled={!item.latest_file_id || installingId !== null}
                        onClick={() => handleInstallAddon(item)}
                        icon={<CheckCircle2 className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? 'Cài vào BE' : 'Install'}
                      </TactileButton>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {loadingInstalled ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
                Loading...
              </div>
            ) : installedPacks.length === 0 ? (
              <div className="py-8 text-center text-xs" style={{ color: 'var(--ui-text-muted)' }}>
                {language === 'vi'
                  ? `Chưa có Behavior Pack / Resource Pack / World nào trong BE ${targetEdition}.`
                  : `No Behavior Packs / Resource Packs / Worlds found in BE ${targetEdition}.`}
              </div>
            ) : (
              installedPacks.map((pack) => (
                <div
                  key={`${pack.pack_type}-${pack.folder_name}`}
                  className="ui-panel px-3.5 py-2.5 flex items-center justify-between gap-3"
                  style={{ borderRadius: 'var(--ui-radius-control)' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold truncate">{pack.name}</span>
                      <UiverseBadge
                        tone={
                          pack.pack_type === 'resource_packs'
                            ? 'accent'
                            : pack.pack_type === 'minecraftWorlds'
                              ? 'success'
                              : 'secondary'
                        }
                      >
                        {pack.pack_type}
                      </UiverseBadge>
                      <UiverseBadge tone="neutral">v{pack.version}</UiverseBadge>
                    </div>
                    <div
                      className="text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {pack.description || pack.folder_name}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <TactileButton
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        tauriClient.openBedrockFolder(targetEdition, pack.pack_type)
                      }
                      icon={<Globe className="h-3.5 w-3.5" />}
                    />
                    <TactileButton
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await tauriClient.deleteInstalledBedrockPack(
                          targetEdition,
                          pack.pack_type,
                          pack.folder_name,
                        );
                        await loadInstalled();
                      }}
                      icon={<Trash2 className="h-3.5 w-3.5" />}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </UiverseCard>
    </div>
  );
};
