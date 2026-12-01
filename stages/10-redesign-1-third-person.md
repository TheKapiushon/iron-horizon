# Redesign Stage 1 — Pure Third-Person (Remove RTS Traces)

**Scope:** removing the original real-time-strategy layer so the game is one player driving one vehicle.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Gone from the UI layer:** box/marquee unit selection, right-click move orders, waypoint beacons and order markers, RTS camera modes, top-down command view, and the RTS strings in `src/ui/i18n.js`. `menuManager.js` only offers Play → Setup → Vehicle → Loadout → Spawn → Game.
- **Gone from the renderer:** the RTS camera rigs; `chaseCamera.js` is now the only camera system (orbit chase + FLIR pod + missile follow).
- **What remains, deliberately:** `unit.setPath()` / `unit.waypoints` in `src/core/unit.js` and the string-pulling comment in `src/ai/navGrid.js`. These are **AI navigation internals** — the executor feeds them, the player never does. Removing them would break AI movement.
- **Verification:** `scripts/test_stage3_controls.js`, `test_controls_movement_and_tabmap.js`, plus the zero-RTS checks recorded in `PROGRESS.md` §2 and the Redesign-7 section.

## Known issues in this area

1. The word "waypoint" still appears in code/comments; a grep-based audit will flag false positives — check whether the caller is `TacticalExecutor` before touching it.
2. `PROGRESS.md` §3 still describes "switch Tab 2 to Direct Control (`C`)" as a *mode*, leftover language from the RTS→direct-control transition. There is no separate Direct Control mode toggle any more; direct control is the only mode and `KeyC` is free-look/recenter.
3. Some menu/HUD strings and docs still carry RTS-era naming ("units", "roster", "tickets"), which is fine conceptually but keeps the "RTS" vocabulary alive in search results.

## Running log

- **2026-12-01 — Onboarding.** Grepped the tree for `waypoint|selectionBox|rightClickMove|moveOrder`: only AI-side navigation hits remain, no UI or camera code. Confirmed the menu flow contains no RTS screen. No code change.
