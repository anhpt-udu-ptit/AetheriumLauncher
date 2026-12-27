# Aetherium Launcher

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

[Homepage](https://anhpt-udu-ptit.github.io/AetheriumLauncher/) · [Download](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/latest) · [Code signing policy](CODE_SIGNING_POLICY.md) · [Privacy policy](PRIVACY.md) · [Security](SECURITY.md)

Aetherium Launcher là trình khởi chạy Minecraft mã nguồn mở hiện đại được xây dựng trên nền tảng Tauri v2 và React 19 — không quảng cáo, giao diện tối giản **Obsidian Dark / Pearl Light** kèm bộ 35 icon tùy chỉnh và hiệu ứng 4 mùa mượt mà, điều khiển nhạc hệ thống, cô lập từng hồ sơ (instance), hỗ trợ 5 kho mod/modpack, mod đồng hành **Aetherium Companion (Fabric 26.3)**, tự động Việt hóa mod & quest, theo dõi chuỗi ngày chơi & thống kê máy chủ và tự động cập nhật an toàn.

## Demo

- **Homepage & Tài liệu**: [https://anhpt-udu-ptit.github.io/AetheriumLauncher/](https://anhpt-udu-ptit.github.io/AetheriumLauncher/)
- **Hình ảnh minh họa**: ![Giao diện Aetherium Launcher](docs/assets/dashboard.png)

## Tính năng nổi bật

- **Giao diện gọn gàng, 4 mùa, Nền Hero & Điều khiển nhạc hệ thống**: Hỗ trợ 2 chế độ **Obsidian Dark** và **Pearl Light** tương phản sắc nét với bộ 35 icon tùy chỉnh đồng bộ theo theme, hỗ trợ **ảnh/video nền Hero tùy chỉnh**, hiệu ứng **mờ ảnh bìa nhạc đang phát** phía sau Launchpad & thanh Media, hiệu ứng nền động **Xuân (Hoa đào) / Hạ (Đom đóm) / Thu (Lá vàng) / Đông (Tuyết rơi)** tự động theo tháng và tự tạm dừng khi vào game hoặc ẩn cửa sổ, cùng **Windows Media Controls** ngay trong launcher.
- **Đăng nhập Microsoft chính chủ & Đa tài khoản**: Xác thực Microsoft OAuth2 (cửa sổ popup trực tiếp hoặc device code dự phòng), hỗ trợ chuyển đổi nhanh giữa nhiều tài khoản trong phiên; hồ sơ người chơi hiển thị **biểu đồ nhiệt giờ chơi 53 tuần kiểu GitHub** và chuỗi ngày chơi lưu riêng theo UUID từng tài khoản.
- **3D Skin & Cape Studio**: Xem trước nhân vật 3D với ánh sáng studio và bóng đổ chân thực, tra cứu skin theo tên/URL, tải file PNG, quản lý áo choàng & lưu bộ diện mạo.
- **Quản lý Instance nâng cao & 5 nguồn Mod/Modpack**: Cô lập từng hồ sơ chơi riêng biệt; tìm kiếm và cài đặt trực tiếp từ **Modrinth, CurseForge, FTB, Technic và ATLauncher** (kèm `ModpackInstallModal`, kéo thả `.mrpack`/`.zip`), trình chỉnh sửa **`options.txt` trực quan**, thanh trạng thái phiên đang chạy (**Running Instances Pill** theo dõi PID & RAM), kiểm tra cập nhật hàng loạt, quét xung đột mod và **Crash Fix Modal** tự động phân tích & gợi ý sửa lỗi.
- **Aetherium Companion Mod (Fabric 26.3, tùy chọn)**: Mod đồng hành thuần Java siêu nhẹ (mặc định bật cho instance Fabric 26.3 mới, có thể tắt/bật theo từng instance) — đồng bộ giao diện với launcher, HUD kéo thả tối ưu FPS và bật/tắt mod kèm **Fast Relaunch** qua IPC cục bộ (`127.0.0.1`) có xác thực.
- **Tối ưu hiệu năng & Phần cứng**: Tự động nhận diện CPU/RAM/GPU rời, đề xuất bộ nhớ và cờ JVM/GC (PvP Low-Latency, Aikar, Generational ZGC, Shenandoah), hỗ trợ thư viện native đúng kiến trúc (bao gồm Minecraft 26.x / Java 25) cùng bảng Console & phân tích crash tự động.
- **Tự động Việt hóa Mod & Quest**: Quét tệp ngôn ngữ `.jar`, `kubejs`, sách **Patchouli**, **Advancements** và các hệ thống nhiệm vụ (FTB Quests SNBT, BetterQuesting/GTNH, Heracles, HQM, Bountiful) kèm bảo toàn định dạng và sao lưu an toàn.
- **Danh bạ Máy chủ toàn cầu (1.500+ server) & Rank/Stat**: Khám phá máy chủ toàn cầu với xếp hạng ưu tiên các mạng lớn (**Hypixel, DonutSMP, Wynncraft, CubeCraft, PikaNetwork, 2b2t, HeroMC...**), ping trực tiếp theo từng nhóm kèm cache 90 giây hiển thị số người chơi/MOTD thời gian thực, lọc mượt theo khu vực, chế độ chơi, **Crossplay** và **Online**, hỗ trợ Quick Play IP và xem thống kê người chơi không cần API key.
- **Bảo mật v1.0.0**: Tích hợp **Cloudflare Worker Proxy** cho CurseForge (`cf-curseforge-proxy/`, không nhúng API key vào binary), mã hóa token bằng **Windows DPAPI**, kiểm soát đường dẫn `data_root`, chặn **path traversal / Zip Slip / Zip Bomb** (`zip 9.x`), ghi file cấu hình atomic và đạt **0 lỗ hổng** trên cả `npm audit` lẫn `cargo audit`.

## Công nghệ sử dụng

- **Frontend**: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, `skinview3d`, Lucide React.
- **Backend**: Rust 2021, Tauri v2.0 (hỗ trợ System Tray), Tokio, Reqwest, Serde, Image, Toml, Win32 APIs (`windows`, bao gồm `Media_Control`).
- **Companion Mod (tùy chọn)**: Java 25, Fabric Loader 0.20.1, Fabric API (`companion-mod/`).
- **Nền tảng hỗ trợ**: Windows 10/11 64-bit (Microsoft Edge WebView2).

## Cài đặt và Khởi chạy

Yêu cầu hệ thống: Windows 10/11 64-bit, Node.js 20 trở lên, Rust 1.80+ (với `cargo` và toolchain MinGW-w64 hoặc MSVC), Microsoft Edge WebView2 Runtime và Java Runtime Environment (JRE/JDK 8, 17, 21 hoặc 25 tùy phiên bản Minecraft).

Liên kết tải Release: Truy cập trang [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v1.0.0) để tải gói cài đặt phù hợp với hệ thống Windows x64:
- `Aetherium-Launcher-v1.0.0-windows-x64-setup.exe`: Bộ cài đặt NSIS tiêu chuẩn tự động thiết lập và tạo shortcut.
- `Aetherium-Launcher-v1.0.0-windows-x64.msi`: Gói cài đặt Windows Installer (`.msi`).
- `Aetherium-Launcher-v1.0.0-windows-x64-portable.zip`: Gói chạy ngay dạng Portable không cần cài đặt.

Xác minh tính toàn vẹn gói tải xuống bằng mã băm SHA-256 (đối chiếu với `SHA256SUMS.txt`) và chữ ký số Authenticode:
```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v1.0.0-windows-x64-setup.exe
Get-AuthenticodeSignature .\Aetherium-Launcher-v1.0.0-windows-x64-setup.exe | Format-List Status, SignerCertificate
```

### Gỡ cài đặt (Uninstallation)

Để gỡ cài đặt Aetherium Launcher, mở **Windows Settings → Apps → Installed apps**, chọn **Aetherium Launcher** và nhấn **Uninstall**. Nếu muốn xóa luôn toàn bộ dữ liệu cấu hình và bộ nhớ đệm cục bộ, xóa thư mục `%APPDATA%\mc-launcher`. Với bản Portable, chỉ cần xóa thư mục đã giải nén.

### Biên dịch từ mã nguồn

1. Sao chép repository (ưu tiên đường dẫn không chứa khoảng trắng nếu dùng toolchain GNU `windres`):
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

> Lưu ý cho bản phát hành & build nội bộ: Bản build công khai sử dụng biến môi trường `$env:AETHERIUM_CURSEFORGE_PROXY_URL` trỏ tới **Cloudflare Worker Proxy** (`cf-curseforge-proxy/`) để không nhúng API key vào binary. Nếu build cá nhân/nội bộ muốn gọi thẳng CurseForge qua `option_env!`, có thể đặt `$env:AETHERIUM_CURSEFORGE_API_KEY` (dùng dấu nháy đơn `'...'` trong PowerShell nếu key chứa `$`) trước khi chạy `npm run tauri build`. Không đưa API key vào Git và không phát hành công khai bản nhị phân đã nhúng key.

## Đóng góp và Giấy phép

Mọi đóng góp qua Pull Request đều được hoan nghênh. Dự án được phân phối dưới giấy phép [MIT](LICENSE).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- **Committers and reviewers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Maintainer)
- **Approvers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Owner)
- **Privacy policy**: This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. See [PRIVACY.md](PRIVACY.md).
- **Full policy & security**: See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) and [SECURITY.md](SECURITY.md).
