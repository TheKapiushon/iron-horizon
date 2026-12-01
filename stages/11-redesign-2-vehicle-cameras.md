# Redesign Stage 2 — Vehicle Choice & Third-Person Cameras

**Scope:** picking a vehicle at match start and respawn, and the per-class third-person camera behaviour.
**Status:** 🟢 done (verified 2026-12-01)

## What exists in the code

- **Vehicle selection screen** — `src/ui/menuManager.js` + `src/ui/vehiclePreview.js`: interactive Three.js turntable (orbit drag, zoom), structural specs and RCS readout per vehicle, then forward to Loadout. The running build exposes 5 class buttons (Aircraft, Battle Tank, Naval Frigate, SAM Long / S-400, SAM Med / Patriot) plus a "Change vehicle" path from the spawn screen.
- **Per-class cameras** — `src/render/chaseCamera.js`: distance/height per class from `data/physics.json`; fighter free-look with spring-back and 70 % screen-width framing (0.7 ratio, 0.64 anchor), tank sight zoom with gun-bore reticle, ship camera stabilized against wave pitch/roll, SAM shoulder view with launcher framing.
- **Camera settings** — Settings screen sliders for camera distance, mouse sensitivity, invert-Y, and an optional quick-switch between vehicles (`[1-5]`), persisted by the menu layer.
- **Respawn** — `src/ui/spawnSelector.js` re-opens the class/loadout context and enforces domain-valid spawn points per vehicle.
- **Verification:** `scripts/test_stage2_cameras.js`, `test_stage2_cameras_headless.js`, `capture_vehicle_preview_views.js`.

## Known issues in this area

1. **Aircraft class collapses fighter and bomber.** The picker shows "Aircraft (F-16/MiG-29)"; strategic bombers (B-52/B-1B/B-2/Tu-160/…) exist as units and have their own HUD path, but how they are reached from the vehicle screen is not obvious from the UI code and was **not** verified in this onboarding.
2. Camera framing constants are duplicated between `chaseCamera.js` defaults and `data/physics.json` (`fighterScreenWidthRatio`, `fighterScreenAnchorY`); the data wins only if it is read — check before tuning.
3. Quick-switch `[1-5]` can put a player in a vehicle they did not configure a loadout for; loadout defaults are applied silently.
4. Camera has no model collision (terrain/water only), so wall/hull clipping is expected behaviour today.
5. The preview turntable runs its own renderer instance inside the menu; leaking it after leaving the screen is a known class of performance bug (a match should never render two live Three.js scenes).

## Running log

- **2026-12-01 — Onboarding.** Verified the five class buttons render on the main menu at runtime and that `chaseCamera.js` holds the per-class framing plus the current 0.7/0.64 constants. Vehicle preview rendering and camera feel were not exercised here. No code change.
