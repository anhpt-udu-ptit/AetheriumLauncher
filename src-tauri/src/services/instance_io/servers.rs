use std::collections::HashMap;
use std::path::Path;
use std::sync::{Arc, OnceLock, RwLock};
use std::time::{Duration, Instant};

use futures::future::join_all;
use serde_json::Value;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio::sync::Semaphore;

use crate::error::{AppError, AppResult};
use crate::models::instance::ServerEntry;

const PING_CACHE_TTL: Duration = Duration::from_secs(90);
const TCP_CONNECT_TIMEOUT: Duration = Duration::from_secs(2);
const SLP_READ_TIMEOUT: Duration = Duration::from_secs(2);
const MCSTATUS_TIMEOUT: Duration = Duration::from_millis(2500);

static PING_CACHE: OnceLock<RwLock<HashMap<String, (Instant, ServerEntry)>>> = OnceLock::new();

fn ping_cache() -> &'static RwLock<HashMap<String, (Instant, ServerEntry)>> {
    PING_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

fn get_cached_ping(addr: &str) -> Option<ServerEntry> {
    let key = addr.trim().to_ascii_lowercase();
    let guard = ping_cache().read().ok()?;
    let (ts, entry) = guard.get(&key)?;
    if ts.elapsed() < PING_CACHE_TTL {
        Some(entry.clone())
    } else {
        None
    }
}

fn store_cached_ping(addr: &str, entry: &ServerEntry) {
    let key = addr.trim().to_ascii_lowercase();
    if let Ok(mut guard) = ping_cache().write() {
        // Keep cache bounded without extra deps
        if guard.len() > 512 {
            guard.retain(|_, (ts, _)| ts.elapsed() < PING_CACHE_TTL);
        }
        guard.insert(key, (Instant::now(), entry.clone()));
    }
}

/// Loads saved favorite servers from `instances/{id}/servers.json`,
/// falling back to `.minecraft/servers.dat` if `servers.json` does not exist yet.
pub fn list_servers(instance_dir: &Path) -> AppResult<Vec<ServerEntry>> {
    let path = instance_dir.join("servers.json");
    if path.is_file() {
        let raw = std::fs::read_to_string(&path)?;
        if !raw.trim().is_empty() {
            let servers: Vec<ServerEntry> = serde_json::from_str(&raw)?;
            return Ok(servers);
        }
    }

    // Fallback: import from .minecraft/servers.dat if present
    if let Ok(nbt_servers) = read_servers_dat_nbt(instance_dir) {
        if !nbt_servers.is_empty() {
            return Ok(nbt_servers);
        }
    }

    Ok(Vec::new())
}

/// Saves favorite servers to `instances/{id}/servers.json` AND syncs `.minecraft/servers.dat` (NBT).
pub fn save_servers(instance_dir: &Path, servers: &[ServerEntry]) -> AppResult<()> {
    std::fs::create_dir_all(instance_dir)?;
    let path = instance_dir.join("servers.json");
    let json = serde_json::to_string_pretty(servers)?;
    std::fs::write(&path, json)?;

    // Keep native Minecraft Multiplayer list synchronized
    sync_servers_dat_nbt(instance_dir, servers)?;
    Ok(())
}

// ============================================================================
// Native Minecraft NBT `servers.dat` Encoder & Decoder
// ============================================================================

const TAG_END: u8 = 0;
const TAG_BYTE: u8 = 1;
const TAG_SHORT: u8 = 2;
const TAG_INT: u8 = 3;
const TAG_LONG: u8 = 4;
const TAG_FLOAT: u8 = 5;
const TAG_DOUBLE: u8 = 6;
const TAG_BYTE_ARRAY: u8 = 7;
const TAG_STRING: u8 = 8;
const TAG_LIST: u8 = 9;
const TAG_COMPOUND: u8 = 10;
const TAG_INT_ARRAY: u8 = 11;
const TAG_LONG_ARRAY: u8 = 12;

fn nbt_write_string(buf: &mut Vec<u8>, s: &str) {
    let bytes = s.as_bytes();
    let len = (bytes.len().min(u16::MAX as usize)) as u16;
    buf.extend_from_slice(&len.to_be_bytes());
    buf.extend_from_slice(&bytes[..len as usize]);
}

/// Encodes a slice of `ServerEntry` into Minecraft's uncompressed NBT `servers.dat` binary format.
pub fn encode_servers_dat_nbt(servers: &[ServerEntry]) -> Vec<u8> {
    let mut buf = Vec::with_capacity(64 + servers.len() * 64);
    // Root TAG_Compound ""
    buf.push(TAG_COMPOUND);
    nbt_write_string(&mut buf, "");

    // TAG_List "servers" of TAG_Compound
    buf.push(TAG_LIST);
    nbt_write_string(&mut buf, "servers");
    buf.push(TAG_COMPOUND);
    buf.extend_from_slice(&(servers.len() as i32).to_be_bytes());

    for srv in servers {
        // Server entry TAG_Compound
        buf.push(TAG_STRING);
        nbt_write_string(&mut buf, "name");
        let display_name = if srv.name.trim().is_empty() {
            srv.address.trim()
        } else {
            srv.name.trim()
        };
        nbt_write_string(&mut buf, display_name);

        buf.push(TAG_STRING);
        nbt_write_string(&mut buf, "ip");
        nbt_write_string(&mut buf, srv.address.trim());

        // acceptTextures = 1 (allow server resource packs)
        buf.push(TAG_BYTE);
        nbt_write_string(&mut buf, "acceptTextures");
        buf.push(1);

        if let Some(ref fav) = srv.favicon_base64 {
            if let Some(raw_b64) = fav.strip_prefix("data:image/png;base64,") {
                buf.push(TAG_STRING);
                nbt_write_string(&mut buf, "icon");
                nbt_write_string(&mut buf, raw_b64);
            }
        }

        buf.push(TAG_END);
    }

    // Close root TAG_Compound
    buf.push(TAG_END);
    buf
}

fn nbt_read_u16(data: &[u8], pos: &mut usize) -> AppResult<u16> {
    if *pos + 2 > data.len() {
        return Err(AppError::from("Unexpected EOF reading NBT u16"));
    }
    let val = u16::from_be_bytes([data[*pos], data[*pos + 1]]);
    *pos += 2;
    Ok(val)
}

fn nbt_read_i32(data: &[u8], pos: &mut usize) -> AppResult<i32> {
    if *pos + 4 > data.len() {
        return Err(AppError::from("Unexpected EOF reading NBT i32"));
    }
    let val = i32::from_be_bytes([data[*pos], data[*pos + 1], data[*pos + 2], data[*pos + 3]]);
    *pos += 4;
    Ok(val)
}

fn nbt_read_string(data: &[u8], pos: &mut usize) -> AppResult<String> {
    let len = nbt_read_u16(data, pos)? as usize;
    if *pos + len > data.len() {
        return Err(AppError::from("Unexpected EOF reading NBT string"));
    }
    let s = String::from_utf8_lossy(&data[*pos..*pos + len]).to_string();
    *pos += len;
    Ok(s)
}

const MAX_NBT_DEPTH: usize = 64;
const MAX_NBT_LIST_ITEMS: usize = 10_000;

fn nbt_skip_payload(tag: u8, data: &[u8], pos: &mut usize, depth: usize) -> AppResult<()> {
    if depth > MAX_NBT_DEPTH {
        return Err(AppError::from("NBT nesting depth exceeds safety limit"));
    }
    match tag {
        TAG_END => Ok(()),
        TAG_BYTE => {
            *pos = (*pos + 1).min(data.len());
            Ok(())
        }
        TAG_SHORT => {
            *pos = (*pos + 2).min(data.len());
            Ok(())
        }
        TAG_INT | TAG_FLOAT => {
            *pos = (*pos + 4).min(data.len());
            Ok(())
        }
        TAG_LONG | TAG_DOUBLE => {
            *pos = (*pos + 8).min(data.len());
            Ok(())
        }
        TAG_BYTE_ARRAY => {
            let count = nbt_read_i32(data, pos)?;
            let byte_len = usize::try_from(count)
                .map_err(|_| AppError::from("Invalid NBT byte array length"))?;
            if byte_len > data.len().saturating_sub(*pos) {
                return Err(AppError::from("Unexpected EOF reading NBT byte array"));
            }
            *pos += byte_len;
            Ok(())
        }
        TAG_STRING => {
            let _ = nbt_read_string(data, pos)?;
            Ok(())
        }
        TAG_LIST => {
            if *pos >= data.len() {
                return Err(AppError::from("Unexpected EOF in NBT list"));
            }
            let elem_tag = data[*pos];
            *pos += 1;
            let count_raw = nbt_read_i32(data, pos)?;
            let count = usize::try_from(count_raw.max(0))
                .map_err(|_| AppError::from("Invalid NBT list length"))?;
            if count > MAX_NBT_LIST_ITEMS
                || (elem_tag != TAG_END && count > data.len().saturating_sub(*pos))
            {
                return Err(AppError::from("NBT list exceeds safety limit"));
            }
            for _ in 0..count {
                nbt_skip_payload(elem_tag, data, pos, depth + 1)?;
            }
            Ok(())
        }
        TAG_COMPOUND => {
            loop {
                if *pos >= data.len() {
                    break;
                }
                let child_tag = data[*pos];
                *pos += 1;
                if child_tag == TAG_END {
                    break;
                }
                let _name = nbt_read_string(data, pos)?;
                nbt_skip_payload(child_tag, data, pos, depth + 1)?;
            }
            Ok(())
        }
        TAG_INT_ARRAY => {
            let count = nbt_read_i32(data, pos)?;
            let elems = usize::try_from(count)
                .map_err(|_| AppError::from("Invalid NBT int array length"))?;
            let byte_len = elems
                .checked_mul(4)
                .ok_or_else(|| AppError::from("NBT int array size overflow"))?;
            if byte_len > data.len().saturating_sub(*pos) {
                return Err(AppError::from("Unexpected EOF reading NBT int array"));
            }
            *pos += byte_len;
            Ok(())
        }
        TAG_LONG_ARRAY => {
            let count = nbt_read_i32(data, pos)?;
            let elems = usize::try_from(count)
                .map_err(|_| AppError::from("Invalid NBT long array length"))?;
            let byte_len = elems
                .checked_mul(8)
                .ok_or_else(|| AppError::from("NBT long array size overflow"))?;
            if byte_len > data.len().saturating_sub(*pos) {
                return Err(AppError::from("Unexpected EOF reading NBT long array"));
            }
            *pos += byte_len;
            Ok(())
        }
        _ => Err(AppError::from(format!("Unknown NBT tag {}", tag))),
    }
}

/// Decodes Minecraft's uncompressed NBT `servers.dat` bytes into `Vec<ServerEntry>`.
pub fn decode_servers_dat_nbt(data: &[u8]) -> AppResult<Vec<ServerEntry>> {
    if data.is_empty() {
        return Ok(Vec::new());
    }
    let mut pos = 0usize;
    let root_tag = data[pos];
    pos += 1;
    if root_tag != TAG_COMPOUND {
        return Err(AppError::from("Invalid servers.dat root tag"));
    }
    let _root_name = nbt_read_string(data, &mut pos)?;

    let mut result = Vec::new();
    while pos < data.len() {
        let tag = data[pos];
        pos += 1;
        if tag == TAG_END {
            break;
        }
        let field_name = nbt_read_string(data, &mut pos)?;
        if tag == TAG_LIST && field_name == "servers" {
            if pos >= data.len() {
                break;
            }
            let elem_tag = data[pos];
            pos += 1;
            let count_raw = nbt_read_i32(data, &mut pos)?;
            let count = usize::try_from(count_raw.max(0))
                .map_err(|_| AppError::from("Invalid NBT servers list length"))?;
            if count > MAX_NBT_LIST_ITEMS
                || (elem_tag != TAG_END && count > data.len().saturating_sub(pos))
            {
                return Err(AppError::from("servers.dat list exceeds safety limit"));
            }
            if elem_tag != TAG_COMPOUND {
                for _ in 0..count {
                    nbt_skip_payload(elem_tag, data, &mut pos, 1)?;
                }
                continue;
            }

            for _ in 0..count {
                let mut name = String::new();
                let mut ip = String::new();
                let mut icon: Option<String> = None;

                loop {
                    if pos >= data.len() {
                        break;
                    }
                    let c_tag = data[pos];
                    pos += 1;
                    if c_tag == TAG_END {
                        break;
                    }
                    let c_name = nbt_read_string(data, &mut pos)?;
                    if c_tag == TAG_STRING {
                        let val = nbt_read_string(data, &mut pos)?;
                        match c_name.as_str() {
                            "name" => name = val,
                            "ip" => ip = val,
                            "icon" if !val.is_empty() => {
                                icon = Some(format!("data:image/png;base64,{}", val));
                            }
                            _ => {}
                        }
                    } else {
                        nbt_skip_payload(c_tag, data, &mut pos, 1)?;
                    }
                }

                if !ip.trim().is_empty() {
                    result.push(ServerEntry {
                        name: if name.trim().is_empty() {
                            ip.clone()
                        } else {
                            name
                        },
                        address: ip,
                        online: false,
                        players_online: 0,
                        players_max: 0,
                        latency_ms: None,
                        motd: None,
                        version_name: None,
                        favicon_base64: icon,
                    });
                }
            }
        } else {
            nbt_skip_payload(tag, data, &mut pos, 1)?;
        }
    }

    Ok(result)
}

/// Writes `.minecraft/servers.dat` for the specified instance directory.
pub fn sync_servers_dat_nbt(instance_dir: &Path, servers: &[ServerEntry]) -> AppResult<()> {
    let mc_dir = instance_dir.join(".minecraft");
    std::fs::create_dir_all(&mc_dir)?;
    let dat_path = mc_dir.join("servers.dat");
    let nbt_bytes = encode_servers_dat_nbt(servers);
    std::fs::write(&dat_path, nbt_bytes)?;
    Ok(())
}

/// Reads `.minecraft/servers.dat` if it exists.
pub fn read_servers_dat_nbt(instance_dir: &Path) -> AppResult<Vec<ServerEntry>> {
    let dat_path = instance_dir.join(".minecraft").join("servers.dat");
    if !dat_path.is_file() {
        return Ok(Vec::new());
    }
    let bytes = std::fs::read(&dat_path)?;
    decode_servers_dat_nbt(&bytes)
}

// ============================================================================
// Minecraft Server List Ping (SLP) Protocol
// ============================================================================

fn parse_host_port(address: &str) -> AppResult<(String, u16)> {
    let trimmed = address.trim();
    if trimmed.is_empty() {
        return Err(AppError::from("Server address cannot be empty"));
    }

    if let Some(rest) = trimmed.strip_prefix('[') {
        if let Some((host, port_part)) = rest.split_once(']') {
            let port = port_part
                .strip_prefix(':')
                .and_then(|p| p.parse::<u16>().ok())
                .unwrap_or(25565);
            return Ok((host.to_string(), port));
        }
    }

    if let Some((host, port_str)) = trimmed.rsplit_once(':') {
        if let Ok(port) = port_str.parse::<u16>() {
            return Ok((host.to_string(), port));
        }
    }

    Ok((trimmed.to_string(), 25565))
}

fn write_varint(buf: &mut Vec<u8>, value: i32) {
    let mut u = value as u32;
    loop {
        let mut temp = (u & 0x7F) as u8;
        u >>= 7;
        if u != 0 {
            temp |= 0x80;
        }
        buf.push(temp);
        if u == 0 {
            break;
        }
    }
}

fn write_mc_string(buf: &mut Vec<u8>, s: &str) {
    let bytes = s.as_bytes();
    write_varint(buf, bytes.len() as i32);
    buf.extend_from_slice(bytes);
}

async fn read_varint<R: AsyncReadExt + Unpin>(reader: &mut R) -> AppResult<i32> {
    let mut num_read = 0u32;
    let mut result = 0i32;
    loop {
        if num_read >= 5 {
            return Err(AppError::from("VarInt too big"));
        }
        let mut byte_buf = [0u8; 1];
        reader.read_exact(&mut byte_buf).await?;
        let read = byte_buf[0];
        let value = (read & 0x7F) as i32;
        result |= value << (7 * num_read);
        num_read += 1;
        if (read & 0x80) == 0 {
            break;
        }
    }
    Ok(result)
}

fn color_name_to_code(name: &str) -> Option<String> {
    let clean = name.trim().to_ascii_lowercase();
    if clean.starts_with('#') && clean.len() == 7 {
        return Some(format!("§{}", clean));
    }
    let code = match clean.as_str() {
        "black" => "§0",
        "dark_blue" => "§1",
        "dark_green" => "§2",
        "dark_aqua" => "§3",
        "dark_red" => "§4",
        "dark_purple" => "§5",
        "gold" => "§6",
        "gray" => "§7",
        "dark_gray" => "§8",
        "blue" => "§9",
        "green" => "§a",
        "aqua" => "§b",
        "red" => "§c",
        "light_purple" => "§d",
        "yellow" => "§e",
        "white" => "§f",
        _ => return None,
    };
    Some(code.to_string())
}

fn extract_motd_recursive(desc: &Value, out: &mut String) {
    match desc {
        Value::String(s) => out.push_str(s),
        Value::Array(arr) => {
            for item in arr {
                extract_motd_recursive(item, out);
            }
        }
        Value::Object(map) => {
            let mut prefix = String::new();
            if let Some(color_val) = map.get("color").and_then(|v| v.as_str()) {
                if let Some(c) = color_name_to_code(color_val) {
                    prefix.push_str(&c);
                }
            }
            if map.get("bold").and_then(|v| v.as_bool()) == Some(true) {
                prefix.push_str("§l");
            }
            if map.get("italic").and_then(|v| v.as_bool()) == Some(true) {
                prefix.push_str("§o");
            }
            if map.get("underlined").and_then(|v| v.as_bool()) == Some(true) {
                prefix.push_str("§n");
            }
            if map.get("strikethrough").and_then(|v| v.as_bool()) == Some(true) {
                prefix.push_str("§m");
            }
            if map.get("obfuscated").and_then(|v| v.as_bool()) == Some(true) {
                prefix.push_str("§k");
            }

            if !prefix.is_empty() {
                out.push_str(&prefix);
            }
            if let Some(txt) = map.get("text").and_then(|v| v.as_str()) {
                out.push_str(txt);
            }
            if let Some(Value::Array(extra)) = map.get("extra") {
                for item in extra {
                    extract_motd_recursive(item, out);
                }
            }
            if !prefix.is_empty() {
                out.push_str("§r");
            }
        }
        _ => {}
    }
}

fn extract_motd_text(desc: &Value) -> Option<String> {
    let mut out = String::new();
    extract_motd_recursive(desc, &mut out);
    let cleaned = out.trim().to_string();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned)
    }
}

async fn fetch_mcstatus_fallback(address: &str, started: Instant) -> Option<ServerEntry> {
    let trimmed = address.trim();
    if trimmed.is_empty() || trimmed.len() > 255 || trimmed.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let encoded: String = trimmed
        .bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b':' => (b as char).to_string(),
            _ => format!("%{:02X}", b),
        })
        .collect();
    let url = format!("https://api.mcstatus.io/v2/status/java/{}", encoded);
    let resp = crate::services::downloader::shared_http_client()
        .get(&url)
        .timeout(MCSTATUS_TIMEOUT)
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let val: Value = resp.json().await.ok()?;
    let online = val.get("online").and_then(|v| v.as_bool()).unwrap_or(false);
    let latency = started.elapsed().as_millis() as u64;
    let players_online = val
        .get("players")
        .and_then(|p| p.get("online"))
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    let players_max = val
        .get("players")
        .and_then(|p| p.get("max"))
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;
    let motd = val
        .get("motd")
        .and_then(|m| m.get("clean"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let version_name = val
        .get("version")
        .and_then(|v| v.get("name_clean").or_else(|| v.get("name_raw")))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let favicon_base64 = val
        .get("icon")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| s.starts_with("data:image/png;base64,") && s.len() <= 256 * 1024)
        .map(|s| s.to_string());

    Some(ServerEntry {
        name: trimmed.to_string(),
        address: trimmed.to_string(),
        online,
        players_online,
        players_max,
        latency_ms: if online { Some(latency.max(1)) } else { None },
        motd,
        version_name,
        favicon_base64,
    })
}

/// Pings a Minecraft server using the TCP Server List Ping (SLP) protocol (`0x00` handshake + status request),
/// falling back to `api.mcstatus.io` when direct TCP/DNS-SRV fails.
pub async fn ping_server(address: &str) -> AppResult<ServerEntry> {
    let (host, port) = parse_host_port(address)?;
    let target = format!("{}:{}", host, port);
    let started = Instant::now();

    let connect_res = tokio::time::timeout(TCP_CONNECT_TIMEOUT, TcpStream::connect(&target)).await;
    let mut stream = match connect_res {
        Ok(Ok(s)) => s,
        Ok(Err(e)) => {
            if let Some(fallback) = fetch_mcstatus_fallback(address, started).await {
                return Ok(fallback);
            }
            return Ok(ServerEntry {
                name: address.trim().to_string(),
                address: address.trim().to_string(),
                online: false,
                players_online: 0,
                players_max: 0,
                latency_ms: None,
                motd: Some(format!("Offline ({})", e)),
                version_name: None,
                favicon_base64: None,
            });
        }
        Err(_) => {
            if let Some(fallback) = fetch_mcstatus_fallback(address, started).await {
                return Ok(fallback);
            }
            return Ok(ServerEntry {
                name: address.trim().to_string(),
                address: address.trim().to_string(),
                online: false,
                players_online: 0,
                players_max: 0,
                latency_ms: None,
                motd: Some("Connection timed out".to_string()),
                version_name: None,
                favicon_base64: None,
            });
        }
    };

    let tcp_latency_ms = started.elapsed().as_millis() as u64;

    let mut handshake_body = Vec::new();
    write_varint(&mut handshake_body, 0x00);
    write_varint(&mut handshake_body, 765);
    write_mc_string(&mut handshake_body, &host);
    handshake_body.extend_from_slice(&port.to_be_bytes());
    write_varint(&mut handshake_body, 1);

    let mut handshake_packet = Vec::new();
    write_varint(&mut handshake_packet, handshake_body.len() as i32);
    handshake_packet.extend_from_slice(&handshake_body);

    let status_request = [0x01u8, 0x00u8];

    struct SlpPayload {
        players_online: u32,
        players_max: u32,
        motd: Option<String>,
        version_name: Option<String>,
        favicon_base64: Option<String>,
    }

    let slp_result: AppResult<SlpPayload> = tokio::time::timeout(
        SLP_READ_TIMEOUT,
        async {
            stream.write_all(&handshake_packet).await?;
            stream.write_all(&status_request).await?;
            stream.flush().await?;

            let _packet_len = read_varint(&mut stream).await?;
            let packet_id = read_varint(&mut stream).await?;
            if packet_id != 0x00 {
                return Err(AppError::from(format!("Unexpected SLP packet ID {}", packet_id)));
            }
            let json_len = read_varint(&mut stream).await?;
            if !(0..=1_048_576).contains(&json_len) {
                return Err(AppError::from("Invalid SLP JSON payload length"));
            }

            let mut json_buf = vec![0u8; json_len as usize];
            stream.read_exact(&mut json_buf).await?;
            let parsed: Value = serde_json::from_slice(&json_buf)?;

            let players_online = parsed
                .get("players")
                .and_then(|p| p.get("online"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as u32;
            let players_max = parsed
                .get("players")
                .and_then(|p| p.get("max"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0) as u32;
            let motd = parsed.get("description").and_then(extract_motd_text);
            let version_name = parsed
                .get("version")
                .and_then(|v| v.get("name"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string());
            let favicon_base64 = parsed
                .get("favicon")
                .and_then(|v| v.as_str())
                .map(str::trim)
                .filter(|s| s.starts_with("data:image/png;base64,") && s.len() <= 256 * 1024)
                .map(|s| s.to_string());

            Ok(SlpPayload {
                players_online,
                players_max,
                motd,
                version_name,
                favicon_base64,
            })
        },
    )
    .await
    .map_err(|_| AppError::from("SLP read timed out"))
    .and_then(|r| r);

    match slp_result {
        Ok(data) => Ok(ServerEntry {
            name: address.trim().to_string(),
            address: address.trim().to_string(),
            online: true,
            players_online: data.players_online,
            players_max: data.players_max,
            latency_ms: Some(tcp_latency_ms.max(1)),
            motd: data.motd,
            version_name: data.version_name,
            favicon_base64: data.favicon_base64,
        }),
        Err(_) => {
            if let Some(fallback) = fetch_mcstatus_fallback(address, started).await {
                return Ok(fallback);
            }
            Ok(ServerEntry {
                name: address.trim().to_string(),
                address: address.trim().to_string(),
                online: true,
                players_online: 0,
                players_max: 0,
                latency_ms: Some(tcp_latency_ms.max(1)),
                motd: Some("TCP reachable (SLP status unavailable)".to_string()),
                version_name: None,
                favicon_base64: None,
            })
        }
    }
}

/// Concurrently pings multiple Minecraft server addresses using a bounded Tokio Semaphore,
/// caching results in memory for 90s unless `force_refresh` is true.
pub async fn ping_servers_batch_with_options(
    addresses: Vec<String>,
    force_refresh: bool,
) -> Vec<ServerEntry> {
    let sem = Arc::new(Semaphore::new(24));
    let tasks = addresses.into_iter().take(100).map(|addr| {
        let permit_sem = sem.clone();
        async move {
            if !force_refresh {
                if let Some(cached) = get_cached_ping(&addr) {
                    return cached;
                }
            }
            let _permit = permit_sem.acquire().await;
            let entry = ping_server(&addr).await.unwrap_or(ServerEntry {
                name: addr.clone(),
                address: addr.clone(),
                online: false,
                players_online: 0,
                players_max: 0,
                latency_ms: None,
                motd: Some("Ping failed".to_string()),
                version_name: None,
                favicon_base64: None,
            });
            store_cached_ping(&addr, &entry);
            entry
        }
    });

    let results = join_all(tasks).await;
    super::server_directory::update_cached_server_stats(&results);
    results
}

/// Concurrently pings multiple Minecraft server addresses using cached results when fresh.
pub async fn ping_servers_batch(addresses: Vec<String>) -> Vec<ServerEntry> {
    ping_servers_batch_with_options(addresses, false).await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_servers_dat_nbt_roundtrip() {
        let input = vec![
            ServerEntry {
                name: "Hypixel".to_string(),
                address: "mc.hypixel.net".to_string(),
                online: true,
                players_online: 42000,
                players_max: 200000,
                latency_ms: Some(120),
                motd: Some("Hypixel Network".to_string()),
                version_name: Some("1.8-1.21".to_string()),
                favicon_base64: Some("data:image/png;base64,AAAA".to_string()),
            },
            ServerEntry {
                name: "Local SMP".to_string(),
                address: "127.0.0.1:25565".to_string(),
                online: false,
                players_online: 0,
                players_max: 20,
                latency_ms: None,
                motd: None,
                version_name: None,
                favicon_base64: None,
            },
        ];

        let encoded = encode_servers_dat_nbt(&input);
        let decoded = decode_servers_dat_nbt(&encoded).expect("NBT decode should succeed");
        assert_eq!(decoded.len(), 2);
        assert_eq!(decoded[0].name, "Hypixel");
        assert_eq!(decoded[0].address, "mc.hypixel.net");
        assert_eq!(
            decoded[0].favicon_base64.as_deref(),
            Some("data:image/png;base64,AAAA")
        );
        assert_eq!(decoded[1].name, "Local SMP");
        assert_eq!(decoded[1].address, "127.0.0.1:25565");
    }

    #[test]
    fn test_decode_servers_dat_nbt_blocks_dos_and_deep_nesting() {
        // 1. Huge list count in empty/short payload
        let mut huge_list = vec![TAG_COMPOUND, 0, 0, TAG_LIST, 0, 7];
        huge_list.extend_from_slice(b"servers");
        huge_list.push(TAG_COMPOUND);
        huge_list.extend_from_slice(&(100_000i32).to_be_bytes());
        assert!(decode_servers_dat_nbt(&huge_list).is_err());

        // 2. Deeply nested compound exceeding MAX_NBT_DEPTH
        let mut deep = vec![TAG_COMPOUND, 0, 0];
        for _ in 0..(MAX_NBT_DEPTH + 5) {
            deep.push(TAG_COMPOUND);
            deep.extend_from_slice(&[0, 1, b'a']);
        }
        deep.push(TAG_END);
        assert!(decode_servers_dat_nbt(&deep).is_err());
    }
}
