# Stage 07 — Visual Polish & Models

**Scope:** the art pipeline and everything that is drawn: GLB models and their catalogs, materials/lighting/sky, VFX, and the in-game labs used to calibrate models.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Model catalog — `data/models.json`** (46 entries; `id, name, fileName, country, force, category, runtimePath, triangles, …`) with **37 runtime GLBs** in `public/models/runtime/{USA,Russia}/…` (20 USA, 17 Russia). `data/model_overrides.json` patches pivots/orientation; `data/real_dimensions.json` (75 vehicles) and `data/weapon_dimensions.json` (31 munitions) hold real-world metres; `data/engines.json` (58) and `data/hardpoints.json` (53 sets) hold mounting/afterburner geometry.
- **Loading — `src/render/modelLoader.js`, `modelConfig.js`, `modelAnimationManager.js`:** GLTFLoader with Draco + Meshopt, class-based scale/waterline offsets, lazy loading with distance LOD, node animations (gear, bomb bay, radar sweep, turret/barrel, launchers), and a "MODEL FAILED: <id>" billboard instead of a silent procedural substitute.
- **Materials/lighting — `src/render/renderer.js`, `proceduralEnvMap.js`, `sky.js`, `weather.js`, `atmosphericFog.js`:** PMREM procedural IBL for PBR metal, ACES Filmic tone mapping, sRGB output, sun/shadow frustum sized for 56 m wings and 155 m destroyers, Rayleigh sky dome, weather-driven fog and ocean color.
- **VFX — `src/render/explosionSystem.js` (916 L), `weaponVisuals.js`, `engineVisuals.js`, `altitudeCues.js`:** zero-GC pooled explosions (cooling fireballs, smoke columns, sparks, debris, shockwave rings, decals/geysers), missile/afterburner trails, shock-diamond flames gated below 85 % throttle, speed lines (fighter only).
- **Labs / editors:** `?lab=1` Model Lab (5 class rows, 10 m grid, bounding boxes, wireframe, true-scale trio), `?maplab=1` Map Lab (shoreline cut, top-down), F3 hardpoint/nozzle debug view, `hardpointEditor.js` (2037 L) and `orientationEditor.js` — interactive drag markers with JSON export.
- **Assets:** `public/models/*.glb` (Fighter, Tank, Ship, sam_s400, sam_patriot, desert_map), `public/models/maps/` (6 theaters), `public/draco/`, `public/fonts/` (Vazirmatn, Chakra Petch, Share Tech Mono), `public/images/map_previews/`. Licenses in `LICENSES.md`.

## Known issues in this area

1. **9 of 46 catalog entries have no runtime GLB** (46 catalog vs 37 files). They are placeholders/missing; the "10 missing" figure in `PROGRESS.md` is stale by one.
2. **`sam_s400.glb` is CC-BY-NC-4.0** — non-commercial only; blocks any commercial release until replaced (`LICENSES.md` warns about this).
3. **`desert_map.glb` license marked "needs info"** — provenance still unconfirmed.
4. Models are heavy (Tank 7.5 MB, Ship 11.4 MB, maps up to ~95 MB of runtime GLBs); dust/smoke/material bugs here surface as frame-time spikes on low-end GPUs, not as errors.
5. Pivot/orientation calibration is per-model data (`model_overrides.json`) derived by scripts that hardcode `D:/IronHorizon` paths; re-importing an asset silently loses calibration until the script is re-run.
6. Shader-level features (speed lines, foam, FLIR thermal) are sensitive to Three.js version; the project is pinned to `three ^0.170.0` — upgrading is a visual-subsystem task, not a dependency bump.
7. `.chrome_test_profile_*` folders and dozens of proof PNGs sit in the repo root from the old capture workflow.

## Running log

- **2026-12-01 — Onboarding.** Verified catalog sizes (46 models / 37 runtime GLBs / 58 engine sets / 53 hardpoint sets / 31 weapon dimension entries / 75 real dimension entries), the Draco/Meshopt loader wiring, and that the map + models load without console errors in the real browser. No visual work performed.
