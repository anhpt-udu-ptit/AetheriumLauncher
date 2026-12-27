use crate::models::instance::JvmPreset;
use crate::models::performance::{
    AutoTuneRecommendation, CpuInfo, GpuAdapterInfo, HardwareProfile, PerfPresetId,
    ProcessPriorityLevel,
};
use crate::services::java::required_java_major;

/// Detects host CPU (including Hybrid P-core/E-core layout on Windows), RAM, GPUs (iGPU vs dGPU), and OS.
pub fn detect_hardware_profile() -> HardwareProfile {
    let cpu = detect_cpu_info();
    let (total_ram_mb, available_ram_mb) = detect_memory_mb();
    let gpus = detect_gpus();
    let has_discrete_gpu = gpus.iter().any(|g| g.is_discrete);

    HardwareProfile {
        cpu,
        total_ram_mb,
        available_ram_mb,
        gpus,
        has_discrete_gpu,
        os_name: std::env::consts::OS.to_string(),
        os_arch: std::env::consts::ARCH.to_string(),
        detected_at: chrono::Utc::now().to_rfc3339(),
    }
}

/// Computes a safe, PvP/Client-oriented Auto-Tune recommendation from hardware profile, preset, MC version, and mod count.
pub fn compute_auto_tune(
    profile: &HardwareProfile,
    preset: PerfPresetId,
    mc_version: &str,
    mod_count: usize,
) -> AutoTuneRecommendation {
    let java_major = required_java_major(mc_version);
    let total = profile.total_ram_mb;

    // Reserve at least 3072 MB or 25% of total RAM for Windows + drivers + Discord/OS overhead.
    let os_reserve = (total / 4).max(3072);
    let safe_ceiling = total.saturating_sub(os_reserve).max(1536);

    // Extra RAM allowance for heavily modded instances (capped so GC pauses stay low).
    let mod_bonus: u64 = if mod_count >= 120 {
        2048
    } else if mod_count >= 40 {
        1024
    } else {
        0
    };

    let (base_target, max_cap, render_dist, sim_dist, priority) = match preset {
        PerfPresetId::Potato => (2048u64, 3072u64, 6u32, 5u32, ProcessPriorityLevel::AboveNormal),
        PerfPresetId::Balanced => (
            4096u64 + mod_bonus,
            6144u64 + (mod_bonus / 2),
            10u32,
            8u32,
            ProcessPriorityLevel::AboveNormal,
        ),
        PerfPresetId::CompetitivePvp => (
            // Competitive PvP prioritizes ultra-low 1% low GC pauses over huge heaps.
            3072u64 + mod_bonus,
            6144u64,
            8u32,
            5u32,
            ProcessPriorityLevel::AboveNormal,
        ),
    };

    // Round down to nearest 512 MB step, bounded by safe_ceiling and [1536..max_cap].
    let raw_ram = base_target.min(max_cap).min(safe_ceiling).max(1536);
    let recommended_ram_mb = ((raw_ram / 512) * 512).max(1536) as u32;

    let recommended_jvm_preset = match preset {
        PerfPresetId::Potato => JvmPreset::PvpLowLatency,
        PerfPresetId::Balanced => {
            if java_major >= 21 && recommended_ram_mb >= 4096 {
                JvmPreset::GenerationalZGC
            } else {
                JvmPreset::PvpLowLatency
            }
        }
        PerfPresetId::CompetitivePvp => {
            if java_major >= 21 && recommended_ram_mb >= 3072 {
                JvmPreset::GenerationalZGC
            } else {
                JvmPreset::PvpLowLatency
            }
        }
    };

    let recommended_pin_p_cores = profile.cpu.is_hybrid && profile.cpu.p_core_threads >= 4;
    let recommended_prefer_dgpu = profile.has_discrete_gpu;

    let mut notes = Vec::new();
    if total <= 8192 {
        notes.push(format!(
            "Total RAM {} MB detected — capped heap at {} MB to prevent OS paging & stutter.",
            total, recommended_ram_mb
        ));
    } else {
        notes.push(format!(
            "Heap capped at {} MB (safe ceiling {} MB) to avoid long GC pause spikes.",
            recommended_ram_mb, safe_ceiling
        ));
    }
    if recommended_pin_p_cores {
        notes.push(format!(
            "Hybrid CPU detected ({} P-threads / {} E-threads) — P-Core pinning available.",
            profile.cpu.p_core_threads, profile.cpu.e_core_threads
        ));
    }
    if recommended_prefer_dgpu {
        if let Some(dgpu) = profile.gpus.iter().find(|g| g.is_discrete) {
            notes.push(format!("Discrete GPU detected: {} ({} MB VRAM).", dgpu.name, dgpu.vram_mb));
        }
    }

    let (summary_vi, summary_en) = match preset {
        PerfPresetId::Potato => (
            format!(
                "Chế độ Potato / Máy yếu: {} MB RAM, {:?}, Render {} chunks — tối ưu cho iGPU & RAM thấp.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
            format!(
                "Potato / Low-End preset: {} MB RAM, {:?}, {} render distance — tuned for iGPU & low RAM.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
        ),
        PerfPresetId::Balanced => (
            format!(
                "Chế độ Cân bằng: {} MB RAM, {:?}, Render {} chunks — cân bằng FPS và độ nét.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
            format!(
                "Balanced preset: {} MB RAM, {:?}, {} render distance — balanced FPS and visuals.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
        ),
        PerfPresetId::CompetitivePvp => (
            format!(
                "Chế độ Competitive PvP: {} MB RAM, {:?}, Render {} chunks — tối ưu 1% low FPS & độ trễ thấp.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
            format!(
                "Competitive PvP preset: {} MB RAM, {:?}, {} render distance — tuned for 1% low FPS & minimal GC pause.",
                recommended_ram_mb, recommended_jvm_preset, render_dist
            ),
        ),
    };

    AutoTuneRecommendation {
        preset,
        recommended_ram_mb,
        recommended_jvm_preset,
        recommended_priority: priority,
        recommended_pin_p_cores,
        recommended_prefer_dgpu,
        recommended_render_distance: render_dist,
        recommended_simulation_distance: sim_dist,
        summary_vi,
        summary_en,
        notes,
    }
}

#[cfg(target_os = "windows")]
fn detect_memory_mb() -> (u64, u64) {
    use windows::Win32::System::SystemInformation::{GlobalMemoryStatusEx, MEMORYSTATUSEX};

    let mut status = MEMORYSTATUSEX {
        dwLength: std::mem::size_of::<MEMORYSTATUSEX>() as u32,
        ..Default::default()
    };
    let ok = unsafe { GlobalMemoryStatusEx(&mut status) };
    if ok.is_ok() {
        let total_mb = status.ullTotalPhys / (1024 * 1024);
        let avail_mb = status.ullAvailPhys / (1024 * 1024);
        return (total_mb, avail_mb);
    }
    (8192, 4096)
}

#[cfg(not(target_os = "windows"))]
fn detect_memory_mb() -> (u64, u64) {
    (8192, 4096)
}

#[cfg(target_os = "windows")]
fn read_cpu_brand_registry() -> String {
    use windows::core::PCSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExA, RegQueryValueExA, HKEY, HKEY_LOCAL_MACHINE, KEY_READ,
        REG_VALUE_TYPE,
    };

    let mut hkey = HKEY::default();
    let subkey = b"HARDWARE\\DESCRIPTION\\System\\CentralProcessor\\0\0";
    let value_name = b"ProcessorNameString\0";

    unsafe {
        if RegOpenKeyExA(
            HKEY_LOCAL_MACHINE,
            PCSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
        .is_ok()
        {
            let mut buf = [0u8; 256];
            let mut len = buf.len() as u32;
            let mut kind = REG_VALUE_TYPE::default();
            let res = RegQueryValueExA(
                hkey,
                PCSTR(value_name.as_ptr()),
                None,
                Some(&mut kind),
                Some(buf.as_mut_ptr()),
                Some(&mut len),
            );
            let _ = RegCloseKey(hkey);
            if res.is_ok() && len > 0 {
                let slice = &buf[..(len as usize).min(buf.len())];
                let s = String::from_utf8_lossy(slice)
                    .trim_matches('\0')
                    .trim()
                    .to_string();
                if !s.is_empty() {
                    return s;
                }
            }
        }
    }

    "Unknown x64 CPU".to_string()
}

#[cfg(target_os = "windows")]
fn detect_cpu_info() -> CpuInfo {
    use windows::Win32::System::SystemInformation::{
        GetLogicalProcessorInformationEx, RelationProcessorCore,
        SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX,
    };

    let brand = read_cpu_brand_registry();
    let fallback_threads = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);

    let mut buffer_len: u32 = 0;
    unsafe {
        let _ = GetLogicalProcessorInformationEx(RelationProcessorCore, None, &mut buffer_len);
    }
    if buffer_len == 0 {
        return CpuInfo {
            brand,
            physical_cores: (fallback_threads / 2).max(1),
            logical_threads: fallback_threads,
            is_hybrid: false,
            p_core_threads: fallback_threads,
            e_core_threads: 0,
            p_core_mask: 0,
        };
    }

    // Allocate as u64 so buffer satisfies 8-byte alignment for SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX.
    let aligned_words = (buffer_len as usize).div_ceil(std::mem::size_of::<u64>());
    let mut buffer = vec![0u64; aligned_words];
    let ok = unsafe {
        GetLogicalProcessorInformationEx(
            RelationProcessorCore,
            Some(buffer.as_mut_ptr() as *mut SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX),
            &mut buffer_len,
        )
    };
    if ok.is_err() {
        return CpuInfo {
            brand,
            physical_cores: (fallback_threads / 2).max(1),
            logical_threads: fallback_threads,
            is_hybrid: false,
            p_core_threads: fallback_threads,
            e_core_threads: 0,
            p_core_mask: 0,
        };
    }

    let base_ptr = buffer.as_ptr() as *const u8;
    let total_len = buffer_len as usize;
    let mut cores: Vec<(u8, u64, u32)> = Vec::new();
    let mut offset = 0usize;
    while offset + 8 <= total_len {
        let info = unsafe {
            &*(base_ptr.add(offset) as *const SYSTEM_LOGICAL_PROCESSOR_INFORMATION_EX)
        };
        let entry_size = info.Size as usize;
        if entry_size == 0 || offset + entry_size > total_len {
            break;
        }
        if info.Relationship == RelationProcessorCore {
            let proc = unsafe { &info.Anonymous.Processor };
            let eff_class = proc.EfficiencyClass;
            let mask = if proc.GroupCount > 0 {
                proc.GroupMask[0].Mask as u64
            } else {
                0u64
            };
            let threads_in_core = mask.count_ones();
            cores.push((eff_class, mask, threads_in_core));
        }
        offset += entry_size;
    }

    if cores.is_empty() {
        return CpuInfo {
            brand,
            physical_cores: (fallback_threads / 2).max(1),
            logical_threads: fallback_threads,
            is_hybrid: false,
            p_core_threads: fallback_threads,
            e_core_threads: 0,
            p_core_mask: 0,
        };
    }

    let physical_cores = cores.len() as u32;
    let logical_threads: u32 = cores.iter().map(|c| c.2).sum();
    let max_eff = cores.iter().map(|c| c.0).max().unwrap_or(0);
    let min_eff = cores.iter().map(|c| c.0).min().unwrap_or(0);
    let is_hybrid = max_eff > min_eff;

    let mut p_core_threads = 0u32;
    let mut e_core_threads = 0u32;
    let mut p_core_mask = 0u64;

    if is_hybrid {
        for (eff, mask, threads) in &cores {
            if *eff == max_eff {
                p_core_threads += *threads;
                p_core_mask |= *mask;
            } else {
                e_core_threads += *threads;
            }
        }
    } else {
        p_core_threads = logical_threads;
        for (_, mask, _) in &cores {
            p_core_mask |= *mask;
        }
    }

    CpuInfo {
        brand,
        physical_cores,
        logical_threads: logical_threads.max(fallback_threads),
        is_hybrid,
        p_core_threads,
        e_core_threads,
        p_core_mask,
    }
}

#[cfg(not(target_os = "windows"))]
fn detect_cpu_info() -> CpuInfo {
    let threads = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    CpuInfo {
        brand: "Generic CPU".to_string(),
        physical_cores: (threads / 2).max(1),
        logical_threads: threads,
        is_hybrid: false,
        p_core_threads: threads,
        e_core_threads: 0,
        p_core_mask: 0,
    }
}

fn vendor_name_from_pci_id(vendor_id: u32) -> &'static str {
    match vendor_id {
        0x10DE => "NVIDIA",
        0x1002 | 0x1022 => "AMD",
        0x8086 => "Intel",
        0x1414 => "Microsoft",
        _ => "Other",
    }
}

#[cfg(target_os = "windows")]
fn detect_gpus() -> Vec<GpuAdapterInfo> {
    use windows::Win32::Graphics::Dxgi::{
        CreateDXGIFactory1, IDXGIFactory1, DXGI_ADAPTER_FLAG_SOFTWARE,
    };

    let mut gpus = Vec::new();
    let Ok(factory) = (unsafe { CreateDXGIFactory1::<IDXGIFactory1>() }) else {
        return gpus;
    };

    let mut idx = 0u32;
    while let Ok(adapter) = unsafe { factory.EnumAdapters1(idx) } {
        idx += 1;
        if let Ok(desc) = unsafe { adapter.GetDesc1() } {
            // Skip Microsoft Basic Render Driver / software adapters.
            if (desc.Flags & (DXGI_ADAPTER_FLAG_SOFTWARE.0 as u32)) != 0 {
                continue;
            }
            let end = desc
                .Description
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(desc.Description.len());
            let name = String::from_utf16_lossy(&desc.Description[..end])
                .trim()
                .to_string();
            let vendor_id = desc.VendorId;
            let vendor = vendor_name_from_pci_id(vendor_id).to_string();
            let vram_mb = (desc.DedicatedVideoMemory as u64) / (1024 * 1024);
            let name_lower = name.to_ascii_lowercase();

            // Heuristic: NVIDIA/AMD with >= 1024 MB dedicated VRAM (excluding Radeon Graphics APU names when VRAM <= 1024)
            // or Intel Arc discrete GPUs.
            let is_intel_arc = vendor_id == 0x8086 && name_lower.contains("arc") && vram_mb >= 2048;
            let is_discrete = match vendor_id {
                0x10DE => vram_mb >= 512,
                0x1002 => {
                    vram_mb >= 1536
                        || (vram_mb >= 1024
                            && !name_lower.contains("radeon(tm) graphics")
                            && !name_lower.contains("vega"))
                }
                0x8086 => is_intel_arc,
                _ => vram_mb >= 2048,
            };

            gpus.push(GpuAdapterInfo {
                name,
                vendor,
                vendor_id,
                vram_mb,
                is_discrete,
            });
        }
    }

    gpus
}

#[cfg(not(target_os = "windows"))]
fn detect_gpus() -> Vec<GpuAdapterInfo> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_profile(ram_mb: u64, is_hybrid: bool, p_threads: u32, dgpu: bool) -> HardwareProfile {
        HardwareProfile {
            cpu: CpuInfo {
                brand: "Test CPU".to_string(),
                physical_cores: 8,
                logical_threads: 16,
                is_hybrid,
                p_core_threads: p_threads,
                e_core_threads: if is_hybrid { 8 } else { 0 },
                p_core_mask: if is_hybrid { 0xFF } else { 0xFFFF },
            },
            total_ram_mb: ram_mb,
            available_ram_mb: ram_mb / 2,
            gpus: if dgpu {
                vec![GpuAdapterInfo {
                    name: "NVIDIA GeForce RTX 4060".to_string(),
                    vendor: "NVIDIA".to_string(),
                    vendor_id: 0x10DE,
                    vram_mb: 8192,
                    is_discrete: true,
                }]
            } else {
                vec![GpuAdapterInfo {
                    name: "Intel UHD Graphics".to_string(),
                    vendor: "Intel".to_string(),
                    vendor_id: 0x8086,
                    vram_mb: 128,
                    is_discrete: false,
                }]
            },
            has_discrete_gpu: dgpu,
            os_name: "windows".to_string(),
            os_arch: "x86_64".to_string(),
            detected_at: "2026-01-01T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn test_autotune_low_ram_igpu() {
        let p4 = mock_profile(4096, false, 4, false);
        let rec4 = compute_auto_tune(&p4, PerfPresetId::Potato, "1.8.9", 0);
        assert_eq!(rec4.recommended_ram_mb, 1536);
        assert!(!rec4.recommended_prefer_dgpu);
        assert_eq!(rec4.recommended_jvm_preset, JvmPreset::PvpLowLatency);

        let p8 = mock_profile(8192, false, 8, false);
        let rec8 = compute_auto_tune(&p8, PerfPresetId::Balanced, "1.21.4", 10);
        assert!(rec8.recommended_ram_mb <= 5120);
        assert!(rec8.recommended_ram_mb >= 3072);
    }

    #[test]
    fn test_autotune_16gb_and_32gb_pvp_caps_ram() {
        let p16 = mock_profile(16384, true, 12, true);
        let rec_pvp = compute_auto_tune(&p16, PerfPresetId::CompetitivePvp, "1.21.4", 15);
        assert_eq!(rec_pvp.recommended_ram_mb, 3072);
        assert_eq!(rec_pvp.recommended_jvm_preset, JvmPreset::GenerationalZGC);
        assert!(rec_pvp.recommended_pin_p_cores);
        assert!(rec_pvp.recommended_prefer_dgpu);

        // Even on 32 GB RAM with 150 mods, Competitive PvP must stay <= 6144 MB to prevent GC spikes.
        let p32 = mock_profile(32768, true, 16, true);
        let rec32 = compute_auto_tune(&p32, PerfPresetId::CompetitivePvp, "1.21.4", 150);
        assert!(rec32.recommended_ram_mb <= 6144);
        assert_eq!(rec32.recommended_ram_mb, 5120);
    }
}
