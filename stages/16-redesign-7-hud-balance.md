# Redesign Stage 7 — HUD, Polish, Balance & Documentation

**Scope:** the dark military HUD as it exists today, plus the balance simulator and the documentation/build-stamp pass that closed the redesign round.
**Status:** 🟡 partial — HUD/polish 🟢; the recorded balance matrix does **not** meet its own counter targets

## What exists in the code

- **HUD** (`src/ui/directControlHud.js`): crosshair and gun-bore reticle, full compass strip with cardinal markers, vehicle telemetry (speed, altitude, throttle/WEP, RPM, gear, telegraph, compartments, radar), universal weapon hotbar with reload indicators, read-only radar minimap with heading vectors, hit markers and 3D floating damage numbers.
- **Balance tooling:** `scripts/balanceSimulator.js` (100 rounds per matchup), `scripts/duel_balance_matrix.js` (18 matchups), `scripts/simulate_100_matches.js`, `tuneBalance.js`.
- **Docs/stamp:** `PROGRESS.md`, `LICENSES.md`, `scripts/generate_build_stamp.js` → on-screen stamp, bilingual EN/FA UI text.
- **Verification:** `scripts/test_visual_and_hud_fixes.js`, `test_stage7_hud.js`, `capture_hud_evidence.js`, `capture_speed_hud_evidence.js`.

## Known issues in this area

1. **Balance matrix contradicts its targets.** `PROGRESS.md` §4 records: fighter vs tank → 1 % fighter wins (target 60–70 %); SAM vs fighter → 0 % SAM wins (target 70–85 %); ship vs fighter → 100 % draws (timeout). Only "tank beats SAM" and "ship beats SAM" match intent. Those numbers are the last recorded run; they have not been re-derived during onboarding.
2. Draws/timeouts (40 s) are counted as outcomes rather than failures, so the matrix can look "complete" while two matchups decide nothing.
3. Balance numbers are statistical (`Math.random` in damage variance) — a single run is not reproducible.
4. The build stamp advertises outdated content ("Stages 0-8 Verified", "Sinai Gulf GLB Map", "5 Match Plans") that no longer matches the project.
5. HUD damage numbers and hit markers are world-space DOM elements; they had to be explicitly suppressed under modals (Stage 107) — a new overlay must join that suppression list.

## Running log

- **2026-12-01 — Onboarding.** Confirmed the HUD feature set is present in `directControlHud.js` and that the stamp renders in the running build. Re-read the recorded balance table and flagged the inverted counters as an open, unresolved issue rather than a completed "done". No balance run was executed in this task.
