# Iron Horizon — Stage Index

One row per stage/round. "Status" is **verified against the code on 2026-12-01**, not copied from `PROGRESS.md`.
Status key: **done** = implemented and reachable in the running build; **partial** = implemented but with a known functional gap or unverified path; **broken** = present but not working.

Legend for the status column: 🟢 done · 🟡 partial · 🔴 broken.

## Original stages

| # | Stage | Scope | Status | File |
|---|---|---|---|---|
| 00 | Setup & Architecture | Vite + vanilla ES modules, core/render/UI separation, data-driven `data/*.json`, launcher, build stamp | 🟢 done | [00-setup.md](00-setup.md) |
| 01 | Terrain & Ocean | 6 GLB theater maps + precomputed height grids, procedural island fallback, Gerstner ocean shader with depth/foam, terrain normals & textures | 🟢 done | [01-terrain-ocean.md](01-terrain-ocean.md) |
| 02 | Physics & Movement | Deterministic 60 Hz fixed-step loop, tri-domain (land/sea/air) kinematics, height/water sampling, ground contact, fault-isolated subsystems | 🟢 done | [02-physics-movement.md](02-physics-movement.md) |
| 03 | Combat & Weapons | `data/weapons.json` (78 weapons), ballistics & guidance, damage/armor, explosions, reload state machine, loadouts, abilities | 🟢 done | [03-combat-weapons.md](03-combat-weapons.md) |
| 04 | AI | Utility scoring, 6 personalities, seeded match plans, perception/memory, nav grid, tactical executor, SAM/doctrine behaviour, disconnect takeover | 🟢 done | [04-ai.md](04-ai.md) |
| 05 | HUD, Menu & Audio | Main menu → setup → vehicle → loadout → spawn flow, in-game HUD, minimap/radar, tactical map, pause/defeat/victory, procedural Web Audio, EN/FA RTL i18n | 🟢 done | [05-hud-menu.md](05-hud-menu.md) |
| 06 | Multiplayer | PeerJS WebRTC host-authoritative rooms, 20 Hz snapshots, client snapshot blending, room codes, AI takeover on disconnect | 🟡 partial | [06-multiplayer.md](06-multiplayer.md) |
| 07 | Visual Polish & Models | 46-model GLB catalog (37 runtime GLBs), Draco/Meshopt pipeline, real dimensions, hardpoints/nozzles, procedural env map, sky/weather, layered VFX, Model Lab | 🟢 done | [07-visual-polish.md](07-visual-polish.md) |
| 08 | Direct Control & Camera | Third-person vehicle control for all 5 classes, quaternion orbit chase camera, FLIR pod, gear state machine, input debug overlay | 🟢 done | [08-direct-control-camera.md](08-direct-control-camera.md) |

## Later rounds

| # | Round | Scope | Status | File |
|---|---|---|---|---|
| 09 | Combat upgrades + sensors | Long/medium SAM batteries, radar lock state machine, RWR, flares/chaff, stealth RCS, 78-weapon catalog, presets | 🟢 done | [09-combat-upgrades-sensors.md](09-combat-upgrades-sensors.md) |
| 10 | Redesign 1 — third-person | Removal of RTS selection/orders/cameras and RTS UI strings | 🟢 done | [10-redesign-1-third-person.md](10-redesign-1-third-person.md) |
| 11 | Redesign 2 — vehicle choice & cameras | 5-vehicle choice at start & respawn, per-class third-person cameras, camera settings sliders | 🟢 done | [11-redesign-2-vehicle-cameras.md](11-redesign-2-vehicle-cameras.md) |
| 12 | Redesign 3 — controls & weapon scheme | Universal W/S/A/D + mouse scheme, per-class key maps, throttle/flight mode settings | 🟢 done | [12-redesign-3-controls.md](12-redesign-3-controls.md) |
| 13 | Redesign 4 — fighter weapons | GLB-derived hardpoints, live pylon mounting, per-store detachment, CCIP marker, F3 hardpoint debug | 🟢 done | [13-redesign-4-fighter-weapons.md](13-redesign-4-fighter-weapons.md) |
| 14 | Redesign 5 — tank & ship weapons | Tank main/coax/recoil, ship turrets/40 mm/ASM/cruise launchers on real deck points | 🟢 done | [14-redesign-5-tank-ship-weapons.md](14-redesign-5-tank-ship-weapons.md) |
| 15 | Redesign 6 — SAM & missile warfare | Playable S-400/Patriot, PPI sweep, track→lock timing, tube launch, proportional navigation, blind zones, RWR | 🟢 done | [15-redesign-6-sam-missiles.md](15-redesign-6-sam-missiles.md) |
| 16 | Redesign 7 — HUD, balance, docs | Compass strip, telemetry, weapon hotbar, hit markers, damage numbers, balance simulator, localization | 🟡 partial (HUD done; recorded balance matrix misses its own counter targets) | [16-redesign-7-hud-balance.md](16-redesign-7-hud-balance.md) |
| 17 | Stability A — loop hardening | Top-scheduled rAF, dual try/catch, error panel, accumulator cap, entity caps, NaN guards | 🟢 done | [17-stability-a-loop-hardening.md](17-stability-a-loop-hardening.md) |
| 18 | Stability B — axis rectification | Fighter inversion, A/D yaw signs, mouse pitch/yaw direction, invert-Y | 🟢 done | [18-stability-b-axis-inversion.md](18-stability-b-axis-inversion.md) |
| 19 | Stability C — camera framing | Screen anchor Y, near plane, initial fighter framing (`fighterScreenWidthRatio`) | 🟢 done (superseded by 24) | [19-stability-c-camera-framing.md](19-stability-c-camera-framing.md) |
| 20 | Stability D — speed lines | Fighter-only aerodynamic speed lines, WEP flash, F4 live tuning | 🟢 done | [20-stability-d-speedlines.md](20-stability-d-speedlines.md) |
| 21 | Stability E — final audit | Cross-stage audit, EN/FA controls text, detached-mesh catalog, suite re-run | 🟢 done | [21-stability-e-final-audit.md](21-stability-e-final-audit.md) |
| 22 | Screen-space A — control rectification | Screen-space A/D rectification, camera yaw sign, quaternion angular update, model determinant checks | 🟢 done | [22-screen-space-a-controls.md](22-screen-space-a-controls.md) |
| 23 | Screen-space B — freezes & pooling | O(1) `normalizeAngle`, freeze black box (Worker heartbeat + IndexedDB), shared geometry/material pools, soak test | 🟢 done | [23-screen-space-b-pools.md](23-screen-space-b-pools.md) |
| 24 | Screen-space C — fighter framing & mounting | Closed-form 70% screen-width framing (current values), 64% anchor, hardpoints as scene-graph children, F4 nudge | 🟢 done | [24-screen-space-c-fighter-framing.md](24-screen-space-c-fighter-framing.md) |
| 25 | Map rebuild | 6 GLB theaters at 5–7 km real scale, 7-map registry, bases/16 targets, real spawns, shoreline skirt, chunked LOD, Map Lab, 6 height grids | 🟢 done | [25-map-rebuild.md](25-map-rebuild.md) |
| 26 | Carrier rebuild | Real USS Nimitz GLB rebuilt (13.99 MB, LOD0 391,597/LOD1 28,072/LOD2 9,229), doubleSided deck, 24 verified parking slots, waterline at origin, draft 11.34m | 🟢 done | [26-carrier-rebuild.md](26-carrier-rebuild.md) |

## Where the numbered stages (V2 1–7, 60s–110, fix rounds) are recorded

`PROGRESS.md` also contains many numbered/one-off stages. To keep the index honest without 50 stub files, each is owned by the stage file that contains its area:

| PROGRESS.md stage(s) | Owned by |
|---|---|
| Stage 1–7 (V2): ship deck launch points, pause/defeat, weapon/reload/abilities, asset audit, import/normalization, bombers & gear, two factions | 05, 06, 07, 11, 14 |
| Bases & Spawn Selection; Stage 73 map selection & tactical spawn | 25 |
| Targeting & Weapon Cam; Stage 96/97/100/105/108/110 FLIR, radar lock, guided bombs | 08, 15 |
| Graphics & Explosions; Stage 83 lighting/IBL; weather variety | 07, 20 |
| Maps & Models Integration; Stage 74/81 map audit, placement, shoreline | 01, 25 |
| Menu & HUD Redesign; Stage 107 modal layering; pause/defeat | 05 |
| Input & Controls Fix; Movement & Ground Snapping; Stage 82/98/103/104/109 controls & ceilings | 02, 08, 12 |
| Model Lab & Loader Pipeline; real scale; Stage 70 engines; Stage 75/102 mounting & nozzles | 07, 13 |
| Weapons & Afterburners; fire-rate/reload fix; weapon & loadout expansion; Stage 111 cruise launch profile | 03, 09 |
| Units, Bomber HUD & Layout fix | 05 |
| Stage 91 performance/DRS; Runtime Hardening; Screen-Space B pools | 23 |
| Stage 99/101 ship & tank grounding, carrier | 02, 26 |

Anything not listed here is still in `PROGRESS.md` verbatim, and the stage table above links to the area that owns it.
