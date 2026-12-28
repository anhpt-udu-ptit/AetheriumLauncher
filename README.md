# Aetherium Launcher

**English** · [Tiếng Việt](README.vi.md)

![Version](https://img.shields.io/badge/version-1.0.3-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Platform](https://img.shields.io/badge/platform-Windows%20x64-informational)

[Homepage](https://anhpt-udu-ptit.github.io/AetheriumLauncher/) · [Download](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/latest) · [Code signing policy](CODE_SIGNING_POLICY.md) · [Privacy policy](PRIVACY.md) · [Security](SECURITY.md)

Aetherium Launcher is a free, open-source, ad-free Minecraft launcher for Windows built with Tauri v2 and React 19. It combines isolated instance management across five mod platforms, hardware-aware JVM optimization, a 3D Skin & Cape Studio, a global server directory with live ping, automatic mod & quest Vietnamese translation, and an optional Fabric 26.3 companion mod.

## Screenshots

| Launchpad (Dashboard) | Global Server Directory |
| :---: | :---: |
| ![Aetherium Launcher Launchpad](docs/assets/dashboard.png) | ![Aetherium Launcher Server Directory](docs/assets/servers.png) |

## Features

- **Obsidian Dark & Pearl Light UI**: Crisp dark and light themes with 40 custom adaptive icons, custom image/video Hero backgrounds, blurred now-playing album art backdrop behind the Launchpad and media pill, auto 4-season ambient effects (Spring cherry blossoms, Summer fireflies, Autumn leaves, Winter snow) that pause in-game or when minimized, and built-in **Windows Media Controls**.
- **Microsoft OAuth2 & Offline Accounts**: Sign in with Microsoft (popup flow or device code fallback) or add offline accounts, switch quickly across multiple profiles, and track per-account playtime streaks with a 53-week GitHub-style activity heatmap stored locally.
- **3D Skin & Cape Studio**: Preview models in 3D via `skinview3d`, look up skins by username, upload custom PNG skins, manage capes, and save custom outfits locally (validated and atomically saved).
- **Isolated Instances & 5 Mod/Modpack Sources**: Keep mods, configs, worlds, and saves separated per instance. Browse and install directly from **Modrinth**, **CurseForge** (via Cloudflare Worker proxy with no embedded API keys), **FTB**, **Technic**, and **ATLauncher**. Supports `.mrpack`/`.zip` import & export, visual `options.txt` editing, live running-instance tracking (PID & RAM), mod conflict scanning, and automatic crash analysis.
- **Global Server Directory (1,500+ Servers) & Stats**: Browse 1,500+ global servers (ServerMappings + curated Vietnam servers) with curated popularity ranking for major networks (**Hypixel, DonutSMP, Wynncraft, CubeCraft, PikaNetwork, 2b2t, HeroMC**), chunked live ping with 90-second caching, smooth filters for region, gamemode, **Crossplay**, and **Online**, automatic sync of saved servers to `.minecraft/servers.dat` (NBT), Quick Play IP launching, and keyless player stats (Hypixel, Wynncraft, Minehut, 2b2t).
- **Hardware-Aware JVM Optimizer**: Auto-detects CPU, RAM, and discrete GPU; offers 3 quick Auto-Tune presets (**Potato / Balanced / Competitive PvP**); configures GC flags (PvP Low-Latency, Aikar, Generational ZGC, Shenandoah); auto-installs managed Java 8–25 (Temurin / Azul Zulu); and handles architecture-specific natives including Minecraft 26.x.
- **Automatic Mod & Quest Vietnamese Translation**: Scans `.jar`, `kubejs`, **Patchouli** books, **Advancements**, and quest mods (**FTB Quests**, **BetterQuesting/GTNH**, **Heracles**, **HQM**, **Bountiful**) while preserving formatting codes and creating safe backups.
- **Aetherium Official Modpacks (6 Curated Packs)**: One-click install inside the **Aetherium** catalog tab for FPS-tuned Fabric packs pre-configured with servers and optimized JVM presets (**Hypixel SkyBlock**, **MCC Island**, **DonutSMP**, **Origin Realms**, **PikaNetwork**, **Wynncraft**). Launcher automatically remembers and selects your last-played instance on startup.
- **Optional Companion Mod (Fabric 26.3)**: Pure-Java companion mod (optional per instance) providing in-game Dashboard/Discover/Locker screens, local 3D cosmetics/capes, HUD modules, and **Fast Relaunch** over authenticated loopback IPC (`127.0.0.1`).
- **Hardened v1.0.0 Security**: Cloudflare Worker proxy (`cf-curseforge-proxy/`) keeps CurseForge API keys out of release binaries, tokens are encrypted on disk with **Windows DPAPI**, settings/outfits use atomic writes, `data_root` rejects roots/UNC/traversal/system paths, archive extraction enforces Zip Slip & Zip Bomb limits (`zip 9.10.1`), and both `npm audit` and `cargo audit` report **0 known vulnerabilities**.

## Tech Stack

- **Frontend**: React 19, TypeScript 5.7, Tailwind CSS 3.4, Vite 6, Zustand 5, `skinview3d`, Lucide React.
- **Backend**: Rust 2021, Tauri v2 (System Tray + scoped `assetProtocol`), Tokio, Reqwest, Serde, `zip 9`, Image, Toml, Win32 APIs (`windows`, `Media_Control`).
- **Companion Mod (optional)**: Java 25, Fabric Loader, Fabric API (`companion-mod/`).
- **CurseForge Proxy**: Cloudflare Workers (`cf-curseforge-proxy/`).
- **Supported Platform**: Windows 10/11 64-bit (Microsoft Edge WebView2 Runtime).

## Download & Installation

Download the latest release from [GitHub Releases](https://github.com/anhpt-udu-ptit/AetheriumLauncher/releases/tag/v1.0.3):

- `Aetherium-Launcher-v1.0.3-windows-x64-setup.exe` — Standard NSIS installer with shortcuts and uninstaller.
- `Aetherium-Launcher-v1.0.3-windows-x64.msi` — Windows Installer package.
- `Aetherium-Launcher-v1.0.3-windows-x64-portable.zip` — Extract and run without installing.

Verify file integrity against `SHA256SUMS.txt` and check Authenticode signature:

```powershell
Get-FileHash -Algorithm SHA256 .\Aetherium-Launcher-v1.0.3-windows-x64-setup.exe
Get-AuthenticodeSignature .\Aetherium-Launcher-v1.0.3-windows-x64-setup.exe | Format-List Status, SignerCertificate
```

### Uninstallation

Open **Windows Settings → Apps → Installed apps**, select **Aetherium Launcher**, and click **Uninstall**. To also delete local settings, accounts, and cached files, remove `%APPDATA%\mc-launcher`. For the portable build, delete the extracted folder.

## Build from Source

Requirements: Windows 10/11 64-bit, Node.js 20+, Rust 1.80+ (MinGW-w64 or MSVC), WebView2 Runtime, and Java 8/17/21/25 as needed for Minecraft.

```bash
git clone https://github.com/anhpt-udu-ptit/AetheriumLauncher.git
cd AetheriumLauncher
npm ci
npm run tauri dev      # Development
npm run tauri build    # Production bundle
```

> Public builds set `$env:AETHERIUM_CURSEFORGE_PROXY_URL` pointing to `cf-curseforge-proxy/` so no CurseForge API key is embedded in the binary. For private local builds, you may optionally set `$env:AETHERIUM_CURSEFORGE_API_KEY` (use single quotes in PowerShell if the key contains `$`). Never commit secrets to Git.

## License

Released under the [MIT License](LICENSE).

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io), certificate by [SignPath Foundation](https://signpath.org).

- **Committers and reviewers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Maintainer)
- **Approvers**: [anhpt-udu-ptit](https://github.com/anhpt-udu-ptit) (Repository Owner)
- **Privacy policy**: This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it. See [PRIVACY.md](PRIVACY.md).
- **Full policy & security**: See [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) and [SECURITY.md](SECURITY.md).
