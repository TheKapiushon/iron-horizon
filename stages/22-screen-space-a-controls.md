# Screen-Space Stage A — True Screen-Space Control Rectification & Model Audit

**Scope:** derive the control signs from the actual projection instead of intuition, and prove no model is mirrored.
**Status:** 🟢 done (verified 2026-12-01, static)

## What exists in the code

- **Derivation of record:** with a right-handed Three.js camera looking along +Z, world +X projects to **screen left**. Therefore: camera yaw uses `yaw -= dx * sensitivity` for rightward mouse, and steering must map `A` → screen-left / `D` → screen-right for every class.
- **`src/render/chaseCamera.js`** — yaw/pitch application consistent with that derivation; angular velocity applied as a quaternion update (no Euler-order drift).
- **`src/core/unit.js`** — per-class steering signs aligned with the same convention (tank pivot and differential, ship rudder, aircraft bank/yaw).
- **Model audit:** determinants of every model transform asserted strictly positive (no negative scale, no mirrored node) so a "controls are inverted" report can be attributed to input, not geometry.
- **Verification:** `scripts/test_stageA_screenspace.js` (26 assertions), `test_tank_screenspace.js`, `test_fighter_screenspace.js`, `check_determinants.js`, `test_model_orientations_forward.js`.

## Known issues in this area

1. This stage overrides Stability B's text where they disagree; the screen-space derivation is authoritative (see stage 18).
2. The audit proves determinant signs, not *visual* orientation — a model can be yawed 180° with a positive determinant; that class of bug belongs to stage 07's orientation data.
3. Confirmations are mathematical; no suite asserts "the tank turned the way the arrow points" in a live browser.
4. `normalizeAngle` (the O(1) replacement for the old while-loop) lives in `src/core/sensorSystem.js` and is imported by `gameState.js`; moving it must update both.

## Running log

- **2026-12-01 — Onboarding.** Confirmed the current signs in `chaseCamera.js`/`unit.js`, the O(1) `normalizeAngle` in `sensorSystem.js`, and the determinant-check scripts. No input exercised, no code change.
