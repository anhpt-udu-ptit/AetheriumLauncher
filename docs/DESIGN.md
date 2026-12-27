# DESIGN.md — Aetherium Launcher Brand Identity & Design System

Tài liệu này là nguồn chuẩn duy nhất (Single Source of Truth) cho bộ nhận diện thương hiệu **AETHERIUM**, thiết kế thị giác, hệ thống 2 theme và **Custom Theme Studio** của **Aetherium Launcher**.

## 0. Bộ Nhận diện Thương hiệu AETHERIUM

- **Brand Wordmark**: `AETHERIUM`
- **Product Name**: `Aetherium Launcher`
- **Tagline**: `Modern Cross-Platform Minecraft Gaming Launcher`
- **Bundle Identifier**: `com.aetherium.launcher`
- **Thư mục dữ liệu cục bộ thực tế**: `%APPDATA%\mc-launcher`
- **Định dạng Chia sẻ Theme**: Chuẩn `.aetherium.json` (tương thích ngược `.mctheme.json`).

## 1. Hệ thống 2 Theme Hiện Hành

Launcher sử dụng 2 bộ giao diện tối giản, độ tương phản cao (định nghĩa trong `src/styles/system.css` và `src/services/themeEngine.ts`):

1. **Obsidian Dark (`aether-prismatic`)** — Mặc định:
   - Nền chính `#090A0E`, bề mặt `rgba(17, 19, 26, 0.88)`, elevated `rgba(24, 27, 36, 0.82)`.
   - Chữ chính `#F3F5F8`, phụ `#A3ABB9`, mờ `#8B93A7` (đảm bảo tương phản dễ đọc WCAG AA).
   - Điểm nhấn `#38BDF8`, nút CTA Play Emerald `#22C55E` → `#10B981`.
2. **Pearl Light (`aether-pearl`)**:
   - Nền chính `#E2E8F0`, bề mặt `rgba(255, 255, 255, 0.92)`, elevated `rgba(235, 240, 247, 0.94)`.
   - Chữ chính `#0F172A`, phụ `#334155`, mờ `#475569`.
   - Điểm nhấn `#0284C7`, Install text `#047857`, nút CTA Play Emerald `#22C55E` → `#10B981`.

## 2. Custom Theme Studio

Người dùng có thể chuyển đổi tức thì giữa **Obsidian Dark** và **Pearl Light**, hoặc tùy chỉnh:
- Bảng màu (`Canvas`, `Surface`, `Accent`, `Secondary Accent`, `Text`).
- Bo góc (`Border Radius`), hiệu ứng kính mờ (`Backdrop Blur`).
- Hình nền cá nhân hóa (Custom Wallpaper kèm độ mờ) — lưu cục bộ, không gửi đi bên ngoài.
- Xuất/nhập file cấu hình `.aetherium.json`.

## 3. Quy tắc Bắt buộc khi Phát triển Giao diện

1. Mọi component sử dụng hệ thống biến CSS trong `src/styles/system.css` (không hardcode màu nền/chữ).
2. Không gọi remote web fonts (`fonts.googleapis.com`) hay tự động tải avatar từ bên thứ ba (`mc-heads.net`); luôn dùng font hệ thống fallback và skin cục bộ/cache từ Mojang.
3. Tôn trọng `prefers-reduced-motion: reduce` cho hiệu ứng nền 4 mùa (`SeasonalAmbientCanvas`).
4. Đảm bảo độ tương phản chữ WCAG AA (`≥ 4.5:1`) trên cả **Obsidian Dark** và **Pearl Light**.
