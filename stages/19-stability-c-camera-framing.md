# Stability Stage C — Camera Framing, Screen Anchor Y & Near Plane

**Scope:** where the vehicle sits on screen and how close the camera can get without clipping the airframe.
**Status:** 🟢 done, **superseded** by Screen-Space Stage C (stage 24) for the framing numbers

## What exists in the code

- **Screen anchor** — `data/physics.json` `aircraft.fighterScreenAnchorY = 0.64` (Stage 24 value; Stability C introduced the closed-form anchor at 0.625). The anchor keeps the vehicle's centre at a fixed fraction from the top of the screen at any aspect ratio.
- **Follow distance** — `fighterScreenWidthRatio = 0.7` (Stage 24's 70 % screen-width fill; Stability C's 18.9 % figure is obsolete). Distance is derived from FOV + aspect + the vehicle's real length.
- **Near plane** — camera near plane 0.1 m, which removed gun-barrel and missile-launcher clipping across zoom levels.
- **Camera pause / recovery** — `chaseCamera.js` clamps the camera above water and pushes it out of terrain.
- **Verification:** `scripts/test_stageC_framing.js`, `test_stageC_framing_weapons.js`, `debug_stageC_framing.js`.

## Known issues in this area

1. **Two contradictory records.** This stage claims 18.9 % width fill / 62.5 % anchor; stage 24 claims 70 % fill / 64 % anchor. The code matches stage 24. Do not restore the Stability C numbers — this file keeps them only as history.
2. Framing constants are per class but only the aircraft ones are in data; tank/ship/SAM framing is code-side in `chaseCamera.js`.
3. Anchor math is aspect-driven; ultra-wide (21:9) and 4:3 are covered by stage 24's tests, but very short viewports (mobile landscape) are not.
4. Near plane 0.1 m can cause depth-precision z-fighting on distant terrain when the far plane is 16 000; the renderer accepts this trade to keep cockpits clean.
5. The anchor is applied on top of terrain/water clamps, so on steep slopes the vehicle can drift off-anchor instead of the camera clipping ground.

## Running log

- **2026-12-01 — Onboarding.** Confirmed the live constants (`0.64` anchor, `0.7` width ratio, near plane 0.1) and marked this stage's numbers as historical. No camera change.
