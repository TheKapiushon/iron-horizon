# Redesign Stage 3 — Vehicle Combat Controls & Weapon Scheme

**Scope:** the universal control scheme shared by all five classes, plus per-class weapon cycling and the settings that modify feel.
**Status:** 🟢 done (verified 2026-12-01, static)

## What exists in the code

- **`src/render/directInput.js` — `KEY_MAP`** (the single source of truth):
  - movement: `KeyW/ArrowUp` throttle/climb forward, `KeyS/ArrowDown` brake & reverse, `KeyA/ArrowLeft` left, `KeyD/ArrowRight` right;
  - view: mouse look, `KeyC` free-look + recenter, `Tab` tactical map, wheel = weapon cycling (not zoom);
  - weapons: LMB primary, RMB sight/zoom, `Space` secondary, `Ctrl/Q` cycle secondary, `KeyR` reload / AAM switch, `KeyB`/`Mouse1` A2G drop, `KeyX` flares, `KeyZ`/`KeyE` and `KeyY` abilities;
  - sensors: `KeyT`/`KeyF` radar + pod lock, `KeyV` FLIR pod, `KeyN` thermal, `KeyZ` pod zoom, `Shift`/`KeyU` missile camera;
  - chassis: `KeyG` landing gear.
- **Per class:** tank `R/N/1-3` gears, pivot turn, main gun + independent coax MG; ship telegraph steps with rudder heel, dual turrets, 40 mm AA + Harpoon/ASM cycling; aircraft mouse-aim, WEP, stall, AGM/AAM/bomb selection; SAM chassis drive + launcher aim + radar scope on RMB + target cycle.
- **Settings:** throttle mode (hold vs toggle) and flight mode (mouse-aim vs direct) live in the Settings screen and are consumed by `unit.js`/`chaseCamera.js`.
- **Help surface:** Controls Help modal in `menuManager.js`, mirrored in `i18n.js` (EN + FA).
- **Verification:** `scripts/test_stage3_controls.js`, `test_controls_camera_flight.js`, `test_camera_relative_wasd.js`, `test_stage103_camera_tilt_ad_w_gear.js`.

## Known issues in this area

1. **Overloaded keys** — `KeyR` (reload vs AAM switch), `KeyC` (free-look vs recenter), `KeyZ` (ability 2 vs pod zoom). Behaviour depends on the active vehicle and pod state, which makes bug reports ambiguous.
2. Help text, `KEY_MAP`, `i18n.js` (both languages) and some HUD hints must be edited together; they drift.
3. Mouse aim is gated by pointer lock, so it cannot be verified by simulated DOM events (see `AGENTS.md` rule d).
4. Wheel is bound to weapon cycling — any code that also uses wheel for zoom (tactical map zoom does) must capture the event before it reaches the vehicle.
5. Settings are read per subsystem with local fallbacks; there is no single typed settings object, so a missing field silently falls back to a hardcoded default.

## Running log

- **2026-12-01 — Onboarding.** Read the whole `KEY_MAP` and recorded the collisions and the settings consumers. **No key or mouse input was sent in the real browser during this task**; the control scheme is verified by reading the code and the existing suites, not by a fresh interaction test.
