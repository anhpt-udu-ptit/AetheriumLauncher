# Aetherium: Hypixel SkyBlock Optimized (`MC 26.3 Fabric`)

Modpack Hypixel SkyBlock tối ưu hiệu năng và độ nhẹ dành riêng cho **Aetherium Launcher**, phát huy điểm mạnh của *SkyBlock Enhanced*, *Skyblocker Modpack*, *ALAND's Optimized* và *Fabulously Optimized*, đồng thời loại bỏ toàn bộ bloat và mod trùng tính năng với `Aetherium Companion`.

## Thành phần chính (`50` file từ Modrinth + `aetherium-companion-mc26.3.jar`)

- **Lõi Hypixel SkyBlock (13):** `Skyblocker`, `SkyHanni`, `Odin` (legit Modrinth), `Aaron's Mod`, `SkyOcean`, `SkyBlockPv`, `BTRBZ`, `ModernWarpMenu`, `SkyBlock Item List` (thay REI để nhẹ hơn), `Catharsis`, `HypixelModAPI`, `Feesh`, `SBO`.
- **Tích hợp sẵn:** `Aetherium Companion Mod` (`overrides/mods/aetherium-companion-mc26.3.jar`) — HUD hiện đại, Server Translator (5 kỹ thuật chống limit, phím `G`/`X`/`V`/`J`), 3D Cosmetics & Pets, Title Screen tùy chỉnh, Fullbright, Crosshair.
- **Tối ưu hiệu năng & Visuals (23):** `Sodium`, `Sodium Extra`, `Reese's Sodium Options`, `Iris Shaders`, `Sodium Shadowy Path Blocks`, `Lithium`, `FerriteCore`, `ImmediatelyFast`, `Gnetum` (cache HUD), `EntityCulling`, `MoreCulling`, `Particle Core`, `ModernFix-mVUS`, `BadOptimizations`, `Ixeris`, `Dynamic FPS`, `RRLS`, `Language Reload`, `AsyncLogger`, `WindowsPriorityBoost`, `PacketFixer`, `NoChatRestrictions`, `Stfu`.
- **QoL & Quản lý (4):** `ModMenu`, `Tooltip Scroll`, `MouseTweaks`, `YOSBR`.
- **Thư viện (8):** `Fabric API`, `Fabric Language Kotlin`, `YACL v3`, `Cloth Config`, `Fzzy Config`, `Placeholder API`, `UILib`, `Iconographic`.
- **Resource Packs (2):** `FurSky Reborn.cats.zip`, `Skyblock Dark UI 1.19 for 26.1.2+.zip`.

> 100% Client-side & Hypixel Watchdog-safe. Không cài bloat `OneConfig`, `poly*`, `REI`, `C2ME`, `ServerCore`, `VMP`, `EMF/ETF`.

## Cách build lại `.mrpack` và cài instance test

```powershell
$py = "C:/Users/Tunahn/.gemini/config/toolchains/skills-runtime/python/Scripts/python.exe"
& $py "d:\MC Launcher\modpacks\hypixel-skyblock\build_mrpack.py"
# Hoặc build + cài thẳng instance mới:
& $py "d:\MC Launcher\modpacks\hypixel-skyblock\build_mrpack.py" --install-instance aetherium-hypixel-skyblock
```

Đầu ra mặc định: `d:\MC Launcher\modpacks\hypixel-skyblock\dist\Aetherium-Hypixel-SkyBlock-26.3.mrpack`.
