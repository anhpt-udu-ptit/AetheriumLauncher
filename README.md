# Aetherium Launcher

![Version](https://img.shields.io/badge/version-0.8.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

Aetherium Launcher là trình khởi chạy Minecraft hiện đại được xây dựng trên nền tảng Tauri v2 và React 19, tích hợp hệ thống đa giao diện Morphing Engine lấy cảm hứng từ Uiverse UI Kits cùng bộ công cụ tối ưu phần cứng, quản lý instance, máy chủ, tài nguyên Modrinth & CurseForge, tự động Việt hóa Mod/Modpack và tự động cập nhật.

## Demo

- Trải nghiệm trực tiếp: Chưa có bản demo trực tuyến (ứng dụng chạy cục bộ trên máy tính).
- Hình ảnh minh họa: ![Giao diện Aetherium Launcher](docs/assets/dashboard.png)

## Tính năng nổi bật

- Hệ thống giao diện Morphing Engine: Chuyển đổi linh hoạt giữa 6 bộ UI Kits (OVERWORLD 16-bit RPG, Aether Frosted Pearl, Aether Prismatic Dark, Tessera Isometric Forest, Savepoint Obsidian, Nightdesk Telemetry) và tùy chỉnh tự do trong Custom Theme Studio.
- Tối ưu hiệu năng & phần cứng (Auto-Tune & OS Boost): Tự động nhận diện CPU (P-Core/E-Core), RAM và GPU rời; đề xuất bộ nhớ và cờ JVM/GC (PvP Low-Latency, Aikar, Generational ZGC, Shenandoah); hỗ trợ kích hoạt High Performance GPU/Power Plan trên Windows, lọc thư viện native đúng kiến trúc (hỗ trợ cả Minecraft 26.x / Java 25) và theo dõi telemetry tiến trình thực tế.
- Tự động Việt hóa Mod & Modpack: Quét tệp ngôn ngữ trong mod `.jar`, nguồn mở rộng (`kubejs`, `resources`, `txloader`, `openloader`, `global_packs`, `paxi`), sách hướng dẫn/Quest Book **Patchouli**, **Thành tựu Mod (Advancements)** viết cứng (xuất Datapack `Auto_Vietnamese_Advancements.zip`) và toàn bộ hệ thống nhiệm vụ in-game (FTB Quests 1.12+/SNBT, BetterQuesting/GTNH, Heracles, HQM, Bountiful) kèm bảo toàn định dạng (`&`, `&#hex`, `$(...)`) và sao lưu an toàn; đóng gói thành Resource Pack (`Auto_Vietnamese_Mods.zip`).
- MC Tools Studio tích hợp: Tạo Totem of Undying kèm xem trước trực tiếp (hỗ trợ Classic/Slim, lớp ngoài 3D, độ phân giải 16×16/32×32 HD và pack format tới 69) và ảnh đại diện 2D từ skin, trình vẽ Skin Painter 64×64 kèm xem trước 3D, cùng xưởng đóng gói Resource Pack (Custom Paintings & pack format).
- Danh bạ Máy chủ & Quick Play: Khám phá danh sách máy chủ tuyển chọn (Việt Nam & quốc tế), kiểm tra ping/MOTD thời gian thực, lưu vào `servers.dat` và kết nối nhanh trực tiếp vào máy chủ.
- Trình duyệt Modrinth & CurseForge: Tìm kiếm, xem chi tiết mô tả, thư viện ảnh, danh sách phiên bản, kiểm tra phụ thuộc, quét xung đột mod và cập nhật hàng loạt (hỗ trợ Mod, Modpack `.mrpack` / CurseForge `.zip` với kiểm soát tỷ lệ nén chống zip-bomb, Resource Pack và Shader; Modrinth miễn phí không cần API key, CurseForge dùng `x-api-key` cấu hình trong Cài đặt).
- Quản lý đa tài khoản, Java & Tự động cập nhật: Hỗ trợ Microsoft OAuth2 Device Code, Offline + Local Yggdrasil Skin Server, Ely.by/LittleSkin; tự động tải JRE Adoptium/Azul Zulu; tích hợp System Tray và cơ chế tự động cập nhật an toàn qua GitHub Releases.

## Công nghệ sử dụng

- Frontend: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, skinview3d, Lucide React.
- Backend: Rust 2021, Tauri v2.0 (hỗ trợ System Tray), Tokio, Reqwest, Serde, Image, Toml, Win32 APIs (`windows`).
- Nền tảng hỗ trợ: Windows 10/11 64-bit (Microsoft Edge WebView2).

## Cài đặt và Khởi chạy

Yêu cầu hệ thống: Windows 10/11 64-bit, Node.js 20 trở lên, Rust 1.80+ (với `cargo` và toolchain MinGW-w64 hoặc MSVC), Microsoft Edge WebView2 Runtime và Java Runtime Environment (JRE/JDK 8, 17, 21 hoặc 25 tùy phiên bản Minecraft).

Liên kết tải Release: Truy cập trang [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v0.8.0) để tải gói cài đặt phù hợp với hệ thống Windows x64:
- `Aetherium-Launcher-v0.8.0-windows-x64-setup.exe`: Bộ cài đặt NSIS tiêu chuẩn tự động thiết lập và tạo shortcut.
- `Aetherium-Launcher-v0.8.0-windows-x64.msi`: Gói cài đặt Windows Installer (.msi).
- `Aetherium-Launcher-v0.8.0-windows-x64-portable.zip`: Gói chạy ngay dạng Portable không cần cài đặt.

Xác minh tính toàn vẹn gói tải xuống bằng mã băm SHA-256 đối chiếu với tệp `SHA256SUMS.txt`:
```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v0.8.0-windows-x64-setup.exe
```

Các bước biên dịch và khởi chạy từ mã nguồn:

1. Sao chép repository bằng URL thật (ưu tiên đường dẫn không chứa khoảng trắng nếu dùng toolchain GNU `windres`):
```bash
git clone https://github.com/anhpt-udu-ptit/AetheriumLauncher.git
```

2. Di chuyển vào thư mục và cài đặt dependency:
```bash
cd AetheriumLauncher
npm ci
```

3. Khởi chạy môi trường phát triển giao diện:
```bash
npm run dev
```

4. Khởi chạy ứng dụng đầy đủ cùng backend Tauri:
```bash
npm run tauri dev
```

5. Đóng gói bản phát hành độc lập:
```bash
npm run tauri build
```

> Lưu ý cho bản build nội bộ/cá nhân: Nếu muốn tích hợp CurseForge API key lúc biên dịch qua `option_env!`, có thể đặt biến môi trường `$env:AETHERIUM_CURSEFORGE_API_KEY` (dùng dấu nháy đơn `'...'` trong PowerShell nếu key chứa `$`) trên máy build trước khi chạy `npm run tauri build`. Không đưa API key vào Git và không phát hành công khai bản nhị phân đã nhúng key.

## Đóng góp và Giấy phép

Mọi đóng góp qua Pull Request đều được hoan nghênh. Dự án được phân phối dưới giấy phép MIT.

## Code Signing Policy (SignPath Foundation)

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- **Project Roles / Approvers**: Repository maintainer (`anhpt-udu-ptit`).
- **Build Integrity**: All release installers (`.exe`, `.msi`, `.zip`) are built strictly on GitHub-hosted runners via [`.github/workflows/release.yml`](.github/workflows/release.yml) from public tagged commits.
- **Privacy Policy**: Aetherium Launcher does not collect, sell, or transmit personal telemetry or user credentials to any third-party server. Authentication uses official Microsoft OAuth2 directly, and all profiles/logs stay locally on the user's machine.
- **Security**: No ads, PUPs, malware, or closed-source proprietary payloads are included.
