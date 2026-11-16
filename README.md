# Aetherium Launcher

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

Aetherium Launcher là trình khởi chạy Minecraft hiện đại được xây dựng trên nền tảng Tauri v2 và React 19, tích hợp hệ thống đa giao diện Morphing Engine độc đáo lấy cảm hứng từ Uiverse UI Kits cùng khả năng quản lý toàn diện instance, modpack và tài khoản.

## Demo

- Trải nghiệm trực tiếp: Chưa có bản demo trực tuyến (ứng dụng chạy cục bộ trên máy tính).
- Hình ảnh minh họa: ![Giao diện Aetherium Launcher](docs/assets/dashboard.png)

## Tính năng nổi bật

- Hệ thống giao diện Morphing Engine: Chuyển đổi linh hoạt giữa 6 bộ UI Kits (OVERWORLD 16-bit RPG, Aether Frosted Pearl, Aether Prismatic Dark, Tessera Isometric Forest, Savepoint Obsidian, Nightdesk Telemetry) hoặc tự thiết kế theme qua Custom Theme Studio.
- Quản lý tài khoản & Skin 3D: Hỗ trợ xác thực Microsoft OAuth2 Device Code, chế độ Offline Player và máy chủ xác thực Yggdrasil/Authlib-Injector; tích hợp bộ hiển thị skin 3D tương tác xoay 360 độ.
- Quản lý phiên bản & Mod Loader: Hỗ trợ cài đặt và khởi chạy Minecraft Vanilla, Fabric, Quilt, Forge và NeoForge; tự động nhận diện Java runtime và đề xuất tối ưu hóa JVM flags.
- Tích hợp nội dung Modrinth & CurseForge: Khám phá, tìm kiếm và tải về trực tiếp các mod, resource pack, shader pack và modpack với trình quản lý tải xuống đa luồng.
- Quản lý dữ liệu Instance: Trực tiếp theo dõi và sao lưu các thế giới (Saves), danh sách máy chủ (servers.dat) và thư viện ảnh chụp màn hình (Screenshots).

## Công nghệ sử dụng

- Frontend: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, skinview3d, Lucide React.
- Backend: Rust 2021, Tauri v2.0, Tokio, Reqwest, Serde.
- Nền tảng hỗ trợ: Windows 10/11 64-bit (Microsoft Edge WebView2).

## Cài đặt và Khởi chạy

Yêu cầu hệ thống: Windows 10/11 64-bit, Node.js 20 trở lên, Rust 1.80+ (với cargo), Microsoft Edge WebView2 Runtime và Java Runtime Environment (JRE/JDK 8, 17 hoặc 21 phù hợp với phiên bản Minecraft muốn chơi).

Liên kết tải Release: Truy cập trang [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v0.1.0) để tải gói cài đặt phù hợp với hệ thống Windows x64:
- `Aetherium-Launcher-v0.1.0-windows-x64-setup.exe`: Bộ cài đặt NSIS tiêu chuẩn tự động thiết lập và tạo shortcut.
- `Aetherium-Launcher-v0.1.0-windows-x64.msi`: Gói cài đặt Windows Installer tiêu chuẩn doanh nghiệp.
- `Aetherium-Launcher-v0.1.0-windows-x64-portable.zip`: Gói chạy ngay dạng Portable không cần cài đặt.

Xác minh tính toàn vẹn gói tải xuống bằng mã băm SHA-256 đối chiếu với tệp `SHA256SUMS.txt`:
```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v0.1.0-windows-x64-setup.exe
```

Các bước biên dịch và khởi chạy từ mã nguồn:

1. Sao chép repository bằng URL thật:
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

## Đóng góp và Giấy phép

Mọi đóng góp qua Pull Request đều được hoan nghênh. Dự án được phân phối dưới giấy phép MIT.
