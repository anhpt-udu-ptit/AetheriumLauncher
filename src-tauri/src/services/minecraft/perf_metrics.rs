use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::error::AppResult;
use crate::models::performance::LaunchSessionMetrics;

const MAX_METRICS_HISTORY: usize = 20;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerfComparisonSummary {
    pub total_sessions: usize,
    pub latest: Option<LaunchSessionMetrics>,
    pub baseline: Option<LaunchSessionMetrics>,
    pub launcher_ram_saved_mb: Option<i64>,
    pub prepare_ms_delta: Option<i64>,
    #[serde(default)]
    pub gc_pause_delta_ms: Option<f64>,
    #[serde(default)]
    pub bottleneck_code: String,
    #[serde(default)]
    pub bottleneck_vi: String,
    #[serde(default)]
    pub bottleneck_en: String,
}

fn diagnose_bottleneck(latest: Option<&LaunchSessionMetrics>) -> (String, String, String) {
    let Some(m) = latest else {
        return (
            "insufficient_data".to_string(),
            "Chưa có dữ liệu phiên chơi để chẩn đoán.".to_string(),
            "Not enough session data to diagnose bottlenecks yet.".to_string(),
        );
    };

    if m.gc_max_pause_ms.is_some_and(|p| p >= 50.0) || m.gc_pause_count >= 40 {
        return (
            "gc_stutter".to_string(),
            "Nghẽn GC / Giật khựng RAM: Khuyên dùng Generational ZGC (Java 21+) hoặc PvP Low-Latency G1GC và tránh cấp dư thừa RAM.".to_string(),
            "GC Stutter Bottleneck: Switch to Generational ZGC (Java 21+) or PvP Low-Latency G1GC and avoid excessive RAM allocation.".to_string(),
        );
    }

    if m.ram_allocated_mb > 0 && m.game_ram_peak_mb >= (m.ram_allocated_mb as u64 * 92 / 100) {
        return (
            "ram_pressure".to_string(),
            "Áp lực RAM cao (>=92% mức cấp): Nên tăng thêm 1–2 GB RAM cho Instance này.".to_string(),
            "High RAM Pressure (>=92% allocated): Increase allocated RAM by 1–2 GB for this instance.".to_string(),
        );
    }

    if m.prepare_ms >= 5000 {
        return (
            "slow_prepare".to_string(),
            "Chuẩn bị khởi chạy chậm (>5s): Kiểm tra ổ đĩa / thư mục data_root trên SSD.".to_string(),
            "Slow Launch Preparation (>5s): Move data_root to an SSD for faster startup.".to_string(),
        );
    }

    (
        "healthy".to_string(),
        "Khung hình & GC ổn định (Không phát hiện nghẽn GC/RAM).".to_string(),
        "Healthy frame pacing & GC pauses (no GC/RAM bottleneck detected).".to_string(),
    )
}

fn metrics_path(instance_dir: &Path) -> std::path::PathBuf {
    instance_dir.join("perf_metrics.json")
}

pub fn load_session_metrics(instance_dir: &Path) -> Vec<LaunchSessionMetrics> {
    let p = metrics_path(instance_dir);
    std::fs::read_to_string(p)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

pub fn record_session_metrics(
    instance_dir: &Path,
    metrics: LaunchSessionMetrics,
) -> AppResult<Vec<LaunchSessionMetrics>> {
    std::fs::create_dir_all(instance_dir)?;
    let mut history = load_session_metrics(instance_dir);
    history.push(metrics);
    if history.len() > MAX_METRICS_HISTORY {
        let excess = history.len() - MAX_METRICS_HISTORY;
        history.drain(0..excess);
    }
    let raw = serde_json::to_string_pretty(&history)?;
    std::fs::write(metrics_path(instance_dir), raw)?;
    Ok(history)
}

pub fn compute_perf_comparison(instance_dir: &Path) -> PerfComparisonSummary {
    let history = load_session_metrics(instance_dir);
    let total_sessions = history.len();
    let latest = history.last().cloned();
    // Baseline: prefer earliest Standard/fallback session, otherwise earliest session when >= 2 exist.
    let baseline = if history.len() >= 2 {
        history
            .iter()
            .find(|m| m.jvm_preset == "Standard" || m.safe_fallback_active)
            .or_else(|| history.first())
            .cloned()
    } else {
        None
    };

    let launcher_ram_saved_mb = latest.as_ref().and_then(|m| {
        m.launcher_ram_hibernated_mb
            .map(|hib| (m.launcher_ram_before_mb as i64) - (hib as i64))
    });

    let prepare_ms_delta = match (&latest, &baseline) {
        (Some(l), Some(b)) => Some((l.prepare_ms as i64) - (b.prepare_ms as i64)),
        _ => None,
    };

    let gc_pause_delta_ms = match (&latest, &baseline) {
        (Some(l), Some(b)) => match (l.gc_max_pause_ms, b.gc_max_pause_ms) {
            (Some(lg), Some(bg)) => Some(lg - bg),
            _ => None,
        },
        _ => None,
    };

    let (bottleneck_code, bottleneck_vi, bottleneck_en) = diagnose_bottleneck(latest.as_ref());

    PerfComparisonSummary {
        total_sessions,
        latest,
        baseline,
        launcher_ram_saved_mb,
        prepare_ms_delta,
        gc_pause_delta_ms,
        bottleneck_code,
        bottleneck_vi,
        bottleneck_en,
    }
}

/// Parses pause count and maximum pause time (ms) from a JVM unified GC log (`-Xlog:gc*`).
pub fn parse_gc_log_stats(gc_log_path: &Path) -> (u32, Option<f64>) {
    let Ok(content) = std::fs::read_to_string(gc_log_path) else {
        return (0, None);
    };

    let mut count = 0u32;
    let mut max_ms: Option<f64> = None;

    for line in content.lines() {
        if !line.contains("Pause") && !line.contains("ms") {
            continue;
        }
        // Look for tokens ending in "ms" such as "12.345ms"
        for token in line.split_whitespace() {
            if let Some(num_str) = token.strip_suffix("ms") {
                if let Ok(val) = num_str.trim_matches(|c: char| !c.is_ascii_digit() && c != '.').parse::<f64>() {
                    if (0.0..60_000.0).contains(&val) {
                        count += 1;
                        max_ms = Some(max_ms.map_or(val, |prev| prev.max(val)));
                        break;
                    }
                }
            }
        }
    }

    (count, max_ms)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ring_buffer_and_comparison() {
        let dir = std::env::temp_dir().join(format!("mc_perf_test_{}", uuid::Uuid::new_v4().simple()));
        for i in 0..25 {
            let m = LaunchSessionMetrics {
                session_id: format!("s-{}", i),
                timestamp: "2026-01-01T00:00:00Z".to_string(),
                instance_id: "inst-1".to_string(),
                preset_used: if i == 0 { "Standard".to_string() } else { "CompetitivePvp".to_string() },
                jvm_preset: if i == 0 { "Standard".to_string() } else { "GenerationalZGC".to_string() },
                ram_allocated_mb: 4096,
                safe_fallback_active: false,
                prepare_ms: 1200 - (i as u64 * 10),
                time_to_window_ms: Some(4500),
                launcher_ram_before_mb: 180,
                launcher_ram_hibernated_mb: Some(42),
                game_ram_peak_mb: 2400,
                gc_pause_count: 3,
                gc_max_pause_ms: Some(4.2),
                exit_code: 0,
            };
            let _ = record_session_metrics(&dir, m).unwrap();
        }
        let summary = compute_perf_comparison(&dir);
        assert_eq!(summary.total_sessions, MAX_METRICS_HISTORY);
        assert_eq!(summary.launcher_ram_saved_mb, Some(138));
        assert!(summary.prepare_ms_delta.unwrap_or(0) < 0);
        assert_eq!(summary.bottleneck_code, "healthy");
        assert_eq!(summary.gc_pause_delta_ms, Some(0.0));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
