# Stage 03 — Combat & Weapons

**Scope:** everything a weapon does between "fire" and "damage": catalog data, firing/reload lifecycle, ballistics and guidance, hit resolution, explosions, loadouts and abilities.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **`data/weapons.json`** — 78 weapons under a top-level `weapons` object, 14 categories (cannon 22, air-to-air missile 8, guided bomb 8, free-fall bomb 7, land-attack cruise missile 6, anti-ship missile 6, SAM 10, rocket 2, CIWS 2, MG 1, anti-radiation missile 2, air-to-ground missile 2, anti-tank missile 1, generic missile 1). Fields: `damage, blastRadius, speed, range, fireRate, magazineSize, reserveAmmo, reloadTime, guidance, lockTime, seekerCone, seekerFov, fuseType, mountType, weight, ammoCount, targetDomains, effects, vfxKey, sfxKey, magazine, reserve, fuse, warheadWeight, spread`, plus Stage 108's `glideRatio`, `cep`, `turnRate` for guided bombs.
- **`src/core/weapon.js`** — `WeaponInstance`: magazine/reserve bookkeeping, 5-state reload lifecycle (READY / FIRING / RELOADING / EMPTY / RESUPPLY), cooldown from `1/fireRate`, guidance envelope helpers (`getGuidedBombStatus`, glide range `H·(L/D) + V·√(2H/g)`).
- **`src/core/projectile.js` (830 L)** — ballistics and seekers: gravity drop, wind drag, boost/coast, 3D true proportional navigation (N≈4.5, terminal 5.5), seeker cone/loss-of-lock, proximity and impact fuses, swept-segment collision, terrain following for cruise missiles, direct-hit registration on the designated target.
- **`src/core/unit.js`** — per-class firing logic: cannon heat/overheat, turret traverse lag, recoil, coax MG, shell cycling, dual turrets, rangefinding, hardpoint stores and detachment, salvo release, ammunition depletion.
- **`data/hardpoints.json` (53 sets) + `data/weapon_dimensions.json` (31 munitions)** — where each store physically hangs, and its real size in metres.
- **`src/core/loadoutManager.js`** — slot validation and weight/agility penalties; **`src/core/abilities.js`** — smoke, APS, thermal, flares/chaff, afterburner, radar-silent, decoys, CIWS auto.
- **`src/render/weaponVisuals.js`, `engineVisuals.js`, `explosionSystem.js`** — tracers, muzzle flash, missile plumes, and the pooled explosion system (fireball cooling, smoke columns, sparks, debris, shockwave rings, dust/scorch decals, water geysers, burning wrecks) scaled by warhead weight.
- **Verification assets:** `scripts/test_weapons_core.js`, `test_weapons_reload.js`, `test_weapons_fire_cycles.js`, `test_stage3_weapons_headless.js`, `test_stage106_weapon_accuracy_range_sam.js`, `test_stage108_flir_guided_bombs.js`, `balanceSimulator.js`, `duel_balance_matrix.js`.

## Known issues in this area

1. **Catalog drift.** `PROGRESS.md` states 17, then 27, then 76 weapons in different sections; the file actually defines 78 and `validate_data.js` prints "78 weapons defined". Any doc count must be re-derived, never copied.
2. **Duplicate key bindings** in `src/render/directInput.js`: `reload` and `switchAam` both on `KeyR`; `freeLook` and `recenterCamera` both on `KeyC`; `ability2` on `KeyZ` while `cyclePodZoom` also uses `KeyZ`. Context-dependent by design, but ambiguous and repeatedly a source of bugs.
3. `cannon` (22) dominates the category histogram — many entries look like per-aircraft duplicates tuned for a single unit; reconciling them into shared families is undone work.
4. Guided-bomb accuracy is altitude/speed sensitive and only guaranteed by the Stage 108 32-drop matrix; changing drag, `turnRate` or `glideRatio` invalidates that matrix, which must be re-run.
5. Damage variance uses `Math.random`, so balance runs are statistical, not deterministic.
6. Explosion/particle caps (`150` projectiles, `35` explosions, `60` particles) are enforced in `renderer.js`; exceed them and effects are dropped silently rather than queued.
7. `public/data/weapons.json` is a copy of `data/weapons.json` kept in sync only by `validate_data.js`.

## Running log

- **2026-12-01 — Onboarding.** Counted the real catalog (78 weapons, 14 categories) and confirmed `validate_data.js` resolves every unit loadout reference against it. Recorded the key-binding collisions as a live risk for the controls stage. No balance or weapon values changed.
