# Map Rebuild — Theaters, Bases, Spawns & Terrain Contact

**Scope:** replacing the single Sinai map with a real theater set: GLB maps at real scale, per-map bases/structures/spawns, elevation grids, shoreline integration, and the tools used to calibrate them.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **7 map entries in `data/maps.json`:** `desert_outpost` (Sinai Gulf, `glbPath: /models/maps/desert_map.glb`, the default), `industrial_airbase`, `fortress_island`, `golden_city`, `sector_78`, `sea_cave` — all live — plus `procedural_island` (`debugOnly: true`, `hidden`, no GLB, tiny 140-radius bounds). Runtime GLBs live in `public/models/maps/` (Draco-compressed; raw sources in `assets/maps/`, ~186 MB before optimization). Map preview thumbnails: `public/images/map_previews/`.
- **Per-map schema (one object per map):** `id, name, nameFa, previewImage, assetSize, loadTimeEst, description(+Fa), type, glbPath, collisionMeshName, scale, rotation, originOffset, seaLevel, size{width,height,depth}, modelDimensions{raw,scaled}, playableBounds{type:'circle', radius, warningRadius, minX/maxX/minZ/maxZ, flightCeiling}, navigableWaterMinDepth, maxTankSlope, spawnPoints{player,enemy}{land,sea,air}, bases{player,enemy}, weatherPreset, defaultTimeOfDay, aiNav{navNodes, combatHotspots}, environment(+Fa), envIcon, supportedVehicles, supportedDomains, minSpawnDistanceRatio, minSpawnDistance, sourceFile, debugOnly, hidden, hasWater`.
- **Scale/bounds:** playable radius 3000–3500 units (fortress_island 3500, most 3000) with a warning ring at 88 %, `flightCeiling: 1500` on every live map, `minSpawnDistanceRatio` ≥ 0.6 so factions start 3.8–5.5 km apart. `METERS_PER_UNIT = 1.0`.
- **Bases & structures:** each map defines **6 bases** (per team: airfield with runway, ground staging base, naval port/anchorage) and exactly **16 structures** (radar, SAM site, depots, hangars, bunkers, piers) nested under `bases[team][base].structures[]`; `src/core/baseManager.js` registers them, applies damage and ticket penalties.
- **Spawns:** `spawnPoints` per domain per team feed `src/ui/spawnSelector.js` — domain validation per vehicle, anti-stacking jitter ≥ 10 m, 6 s spawn protection broken by firing or moving > 35 m, enemy SAM threat rings, target pins, wheel zoom, drag pan, hillshade relief.
- **Terrain integration:** 6 precomputed height grids in `data/*_heights.json` (procedural 256×256 / 128×128 — `desert_outpost`, `industrial_airbase`, `fortress_island`, `golden_city`, `sector_78`, `sea_cave`, plus legacy `desert_map`), chunked LOD with distance/shadow culling (`src/render/chunkedTerrain.js`), shoreline seabed skirt (`innerR = 0.88`), 30 s cold-start combat grace.
- **Tools:** `?maplab=1` Map Lab (shoreline cut, top-down), `scripts/build_maps.js`, `build_height_grid.js`, `generate_all_height_grids.cjs`, `calibrate_*`/`apply_*` scripts, `verify_maps_terrain_contact.js`, `test_ground_contact_bvh.mjs`, `data/map_fps_benchmarks.json`.

## Known issues in this area

1. **Count language drifts** between "6 GLB maps", "7 maps" and "7-map registry": the registry has 7 entries, 6 are playable, the 7th is the debug island. Say which you mean.
2. `playableBounds.flightCeiling = 1500` on every live map is combined with `Math.max(...)` against the unit's own ceiling in `unit.js` — so the **map value always wins** and per-unit fighter ceilings (450 sim units) only apply on the debug island. This is the real reason ceiling tuning can appear to have no effect.
3. Terrain contact is sampled, not guaranteed (BVH cross-check mean offset ≈ 0.095 m); tanks add a 0.45 m model offset plus 7-point clamping. Re-run `test_ground_contact_bvh.mjs` after any map/model change.
4. The shoreline skirt / depth-map binding is the most regression-prone visual code in the project (floating landmass, white bands).
5. All per-map tuning lives in one 142 KB `maps.json`; a hand edit breaks a single map with no schema validation beyond "valid JSON", and `validate_data.js` does not check bounds/spawn sanity.
6. Height grids must be regenerated when a GLB changes, but `build_height_grid.js` only checks freshness of `assets/map/new_map.glb`.
7. `build_maps.js` and most calibration scripts hardcode `D:/IronHorizon` absolute paths.
8. `procedural_island` remains in the registry and in `terrain.js` as dead weight.

## Running log

- **2026-12-01 — Onboarding.** Enumerated the real schema (7 ids; 6 live + 1 debug), counted 6 bases and 16 structures per map, radius 3000–3500 / ceiling 1500, and confirmed the default map streams its GLB in the real browser with no console errors. No map data changed.
