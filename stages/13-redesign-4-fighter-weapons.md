# Redesign Stage 4 — Fighter Weapons: Hardpoint Mounting & Usage

**Scope:** making aircraft stores sit on the real airframe and behave like real stores when released.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **`data/hardpoints.json` (53 sets)** — per-airframe hardpoint coordinates mapped from the GLB geometry (not guesses), with mount type (`pylon`, `bay`, `rail`, `pod`) and accepted weapon families.
- **`data/weapon_dimensions.json` (31 munitions)** — real length/diameter per store; `metersToLocal(meters, modelScale)` converts to model-local units so a 3.7 m AIM-120 does not become a 37 m missile.
- **Mounting — `src/render/unitMesh.js`, `weaponVisuals.js`:** stores are added as scene-graph children of the airframe (not scene-root), procedural pylons bridge the gap between hull surface and store, and each store detaches individually on release. Internal-bay weapons stay concealed until the bay opens (bombers).
- **Release physics — `src/core/unit.js`, `src/core/projectile.js`:** projectile spawns at the store's world position and inherits the aircraft's velocity; boost/coast, gravity, drag and guidance take over from there. Guided bombs carry a real glide envelope (`H·(L/D)`), `cep` and `turnRate`.
- **Aiming aids:** CCIP impact marker (68 px, pulse animation, cluster footprint ring), F3 hardpoint debug view with axes/spheres and coordinate overlay, F4 live nudge panel (position/rotation/pylon height) writing back to `data/hardpoints.json` via export.
- **Verification:** `scripts/test_hardpoints_system.js`, `test_weapon_attachment_and_flames.js`, `test_attachment_validator.js` (856 assertions across 36 models), `test_f5_f16_orientation_and_weapons.js`, `test_stage108_flir_guided_bombs.js`.

## Known issues in this area

1. Hardpoint data is per-model; importing a new GLB (or re-exporting an existing one with a different pivot) invalidates it, and the failure mode is a visibly floating store, not an error.
2. The attachment validator asserts ratios/bounds; it does not know about *visual* clashes (store intersecting gear doors, flap, or another pylon).
3. `sam_s400`-style non-aircraft models share the same station data — editing one airframe's stations can shift a shared alias.
4. Weapon dimension coverage (31 entries) is smaller than the catalog (78 weapons): uncatalogued weapons fall back to a default size.
5. Bay-door sequencing for bombers is procedural; a store released before the doors finish opening can appear to pass through the fuselage.
6. Guided-bomb accuracy depends on the Stage 108 tuning; any change to drag/PN gains requires re-running the 32-drop matrix.

## Running log

- **2026-12-01 — Onboarding.** Confirmed the station/engine/dimension data files and that stores are parented to the airframe path in the render layer. No mounting or geometry changes made.
