# Aetherium Launcher

[English](README.md) · **Tiếng Việt**

![Version](https://img.shields.io/badge/version-1.0.4-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

[Trang chủ](https://anhpt-udu-ptit.github.io/AetheriumLauncher/) · [Tải xuống](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/latest) · [Chính sách ký số](CODE_SIGNING_POLICY.md) · [Quyền riêng tư](PRIVACY.md) · [Bảo mật](SECURITY.md)

Aetherium Launcher là trình khởi chạy Minecraft mã nguồn mở, miễn phí và không quảng cáo dành cho Windows, xây dựng trên nền tảng Tauri v2 và React 19. Ứng dụng kết hợp quản lý instance cô lập trên 5 kho mod/modpack, tối ưu JVM theo phần cứng, 3D Skin & Cape Studio, danh bạ máy chủ toàn cầu kèm ping trực tiếp, tự động Việt hóa mod & quest và mod đồng hành tùy chọn cho Fabric 26.3.

## Ảnh minh họa

| Trang chủ (Launchpad) | Danh bạ Máy chủ toàn cầu |
| :---: | :---: |
| ![Giao diện Launchpad Aetherium Launcher](docs/assets/dashboard.png) | ![Danh bạ máy chủ Aetherium Launcher](docs/assets/servers.png) |

## Tính năng thực tế

- **Giao diện Obsidian Dark & Pearl Light**: 2 chủ đề tối/sáng độ tương phản cao cùng **40 icon tùy chỉnh** đồng bộ theo theme, hỗ trợ **ảnh/video nền Hero tùy chỉnh**, hiệu ứng **mờ ảnh bìa nhạc đang phát** phía sau Launchpad & thanh Media, hiệu ứng nền động **4 mùa tự động theo tháng** (Xuân: hoa đào, Hạ: đom đóm, Thu: lá vàng, Đông: tuyết rơi — tự tạm dừng khi vào game hoặc thu nhỏ cửa sổ) và **Windows Media Controls**.
- **Đăng nhập Microsoft OAuth2 & Tài khoản Offline**: Xác thực Microsoft chính chủ (popup hoặc device code dự phòng), chuyển nhanh giữa nhiều tài khoản, lưu chuỗi ngày chơi và **biểu đồ nhiệt giờ chơi 53 tuần** cục bộ theo UUID từng tài khoản.
- **3D Skin & Cape Studio**: Xem trước nhân vật 3D bằng `skinview3d`, tra cứu skin theo tên người chơi, tải ảnh PNG tùy chỉnh, quản lý áo choàng và lưu các bộ trang phục (outfits) cục bộ an toàn (ghi atomic, có validate).
- **Quản lý Instance cô lập & 5 nguồn Mod/Modpack**: Tách riêng mod, config, world và save cho từng hồ sơ. Tìm và cài trực tiếp từ **Modrinth**, **CurseForge** (qua Cloudflare Worker Proxy không nhúng API key), **FTB**, **Technic** và **ATLauncher**. Hỗ trợ nhập/xuất `.mrpack`/`.zip`, chỉnh sửa `options.txt` trực quan, thanh theo dõi phiên đang chạy (PID & RAM), quét xung đột mod và phân tích crash tự động.
- **Danh bạ Máy chủ toàn cầu (1.500+ server) & Thống kê**: Duyệt hơn 1.500 máy chủ (ServerMappings + máy chủ Việt Nam tuyển chọn) với xếp hạng ưu tiên các mạng lớn (**Hypixel, DonutSMP, Wynncraft, CubeCraft, PikaNetwork, 2b2t, HeroMC**), ping trực tiếp theo nhóm kèm cache 90 giây hiển thị số người chơi/MOTD thực, lọc mượt theo khu vực, chế độ chơi, **Crossplay** và **Online**, tự động đồng bộ máy chủ đã lưu vào `.minecraft/servers.dat` (NBT), Quick Play IP và xem thống kê người chơi (Hypixel, Wynncraft, Minehut, 2b2t) không cần API key.
- **Tối ưu hiệu năng & JVM theo phần cứng**: Tự động nhận diện CPU, RAM và GPU rời; 3 preset nhanh (**Máy yếu / Cân bằng / Thi đấu PvP**); cấu hình GC (PvP Low-Latency, Aikar, Generational ZGC, Shenandoah); tự cài Java 8–25 (Temurin / Azul Zulu) và hỗ trợ thư viện native cho Minecraft 26.x.
- **Tự động Việt hóa Mod & Quest**: Quét `.jar`, `kubejs`, sách **Patchouli**, **Advancements** và hệ thống nhiệm vụ (**FTB Quests**, **BetterQuesting/GTNH**, **Heracles**, **HQM**, **Bountiful**) kèm bảo toàn mã định dạng và sao lưu an toàn.
- **6 Bộ Aetherium Modpacks chính chủ**: Cài đặt 1-click ngay trong mục **Aetherium** với cấu hình JVM tối ưu & gắn sẵn máy chủ (**Hypixel SkyBlock, MCC Island, DonutSMP, Origin Realms, PikaNetwork, Wynncraft**). Launcher tự động ghi nhớ và chọn đúng instance/modpack chơi lần cuối mỗi khi mở lại.
- **Aetherium Companion Mod (Fabric 26.3, tùy chọn)**: Mod đồng hành thuần Java (bật/tắt theo từng instance) cung cấp màn hình trong game (Title/Dashboard/Discover/Locker), phụ kiện 3D/áo choàng cục bộ, module HUD và **Fast Relaunch** qua IPC cục bộ (`127.0.0.1`) có xác thực token.
- **Bảo mật v1.0.0**: **Cloudflare Worker Proxy** (`cf-curseforge-proxy/`) giữ API key ngoài binary phát hành, mã hóa token bằng **Windows DPAPI**, ghi cấu hình atomic, kiểm soát chặt `data_root`, chống **Zip Slip / Zip Bomb** (`zip 9.10.1`), và đạt **0 lỗ hổng** trên cả `npm audit` lẫn `cargo audit`.

## Công nghệ sử dụng

- **Frontend**: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, `skinview3d`, Lucide React.
- **Backend**: Rust 2021, Tauri v2 (System Tray + giới hạn phạm vi `assetProtocol`), Tokio, Reqwest, Serde, `zip 9`, Image, Toml, Win32 APIs (`windows`, `Media_Control`).
- **Companion Mod (tùy chọn)**: Java 25, Fabric Loader, Fabric API (`companion-mod/`).
- **CurseForge Proxy**: Cloudflare Workers (`cf-curseforge-proxy/`).
- **Nền tảng hỗ trợ**: Windows 10/11 64-bit (Microsoft Edge WebView2 Runtime).

## Tải xuống & Cài đặt

Tải bản phát hành mới nhất tại [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v1.0.4):

- `Aetherium-Launcher-v1.0.4-windows-x64-setup.exe` — Bộ cài NSIS tiêu chuẩn (tạo shortcut và mục gỡ cài đặt).
- `Aetherium-Launcher-v1.0.4-windows-x64.msi` — Gói Windows Installer (`.msi`).
- `Aetherium-Launcher-v1.0.4-windows-x64-portable.zip` — Bản Portable giải nén chạy ngay.

Xác minh mã băm SHA-256 (đối chiếu với `SHA256SUMS.txt`) và chữ ký số Authenticode:

```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v1.0.4-windows-x64-setup.exe
Get-AuthenticodeSignature .\Aetherium-Launcher-v1.0.4-windows-x64-setup.exe | Format-List Status, SignerCertificate
```

### Gỡ cài đặt

Mở **Windows Settings → Apps → Installed apps**, chọn **Aetherium Launcher** và nhấn **Uninstall**. Nếu muốn xóa luôn dữ liệu cấu hình và bộ nhớ đệm, xóa thư mục `%APPDATA%\mc-launcher`. Với bản Portable, chỉ cần xóa thư mục đã giải nén.

## Biên dịch từ mã nguồn

Yêu cầu: Windows 10/11 64-bit, Node.js 20+, Rust 1.80+ (MinGW-w64 hoặc MSVC), WebView2 Runtime và Java 8/17/21/25 tùy phiên bản Minecraft.

```bash
git clone https://github.com/anhpt-udu-ptit/AetheriumLauncher.git
cd AetheriumLauncher
npm ci
npm run tauri dev      # Chạy phát triển
npm run tauri build    # Đóng gói bản phát hành
```

> Bản build công khai sử dụng `$env:AETHERIUM_CURSEFORGE_PROXY_URL` trỏ tới `cf-curseforge-proxy/` để không nhúng API key vào binary. Nếu build cá nhân/nội bộ, có thể đặt tùy chọn `$env:AETHERIUM_CURSEFORGE_API_KEY` (dùng dấu nháy đơn `'...'` trong PowerShell nếu key chứa `$`). Không bao giờ commit secret lên Git.

## Giấy phép

Phân phối theo giấy phép [MIT](LICENSE).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- **Committers and reviewers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Maintainer)
- **Approvers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Owner)
- **Privacy policy**: This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. See [PRIVACY.md](PRIVACY.md).
- **Full policy & security**: See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) and [SECURITY.md](SECURITY.md).
