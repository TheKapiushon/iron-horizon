# Redesign Stage 5 — Tank & Ship Weapons

**Scope:** ground and naval gunnery/missilery: what the tank and the warship fire, how it feels, and where it comes out of the hull.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Tank (`src/core/unit.js`, `data/weapons.json`):** fast flat main-gun shell with a small gravity drop (4.2), muzzle flash, hull pitch recoil (−0.04) and barrel recoil (−0.35 m), impact explosion, reload bar; independent coaxial MG on rapid cycle (0.08 s) with tracer rounds and spread; `Ctrl` cycles main shell types and the coax, LMB fires the selected one, `Space` fires the coax at any time. ATGM/HE/AP families in the catalog.
- **Ship:** 40 mm Bofors AA on LMB with tracers against air/land/sea; `Space` fires the selected missile; `Ctrl` cycles cruise missile (Tomahawk) ↔ heavy ASM (Harpoon Heavy: 240 dmg, 12 m blast, 10 s reload); 128 mm turrets with recoil and hull heel roll; rangefinder lead indicator; compartment damage (hull/engine/rudder/magazine) with detonation risk; four real deck launch points (`lp_cruise_fwd_port`, `lp_cruise_fwd_stbd`, `lp_asm_mid_port`, `lp_asm_mid_stbd`) in `data/deck_slots.json`, attached to the ship scene graph (the fake canister boxes were deleted).
- **Missile flight:** vertical booster climb (vy = 28) then transition to cruise/ASM profile; Tomahawk terrain-following.
- **HUD:** reload bars, shell/missile counter, launch-point debug markers in F3, F4 nudge for launch points.
- **Verification:** `scripts/test_stage5_weapons.js`, `test_weapons_fire_cycles.js` (312 assertions), `test_sam_launchers_and_movement.js`, `test_ship_tabmap_sam.js`.

## Known issues in this area

1. Tank coax and main gun share the reload state machine; the historical "weapons fire only once" bug came from that shared state and from an early-return in direct control. Regression guard is `test_weapons_fire_cycles.js` — run it after any weapon tick change.
2. Ship deck launch points are hardcoded per carrier/ship model in data; a re-scaled hull silently moves the missile spawn inside the deck.
3. Turret firing arcs (bow/stern blocks) are code-side, not data-side, so per-ship arcs need code edits.
4. Tomahawk terrain-following plus the 180 m range circle in the Tab map must stay consistent; changing one without the other produces "READY" launches that fall short.
5. Reload/counter UI is rebuilt every frame from weapon state; a missing field renders `undefined` rather than failing loudly.

## Running log

- **2026-12-01 — Onboarding.** Verified the ship launch-point data (`data/deck_slots.json`), the tank/ship weapon families in the 78-weapon catalog and the reload-bar HUD hooks. No weapon values or visuals changed.
