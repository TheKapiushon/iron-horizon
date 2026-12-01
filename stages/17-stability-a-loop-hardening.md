# Stability Stage A — Game Loop Freeze Elimination & Crash Hardening

**Scope:** make one bad frame unable to kill a match.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **`src/main.js` loop:** `requestAnimationFrame(gameLoop)` is scheduled at the **top** of the frame, so a throw later in the frame cannot stop the next one. The simulation block is wrapped in `try/catch` per subsystem with `logSystemError('<SYSTEM>', err)` (INPUT_SYSTEM, PHYSICS_MOVEMENT_SYSTEM, AI_SYSTEM, NETWORK_SYSTEM, MATCH_RULES, plus HUD/RENDER paths).
- **Freeze protection:** `accumulator` capped at 5 sub-steps per frame and zeroed when it exceeds two steps; `freezeBlackBox.setPhase()` markers before each subsystem.
- **Entity caps in `src/render/renderer.js`:** projectiles 150, explosions 35, particles 60; NaN guards on unit/projectile transforms; mesh pools (`_meshPools`) instead of per-shot allocation.
- **Error surface:** runtime error panel/banner rendered from the logged subsystem errors; `src/core/freezeBlackBox.js` adds a post-mortem card from IndexedDB after a >2 s stall.
- **Why it existed:** the original crash was a `null p.velocity` dereference that threw inside the animation frame and silently halted every subsequent frame.
- **Verification:** `scripts/test_stageA_freeze.js`, `test_fault_injection_proof.js`, `test_stageB_soak.js` (18 000 frames), `test_60s_no_runtime_errors.js`.

## Known issues in this area

1. Errors are *contained*, not *fixed*: a throwing subsystem keeps throwing every frame and floods the log; deduplication exists but the underlying bug stays live.
2. Caps drop overflow silently (projectiles/explosions/particles vanish) — a saturation bug looks like a VFX bug.
3. `try/catch` around hot paths inhibits JIT optimization; the loop is intentionally defensive at a small perf cost.
4. The panel is a dev-facing surface; there is no user-facing "something went wrong" recovery path other than quitting to menu.

## Running log

- **2026-12-01 — Onboarding.** Verified the top-scheduled rAF, per-subsystem try/catch and FreezeBlackBox phases in `src/main.js`, and the pooled entity caps in `renderer.js`. Boot in the real browser produced only two `[FreezeBlackBox] Long task detected` notes during INIT (2564 ms + 244 ms) and no errors. No code change.
