use std::collections::{BTreeSet, HashMap};
use std::path::Path;
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::AppResult;

const SERVER_MAPPINGS_URL: &str = "https://servermappings.lunarclientcdn.com/servers.json";
const RAM_CACHE_TTL: Duration = Duration::from_secs(30 * 60);
const DISK_CACHE_TTL_SECS: u64 = 6 * 60 * 60;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalServerItem {
    pub id: String,
    pub name: String,
    pub address: String,
    pub description: String,
    #[serde(default)]
    pub description_vi: Option<String>,
    #[serde(default)]
    pub logo_url: Option<String>,
    #[serde(default)]
    pub background_url: Option<String>,
    #[serde(default)]
    pub primary_color: Option<String>,
    #[serde(default)]
    pub secondary_color: Option<String>,
    pub region: String,
    #[serde(default)]
    pub regions: Vec<String>,
    #[serde(default)]
    pub gamemodes: Vec<String>,
    #[serde(default)]
    pub versions: Vec<String>,
    #[serde(default)]
    pub crossplay: bool,
    #[serde(default)]
    pub players_online: Option<u32>,
    #[serde(default)]
    pub players_max: Option<u32>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalServerSearchResponse {
    pub total: usize,
    pub page: usize,
    pub page_size: usize,
    pub available_regions: Vec<String>,
    pub available_gamemodes: Vec<String>,
    pub servers: Vec<GlobalServerItem>,
}

#[derive(Debug, Serialize, Deserialize)]
struct DiskCatalogCache {
    fetched_at_secs: u64,
    servers: Vec<GlobalServerItem>,
}

static MEMORY_CACHE: OnceLock<RwLock<Option<(Instant, Vec<GlobalServerItem>)>>> = OnceLock::new();

fn memory_cache() -> &'static RwLock<Option<(Instant, Vec<GlobalServerItem>)>> {
    MEMORY_CACHE.get_or_init(|| RwLock::new(None))
}

fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn normalize_host(addr: &str) -> String {
    addr.trim().to_ascii_lowercase()
}

fn parse_server_mappings_json(raw: &str) -> Vec<GlobalServerItem> {
    let parsed: Value = match serde_json::from_str(raw) {
        Ok(v) => v,
        Err(_) => return Vec::new(),
    };
    let arr = match parsed.as_array() {
        Some(a) => a,
        None => return Vec::new(),
    };

    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        if item.get("inactive").and_then(|v| v.as_bool()).unwrap_or(false) {
            continue;
        }
        let id = match item.get("id").and_then(|v| v.as_str()) {
            Some(s) if !s.trim().is_empty() => s.trim().to_string(),
            _ => continue,
        };
        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(&id)
            .to_string();

        let address = item
            .get("primaryAddress")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from)
            .or_else(|| {
                item.get("addresses")
                    .and_then(|v| v.as_array())
                    .and_then(|a| a.first())
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(String::from)
            });
        let address = match address {
            Some(a) => a,
            None => continue,
        };

        let description = item
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let description_vi = item
            .get("localizedDescriptions")
            .and_then(|m| m.get("vi-VN").or_else(|| m.get("vi")))
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let images = item.get("images");
        let logo_url = images
            .and_then(|im| {
                im.get("logo-128")
                    .or_else(|| im.get("logo-256"))
                    .or_else(|| im.get("logo"))
            })
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let background_url = images
            .and_then(|im| {
                im.get("background-720")
                    .or_else(|| im.get("background-480"))
                    .or_else(|| im.get("background"))
                    .or_else(|| im.get("banner"))
            })
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let primary_color = item
            .get("primaryColor")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let secondary_color = item
            .get("secondaryColor")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from);

        let regions: Vec<String> = item
            .get("regions")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(|s| s.trim().to_ascii_uppercase()))
                    .filter(|s| !s.is_empty())
                    .collect()
            })
            .unwrap_or_default();

        let region = item
            .get("primaryRegion")
            .and_then(|v| v.as_str())
            .map(|s| s.trim().to_ascii_uppercase())
            .filter(|s| !s.is_empty())
            .or_else(|| regions.first().cloned())
            .unwrap_or_else(|| "GLOBAL".to_string());

        let gamemodes: Vec<String> = item
            .get("gameTypes")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::trim))
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default();

        let versions: Vec<String> = item
            .get("minecraftVersions")
            .and_then(|v| v.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|v| v.as_str().map(str::trim))
                    .filter(|s| !s.is_empty())
                    .map(String::from)
                    .collect()
            })
            .unwrap_or_default();

        let crossplay = item
            .get("crossplay")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);

        out.push(GlobalServerItem {
            id,
            name,
            address,
            description,
            description_vi,
            logo_url,
            background_url,
            primary_color,
            secondary_color,
            region,
            regions,
            gamemodes,
            versions,
            crossplay,
            players_online: None,
            players_max: None,
            source: "servermappings".to_string(),
        });
    }

    out
}

fn vietnam_curated_servers() -> Vec<GlobalServerItem> {
    vec![
        GlobalServerItem {
            id: "vn-heromc".to_string(),
            name: "HeroMC Vietnam".to_string(),
            address: "play.heromc.net".to_string(),
            description: "Vietnamese Minecraft community: Survival, SkyBlock, BedWars.".to_string(),
            description_vi: Some("Cộng đồng Minecraft Việt Nam: Survival, SkyBlock, BedWars.".to_string()),
            logo_url: None,
            background_url: None,
            primary_color: Some("#EF4444".to_string()),
            secondary_color: Some("#1E293B".to_string()),
            region: "VN".to_string(),
            regions: vec!["VN".to_string(), "AS".to_string()],
            gamemodes: vec!["Survival".to_string(), "Skyblock".to_string(), "BedWars".to_string()],
            versions: vec!["1.16.5".to_string(), "1.20.4".to_string(), "1.21.4".to_string()],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "curated-vn".to_string(),
        },
        GlobalServerItem {
            id: "vn-heomc".to_string(),
            name: "HeoMC Vietnam".to_string(),
            address: "heomc.net".to_string(),
            description: "Vietnamese multi-version BoxPvP, SkyBlock & Survival server.".to_string(),
            description_vi: Some("Máy chủ Việt Nam đa chế độ BoxPvP, SkyBlock & Sinh tồn.".to_string()),
            logo_url: None,
            background_url: None,
            primary_color: Some("#F472B6".to_string()),
            secondary_color: Some("#1E1B4B".to_string()),
            region: "VN".to_string(),
            regions: vec!["VN".to_string(), "AS".to_string()],
            gamemodes: vec!["PvP".to_string(), "Skyblock".to_string(), "Survival".to_string()],
            versions: vec!["1.8.9".to_string(), "1.20.4".to_string(), "1.21.4".to_string()],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "curated-vn".to_string(),
        },
        GlobalServerItem {
            id: "vn-luckyvn".to_string(),
            name: "LuckyVN".to_string(),
            address: "luckyvn.com".to_string(),
            description: "Low-latency Vietnam server: BedWars, SkyBlock, SMP.".to_string(),
            description_vi: Some("Máy chủ Việt Nam ping thấp: BedWars, Skyblock, SMP.".to_string()),
            logo_url: None,
            background_url: None,
            primary_color: Some("#F59E0B".to_string()),
            secondary_color: Some("#111827".to_string()),
            region: "VN".to_string(),
            regions: vec!["VN".to_string(), "AS".to_string()],
            gamemodes: vec!["BedWars".to_string(), "Skyblock".to_string(), "SMP".to_string()],
            versions: vec!["1.8.9".to_string(), "1.20.4".to_string(), "1.21.4".to_string()],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "curated-vn".to_string(),
        },
        GlobalServerItem {
            id: "vn-minevn".to_string(),
            name: "MineVN Network".to_string(),
            address: "play.minevn.net".to_string(),
            description: "Long-running Vietnam server: RPG, SkyBlock & Survival.".to_string(),
            description_vi: Some("Máy chủ Việt Nam lâu đời: RPG, SkyBlock & Sinh tồn.".to_string()),
            logo_url: None,
            background_url: None,
            primary_color: Some("#10B981".to_string()),
            secondary_color: Some("#0F172A".to_string()),
            region: "VN".to_string(),
            regions: vec!["VN".to_string(), "AS".to_string()],
            gamemodes: vec!["Survival".to_string(), "RPG".to_string(), "Skyblock".to_string()],
            versions: vec!["1.16.5".to_string(), "1.20.4".to_string(), "1.21.4".to_string()],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "curated-vn".to_string(),
        },
        GlobalServerItem {
            id: "vn-stellamc".to_string(),
            name: "StellaMC Vietnam".to_string(),
            address: "play.stellamc.vn".to_string(),
            description: "Vietnamese Survival, SkyBlock, OneBlock & RPG network.".to_string(),
            description_vi: Some("Máy chủ Sinh tồn, SkyBlock, OneBlock & RPG Việt Nam.".to_string()),
            logo_url: None,
            background_url: None,
            primary_color: Some("#38BDF8".to_string()),
            secondary_color: Some("#0F172A".to_string()),
            region: "VN".to_string(),
            regions: vec!["VN".to_string(), "AS".to_string()],
            gamemodes: vec!["Survival".to_string(), "Skyblock".to_string(), "RPG".to_string()],
            versions: vec!["1.16.5".to_string(), "1.20.1".to_string(), "1.21.4".to_string()],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "curated-vn".to_string(),
        },
    ]
}

fn cache_file_path(data_root: &Path) -> std::path::PathBuf {
    data_root
        .join("shared")
        .join("cache")
        .join("global_servers_v2.json")
}

/// Curated popularity tier for iconic global & Vietnamese servers because
/// ServerMappings does not publish live player counts.
fn featured_popularity_score(item: &GlobalServerItem) -> u32 {
    let id = item.id.trim().to_ascii_lowercase();
    let host = normalize_host(&item.address);

    match (id.as_str(), host.as_str()) {
        ("hypixel", _) | (_, "mc.hypixel.net") | (_, "hypixel.net") => 300_000,
        ("donutsmp", _) | (_, "donutsmp.net") => 290_000,
        ("wynncraft", _) | (_, "wynncraft.com") | (_, "play.wynncraft.com") => 280_000,
        ("cubecraft", _) | (_, "play.cubecraft.net") | (_, "cubecraft.net") => 270_000,
        ("mccisland", _) | (_, "play.mccisland.net") => 265_000,
        ("hoplite", _) | (_, "hoplite.gg") => 260_000,
        ("complex", _) | (_, "hub.mc-complex.com") => 255_000,
        ("pikanetwork", _) | (_, "pika-network.net") | (_, "play.pika-network.net") => 250_000,
        ("jartexnetwork", _) | (_, "jartexnetwork.com") | (_, "play.jartexnetwork.com") => 245_000,
        ("2b2t", _) | (_, "2b2t.org") => 240_000,
        ("blocksmc", _) | (_, "blocksmc.com") => 235_000,
        ("minemen", _) | (_, "minemen.club") => 230_000,
        ("pvplegacy", _) | (_, "play.pvplegacy.net") => 225_000,
        ("minehut", _) | (_, "minehut.com") => 220_000,
        ("opblocks", _) | (_, "play.opblocks.com") => 215_000,
        ("gommehd", _) | (_, "gommehd.net") => 210_000,
        ("tubnet", _) | (_, "tubnet.gg") => 205_000,
        ("akumamc", _) | (_, "akumamc.net") => 200_000,
        ("purpleprison", _) | (_, "purpleprison.net") => 195_000,
        ("archon", _) | (_, "thearchon.net") => 190_000,
        ("applemc", _) | (_, "play.applemc.fun") => 185_000,
        ("lunar", _) | (_, "lunar.gg") => 180_000,
        // Curated Vietnam networks
        ("vn-heromc", _) | (_, "play.heromc.net") => 175_000,
        ("vn-heomc", _) | (_, "heomc.net") => 170_000,
        ("vn-luckyvn", _) | (_, "luckyvn.com") => 165_000,
        ("vn-minevn", _) | (_, "play.minevn.net") => 160_000,
        ("vn-stellamc", _) | (_, "play.stellamc.vn") => 155_000,
        _ => 0,
    }
}

fn query_relevance_rank(item: &GlobalServerItem, q: &str) -> u8 {
    if q.is_empty() {
        return 0;
    }
    let name_l = item.name.to_lowercase();
    let addr_l = item.address.to_lowercase();
    if name_l == q || addr_l == q {
        4
    } else if name_l.starts_with(q) || addr_l.starts_with(q) {
        3
    } else if name_l.contains(q) || addr_l.contains(q) {
        2
    } else {
        1
    }
}

/// Updates live player counts in the in-memory catalog cache after ping batches complete.
pub fn update_cached_server_stats(entries: &[crate::models::instance::ServerEntry]) {
    if entries.is_empty() {
        return;
    }
    let mut updates: HashMap<String, (u32, u32)> = HashMap::with_capacity(entries.len());
    for entry in entries {
        if entry.online {
            updates.insert(
                normalize_host(&entry.address),
                (entry.players_online, entry.players_max),
            );
        }
    }
    if updates.is_empty() {
        return;
    }
    if let Ok(mut guard) = memory_cache().write() {
        if let Some((_, ref mut items)) = *guard {
            for item in items.iter_mut() {
                if let Some(&(online, max)) = updates.get(&normalize_host(&item.address)) {
                    item.players_online = Some(online);
                    if max > 0 {
                        item.players_max = Some(max);
                    }
                }
            }
        }
    }
}

fn merge_server_lists(
    mut base: Vec<GlobalServerItem>,
    extras: Vec<GlobalServerItem>,
) -> Vec<GlobalServerItem> {
    let mut index_by_host: HashMap<String, usize> = HashMap::with_capacity(base.len());
    for (idx, srv) in base.iter().enumerate() {
        index_by_host.insert(normalize_host(&srv.address), idx);
    }

    for extra in extras {
        let host = normalize_host(&extra.address);
        if let Some(&idx) = index_by_host.get(&host) {
            let existing = &mut base[idx];
            if existing.players_online.is_none() && extra.players_online.is_some() {
                existing.players_online = extra.players_online;
            }
            if existing.players_max.is_none() && extra.players_max.is_some() {
                existing.players_max = extra.players_max;
            }
            if existing.background_url.is_none() && extra.background_url.is_some() {
                existing.background_url = extra.background_url;
            }
            if existing.logo_url.is_none() && extra.logo_url.is_some() {
                existing.logo_url = extra.logo_url;
            }
        } else {
            index_by_host.insert(host, base.len());
            base.push(extra);
        }
    }

    base
}

fn sort_servers(servers: &mut [GlobalServerItem], sort: &str) {
    match sort {
        "players" => {
            servers.sort_by(|a, b| {
                b.players_online
                    .unwrap_or(0)
                    .cmp(&a.players_online.unwrap_or(0))
                    .then_with(|| featured_popularity_score(b).cmp(&featured_popularity_score(a)))
                    .then_with(|| b.background_url.is_some().cmp(&a.background_url.is_some()))
                    .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            });
        }
        "name" => {
            servers.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        }
        _ => {
            // "popular": prioritize curated iconic servers + live player counts + official artwork
            servers.sort_by(|a, b| {
                let score_a = featured_popularity_score(a)
                    + (if a.background_url.is_some() { 10_000 } else { 0 })
                    + (if a.logo_url.is_some() { 2_000 } else { 0 })
                    + a.players_online.unwrap_or(0).min(100_000);
                let score_b = featured_popularity_score(b)
                    + (if b.background_url.is_some() { 10_000 } else { 0 })
                    + (if b.logo_url.is_some() { 2_000 } else { 0 })
                    + b.players_online.unwrap_or(0).min(100_000);
                score_b
                    .cmp(&score_a)
                    .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            });
        }
    }
}

async fn fetch_or_load_global_catalog(data_root: &Path) -> AppResult<Vec<GlobalServerItem>> {
    // 1. In-memory cache
    if let Ok(guard) = memory_cache().read() {
        if let Some((fetched_at, ref items)) = *guard {
            if fetched_at.elapsed() < RAM_CACHE_TTL && !items.is_empty() {
                return Ok(items.clone());
            }
        }
    }

    // 2. Disk cache
    let cache_path = cache_file_path(data_root);
    if let Ok(raw) = std::fs::read_to_string(&cache_path) {
        if let Ok(cached) = serde_json::from_str::<DiskCatalogCache>(&raw) {
            let age = now_unix_secs().saturating_sub(cached.fetched_at_secs);
            if age < DISK_CACHE_TTL_SECS && !cached.servers.is_empty() {
                if let Ok(mut guard) = memory_cache().write() {
                    *guard = Some((Instant::now(), cached.servers.clone()));
                }
                return Ok(cached.servers);
            }
        }
    }

    // 3. Live fetch from ServerMappings (1,512+ global servers).
    // Note: minecraftserve.rs currently returns [] so we skip calling it on catalog load.
    let client = reqwest::Client::builder()
        .user_agent(concat!("Aetherium-Launcher/", env!("CARGO_PKG_VERSION")))
        .timeout(Duration::from_secs(10))
        .build()?;

    let mut catalog = match client.get(SERVER_MAPPINGS_URL).send().await {
        Ok(resp) if resp.status().is_success() => {
            let txt = resp.text().await.unwrap_or_default();
            parse_server_mappings_json(&txt)
        }
        _ => Vec::new(),
    };

    catalog = merge_server_lists(catalog, vietnam_curated_servers());
    sort_servers(&mut catalog, "popular");

    if !catalog.is_empty() {
        if let Some(parent) = cache_path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        let disk = DiskCatalogCache {
            fetched_at_secs: now_unix_secs(),
            servers: catalog.clone(),
        };
        if let Ok(serialized) = serde_json::to_string(&disk) {
            let _ = std::fs::write(&cache_path, serialized);
        }
        if let Ok(mut guard) = memory_cache().write() {
            *guard = Some((Instant::now(), catalog.clone()));
        }
    }

    Ok(catalog)
}

pub async fn search_global_servers(
    data_root: &Path,
    query: &str,
    region: &str,
    gamemode: &str,
    sort: &str,
    only_crossplay: bool,
    page: usize,
    page_size: usize,
) -> AppResult<GlobalServerSearchResponse> {
    let catalog = fetch_or_load_global_catalog(data_root).await?;
    Ok(filter_and_paginate_servers(
        catalog,
        query,
        region,
        gamemode,
        sort,
        only_crossplay,
        page,
        page_size,
    ))
}

fn filter_and_paginate_servers(
    catalog: Vec<GlobalServerItem>,
    query: &str,
    region: &str,
    gamemode: &str,
    sort: &str,
    only_crossplay: bool,
    page: usize,
    page_size: usize,
) -> GlobalServerSearchResponse {
    let mut region_set: BTreeSet<String> = BTreeSet::new();
    let mut gm_counts: HashMap<String, usize> = HashMap::new();
    for s in &catalog {
        if !s.region.is_empty() && s.region != "GLOBAL" {
            region_set.insert(s.region.clone());
        }
        for r in &s.regions {
            if !r.is_empty() && r != "GLOBAL" {
                region_set.insert(r.clone());
            }
        }
        for g in &s.gamemodes {
            *gm_counts.entry(g.clone()).or_insert(0) += 1;
        }
    }
    let mut gm_vec: Vec<(String, usize)> = gm_counts.into_iter().collect();
    gm_vec.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    let available_gamemodes: Vec<String> = gm_vec.into_iter().take(24).map(|(k, _)| k).collect();
    let available_regions: Vec<String> = region_set.into_iter().collect();

    let norm_token = |s: &str| -> String {
        s.chars()
            .filter(|c| c.is_alphanumeric())
            .flat_map(|c| c.to_lowercase())
            .collect()
    };
    let region_matches = |s: &GlobalServerItem, target: &str| -> bool {
        let check = |r: &str| -> bool {
            let up = r.trim().to_ascii_uppercase();
            if up == target {
                return true;
            }
            match target {
                "AS" | "ASIA" => matches!(up.as_str(), "AS" | "ASIA" | "SG" | "JP" | "KR" | "HK" | "TW" | "VN" | "SEA"),
                "NA" | "US" => matches!(up.as_str(), "NA" | "US" | "CA" | "NORTH AMERICA"),
                "EU" | "EUROPE" => matches!(up.as_str(), "EU" | "EUROPE" | "DE" | "FR" | "UK" | "GB" | "NL" | "PL"),
                "OC" | "OCE" => matches!(up.as_str(), "OC" | "OCE" | "AU" | "NZ"),
                "SA" => matches!(up.as_str(), "SA" | "BR" | "SOUTH AMERICA"),
                _ => false,
            }
        };
        check(&s.region) || s.regions.iter().any(|r| check(r))
    };

    let q = query.trim().to_lowercase();
    let reg = region.trim().to_ascii_uppercase();
    let gm_norm = norm_token(gamemode);

    let mut filtered: Vec<GlobalServerItem> = catalog
        .into_iter()
        .filter(|s| {
            if only_crossplay && !s.crossplay {
                return false;
            }
            if !reg.is_empty() && reg != "ALL" && !region_matches(s, &reg) {
                return false;
            }
            if !gm_norm.is_empty() && gm_norm != "all" {
                let match_gm = s.gamemodes.iter().any(|g| {
                    let gn = norm_token(g);
                    gn == gm_norm || gn.contains(&gm_norm) || gm_norm.contains(&gn)
                });
                if !match_gm {
                    return false;
                }
            }
            if !q.is_empty() {
                let match_q = s.name.to_lowercase().contains(&q)
                    || s.address.to_lowercase().contains(&q)
                    || s.description.to_lowercase().contains(&q)
                    || s.description_vi
                        .as_deref()
                        .map(|d| d.to_lowercase().contains(&q))
                        .unwrap_or(false)
                    || s.gamemodes.iter().any(|g| g.to_lowercase().contains(&q));
                if !match_q {
                    return false;
                }
            }
            true
        })
        .collect();

    sort_servers(&mut filtered, sort);

    if !q.is_empty() {
        filtered.sort_by(|a, b| {
            query_relevance_rank(b, &q).cmp(&query_relevance_rank(a, &q))
        });
    }

    let safe_page_size = page_size.clamp(6, 60);
    let total = filtered.len();
    let start = page.saturating_mul(safe_page_size);
    let paged = if start < total {
        filtered
            .into_iter()
            .skip(start)
            .take(safe_page_size)
            .collect()
    } else {
        Vec::new()
    };

    GlobalServerSearchResponse {
        total,
        page,
        page_size: safe_page_size,
        available_regions,
        available_gamemodes,
        servers: paged,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_server_mappings_extracts_banners_logos_and_vi_desc() {
        let sample = r##"[
            {
                "id": "hypixel",
                "name": "Hypixel",
                "primaryAddress": "mc.hypixel.net",
                "description": "Huge minigames server",
                "localizedDescriptions": { "vi-VN": "Máy chủ minigames lớn nhất" },
                "primaryColor": "#FFAA00",
                "secondaryColor": "#111111",
                "primaryRegion": "NA",
                "regions": ["NA", "EU"],
                "gameTypes": ["BedWars", "Skyblock"],
                "minecraftVersions": ["1.8.9", "1.21.4"],
                "inactive": false,
                "images": {
                    "logo-128": "https://cdn.example/hypixel-logo.png",
                    "background-720": "https://cdn.example/hypixel-bg.png"
                }
            },
            {
                "id": "dead-srv",
                "name": "Dead",
                "primaryAddress": "dead.example",
                "inactive": true
            }
        ]"##;

        let list = parse_server_mappings_json(sample);
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].name, "Hypixel");
        assert_eq!(list[0].address, "mc.hypixel.net");
        assert_eq!(list[0].description_vi.as_deref(), Some("Máy chủ minigames lớn nhất"));
        assert_eq!(list[0].logo_url.as_deref(), Some("https://cdn.example/hypixel-logo.png"));
        assert_eq!(list[0].background_url.as_deref(), Some("https://cdn.example/hypixel-bg.png"));
    }

    #[test]
    fn test_merge_server_lists_dedups_by_host_and_enriches_players() {
        let base = vec![GlobalServerItem {
            id: "hypixel".to_string(),
            name: "Hypixel".to_string(),
            address: "mc.hypixel.net".to_string(),
            description: "".to_string(),
            description_vi: None,
            logo_url: Some("https://logo".to_string()),
            background_url: Some("https://bg".to_string()),
            primary_color: None,
            secondary_color: None,
            region: "NA".to_string(),
            regions: vec![],
            gamemodes: vec![],
            versions: vec![],
            crossplay: false,
            players_online: None,
            players_max: None,
            source: "servermappings".to_string(),
        }];
        let extra = vec![GlobalServerItem {
            id: "msrs-hypixel".to_string(),
            name: "Hypixel".to_string(),
            address: "MC.HYPIXEL.NET".to_string(),
            description: "".to_string(),
            description_vi: None,
            logo_url: None,
            background_url: None,
            primary_color: None,
            secondary_color: None,
            region: "GLOBAL".to_string(),
            regions: vec![],
            gamemodes: vec![],
            versions: vec![],
            crossplay: false,
            players_online: Some(25000),
            players_max: Some(200000),
            source: "minecraftserve.rs".to_string(),
        }];
        let merged = merge_server_lists(base, extra);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].players_online, Some(25000));
        assert_eq!(merged[0].logo_url.as_deref(), Some("https://logo"));
    }

    fn mk_server(id: &str, name: &str, address: &str, desc: &str, crossplay: bool) -> GlobalServerItem {
        GlobalServerItem {
            id: id.to_string(),
            name: name.to_string(),
            address: address.to_string(),
            description: desc.to_string(),
            description_vi: None,
            logo_url: Some("https://logo".to_string()),
            background_url: Some("https://bg".to_string()),
            primary_color: None,
            secondary_color: None,
            region: "NA".to_string(),
            regions: vec!["NA".to_string()],
            gamemodes: vec!["Survival".to_string()],
            versions: vec!["1.21.4".to_string()],
            crossplay,
            players_online: None,
            players_max: None,
            source: "servermappings".to_string(),
        }
    }

    #[test]
    fn test_popular_sort_ranks_iconic_servers_first_without_player_counts() {
        let mut servers = vec![
            mk_server("aaa", "AAA Random", "aaa.example.com", "Random server", false),
            mk_server("donutsmp", "DonutSMP", "donutsmp.net", "SMP", true),
            mk_server("hypixel", "Hypixel", "mc.hypixel.net", "Minigames", false),
            mk_server("aab", "AAB Another", "aab.example.com", "Another", false),
            mk_server("wynncraft", "Wynncraft", "wynncraft.com", "MMORPG", false),
        ];

        sort_servers(&mut servers, "popular");
        assert_eq!(servers[0].id, "hypixel");
        assert_eq!(servers[1].id, "donutsmp");
        assert_eq!(servers[2].id, "wynncraft");
    }

    #[test]
    fn test_filter_and_paginate_crossplay_and_query_relevance() {
        let catalog = vec![
            mk_server("clone", "Cool SMP", "cool.example", "Better than hypixel!", true),
            mk_server("hypixel", "Hypixel", "mc.hypixel.net", "Official network", false),
            mk_server("donutsmp", "DonutSMP", "donutsmp.net", "Crossplay SMP", true),
        ];

        let res_cross = filter_and_paginate_servers(catalog.clone(), "", "ALL", "ALL", "popular", true, 0, 24);
        assert_eq!(res_cross.total, 2);
        assert_eq!(res_cross.servers[0].id, "donutsmp");

        let res_q = filter_and_paginate_servers(catalog, "hypixel", "ALL", "ALL", "popular", false, 0, 24);
        assert_eq!(res_q.total, 2);
        assert_eq!(res_q.servers[0].id, "hypixel");
    }

    #[test]
    fn test_update_cached_server_stats_updates_memory_cache() {
        let test_addr = "stats-test.aetherium.local";
        let item = mk_server("stats-test", "Stats Test", test_addr, "Test", false);
        if let Ok(mut guard) = memory_cache().write() {
            *guard = Some((Instant::now(), vec![item]));
        }

        let entry = crate::models::instance::ServerEntry {
            name: "Stats Test".to_string(),
            address: test_addr.to_string(),
            online: true,
            players_online: 1234,
            players_max: 5000,
            latency_ms: Some(42),
            motd: None,
            version_name: None,
            favicon_base64: None,
        };
        update_cached_server_stats(&[entry]);

        if let Ok(guard) = memory_cache().read() {
            let found = guard
                .as_ref()
                .and_then(|(_, items)| items.iter().find(|s| s.address == test_addr));
            assert_eq!(found.and_then(|s| s.players_online), Some(1234));
            assert_eq!(found.and_then(|s| s.players_max), Some(5000));
        } else {
            panic!("memory_cache lock failed");
        }
    }
}
