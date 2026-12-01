# Screen-Space Stage C — Fighter Framing, Weapon Mounting & Live Nudge

**Scope:** the definitive aircraft framing, hardpoint parenting without drift, and the F4 nudge workflow that replaced guesswork.
**Status:** 🟢 done (verified 2026-12-01) — this stage's numbers are the live ones

## What exists in the code

- **Framing:** closed-form follow distance producing **70 % screen-width fill** across 16:9, 16:10 and 4:3, with the vehicle centre at **64 % from the top**. Both values are in `data/physics.json` (`aircraft.fighterScreenWidthRatio = 0.7`, `fighterScreenAnchorY = 0.64`) and consumed by `chaseCamera.js`.
- **No speed-lag drift:** reported `Δdist = 0.0000 m` between camera and airframe; terrain ground-clearance clamp ≥ 0.8 m keeps the camera out of hills.
- **Mounting:** all hardpoints, pylons and weapons converted to **direct scene-graph children of the fighter node**, eliminating the world-space drift that made stores "float" during rolls. Coordinates mapped from `Fighter.glb` and exported to `data/hardpoints.json`.
- **Live nudge:** F4 panel with position X/Y/Z, rotation pitch/yaw/roll and pylon height per station, with JSON export/import.
- **Verification:** `scripts/test_stageC_framing_weapons.js` (20 assertions), `debug_stageC_framing.js`, `test_weapon_attachment_and_flames.js`.

## Known issues in this area

1. These numbers supersede stage 19's (18.9 % / 62.5 %); never restore the older pair.
2. `chaseCamera.js` keeps default constants that duplicate the data values — if `data/physics.json` fails to load, the fallback silently changes the framing.
3. Parenting all stores to the airframe node means a bay-door animation that transforms the node also moves the stores; sequencing is handled in `unit.js`/`modelAnimationManager.js` and is easy to break.
4. The nudge panel writes JSON for a human to paste; there is no validation that the pasted station is inside the hull.
5. Framing is verified for 16:9/16:10/4:3 only.

## Running log

- **2026-12-01 — Onboarding.** Confirmed the live `0.7` / `0.64` values and the airframe-parented store path; noted them as authoritative over stage 19. No change.
