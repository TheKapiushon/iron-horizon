# Stage 08 — Direct Control & Camera

**Scope:** how the player drives and looks: the input layer, the third-person chase/orbit camera, sight/zoom, the FLIR targeting pod, gear and free-look, and the debug overlays used to prove controls work.
**Status:** 🟢 done (verified 2026-12-01), with the runtime caveats below

## What exists in the code

- **`src/render/directInput.js` (684 L)** — the single key/mouse map (`KEY_MAP`) for all classes: `KeyW/S/A/D` + arrows throttle/steer, mouse look, LMB primary, RMB sight/zoom, `Space` secondary, `Ctrl/Q` cycle secondary, `KeyR` reload (also `switchAam`), `KeyB`/`Mouse1` drop A2G, `KeyX` flares, `KeyZ`/`KeyE` ability 2, `KeyY` ability 3, `KeyT`/`KeyF` radar + pod lock, `Shift`/`KeyU` missile cam, `KeyV` pod, `KeyN` thermal, `KeyZ` pod zoom, `Tab` tactical map, `KeyC` free-look/recenter, `KeyG` gear. Tap/hold tracking, pointer-lock lifecycle, `onKeyEvent` hook for F1.
- **`src/render/chaseCamera.js` (1295 L)** — quaternion orbit camera with unbounded 360° yaw, terrain/water collision push-out, per-class framing from `data/physics.json` (`fighterScreenWidthRatio 0.7`, `fighterScreenAnchorY 0.64`), camera near plane 0.1 m, sight zoom, free-look spring-back, missile-follow camera with explosion hold and smooth return, and the **FLIR/targeting pod** implementation (`toggleAircraftFlirPod`, gimbal clamps, stepped zoom, thermal modes, ground picking against `getTerrainHeight`, autopilot hold).
- **`src/core/unit.js`** — direct-control branches per class (tank transmission/RPM/turret lag, ship telegraph/rudder/compartments/rangefinding, aircraft mouse-aim/stall/WEP/gear, SAM chassis + launcher), plus `isDirectControlled` guards used across physics.
- **`src/ui/directControlHud.js`** — the HUD that renders all of the above; **`src/ui/inputDebugOverlay.js`** — F1 real-time key events/handler/camera-mode telemetry; F3 telemetry card, F4 tuning panel, F8 ground-contact visualizer.
- **Docs of record:** `PROGRESS.md` §11–§13 (screen-space/stability rounds) and stages 17–24 in this folder.

## Known issues in this area

1. **Key collisions** (`KeyR` reload vs AAM switch, `KeyC` free-look vs recenter, `KeyZ` ability 2 vs pod zoom). Context-resolved, but it means "the R key is broken" reports need the current vehicle and pod state first.
2. **Ceiling semantics (Stage 109, uncommitted).** `unit.js` normalizes `flightCeiling` with `rawCeiling > 1000 ? /10` and implements a 25-unit soft fade for fighters; `data/physics.json` `aircraft.ceiling` is 450 (≈4500 display m). Mixing display metres and sim units in the same field is the standing trap here.
3. **Two contradictory framing records.** Stability C (stage 19) claims an 18.9 % screen-width fill; Screen-Space C (stage 24) claims exactly 70 %. The code uses 70 % (`fighterScreenWidthRatio: 0.7`), so stage 19's numbers are historical only — do not "restore" them.
4. FLIR pod autopilot (heading/altitude/speed hold) overrides flight inputs; leaving pod view mid-maneuver can drop the aircraft back into whatever throttle it held.
5. Pointer lock cannot be acquired without a trusted click, so headless/simulated-event tests cannot exercise mouse-look; this is exactly why rule (d) in `AGENTS.md` requires a real browser.
6. The camera has no collision against models (only terrain/water), so third-person view can clip through hulls and buildings.
7. Controls text is localized in two places (Controls Help screen + `i18n.js`); adding a binding means editing the key map, the help text and both languages.

## Running log

- **2026-12-01 — Onboarding.** Verified `KEY_MAP`, the quaternion orbit camera, FLIR pod entry points (`toggleAircraftFlirPod` / `toggleFighterFlirPod`) and the current framing constants in `data/physics.json`. Confirmed the game boots and the camera initializes in the real browser; **no control or camera input was exercised** in this task (no key presses were sent), so control behaviour is unverified as of this entry.
