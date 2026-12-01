# Stage 05 — HUD, Menu & Audio

**Scope:** everything the player reads and clicks outside the 3D world: menu flow, match setup, vehicle/loadout screens, tactical spawn selector, in-game HUD, minimap/radar, tactical (Tab) map overlays, pause/defeat/victory, audio and localization.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **`src/ui/menuManager.js` (2205 L)** — owns the whole screen flow and modals: main menu (Play, Online Multiplayer, Settings, Controls, Build stamp) → **Match Setup** (faction, 7 map cards with thumbnails, weather, time of day, difficulty) → **Vehicle Selection** (3D turntable preview via `vehiclePreview.js`, specs) → **Loadout** (hardpoint picker, live weight gauge) → **Tactical Spawn** (`spawnSelector.js`) → GAME. Also ESC pause menu (Resume, Settings, Controls, Restart, Exit), victory/defeat debriefing, confirm dialogs, and the multiplayer room modal (create/join, room code display).
- **`src/ui/directControlHud.js` (4643 L)** — the in-game HUD: compass strip with cardinal markers, speed/altitude/throttle/RPM/gear/telegraph telemetry, weapon hotbar with reload bars, reticles (camera crosshair vs. gun bore), hit markers, floating damage numbers, RWR threat banner and scope arrows, target lock brackets, CCIP marker, no-target/grounded/out-of-range banners, FLIR frame overlay, map toggle button, and HUD suppression while a modal is open.
- **`src/ui/hud.js` (373 L)** — thin `UIOverlay` facade (network info line, minimap update, shared overlays).
- **`src/ui/minimap.js` (167 L)** — read-only radar minimap with heading vectors; throttled to 20 Hz.
- **`src/ui/tacticalMap.js` (1631 L)** — Tab 2D tactical map: target designation (single/multi with Shift/Ctrl-click), ± missile counter, range circles (e.g. 180 m cruise), salvo launch on Enter/Fire, validity badges (READY / OUT OF RANGE / RELOADING / NO AMMO), pointer-lock release + resume prompt, wheel zoom, LOS/BLOCKED column.
- **`src/ui/spawnSelector.js` (1216 L)** — War Thunder-style spawn picker: hillshade relief canvas, wheel zoom 0.75×–4×, drag pan, coordinate grid, vehicle-domain validation, SAM threat rings, target HP pins, anti-stacking offsets, deploy confirm.
- **`src/ui/audio.js` (1242 L)** — `SoundManager` built on Web Audio: procedural oscillators/noise for guns, explosions, radar lock tones, RWR beeps, engine/ambience, with mute/volume and suspend/resume on pause.
- **`src/ui/i18n.js` (665 L)** — data tables: `en` (from line 7) and `fa` (from line 309) with RTL application; used by every screen.
- **`src/ui/inputDebugOverlay.js`, `tuningPanel.js`** — F1 input telemetry overlay and the F4 live tuning panel.
- **Styling:** `src/style.css`, `src/styles/tokens.css` (charcoal/steel palette, chamfered corners, modal z-index hierarchy 10000/10010/10015/10020 with backdrop blur).

## Known issues in this area

1. **HUD logic lives in a 4.6 k-line file.** `directControlHud.js` mixes DOM construction, layout math and game-state polling; HUD regressions are frequent and there is no component boundary.
2. **Localization coverage is asymmetric.** The `fa` block is shorter than `en`; missing keys fall back to English, and RTL layouts are only checked per screen during that screen's stage, never systematically.
3. Modal layering (Stage 107) is enforced by z-index constants and a `has-modal-open` class rather than a router/stack; adding a new modal without registering it re-introduces "HUD draws over dialog".
4. The minimap and HUD are throttled (20 Hz / 10 Hz) to protect frame time; some fast-changing values (lock progress, RWR) can look steppy at high fps.
5. `spawnSelector` performs its own canvas rendering loop (`_startRenderLoop`) alongside the main renderer — two rAF loops exist while the selector is open.
6. Settings (graphics preset, volume, camera distance, sensitivity, invert-Y, throttle mode, flight mode) are persisted per implementation, not through one settings store; each screen reads its own defaults.
7. Menu strings still carry stage-era labels (e.g. build stamp "Stages 0-8 Verified"), which no longer describe the project.

## Running log

- **2026-12-01 — Onboarding.** Verified at runtime (real Chromium, dev server on 127.0.0.1:5173) that the main menu renders with the build stamp `v0.1.0`, the 5 vehicle buttons, Tab map button and AI debug button, canvas alive, no console errors. Screens beyond the main menu were **not** clicked through in this task.
