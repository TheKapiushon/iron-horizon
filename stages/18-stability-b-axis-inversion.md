# Stability Stage B — Inversion, Mirroring & Input Axis Rectification

**Scope:** correct sign conventions for aircraft attitude and for mouse/keyboard axes.
**Status:** 🟢 done (verified 2026-12-01, static)

## What exists in the code

- **Fighter attitude — `src/core/unit.js`:** bank derived consistently from the right vector (`currentBank = Math.asin(right.y)` with the sign the screen expects), yaw steering sign corrected so `A` yaws left and `D` yaws right.
- **Camera — `src/render/chaseCamera.js`:** mouse forward (`dy < 0`) pitches **up**, backward pitches **down**, right (`dx > 0`) yaws **right**, left yaws left; Invert-Y flips pitch only.
- **Screen-space round (stage 22)** later re-derived the same conventions from the right-handed Three.js basis and fixed the remaining steering sign in `unit.js`, so the authoritative statement today is: *A steers toward screen-left, D toward screen-right, for all five classes*.
- **Verification:** `scripts/test_stageB_invariants.js` (29 assertions), `test_mouse_screenspace.js`, `test_fighter_axes.js`, `test_screen_space_a.js` (`test_stageA_screenspace.js`), `test_stage103_camera_tilt_ad_w_gear.js`.

## Known issues in this area

1. Three documents describe the same conventions with different derivations (`PROGRESS.md` §11 Stability B, §11 Screen-Space A, stages 18/22 here). If signs ever regress, start from the screen-space derivation (stage 22), not from the stability-B text.
2. Invert-Y applies to camera pitch only; aircraft pitch input is not inverted by it, which surprises users who expect a global inversion toggle.
3. Sign conventions are asserted by headless math suites, not by real mouse input; a change that satisfies the math can still feel wrong (see `AGENTS.md` rule d).
4. Any new vehicle class must adopt the same screen-space convention; there is no shared helper enforcing it.

## Running log

- **2026-12-01 — Onboarding.** Read the axis handling in `chaseCamera.js` and `unit.js` and confirmed the screen-space convention is the one currently in force. No input was sent in the browser; no code change.
