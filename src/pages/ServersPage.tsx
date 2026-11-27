import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Filter,
  Globe,
  Layers,
  Play,
  Plus,
  RefreshCw,
  Server,
  Shield,
  ShieldOff,
  Trash2,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type { ServerDirectoryEntry, ServerEntry } from '../types';
import {
  QuestSearchInput,
  TactileButton,
  UiverseBadge,
  UiverseCard,
  UiverseSelect,
} from '../components/common/UiverseComponents';
import { MinecraftText, stripMinecraftCodes } from '../components/common/MinecraftText';

export const CURATED_SERVERS: ServerDirectoryEntry[] = [
  {
    id: 'hypixel',
    name: 'Hypixel Network',
    address: 'mc.hypixel.net',
    descriptionVi: 'Máy chủ Minigames, BedWars, SkyBlock lớn nhất thế giới.',
    descriptionEn: 'World largest Minigames, BedWars, and SkyBlock network.',
    authMode: 'premium',
    gamemodes: ['BedWars', 'Skyblock', 'PvP'],
    versions: ['1.8.9', '1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
    featured: true,
  },
  {
    id: 'heromc',
    name: 'HeroMC Vietnam',
    address: 'play.heromc.net',
    descriptionVi: 'Cộng đồng Minecraft Việt Nam: Survival, SkyBlock, BedWars.',
    descriptionEn: 'Vietnamese Minecraft community: Survival, SkyBlock, BedWars.',
    authMode: 'cracked',
    gamemodes: ['SMP', 'Skyblock', 'BedWars'],
    versions: ['1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'VN',
    featured: true,
  },
  {
    id: 'pikanetwork',
    name: 'PikaNetwork',
    address: 'play.pika-network.net',
    descriptionVi: 'Hỗ trợ cả Offline & Online: BedWars, SkyBlock, Practice PvP.',
    descriptionEn: 'Cracked & Premium friendly: BedWars, SkyBlock, Practice PvP.',
    authMode: 'cracked',
    gamemodes: ['BedWars', 'Skyblock', 'PvP'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
    featured: true,
  },
  {
    id: 'heomc',
    name: 'HeoMC Vietnam',
    address: 'heomc.net',
    descriptionVi: 'Máy chủ Việt Nam đa chế độ BoxPvP, SkyBlock, Sinh tồn hỗ trợ đa phiên bản.',
    descriptionEn: 'Vietnamese multi-version BoxPvP, SkyBlock & Survival server.',
    authMode: 'cracked',
    gamemodes: ['PvP', 'Skyblock', 'SMP'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'VN',
    featured: true,
  },
  {
    id: 'luckyvn',
    name: 'LuckyVN',
    address: 'luckyvn.com',
    descriptionVi: 'Máy chủ Việt Nam ping thấp: BedWars, Skyblock, SMP.',
    descriptionEn: 'Low-latency Vietnam server: BedWars, Skyblock, SMP.',
    authMode: 'cracked',
    gamemodes: ['BedWars', 'Skyblock', 'SMP'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'VN',
    featured: true,
  },
  {
    id: 'minevn',
    name: 'MineVN Network',
    address: 'play.minevn.net',
    descriptionVi: 'Máy chủ Việt Nam lâu đời: RPG, SkyBlock, Towny & Sinh tồn.',
    descriptionEn: 'Long-running Vietnam server: RPG, SkyBlock & Survival.',
    authMode: 'cracked',
    gamemodes: ['SMP', 'RPG', 'Skyblock'],
    versions: ['1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'VN',
  },
  {
    id: 'stellavn',
    name: 'StellaMC Vietnam',
    address: 'play.stellamc.vn',
    descriptionVi: 'Máy chủ Sinh tồn, SkyBlock, OneBlock & RPG Việt Nam.',
    descriptionEn: 'Vietnamese Survival, SkyBlock, OneBlock & RPG network.',
    authMode: 'cracked',
    gamemodes: ['SMP', 'Skyblock', 'RPG'],
    versions: ['1.16.5', '1.20.1', '1.21.1', '1.21.4'],
    region: 'VN',
  },
  {
    id: 'jartex',
    name: 'JartexNetwork',
    address: 'play.jartexnetwork.com',
    descriptionVi: 'Máy chủ Cracked đông người chơi với SkyBlock, Factions, BedWars.',
    descriptionEn: 'Popular Cracked network featuring SkyBlock, Factions & BedWars.',
    authMode: 'cracked',
    gamemodes: ['Skyblock', 'BedWars', 'RPG'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.1'],
    region: 'Global',
  },
  {
    id: 'blocksmc',
    name: 'BlocksMC',
    address: 'blocksmc.com',
    descriptionVi: 'Mạng Minigames & BedWars hỗ trợ tài khoản Offline.',
    descriptionEn: 'Cracked Minigames & BedWars server.',
    authMode: 'cracked',
    gamemodes: ['BedWars', 'PvP'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.1'],
    region: 'SEA',
  },
  {
    id: 'minemen',
    name: 'Minemen Club',
    address: 'na.minemen.club',
    descriptionVi: 'Máy chủ PvP Practice và Boxing hàng đầu.',
    descriptionEn: 'Competitive PvP Practice & Boxing network.',
    authMode: 'premium',
    gamemodes: ['PvP'],
    versions: ['1.8.9', '1.20.4'],
    region: 'Global',
  },
  {
    id: '2b2t',
    name: '2b2t Anarchy',
    address: '2b2t.org',
    descriptionVi: 'Máy chủ Anarchy lâu đời nhất Minecraft không luật lệ.',
    descriptionEn: 'The oldest anarchy server in Minecraft.',
    authMode: 'premium',
    gamemodes: ['Anarchy', 'SMP'],
    versions: ['1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
  },
  {
    id: 'wynncraft',
    name: 'Wynncraft MMORPG',
    address: 'play.wynncraft.com',
    descriptionVi: 'Thế giới nhập vai MMORPG quy mô lớn với nhiệm vụ, boss và bang hội.',
    descriptionEn: 'Massive Minecraft MMORPG with quests, bosses and dungeons.',
    authMode: 'premium',
    gamemodes: ['RPG', 'SMP'],
    versions: ['1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
  },
  {
    id: 'cubecraft',
    name: 'CubeCraft Games',
    address: 'play.cubecraft.net',
    descriptionVi: 'EggWars, SkyWars, Lucky Islands và Parkour cổ điển.',
    descriptionEn: 'Classic EggWars, SkyWars, Lucky Islands and Parkour.',
    authMode: 'premium',
    gamemodes: ['BedWars', 'PvP'],
    versions: ['1.19.4', '1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
  },
  {
    id: 'hoplite',
    name: 'Hoplite Battle Royale',
    address: 'play.hoplite.gg',
    descriptionVi: 'Chế độ Sinh tồn Battle Royale với vũ khí huyền thoại và chế tạo đặc biệt.',
    descriptionEn: 'Custom Battle Royale UHC with legendary gear and crafts.',
    authMode: 'premium',
    gamemodes: ['PvP', 'SMP'],
    versions: ['1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
  },
  {
    id: 'mccisland',
    name: 'MCC Island',
    address: 'play.mccisland.net',
    descriptionVi: 'Máy chủ chính thức của giải đấu MC Championship với nhiều minigame độc quyền.',
    descriptionEn: 'Official MC Championship public minigames network.',
    authMode: 'premium',
    gamemodes: ['PvP', 'BedWars'],
    versions: ['1.20.4', '1.21.1', '1.21.4'],
    region: 'Global',
  },
  {
    id: 'cobblemon-sea',
    name: 'Cobblemon SEA Hub',
    address: 'play.cobblemonsea.net',
    descriptionVi: 'Thế giới Modded Cobblemon khu vực Đông Nam Á.',
    descriptionEn: 'Southeast Asia Modded Cobblemon community server.',
    authMode: 'cracked',
    gamemodes: ['Modded', 'SMP', 'RPG'],
    versions: ['1.20.1', '1.21.1'],
    region: 'SEA',
  },
  {
    id: 'vincraft',
    name: 'VinhMC Network',
    address: 'vinhmc.net',
    descriptionVi: 'Máy chủ Việt Nam phong phú: Sinh tồn, Skyblock, Prison, Towny.',
    descriptionEn: 'Vietnamese Survival, Skyblock, Prison & Towny server.',
    authMode: 'cracked',
    gamemodes: ['SMP', 'Skyblock', 'RPG'],
    versions: ['1.16.5', '1.20.4', '1.21.1', '1.21.4'],
    region: 'VN',
  },
  {
    id: 'purpleprison',
    name: 'Purple Prison',
    address: 'purpleprison.net',
    descriptionVi: 'Máy chủ OP Prison & PvP lâu đời hàng đầu thế giới.',
    descriptionEn: 'Leading classic OP Prison and PvP server.',
    authMode: 'premium',
    gamemodes: ['RPG', 'PvP'],
    versions: ['1.8.9', '1.16.5', '1.20.4', '1.21.4'],
    region: 'Global',
  },
];

const GAMEMODES = ['All', 'SMP', 'Skyblock', 'BedWars', 'PvP', 'RPG', 'Modded', 'Anarchy'];
const REGIONS = ['All', 'VN', 'SEA', 'Global'] as const;
const VERSIONS = ['All', '1.21.4', '1.21.1', '1.20.4', '1.20.1', '1.19.4', '1.16.5', '1.8.9'];

interface AggregatedSavedServer extends ServerEntry {
  instanceIds: string[];
  instanceNames: string[];
}

export const ServersPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const selectInstance = useLauncherStore((s) => s.selectInstance);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);

  const activeAccount = useMemo(
    () => accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null,
    [accounts, activeAccountId],
  );
  const selectedInstance = useMemo(
    () => instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null,
    [instances, selectedInstanceId],
  );

  const [viewMode, setViewMode] = useState<'directory' | 'favorites'>('directory');
  const [searchQuery, setSearchQuery] = useState('');
  const [authFilter, setAuthFilter] = useState<'all' | 'cracked' | 'premium'>('all');
  const [gamemodeFilter, setGamemodeFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<(typeof REGIONS)[number]>('All');
  const [versionFilter, setVersionFilter] = useState<string>('All');
  const [sortBy, setSortBy] = useState<'featured' | 'ping' | 'players' | 'online'>('featured');
  const [savedScope, setSavedScope] = useState<'all' | 'current'>('all');

  const [liveStatusMap, setLiveStatusMap] = useState<Record<string, ServerEntry>>({});
  const [pingingAll, setPingingAll] = useState(false);

  const [allSavedServers, setAllSavedServers] = useState<AggregatedSavedServer[]>([]);
  const [instanceServers, setInstanceServers] = useState<ServerEntry[]>([]);
  const [customName, setCustomName] = useState('');
  const [customAddress, setCustomAddress] = useState('');
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadAllSavedServers = async () => {
    if (instances.length === 0) {
      setAllSavedServers([]);
      setInstanceServers([]);
      return;
    }

    const entries = await Promise.all(
      instances.map(async (inst) => {
        try {
          const list = await tauriClient.listInstanceServers(inst.id);
          return { inst, list };
        } catch {
          return { inst, list: [] as ServerEntry[] };
        }
      }),
    );

    const currentEntry = entries.find((e) => e.inst.id === selectedInstance?.id);
    setInstanceServers(currentEntry?.list ?? []);

    const byAddr = new Map<string, AggregatedSavedServer>();
    for (const { inst, list } of entries) {
      for (const srv of list) {
        const key = srv.address.trim().toLowerCase();
        const existing = byAddr.get(key);
        if (existing) {
          if (!existing.instanceIds.includes(inst.id)) {
            existing.instanceIds.push(inst.id);
            existing.instanceNames.push(inst.name);
          }
        } else {
          byAddr.set(key, {
            ...srv,
            instanceIds: [inst.id],
            instanceNames: [inst.name],
          });
        }
      }
    }
    setAllSavedServers(Array.from(byAddr.values()));
  };

  useEffect(() => {
    loadAllSavedServers().catch(() => {});
  }, [instances, selectedInstance?.id]);

  const handleBatchPing = async (addresses: string[]) => {
    if (addresses.length === 0) return;
    setPingingAll(true);
    try {
      const results = await tauriClient.pingServersBatch(addresses);
      setLiveStatusMap((prev) => {
        const next = { ...prev };
        for (const r of results) {
          next[r.address.toLowerCase()] = r;
        }
        return next;
      });
    } finally {
      setPingingAll(false);
    }
  };

  useEffect(() => {
    handleBatchPing(CURATED_SERVERS.map((s) => s.address)).catch(() => {});
  }, []);

  const filteredDirectory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = CURATED_SERVERS.filter((srv) => {
      if (authFilter !== 'all' && srv.authMode !== authFilter) return false;
      if (gamemodeFilter !== 'All' && !srv.gamemodes.includes(gamemodeFilter)) return false;
      if (regionFilter !== 'All' && srv.region !== regionFilter) return false;
      if (versionFilter !== 'All' && !srv.versions.includes(versionFilter)) return false;
      if (
        q &&
        !srv.name.toLowerCase().includes(q) &&
        !srv.address.toLowerCase().includes(q) &&
        !srv.gamemodes.some((g) => g.toLowerCase().includes(q))
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const stA = liveStatusMap[a.address.toLowerCase()];
      const stB = liveStatusMap[b.address.toLowerCase()];
      if (sortBy === 'ping') {
        const pA = stA?.online && stA.latency_ms ? stA.latency_ms : 99999;
        const pB = stB?.online && stB.latency_ms ? stB.latency_ms : 99999;
        return pA - pB;
      }
      if (sortBy === 'players') {
        return (stB?.players_online ?? 0) - (stA?.players_online ?? 0);
      }
      if (sortBy === 'online') {
        return Number(Boolean(stB?.online)) - Number(Boolean(stA?.online));
      }
      return Number(Boolean(b.featured)) - Number(Boolean(a.featured));
    });
  }, [searchQuery, authFilter, gamemodeFilter, regionFilter, versionFilter, sortBy, liveStatusMap]);

  const displayedSavedServers = useMemo(() => {
    if (savedScope === 'current' && selectedInstance) {
      return allSavedServers.filter((s) => s.instanceIds.includes(selectedInstance.id));
    }
    return allSavedServers;
  }, [allSavedServers, savedScope, selectedInstance]);

  const handleAddServerToInstance = async (name: string, address: string) => {
    if (!selectedInstance) return;
    const cleanAddr = address.trim();
    if (!cleanAddr) return;
    const live = liveStatusMap[cleanAddr.toLowerCase()];
    const entry: ServerEntry = live
      ? { ...live, name: name.trim() || cleanAddr }
      : {
          name: name.trim() || cleanAddr,
          address: cleanAddr,
          online: false,
          players_online: 0,
          players_max: 0,
        };
    const merged = [
      entry,
      ...instanceServers.filter((s) => s.address.toLowerCase() !== cleanAddr.toLowerCase()),
    ];
    await tauriClient.saveInstanceServers(selectedInstance.id, merged);
    await loadAllSavedServers();
    setFeedback(
      language === 'vi'
        ? `Đã thêm "${entry.name}" vào "${selectedInstance.name}" & đồng bộ .minecraft/servers.dat`
        : `Added "${entry.name}" to "${selectedInstance.name}" & synced .minecraft/servers.dat`,
    );
  };

  const handleRemoveInstanceServer = async (address: string) => {
    if (!selectedInstance) return;
    const next = instanceServers.filter(
      (s) => s.address.toLowerCase() !== address.toLowerCase(),
    );
    await tauriClient.saveInstanceServers(selectedInstance.id, next);
    await loadAllSavedServers();
  };

  const handleCopyIp = (address: string) => {
    navigator.clipboard?.writeText(address).catch(() => {});
    setCopiedAddr(address);
    setTimeout(() => setCopiedAddr(null), 1500);
  };

  const handleQuickJoin = async (address: string) => {
    if (!selectedInstance) return;
    await launchInstance(selectedInstance.id, {
      mode: 'multiplayer',
      identifier: address,
    });
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-xl font-bold"
            style={{ fontFamily: 'var(--ui-font-display)', color: 'var(--ui-text-primary)' }}
          >
            {language === 'vi' ? 'Danh bạ Máy chủ & Bộ lọc' : 'Server Browser & Filters'}
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--ui-text-secondary)' }}>
            {language === 'vi'
              ? 'Hiển thị toàn bộ máy chủ ở mọi phiên bản, lọc Offline/Online, ping đa luồng và đồng bộ vào .minecraft/servers.dat'
              : 'Browse all servers across every version, filter Offline/Online, batch ping, and sync to .minecraft/servers.dat'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {instances.length > 0 && (
            <UiverseSelect
              ariaLabel="Target Instance"
              value={selectedInstance?.id ?? ''}
              onChange={(val) => selectInstance(val)}
              options={instances.map((inst) => ({
                value: inst.id,
                label: `${inst.name} (${inst.mc_version})`,
              }))}
              className="w-full sm:w-auto sm:min-w-[190px]"
            />
          )}
          <TactileButton
            variant={viewMode === 'directory' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Globe className="h-3.5 w-3.5" />}
            onClick={() => setViewMode('directory')}
          >
            {language === 'vi'
              ? `Danh bạ Server (${CURATED_SERVERS.length})`
              : `Directory (${CURATED_SERVERS.length})`}
          </TactileButton>
          <TactileButton
            variant={viewMode === 'favorites' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Server className="h-3.5 w-3.5" />}
            onClick={() => setViewMode('favorites')}
          >
            {language === 'vi'
              ? `Đã lưu (${allSavedServers.length})`
              : `Saved (${allSavedServers.length})`}
          </TactileButton>
          <TactileButton
            variant="secondary"
            size="sm"
            loading={pingingAll}
            icon={<RefreshCw className="h-3.5 w-3.5" />}
            onClick={() =>
              handleBatchPing(
                viewMode === 'directory'
                  ? CURATED_SERVERS.map((s) => s.address)
                  : displayedSavedServers.map((s) => s.address),
              )
            }
          >
            {language === 'vi' ? 'Ping Tất cả' : 'Ping All'}
          </TactileButton>
        </div>
      </div>

      {feedback && (
        <div
          className="ui-card flex items-center justify-between px-4 py-2.5 text-xs font-medium"
          style={{ borderColor: 'var(--ui-accent)', color: 'var(--ui-accent)' }}
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="opacity-70 hover:opacity-100">
            ×
          </button>
        </div>
      )}

      {viewMode === 'directory' ? (
        <>
          {/* Multi-Filter Bar */}
          <UiverseCard className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-full sm:flex-1 sm:min-w-[220px]">
                <QuestSearchInput
                  value={searchQuery}
                  onChange={setSearchQuery}
                  placeholder={
                    language === 'vi'
                      ? 'Tìm tên server, IP hoặc thể loại...'
                      : 'Search server name, IP or gamemode...'
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <Filter className="h-4 w-4 shrink-0" style={{ color: 'var(--ui-text-muted)' }} />

                <UiverseSelect
                  ariaLabel="Auth Filter"
                  value={authFilter}
                  onChange={(val) => setAuthFilter(val as 'all' | 'cracked' | 'premium')}
                  options={[
                    { value: 'all', label: language === 'vi' ? 'Tất cả Tài khoản' : 'All Auth Modes' },
                    { value: 'cracked', label: language === 'vi' ? 'Hỗ trợ Offline (Cracked)' : 'Offline / Cracked' },
                    { value: 'premium', label: language === 'vi' ? 'Chỉ Online (Bản quyền)' : 'Online (Premium)' },
                  ]}
                  className="flex-1 sm:flex-none min-w-[140px]"
                />

                <UiverseSelect
                  ariaLabel="Region Filter"
                  value={regionFilter}
                  onChange={(val) => setRegionFilter(val as (typeof REGIONS)[number])}
                  options={REGIONS.map((r) => ({
                    value: r,
                    label: r === 'All' ? (language === 'vi' ? 'Mọi khu vực' : 'All Regions') : r,
                  }))}
                  className="flex-1 sm:flex-none min-w-[125px]"
                />

                <UiverseSelect
                  ariaLabel="Version Filter"
                  value={versionFilter}
                  onChange={setVersionFilter}
                  options={VERSIONS.map((v) => ({
                    value: v,
                    label: v === 'All' ? (language === 'vi' ? 'Mọi phiên bản' : 'All Versions') : v,
                  }))}
                  className="flex-1 sm:flex-none min-w-[130px]"
                />

                <UiverseSelect
                  ariaLabel="Sort Order"
                  value={sortBy}
                  onChange={(val) => setSortBy(val as typeof sortBy)}
                  options={[
                    { value: 'featured', label: language === 'vi' ? 'Nổi bật' : 'Featured' },
                    { value: 'ping', label: language === 'vi' ? 'Ping thấp nhất' : 'Lowest Ping' },
                    { value: 'players', label: language === 'vi' ? 'Đông người chơi' : 'Most Players' },
                    { value: 'online', label: language === 'vi' ? 'Đang Online' : 'Online First' },
                  ]}
                  className="flex-1 sm:flex-none min-w-[135px]"
                />
              </div>
            </div>

            {/* Gamemode chips + Active account quick hint */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {GAMEMODES.map((gm) => (
                  <button
                    key={gm}
                    type="button"
                    onClick={() => setGamemodeFilter(gm)}
                    className={
                      gamemodeFilter === gm
                        ? 'ui-btn-primary px-2.5 py-1 text-xs'
                        : 'ui-btn-secondary px-2.5 py-1 text-xs'
                    }
                  >
                    {gm === 'All' ? (language === 'vi' ? 'Tất cả' : 'All') : gm}
                  </button>
                ))}
              </div>

              {activeAccount?.account_type === 'Offline' && authFilter !== 'cracked' && (
                <button
                  type="button"
                  onClick={() => setAuthFilter('cracked')}
                  className="text-xs underline"
                  style={{ color: 'var(--ui-accent-secondary)' }}
                >
                  {language === 'vi'
                    ? 'Đang dùng tài khoản Offline — Lọc server cho phép Offline?'
                    : 'Using Offline account — Filter Cracked servers?'}
                </button>
              )}
            </div>
          </UiverseCard>

          {/* Directory List */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {filteredDirectory.map((srv) => {
              const live = liveStatusMap[srv.address.toLowerCase()];
              const isOnline = live?.online ?? false;
              const isIncompatibleWithOffline =
                activeAccount?.account_type === 'Offline' && srv.authMode === 'premium';

              return (
                <UiverseCard key={srv.id} interactive className="flex flex-col justify-between gap-3 min-w-0">
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div
                        className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden"
                        style={{
                          background: 'var(--ui-bg-elevated)',
                          borderRadius: 'var(--ui-radius-control)',
                          border: '1px solid var(--ui-border-color)',
                        }}
                      >
                        {live?.favicon_base64 ? (
                          <img
                            src={live.favicon_base64}
                            alt={srv.name}
                            className="h-full w-full object-cover pixelated"
                          />
                        ) : (
                          <Server className="h-5 w-5" style={{ color: 'var(--ui-accent)' }} />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-sm truncate" style={{ color: 'var(--ui-text-primary)' }}>
                            {srv.name}
                          </span>
                          <UiverseBadge tone={srv.authMode === 'cracked' ? 'success' : 'secondary'}>
                            {srv.authMode === 'cracked' ? (
                              <span className="flex items-center gap-1">
                                <ShieldOff className="h-3 w-3" /> Offline OK
                              </span>
                            ) : (
                              <span className="flex items-center gap-1">
                                <Shield className="h-3 w-3" /> Premium
                              </span>
                            )}
                          </UiverseBadge>
                          <UiverseBadge tone="neutral">{srv.region}</UiverseBadge>
                        </div>

                        <div className="font-mono-tech text-xs mt-0.5 truncate" style={{ color: 'var(--ui-accent)' }}>
                          {srv.address}
                        </div>

                        <div className="mt-1.5">
                          {live?.motd && isOnline ? (
                            <MinecraftText text={live.motd} plate />
                          ) : (
                            <p className="text-xs line-clamp-2" style={{ color: 'var(--ui-text-secondary)' }}>
                              {language === 'vi' ? srv.descriptionVi : srv.descriptionEn}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Ping & Players */}
                    <div className="flex flex-col items-end shrink-0 gap-1">
                      <UiverseBadge tone={isOnline ? 'success' : 'danger'}>
                        {isOnline ? (
                          <span className="flex items-center gap-1">
                            <Wifi className="h-3 w-3" /> {live?.latency_ms ?? '--'} ms
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <WifiOff className="h-3 w-3" /> Offline
                          </span>
                        )}
                      </UiverseBadge>
                      {isOnline && (
                        <span
                          className="font-mono-tech flex items-center gap-1 text-[11px]"
                          style={{ color: 'var(--ui-text-muted)' }}
                        >
                          <Users className="h-3 w-3" />
                          {live?.players_online}/{live?.players_max}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Tags & Actions */}
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t"
                    style={{ borderColor: 'var(--ui-border-color)' }}
                  >
                    <div className="flex flex-wrap items-center gap-1 min-w-0 flex-1">
                      {srv.gamemodes.map((g) => (
                        <span
                          key={g}
                          className="px-1.5 py-0.5 text-[10px] font-medium"
                          style={{
                            background: 'var(--ui-bg-elevated)',
                            color: 'var(--ui-text-secondary)',
                            borderRadius: 'var(--ui-radius-control)',
                          }}
                        >
                          {g}
                        </span>
                      ))}
                      <span
                        className="font-mono-tech px-1.5 py-0.5 text-[10px] truncate max-w-[200px]"
                        style={{ color: 'var(--ui-text-muted)' }}
                      >
                        {live?.version_name ? stripMinecraftCodes(live.version_name) : srv.versions.join(', ')}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <TactileButton
                        variant="ghost"
                        size="sm"
                        icon={copiedAddr === srv.address ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        onClick={() => handleCopyIp(srv.address)}
                      >
                        {copiedAddr === srv.address ? 'Copied' : 'IP'}
                      </TactileButton>
                      <TactileButton
                        variant="secondary"
                        size="sm"
                        icon={<Plus className="h-3.5 w-3.5" />}
                        disabled={!selectedInstance}
                        onClick={() => handleAddServerToInstance(srv.name, srv.address)}
                      >
                        {language === 'vi' ? 'Lưu' : 'Save'}
                      </TactileButton>
                      <TactileButton
                        variant="primary"
                        size="sm"
                        icon={<Play className="h-3.5 w-3.5" />}
                        disabled={!selectedInstance || isLaunching || isIncompatibleWithOffline}
                        title={
                          isIncompatibleWithOffline
                            ? language === 'vi'
                              ? 'Máy chủ yêu cầu tài khoản Microsoft bản quyền'
                              : 'Requires Microsoft Premium account'
                            : undefined
                        }
                        onClick={() => handleQuickJoin(srv.address)}
                      >
                        {language === 'vi' ? 'Vào ngay' : 'Join'}
                      </TactileButton>
                    </div>
                  </div>
                </UiverseCard>
              );
            })}
          </div>
        </>
      ) : (
        /* Saved Servers across All Instances + NBT Sync */
        <div className="flex flex-col gap-4">
          <UiverseCard className="flex flex-wrap items-end gap-3">
            <div className="w-full sm:flex-1 sm:min-w-[180px]">
              <label htmlFor="custom-server-name" className="text-xs font-medium block mb-1" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi' ? 'Tên hiển thị' : 'Server Name'}
              </label>
              <input
                id="custom-server-name"
                name="serverName"
                className="ui-input w-full px-3 py-2 text-xs"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="My Survival Server"
              />
            </div>
            <div className="w-full sm:flex-1 sm:min-w-[220px]">
              <label htmlFor="custom-server-address" className="text-xs font-medium block mb-1" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi' ? 'Địa chỉ IP / Domain' : 'Server Address'}
              </label>
              <input
                id="custom-server-address"
                name="serverAddress"
                className="ui-input w-full px-3 py-2 text-xs"
                value={customAddress}
                onChange={(e) => setCustomAddress(e.target.value)}
                placeholder="play.example.com:25565"
              />
            </div>
            <TactileButton
              variant="primary"
              size="md"
              icon={<Plus className="h-4 w-4" />}
              disabled={!selectedInstance || !customAddress.trim()}
              onClick={async () => {
                await handleAddServerToInstance(customName || customAddress, customAddress);
                setCustomName('');
                setCustomAddress('');
              }}
            >
              {language === 'vi' ? 'Thêm & Đồng bộ NBT' : 'Add & Sync NBT'}
            </TactileButton>
          </UiverseCard>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <TactileButton
                variant={savedScope === 'all' ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => setSavedScope('all')}
              >
                {language === 'vi'
                  ? `Tất cả Máy chủ đã lưu (${allSavedServers.length})`
                  : `All Saved Servers (${allSavedServers.length})`}
              </TactileButton>
              {selectedInstance && (
                <TactileButton
                  variant={savedScope === 'current' ? 'primary' : 'secondary'}
                  size="sm"
                  onClick={() => setSavedScope('current')}
                >
                  {language === 'vi'
                    ? `Chỉ ${selectedInstance.name} (${instanceServers.length})`
                    : `${selectedInstance.name} Only (${instanceServers.length})`}
                </TactileButton>
              )}
            </div>
          </div>

          {displayedSavedServers.length === 0 ? (
            <UiverseCard className="text-center py-10 text-sm" style={{ color: 'var(--ui-text-muted)' }}>
              <Layers className="h-8 w-8 mx-auto mb-2 opacity-60" />
              {language === 'vi'
                ? 'Chưa có máy chủ nào được lưu. Hãy thêm từ Danh bạ hoặc nhập IP ở trên!'
                : 'No servers saved yet. Add from the Directory or enter an IP above!'}
            </UiverseCard>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {displayedSavedServers.map((srv) => {
                const live = liveStatusMap[srv.address.toLowerCase()] ?? srv;
                const inCurrent = selectedInstance
                  ? srv.instanceIds.includes(selectedInstance.id)
                  : false;

                return (
                  <UiverseCard key={srv.address} className="flex flex-col justify-between gap-3">
                    <div className="flex items-start justify-between gap-3 min-w-0">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <div
                          className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden"
                          style={{
                            background: 'var(--ui-bg-elevated)',
                            borderRadius: 'var(--ui-radius-control)',
                            border: '1px solid var(--ui-border-color)',
                          }}
                        >
                          {live.favicon_base64 ? (
                            <img
                              src={live.favicon_base64}
                              alt={srv.name}
                              className="h-full w-full object-cover pixelated"
                            />
                          ) : (
                            <Server className="h-5 w-5" style={{ color: 'var(--ui-accent)' }} />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="font-bold text-sm truncate">
                            <MinecraftText text={srv.name} />
                          </div>
                          <div className="font-mono-tech text-xs truncate" style={{ color: 'var(--ui-accent)' }}>
                            {srv.address}
                          </div>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            {srv.instanceNames.map((iname) => (
                              <UiverseBadge key={iname} tone="secondary" className="text-[10px]">
                                {iname}
                              </UiverseBadge>
                            ))}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 gap-1">
                        <UiverseBadge tone={live.online ? 'success' : 'danger'}>
                          {live.online ? `${live.latency_ms ?? '--'} ms` : 'Offline'}
                        </UiverseBadge>
                        {live.online && (
                          <span className="text-[10px] font-mono-tech" style={{ color: 'var(--ui-text-muted)' }}>
                            {live.players_online}/{live.players_max}
                          </span>
                        )}
                      </div>
                    </div>

                    {live.motd && (
                      <MinecraftText text={live.motd} plate />
                    )}

                    <div className="flex items-center justify-end gap-1.5 shrink-0 pt-2 border-t border-[var(--ui-border-color)]">
                      {selectedInstance && !inCurrent && (
                        <TactileButton
                          variant="secondary"
                          size="sm"
                          icon={<Plus className="h-3.5 w-3.5" />}
                          onClick={() => handleAddServerToInstance(srv.name, srv.address)}
                        >
                          {language === 'vi' ? `Thêm vào ${selectedInstance.name}` : 'Sync Here'}
                        </TactileButton>
                      )}
                      <TactileButton
                        variant="primary"
                        size="sm"
                        icon={<Play className="h-3.5 w-3.5" />}
                        disabled={!selectedInstance || isLaunching}
                        onClick={() => handleQuickJoin(srv.address)}
                      >
                        {language === 'vi' ? 'Chơi' : 'Join'}
                      </TactileButton>
                      {inCurrent && (
                        <TactileButton
                          variant="danger"
                          size="sm"
                          icon={<Trash2 className="h-3.5 w-3.5" />}
                          onClick={() => handleRemoveInstanceServer(srv.address)}
                        />
                      )}
                    </div>
                  </UiverseCard>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
