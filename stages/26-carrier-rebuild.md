# Carrier Rebuild — Real Nimitz, Grounding & Deck Points

**Scope:** rebuild the USS Nimitz (CVN-68) carrier from the downloaded Sketchfab model through a repeatable, bake-everything-into-the-GLB pipeline: real hull, real draft, real deck, real parking slots, instanced deck fighters, 3 draw-call LODs, and the systems (waterline, grounding, camera, FPS) that go with it.
**Status:** 🟢 done (verified 2026-12-02, in-browser: Carrier Lab + real game)

## What exists in the code

- **Source audit:** `scripts/audit_carrier_glb.mjs`, `scripts/audit_carrier_source.mjs`, `scripts/render_carrier_source_views.mjs`, `scripts/lib/{glb,draco,png}.mjs`. Old runtime GLB was a broken three re-export (rotated ~90°, X −73..−0.38 m, hull bottom 82.57 m below water, 391,597 tris). Source decoded: 22 solid meshes, 374,431 verts, 37 materials, 0 textures. Measured: length 332.80 m, width 89.95 m, height 72.70 m, waterline beam 40.12 m, draft 11.34 m, deck 18,592 m² at Y≈20.00 m, island X +12..+45 / Z −125..+1 (starboard, aft).
- **Pipeline:** `scripts/rebuild_carrier.mjs` → `public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb` (13.99 MB). Bake contract: metres, Y-up, bow +Z, origin at waterline/mid-length/centreline; asset config is scale 1, rotation/pivot/offset 0, waterlineOffset 0. LOD0 = 391,597 tris (hull 264,077 / deck 36,745 / details 90,775), LOD1 = 28,072, LOD2 = 9,229, nodes `carrier_lod0/1/2` + role children, 3 materials (double-sided, because the source mesh mixes winding). `carrier_deck_fighter.glb` proxy 2,740 tris, length 17.1 m. `data/carrier_hull.json` (draft 11.34, beam 40.12, deck 20.06, 21-point outline + deck outline), `data/deck_slots.json` (24 slots, 12 m min separation, all inside deck outline, none over island, heading toward bow), `data/carrier_build.json`.
- **Data applied:** `scripts/apply_carrier_rebuild_data.mjs` → `data/models.json` (scale 1, rotation/pivot/offset 0, waterline 0, triangles 391,597, trianglesByLod, collision, parking, deckFighterProxy) and `data/units.json` (length 332.8, width 40.8, draftRatio 0.034, deckHeight 20.06, parkingSlots 24). `data/model_overrides.json` carrier rotation set to 0.
- **Code:** `src/render/carrierOptimizer.js` fully rewritten (`prepareCarrierModel`, `createCarrierDeckAircraft(fighterTemplate)`, `updateCarrierLodVisibility`, `DECK_FIGHTER_URL`). `modelLoader.js` calls `prepareCarrierModel(root)` when `config.category === 'carrier'`. `unitMesh.js` loads the proxy GLB, adds `carrier_deck_aircraft_instanced`. `renderer.js` calls `updateCarrierLodVisibility`. `main.js` routes `?carrierlab=1`. `src/core/unit.js` imports `carrier_hull.json`, waterline map 0, guards `>= 0.0`, `_isCarrierHullValid` outline sampling. New `src/render/carrierLab.js` (top/side/bow views, waterline line, deck grid, slot crosses, instanced deck fighters).
- **Tests:** Stage 88 suite `scripts/test_carrier_deck_and_waterline.js` (45/45 pass), `scripts/test_carrier_waterline_tank_contact.js` (140/140 pass), `scripts/test_ship_grounding_and_tank_penetration.js` (34/34 pass). LOD0 391,597 tris budget 400,000. Size assertions [12,17] MB.
- **Evidence:** `evidence/carrier_pipeline_views/{side_waterline,top,front_stern_on}.png`, `evidence/carrier_source_views/{side_x_y,top_x_z,front_z_y}.png`, `evidence/carrier_lab_{top,side}_{v2,v3,v4}.png`, `evidence/carrier_game_{player_camera,vehicle_select,loadout,spawn_select}_01.png`.
- **In-browser verification:** Carrier Lab loads (waterline Y 0, hull bottom −11.34, 24 slots, LOD0 391,597/LOD1 28,072/LOD2 9,229). Real game: Nimitz selectable as player vehicle, deploys at sea, chase camera frames it, FPS 60 (Vite dev server, Node 20).
- **start.bat:** pending double-click test.

## Known issues in this area

1. The source mesh mixes winding (deck wound face-down); resolved by doubleSided materials, not by flipping geometry.
2. LOD1/LOD2 (28k / 9k tris) use vertex-cluster decimation; their normals can cancel on thin plates, so they switch in only beyond 240 m / 900 m.
3. Deck aircraft are instanced: cannot be individually animated or destroyed, only hidden wholesale.
4. The carrier is the heaviest asset (13.99 MB); the test budget is 400,000 triangles.
5. One pre-existing loadout warning (`ship_aa_cannon_40mm` not allowed in slot 4) is unrelated to the carrier rebuild.

## Running log

- **2026-12-02 — Rebuild.** Ran the full pipeline: source audit → decode → measure → role split → cluster decimation → LODs → slots → hull outline → proxy → views. Applied data to models/units. Rewrote carrierOptimizer. Edited modelLoader, unitMesh, renderer, main, unit. Added carrierLab. Rewrote Stage 88 test. Fixed waterline guard (>= 0.0) and waterline map (0).
- **2026-12-02 — Bug fixes.** Draco byte-length fix (GetAttributeDataArrayForAllPoints/GetTrianglesUInt32Array take byte length). GLB accessor index fix (builder.addAccessor must push into gltf.accessors). Carrier override rotation cleared in model_overrides.json. ModelLoader createInstance no longer applies -90° Y. Lab fixes: log depth buffer, double-sided hull, lighting, waterline line instead of plane, dynamic framing.
- **2026-12-02 — Verification.** 45/45 + 140/140 + 34/34 node tests pass. Vite build passes. Browser Carrier Lab + real game screenshots captured. FPS 60.
