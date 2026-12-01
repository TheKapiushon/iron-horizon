# Stability Stage D — Aerodynamic Speed Lines & Afterburner Boost

**Scope:** high-speed sensation for aircraft only, without cluttering the crosshair.
**Status:** 🟢 done (verified 2026-12-01, static)

## What exists in the code

- **Speed lines** — fighter-only effect driven by `smoothstep` of speed ratio: 0 at cruise/spawn, fading in from ~0.70 of max speed, full at max/WEP. Geometry is ultra-thin (radius 0.003–0.007) and distributed on a screen-periphery ring (`r ∈ [1.35, 2.7]`) so the centre stays clear.
- **Data-driven:** parameters live in `data/physics.json` (`aircraft.speedLines`) and are tunable live in the **F4** tuning panel, which exports JSON.
- **Afterburner:** WEP ignition triggers a boost flash on top of the nozzle flame; flames themselves stay invisible below 85 % throttle and when `hasAfterburner` is false (`data/engines.json`).
- **Verification:** `scripts/test_stageD_speedlines.js` (20 assertions), `capture_speed_hud_evidence.js`.

## Known issues in this area

1. Speed lines are gated by `unit.domain === 'air'`; bombers inherit them, which is intentional but means a 480 km/h bomber shows fighter-style lines.
2. The effect is camera-space: in the FLIR pod or missile-follow camera, the ring centre must be re-anchored or lines appear off-frame.
3. F4 panel edits are live-only until exported and committed to `data/physics.json`; unexported tuning vanishes on reload.
4. `hasAfterburner` correctness depends on `data/engines.json` aliases; a new airframe without an entry silently gets no flames.

## Running log

- **2026-12-01 — Onboarding.** Verified the `speedLines` block in `data/physics.json` and the F4 tuning panel binding. Effect not viewed in-browser during this task. No change.
