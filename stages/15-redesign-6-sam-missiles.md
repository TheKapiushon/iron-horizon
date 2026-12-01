# Redesign Stage 6 — SAM Units & Missile Warfare

**Scope:** playable surface-to-air missile batteries and the air-defence duel: search, track, lock, launch, intercept, and the pilot's counter-play.
**Status:** 🟢 done (verified 2026-12-01, static)

## What exists in the code

- **Units:** `sam_long` (S-400 Triumf) and `sam_medium` (MIM-104 Patriot) in `data/units.json`, both direct-controllable: chassis drive, launcher aim, radar scope on RMB, target cycle on `Ctrl`, fire on LMB/`Space`.
- **Radar & lock:** `src/core/sensorSystem.js` — PPI sweep animation, progressive track→lock with time delay (2.5 s long, 1.8 s medium), lock-break invariants; radar emission toggle ("silent") so the battery can hide from RWR.
- **Launch & flight:** tube launch with muzzle flash and smoke plume, proportional-navigation homing missiles, minimum blind zones (25 m / 15 m) that force standoff, limited canister ammo with reload.
- **Pilot counter-play:** RWR lock-tone audio beeps, HUD threat banner, directional scope arrows, distance and ETA, flare/chaff seduction of radar locks.
- **AI:** SAMs are part of match compositions with standoff positioning outside their own blind zones.
- **Verification:** `scripts/test_stage6_sam.js`, `test_stage5c2_sam.js`, `test_sensors_radar.js`, `capture_sam_evidence.js`, `render_sam_scale_comparison.js`.

## Known issues in this area

1. Missiles are air-only by design; surface-attack mode exists behind `allowSurfaceAttack: true` (Stage 99) — leaving it enabled changes the balance profile silently.
2. The headless 1v1 duel shows a stationary SAM losing to a bombing fighter (documented in `PROGRESS.md` §3 as an accepted doctrine limitation, not a bug); do not "fix" it by nerfing bombs without a balance decision.
3. Blind-zone enforcement depends on target range *at launch* and during flight; a target diving into the zone close to the battery may escape a missile already in the air.
4. RWR is player-only; AI SAMs do not react to being illuminated (see stage 09).
5. Radar-silent mode has no cost beyond losing the track — there is no penalty or cooldown, so it can be toggled freely.

## Running log

- **2026-12-01 — Onboarding.** Verified both SAM classes exist in `data/units.json`, the sensor/lock API in `sensorSystem.js`, and the SAM firing path in `unit.js`. SAM behaviour was **not** exercised in the browser during this task. No values changed.
