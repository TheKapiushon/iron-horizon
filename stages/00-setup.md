# Stage 00 — Setup & Architecture

**Scope:** build system, module layout, data-driven configuration layer, launcher, build stamp, project hygiene.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Runtime:** Vite 5.4.21 + vanilla ES modules, Three.js `^0.170.0`, `three-mesh-bvh`, `peerjs`. No gameplay framework, no bundler config file — `index.html` is the entry (`<script type="module" src="/src/main.js">`).
- **Layering (enforced by convention, not tooling):**
  - `src/core/` — simulation only, no Three.js scene graph: `gameState.js` (1028 L), `unit.js` (4678 L), `projectile.js` (830 L), `weapon.js`, `terrain.js`, `sensorSystem.js` (602 L), `baseManager.js` (629 L), `abilities.js`, `loadoutManager.js`, `factionManager.js`, `environmentConfig.js`, `physicsConfig.js`, `unitConversions.js`, `freezeBlackBox.js`, `constants.js`.
  - `src/render/` — Three.js layer: `renderer.js` (3410 L), `chaseCamera.js` (1295 L), `seaMesh.js`, `sky.js`, `weather.js`, `explosionSystem.js`, `modelLoader.js`, `carrierOptimizer.js`, `directInput.js`, plus the labs (`modelLab.js`, `mapLab.js`, `hardpointEditor.js`, `orientationEditor.js`).
  - `src/ui/` — DOM/HUD/menus: `menuManager.js` (2205 L), `directControlHud.js` (4643 L), `hud.js` (373 L), `tacticalMap.js` (1631 L), `spawnSelector.js` (1216 L), `minimap.js`, `audio.js`, `i18n.js`, `tuningPanel.js`, `vehiclePreview.js`, `inputDebugOverlay.js`.
  - `src/ai/`, `src/net/`, `src/main.js` (905 L, the fixed-step loop and all wiring).
- **Data layer (`data/`, mirrored to `public/data/` by the validator):** `units.json` (52 units, 650 KB), `weapons.json` (78), `maps.json` (7 maps, 142 KB), `sensors.json` (8), `physics.json`, `ai_personalities.json` (10 match plans, 6 personalities, compositions, difficulties, perception), `factions.json`, `models.json` (46), `model_overrides.json`, `hardpoints.json` (53 sets), `engines.json` (58), `weapon_dimensions.json` (31), `real_dimensions.json` (75), `deck_slots.json`, plus 7 precomputed `*_heights.json` grids and audit/benchmark JSON.
- **Run path:** `Start.bat` → `scripts/launcher_prep.js` (6 steps: deps stamp, `validate_data.js`, height-grid cache, asset check, build stamp, port 5173–5190 + Vite + readiness poll + browser). `Start.bat test` runs 28 headless suites.
- **Build stamp:** `scripts/generate_build_stamp.js` → `src/buildStamp.js` + `public/buildStamp.json`, rendered bottom-right on the main menu.

## Known issues in this area

1. `scripts/build_maps.js` (and several calibration scripts) hardcode `D:/IronHorizon/...` absolute paths — they only run on this machine.
2. `scripts/launcher_prep.js` step 4 calls `npm run build:map`, which is **not** a script in `package.json` (fixed in this onboarding: it now calls `node scripts/build_maps.js`). It only triggers if `public/models/desert_map.glb` is missing.
3. No test framework, no test runner: suites are plain `node scripts/test_*.js` scripts with hand-rolled assertions; ~120 test scripts and ~70 `capture_*` evidence scripts share one flat `scripts/` directory.
4. `validate_data.js` only validates `units/weapons/maps/ai_personalities/desert_map_heights`; `sensors.json`, `physics.json`, `models.json`, `engines.json`, `hardpoints.json` are unchecked there.
5. `data/` and `public/data/` duplicate each other; only the validator keeps them in sync, and drift shows up in `git status` when someone edits one side.
6. `npm run dev` uses port 5175 while the launcher uses 5173–5190; running `npm run dev` directly is not the supported path.
7. Legacy root-level files from the old workflow are still present: `test_stage*.js`, `test_browser*.js` at repo root, `PROGRESS_restored.md`, `PROGRESS_stage6_exact.md`, `PROGRESS.html`, `PROGRESS.pdf`, `eslint_report.json`, dozens of PNG proofs.

## Running log

- **2026-12-01 — Onboarding.** Created `AGENTS.md`, `stages/` and this record. Verified Node 20.10.0 / npm 10.2.3 / Vite 5.4.21 present; `Start.bat` serves HTTP 200 on 5173 and the game boots to the main menu in the real browser (map loaded in 772 ms, PeerJS init OK, no console errors — only two FreezeBlackBox long-task notes during INIT). Fixed the stale `npm run build:map` call. Note: from Git Bash the batch must be invoked as `cmd.exe /c '.\Start.bat'`; a bare `Start.bat` is not resolved by cmd in that context (double-click and cmd prompt work fine).
