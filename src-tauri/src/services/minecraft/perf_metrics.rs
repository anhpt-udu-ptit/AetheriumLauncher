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

    PerfComparisonSummary {
        total_sessions,
        latest,
        baseline,
        launcher_ram_saved_mb,
        prepare_ms_delta,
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
                    if val >= 0.0 && val < 60_000.0 {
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
        let _ = std::fs::remove_dir_all(&dir);
    }
}
