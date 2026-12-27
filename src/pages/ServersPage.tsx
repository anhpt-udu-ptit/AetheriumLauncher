import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Info,
  Loader2,
  Plus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { AetheriumIcon } from '../components/common/AetheriumIcon';
import { tauriClient } from '../services/tauriClient';
import { useLauncherStore } from '../store/useLauncherStore';
import type {
  GlobalServerItem,
  ServerDirectoryEntry,
  ServerEntry,
} from '../types';
import {
  TactileButton,
  UiverseSelect,
} from '../components/common/UiverseComponents';
import { MinecraftText, stripMinecraftCodes } from '../components/common/MinecraftText';

// Kept exported for InstancesPage.tsx compatibility
export const CURATED_SERVERS: ServerDirectoryEntry[] = [
  {
    id: 'hypixel',
    name: 'Hypixel Network',
    address: 'mc.hypixel.net',
    descriptionVi: 'Máy chủ Minigames, BedWars, SkyBlock lớn nhất thế giới.',
    descriptionEn: 'World largest Minigames, BedWars, and SkyBlock network.',
    authMode: 'premium',
    gamemodes: ['BedWars', 'Skyblock', 'PvP'],
    versions: ['1.8.9', '1.20.4', '1.21.4'],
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
    versions: ['1.16.5', '1.20.4', '1.21.4'],
    region: 'VN',
    featured: true,
  },
  {
    id: 'pikanetwork',
    name: 'PikaNetwork',
    address: 'play.pika-network.net',
    descriptionVi: 'BedWars, SkyBlock, Practice PvP.',
    descriptionEn: 'BedWars, SkyBlock, Practice PvP.',
    authMode: 'cracked',
    gamemodes: ['BedWars', 'Skyblock', 'PvP'],
    versions: ['1.8.9', '1.20.4', '1.21.4'],
    region: 'Global',
    featured: true,
  },
  {
    id: 'heomc',
    name: 'HeoMC Vietnam',
    address: 'heomc.net',
    descriptionVi: 'BoxPvP, SkyBlock, Sinh tồn.',
    descriptionEn: 'BoxPvP, SkyBlock & Survival.',
    authMode: 'cracked',
    gamemodes: ['PvP', 'Skyblock', 'SMP'],
    versions: ['1.8.9', '1.20.4', '1.21.4'],
    region: 'VN',
    featured: true,
  },
  {
    id: 'luckyvn',
    name: 'LuckyVN',
    address: 'luckyvn.com',
    descriptionVi: 'BedWars, Skyblock, SMP.',
    descriptionEn: 'BedWars, Skyblock, SMP.',
    authMode: 'cracked',
    gamemodes: ['BedWars', 'Skyblock', 'SMP'],
    versions: ['1.8.9', '1.20.4', '1.21.4'],
    region: 'VN',
    featured: true,
  },
];

const ServerArtworkCard: React.FC<{
  server: GlobalServerItem;
  live?: ServerEntry;
  copied: boolean;
  canJoin: boolean;
  onCopy: () => void;
  onSave: () => void;
  onJoin: () => void;
  onOpenDetail: () => void;
}> = ({
  server,
  live,
  copied,
  canJoin,
  onCopy,
  onSave,
  onJoin,
  onOpenDetail,
}) => {
  const [bgFailed, setBgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const logoSrc = live?.favicon_base64 || (!logoFailed ? server.logo_url : null);
  const primaryCol = server.primary_color || '#1E293B';
  const secondaryCol = server.secondary_color || '#0B0C10';
  const playerCount = live?.online
    ? live.players_online
    : server.players_online ?? null;
  const maxPlayers = live?.online && live.players_max > 0
    ? live.players_max
    : server.players_max ?? null;

  return (
    <div className="group flex flex-col gap-2.5 min-w-0">
      {/* Real Official Server Banner Artwork (16:9) */}
      <div
        role="button"
        tabIndex={0}
        onClick={onOpenDetail}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail();
          }
        }}
        className="relative aspect-[16/9] w-full overflow-hidden rounded-xl cursor-pointer transition-all group-hover:ring-1 group-hover:ring-white/20"
        style={{
          background: `linear-gradient(135deg, ${primaryCol}35 0%, ${secondaryCol} 100%)`,
          border: '1px solid var(--ui-border-color)',
          boxShadow: 'var(--ui-shadow-card)',
        }}
      >
        {server.background_url && !bgFailed ? (
          <img
            src={server.background_url}
            alt={server.name}
            loading="lazy"
            onError={() => setBgFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : server.logo_url && !logoFailed ? (
          <>
            <img
              src={server.logo_url}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover opacity-35 blur-2xl scale-150"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <img
                src={server.logo_url}
                alt={server.name}
                loading="lazy"
                onError={() => setLogoFailed(true)}
                className="h-16 w-16 object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)] transition-transform duration-300 group-hover:scale-110"
              />
            </div>
          </>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            <AetheriumIcon name="servers" className="h-10 w-10" />
          </div>
        )}

        {/* Minimal Ping Pill (top-right, only when online) */}
        {live?.online && typeof live.latency_ms === 'number' && (
          <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-black/60 backdrop-blur-md px-2 py-0.5 font-mono-tech text-[10px] font-semibold text-emerald-300">
            <Wifi className="h-3 w-3" />
            {live.latency_ms}ms
          </span>
        )}
      </div>

      {/* Clean Borderless Footer (Lunar-Style) */}
      <div className="flex items-center justify-between gap-2.5 px-0.5 min-w-0">
        <button
          type="button"
          onClick={onOpenDetail}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
        >
          <div
            className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg"
            style={{ background: 'var(--ui-bg-elevated)' }}
          >
            {logoSrc ? (
              <img
                src={logoSrc}
                alt={server.name}
                onError={() => setLogoFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <AetheriumIcon name="servers" className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div
              className="text-[13px] font-bold truncate"
              style={{ color: 'var(--ui-text-primary)' }}
            >
              {server.name}
            </div>
            <div
              className="text-[11px] truncate flex items-center gap-1"
              style={{ color: 'var(--ui-text-secondary)' }}
            >
              {playerCount !== null ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                  <span className="font-mono-tech font-medium" style={{ color: 'var(--ui-text-primary)' }}>
                    {maxPlayers && maxPlayers > 0
                      ? `${playerCount.toLocaleString()} / ${maxPlayers.toLocaleString()}`
                      : `${playerCount.toLocaleString()} online`}
                  </span>
                </>
              ) : live && !live.online ? (
                <>
                  <span className="h-1.5 w-1.5 rounded-full bg-rose-400/80 shrink-0" />
                  <span>Offline</span>
                </>
              ) : (
                <span className="font-mono-tech">{server.address}</span>
              )}
            </div>
          </div>
        </button>

        {/* Minimal Icon Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCopy}
            title="Copy IP"
            aria-label={`Copy ${server.address}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{ color: copied ? 'var(--ui-success)' : 'var(--ui-text-muted)' }}
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <AetheriumIcon name="copy" className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onSave}
            title="Save"
            aria-label={`Save ${server.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:bg-[var(--ui-bg-hover)]"
            style={{ color: 'var(--ui-text-muted)' }}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onJoin}
            disabled={!canJoin}
            title="Join"
            aria-label={`Join ${server.name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg transition-colors hover:brightness-110 disabled:opacity-40"
            style={{
              background: 'var(--ui-install-bg)',
              color: 'var(--ui-install-text)',
            }}
          >
            <AetheriumIcon name="play" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const ServersPage: React.FC = () => {
  const language = useLauncherStore((s) => s.language);
  const instances = useLauncherStore((s) => s.instances);
  const selectedInstanceId = useLauncherStore((s) => s.selectedInstanceId);
  const launchInstance = useLauncherStore((s) => s.launchInstance);
  const isLaunching = useLauncherStore((s) => s.isLaunching);
  const accounts = useLauncherStore((s) => s.accounts);
  const activeAccountId = useLauncherStore((s) => s.activeAccountId);

  const selectedInstance =
    instances.find((i) => i.id === selectedInstanceId) ?? instances[0] ?? null;
  const activeAccount =
    accounts.find((a) => a.id === activeAccountId) ?? accounts[0] ?? null;

  const [viewMode, setViewMode] = useState<'global' | 'saved'>('global');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [region, setRegion] = useState('ALL');
  const [gamemode, setGamemode] = useState('ALL');
  const [sort, setSort] = useState<'popular' | 'players' | 'name'>('popular');
  const [onlyOnline, setOnlyOnline] = useState(false);
  const [onlyCrossplay, setOnlyCrossplay] = useState(false);
  const [page, setPage] = useState(0);

  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [regions, setRegions] = useState<string[]>([]);
  const [gamemodes, setGamemodes] = useState<string[]>([]);
  const [servers, setServers] = useState<GlobalServerItem[]>([]);
  const [liveMap, setLiveMap] = useState<Record<string, ServerEntry>>({});
  const [pinging, setPinging] = useState(false);

  const [savedServers, setSavedServers] = useState<ServerEntry[]>([]);
  const [newName, setNewName] = useState('');
  const [newAddr, setNewAddr] = useState('');

  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);
  const [detailServer, setDetailServer] = useState<GlobalServerItem | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const PAGE_SIZE = 24;
  const PING_CHUNK_SIZE = 8;

  const pingAddressesInChunks = async (
    addrs: string[],
    forceRefresh: boolean,
    isActive: () => boolean,
  ) => {
    for (let i = 0; i < addrs.length; i += PING_CHUNK_SIZE) {
      if (!isActive()) return;
      const chunk = addrs.slice(i, i + PING_CHUNK_SIZE);
      try {
        const results = await tauriClient.pingServersBatch(chunk, forceRefresh);
        if (!isActive()) return;
        setLiveMap((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.address.toLowerCase()] = r;
          return next;
        });
      } catch {
        // ignore individual chunk failures
      }
    }
  };

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2500);
  };

  useEffect(() => {
    if (!detailServer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailServer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailServer]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(query);
      setPage(0);
    }, 250);
    return () => clearTimeout(t);
  }, [query]);

  // Load global catalog page
  useEffect(() => {
    if (viewMode !== 'global') return;
    let active = true;
    setLoading(true);
    tauriClient
      .searchGlobalServers({
        query: debouncedQuery,
        region,
        gamemode,
        sort,
        onlyCrossplay,
        page,
        pageSize: PAGE_SIZE,
      })
      .then((res) => {
        if (!active) return;
        setTotal(res.total);
        setServers(res.servers);
        if (res.available_regions.length > 0) setRegions(res.available_regions);
        if (res.available_gamemodes.length > 0) setGamemodes(res.available_gamemodes);

        // Background chunked ping so top visible cards show live player counts first
        if (tauriClient.isTauriRuntime() && res.servers.length > 0) {
          const addrs = res.servers.map((s) => s.address);
          void pingAddressesInChunks(addrs, false, () => active);
        }
      })
      .catch(() => {
        if (active) setServers([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [viewMode, debouncedQuery, region, gamemode, sort, onlyCrossplay, page]);

  // Load saved servers for selected instance (and auto-ping on Saved tab)
  useEffect(() => {
    if (!selectedInstance) {
      setSavedServers([]);
      return;
    }
    let active = true;
    tauriClient
      .listInstanceServers(selectedInstance.id)
      .then((list) => {
        if (!active) return;
        setSavedServers(list);
        if (viewMode === 'saved' && tauriClient.isTauriRuntime() && list.length > 0) {
          tauriClient
            .pingServersBatch(list.map((s) => s.address))
            .then((results) => {
              if (!active) return;
              setLiveMap((prev) => {
                const next = { ...prev };
                for (const r of results) next[r.address.toLowerCase()] = r;
                return next;
              });
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (active) setSavedServers([]);
      });
    return () => {
      active = false;
    };
  }, [selectedInstance?.id, viewMode]);

  const handleCopyIp = (addr: string) => {
    navigator.clipboard?.writeText(addr).catch(() => {});
    setCopiedAddr(addr);
    setTimeout(() => setCopiedAddr((c) => (c === addr ? null : c)), 1600);
  };

  const handleSaveServer = async (name: string, address: string) => {
    if (!selectedInstance) return;
    const exists = savedServers.some(
      (s) => s.address.toLowerCase() === address.toLowerCase(),
    );
    if (exists) {
      flash(language === 'vi' ? 'Đã có trong danh sách' : 'Already saved');
      return;
    }
    const next: ServerEntry[] = [
      ...savedServers,
      { name, address, online: false, players_online: 0, players_max: 0 },
    ];
    await tauriClient.saveInstanceServers(selectedInstance.id, next);
    setSavedServers(next);
    flash(language === 'vi' ? `Đã lưu ${name}` : `Saved ${name}`);
  };

  const handleRemoveSaved = async (address: string) => {
    if (!selectedInstance) return;
    const next = savedServers.filter(
      (s) => s.address.toLowerCase() !== address.toLowerCase(),
    );
    await tauriClient.saveInstanceServers(selectedInstance.id, next);
    setSavedServers(next);
  };

  const handleAddCustomSaved = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstance || !newAddr.trim()) return;
    await handleSaveServer(newName.trim() || newAddr.trim(), newAddr.trim());
    setNewName('');
    setNewAddr('');
  };

  const handleJoin = (address: string) => {
    if (!selectedInstance || !activeAccount) return;
    launchInstance(selectedInstance.id, {
      mode: 'multiplayer',
      identifier: address,
    });
  };

  const handlePingVisible = async () => {
    const addrs =
      viewMode === 'global'
        ? servers.map((s) => s.address)
        : savedServers.map((s) => s.address);
    if (addrs.length === 0) return;
    setPinging(true);
    try {
      await pingAddressesInChunks(addrs, true, () => true);
    } finally {
      setPinging(false);
    }
  };

  const displayedServers = useMemo(() => {
    let list = servers.filter((srv) => {
      const live = liveMap[srv.address.toLowerCase()];
      if (onlyOnline) {
        // Keep unpinged servers visible until live check completes so toggle doesn't flash empty
        if (live && !live.online) return false;
      }
      return true;
    });
    if (onlyOnline) {
      list = [...list].sort((a, b) => {
        const aOnline = liveMap[a.address.toLowerCase()]?.online ? 1 : 0;
        const bOnline = liveMap[b.address.toLowerCase()]?.online ? 1 : 0;
        return bOnline - aOnline;
      });
    }
    if (sort === 'players') {
      list = [...list].sort((a, b) => {
        const liveA = liveMap[a.address.toLowerCase()];
        const liveB = liveMap[b.address.toLowerCase()];
        const countA = liveA?.online ? liveA.players_online : a.players_online ?? -1;
        const countB = liveB?.online ? liveB.players_online : b.players_online ?? -1;
        return countB - countA;
      });
    }
    return list;
  }, [servers, liveMap, onlyOnline, sort]);

  const hasActiveFilter =
    Boolean(query.trim()) ||
    region !== 'ALL' ||
    gamemode !== 'ALL' ||
    onlyOnline ||
    onlyCrossplay;

  const regionLabel = (code: string) => {
    const map: Record<string, string> = {
      VN: language === 'vi' ? 'VN • Việt Nam' : 'VN • Vietnam',
      AS: language === 'vi' ? 'AS • Châu Á' : 'AS • Asia',
      NA: language === 'vi' ? 'NA • Bắc Mỹ' : 'NA • North America',
      EU: language === 'vi' ? 'EU • Châu Âu' : 'EU • Europe',
      OC: language === 'vi' ? 'OC • Châu Đại Dương' : 'OC • Oceania',
      SA: language === 'vi' ? 'SA • Nam Mỹ' : 'SA • South America',
    };
    return map[code] ?? code;
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const canJoin = Boolean(selectedInstance && activeAccount && !isLaunching);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden">
      {/* Sleek Single Toolbar (Lunar-Style) */}
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <div
          className="inline-flex h-10 items-center rounded-xl p-1 gap-0.5"
          style={{
            background: 'var(--ui-bg-surface)',
            border: '1px solid var(--ui-border-color)',
          }}
        >
          <button
            type="button"
            onClick={() => setViewMode('global')}
            className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap"
            style={{
              background: viewMode === 'global' ? 'var(--ui-bg-hover)' : 'transparent',
              color: viewMode === 'global' ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
            }}
          >
            {language === 'vi' ? 'Toàn cầu' : 'Global'}
            {total > 0 ? ` (${total.toLocaleString()})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('saved')}
            className="inline-flex h-8 items-center rounded-lg px-3 text-xs font-semibold transition-all whitespace-nowrap"
            style={{
              background: viewMode === 'saved' ? 'var(--ui-bg-hover)' : 'transparent',
              color: viewMode === 'saved' ? 'var(--ui-text-primary)' : 'var(--ui-text-secondary)',
            }}
          >
            {language === 'vi' ? 'Đã lưu' : 'Saved'} ({savedServers.length})
          </button>
        </div>

        {viewMode === 'global' && (
          <>
            <div
              className="flex flex-1 min-w-[200px] items-center gap-2 rounded-xl px-3 h-10"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-color)',
              }}
            >
              <AetheriumIcon name="search" className="h-4 w-4" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  language === 'vi'
                    ? 'Tìm 1.500+ máy chủ toàn cầu...'
                    : 'Search 1,500+ global servers...'
                }
                className="w-full bg-transparent text-xs outline-none border-0"
                style={{ color: 'var(--ui-text-primary)' }}
              />
              {query && (
                <button type="button" onClick={() => setQuery('')} style={{ color: 'var(--ui-text-muted)' }}>
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <UiverseSelect
              ariaLabel="Region"
              size="md"
              value={region}
              onChange={(v) => {
                setRegion(v);
                setPage(0);
              }}
              options={[
                { value: 'ALL', label: language === 'vi' ? 'Mọi khu vực' : 'All Regions' },
                ...Array.from(new Set(['VN', 'AS', 'NA', 'EU', 'OC', 'SA', ...regions])).map(
                  (r) => ({ value: r, label: regionLabel(r) }),
                ),
              ]}
              className="w-36"
            />

            <UiverseSelect
              ariaLabel="Gamemode"
              size="md"
              value={gamemode}
              onChange={(v) => {
                setGamemode(v);
                setPage(0);
              }}
              options={[
                { value: 'ALL', label: language === 'vi' ? 'Mọi chế độ' : 'All Modes' },
                ...gamemodes.map((g) => ({ value: g, label: g })),
              ]}
              className="w-32"
            />

            <UiverseSelect
              ariaLabel="Sort"
              size="md"
              value={sort}
              onChange={(v) => {
                setSort(v as 'popular' | 'players' | 'name');
                setPage(0);
              }}
              options={[
                { value: 'popular', label: language === 'vi' ? 'Phổ biến' : 'Popular' },
                { value: 'players', label: language === 'vi' ? 'Đông nhất' : 'Players' },
                { value: 'name', label: language === 'vi' ? 'Tên A-Z' : 'Name A-Z' },
              ]}
              className="w-28"
            />
            <button
              type="button"
              onClick={() => setOnlyOnline((v) => !v)}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                background: onlyOnline ? 'var(--ui-install-bg)' : 'var(--ui-bg-surface)',
                border: `1px solid ${onlyOnline ? 'var(--ui-install-border)' : 'var(--ui-border-color)'}`,
                color: onlyOnline ? 'var(--ui-install-text)' : 'var(--ui-text-secondary)',
              }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full"
                style={{ background: onlyOnline ? 'var(--ui-success)' : 'var(--ui-text-muted)' }}
              />
              <span>Online</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setOnlyCrossplay((v) => !v);
                setPage(0);
              }}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors whitespace-nowrap"
              style={{
                background: onlyCrossplay ? 'var(--ui-accent-soft)' : 'var(--ui-bg-surface)',
                border: `1px solid ${onlyCrossplay ? 'var(--ui-accent)' : 'var(--ui-border-color)'}`,
                color: onlyCrossplay ? 'var(--ui-accent)' : 'var(--ui-text-secondary)',
              }}
            >
              <span>Crossplay</span>
            </button>

            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setDebouncedQuery('');
                  setRegion('ALL');
                  setGamemode('ALL');
                  setOnlyOnline(false);
                  setOnlyCrossplay(false);
                  setPage(0);
                }}
                className="inline-flex h-10 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors hover:bg-[var(--ui-bg-hover)] whitespace-nowrap"
                style={{ color: 'var(--ui-text-secondary)' }}
                title={language === 'vi' ? 'Đặt lại bộ lọc' : 'Clear filters'}
              >
                <X className="h-3.5 w-3.5" />
                <span>{language === 'vi' ? 'Xóa lọc' : 'Clear'}</span>
              </button>
            )}
          </>
        )}

        <TactileButton
          variant="secondary"
          size="md"
          loading={pinging}
          onClick={handlePingVisible}
          icon={<AetheriumIcon name="refresh" className="h-3.5 w-3.5" />}
        >
          Ping
        </TactileButton>
      </div>

      {toast && (
        <div
          className="w-fit rounded-lg px-3 py-1.5 text-xs font-medium"
          style={{
            background: 'rgba(16, 185, 129, 0.14)',
            color: '#6EE7B7',
          }}
        >
          {toast}
        </div>
      )}

      {/* GLOBAL 3-COLUMN REAL ARTWORK GRID */}
      {viewMode === 'global' ? (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto pr-1">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-20 text-sm" style={{ color: 'var(--ui-text-muted)' }}>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{language === 'vi' ? 'Đang tải danh sách máy chủ...' : 'Loading global servers...'}</span>
            </div>
          ) : displayedServers.length === 0 ? (
            <div
              className="rounded-2xl py-16 text-center text-sm"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-color)',
                color: 'var(--ui-text-muted)',
              }}
            >
              {language === 'vi' ? 'Không tìm thấy máy chủ phù hợp.' : 'No matching servers found.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-x-5 gap-y-6 p-1">
              {displayedServers.map((srv) => (
                <ServerArtworkCard
                  key={srv.id}
                  server={srv}
                  live={liveMap[srv.address.toLowerCase()]}
                  copied={copiedAddr === srv.address}
                  canJoin={canJoin}
                  onCopy={() => handleCopyIp(srv.address)}
                  onSave={() => handleSaveServer(srv.name, srv.address)}
                  onJoin={() => handleJoin(srv.address)}
                  onOpenDetail={() => setDetailServer(srv)}
                />
              ))}
            </div>
          )}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex shrink-0 items-center justify-center gap-3 pt-1">
              <TactileButton
                variant="secondary"
                size="sm"
                disabled={page === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                icon={<ChevronLeft className="h-4 w-4" />}
              >
                {language === 'vi' ? 'Trước' : 'Prev'}
              </TactileButton>
              <span className="font-mono-tech text-xs" style={{ color: 'var(--ui-text-secondary)' }}>
                {page + 1} / {totalPages}
              </span>
              <TactileButton
                variant="secondary"
                size="sm"
                disabled={page + 1 >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                rightIcon={<ChevronRight className="h-4 w-4" />}
              >
                {language === 'vi' ? 'Sau' : 'Next'}
              </TactileButton>
            </div>
          )}
        </>
      ) : (
        /* SAVED SERVERS */
        <div className="flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto pr-1">
          <form onSubmit={handleAddCustomSaved} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={language === 'vi' ? 'Tên hiển thị...' : 'Display name...'}
              className="ui-input text-xs sm:w-52"
            />
            <input
              type="text"
              value={newAddr}
              onChange={(e) => setNewAddr(e.target.value)}
              placeholder="play.example.com"
              className="ui-input text-xs flex-1 min-w-[200px]"
            />
            <TactileButton
              variant="play"
              size="sm"
              type="submit"
              disabled={!selectedInstance || !newAddr.trim()}
              icon={<Plus className="h-3.5 w-3.5" />}
            >
              {language === 'vi' ? 'Thêm' : 'Add'}
            </TactileButton>
          </form>

          {savedServers.length === 0 ? (
            <div
              className="rounded-2xl py-14 text-center text-xs"
              style={{
                background: 'var(--ui-bg-surface)',
                border: '1px solid var(--ui-border-color)',
                color: 'var(--ui-text-muted)',
              }}
            >
              {language === 'vi' ? 'Chưa lưu máy chủ nào cho hồ sơ này.' : 'No saved servers for this profile.'}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {savedServers.map((srv) => {
                const live = liveMap[srv.address.toLowerCase()];
                return (
                  <div
                    key={srv.address}
                    className="flex items-center justify-between gap-3 rounded-xl px-4 py-3"
                    style={{
                      background: 'var(--ui-bg-surface)',
                      border: '1px solid var(--ui-border-color)',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg overflow-hidden"
                        style={{ background: 'var(--ui-bg-elevated)' }}
                      >
                        {live?.favicon_base64 || srv.favicon_base64 ? (
                          <img
                            src={live?.favicon_base64 || srv.favicon_base64 || ''}
                            alt={srv.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <AetheriumIcon name="servers" className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate" style={{ color: 'var(--ui-text-primary)' }}>
                          {srv.name}
                        </div>
                        <div className="font-mono-tech text-[11px] truncate" style={{ color: 'var(--ui-text-muted)' }}>
                          {srv.address}
                          {live?.online ? ` • ${live.latency_ms ?? '--'}ms • ${live.players_online}/${live.players_max}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <TactileButton
                        variant="ghost"
                        size="sm"
                        icon={<AetheriumIcon name="trash" className="h-3.5 w-3.5" />}
                        onClick={() => handleRemoveSaved(srv.address)}
                      />
                      <TactileButton
                        variant="play"
                        size="sm"
                        disabled={!canJoin}
                        icon={<AetheriumIcon name="play" className="h-3.5 w-3.5" />}
                        onClick={() => handleJoin(srv.address)}
                      >
                        {language === 'vi' ? 'Vào' : 'Join'}
                      </TactileButton>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SERVER DETAIL MODAL */}
      {detailServer && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailServer(null);
          }}
        >
          <div
            className="w-full max-w-[540px] overflow-hidden rounded-2xl"
            style={{
              background: 'var(--ui-bg-surface)',
              border: '1px solid var(--ui-border-strong)',
              boxShadow: 'var(--ui-shadow-popover)',
            }}
          >
            <div className="relative h-44 w-full bg-slate-900">
              {detailServer.background_url && (
                <img
                  src={detailServer.background_url}
                  alt={detailServer.name}
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
              <button
                type="button"
                onClick={() => setDetailServer(null)}
                className="absolute top-3 right-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/80"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="absolute bottom-3 left-4 flex items-center gap-3">
                {detailServer.logo_url && (
                  <img
                    src={detailServer.logo_url}
                    alt={detailServer.name}
                    className="h-12 w-12 rounded-xl object-cover shadow-xl"
                  />
                )}
                <div>
                  <h2 className="font-display text-lg font-bold text-white leading-tight">
                    {detailServer.name}
                  </h2>
                  <div className="font-mono-tech text-xs text-emerald-300">
                    {detailServer.address}
                  </div>
                </div>
              </div>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <p className="text-sm leading-relaxed" style={{ color: 'var(--ui-text-secondary)' }}>
                {language === 'vi'
                  ? detailServer.description_vi || detailServer.description
                  : detailServer.description}
              </p>

              {liveMap[detailServer.address.toLowerCase()]?.motd && (
                <MinecraftText
                  text={liveMap[detailServer.address.toLowerCase()].motd || ''}
                  plate
                />
              )}

              <div className="flex flex-wrap gap-1.5 text-[11px]">
                {detailServer.gamemodes.map((gm) => (
                  <span
                    key={gm}
                    className="rounded-md px-2 py-0.5 font-medium"
                    style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-text-secondary)' }}
                  >
                    {gm}
                  </span>
                ))}
                {detailServer.versions.length > 0 && (
                  <span
                    className="rounded-md px-2 py-0.5 font-mono-tech"
                    style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-text-muted)' }}
                  >
                    {detailServer.versions.slice(0, 4).join(', ')}
                  </span>
                )}
                {liveMap[detailServer.address.toLowerCase()]?.online && (
                  <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 bg-emerald-500/15 text-emerald-300 font-mono-tech">
                    <Users className="h-3 w-3" />
                    {liveMap[detailServer.address.toLowerCase()].players_online}
                  </span>
                )}
                {liveMap[detailServer.address.toLowerCase()]?.version_name && (
                  <span className="inline-flex items-center gap-1 rounded-md px-2 py-0.5" style={{ background: 'var(--ui-bg-elevated)', color: 'var(--ui-text-muted)' }}>
                    <Info className="h-3 w-3" />
                    {stripMinecraftCodes(liveMap[detailServer.address.toLowerCase()].version_name || '')}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2 pt-2">
                <TactileButton
                  variant="secondary"
                  size="md"
                  icon={<AetheriumIcon name="copy" className="h-4 w-4" />}
                  onClick={() => handleCopyIp(detailServer.address)}
                >
                  {copiedAddr === detailServer.address ? 'Copied' : 'Copy IP'}
                </TactileButton>
                <TactileButton
                  variant="secondary"
                  size="md"
                  icon={<Plus className="h-4 w-4" />}
                  disabled={!selectedInstance}
                  onClick={() => handleSaveServer(detailServer.name, detailServer.address)}
                >
                  {language === 'vi' ? 'Lưu' : 'Save'}
                </TactileButton>
                <TactileButton
                  variant="play"
                  size="md"
                  fullWidth
                  disabled={!canJoin}
                  icon={<AetheriumIcon name="play" className="h-4 w-4" />}
                  onClick={() => {
                    handleJoin(detailServer.address);
                    setDetailServer(null);
                  }}
                >
                  {language === 'vi' ? 'Vào ngay' : 'Join Now'}
                </TactileButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
