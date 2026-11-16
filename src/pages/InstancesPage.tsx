import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Camera,
  Check,
  FolderOpen,
  Gamepad2,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Layers,
  Package,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { translate } from '../i18n';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  InstalledModFile,
  JvmPreset,
  LoaderVersionEntry,
  McVersionEntry,
  ModLoaderType,
  ScreenshotInfo,
  ServerEntry,
  WorldInfo,
} from '../types';
import {
  LoaderBadge,
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseToggle,
} from '../components/common/UiverseComponents';

type InspectorTab = 'mods' | 'worlds' | 'packs' | 'screenshots' | 'servers';

const LOADERS: ModLoaderType[] = [
  'Vanilla',
  'Fabric',
  'Quilt',
  'Forge',
  'NeoForge',
];

const JVM_PRESETS: JvmPreset[] = [
  'AikarG1GC',
  'GenerationalZGC',
  'Shenandoah',
  'Standard',
  'Custom',
];

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes >= 1_048_576) return `${(bytes / 1_048_576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export const InstancesPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const settings = useLauncherStore((s) => s.settings);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const createInstance = useLauncherStore((s) => s.createInstance);
  const deleteInstance = useLauncherStore((s) => s.deleteInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const setActiveTab = useLauncherStore((s) => s.setActiveTab);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);

  const [filterQuery, setFilterQuery] = useState('');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('mods');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Create Instance Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [versionGroup, setVersionGroup] = useState<'release' | 'snapshot' | 'old'>(
    'release',
  );
  const [mcVersions, setMcVersions] = useState<McVersionEntry[]>([]);
  const [newMcVersion, setNewMcVersion] = useState('1.21.4');
  const [newLoader, setNewLoader] = useState<ModLoaderType>('Fabric');
  const [loaderVersions, setLoaderVersions] = useState<LoaderVersionEntry[]>([]);
  const [newLoaderVersion, setNewLoaderVersion] = useState('');
  const [newRamMb, setNewRamMb] = useState(settings.default_ram_mb || 4096);
  const [newJvmPreset, setNewJvmPreset] = useState<JvmPreset>(
    settings.default_jvm_preset || 'AikarG1GC',
  );
  const [creating, setCreating] = useState(false);

  // Inspector data
  const [mods, setMods] = useState<InstalledModFile[]>([]);
  const [worlds, setWorlds] = useState<WorldInfo[]>([]);
  const [backupsList, setBackupsList] = useState<Record<string, string[]>>({});
  const [screenshots, setScreenshots] = useState<ScreenshotInfo[]>([]);
  const [previewShot, setPreviewShot] = useState<ScreenshotInfo | null>(null);
  const [servers, setServers] = useState<ServerEntry[]>([]);
  const [newServerName, setNewServerName] = useState('');
  const [newServerAddress, setNewServerAddress] = useState('');
  const [pingingAddr, setPingingAddr] = useState<string | null>(null);
  const [checkingModUpdates, setCheckingModUpdates] = useState(false);
  const [copiedFolder, setCopiedFolder] = useState(false);

  const mrpackInputRef = useRef<HTMLInputElement | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );

  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  const filteredInstances = useMemo(() => {
    const q = filterQuery.trim().toLowerCase();
    if (!q) return instances;
    return instances.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.mc_version.toLowerCase().includes(q) ||
        i.loader.toLowerCase().includes(q),
    );
  }, [instances, filterQuery]);

  // Load MC versions when modal opens
  useEffect(() => {
    if (!createOpen) return;
    const includeSnapshots = versionGroup !== 'release';
    tauriClient
      .listMcVersions(includeSnapshots)
      .then((list) => {
        const filtered = list.filter((v) => {
          if (versionGroup === 'release') return v.version_type === 'release';
          if (versionGroup === 'snapshot') return v.version_type === 'snapshot';
          return v.version_type.startsWith('old') || v.version_type === 'alpha' || v.version_type === 'beta';
        });
        const finalList = filtered.length > 0 ? filtered : list;
        setMcVersions(finalList);
        if (finalList.length > 0 && !finalList.some((v) => v.id === newMcVersion)) {
          setNewMcVersion(finalList[0].id);
        }
      })
      .catch(() => {});
  }, [createOpen, versionGroup]);

  // Load Loader versions when loader or mcVersion changes
  useEffect(() => {
    if (!createOpen || newLoader === 'Vanilla') {
      setLoaderVersions([]);
      setNewLoaderVersion('');
      return;
    }
    tauriClient
      .listLoaderVersions(newLoader, newMcVersion)
      .then((list) => {
        setLoaderVersions(list);
        setNewLoaderVersion(list[0]?.version ?? '');
      })
      .catch(() => {
        setLoaderVersions([]);
        setNewLoaderVersion('');
      });
  }, [createOpen, newLoader, newMcVersion]);

  const loadInspectorData = useCallback(async () => {
    if (!selectedInstance) return;
    try {
      const [modList, worldList, shotList, serverList] = await Promise.all([
        tauriClient.listInstalledMods(selectedInstance.id),
        tauriClient.listInstanceWorlds(selectedInstance.id),
        tauriClient.listInstanceScreenshots(selectedInstance.id),
        tauriClient.listInstanceServers(selectedInstance.id),
      ]);
      setMods(modList);
      setWorlds(worldList);
      setScreenshots(shotList);
      setServers(serverList);
    } catch {
      // Keep graceful empty defaults
    }
  }, [selectedInstance?.id]);

  useEffect(() => {
    loadInspectorData();
  }, [loadInspectorData]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setActionMsg(null);
    try {
      const created = await createInstance({
        name: newName.trim() || `${newLoader} ${newMcVersion}`,
        mc_version: newMcVersion,
        loader: newLoader,
        loader_version:
          newLoader === 'Vanilla' ? null : newLoaderVersion || null,
        ram_mb: newRamMb,
        jvm_preset: newJvmPreset,
      });
      setCreateOpen(false);
      setNewName('');
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã tạo Instance "${created.name}" (${created.mc_version} • ${created.loader})!`
            : `Created instance "${created.name}" (${created.mc_version} • ${created.loader})!`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCreating(false);
    }
  };

  const handleToggleMod = async (fileName: string) => {
    if (!selectedInstance) return;
    try {
      const updated = await tauriClient.toggleModFile(
        selectedInstance.id,
        fileName,
      );
      setMods((prev) =>
        prev.map((m) => (m.file_name === fileName ? updated : m)),
      );
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleCheckModUpdates = async () => {
    if (!selectedInstance) return;
    setCheckingModUpdates(true);
    setActionMsg(null);
    try {
      const updated = await tauriClient.checkInstanceUpdates(selectedInstance.id);
      setMods(updated);
      const count = updated.filter((m) => m.update_available).length;
      setActionMsg({
        type: 'ok',
        text:
          count > 0
            ? language === 'vi'
              ? `Có ${count} mod có bản cập nhật mới.`
              : `${count} mod update(s) available.`
            : language === 'vi'
              ? 'Toàn bộ mod đang ở phiên bản mới nhất.'
              : 'All installed mods are up to date.',
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCheckingModUpdates(false);
    }
  };

  const handleImportMrpack = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedInstance) return;
    setActionMsg(null);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const payload =
            typeof reader.result === 'string' ? reader.result : file.name;
          await tauriClient.importMrpack(selectedInstance.id, payload);
          await loadInspectorData();
          setActionMsg({
            type: 'ok',
            text:
              language === 'vi'
                ? `Đã nhập Modpack "${file.name}" vào ${selectedInstance.name}!`
                : `Imported modpack "${file.name}" into ${selectedInstance.name}!`,
          });
        } catch (err) {
          setActionMsg({
            type: 'err',
            text: err instanceof Error ? err.message : String(err),
          });
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleBackupWorld = async (worldFolder: string) => {
    if (!selectedInstance) return;
    try {
      const zipPath = await tauriClient.backupInstanceWorld(
        selectedInstance.id,
        worldFolder,
      );
      setBackupsList((prev) => ({
        ...prev,
        [worldFolder]: [zipPath, ...(prev[worldFolder] ?? [])],
      }));
      setActionMsg({
        type: 'ok',
        text:
          language === 'vi'
            ? `Đã sao lưu thế giới "${worldFolder}" -> ${zipPath}`
            : `Backed up world "${worldFolder}" -> ${zipPath}`,
      });
    } catch (err) {
      setActionMsg({
        type: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    }
  };

  const handleRestoreBackupZip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedInstance) return;
    setActionMsg({
      type: 'ok',
      text:
        language === 'vi'
          ? `Đã chọn file khôi phục "${file.name}" cho ${selectedInstance.name}/saves.`
          : `Selected backup archive "${file.name}" for restore into ${selectedInstance.name}/saves.`,
    });
  };

  const handlePingServer = async (address: string) => {
    setPingingAddr(address);
    try {
      const result = await tauriClient.pingMcServer(address);
      setServers((prev) =>
        prev.map((s) => (s.address === address ? { ...result, name: s.name } : s)),
      );
    } catch {
      // Keep existing state
    } finally {
      setPingingAddr(null);
    }
  };

  const handleAddServer = async (e: React.FormEvent) => {
    e.preventDefault();
    const addr = newServerAddress.trim();
    if (!addr) return;
    const label = newServerName.trim() || addr;
    setPingingAddr(addr);
    try {
      const pinged = await tauriClient.pingMcServer(addr);
      setServers((prev) => [
        { ...pinged, name: label, address: addr },
        ...prev.filter((s) => s.address !== addr),
      ]);
      setNewServerName('');
      setNewServerAddress('');
    } finally {
      setPingingAddr(null);
    }
  };

  const modsFolderPath = selectedInstance
    ? `${settings.data_root || 'mc-launcher'}\\instances\\${selectedInstance.id}\\.minecraft\\mods`
    : '';

  const handleCopyModsFolder = () => {
    if (!modsFolderPath) return;
    navigator.clipboard?.writeText(modsFolderPath).catch(() => {});
    setCopiedFolder(true);
    setTimeout(() => setCopiedFolder(false), 1600);
  };

  const resourceAndShaderItems = useMemo(
    () =>
      mods.filter((m) =>
        /\.(zip)$/i.test(m.file_name) ||
        m.file_name.toLowerCase().includes('shader') ||
        m.file_name.toLowerCase().includes('faithful'),
      ),
    [mods],
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Layers className="h-5 w-5" style={{ color: 'var(--ui-accent)' }} />
          <h1 className="font-display text-lg font-bold">
            {translate(language, 'instances.title')}
          </h1>
          <UiverseBadge tone="accent">{instances.length}</UiverseBadge>
        </div>

        <TactileButton
          variant="primary"
          size="md"
          onClick={() => setCreateOpen(true)}
          icon={<Plus className="h-4 w-4" />}
        >
          {translate(language, 'instances.createNew')}
        </TactileButton>
      </div>

      {actionMsg && (
        <UiverseCard
          padding="sm"
          className="flex items-center justify-between gap-3"
          style={{
            borderColor:
              actionMsg.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
          }}
        >
          <span
            className="text-xs font-medium"
            style={{
              color:
                actionMsg.type === 'err' ? 'var(--ui-danger)' : 'var(--ui-success)',
            }}
          >
            {actionMsg.text}
          </span>
          <button
            type="button"
            onClick={() => setActionMsg(null)}
            className="text-xs font-mono-tech underline"
          >
            OK
          </button>
        </UiverseCard>
      )}

      {/* Split Layout: Instance List (4 cols) + Detailed Inspector (8 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Instance Cards List */}
        <div className="xl:col-span-4 flex flex-col gap-3 min-w-0">
          <QuestSearchInput
            value={filterQuery}
            onChange={setFilterQuery}
            placeholder={
              language === 'vi'
                ? 'Lọc theo tên, MC version, loader...'
                : 'Filter by name, MC version, loader...'
            }
            shortcutHint=""
          />

          <div className="flex flex-col gap-2.5 max-h-[640px] overflow-y-auto pr-0.5">
            {filteredInstances.map((inst) => {
              const isSelected = inst.id === selectedInstance?.id;
              return (
                <UiverseCard
                  key={inst.id}
                  interactive
                  padding="md"
                  onClick={() => selectInstance(inst.id)}
                  className="cursor-pointer flex flex-col gap-3"
                  style={{
                    borderColor: isSelected
                      ? 'var(--ui-accent)'
                      : 'var(--ui-border-color)',
                    boxShadow: isSelected ? 'var(--ui-glow-accent)' : undefined,
                  }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-bold truncate">{inst.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <UiverseBadge tone="neutral">
                          {inst.mc_version}
                        </UiverseBadge>
                        <LoaderBadge
                          loader={inst.loader}
                          version={inst.loader_version}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                    <span
                      className="font-mono-tech text-[11px]"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {inst.ram_mb} MB • {inst.jvm_preset}
                    </span>

                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <TactileButton
                        variant="primary"
                        size="sm"
                        disabled={!activeAccount}
                        loading={isLaunching && isSelected}
                        onClick={() => {
                          selectInstance(inst.id);
                          launchInstance(inst.id);
                        }}
                        icon={<Play className="h-3 w-3 fill-current" />}
                      >
                        {translate(language, 'instances.play')}
                      </TactileButton>

                      {confirmDeleteId === inst.id ? (
                        <TactileButton
                          variant="danger"
                          size="sm"
                          onClick={() => {
                            deleteInstance(inst.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          {language === 'vi' ? 'Xác nhận' : 'Confirm'}
                        </TactileButton>
                      ) : (
                        <TactileButton
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(inst.id)}
                          aria-label={`Delete ${inst.name}`}
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                        />
                      )}
                    </div>
                  </div>
                </UiverseCard>
              );
            })}
          </div>
        </div>

        {/* Right: Detailed Instance Inspector (5 Sub-Tabs) */}
        <UiverseCard padding="lg" className="xl:col-span-8 flex flex-col gap-4 min-w-0">
          {selectedInstance ? (
            <>
              {/* Inspector Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--ui-border-color)]">
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold truncate">
                    {selectedInstance.name}
                  </h2>
                  <div className="flex flex-wrap items-center gap-2 mt-1.5">
                    <UiverseBadge tone="neutral">
                      MC {selectedInstance.mc_version}
                    </UiverseBadge>
                    <LoaderBadge
                      loader={selectedInstance.loader}
                      version={selectedInstance.loader_version}
                    />
                    <UiverseBadge
                      tone="secondary"
                      icon={<HardDrive className="h-3 w-3" />}
                    >
                      {selectedInstance.ram_mb} MB
                    </UiverseBadge>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <TactileButton
                    variant="secondary"
                    size="sm"
                    onClick={() => setActiveTab('content')}
                    icon={<Package className="h-3.5 w-3.5" />}
                  >
                    {language === 'vi' ? 'Thêm Mod/Pack' : 'Browse Content'}
                  </TactileButton>
                  <TactileButton
                    variant="primary"
                    size="sm"
                    disabled={!activeAccount}
                    loading={isLaunching}
                    onClick={() => launchInstance(selectedInstance.id)}
                    icon={<Play className="h-3.5 w-3.5 fill-current" />}
                  >
                    {translate(language, 'instances.play')}
                  </TactileButton>
                </div>
              </div>

              {/* 5 Sub-Tabs */}
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    {
                      id: 'mods',
                      label: `${translate(language, 'instances.tabs.mods')} (${mods.length})`,
                      icon: Package,
                    },
                    {
                      id: 'worlds',
                      label: `${translate(language, 'instances.tabs.worlds')} (${worlds.length})`,
                      icon: Globe,
                    },
                    {
                      id: 'packs',
                      label: translate(language, 'instances.tabs.packs'),
                      icon: Sparkles,
                    },
                    {
                      id: 'screenshots',
                      label: `${translate(language, 'instances.tabs.screenshots')} (${screenshots.length})`,
                      icon: Camera,
                    },
                    {
                      id: 'servers',
                      label: `${translate(language, 'instances.tabs.servers')} (${servers.length})`,
                      icon: Server,
                    },
                  ] as Array<{
                    id: InspectorTab;
                    label: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }>
                ).map((tab) => {
                  const Icon = tab.icon;
                  return (
                    <TactileButton
                      key={tab.id}
                      variant={inspectorTab === tab.id ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => setInspectorTab(tab.id)}
                      icon={<Icon className="h-3.5 w-3.5" />}
                    >
                      {tab.label}
                    </TactileButton>
                  );
                })}
              </div>

              {/* SUB-TAB 1: MODS */}
              {inspectorTab === 'mods' && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        loading={checkingModUpdates}
                        onClick={handleCheckModUpdates}
                        icon={<RefreshCw className="h-3.5 w-3.5" />}
                      >
                        {translate(language, 'instances.checkUpdates')}
                      </TactileButton>

                      <input
                        ref={mrpackInputRef}
                        type="file"
                        accept=".mrpack,.zip"
                        onChange={handleImportMrpack}
                        className="hidden"
                      />
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={() => mrpackInputRef.current?.click()}
                        icon={<Upload className="h-3.5 w-3.5" />}
                      >
                        {translate(language, 'instances.importMrpack')}
                      </TactileButton>

                      <TactileButton
                        variant="ghost"
                        size="sm"
                        onClick={handleCopyModsFolder}
                        icon={
                          copiedFolder ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <FolderOpen className="h-3.5 w-3.5" />
                          )
                        }
                      >
                        {copiedFolder
                          ? language === 'vi'
                            ? 'Đã chép đường dẫn'
                            : 'Path Copied'
                          : language === 'vi'
                            ? 'Đường dẫn Mods'
                            : 'Mods Folder Path'}
                      </TactileButton>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    {mods.map((mod) => (
                      <div
                        key={mod.file_name}
                        className="ui-panel px-3.5 py-2.5 flex items-center justify-between gap-3"
                        style={{ borderRadius: 'var(--ui-radius-control)' }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="text-xs font-semibold truncate"
                              style={{
                                opacity: mod.enabled ? 1 : 0.55,
                                textDecoration: mod.enabled
                                  ? 'none'
                                  : 'line-through',
                              }}
                            >
                              {mod.file_name}
                            </span>
                            {mod.update_available && (
                              <UiverseBadge tone="warning">
                                Update: {mod.latest_version_id ?? 'New'}
                              </UiverseBadge>
                            )}
                            {!mod.enabled && (
                              <UiverseBadge tone="neutral">.disabled</UiverseBadge>
                            )}
                          </div>
                          <div
                            className="font-mono-tech text-[10px] mt-0.5"
                            style={{ color: 'var(--ui-text-muted)' }}
                          >
                            {formatBytes(mod.size_bytes)} • SHA-1:{' '}
                            {mod.sha1.slice(0, 10)}
                          </div>
                        </div>

                        <UiverseToggle
                          checked={mod.enabled}
                          onChange={() => handleToggleMod(mod.file_name)}
                        />
                      </div>
                    ))}

                    {mods.length === 0 && (
                      <div
                        className="text-xs text-center py-8"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {language === 'vi'
                          ? 'Chưa có file mod (.jar) nào trong Instance này.'
                          : 'No mod (.jar) files installed in this instance yet.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 2: WORLDS / SAVES */}
              {inspectorTab === 'worlds' && (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <span
                      className="text-xs"
                      style={{ color: 'var(--ui-text-secondary)' }}
                    >
                      {language === 'vi'
                        ? 'Sao lưu thế giới (.zip) hoặc vào trực tiếp bằng Quick Play'
                        : 'Backup worlds to .zip or launch directly via Quick Play'}
                    </span>
                    <div>
                      <input
                        ref={restoreInputRef}
                        type="file"
                        accept=".zip"
                        onChange={handleRestoreBackupZip}
                        className="hidden"
                      />
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        onClick={() => restoreInputRef.current?.click()}
                        icon={<RotateCcw className="h-3.5 w-3.5" />}
                      >
                        {language === 'vi' ? 'Khôi phục .zip' : 'Restore .zip'}
                      </TactileButton>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    {worlds.map((w) => {
                      const worldBackups = backupsList[w.folder_name] ?? [];
                      return (
                        <div
                          key={w.folder_name}
                          className="ui-panel p-3.5 flex flex-col gap-2"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {w.icon_base64 ? (
                                <img
                                  src={`data:image/png;base64,${w.icon_base64}`}
                                  alt={w.display_name}
                                  className="h-11 w-11 shrink-0 object-cover pixelated"
                                  style={{
                                    borderRadius: 'var(--ui-radius-control)',
                                    border: '1px solid var(--ui-border-color)',
                                  }}
                                />
                              ) : (
                                <div
                                  className="flex h-11 w-11 shrink-0 items-center justify-center"
                                  style={{
                                    borderRadius: 'var(--ui-radius-control)',
                                    border: '1px solid var(--ui-border-color)',
                                    background: 'var(--ui-bg-surface)',
                                    color: 'var(--ui-accent)',
                                  }}
                                >
                                  <Globe className="h-5 w-5" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-bold truncate">
                                  {w.display_name}
                                </div>
                                <div
                                  className="font-mono-tech text-[11px] truncate"
                                  style={{ color: 'var(--ui-text-muted)' }}
                                >
                                  {w.folder_name} • {formatBytes(w.size_bytes)}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <TactileButton
                                variant="secondary"
                                size="sm"
                                onClick={() => handleBackupWorld(w.folder_name)}
                                icon={<Archive className="h-3.5 w-3.5" />}
                              >
                                {translate(language, 'instances.backupWorld')}
                              </TactileButton>
                              <TactileButton
                                variant="primary"
                                size="sm"
                                disabled={!activeAccount}
                                onClick={() =>
                                  launchInstance(selectedInstance.id, {
                                    mode: 'singleplayer',
                                    identifier: w.folder_name,
                                  })
                                }
                                icon={<Play className="h-3.5 w-3.5 fill-current" />}
                              >
                                {translate(language, 'instances.quickPlayWorld')}
                              </TactileButton>
                            </div>
                          </div>

                          {worldBackups.length > 0 && (
                            <div
                              className="text-[11px] font-mono-tech pt-1.5 border-t border-[var(--ui-border-color)]"
                              style={{ color: 'var(--ui-success)' }}
                            >
                              Latest Backup: {worldBackups[0]}
                            </div>
                          )}
                        </div>
                      );
                    })}

                    {worlds.length === 0 && (
                      <div
                        className="text-xs text-center py-8"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {language === 'vi'
                          ? 'Chưa có thế giới nào trong thư mục saves.'
                          : 'No singleplayer worlds found in saves folder.'}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: RESOURCE PACKS & SHADERS */}
              {inspectorTab === 'packs' && (
                <div className="flex flex-col gap-4">
                  <div
                    className="ui-panel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ borderRadius: 'var(--ui-radius-control)' }}
                  >
                    <div>
                      <div className="text-sm font-semibold">
                        {translate(language, 'instances.tabs.packs')}
                      </div>
                      <p
                        className="text-xs mt-0.5"
                        style={{ color: 'var(--ui-text-secondary)' }}
                      >
                        {language === 'vi'
                          ? 'Tìm và cài đặt trực tiếp Resource Packs & Shaders từ Modrinth / CurseForge.'
                          : 'Browse and install Resource Packs & Shaders directly from Modrinth / CurseForge.'}
                      </p>
                    </div>
                    <TactileButton
                      variant="primary"
                      size="sm"
                      onClick={() => setActiveTab('content')}
                      icon={<Sparkles className="h-3.5 w-3.5" />}
                    >
                      {language === 'vi' ? 'Mở Trình duyệt Nội dung' : 'Open Content Browser'}
                    </TactileButton>
                  </div>

                  {resourceAndShaderItems.length > 0 ? (
                    <div className="flex flex-col gap-2">
                      {resourceAndShaderItems.map((pack) => (
                        <div
                          key={pack.file_name}
                          className="ui-panel px-3.5 py-2.5 flex items-center justify-between"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          <span className="text-xs font-semibold">
                            {pack.file_name}
                          </span>
                          <UiverseBadge tone="accent">
                            {formatBytes(pack.size_bytes)}
                          </UiverseBadge>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div
                      className="text-xs text-center py-6"
                      style={{ color: 'var(--ui-text-muted)' }}
                    >
                      {language === 'vi'
                        ? 'Thư mục resourcepacks/ và shaderpacks/ sẽ hiển thị tại đây khi bạn cài gói.'
                        : 'Installed resourcepacks/ and shaderpacks/ archives will appear here.'}
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 4: SCREENSHOTS GALLERY */}
              {inspectorTab === 'screenshots' && (
                <div className="flex flex-col gap-3">
                  {screenshots.length > 0 ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                      {screenshots.map((shot) => (
                        <button
                          key={shot.file_path}
                          type="button"
                          onClick={() => setPreviewShot(shot)}
                          className="ui-panel p-2 flex flex-col gap-2 text-left transition-transform hover:scale-[1.02]"
                          style={{ borderRadius: 'var(--ui-radius-control)' }}
                        >
                          {shot.data_url ? (
                            <img
                              src={shot.data_url}
                              alt={shot.file_name}
                              className="h-28 w-full object-cover"
                              style={{ borderRadius: 'var(--ui-radius-control)' }}
                            />
                          ) : (
                            <div
                              className="h-28 w-full flex items-center justify-center"
                              style={{
                                background: 'var(--ui-bg-surface)',
                                borderRadius: 'var(--ui-radius-control)',
                              }}
                            >
                              <ImageIcon
                                className="h-6 w-6"
                                style={{ color: 'var(--ui-text-muted)' }}
                              />
                            </div>
                          )}
                          <div className="text-[11px] font-mono-tech truncate">
                            {shot.file_name}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                      <Camera
                        className="h-9 w-9"
                        style={{ color: 'var(--ui-text-muted)' }}
                      />
                      <span
                        className="text-xs"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {language === 'vi'
                          ? 'Chưa có ảnh chụp màn hình nào trong .minecraft/screenshots (nhấn F2 khi chơi).'
                          : 'No screenshots yet in .minecraft/screenshots (press F2 in-game).'}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 5: SERVERS */}
              {inspectorTab === 'servers' && (
                <div className="flex flex-col gap-3">
                  <form
                    onSubmit={handleAddServer}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={newServerName}
                      onChange={(e) => setNewServerName(e.target.value)}
                      placeholder={
                        language === 'vi' ? 'Tên máy chủ...' : 'Server name...'
                      }
                      className="ui-input text-xs sm:col-span-4"
                    />
                    <input
                      type="text"
                      required
                      value={newServerAddress}
                      onChange={(e) => setNewServerAddress(e.target.value)}
                      placeholder="play.hypixel.net"
                      className="ui-input text-xs font-mono-tech sm:col-span-5"
                    />
                    <TactileButton
                      type="submit"
                      variant="primary"
                      size="md"
                      fullWidth
                      className="sm:col-span-3 text-xs"
                      icon={<Plus className="h-3.5 w-3.5" />}
                    >
                      {translate(language, 'instances.addServer')}
                    </TactileButton>
                  </form>

                  <div className="flex flex-col gap-2.5">
                    {servers.map((srv) => (
                      <div
                        key={srv.address}
                        className="ui-panel p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        style={{ borderRadius: 'var(--ui-radius-control)' }}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{
                                background: srv.online
                                  ? 'var(--ui-success)'
                                  : 'var(--ui-danger)',
                              }}
                            />
                            <span className="text-sm font-bold truncate">
                              {srv.name}
                            </span>
                            <UiverseBadge tone="neutral">
                              {srv.address}
                            </UiverseBadge>
                            {srv.latency_ms !== undefined &&
                              srv.latency_ms !== null && (
                                <UiverseBadge tone="accent">
                                  {srv.latency_ms} ms
                                </UiverseBadge>
                              )}
                            <UiverseBadge tone="secondary">
                              {srv.players_online}/{srv.players_max}
                            </UiverseBadge>
                          </div>
                          {srv.motd && (
                            <p
                              className="text-xs mt-1 truncate"
                              style={{ color: 'var(--ui-text-secondary)' }}
                            >
                              {srv.motd}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <TactileButton
                            variant="secondary"
                            size="sm"
                            loading={pingingAddr === srv.address}
                            onClick={() => handlePingServer(srv.address)}
                            icon={<RefreshCw className="h-3.5 w-3.5" />}
                          >
                            {translate(language, 'instances.pingServer')}
                          </TactileButton>
                          <TactileButton
                            variant="primary"
                            size="sm"
                            disabled={!activeAccount}
                            onClick={() =>
                              launchInstance(selectedInstance.id, {
                                mode: 'multiplayer',
                                identifier: srv.address,
                              })
                            }
                            icon={<Gamepad2 className="h-3.5 w-3.5" />}
                          >
                            {translate(language, 'instances.quickPlayServer')}
                          </TactileButton>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-16 text-center text-sm">
              {translate(language, 'dashboard.noInstanceSelected')}
            </div>
          )}
        </UiverseCard>
      </div>

      {/* Create Instance Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(6px)' }}
        >
          <UiverseCard
            elevated
            prismatic
            padding="lg"
            className="w-full max-w-xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold">
                {translate(language, 'instances.createNew')}
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 opacity-70 hover:opacity-100"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">
                  {translate(language, 'instances.instanceName')}
                </span>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="My Survival 1.21.4"
                  className="ui-input text-sm"
                />
              </label>

              {/* MC Version Category & Select */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">
                    {translate(language, 'instances.mcVersion')}
                  </span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'release', label: 'Release' },
                        { id: 'snapshot', label: 'Snapshot' },
                        { id: 'old', label: 'Old' },
                      ] as const
                    ).map((grp) => (
                      <TactileButton
                        key={grp.id}
                        variant={versionGroup === grp.id ? 'primary' : 'secondary'}
                        size="sm"
                        onClick={() => setVersionGroup(grp.id)}
                      >
                        {grp.label}
                      </TactileButton>
                    ))}
                  </div>
                </div>
                <select
                  value={newMcVersion}
                  onChange={(e) => setNewMcVersion(e.target.value)}
                  className="ui-input text-xs font-mono-tech"
                >
                  {mcVersions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.id} ({v.version_type})
                    </option>
                  ))}
                </select>
              </div>

              {/* Mod Loader Selection */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold">
                  {translate(language, 'instances.modLoader')}
                </span>
                <div className="flex flex-wrap gap-2">
                  {LOADERS.map((ldr) => (
                    <TactileButton
                      key={ldr}
                      variant={newLoader === ldr ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => setNewLoader(ldr)}
                    >
                      {ldr}
                    </TactileButton>
                  ))}
                </div>
              </div>

              {newLoader !== 'Vanilla' && (
                <label className="flex flex-col gap-1 text-xs">
                  <span className="font-semibold">
                    {translate(language, 'instances.loaderVersion')}
                  </span>
                  <select
                    value={newLoaderVersion}
                    onChange={(e) => setNewLoaderVersion(e.target.value)}
                    className="ui-input text-xs font-mono-tech"
                  >
                    {loaderVersions.map((lv) => (
                      <option key={lv.version} value={lv.version}>
                        {lv.version} {lv.stable ? '(Stable)' : '(Beta)'}
                      </option>
                    ))}
                    {loaderVersions.length === 0 && (
                      <option value="">Latest Compatible</option>
                    )}
                  </select>
                </label>
              )}

              {/* RAM Slider */}
              <label className="flex flex-col gap-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold">
                    {translate(language, 'instances.ramMb')}
                  </span>
                  <span className="font-mono-tech font-bold">{newRamMb} MB</span>
                </div>
                <input
                  type="range"
                  min={1024}
                  max={16384}
                  step={512}
                  value={newRamMb}
                  onChange={(e) => setNewRamMb(Number(e.target.value))}
                  className="ui-slider"
                />
              </label>

              {/* JVM Optimizer Preset */}
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold">
                  {translate(language, 'instances.jvmPreset')}
                </span>
                <select
                  value={newJvmPreset}
                  onChange={(e) => setNewJvmPreset(e.target.value as JvmPreset)}
                  className="ui-input text-xs"
                >
                  {JVM_PRESETS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--ui-border-color)]">
                <TactileButton
                  variant="ghost"
                  size="md"
                  onClick={() => setCreateOpen(false)}
                >
                  {language === 'vi' ? 'Hủy' : 'Cancel'}
                </TactileButton>
                <TactileButton
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={creating}
                  icon={<Plus className="h-4 w-4" />}
                >
                  {translate(language, 'instances.create')}
                </TactileButton>
              </div>
            </form>
          </UiverseCard>
        </div>
      )}

      {/* Screenshot Lightbox Preview Modal */}
      {previewShot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0, 0, 0, 0.78)', backdropFilter: 'blur(6px)' }}
          onClick={() => setPreviewShot(null)}
        >
          <UiverseCard
            elevated
            padding="md"
            className="max-w-3xl w-full flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono-tech text-xs font-semibold truncate">
                {previewShot.file_name} ({formatBytes(previewShot.size_bytes)})
              </span>
              <button
                type="button"
                onClick={() => setPreviewShot(null)}
                className="p-1 opacity-75 hover:opacity-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewShot.data_url && (
              <img
                src={previewShot.data_url}
                alt={previewShot.file_name}
                className="max-h-[70vh] w-full object-contain"
                style={{ borderRadius: 'var(--ui-radius-control)' }}
              />
            )}
          </UiverseCard>
        </div>
      )}
    </div>
  );
};
