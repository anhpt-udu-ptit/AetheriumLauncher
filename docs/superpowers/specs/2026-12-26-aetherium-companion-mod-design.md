# Aetherium Companion Mod (Fabric 26.3 MVP) — Design Spec

- **Date**: 2026-12-26
- **Status**: Approved
- **Target MVP**: Minecraft `26.3` (unobfuscated, Java 25, Fabric Loader `0.20.1`, Fabric API `0.170.0+26.3`)
- **Future Multi-Version Roadmap**: Stonecutter (`1.21.11`, `1.21.4`, `1.21.1`, `1.20.1`)
- **Constraint**: Do NOT modify existing `instances.json` or the existing `SkyBlock Enhanced (Hypixel)` instance. `enable_aetherium_mod` defaults to `false` on deserialization for existing instances; new Fabric instances default to `true` (opt-out toggle in UI).

---

## 1. OneConfig v1.12.1 Analysis — Strengths vs Weaknesses

| Dimension | OneConfig v1.12.1 (Observed in Workspace) | Aetherium Companion Mod Design |
| --- | --- | --- |
| **Footprint** | 44 nested JARs + Kotlin stdlib + PolyCompose/Skiko | Pure Java 25, **0 heavy dependencies**, target JAR < 1 MB |
| **UX & Config** | Unified dashboard (`Right Shift`), search, profiles, snap HUD editor | Same unified UX, synced to **6 Aetherium UI Kits** via `launcher_bridge.json` |
| **Rendering** | Heavy vector/Skia/Compose pipeline, risk of OpenGL/Vulkan conflicts | Pre-baked procedural Hi-DPI SDF `DynamicTexture` atlas + batched `RenderPipelines.GUI_TEXTURED` 9-slice quads |
| **Blur Cost** | Custom blur/shader passes | Native MC 26.3 `GuiGraphicsExtractor.blurBeforeThisStratum()` **only** when Dashboard/HUD Editor is open (0.00 ms in gameplay) |
| **3rd-Party Mod GUIs** | Closed ecosystem (Only OneConfig-native HUDs) | Tier 1: universal `HudElementRegistry` wrapping + `GuiRenderState` bounds capture; Tier 2: universal `ModMenuApi` config bridge + `ExternalHudAdapter` SPI |
| **Runtime Mod Toggling** | Cannot unload JVM/Mixin mods mid-session | Tier 1: instant module toggle + HUD soft-mute + OneConfig `ModToggle` bridge; Tier 2: DependencyGuard + authenticated loopback IPC Fast Relaunch |
| **Launcher Integration** | Standalone mod | Built into Aetherium Launcher with theme sync, auto-deploy, safe removal, and Quick Play Fast Relaunch |

---

## 2. Zero-FPS-Loss Rendering Architecture

1. **Pre-baked SDF Atlas (`AetheriumSdfAtlas`)**:
   - Single `256×256` `NativeImage` generated once at client start (or theme switch), uploaded to `DynamicTexture` (`aetherium_companion:ui_atlas`).
   - Exact SDF smoothstep templates (white-tinted, ARGB-recolorable): rounded panel (r=12), rounded border ring (r=12), soft drop shadow, control button/input (r=8), control border (r=8), pill/toggle track (r=12), circular thumb, pixel/sharp panel (r=2), and Aetherium isometric `'A'` emblem (32×32).
2. **Batched 9-Slice Rendering (`AetherUiRenderer`)**:
   - Exclusively uses `GuiGraphicsExtractor.blit(RenderPipelines.GUI_TEXTURED, ATLAS_ID, ...)`, `fill`, and `text`.
   - Zero custom GLSL/Vulkan state switches; 100% compatible with Sodium, Iris, ImmediatelyFast, Gnetum, and RenderPearl/Vulkan backends.
3. **Zero-Allocation Gameplay Hot Paths**:
   - `FrameTimeTracker`: fixed `long[120]` ring buffer for FPS, average frametime (ms), 1% low FPS, and Aetherium HUD extract overhead (µs).
   - `CpsCounter`: fixed `long[64]` ring buffers for LMB/RMB timestamps.
   - HUD text strings cached on dirty flags (e.g., 250ms interval for FPS/telemetry, block position change for coordinates/biome).

---

## 3. Multi-Tier HUD Drag-and-Drop & Adapter Architecture

### Tier 1 — Universal `HudElementRegistry` + Vanilla HUD Interception
- `HudElementRegistryImplMixin` tracks all registered HUD layer IDs.
- At `ClientLifecycleEvents.CLIENT_STARTED`, wraps every non-Aetherium layer across `ROOT_ELEMENTS`, `FIRST`, and `LAST` via `HudElementRegistry.replaceElement(id, orig -> AetheriumHudInterceptor.wrap(id, orig))`.
- Uses `replaceElement` (NOT redirecting `RootLayer.extractRenderState`) to stay fully compatible with **Gnetum** (`@WrapMethod` on `RootLayer.extractRenderState`).
- `GuiRenderStateMixin` uses a single static `boolean` fast-path (`if (!GuiBoundsCapture.isCapturing()) return;`) — zero gameplay overhead. While `AetheriumHudEditorScreen` is open, it records `ScreenRectangle` bounds per layer for exact drag hit-testing.

### Tier 2 — Universal Config Bridge & `ExternalHudAdapter` SPI
- `ModConfigBridge` discovers all `modmenu` entrypoints (`ModMenuApi`) via soft reflection — no compile-time dependency on ModMenu and works even without ModMenu installed. Also probes OneConfig `ModToggle` via soft reflection.
- `ExternalHudAdapterRegistry` registers soft adapters for:
  - SkyBlock/GUI: `skyblocker`, `skyhanni`, `customscoreboard`, `odin`, `skyocean`, `feesh`, `sbo`, `oneconfig`.
  - General Fabric HUD: `jade`, `xaerominimap`, `minihud`, `betterf3`, `appleskin`, `sodium`, `iris`, `gnetum`.
  - **Dynamic Catch-All**: automatically surfaces any other installed Fabric mod that registers a `HudElementRegistry` layer or provides a `ModMenuApi` config screen.

---

## 4. 2-Tier Runtime Mod Toggle & Fast Relaunch IPC

- **Tier 1 (0 ms, no restart)**:
  - Toggle any built-in Aetherium module.
  - Soft-mute any intercepted `HudElementRegistry` layer.
  - Toggle compatible OneConfig `ModToggle` mods via reflection.
- **Tier 2 (any `.jar` mod)**:
  - `DependencyGuard` scans `.minecraft/mods/*.jar` and `.jar.disabled`, parses `fabric.mod.json`, builds reverse dependency graph, and warns/protects critical mods (`fabric-api`, `fabric-language-kotlin`, `aetherium_companion`, or depended mods).
  - User clicks **"Áp dụng & Fast Relaunch"** in the Mods Manager tab.
  - `LauncherIpcClient` posts `{ changes: [...], quick_play: { mode, identifier } }` with `X-Aetherium-Token` to `http://127.0.0.1:<ipc_port>/api/mods/apply-and-relaunch`.
  - Mod closes Minecraft (`Minecraft.getInstance().stop()`).
  - After `child.wait()` completes (avoiding Windows JAR file locks), Aetherium Launcher applies `.jar` ↔ `.jar.disabled` renames and immediately relaunches the instance with Quick Play back into the same world/server.

---

## 5. Full Client Suite Modules & Profiles

- **HUD Modules** (batched single pass, draggable, scalable, toggleable):
  - `fps` — FPS + Avg Frametime (ms) + 1% Low FPS
  - `ping` — Server ping (ms) + server address / Singleplayer label
  - `coords` — X/Y/Z + Cardinal Facing + Biome
  - `armor` — 4 armor slots + mainhand/offhand items with durability
  - `potions` — Active effects with amplifier & formatted duration
  - `keystrokes` — WASD + Space + LMB/RMB with live CPS
  - `telemetry` — JVM Heap Used/Max MB + Aetherium HUD overhead (µs)
- **QoL / PvP Modules** (instant 0ms toggle):
  - `zoom` — Hold key (`C`), smooth exponential FOV lerp, scroll wheel zoom (`1.5x–12x`), proportional sensitivity scaling
  - `fullbright` — Lightmap extractor override (no `options.txt` mutation)
  - `toggle_sprint` — ToggleSprint + optional ToggleSneak with subtle HUD pill
  - `freelook` — Hold key (`Left Alt`), 360° camera orbit without turning player
  - `time_weather` — Client-only time lock (Dawn/Noon/Sunset/Midnight/slider) & weather lock (Server/Clear/Rain/Thunder)
- **Profiles**: `Default`, `SkyBlock`, `PvP` + create/duplicate/switch/delete at runtime.

---

## 6. Launcher Integration

- `InstanceConfig.enable_aetherium_mod` (`#[serde(default)]` = `false` for existing instances, defaults to `true` for newly created Fabric instances).
- `src-tauri/src/services/minecraft/companion.rs`:
  - Version registry (`SUPPORTED_COMPANION_VERSIONS`: currently `"26.3"` → `aetherium-companion-mc26.3.jar`).
  - SHA-256 deduplicated sync into `<game_dir>/mods/`; removes stale `aetherium-companion*.jar` when disabled without touching user mods.
  - Atomic writer for `<game_dir>/config/aetherium/launcher_bridge.json`.
  - Authenticated loopback HTTP IPC server (`127.0.0.1:0`, random UUID token, path-traversal validation).
- `src-tauri/tauri.conf.json`: bundles `resources/companion-mods/*`.
- `InstancesPage.tsx`: Fabric toggle in Create Instance modal and Instance Inspector.

---

## 7. Multi-Version Stonecutter Roadmap

The mod separates:
- `com.aetherium.companion.core.*` — pure Java (theme, config, profiles, layout math, undo stack, CPS/frametime ring buffers, dependency guard, IPC client). Zero Minecraft/Fabric imports.
- `com.aetherium.companion.platform.*` — thin MC 26.3 adapter (mixins, SDF atlas, UI renderer, modules, screens, soft adapters).

Next phase can wrap `companion-mod/` with **Stonecutter** (`1.21.11`, `1.21.4`, `1.21.1`, `1.20.1`) keeping 100% of `core/` shared.
