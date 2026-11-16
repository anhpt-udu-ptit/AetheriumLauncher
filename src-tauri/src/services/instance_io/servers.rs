use std::path::Path;
use std::time::{Duration, Instant};

use serde_json::Value;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use crate::error::{AppError, AppResult};
use crate::models::instance::ServerEntry;

/// Loads saved favorite servers from `instances/{id}/servers.json`.
pub fn list_servers(instance_dir: &Path) -> AppResult<Vec<ServerEntry>> {
    let path = instance_dir.join("servers.json");
    if !path.is_file() {
        return Ok(Vec::new());
    }
    let raw = std::fs::read_to_string(&path)?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    let servers: Vec<ServerEntry> = serde_json::from_str(&raw)?;
    Ok(servers)
}

/// Saves favorite servers to `instances/{id}/servers.json`.
pub fn save_servers(instance_dir: &Path, servers: &[ServerEntry]) -> AppResult<()> {
    std::fs::create_dir_all(instance_dir)?;
    let path = instance_dir.join("servers.json");
    let json = serde_json::to_string_pretty(servers)?;
    std::fs::write(&path, json)?;
    Ok(())
}

fn parse_host_port(address: &str) -> AppResult<(String, u16)> {
    let trimmed = address.trim();
    if trimmed.is_empty() {
        return Err(AppError::from("Server address cannot be empty"));
    }

    // Handle bracketed IPv6 e.g. [::1]:25565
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

fn write_varint(buf: &mut Vec<u8>, mut value: i32) {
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
        let _ = &mut value;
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
        let mut byte_buf = [0u8; 1];
        reader.read_exact(&mut byte_buf).await?;
        let read = byte_buf[0];
        let value = (read & 0x7F) as i32;
        result |= value << (7 * num_read);
        num_read += 1;
        if num_read > 5 {
            return Err(AppError::from("VarInt too big"));
        }
        if (read & 0x80) == 0 {
            break;
        }
    }
    Ok(result)
}

fn extract_motd_text(desc: &Value) -> Option<String> {
    match desc {
        Value::String(s) => Some(s.trim().to_string()),
        Value::Object(map) => {
            let mut text = map
                .get("text")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            if let Some(Value::Array(extra)) = map.get("extra") {
                for item in extra {
                    if let Some(sub) = extract_motd_text(item) {
                        text.push_str(&sub);
                    }
                }
            }
            let cleaned = text.trim().to_string();
            if cleaned.is_empty() {
                None
            } else {
                Some(cleaned)
            }
        }
        _ => None,
    }
}

/// Pings a Minecraft server using the TCP Server List Ping (SLP) protocol (`0x00` handshake + status request).
pub async fn ping_server(address: &str) -> AppResult<ServerEntry> {
    let (host, port) = parse_host_port(address)?;
    let target = format!("{}:{}", host, port);
    let started = Instant::now();

    let connect_res = tokio::time::timeout(Duration::from_secs(4), TcpStream::connect(&target)).await;
    let mut stream = match connect_res {
        Ok(Ok(s)) => s,
        Ok(Err(e)) => {
            return Ok(ServerEntry {
                name: address.trim().to_string(),
                address: address.trim().to_string(),
                online: false,
                players_online: 0,
                players_max: 0,
                latency_ms: None,
                motd: Some(format!("Offline ({})", e)),
            });
        }
        Err(_) => {
            return Ok(ServerEntry {
                name: address.trim().to_string(),
                address: address.trim().to_string(),
                online: false,
                players_online: 0,
                players_max: 0,
                latency_ms: None,
                motd: Some("Connection timed out".to_string()),
            });
        }
    };

    let tcp_latency_ms = started.elapsed().as_millis() as u64;

    // Build 0x00 Handshake packet
    let mut handshake_body = Vec::new();
    write_varint(&mut handshake_body, 0x00); // Packet ID
    write_varint(&mut handshake_body, 765); // Protocol version (1.20.4+, widely accepted for status)
    write_mc_string(&mut handshake_body, &host);
    handshake_body.extend_from_slice(&port.to_be_bytes());
    write_varint(&mut handshake_body, 1); // Next state: 1 = Status

    let mut handshake_packet = Vec::new();
    write_varint(&mut handshake_packet, handshake_body.len() as i32);
    handshake_packet.extend_from_slice(&handshake_body);

    // Status Request packet: length 1, packet ID 0x00
    let status_request = [0x01u8, 0x00u8];

    let slp_result: AppResult<(u32, u32, Option<String>)> = tokio::time::timeout(
        Duration::from_secs(4),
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

            Ok((players_online, players_max, motd))
        },
    )
    .await
    .map_err(|_| AppError::from("SLP read timed out"))
    .and_then(|r| r);

    match slp_result {
        Ok((players_online, players_max, motd)) => Ok(ServerEntry {
            name: address.trim().to_string(),
            address: address.trim().to_string(),
            online: true,
            players_online,
            players_max,
            latency_ms: Some(tcp_latency_ms.max(1)),
            motd,
        }),
        Err(_) => Ok(ServerEntry {
            name: address.trim().to_string(),
            address: address.trim().to_string(),
            online: true,
            players_online: 0,
            players_max: 0,
            latency_ms: Some(tcp_latency_ms.max(1)),
            motd: Some("TCP reachable (SLP status unavailable)".to_string()),
        }),
    }
}
