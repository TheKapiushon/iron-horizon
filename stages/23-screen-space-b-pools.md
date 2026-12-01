# Screen-Space Stage B — Freezes, Object Pools & Black Box

**Scope:** remove the remaining freeze causes, stop per-frame allocation in the effects layer, and make a hang diagnosable after the fact.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Freeze elimination:** analytical `O(1)` `normalizeAngle` (exported from `src/core/sensorSystem.js`, imported by `gameState.js`) replaces the angle-wrapping `while` loop that could spin forever on NaN/huge inputs.
- **Freeze Black Box — `src/core/freezeBlackBox.js` (296 L):** a Blob-URL Web Worker heartbeat (500 ms pulse), 2 s stall watchdog, ring buffer of the last 200 telemetry/input events, and IndexedDB persistence; on load it offers a dismissible diagnostics card with a one-click clipboard export. Degrades gracefully when `Worker`/`indexedDB` are unavailable.
- **Pools — `src/render/renderer.js`:** shared geometries/materials plus `_meshPools` for flash (cap 30), explosions (cap 35), projectiles (cap 150), dust/damage puffs (cap 60); `src/render/explosionSystem.js` is a pre-allocated, zero-GC layered system.
- **Pre-warm:** shaders compiled and sounds primed at session start so the first shot does not stall.
- **Verification:** `scripts/test_stageB_soak.js` (18 000 frames / 5 minutes), `test_presets_soak.js`, `test_60s_no_runtime_errors.js`.

## Known issues in this area

1. Pool caps mean overflow is dropped, not queued — saturation looks like missing VFX.
2. The black box only records *stalls over 2 s*; shorter hitches (100–500 ms) are invisible to it, and those are the ones players feel.
3. Worker + IndexedDB diagnostics are dev-facing and persist between sessions; a stale report can be mistaken for the current build. The stamp is not embedded in the record.
4. Soak tests run headless with no real input; they prove frame timing, not interaction.

## Running log

- **2026-12-01 — Onboarding.** Verified the black-box worker/heartbeat/IndexedDB code paths and the pool caps. Boot produced two INIT long-task notes (expected, map decode) and no errors. No change.
