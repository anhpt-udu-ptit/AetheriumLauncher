# DESIGN.md — Aetherium Launcher Brand Identity & Multi-Kit Design System

Tài liệu này là nguồn chuẩn duy nhất (Single Source of Truth) cho bộ nhận diện thương hiệu **AETHERIUM**, thiết kế thị giác, hệ thống UI Kit và tính năng **Custom Theme Studio** của **Aetherium Launcher**.

## 0. Bộ Nhận diện Thương hiệu AETHERIUM (Brand Identity Guidelines)

- **Hệ thống Tên gọi**:
  - **Brand Wordmark**: `AETHERIUM`
  - **Product Name**: `Aetherium Launcher`
  - **Tagline**: `Morphing Minecraft Engine` (*VI: Trình khởi chạy Đa giao diện*)
  - **Bundle Identifier**: `com.aetherium.launcher`
- **Biểu trưng Logo (`Aether Tesseract Cube`)**:
  - Khối lập phương Isometric $30^\circ$ không viền hộp ngoài, đặt chữ **`A`** cách điệu nét cắt chéo (diagonal-stencil) đỉnh nhọn phẳng-satin (không đổ bóng) ở tâm.
  - **Bảng màu Gốc (Master Brand Palette — *Matte Graphite & Satin Pearl*)**:
    - Matte Graphite Cube: `#222834` / `#141923` / `#0E121A`
    - Top Cyan-to-Slate Bevel: `#38BDF8` $\rightarrow$ `#475569` $\rightarrow$ `#1E293B`
    - Satin Pearl `'A'`: `#FFFFFF` $\rightarrow$ `#F1F5F9` $\rightarrow$ `#CBD5E1`
- **Cơ chế Biến hình 3 Hình thái (`<AetheriumLogo />`)**:
  1. `pixel-16bit` (`overworld-rpg`, `overworld-parchment`): Lưới điểm ảnh $16 \times 16$ sắc nét kèm bóng cứng.
  2. `aether-glass` (`aether-pearl`, `aether-prismatic`): Kính quang học đa lớp với dải sáng khúc xạ.
  3. `technical-hud` (`tessera-isometric`, `savepoint-obsidian`): Khung dây Isometric kỹ thuật kèm vạch ngắm reticle 4 góc.
- **Định dạng Chia sẻ Theme**: Chuẩn `.aetherium.json` (tương thích ngược hoàn toàn khi nhập file `.mctheme.json`).

## 1. Triết lý Thiết kế (Uiverse Design Systems Integration)

Launcher kết hợp tinh hoa từ bộ sưu tập **Uiverse.io UI Kits**:
- **[OVERWORLD UI Kit](https://uiverse.io/ui-kits/overworld)**: Phong cách RPG 16-bit với đường viền pixel 2px, đổ bóng khối cứng `4px 4px 0px`, nút bấm có độ lún vật lý (`translate(2px, 2px)`), thanh tìm kiếm kiểu *Quest-Log* và bảng màu *Dungeon Slate* / *Warm Parchment*.
- **[Aether UI Kit](https://uiverse.io/ui-kits/bad-dodo-83-64e996bc)**:
  - **Aether Frosted Pearl (Light)**: Bề mặt kính mờ quang học dạng viên thuốc (`pill`), viền phản quang `inset 0 1px 0`, nền ngọc trai dịu mắt và nút chip màu than chì (`#141519`).
  - **Aether Prismatic (Dark)**: Khung lưới 1px brutalist trên nền đen nhám sâu (`#08090C`), kết hợp dải sáng kính đa sắc (Cyan–Magenta–Amber).
- **Các bộ UI Kit mở rộng từ [uiverse.io/ui-kits](https://uiverse.io/ui-kits)**:
  - **Tessera**: Xanh rừng sâu (`#09130F`) + điểm nhấn Chartreuse (`#B8FF01`) + họa tiết khối 3D isometric.
  - **Savepoint & Nightdesk**: Giao diện đen OLED (`#050507`) với khung 1px và đồng hồ đo thông số kỹ thuật (RAM/CPU/Download Telemetry).

## 2. Kiến trúc Custom Theme Studio

Người dùng có thể chuyển đổi tức thì giữa **6 bộ UI Kit dựng sẵn** hoặc tự thiết kế Theme riêng trong tab **Theme Studio**:
- **Chọn UI Kit gốc**: `overworld-rpg`, `overworld-parchment`, `aether-pearl`, `aether-prismatic`, `tessera-isometric`, `savepoint-obsidian`.
- **Tùy biến Hình học & Vật liệu**:
  - Bo góc (`Border Radius`): Pixel (`2px`), Sharp (`6px`), Rounded (`14px`), hoặc Pill (`24px / 9999px`).
  - Hiệu ứng bề mặt: Kính mờ (`Backdrop Blur`), Khối nổi 16-bit (`Hard Pixel Shadow`), hoặc Phẳng kỹ thuật (`1px Hairline`).
  - Bảng màu tùy chỉnh (`Canvas`, `Surface`, `Primary Accent`, `Secondary Accent`, `Text`) + Hình nền cá nhân hóa (Custom Wallpaper kèm chỉnh độ mờ/tối).
  - Chia sẻ Theme qua file `.aetherium.json` (tương thích ngược `.mctheme.json`).

## 3. Quy tắc Bắt buộc khi Phát triển Giao diện
1. Mọi component giao diện phải sử dụng hệ thống biến CSS trong `src/styles/system.css`.
2. Không sử dụng emoji làm icon — luôn dùng bộ icon vector sắc nét (`lucide-react` hoặc custom pixel/isometric SVG).
3. Đảm bảo độ tương phản chữ đạt chuẩn WCAG AA ($\ge 4.5:1$) trên cả các bộ Kit sáng (`aether-pearl`, `overworld-parchment`) và tối (`overworld-rpg`, `aether-prismatic`, `tessera-isometric`, `savepoint-obsidian`).
