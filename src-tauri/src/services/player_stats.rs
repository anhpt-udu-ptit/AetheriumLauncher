use std::collections::{BTreeSet, HashMap};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use chrono::{Datelike, Duration as ChronoDuration, NaiveDate, Utc, Weekday};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::error::AppResult;
use crate::services::downloader::shared_http_client;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DayActivity {
    pub date: String,
    pub label: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlayActivitySummary {
    pub current_streak: u32,
    pub longest_streak: u32,
    pub played_today: bool,
    pub total_sessions: u32,
    pub total_play_time_seconds: u64,
    pub last_7_days: Vec<DayActivity>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ServerStatMetric {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ServerStatCard {
    pub server_id: String,
    pub server_name: String,
    pub status: String, // "found" | "not_found" | "needs_key" | "error"
    pub rank: Option<String>,
    pub rank_color: Option<String>,
    pub online: Option<bool>,
    pub metrics: Vec<ServerStatMetric>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlayerServerStatsReport {
    pub username: String,
    pub uuid: Option<String>,
    pub fetched_at: String,
    pub servers: Vec<ServerStatCard>,
}

fn weekday_label_vi(wd: Weekday) -> &'static str {
    match wd {
        Weekday::Mon => "T2",
        Weekday::Tue => "T3",
        Weekday::Wed => "T4",
        Weekday::Thu => "T5",
        Weekday::Fri => "T6",
        Weekday::Sat => "T7",
        Weekday::Sun => "CN",
    }
}

pub fn compute_play_activity(
    play_dates: &[String],
    total_sessions: u32,
    total_play_time_seconds: u64,
    today: NaiveDate,
) -> PlayActivitySummary {
    let dates: BTreeSet<NaiveDate> = play_dates
        .iter()
        .filter_map(|s| NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok())
        .collect();

    let played_today = dates.contains(&today);

    // Count consecutive days backwards from today (or yesterday so users don't lose streak mid-day)
    let mut current_streak = 0u32;
    let mut cursor = if played_today {
        today
    } else {
        today - ChronoDuration::days(1)
    };
    while dates.contains(&cursor) {
        current_streak += 1;
        cursor -= ChronoDuration::days(1);
    }

    let mut longest_streak = 0u32;
    let mut run = 0u32;
    let mut prev: Option<NaiveDate> = None;
    for d in &dates {
        if let Some(p) = prev {
            if *d == p + ChronoDuration::days(1) {
                run += 1;
            } else {
                run = 1;
            }
        } else {
            run = 1;
        }
        if run > longest_streak {
            longest_streak = run;
        }
        prev = Some(*d);
    }

    let mut last_7_days = Vec::with_capacity(7);
    for offset in (0..7).rev() {
        let day = today - ChronoDuration::days(offset);
        last_7_days.push(DayActivity {
            date: day.format("%Y-%m-%d").to_string(),
            label: weekday_label_vi(day.weekday()).to_string(),
            active: dates.contains(&day),
        });
    }

    PlayActivitySummary {
        current_streak,
        longest_streak,
        played_today,
        total_sessions,
        total_play_time_seconds,
        last_7_days,
    }
}

fn format_hours(hours: f64) -> String {
    if hours >= 100.0 {
        format!("{:.0}h", hours)
    } else {
        format!("{:.1}h", hours)
    }
}

pub fn parse_wynncraft_stats(val: &Value) -> ServerStatCard {
    let rank = val
        .get("rank")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("Player"))
        .or_else(|| {
            val.get("supportRank")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty() && !s.eq_ignore_ascii_case("none"))
        })
        .map(|s| s.to_uppercase());

    let rank_color = val
        .get("legacyRankColour")
        .and_then(|c| c.get("main"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string());

    let online = val.get("online").and_then(|v| v.as_bool());
    let mut metrics = Vec::new();

    if let Some(pt) = val.get("playtime").and_then(|v| v.as_f64()) {
        metrics.push(ServerStatMetric {
            label: "Playtime".to_string(),
            value: format_hours(pt),
        });
    }
    if let Some(lvl) = val
        .get("globalData")
        .and_then(|g| g.get("totalLevel"))
        .and_then(|v| v.as_u64())
    {
        metrics.push(ServerStatMetric {
            label: "Level".to_string(),
            value: lvl.to_string(),
        });
    }
    if let Some(quests) = val
        .get("globalData")
        .and_then(|g| g.get("completedQuests"))
        .and_then(|v| v.as_u64())
    {
        metrics.push(ServerStatMetric {
            label: "Quests".to_string(),
            value: quests.to_string(),
        });
    }
    if let Some(guild) = val.get("guild").and_then(|g| g.as_object()) {
        let prefix = guild.get("prefix").and_then(|v| v.as_str()).unwrap_or("");
        let name = guild.get("name").and_then(|v| v.as_str()).unwrap_or("");
        if !name.is_empty() {
            metrics.push(ServerStatMetric {
                label: "Guild".to_string(),
                value: if prefix.is_empty() {
                    name.to_string()
                } else {
                    format!("[{}] {}", prefix, name)
                },
            });
        }
    }

    ServerStatCard {
        server_id: "wynncraft".to_string(),
        server_name: "Wynncraft".to_string(),
        status: "found".to_string(),
        rank,
        rank_color,
        online,
        metrics,
        note: None,
    }
}

pub fn parse_minehut_stats(val: &Value) -> ServerStatCard {
    let raw_rank = val
        .get("rank")
        .and_then(|v| v.as_str())
        .unwrap_or("DEFAULT")
        .to_uppercase();

    let (rank, rank_color) = match raw_rank.as_str() {
        "DEFAULT" | "" => (Some("Member".to_string()), Some("#94A3B8".to_string())),
        "VIP" => (Some("VIP".to_string()), Some("#22C55E".to_string())),
        "VIP_PLUS" | "VIP+" => (Some("VIP+".to_string()), Some("#4ADE80".to_string())),
        "PRO" => (Some("PRO".to_string()), Some("#38BDF8".to_string())),
        "LEGEND" => (Some("LEGEND".to_string()), Some("#F59E0B".to_string())),
        "PATRON" => (Some("PATRON".to_string()), Some("#A78BFA".to_string())),
        other => (Some(other.to_string()), Some("#38BDF8".to_string())),
    };

    let equipped_count = val
        .get("equipped")
        .and_then(|v| v.as_object())
        .map(|obj| {
            obj.values()
                .filter(|v| v.as_str().is_some_and(|s| s != "EMPTY"))
                .count()
        })
        .unwrap_or(0);

    ServerStatCard {
        server_id: "minehut".to_string(),
        server_name: "Minehut".to_string(),
        status: "found".to_string(),
        rank,
        rank_color,
        online: None,
        metrics: vec![ServerStatMetric {
            label: "Cosmetics".to_string(),
            value: equipped_count.to_string(),
        }],
        note: None,
    }
}

pub fn parse_2b2t_stats(val: &Value) -> ServerStatCard {
    let joins = val.get("joinCount").and_then(|v| v.as_u64()).unwrap_or(0);
    let playtime_secs = val
        .get("playtimeSeconds")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let kills = val.get("killCount").and_then(|v| v.as_u64()).unwrap_or(0);
    let deaths = val.get("deathCount").and_then(|v| v.as_u64()).unwrap_or(0);
    let prio = val.get("prio").and_then(|v| v.as_bool()).unwrap_or(false);

    if joins == 0 && playtime_secs == 0 {
        return ServerStatCard {
            server_id: "2b2t".to_string(),
            server_name: "2b2t".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Chưa từng vào máy chủ".to_string()),
        };
    }

    ServerStatCard {
        server_id: "2b2t".to_string(),
        server_name: "2b2t".to_string(),
        status: "found".to_string(),
        rank: if prio {
            Some("Priority".to_string())
        } else {
            None
        },
        rank_color: if prio {
            Some("#F59E0B".to_string())
        } else {
            None
        },
        online: None,
        metrics: vec![
            ServerStatMetric {
                label: "Playtime".to_string(),
                value: format_hours(playtime_secs as f64 / 3600.0),
            },
            ServerStatMetric {
                label: "Joins".to_string(),
                value: joins.to_string(),
            },
            ServerStatMetric {
                label: "K/D".to_string(),
                value: format!("{}/{}", kills, deaths),
            },
        ],
        note: None,
    }
}

fn extract_between<'a>(haystack: &'a str, start_marker: &str, end_marker: &str) -> Option<&'a str> {
    let start = haystack.find(start_marker)? + start_marker.len();
    let rest = &haystack[start..];
    let end = rest.find(end_marker)?;
    Some(&rest[..end])
}

fn strip_html_tags(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    let mut in_tag = false;
    for ch in raw.chars() {
        match ch {
            '<' => {
                in_tag = true;
                out.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn extract_table_stat(html: &str, section_marker: &str, stat_name: &str) -> Option<String> {
    let sec_start = html.find(section_marker)?;
    let section = &html[sec_start..html.len().min(sec_start + 8000)];
    let needle = format!(">{}</td>", stat_name);
    let label_pos = section.find(&needle)?;
    let after = &section[label_pos + needle.len()..];
    let val_start = after.find("<td class=\"statValue\">")? + "<td class=\"statValue\">".len();
    let val_raw = after[val_start..].split("</td>").next()?;
    let cleaned = strip_html_tags(val_raw);
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

fn extract_dt_dd(html: &str, key_name: &str) -> Option<String> {
    let needle = format!(">{}</dt>", key_name);
    let pos = html.find(&needle)?;
    let after = &html[pos + needle.len()..];
    let dd_start = after.find("<dd")?;
    let dd_content_start = after[dd_start..].find('>')? + dd_start + 1;
    let dd_end = after[dd_content_start..].find("</dd>")? + dd_content_start;
    let cleaned = strip_html_tags(&after[dd_content_start..dd_end]);
    if cleaned.is_empty() || cleaned == "-" {
        None
    } else {
        Some(cleaned)
    }
}

fn rank_color_for_hypixel(rank: &str) -> &'static str {
    let upper = rank.to_ascii_uppercase();
    if upper.contains("YOUTUBE") || upper.contains("ADMIN") || upper.contains("OWNER") {
        "#EF4444"
    } else if upper.contains("MVP++") || upper.contains("MOD") || upper.contains("GM") {
        "#F59E0B"
    } else if upper.contains("MVP") {
        "#38BDF8"
    } else if upper.contains("VIP") {
        "#22C55E"
    } else if upper.contains("PIG") {
        "#F472B6"
    } else {
        "#94A3B8"
    }
}

/// Parses public Hypixel web profile HTML (`https://hypixel.net/player/<name>/`) without requiring an API key.
pub fn parse_hypixel_web_profile(html: &str) -> ServerStatCard {
    // Extract rank badges (class="rank-badge ...">Label<)
    let mut rank: Option<String> = None;
    let mut scan = html;
    while let Some(pos) = scan.find("class=\"rank-badge") {
        let rest = &scan[pos..];
        if let (Some(gt), Some(lt)) = (rest.find('>'), rest.find("</span>").or_else(|| rest.find('<'))) {
            let after_gt = &rest[gt + 1..];
            if let Some(close) = after_gt.find('<') {
                let candidate = after_gt[..close].trim();
                let upper = candidate.to_ascii_uppercase();
                let is_known_rank = matches!(
                    upper.as_str(),
                    "VIP" | "VIP+" | "MVP" | "MVP+" | "MVP++" | "YOUTUBER" | "ADMIN" | "OWNER" | "GM" | "PIG+++"
                );
                if is_known_rank {
                    rank = Some(candidate.to_string());
                    break;
                } else if rank.is_none() && !candidate.is_empty() && candidate.len() <= 20 && lt > 0 {
                    rank = Some(candidate.to_string());
                }
            }
        }
        scan = &rest[16..];
    }

    let rank_color = rank.as_deref().map(|r| rank_color_for_hypixel(r).to_string());

    let level = extract_between(html, "title=\"Player's Network Level\" style=\"display: none;\">", "</div>")
        .or_else(|| extract_between(html, "data-xf-init=\"levelChart\"", "</div>").and_then(|s| s.split('>').nth(1)))
        .map(strip_html_tags)
        .filter(|s| !s.is_empty() && s.chars().any(|c| c.is_ascii_digit()));

    let bw_wins = extract_table_stat(html, "Bed Wars - Stats", "Wins");
    let bw_level = extract_table_stat(html, "Bed Wars - Stats", "Level");
    let sw_wins = extract_table_stat(html, "SkyWars - Stats", "Wins");
    let karma = extract_dt_dd(html, "Karma");
    let guild = extract_dt_dd(html, "Guild");
    let ap = extract_dt_dd(html, "Achievement Points");

    let mut metrics = Vec::new();
    if let Some(l) = level {
        metrics.push(ServerStatMetric { label: "Level".to_string(), value: l });
    }
    if let Some(bw) = bw_wins.filter(|v| v != "0").or(bw_level.filter(|v| v != "0")) {
        metrics.push(ServerStatMetric { label: "BedWars".to_string(), value: bw });
    }
    if let Some(sw) = sw_wins.filter(|v| v != "0") {
        metrics.push(ServerStatMetric { label: "SkyWars".to_string(), value: sw });
    }
    if metrics.len() < 4 {
        if let Some(g) = guild {
            metrics.push(ServerStatMetric { label: "Guild".to_string(), value: g });
        }
    }
    if metrics.len() < 4 {
        if let Some(k) = karma {
            metrics.push(ServerStatMetric { label: "Karma".to_string(), value: k });
        }
    }
    if metrics.len() < 4 {
        if let Some(p) = ap {
            metrics.push(ServerStatMetric { label: "AP".to_string(), value: p });
        }
    }

    if rank.is_none() && metrics.is_empty() {
        return ServerStatCard {
            server_id: "hypixel".to_string(),
            server_name: "Hypixel".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Chưa có dữ liệu Hypixel".to_string()),
        };
    }

    ServerStatCard {
        server_id: "hypixel".to_string(),
        server_name: "Hypixel".to_string(),
        status: "found".to_string(),
        rank,
        rank_color,
        online: None,
        metrics,
        note: None,
    }
}

fn stats_cache() -> &'static Mutex<HashMap<String, (Instant, PlayerServerStatsReport)>> {
    static CACHE: OnceLock<Mutex<HashMap<String, (Instant, PlayerServerStatsReport)>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn format_dashed_uuid(raw: &str) -> Option<String> {
    let clean: String = raw.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    if clean.len() != 32 {
        return None;
    }
    Some(format!(
        "{}-{}-{}-{}-{}",
        &clean[0..8],
        &clean[8..12],
        &clean[12..16],
        &clean[16..20],
        &clean[20..32]
    )
    .to_lowercase())
}

async fn resolve_player_identity(
    username: &str,
    uuid_opt: Option<&str>,
) -> (String, Option<String>) {
    let clean_name = username.trim().to_string();
    if let Some(u) = uuid_opt.and_then(format_dashed_uuid) {
        return (clean_name, Some(u));
    }

    let url = format!("https://playerdb.co/api/player/minecraft/{}", clean_name);
    if let Ok(resp) = shared_http_client()
        .get(&url)
        .header("User-Agent", "AetheriumLauncher/0.9.2")
        .timeout(Duration::from_secs(6))
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(player) = val
                    .get("data")
                    .and_then(|d| d.get("player"))
                    .and_then(|p| p.as_object())
                {
                    let resolved_name = player
                        .get("username")
                        .and_then(|v| v.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| clean_name.clone());
                    let resolved_uuid = player
                        .get("id")
                        .and_then(|v| v.as_str())
                        .and_then(format_dashed_uuid);
                    return (resolved_name, resolved_uuid);
                }
            }
        }
    }

    (clean_name, None)
}

async fn fetch_wynncraft(username: &str) -> ServerStatCard {
    let url = format!("https://api.wynncraft.com/v3/player/{}", username);
    let resp = shared_http_client()
        .get(&url)
        .header("User-Agent", "AetheriumLauncher/0.9.2")
        .timeout(Duration::from_secs(7))
        .send()
        .await;
    match resp {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(val) => parse_wynncraft_stats(&val),
            Err(_) => ServerStatCard {
                server_id: "wynncraft".to_string(),
                server_name: "Wynncraft".to_string(),
                status: "error".to_string(),
                rank: None,
                rank_color: None,
                online: None,
                metrics: Vec::new(),
                note: Some("Lỗi đọc dữ liệu".to_string()),
            },
        },
        Ok(r) if r.status().as_u16() == 404 => ServerStatCard {
            server_id: "wynncraft".to_string(),
            server_name: "Wynncraft".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Chưa từng vào máy chủ".to_string()),
        },
        _ => ServerStatCard {
            server_id: "wynncraft".to_string(),
            server_name: "Wynncraft".to_string(),
            status: "error".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Không thể kết nối".to_string()),
        },
    }
}

async fn fetch_minehut(uuid_dashed: Option<&str>) -> ServerStatCard {
    let Some(uuid) = uuid_dashed else {
        return ServerStatCard {
            server_id: "minehut".to_string(),
            server_name: "Minehut".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Không tìm thấy UUID".to_string()),
        };
    };

    let url = format!("https://api.minehut.com/cosmetics/profile/{}", uuid);
    let resp = shared_http_client()
        .get(&url)
        .header("User-Agent", "AetheriumLauncher/0.9.2")
        .timeout(Duration::from_secs(7))
        .send()
        .await;
    match resp {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(val) => parse_minehut_stats(&val),
            Err(_) => ServerStatCard {
                server_id: "minehut".to_string(),
                server_name: "Minehut".to_string(),
                status: "error".to_string(),
                rank: None,
                rank_color: None,
                online: None,
                metrics: Vec::new(),
                note: Some("Lỗi đọc dữ liệu".to_string()),
            },
        },
        _ => ServerStatCard {
            server_id: "minehut".to_string(),
            server_name: "Minehut".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Chưa có dữ liệu".to_string()),
        },
    }
}

async fn fetch_2b2t(uuid_dashed: Option<&str>) -> ServerStatCard {
    let Some(uuid) = uuid_dashed else {
        return ServerStatCard {
            server_id: "2b2t".to_string(),
            server_name: "2b2t".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Không tìm thấy UUID".to_string()),
        };
    };

    let url = format!("https://api.2b2t.vc/stats/player?uuid={}", uuid);
    let resp = shared_http_client()
        .get(&url)
        .header("User-Agent", "AetheriumLauncher/0.9.2")
        .timeout(Duration::from_secs(7))
        .send()
        .await;
    match resp {
        Ok(r) if r.status().is_success() => match r.json::<Value>().await {
            Ok(val) => parse_2b2t_stats(&val),
            Err(_) => ServerStatCard {
                server_id: "2b2t".to_string(),
                server_name: "2b2t".to_string(),
                status: "error".to_string(),
                rank: None,
                rank_color: None,
                online: None,
                metrics: Vec::new(),
                note: Some("Lỗi đọc dữ liệu".to_string()),
            },
        },
        _ => ServerStatCard {
            server_id: "2b2t".to_string(),
            server_name: "2b2t".to_string(),
            status: "error".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Không thể kết nối".to_string()),
        },
    }
}

async fn fetch_hypixel_web(username: &str) -> ServerStatCard {
    let url = format!("https://hypixel.net/player/{}/", username);
    let resp = shared_http_client()
        .get(&url)
        .header(
            "User-Agent",
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        )
        .header("Accept", "text/html,application/xhtml+xml")
        .timeout(Duration::from_secs(8))
        .send()
        .await;
    match resp {
        Ok(r) if r.status().is_success() => match r.text().await {
            Ok(html) => parse_hypixel_web_profile(&html),
            Err(_) => ServerStatCard {
                server_id: "hypixel".to_string(),
                server_name: "Hypixel".to_string(),
                status: "error".to_string(),
                rank: None,
                rank_color: None,
                online: None,
                metrics: Vec::new(),
                note: Some("Lỗi đọc trang Hypixel".to_string()),
            },
        },
        Ok(r) if r.status().as_u16() == 404 => ServerStatCard {
            server_id: "hypixel".to_string(),
            server_name: "Hypixel".to_string(),
            status: "not_found".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Chưa từng vào máy chủ".to_string()),
        },
        Ok(r) if r.status().as_u16() == 429 => ServerStatCard {
            server_id: "hypixel".to_string(),
            server_name: "Hypixel".to_string(),
            status: "error".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Tạm giới hạn tốc độ, thử lại sau".to_string()),
        },
        _ => ServerStatCard {
            server_id: "hypixel".to_string(),
            server_name: "Hypixel".to_string(),
            status: "error".to_string(),
            rank: None,
            rank_color: None,
            online: None,
            metrics: Vec::new(),
            note: Some("Không thể kết nối".to_string()),
        },
    }
}

pub async fn fetch_player_server_stats(
    username: &str,
    uuid_opt: Option<&str>,
    force_refresh: bool,
) -> AppResult<PlayerServerStatsReport> {
    let clean = username.trim();
    if clean.is_empty() {
        return Err("Username is required".into());
    }

    let cache_key = clean.to_ascii_lowercase();
    if !force_refresh {
        if let Some((ts, cached)) = stats_cache().lock().unwrap().get(&cache_key).cloned() {
            if ts.elapsed() < Duration::from_secs(300) {
                return Ok(cached);
            }
        }
    }

    let (resolved_name, resolved_uuid) = resolve_player_identity(clean, uuid_opt).await;
    let uuid_ref = resolved_uuid.as_deref();

    let (hypixel, wynncraft, minehut, anarchy) = tokio::join!(
        fetch_hypixel_web(&resolved_name),
        fetch_wynncraft(&resolved_name),
        fetch_minehut(uuid_ref),
        fetch_2b2t(uuid_ref),
    );

    let report = PlayerServerStatsReport {
        username: resolved_name,
        uuid: resolved_uuid,
        fetched_at: Utc::now().to_rfc3339(),
        servers: vec![hypixel, wynncraft, minehut, anarchy],
    };

    stats_cache()
        .lock()
        .unwrap()
        .insert(cache_key, (Instant::now(), report.clone()));

    Ok(report)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_compute_play_activity_streaks_and_week() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 26).unwrap();
        let dates = vec![
            "2026-12-10".to_string(),
            "2026-12-11".to_string(),
            "2026-12-12".to_string(),
            "2026-12-13".to_string(),
            "2026-12-23".to_string(),
            "2026-12-24".to_string(),
            "2026-12-25".to_string(),
            "2026-12-25".to_string(), // duplicate should be deduped
        ];
        let summary = compute_play_activity(&dates, 12, 7200, today);
        assert!(!summary.played_today);
        assert_eq!(summary.current_streak, 3);
        assert_eq!(summary.longest_streak, 4);
        assert_eq!(summary.total_sessions, 12);
        assert_eq!(summary.total_play_time_seconds, 7200);
        assert_eq!(summary.last_7_days.len(), 7);
        assert_eq!(summary.last_7_days.last().unwrap().date, "2026-12-26");
        assert!(!summary.last_7_days.last().unwrap().active);
    }

    #[test]
    fn test_parse_wynncraft_minehut_2b2t_and_hypixel() {
        let wynn = serde_json::json!({
            "online": true,
            "rank": "Administrator",
            "legacyRankColour": { "main": "#aa0000" },
            "playtime": 14692.17,
            "globalData": { "totalLevel": 1485, "completedQuests": 36 },
            "guild": { "name": "Wynncraft", "prefix": "WYNN" }
        });
        let w_card = parse_wynncraft_stats(&wynn);
        assert_eq!(w_card.status, "found");
        assert_eq!(w_card.rank.as_deref(), Some("ADMINISTRATOR"));
        assert_eq!(w_card.online, Some(true));
        assert!(w_card.metrics.iter().any(|m| m.label == "Level" && m.value == "1485"));

        let mh = serde_json::json!({ "rank": "LEGEND", "equipped": { "HEAD": "HAT", "BACK": "EMPTY" } });
        let m_card = parse_minehut_stats(&mh);
        assert_eq!(m_card.rank.as_deref(), Some("LEGEND"));
        assert_eq!(m_card.metrics[0].value, "1");

        let t_empty = serde_json::json!({ "joinCount": 0, "playtimeSeconds": 0 });
        assert_eq!(parse_2b2t_stats(&t_empty).status, "not_found");

        let t_active = serde_json::json!({
            "joinCount": 14,
            "playtimeSeconds": 36000,
            "killCount": 5,
            "deathCount": 2,
            "prio": true
        });
        let t_card = parse_2b2t_stats(&t_active);
        assert_eq!(t_card.status, "found");
        assert_eq!(t_card.rank.as_deref(), Some("Priority"));

        let hyp_html = r#"
            <span class="rank-badge rank-badge-youtuber">YouTuber</span>
            <div class="level" title="Player's Network Level" style="display: none;">296</div>
            <dt>Karma</dt><dd>151,277,505</dd>
            <dt>Guild</dt><dd>technoclan</dd>
            <h3>Bed Wars - Stats</h3><table class="generalStats"><tr><td class="statName">Wins</td><td class="statValue">1,842</td></tr></table>
            <h3>SkyWars - Stats</h3><table class="generalStats"><tr><td class="statName">Wins</td><td class="statValue">7,398</td></tr></table>
        "#;
        let h_card = parse_hypixel_web_profile(hyp_html);
        assert_eq!(h_card.status, "found");
        assert_eq!(h_card.rank.as_deref(), Some("YouTuber"));
        assert_eq!(h_card.rank_color.as_deref(), Some("#EF4444"));
        assert!(h_card.metrics.iter().any(|m| m.label == "Level" && m.value == "296"));
        assert!(h_card.metrics.iter().any(|m| m.label == "BedWars" && m.value == "1,842"));
        assert!(h_card.metrics.iter().any(|m| m.label == "SkyWars" && m.value == "7,398"));
        assert!(h_card.metrics.iter().any(|m| m.label == "Guild" && m.value == "technoclan"));
        assert_eq!(parse_hypixel_web_profile("<html><body>empty</body></html>").status, "not_found");
    }
}
