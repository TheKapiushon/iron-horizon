# Stage 02 — Physics & Movement

**Scope:** the simulation clock, domain partitioning (land / sea / air), unit kinematics, ground-and-water contact, and the fault isolation that keeps a bad frame from killing the match.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Clock — `src/main.js`:** single `requestAnimationFrame` loop scheduled at the top; `accumulator += frameTime`; `while (accumulator >= FIXED_TIMESTEP && subSteps < 5) { gameState.update(FIXED_TIMESTEP); enemyAI.update(FIXED_TIMESTEP, gameState); accumulator -= FIXED_TIMESTEP; }`; the accumulator is zeroed when it exceeds 2 steps (freeze protection). Every subsystem is wrapped in its own `try/catch` with `logSystemError(<SYSTEM>, err)` (INPUT, PHYSICS_MOVEMENT, AI, NETWORK, MATCH_RULES, HUD, RENDER … ) and `freezeBlackBox.setPhase()` breadcrumbs.
- **`src/core/unit.js` (4678 L)** — per-unit state machine and kinematics for `air` / `land` / `sea`:
  - land: gear/RPM/steer, slope deceleration, 7-point contact sampling (`FL, FR, ML, MR, RL, RR, Center`) with ridge detection and a post-attitude safety floor;
  - sea: telegraph throttle steps, hull-relative steering, 9-point hull footprint sampling for grounding, wave pitch/roll response, draft/waterline;
  - air: mouse-aim/direct flight, bank/pitch/yaw quaternions, stall buffet, WEP, soft flight ceiling, gear drag, ground-clearance clamp;
  - shared: `setPath()`/`waypoints` navigation consumer, damage/compartments, spawn protection, respawn.
- **`src/core/physicsConfig.js` + `data/physics.json`** — per-class tuning only (`aircraft`, `bomber`, `tank`, `ship`, `sam_long`, `sam_medium`): speeds, turn/roll/pitch rates, drag, climb, `ceiling`, `cruiseAltitude`, G limits, gear limits, speed-line and framing constants. `$schema`/description at top; code is expected not to hardcode these.
- **`src/core/terrain.js`** — `getTerrainHeight` / `getTerrainAt` / `getWaterHeight` (see stage 01) are the only ground/water queries.
- **`src/core/constants.js`, `unitConversions.js`** — `METERS_PER_UNIT = 1.0`, the sim→display factor (`F = 10.0`) that produces believable km/h, km, m and Mach readings per class.
- **Freeze instrumentation:** `src/core/freezeBlackBox.js` (296 L) — Worker heartbeat, 2 s stall watchdog, IndexedDB persistence of the last 200 telemetry/input events, dismissible diagnostics card.

## Known issues in this area

1. **Unit ceiling units are ambiguous.** `data/physics.json` `aircraft.ceiling = 450` means 4500 display metres (sim units), while `unit.js` also accepts a spec `flightCeiling` that may arrive in display metres and normalizes with `rawCeiling > 1000 ? rawCeiling / 10 : rawCeiling`. That heuristic (Stage 109) is a unit patch, not a unit system — any new ceiling value between 1000 and 4500 is mis-scaled.
2. `unit.js` is a 4.7 k-line monolith mixing five vehicle classes, damage, weapons, sensors and navigation; changes have a wide blast radius and no unit-test seam.
3. Physics is deterministic in principle, but `Math.random` is still used in damage/spread paths; `balanceSimulator` therefore uses its own seeded path, so headless balance numbers are not bit-identical to live play.
4. AI navigation still consumes `unit.setPath()`/`waypoints` — legitimate for AI movement, but it is the same code RTS move orders used to drive, so "no RTS pathing left" is true at the UI layer only.
5. Ground/water contact is sampled, not solved: fast movers can tunnel through ridges between samples (mitigated by the safety floor, not eliminated).
6. `FIXED_TIMESTEP` and the 5-substep cap live in `main.js` while related caps live in `constants.js`; a slow frame silently drops simulation time rather than warning.

## Running log

- **2026-12-01 — Onboarding.** Verified the fixed-step loop, per-subsystem try/catch and FreezeBlackBox wiring in `src/main.js`; verified `physics.json` class blocks and `METERS_PER_UNIT` in `constants.js`. Noted Stage 109's fighter ceiling work is present but uncommitted (`unit.js`, `physics.json`, `units.json`) — recorded in stage 08 and in `PROGRESS.md`. No behavioral change made.
