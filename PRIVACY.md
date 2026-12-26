# Privacy policy

This program will not transfer any information to other networked systems unless specifically requested by the user or the person installing or operating it.

## Local-only data

Aetherium Launcher stores all user-specific data locally on your computer (under `%APPDATA%\com.aetherium.launcher` and any instance directory you configure):

- Microsoft account session metadata (stored locally on your device)
- Minecraft instances, mods, resource packs, shader packs, worlds, and game logs
- Playtime heatmap, streaks, and launcher preferences/theme settings
- Cached skins, capes, and translations

Aetherium Launcher does **not** operate any telemetry, analytics, advertising, or crash-reporting servers, and does **not** collect, sell, or share personal data.

## User-initiated network connections and third-party services

When you actively use specific features in Aetherium Launcher, the application connects directly to the corresponding external service. Please review their respective privacy policies:

- **Microsoft / Xbox Live / Mojang / Minecraft Services** (OAuth2 sign-in, profile, skin/cape upload, game assets and downloads): [Microsoft Privacy Statement](https://privacy.microsoft.com/privacystatement)
- **Mod & Modpack platforms** (searching, installing, and updating mods/modpacks):
  - [Modrinth Privacy Policy](https://modrinth.com/legal/privacy)
  - [CurseForge / Overwolf Privacy Policy](https://www.overwolf.com/legal/privacy)
  - [FTB Privacy Policy](https://feed-the-beast.com/privacy)
  - [Technic Privacy Policy](https://www.technicpack.net/privacy-policy)
  - [ATLauncher Privacy Policy](https://atlauncher.com/privacy-policy)
- **Mod loaders & Java runtimes** (installing requested loader versions or JRE/JDK):
  - [Fabric](https://fabricmc.net/), [Forge](https://files.minecraftforge.net/), [NeoForge](https://neoforged.net/), [Quilt](https://quiltmc.org/)
  - [Eclipse Adoptium Privacy Policy](https://www.eclipse.org/legal/privacy.php)
- **GitHub Releases API** (checking for and downloading launcher updates; can be disabled in Settings): [GitHub Privacy Statement](https://docs.github.com/site-policy/privacy-policies/github-general-privacy-statement)
- **Public Minecraft server ping & stats endpoints** (when you open the Servers tab or look up player stats): Hypixel, Wynncraft, Minehut, and 2b2t public endpoints.

## Localhost IPC (optional Companion Mod)

When the optional **Aetherium Companion Mod** is enabled on a supported Fabric instance, the launcher opens an authenticated loopback-only HTTP endpoint (`127.0.0.1`) used exclusively for local Fast Relaunch coordination on the same machine. No data leaves your device.

## Changes to this policy

Any updates to this privacy policy will be published in this repository and reflected on the [project homepage](https://anhpt-udu-ptit.github.io/AetheriumLauncher/privacy.html).
