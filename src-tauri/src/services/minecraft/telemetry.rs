use serde::{Deserialize, Serialize};
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

use crate::error::{AppError, AppResult};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProcessTelemetry {
    pub pid: u32,
    pub running: bool,
    pub memory_mb: u64,
}

/// Inspects whether a Minecraft process PID is still running and its current Working Set RAM in MB.
/// On Windows, uses native Win32 APIs (`OpenProcess` + `K32GetProcessMemoryInfo`) with zero subprocess spawning.
pub fn get_process_telemetry(pid: u32) -> ProcessTelemetry {
    if pid == 0 {
        return ProcessTelemetry {
            pid,
            running: false,
            memory_mb: 0,
        };
    }

    #[cfg(target_os = "windows")]
    {
        use windows::Win32::Foundation::CloseHandle;
        use windows::Win32::System::ProcessStatus::{
            K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
        };
        use windows::Win32::System::Threading::{
            GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_VM_READ,
        };

        const STILL_ACTIVE: u32 = 259;

        let Ok(handle) = (unsafe {
            OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, false, pid)
        }) else {
            return ProcessTelemetry {
                pid,
                running: false,
                memory_mb: 0,
            };
        };

        let mut exit_code: u32 = 0;
        let running = unsafe { GetExitCodeProcess(handle, &mut exit_code) }.is_ok()
            && exit_code == STILL_ACTIVE;

        let mut mem_mb = 0u64;
        if running {
            let mut counters = PROCESS_MEMORY_COUNTERS {
                cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                ..Default::default()
            };
            if unsafe {
                K32GetProcessMemoryInfo(
                    handle,
                    &mut counters,
                    std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
                )
            }
            .as_bool()
            {
                mem_mb = (counters.WorkingSetSize as u64) / (1024 * 1024);
            }
        }

        unsafe {
            let _ = CloseHandle(handle);
        }

        ProcessTelemetry {
            pid,
            running,
            memory_mb: mem_mb,
        }
    }

    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(out) = Command::new("ps")
            .args(["-p", &pid.to_string(), "-o", "rss="])
            .output()
        {
            if out.status.success() {
                let txt = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if let Ok(kb) = txt.parse::<u64>() {
                    return ProcessTelemetry {
                        pid,
                        running: true,
                        memory_mb: kb / 1024,
                    };
                }
            }
        }
        ProcessTelemetry {
            pid,
            running: false,
            memory_mb: 0,
        }
    }
}

/// Returns the current Working Set memory (MB) of the Launcher process itself.
pub fn get_launcher_memory_mb() -> u64 {
    #[cfg(target_os = "windows")]
    {
        use windows::Win32::System::ProcessStatus::{
            K32GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS,
        };
        use windows::Win32::System::Threading::GetCurrentProcess;

        let mut counters = PROCESS_MEMORY_COUNTERS {
            cb: std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
            ..Default::default()
        };
        let ok = unsafe {
            K32GetProcessMemoryInfo(
                GetCurrentProcess(),
                &mut counters,
                std::mem::size_of::<PROCESS_MEMORY_COUNTERS>() as u32,
            )
        };
        if ok.as_bool() {
            return (counters.WorkingSetSize as u64) / (1024 * 1024);
        }
        0
    }
    #[cfg(not(target_os = "windows"))]
    {
        0
    }
}

/// Terminates a running Minecraft process tree by PID.
pub fn stop_process_by_pid(pid: u32) -> AppResult<()> {
    if pid == 0 {
        return Err(AppError::from("Invalid PID"));
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("taskkill");
        cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
        cmd.creation_flags(CREATE_NO_WINDOW);
        let status = cmd.status()?;
        if !status.success() {
            return Err(AppError::from(format!("Failed to terminate PID {}", pid)));
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    {
        let status = Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()?;
        if !status.success() {
            return Err(AppError::from(format!("Failed to terminate PID {}", pid)));
        }
        Ok(())
    }
}
