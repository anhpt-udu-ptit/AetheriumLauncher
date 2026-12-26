# Aetherium Launcher

![Version](https://img.shields.io/badge/version-0.9.7-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

Aetherium Launcher là trình khởi chạy Minecraft mã nguồn mở hiện đại được xây dựng trên nền tảng Tauri v2 và React 19 — không quảng cáo, giao diện tối giản Obsidian Dark / Pearl Light kèm hiệu ứng 4 mùa mượt mà, cô lập từng hồ sơ (instance), hỗ trợ 5 kho mod/modpack, tự động Việt hóa mod & quest, theo dõi chuỗi ngày chơi & thống kê máy chủ và tự động cập nhật an toàn.

## Demo

- Trải nghiệm trực tiếp: Chưa có bản demo trực tuyến (ứng dụng chạy cục bộ trên máy tính).
- Hình ảnh minh họa: ![Giao diện Aetherium Launcher](docs/assets/dashboard.png)

## Tính năng nổi bật

- **Giao diện gọn gàng & Hiệu ứng nền 4 mùa**: Hỗ trợ 2 chế độ **Obsidian Dark** và **Pearl Light** tương phản sắc nét, bố cục vừa khít 1 màn hình ở mọi kích thước cửa sổ (`1024×680` trở lên), hiệu ứng nền động **Xuân (Hoa đào) / Hạ (Đom đóm) / Thu (Lá vàng) / Đông (Tuyết rơi)** tự tạm dừng khi vào game hoặc ẩn cửa sổ.
- **Đăng nhập Microsoft chính chủ & Đa tài khoản**: Bắt buộc xác thực Microsoft OAuth2 (cửa sổ popup trực tiếp hoặc device code dự phòng), hỗ trợ chuyển đổi nhanh giữa nhiều tài khoản trong phiên; hồ sơ người chơi hiển thị **biểu đồ nhiệt giờ chơi 53 tuần kiểu GitHub** và chuỗi ngày chơi lưu riêng theo UUID từng tài khoản.
- **3D Skin & Cape Studio**: Xem trước nhân vật 3D với ánh sáng studio và bóng đổ chân thực, tra cứu skin theo tên/URL, tải file PNG, quản lý áo choàng & lưu bộ diện mạo.
- **Quản lý Instance & 5 nguồn Mod/Modpack**: Cô lập từng hồ sơ chơi riêng biệt; tìm kiếm và cài đặt trực tiếp từ **Modrinth, CurseForge, FTB, Technic và ATLauncher** (mặc định chọn bản `release` mới nhất cho modpack), hỗ trợ kéo thả `.mrpack`/`.zip`, kiểm tra cập nhật hàng loạt và quét xung đột mod.
- **Tối ưu hiệu năng & Phần cứng**: Tự động nhận diện CPU/RAM/GPU rời, đề xuất bộ nhớ và cờ JVM/GC (PvP Low-Latency, Aikar, Generational ZGC, Shenandoah), hỗ trợ thư viện native đúng kiến trúc (bao gồm Minecraft 26.x / Java 25) cùng bảng Console & phân tích crash tự động.
- **Tự động Việt hóa Mod & Quest**: Quét tệp ngôn ngữ `.jar`, `kubejs`, sách **Patchouli**, **Advancements** và các hệ thống nhiệm vụ (FTB Quests SNBT, BetterQuesting/GTNH, Heracles, HQM, Bountiful) kèm bảo toàn định dạng và sao lưu an toàn.
- **Danh bạ Máy chủ toàn cầu & Rank/Stat**: Khám phá máy chủ kèm ping/MOTD thời gian thực, Quick Play IP, xem xếp hạng/chỉ số trên các máy chủ phổ biến (Hypixel, Wynncraft, Minehut, 2b2t) không cần nhập API key.

## Công nghệ sử dụng

- Frontend: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, skinview3d, Lucide React.
- Backend: Rust 2021, Tauri v2.0 (hỗ trợ System Tray), Tokio, Reqwest, Serde, Image, Toml, Win32 APIs (`windows`).
- Nền tảng hỗ trợ: Windows 10/11 64-bit (Microsoft Edge WebView2).

## Cài đặt và Khởi chạy

Yêu cầu hệ thống: Windows 10/11 64-bit, Node.js 20 trở lên, Rust 1.80+ (với `cargo` và toolchain MinGW-w64 hoặc MSVC), Microsoft Edge WebView2 Runtime và Java Runtime Environment (JRE/JDK 8, 17, 21 hoặc 25 tùy phiên bản Minecraft).

Liên kết tải Release: Truy cập trang [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v0.9.7) để tải gói cài đặt phù hợp với hệ thống Windows x64:
- `Aetherium-Launcher-v0.9.7-windows-x64-setup.exe`: Bộ cài đặt NSIS tiêu chuẩn tự động thiết lập và tạo shortcut.
- `Aetherium-Launcher-v0.9.7-windows-x64.msi`: Gói cài đặt Windows Installer (.msi).
- `Aetherium-Launcher-v0.9.7-windows-x64-portable.zip`: Gói chạy ngay dạng Portable không cần cài đặt.

Xác minh tính toàn vẹn gói tải xuống bằng mã băm SHA-256 đối chiếu với tệp `SHA256SUMS.txt`:
```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v0.9.7-windows-x64-setup.exe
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
