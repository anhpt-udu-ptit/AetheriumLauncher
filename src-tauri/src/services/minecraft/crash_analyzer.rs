use std::collections::BTreeSet;
use std::path::Path;

use crate::models::manifest::CrashAnalysisReport;

/// Analyze game logs (and optionally recent crash-report / latest.log files inside `instance_dir`)
/// to produce a bilingual diagnostic report with offending mod detection.
pub fn analyze_crash_log(
    exit_code: i32,
    log_lines: &[String],
    instance_dir: &Path,
) -> CrashAnalysisReport {
    let owned_lines: Vec<String>;
    let lines: &[String] = if log_lines.is_empty() {
        owned_lines = read_fallback_logs(instance_dir);
        &owned_lines
    } else {
        log_lines
    };

    let full_text = lines.join("\n");
    let lower = full_text.to_lowercase();
    let offending_mods = extract_offending_mods(lines);
    let raw_excerpt = extract_raw_excerpt(lines);

    // 0. JVM / GC Flag Error (triggers Safe Fallback Mode on next launch)
    if lower.contains("unrecognized vm option")
        || lower.contains("unrecognized option:")
        || lower.contains("conflicting collector combinations")
        || lower.contains("could not create the java virtual machine")
        || lower.contains("error occurred during initialization of vm")
        || lower.contains("improperly specified vm option")
        || lower.contains("invalid initial heap size")
        || lower.contains("could not reserve enough space")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "JVM_FLAG_ERROR".to_string(),
            summary_vi: "Lỗi cờ JVM/GC hoặc cấu hình bộ nhớ không tương thích với phiên bản Java hiện tại. Chế độ An toàn (Safe Fallback) đã được kích hoạt cho lần chạy tiếp theo.".to_string(),
            summary_en: "Incompatible JVM/GC flag or heap configuration detected. Safe Fallback Mode has been armed for the next launch.".to_string(),
            causes: vec![
                "JVM rejected one or more GC/VM options or failed to reserve initial heap space".to_string(),
                "Experimental flag incompatible with the selected Java build or conflicting collector flags".to_string(),
            ],
            recommendations: vec![
                "Nhấn CHƠI lại — Launcher sẽ tự động dùng Safe Fallback Mode (G1GC tiêu chuẩn) / Press PLAY again to launch automatically in Safe Fallback Mode.".to_string(),
                "Kiểm tra lại Custom JVM Args hoặc chuyển sang Preset 'PvpLowLatency' / 'Standard' / Review Custom JVM Args or switch to PvpLowLatency / Standard preset.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: true,
        };
    }

    // 1. Java class version mismatch (UnsupportedClassVersionError)
    if lower.contains("unsupportedclassversionerror")
        || lower.contains("compiled by a more recent version of the java runtime")
        || lower.contains("unsupported major.minor version")
    {
        let required_java = detect_required_java_from_class_version(&full_text);
        let java_hint_vi = required_java
            .map(|v| format!(" (cần Java {} trở lên)", v))
            .unwrap_or_default();
        let java_hint_en = required_java
            .map(|v| format!(" (requires Java {} or newer)", v))
            .unwrap_or_default();

        return CrashAnalysisReport {
            error_code: exit_code,
            category: "JAVA_VERSION_MISMATCH".to_string(),
            summary_vi: format!(
                "Phiên bản Java hiện tại không tương thích với Minecraft hoặc mod đang cài{}.",
                java_hint_vi
            ),
            summary_en: format!(
                "The current Java runtime is too old for this Minecraft version or installed mods{}.",
                java_hint_en
            ),
            causes: vec![
                "java.lang.UnsupportedClassVersionError detected in runtime log".to_string(),
                format!(
                    "Class file requires newer JVM bytecode support{}",
                    java_hint_en
                ),
            ],
            recommendations: vec![
                match required_java {
                    Some(v) => format!("Chuyển sang Java {} trong Cài đặt Instance hoặc tải tự động tại Cài đặt / Switch to Java {} in Instance or Settings.", v, v),
                    None => "Chọn Java 17 (MC 1.18–1.20.4) hoặc Java 21 (MC 1.20.5+) trong Cài đặt / Switch to Java 17 or Java 21 in Settings.".to_string(),
                },
                "Kiểm tra lại đường dẫn Java tùy chỉnh nếu bạn đã ghi đè mặc định / Clear custom Java path override if outdated.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 2. OutOfMemoryError
    if lower.contains("outofmemoryerror")
        || lower.contains("java heap space")
        || lower.contains("gc overhead limit exceeded")
        || lower.contains("there is insufficient memory for the java runtime")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "OUT_OF_MEMORY".to_string(),
            summary_vi: "Minecraft bị tràn bộ nhớ RAM (OutOfMemoryError) khi tải modpack hoặc thế giới.".to_string(),
            summary_en: "Minecraft ran out of allocated JVM memory (OutOfMemoryError).".to_string(),
            causes: vec![
                "Allocated -Xmx RAM is insufficient for loaded mods/resource packs/render distance".to_string(),
                "Java Heap Space or GC Overhead Limit exceeded".to_string(),
            ],
            recommendations: vec![
                "Tăng mức RAM cấp phát (ví dụ lên 4096 MB – 8192 MB) trong cấu hình Instance / Increase RAM allocation (e.g., 4096–8192 MB).".to_string(),
                "Sử dụng Preset JVM 'AikarG1GC' hoặc 'GenerationalZGC' (Java 21+) để tối ưu thu gom rác / Use AikarG1GC or GenerationalZGC preset.".to_string(),
                "Tắt bớt các ứng dụng nặng khác hoặc giảm Render Distance / Close background apps or lower render distance.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    if exit_code == 0 {
        return CrashAnalysisReport {
            error_code: 0,
            category: "NORMAL_EXIT".to_string(),
            summary_vi: "Minecraft đã đóng bình thường (mã thoát 0).".to_string(),
            summary_en: "Minecraft exited normally (exit code 0).".to_string(),
            causes: vec![],
            recommendations: vec![],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 3. Mixin Apply / Transformer Conflict
    if lower.contains("mixinapplyerror")
        || lower.contains("mixintransformererror")
        || lower.contains("mixinprepareerror")
        || lower.contains("critical injection failure")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "MIXIN_CONFLICT".to_string(),
            summary_vi: "Xung đột Mixin giữa các mod hoặc giữa mod với phiên bản Minecraft/Loader.".to_string(),
            summary_en: "A Mixin injection or transformation conflict occurred between mods or game bytecode.".to_string(),
            causes: vec![
                "MixinApplyError / MixinTransformerError during class transformation".to_string(),
                "Two mods modify the same Minecraft class incompatibly or target a different MC version".to_string(),
            ],
            recommendations: vec![
                "Kiểm tra danh sách mod nghi vấn bên dưới và thử tạm tắt từng mod trong tab Mods / Disable suspected mods temporarily to isolate the conflict.".to_string(),
                "Cập nhật toàn bộ mod lên bản mới nhất khớp với phiên bản Minecraft / Batch update mods to match the exact MC & loader version.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 4. Mod resolution / missing dependency errors
    if lower.contains("modresolutionexception")
        || lower.contains("missingmodsexception")
        || lower.contains("formattedexception")
        || lower.contains("modloadingexception")
        || lower.contains("incompatible mods found")
        || lower.contains("missing or unsupported mandatory dependencies")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "MOD_DEPENDENCY_ERROR".to_string(),
            summary_vi: "Thiếu mod phụ thuộc (dependency) hoặc phiên bản mod không tương thích với Loader/Minecraft.".to_string(),
            summary_en: "Missing required mod dependencies or incompatible mod/loader versions detected.".to_string(),
            causes: vec![
                "Mod loader failed dependency resolution (ModResolutionException / MissingModsException)".to_string(),
                "A required library mod (e.g., Fabric API, Architectury, GeckoLib, Kotlin) is missing or outdated".to_string(),
            ],
            recommendations: vec![
                "Tìm và cài mod phụ thuộc còn thiếu trên tab Modrinth / Install the required dependency mod from Content Browser.".to_string(),
                "Đảm bảo mọi file .jar trong thư mục mods đúng với Loader (Fabric/Forge/NeoForge/Quilt) và phiên bản MC / Verify all mods match the instance loader and MC version.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 4.5 Missing / wrong-architecture LWJGL or JNI native libraries (UnsatisfiedLinkError)
    if lower.contains("unsatisfiedlinkerror")
        || lower.contains("failed to locate library")
        || lower.contains("can't load amd 64-bit .dll")
        || lower.contains("can't load ia 32-bit .dll")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "NATIVE_LIBRARY_ERROR".to_string(),
            summary_vi: "Không tìm thấy hoặc sai kiến trúc thư viện native (LWJGL .dll).".to_string(),
            summary_en: "Failed to locate or load native LWJGL/JNI library (.dll).".to_string(),
            causes: vec![
                "Missing native DLL in java.library.path / org.lwjgl.system.SharedLibraryExtractPath".to_string(),
                "Native library architecture mismatch with selected Java runtime (x64 vs x86/ARM64)".to_string(),
            ],
            recommendations: vec![
                "Khởi chạy lại Instance để tự động đồng bộ lại thư viện native (natives/java, natives/lwjgl) và classpath đúng kiến trúc / Relaunch the instance to re-extract architecture-matched natives cleanly.".to_string(),
                "Kiểm tra Java Runtime đang chọn đúng bản 64-bit (x64) khớp với hệ điều hành / Verify the selected Java runtime matches your Windows CPU architecture.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 4.6 Invalid Java executable / Win32 CreateProcess error=193 (e.g. pointing to JDK `release` file)
    if lower.contains("createprocess error=193")
        || lower.contains("not a valid win32 application")
    {
        let is_lwjgl3ify = lower.contains("lwjgl3ify") || lower.contains("relauncher");
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "JAVA_EXECUTABLE_INVALID".to_string(),
            summary_vi: if is_lwjgl3ify {
                "lwjgl3ify Relauncher đang trỏ nhầm tới tệp không phải file chạy Java (ví dụ tệp `release` thay vì `bin\\java.exe`).".to_string()
            } else {
                "Đường dẫn Java thực thi không hợp lệ (CreateProcess error=193, không phải file .exe hợp lệ trên Windows).".to_string()
            },
            summary_en: if is_lwjgl3ify {
                "lwjgl3ify Relauncher is configured with a non-executable Java path (such as the `release` metadata file instead of `bin\\java.exe`).".to_string()
            } else {
                "Configured Java path is not a valid Windows executable (CreateProcess error=193).".to_string()
            },
            causes: vec![
                "CreateProcess error=193 (%1 is not a valid Win32 application)".to_string(),
                if is_lwjgl3ify {
                    "config/lwjgl3ify-relauncher.json points to a non-executable file like `release` instead of `bin\\java.exe`".to_string()
                } else {
                    "Custom java_path points to a text/metadata file or corrupted binary instead of javaw.exe/java.exe".to_string()
                },
            ],
            recommendations: vec![
                "Nhấn CHƠI lại — Launcher sẽ tự động sửa `config/lwjgl3ify-relauncher.json` sang `bin\\java.exe` (Java 17+) / Press PLAY again so Launcher auto-repairs the Java executable path.".to_string(),
                "Đảm bảo đường dẫn Java trỏ tới `bin\\javaw.exe` hoặc `bin\\java.exe`, không chọn tệp `release` / Ensure Java path ends with `bin\\java.exe` or `bin\\javaw.exe`.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 5. LWJGL / OpenGL / GPU driver crash
    if lower.contains("glfw error")
        || lower.contains("pixel format not accelerated")
        || lower.contains("driver does not appear to support opengl")
        || lower.contains("nvoglv64.dll")
        || lower.contains("atio6axx.dll")
        || lower.contains("ig75icd64.dll")
    {
        return CrashAnalysisReport {
            error_code: exit_code,
            category: "GRAPHICS_DRIVER_ERROR".to_string(),
            summary_vi: "Lỗi khởi tạo đồ họa OpenGL/LWJGL hoặc xung đột driver GPU.".to_string(),
            summary_en: "Graphics initialization (LWJGL/OpenGL) or GPU driver access violation occurred.".to_string(),
            causes: vec![
                "GLFW / OpenGL context creation failed or native GPU driver crashed".to_string(),
                "Outdated graphics driver or incompatible shader/rendering mod".to_string(),
            ],
            recommendations: vec![
                "Cập nhật driver card đồ họa (NVIDIA/AMD/Intel) lên phiên bản mới nhất / Update your GPU drivers.".to_string(),
                "Thử tắt shader pack hoặc đặt độ phân giải cửa sổ mặc định (1280x720) / Disable heavy shaders or reset window resolution.".to_string(),
            ],
            offending_mods,
            raw_excerpt,
            is_jvm_or_early_crash: false,
        };
    }

    // 5. LWJGL / OpenGL / GPU driver crash already checked above.

    CrashAnalysisReport {
        error_code: exit_code,
        category: "UNKNOWN_CRASH".to_string(),
        summary_vi: format!(
            "Minecraft bị thoát đột ngột với mã lỗi {}. Kiểm tra nhật ký chi tiết bên dưới.",
            exit_code
        ),
        summary_en: format!(
            "Minecraft exited unexpectedly with code {}. Inspect the log excerpt below.",
            exit_code
        ),
        causes: vec![format!("Process terminated with non-zero exit code {}", exit_code)],
        recommendations: vec![
            "Xem lại đoạn log lỗi gần nhất hoặc file trong crash-reports / Review the raw error excerpt or crash-reports folder.".to_string(),
            "Thử tắt các mod mới thêm gần đây nếu sự cố mới xuất hiện / Temporarily disable recently added mods.".to_string(),
        ],
        offending_mods,
        raw_excerpt,
        is_jvm_or_early_crash: false,
    }
}

fn read_fallback_logs(instance_dir: &Path) -> Vec<String> {
    let mc_dir = instance_dir.join(".minecraft");
    let crash_dirs = [
        mc_dir.join("crash-reports"),
        instance_dir.join("crash-reports"),
    ];

    for dir in &crash_dirs {
        if let Ok(entries) = std::fs::read_dir(dir) {
            let mut files: Vec<_> = entries
                .filter_map(|e| e.ok())
                .filter(|e| e.path().is_file())
                .collect();
            files.sort_by_key(|e| e.metadata().and_then(|m| m.modified()).ok());
            if let Some(latest) = files.last() {
                if let Ok(text) = std::fs::read_to_string(latest.path()) {
                    return text.lines().map(|s| s.to_string()).collect();
                }
            }
        }
    }

    let latest_log = mc_dir.join("logs").join("latest.log");
    if let Ok(text) = std::fs::read_to_string(latest_log) {
        return text.lines().map(|s| s.to_string()).collect();
    }

    Vec::new()
}

fn detect_required_java_from_class_version(text: &str) -> Option<u32> {
    // Search on lowercased text directly so Unicode case-folding cannot invalidate byte offsets on `text`.
    let marker = "class file version ";
    let lower = text.to_lowercase();
    if let Some(idx) = lower.find(marker) {
        let rest = &lower[idx + marker.len()..];
        let num_str: String = rest
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        if let Ok(class_major) = num_str.parse::<u32>() {
            if class_major >= 52 {
                return Some(class_major - 44);
            }
        }
    }
    None
}

fn extract_offending_mods(lines: &[String]) -> Vec<String> {
    let mut found = BTreeSet::new();

    for line in lines {
        let lower = line.to_lowercase();

        // Extract .jar mentions (e.g. sodium-fabric-0.5.8.jar)
        for token in line.split(|c: char| {
            c.is_whitespace() || matches!(c, '(' | ')' | '[' | ']' | '"' | '\'' | ',' | ';' | ':' | '<' | '>' | '/' | '\\')
        }) {
            if token.to_lowercase().ends_with(".jar") && token.len() > 4 {
                found.insert(token.to_string());
            }
        }

        // Extract "from mod <modid>" or "for mod <modid>" safely from `lower`.
        for pattern in ["from mod ", "for mod ", "mod id: '", "mod '"] {
            if let Some(idx) = lower.find(pattern) {
                let start = idx + pattern.len();
                let candidate: String = lower[start..]
                    .chars()
                    .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                    .collect();
                if candidate.len() >= 2 && !matches!(candidate.as_str(), "minecraft" | "java" | "fabricloader") {
                    found.insert(candidate);
                }
            }
        }
    }

    found.into_iter().collect()
}

fn extract_raw_excerpt(lines: &[String]) -> String {
    let error_lines: Vec<&str> = lines
        .iter()
        .map(|s| s.as_str())
        .filter(|line| {
            let l = line.to_lowercase();
            l.contains("error")
                || l.contains("exception")
                || l.contains("fatal")
                || l.contains("caused by")
                || l.contains("mixin")
                || l.contains("missing")
        })
        .take(20)
        .collect();

    if !error_lines.is_empty() {
        return error_lines.join("\n");
    }

    let tail_start = lines.len().saturating_sub(20);
    lines[tail_start..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    #[test]
    fn test_oom_detection() {
        let logs = vec![
            "[12:00:00] [Render thread/ERROR]: Caught exception".to_string(),
            "java.lang.OutOfMemoryError: Java heap space".to_string(),
        ];
        let report = analyze_crash_log(-1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "OUT_OF_MEMORY");
        assert_eq!(report.error_code, -1);
        assert!(!report.summary_vi.is_empty());
        assert!(!report.summary_en.is_empty());
        assert!(!report.recommendations.is_empty());
    }

    #[test]
    fn test_java_version_mismatch_detection() {
        let logs = vec![
            "Exception in thread \"main\" java.lang.UnsupportedClassVersionError: net/minecraft/bundler/Main has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "JAVA_VERSION_MISMATCH");
        assert!(report.summary_en.contains("21") || report.summary_vi.contains("21"));
    }

    #[test]
    fn test_mixin_conflict_detection() {
        let logs = vec![
            "org.spongepowered.asm.mixin.transformer.throwables.MixinTransformerError: An unexpected critical error was encountered".to_string(),
            "Caused by: org.spongepowered.asm.mixin.injection.throwables.InjectionError: Critical injection failure from mod sodium in sodium-fabric-0.5.8.jar".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "MIXIN_CONFLICT");
        assert!(report.offending_mods.iter().any(|m| m.contains("sodium")));
    }

    #[test]
    fn test_mod_dependency_detection() {
        let logs = vec![
            "net.fabricmc.loader.impl.FormattedException: Mod resolution failed".to_string(),
            "Incompatible mods found! Missing mod 'fabric-api'".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "MOD_DEPENDENCY_ERROR");
    }

    #[test]
    fn test_jvm_flag_error_detection() {
        let logs = vec![
            "Unrecognized VM option 'ZGenerational'".to_string(),
            "Error: Could not create the Java Virtual Machine.".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "JVM_FLAG_ERROR");
        assert!(report.is_jvm_or_early_crash);
    }

    #[test]
    fn test_unsatisfied_link_error_detection() {
        let logs = vec![
            "Caused by: java.lang.RuntimeException: Could not execute entrypoint stage 'preLaunch' due to errors, provided by 'sodium' at 'net.caffeinemc.mods.sodium.fabric.SodiumPreLaunch'!".to_string(),
            "Caused by: java.lang.UnsatisfiedLinkError: Failed to locate library: lwjgl.dll".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "NATIVE_LIBRARY_ERROR");
        assert!(!report.is_jvm_or_early_crash);
    }

    #[test]
    fn test_createprocess_193_invalid_java_binary_detection() {
        let logs = vec![
            "[15:56:41] [main/INFO] [Lwjgl3ify/Relauncher/]: Starting relaunched process".to_string(),
            "java.io.IOException: Cannot run program \"C:\\mc\\shared\\runtimes\\java-17\\release\": CreateProcess error=193, %1 is not a valid Win32 application".to_string(),
        ];
        let report = analyze_crash_log(1, &logs, &PathBuf::from("nonexistent"));
        assert_eq!(report.category, "JAVA_EXECUTABLE_INVALID");
        assert!(report.summary_vi.contains("lwjgl3ify"));
    }
}
