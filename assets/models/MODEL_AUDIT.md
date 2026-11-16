# Iron Horizon - Comprehensive 3D Model & Roster Audit

**Date of Audit:** November 2026  
**Target Directory:** `D:\IronHorizon\assets\models`  
**Audit Scope:** READ-ONLY inspection of all 35 GLB 3D models across Russian and American factions.  
**Strict Compliance Rule:** No asset files were modified, moved, renamed, or deleted.

---

## 1. Executive Summary & Inventory Overview

A recursive scan of `D:\IronHorizon\assets\models` discovered **35 GLB files** totaling **259.98 MB** uncompressed footprint.
- **Russia (17 models, 149.33 MB):** 3 Tanks, 3 Strategic Bombers, 6 Fighters (Gen 3/4/5), 4 Naval vessels (1 Carrier, 3 Combatants), 1 Air Defense SAM.
- **USA (18 models, 110.65 MB):** 3 Tanks, 3 Strategic Bombers, 7 Fighters (Gen 3/4/5), 4 Naval vessels (1 Carrier, 3 Combatants), 1 Air Defense SAM.

All 35 models are valid GLB binary containers. Zero broken internal textures or missing external image paths were detected (all textures are embedded as PNG/JPEG buffers inside GLB chunks). However, severe architectural anomalies exist regarding:
1. **Extreme polycount disparity** (ranging from 3,528 triangles up to 391,597 triangles on a single ship).
2. **Wild scale discrepancies** (models span from 0.17 units up to 55,166 units, representing cm, mm, meters, and inches).
3. **Severe faction misattributions** (Soviet heavy tank IS-7, British Chieftain, German Brandenburg frigate, and Chinese Type 054A frigate placed under USA; French Charles de Gaulle carrier placed under Russia).
4. **Duplicate geometry** (`Makin-Island.glb` is an exact duplicate of the British/Dutch WWII destroyer *Icarus* already used in `Ship.glb`, rather than the USS Makin Island LHD-8 amphibious assault ship).
5. **Absence of licenses and documentation** (zero README or LICENSE files in the entire assets directory).

---

## 2. Comprehensive Model Audit Table

| # | Country | Force | Category | File Name | Format | Size (MB) | Triangles | Vertices | Materials | Textures | Bounding Box [X, Y, Z] (Model Units) | Estimated Real Dimensions (L × W × H m) | Up / Fwd Axis | Nodes / Meshes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | **Russia** | Air Defense | SAM / Anti-Air | `s-400.glb` | GLB | 17.42 MB | ۲۷٬۸۹۸ | ۳۲٬۲۶۸ | 2 | 4 | [1422.7, 876.5, 1580.3] | 13.5 × 3.1 × 3.8 m | +Y / +Z / -Z | 10 / 3 |
| 2 | **Russia** | Air | Strategic Bomber | `tu-160.glb` | GLB | 7.97 MB | ۵۱٬۹۰۶ | ۱۵۵٬۴۴۳ | 4 | 1 | [237.3, 54.3, 225.5] | 54.1 × 55.7 × 13.1 m | +Y / +X / -X | 12 / 5 |
| 3 | **Russia** | Air | Strategic Bomber | `tu-22.glb` | GLB | 16.22 MB | ۱۲۶٬۳۱۷ | ۱۳۲٬۹۹۴ | 16 | 15 | [1198.7, 326.1, 1487.8] | 42.4 × 34.28 × 11.05 m | +Y / +Z / -Z | 25 / 23 |
| 4 | **Russia** | Air | Strategic Bomber | `tu-95.glb` | GLB | 15.60 MB | ۸۳٬۲۸۳ | ۴۹٬۹۹۰ | 12 | 14 | [39.9, 12.1, 42.4] | 46.2 × 50.1 × 12.12 m | +Y / +Z / -Z | 62 / 30 |
| 5 | **Russia** | Air | Fighter (Gen 3) | `mig-21.glb` | GLB | 1.67 MB | ۴٬۲۴۰ | ۶٬۸۱۱ | 2 | 2 | [161.3, 42.5, 73.3] | 14.1 × 7.15 × 4.12 m | +Y / +X / -X | 9 / 3 |
| 6 | **Russia** | Air | Fighter (Gen 3) | `mig-23.glb` | GLB | 14.44 MB | ۴۵٬۵۰۱ | ۵۲٬۲۸۰ | 35 | 22 | [197.6, 113.6, 442.8] | 16.7 × 13.97 × 4.82 m | +Y / +Z / -Z | 362 / 228 |
| 7 | **Russia** | Air | Fighter (Gen 4) | `Mig-29.glb` | GLB | 5.97 MB | ۳۳٬۹۸۱ | ۴۰٬۴۵۱ | 4 | 3 | [176.7, 48.2, 113.6] | 17.3 × 11.36 × 4.73 m | +Y / +X / -X | 21 / 9 |
| 8 | **Russia** | Air | Fighter (Gen 4) | `Su-27.glb` | GLB | 3.36 MB | ۱۴٬۵۸۹ | ۱۴٬۶۰۵ | 2 | 2 | [15.4, 10.9, 24.4] | 21.9 × 14.7 × 5.9 m | +Y / +Z / -Z | 51 / 24 |
| 9 | **Russia** | Air | Fighter (Gen 5) | `Su-35.glb` | GLB | 6.07 MB | ۳۱٬۴۱۶ | ۳۸٬۶۸۴ | 4 | 3 | [218.8, 61.4, 147.8] | 21.9 × 15.3 × 5.9 m | +Y / +X / -X | 19 / 8 |
| 10 | **Russia** | Air | Fighter (Gen 5) | `Su-57.glb` | GLB | 21.98 MB | ۳۱٬۹۲۹ | ۴۰٬۴۳۹ | 4 | 3 | [195.9, 45.7, 141.7] | 20.1 × 14.1 × 4.6 m | +Y / +X / -X | 19 / 8 |
| 11 | **Russia** | Sea | Navy (Aircraft Carrier) | `charles_de_gaulle_aircraft_carrier.glb` | GLB | 7.71 MB | ۱۴٬۰۰۹ | ۱۸٬۹۸۲ | 3 | 3 | [17282.6, 16756.4, 55166.2] | 261.5 × 64.36 × 60 m | +Y / +Z / -Z | 6 / 3 |
| 12 | **Russia** | Sea | Navy (Ships) | `kirov-class_cruiser.glb` | GLB | 6.59 MB | ۶۶٬۰۵۶ | ۷۶٬۳۶۱ | 12 | 9 | [0.0, 0.0, 0.2] | 252 × 28.5 × 59 m | +X / +Z / -Z | 122 / 61 |
| 13 | **Russia** | Sea | Navy (Ships) | `sovremenny-class_destroyer.glb` | GLB | 5.63 MB | ۴۸٬۹۲۵ | ۵۶٬۶۳۱ | 9 | 7 | [0.2, 0.3, 1.1] | 156 × 17.3 × 42 m | +X / +Z / -Z | 2206 / 1101 |
| 14 | **Russia** | Sea | Navy (Ships) | `steregushchiy_class_corvette.glb` | GLB | 2.10 MB | ۲۳٬۳۸۵ | ۳۲٬۵۴۵ | 1 | 1 | [0.4, 1.0, 3.2] | 104.5 × 13 × 25 m | +X / +Z / -Z | 3 / 1 |
| 15 | **Russia** | Land | Tank | `russian_tank_kv-122_prototype.glb` | GLB | 13.53 MB | ۴۳٬۴۸۱ | ۵۹٬۱۷۳ | 2 | 6 | [199.9, 120.5, 364.7] | 6.75 × 3.25 × 2.7 m | +Y / +Z / -Z | 8 / 6 |
| 16 | **Russia** | Land | Tank | `russian_tank_kv-1s.glb` | GLB | 13.46 MB | ۴۲٬۳۳۴ | ۵۷٬۷۱۹ | 2 | 6 | [135.4, 111.9, 283.4] | 6.75 × 3.25 × 2.64 m | +Y / +Z / -Z | 8 / 6 |
| 17 | **Russia** | Land | Tank | `russian_tank_kv1_up-_armored.glb` | GLB | 13.57 MB | ۴۲٬۵۸۰ | ۵۸٬۳۸۷ | 2 | 6 | [135.4, 113.1, 275.4] | 6.75 × 3.32 × 2.71 m | +Y / +Z / -Z | 8 / 6 |
| 18 | **USA** | Air Defense | SAM / Anti-Air | `Patriot.glb` | GLB | 2.59 MB | ۱۳٬۶۴۹ | ۱۹٬۶۵۸ | 2 | 2 | [22.6, 11.1, 10.2] | 10 × 2.8 × 3.6 m | +Z / +X / -X | 8 / 6 |
| 19 | **USA** | Air | Strategic Bomber | `b-52.glb` | GLB | 2.83 MB | ۱۶٬۶۱۶ | ۲۱٬۳۹۲ | 27 | 20 | [56.0, 11.5, 48.8] | 48.5 × 56.4 × 12.4 m | +Y / +X / -X | 47 / 31 |
| 20 | **USA** | Air | Strategic Bomber | `B1.glb` | GLB | 0.72 MB | ۱۰٬۰۷۹ | ۷٬۷۳۹ | 15 | 8 | [40.8, 9.0, 45.4] | 44.5 × 41.8 × 10.4 m | +Y / +Z / -Z | 62 / 15 |
| 21 | **USA** | Air | Strategic Bomber | `B2.glb` | GLB | 5.75 MB | ۶۱٬۵۰۷ | ۴۱٬۷۵۷ | 5 | 3 | [6.7, 3.0, 16.2] | 21 × 52.4 × 5.18 m | +Y / +Z / -Z | 40 / 13 |
| 22 | **USA** | Air | Fighter (Gen 3) | `F-4.glb` | GLB | 7.26 MB | ۴۸٬۲۶۲ | ۶۰٬۷۸۶ | 5 | 3 | [191.6, 54.6, 117.7] | 19.2 × 11.7 × 5 m | +Y / +X / -X | 21 / 9 |
| 23 | **USA** | Air | Fighter (Gen 3) | `F-5.glb` | GLB | 1.28 MB | ۱۵٬۰۶۷ | ۱۴٬۵۱۹ | 32 | 17 | [37.3, 9.4, 32.4] | 14.4 × 8.13 × 4 m | +Y / +X / -X | 120 / 32 |
| 24 | **USA** | Air | Fighter (Gen 4) | `F-15.glb` | GLB | 3.71 MB | ۳٬۵۲۸ | ۱۰٬۵۸۴ | 2 | 2 | [218.5, 64.3, 147.2] | 19.4 × 13 × 5.6 m | +Y / +X / -X | 9 / 3 |
| 25 | **USA** | Air | Fighter (Gen 4) | `F-16.glb` | GLB | 4.36 MB | ۴٬۵۰۴ | ۱۳٬۴۱۵ | 4 | 3 | [5.8, 2.8, 9.1] | 15 × 9.96 × 4.88 m | +Y / +Z / -Z | 41 / 19 |
| 26 | **USA** | Air | Fighter (Gen 4) | `F-18.glb` | GLB | 4.56 MB | ۴٬۲۷۰ | ۱۲٬۸۱۰ | 3 | 2 | [185.3, 51.1, 139.3] | 17.1 × 12.3 × 4.7 m | +Y / +X / -X | 9 / 3 |
| 27 | **USA** | Air | Fighter (Gen 5) | `F-22.glb` | GLB | 12.92 MB | ۱۰۶٬۳۹۳ | ۹۷٬۲۵۲ | 29 | 33 | [13.7, 5.4, 18.9] | 18.9 × 13.56 × 5.08 m | +Y / +Z / -Z | 122 / 82 |
| 28 | **USA** | Air | Fighter (Gen 5) | `F-35.glb` | GLB | 1.47 MB | ۱۲٬۱۶۸ | ۱۴٬۶۷۸ | 18 | 4 | [18.5, 6.0, 13.1] | 15.7 × 10.7 × 4.38 m | +Y / +X / -X | 253 / 148 |
| 29 | **USA** | Sea | Navy (Aircraft Carrier) | `uss_nimitz_cvn-68_aircraft_carrier.glb` | GLB | 15.72 MB | ۳۹۱٬۵۹۷ | ۴۹۴٬۲۵۳ | 37 | 0 | [13321.6, 2910.3, 3600.7] | 332.8 × 76.8 × 73 m | +Y / +X / -X | 50 / 43 |
| 30 | **USA** | Sea | Navy (Ships) | `Brandenburg_class_frigate.glb` | GLB | 1.86 MB | ۱۸٬۲۲۰ | ۲۴٬۶۵۹ | 1 | 1 | [4.2, 1.1, 0.5] | 139 × 16.7 × 35 m | +Z / +X / -X | 3 / 1 |
| 31 | **USA** | Sea | Navy (Ships) | `Makin-Island.glb` | GLB | 22.51 MB | ۲۴۸٬۲۰۶ | ۲۷۶٬۰۶۷ | 90 | 70 | [0.2, 0.5, 1.7] | 257 × 32 × 56 m | +X / +Z / -Z | 94 / 90 |
| 32 | **USA** | Sea | Navy (Ships) | `Roose-type-054a_class_frigate.glb` | GLB | 8.61 MB | ۶۷٬۷۴۲ | ۹۷٬۹۴۰ | 6 | 6 | [17.7, 34.2, 135.5] | 134 × 16 × 35 m | +X / +Z / -Z | 15 / 13 |
| 33 | **USA** | Land | Tank | `chieftain_mk-5.glb` | GLB | 6.23 MB | ۵۵٬۱۴۷ | ۵۹٬۶۸۰ | 10 | 9 | [154.2, 167.3, 459.9] | 7.5 × 3.5 × 2.9 m | +X / +Z / -Z | 13 / 11 |
| 34 | **USA** | Land | Tank | `is-7_heavy_tank.glb` | GLB | 1.79 MB | ۱۱٬۲۴۹ | ۱۶٬۱۱۹ | 2 | 3 | [0.7, 0.8, 2.5] | 7.4 × 3.44 × 2.48 m | +X / +Z / -Z | 4 / 2 |
| 35 | **USA** | Land | Tank | `t29_heavy_tank.glb` | GLB | 1.61 MB | ۱۰٬۴۸۸ | ۱۵٬۰۷۸ | 2 | 3 | [0.8, 1.0, 2.5] | 7.6 × 3.8 × 3.2 m | +X / +Z / -Z | 4 / 2 |

---

## 3. Separable Parts & Hierarchy Analysis

Vehicle simulation mechanics (turret traversing, gun barrel elevation/recoil, landing gear retraction, weapon bay door opening, propeller spinning, missile canister erector actuation) require articulated scene-graph sub-nodes with proper pivot placement.

### 3.1 Detailed Separable Parts Breakdown

#### 1. `Russia/Russia-AntiAirs/s-400.glb` (S-400 Triumf TEL (5P85TE2))
- **Vehicle Class:** Air Defense - SAM / Anti-Air
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Missile Canisters / Launchers (2 nodes):** `SM_S400_VarA_01_01_Rockets_4_1`, `SM_S400_VarA_01_01_Rockets_4.001_0`
- **Other Separated Components:** SM_S400_VarA_01_01_Truck_1_3 (Chassis); Object_5/6/9 (Hydraulics & Outriggers)

#### 2. `Russia/Russia-Bombers/tu-160.glb` (Tupolev Tu-160 Blackjack)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** Wings and fuselage parts in separate nodes (RootNode, object_0..3)

#### 3. `Russia/Russia-Bombers/tu-22.glb` (Tupolev Tu-22M3 Backfire)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 25 sub-objects (Object_2..24) by material; sweep wings and stabilizer surfaces separate

#### 4. `Russia/Russia-Bombers/tu-95.glb` (Tupolev Tu-95 Bear)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Rotors / Propellers (34 nodes):** `Circle.001`, `Circle.001_0`, `Cone.002`, `Cone.002_0`, `Cone.003`, `Cone.003_0`
- **Other Separated Components:** Fuselage sections (govde1, govde2, govde3, govde4), contra-rotating propeller hubs (Cone/Circle nodes)

#### 5. `Russia/Russia-Fighters/Gen 3/mig-21.glb` (Mikoyan-Gurevich MiG-21 Fishbed)
- **Vehicle Class:** Air - Fighter (Gen 3)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Completely fused airframe (9 nodes total, meshes grouped by material, no gear/bays/flaps).*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 6. `Russia/Russia-Fighters/Gen 3/mig-23.glb` (Mikoyan-Gurevich MiG-23 Flogger)
- **Vehicle Class:** Air - Fighter (Gen 3)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Hardpoint Pylons / Rails (1 nodes):** `pilon, pilon_009nab.paa_0`
- **Other Separated Components:** Variable geometry wings and rudder/stabilators separated across 362 nodes

#### 7. `Russia/Russia-Fighters/Gen 4/Mig-29.glb` (Mikoyan MiG-29 Fulcrum)
- **Vehicle Class:** Air - Fighter (Gen 4)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Landing gear and internal weapon bays are NOT separable (either absent or baked into airframe mesh).*
- **Hardpoint Pylons / Rails (1 nodes):** `MiG-29-rails_8`
- **Other Separated Components:** Canopy and cockpit glass separable

#### 8. `Russia/Russia-Fighters/Gen 4/Su-27.glb` (Sukhoi Su-27 Flanker)
- **Vehicle Class:** Air - Fighter (Gen 4)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Landing Gear (20 nodes):** `gear_l2`, `gear_l2_Material #25_0`, `gear_r`, `gear_r_Material #25_0`, `gear_r2`, `gear_r2_Material #25_0`, `gear_r_hatch1`, `gear_r_hatch1_Material #25_0`, `gear_l_hatch1`, `gear_l_hatch1_Material #25_0... [truncated]`
- **Flaps / Ailerons / Control Surfaces (16 nodes):** `flap_r`, `flap_r_Material #25_0`, `rudder_l`, `rudder_l_Material #25_0`, `rudder_r`, `rudder_r_Material #25_0`, `flap_r2`, `flap_r2_Material #25_0... [truncated]`
- **Other Separated Components:** cockpit; glass

#### 9. `Russia/Russia-Fighters/Gen 5/Su-35.glb` (Sukhoi Su-35 Flanker-E)
- **Vehicle Class:** Air - Fighter (Gen 5)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Landing gear and internal weapon bays are NOT separable (either absent or baked into airframe mesh).*
- **Other Separated Components:** Canopy and cockpit glass separable

#### 10. `Russia/Russia-Fighters/Gen 5/Su-57.glb` (Sukhoi Su-57 Felon)
- **Vehicle Class:** Air - Fighter (Gen 5)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Landing gear and internal weapon bays are NOT separable (either absent or baked into airframe mesh).*
- **Other Separated Components:** Canopy and cockpit glass separable

#### 11. `Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb` (Charles de Gaulle Carrier (French - Anomaly))
- **Vehicle Class:** Sea - Navy (Aircraft Carrier)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Only 6 nodes total; flight deck, island superstructure, and hull are fully fused.*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 12. `Russia/Russia-Navy/Ships/kirov-class_cruiser.glb` (Kirov-class Battlecruiser)
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 122 hierarchy nodes for radars, missile deck cells, and turrets (non-standard unnamed/index labels)

#### 13. `Russia/Russia-Navy/Ships/sovremenny-class_destroyer.glb` (Sovremenny-class Destroyer)
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 2206 individual fine detail nodes (masts, railings, turrets, missile tubes, radar dishes)

#### 14. `Russia/Russia-Navy/Ships/steregushchiy_class_corvette.glb` (Steregushchiy-class Corvette)
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Single fused monolithic mesh (3 nodes total, 1-2 meshes, no separable guns or radar).*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 15. `Russia/Russia-Tanks/russian_tank_kv-122_prototype.glb` (KV-122 Heavy Tank Prototype)
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Turret and gun barrel are fused with hull; running gear and tracks are separate material groups.*
- **Other Separated Components:** Split into 6 mesh groups by material (tracks/running gear vs hull/turret), but turret and gun barrel are fused to hull

#### 16. `Russia/Russia-Tanks/russian_tank_kv-1s.glb` (KV-1S Heavy Tank)
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Turret and gun barrel are fused with hull; running gear and tracks are separate material groups.*
- **Other Separated Components:** Split into 6 mesh groups by material (tracks/running gear vs hull/turret), but turret and gun barrel are fused to hull

#### 17. `Russia/Russia-Tanks/russian_tank_kv1_up-_armored.glb` (KV-1 Ekranami (Up-Armored))
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Turret and gun barrel are fused with hull; running gear and tracks are separate material groups.*
- **Other Separated Components:** Split into 6 mesh groups by material (tracks/running gear vs hull/turret), but turret and gun barrel are fused to hull

#### 18. `USA/USA-AntiAirs/Patriot.glb` (MIM-104 Patriot M901 TEL)
- **Vehicle Class:** Air Defense - SAM / Anti-Air
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Missile Canisters / Launchers (1 nodes):** `Object_2..7: Launcher canister assembly + M860 semitrailer chassis (separated by materials, not mechanical pivots)`

#### 19. `USA/USA-Bombers/b-52.glb` (Boeing B-52 Stratofortress)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Fuselage, wings, and landing gear are fused; only control surfaces and turbine fans are separate.*
- **Rotors / Propellers (1 nodes):** `EngineBlades_0`
- **Flaps / Ailerons / Control Surfaces (3 nodes):** `HorizontalStabilizers_4`, `Rudder_8`, `VerticalStabilizer_9`

#### 20. `USA/USA-Bombers/B1.glb` (Rockwell B-1B Lancer)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** Wings and fuselage parts in separate nodes (RootNode, object_0..3)

#### 21. `USA/USA-Bombers/B2.glb` (Northrop B-2 Spirit)
- **Vehicle Class:** Air - Strategic Bomber
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *No weapon bay doors or landing gear separated; purely material partitions.*
- **Other Separated Components:** B_2_canopy_1, airframe body split into 40 sub-objects by material

#### 22. `USA/USA-Fighters/Gen 3/F-4.glb` (McDonnell Douglas F-4 Phantom II)
- **Vehicle Class:** Air - Fighter (Gen 3)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *Landing gear and internal weapon bays are NOT separable (either absent or baked into airframe mesh).*
- **Missile Canisters / Launchers (1 nodes):** `F4-missile-rail_8`
- **Hardpoint Pylons / Rails (1 nodes):** `F4-missile-rail_8`
- **Other Separated Components:** Canopy and cockpit glass separable

#### 23. `USA/USA-Fighters/Gen 3/F-5.glb` (Northrop F-5 Tiger II)
- **Vehicle Class:** Air - Fighter (Gen 3)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 120 sub-nodes for control surfaces and fuselage parts

#### 24. `USA/USA-Fighters/Gen 4/F-15.glb` (McDonnell Douglas F-15 Eagle)
- **Vehicle Class:** Air - Fighter (Gen 4)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Completely fused airframe (9 nodes total, meshes grouped by material, no gear/bays/flaps).*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 25. `USA/USA-Fighters/Gen 4/F-16.glb` (General Dynamics F-16 Fighting Falcon)
- **Vehicle Class:** Air - Fighter (Gen 4)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Structural Note:** *No landing gear or weapon bays; airframe is single fused mesh with separate control surfaces.*
- **Flaps / Ailerons / Control Surfaces (5 nodes):** `ElevatorR01_7`, `AileronR01_8`, `AileronL01_9`, `ElevatorL01_16`, `RudderL01_18`
- **Other Separated Components:** Canopy01_1; Glass_Canopy01_2; Glass_HUD_6

#### 26. `USA/USA-Fighters/Gen 4/F-18.glb` (McDonnell Douglas F/A-18 Hornet)
- **Vehicle Class:** Air - Fighter (Gen 4)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Completely fused airframe (9 nodes total, meshes grouped by material, no gear/bays/flaps).*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 27. `USA/USA-Fighters/Gen 5/F-22.glb` (Lockheed Martin F-22 Raptor)
- **Vehicle Class:** Air - Fighter (Gen 5)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Landing Gear (12 nodes):** `wheel_lf.child.001_0`, `wheel_lr.child.002_1`, `wheel_lr.child.003_2`, `chassis_8`, `gear_door_rl1_10`, `gear_door_rr1_11`, `gear_door_fl_12`, `gear_door_fr_13`, `gear_rm1_19`, `gear_lm1_20... [truncated]`
- **Weapon Bay Doors (10 nodes):** `gear_door_rl1_10`, `gear_door_rr1_11`, `gear_door_fl_12`, `gear_door_fr_13`, `door_dside_f_14`, `door_hatch_r_16`, `door_hatch_l_17`, `door_pside_r_21`, `door_dside_r_22`, `door_pside_f_23`
- **Flaps / Ailerons / Control Surfaces (8 nodes):** `elevator_l_9`, `rudder_18`, `aileron_l_25`, `wingflap_l_27`, `aileron_r_29`, `wingflap_r_30`, `elevator_r_32`, `rudder.001_37`

#### 28. `USA/USA-Fighters/Gen 5/F-35.glb` (Lockheed Martin F-35 Lightning II)
- **Vehicle Class:** Air - Fighter (Gen 5)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Landing Gear (13 nodes):** `noseGear_45`, `noseStrutT_41`, `noseStrutB_42`, `noseWheel_43`, `leftGear_51`, `leftStrutT_47`, `leftStrutB_48`, `leftWheel_49`, `rightGear_57`, `rightStrutT_53... [truncated]`
- **Weapon Bay Doors (12 nodes):** `leftNoseDoor_21`, `rightNoseDoor_22`, `leftLiftDoor_23`, `rightLiftDoor_24`, `leftDoor_25`, `rightDoor_26`, `leftExhaustDoor_27`, `rightExhaustDoor_28`, `topLiftDoor_29`, `leftEngineDoor_32`, `rightEngineDoor_33`, `ladderDoor_59`
- **Flaps / Ailerons / Control Surfaces (8 nodes):** `leftElevator_1`, `rightElevator_30`, `leftRudder_34`, `rightRudder_35`, `leftSlat_36`, `rightSlat_37`, `leftFlaperon_38`, `rightFlaperon_39`
- **Other Separated Components:** canopy_31 (Cockpit Canopy); liftFanDoors

#### 29. `USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb` (USS Nimitz CVN-68 Carrier)
- **Vehicle Class:** Sea - Navy (Aircraft Carrier)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 50 nodes separating flight deck, hull, elevators, radars, and bridge island

#### 30. `USA/USA-Navy/Ships/Brandenburg_class_frigate.glb` (Brandenburg-class Frigate (German - Anomaly))
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Single fused monolithic mesh (3 nodes total, 1-2 meshes, no separable guns or radar).*
- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*

#### 31. `USA/USA-Navy/Ships/Makin-Island.glb` (USS Makin Island LHD-8)
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Gun Barrel Nodes (3 nodes):** `BSD005_...40mm_bofors`, `BSD005_...120mm_bofors`, `BSD005_...533mm_5tube`
- **Radar / Antennas (1 nodes):** `BSD005_...antenna_mf_df`
- **Rotors / Propellers (2 nodes):** `BSD005_...propeller_988_0`, `BSD005_...propeller_557_0`
- **Other Separated Components:** Note: Model geometry is actually Destroyer Icarus/Callenburgh, NOT Makin Island LHD!

#### 32. `USA/USA-Navy/Ships/Roose-type-054a_class_frigate.glb` (Type 054A Frigate (Chinese - Anomaly))
- **Vehicle Class:** Sea - Navy (Ships)
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Other Separated Components:** 15 sub-objects (Object_2..14) separating VLS deck, 76mm main gun, Type 730 CIWS, radar masts, and helicopter hangar

#### 33. `USA/USA-Tanks/chieftain_mk-5.glb` (Chieftain Mk 5 (British - Anomaly))
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **NO (Has Sub-Nodes)**
- **Turret Nodes (1 nodes):** `Object_2 (Turret_995)`
- **Gun Barrel Nodes (1 nodes):** `Object_5 (Cannon_128)`
- **Other Separated Components:** Object_4 (Hull_361); Object_10 (Track_494); Object_11/12 (Wheels_310); Object_3 (SideSkirts); Object_6 (Applique armor)

#### 34. `USA/USA-Tanks/is-7_heavy_tank.glb` (IS-7 Heavy Tank (Soviet - Anomaly))
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Turret, gun barrel, and hull are 100% fused into Object_3. Only tracks are separate.*
- **Other Separated Components:** Object_2: Tracks only

#### 35. `USA/USA-Tanks/t29_heavy_tank.glb` (T29 Heavy Tank)
- **Vehicle Class:** Land - Tank
- **Single Fused Mesh:** **YES (Monolithic)**
- **Structural Note:** *Turret, gun barrel, and hull are 100% fused into Object_3. Only tracks are separate.*
- **Other Separated Components:** Object_2: Tracks only


### 3.2 Explicit List of Fused Monolithic Meshes

The following models are single fused meshes with **no separable moving mechanical parts** (turrets cannot turn, barrels cannot elevate, landing gear cannot retract, bomb bays cannot open):

1. `Russia/Russia-Navy/Ships/steregushchiy_class_corvette.glb` (3 nodes, single fused hull without rotating 100mm turret or radar)
2. `Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb` (6 nodes, fused hull and deck)
3. `Russia/Russia-Fighters/Gen 3/mig-21.glb` (9 nodes, airframe and gear baked solid)
4. `USA/USA-Navy/Ships/Brandenburg_class_frigate.glb` (3 nodes, monolithic frigate mesh)
5. `USA/USA-Fighters/Gen 4/F-15.glb` (9 nodes, fused solid airframe)
6. `USA/USA-Fighters/Gen 4/F-18.glb` (9 nodes, fused solid airframe)
7. `USA/USA-Tanks/is-7_heavy_tank.glb` (Hull, turret, and main gun are 100% fused into Object_3; only tracks are separate)
8. `USA/USA-Tanks/t29_heavy_tank.glb` (Hull, turret, and main gun are 100% fused into Object_3; only tracks are separate)
9. `Russia/Russia-Tanks/russian_tank_kv-122_prototype.glb` (Turret and barrel fused to upper hull)
10. `Russia/Russia-Tanks/russian_tank_kv-1s.glb` (Turret and barrel fused to upper hull)
11. `Russia/Russia-Tanks/russian_tank_kv1_up-_armored.glb` (Turret and barrel fused to upper hull)

> [!WARNING]
> For gameplay integration in Iron Horizon, **Tanks require independent turret and gun barrel nodes** to allow War Thunder style aiming and recoil. If `is-7`, `t29`, or the `kv-1` series are imported as player-operable or direct-control combatants, their turrets cannot rotate without splitting the 3D meshes in Blender first. Only `chieftain_mk-5.glb` possesses distinct separated `Turret_995` and `Cannon_128` nodes.

---

## 4. Problem & Risk Flagging

### 4.1 Extreme Polycounts & Performance Budgets

Several models possess triangle counts that represent severe WebGL rendering bottlenecks, especially when multiple units are rendered in combined-arms matches.

| Vehicle File | Category | Triangle Count | Proposed Class Budget | Over-Budget Ratio | Risk Assessment |
|---|---|---|---|---|---|
| `uss_nimitz_cvn-68_aircraft_carrier.glb` | Navy (Carrier) | **391,597** | 40,000 - 60,000 | **6.5× Over Budget** | **CRITICAL:** Will cripple mobile/laptop WebGL frame rates; severe draw-call overhead. |
| `Makin-Island.glb` | Navy (Amphibious) | **248,206** | 35,000 - 50,000 | **5.0× Over Budget** | **CRITICAL:** High geometric complexity (2,200 sub-nodes); duplicate of WWII destroyer. |
| `tu-22.glb` | Strategic Bomber | **126,317** | 25,000 - 45,000 | **2.8× Over Budget** | **HIGH:** Dense geometry on wings and engines. Needs decimation. |
| `F-22.glb` | Gen 5 Fighter | **106,393** | 20,000 - 35,000 | **3.0× Over Budget** | **HIGH:** Unoptimized internal cockpit and gear meshes. Compare to `F-35.glb` (12,168 tris). |
| `tu-95.glb` | Strategic Bomber | **83,283** | 30,000 - 50,000 | **1.7× Over Budget** | **MEDIUM:** Propeller disk and engine cowlings are high-poly. |
| `Roose-type-054a_class_frigate.glb` | Navy (Frigate) | **67,742** | 30,000 - 45,000 | **1.5× Over Budget** | **MEDIUM:** Detail railings and VLS cells. |
| `kirov-class_cruiser.glb` | Navy (Cruiser) | **66,056** | 35,000 - 50,000 | **1.3× Over Budget** | **MEDIUM:** Acceptable for a capital cruiser, but needs Draco compression. |
| `B2.glb` | Strategic Bomber | **61,507** | 20,000 - 35,000 | **1.8× Over Budget** | **MEDIUM:** Flying wing airframe has unnecessarily dense tessellation. |
| `chieftain_mk-5.glb` | Battle Tank | **55,147** | 20,000 - 30,000 | **1.8× Over Budget** | **MEDIUM:** Detailed running gear suspension and applique armor. |

#### Recommended Polycount Budgets per Vehicle Class:
- **Main Battle Tanks:** 15,000 – 25,000 triangles (max 30,000)
- **Fighter Aircraft:** 12,000 – 25,000 triangles (max 35,000)
- **Strategic Bombers:** 20,000 – 40,000 triangles (max 50,000)
- **Frigates & Destroyers:** 25,000 – 45,000 triangles (max 55,000)
- **Capital Carriers & Cruisers:** 40,000 – 60,000 triangles (max 75,000)
- **SAM & Air Defense TELs:** 12,000 – 22,000 triangles (max 28,000)

### 4.2 Scale Mismatches Between Models of the Same Class

Models were exported from disparate sources with no unified coordinate scale:
1. **Naval Aircraft Carriers:**
   - `charles_de_gaulle_aircraft_carrier.glb`: Length = **55,166.2 units** (Exported in millimeters: $55.16	ext{m} 	imes 1000$ or scaled $approx 210	imes$ real meters).
   - `uss_nimitz_cvn-68_aircraft_carrier.glb`: Length = **13,321.6 units** (Exported in inches or decimeters; real length $332.8	ext{m} implies approx 40	imes$).
   - Real-world Nimitz is $332.8	ext{m}$ and Charles de Gaulle is $261.5	ext{m}$, but in model units, Charles de Gaulle is **4.1× LARGER** than Nimitz!
2. **Naval Frigates / Combatants:**
   - `Roose-type-054a_class_frigate.glb`: Length = **135.5 units** (Exported in true meters: real length is 134m $implies 1.0	imes$).
   - `Brandenburg_class_frigate.glb`: Length = **4.17 units** (Exported at miniature scale $approx 0.03	imes$).
   - `steregushchiy_class_corvette.glb`: Length = **3.25 units** ($approx 0.03	imes$).
   - `sovremenny-class_destroyer.glb`: Length = **1.11 units** ($approx 0.007	imes$).
   - `kirov-class_cruiser.glb`: Length = **0.17 units** ($approx 0.0007	imes$).
   - If spawned side-by-side, Type 054A is **780× bigger** than the Kirov battlecruiser!
3. **Fighter Aircraft:**
   - `Su-27.glb`: Length = **24.38 units** (True meters: real length is 21.9m $implies 1.1	imes$).
   - `F-22.glb`: Length = **18.91 units** (True meters: real length is 18.9m $implies 1.0	imes$).
   - `F-35.glb`: Length = **18.48 units** (True meters $implies 1.1	imes$).
   - `F-16.glb`: Length = **9.14 units** (Scaled $approx 0.6	imes$ real).
   - `F-15.glb`: Length = **218.48 units** (Scaled $approx 11.2	imes$ real, in decimeters/feet).
   - `Su-35.glb`: Length = **218.76 units** (Scaled $approx 10	imes$ real).
   - `mig-23.glb`: Length = **442.76 units** (Scaled $approx 26.5	imes$ real).
4. **Main Battle Tanks:**
   - `is-7_heavy_tank.glb` & `t29_heavy_tank.glb`: Length = **2.50 units** ($approx 0.33	imes$ real length).
   - `russian_tank_kv-122_prototype.glb`: Length = **364.71 units** ($approx 54	imes$ real length).
   - `chieftain_mk-5.glb`: Length = **459.92 units** ($approx 61	imes$ real length).
5. **Air Defense SAM Batteries:**
   - `Patriot.glb`: Dimensions = **[22.6, 11.1, 10.2] units** (Real semitrailer is $approx 10	ext{m} 	imes 2.8	ext{m} 	imes 3.6	ext{m} implies approx 2.2	imes$).
   - `s-400.glb`: Dimensions = **[1422.7, 876.5, 1580.3] units** (Exported in centimeters $approx 100	imes$).

> [!IMPORTANT]
> **A dedicated scaling configuration file (such as `src/render/modelConfig.js` or scaling entries in `data/units.json`) is MANDATORY** before any of these models can be loaded into the scene. Never apply ad-hoc scaling hacks inside game simulation logic.

### 4.3 Severe Faction & Historical Misattributions

Several assets are located in historically, nationally, and tactically incorrect folders:
1. **Soviet Tank under USA:** `USA/USA-Tanks/is-7_heavy_tank.glb` is the Soviet Object 260 (IS-7 Heavy Tank), developed in Leningrad in 1948. It is cataloged under USA!
2. **British Tank under USA:** `USA/USA-Tanks/chieftain_mk-5.glb` is the British Royal Armoured Corps Main Battle Tank, cataloged under USA!
3. **French Carrier under Russia:** `Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb` is the flagship of the French Marine Nationale (R91 Charles de Gaulle), cataloged under Russia!
4. **German Frigate under USA:** `USA/USA-Navy/Ships/Brandenburg_class_frigate.glb` is the German Navy (Deutsche Marine) F123 frigate, cataloged under USA!
5. **Chinese Frigate under USA:** `USA/USA-Navy/Ships/Roose-type-054a_class_frigate.glb` is the Chinese People's Liberation Army Navy (PLAN) Jiangkai II class frigate, cataloged under USA!

### 4.4 Duplicates & Identity Mismatches

1. **`Makin-Island.glb` Impostor Asset:**
   - File is named `Makin-Island.glb` and placed under `USA/USA-Navy/Ships/` (supposed to represent the Wasp/America-class amphibious assault ship USS Makin Island LHD-8).
   - In reality, all 94 internal mesh nodes are named `BSD005_Icarus_1941_midfront_...`, containing British 120mm QF Mk IX turrets, Bofors 40mm, and 533mm torpedo tubes.
   - **Root Cause:** This is an exact clone/source of the WWII destroyer asset already present in `public/models/Ship.glb` (Destroyer Gerard Callenburgh / HMS Icarus). It has 248,206 triangles and is completely unrelated to USS Makin Island.
2. **Duplication with Existing Production Models:**
   - `USA/USA-Fighters/Gen 5/F-35.glb` (1.47 MB, 12,168 tris) is the uncompressed source of `public/models/Fighter.glb` (which was Draco-compressed to 1.45 MB).
   - `USA/USA-AntiAirs/Patriot.glb` (2.59 MB, 13,649 tris) is the source of `public/models/sam_patriot.glb` (Draco compressed to 2.94 MB).
   - `Russia/Russia-AntiAirs/s-400.glb` (17.42 MB, 27,898 tris) is the uncompressed source of `public/models/sam_s400.glb` (Draco compressed to 1.05 MB).

### 4.5 Inconsistent File & Folder Naming

Files exhibit chaotic casing, spacing, and delimiter conventions:
- Mixed case and hyphens: `B1.glb`, `B2.glb` vs `b-52.glb`
- Underscore vs hyphen vs space: `F-4.glb`, `Mig-29.glb`, `mig-21.glb`, `Su-27.glb`
- Typos and hybrid naming: `russian_tank_kv1_up-_armored.glb` (trailing hyphen inside underscore), `Roose-type-054a_class_frigate.glb` (Roose prefix)
- Capitalized subfolders: `Gen 3`, `Gen 4`, `Gen 5` with spaces, vs `Aircraft Carrier` with space vs `Ships`.

### 4.6 Missing License & Attribution Documentation

- There is **no `LICENSE` or `README.md` file anywhere in `assets/models/`**.
- Models originate from Sketchfab, TurboSquid, or 3D community repositories with unrecorded authors and licensing terms.
- Commercial or open-source distribution without valid CC-BY attributions or commercial clearance poses legal risk.

---

## 5. Country Roster & Gap Analysis

### 5.1 Faction Roster as Defined by the Disk Files

#### 🇷🇺 Russia (17 Models)
1. **Land - Tanks (3):**
   - `russian_tank_kv-1s.glb` (KV-1S WWII Heavy Tank, 1942)
   - `russian_tank_kv-122_prototype.glb` (KV-122 Prototype, 1944)
   - `russian_tank_kv1_up-_armored.glb` (KV-1 Ekranami, 1941)
2. **Air - Strategic Bombers (3):**
   - `tu-160.glb` (Tupolev Tu-160 Blackjack, Supersonic Variable-Sweep)
   - `tu-22.glb` (Tupolev Tu-22M3 Backfire, Supersonic Variable-Sweep)
   - `tu-95.glb` (Tupolev Tu-95 Bear, Turboprop Strategic Bomber)
3. **Air - Fighters (6):**
   - *Gen 3:* `mig-21.glb` (MiG-21bis Fishbed), `mig-23.glb` (MiG-23UB Flogger)
   - *Gen 4:* `Mig-29.glb` (MiG-29 Fulcrum), `Su-27.glb` (Su-27 Flanker)
   - *Gen 5:* `Su-35.glb` (Su-35 Flanker-E / Gen 4++), `Su-57.glb` (Su-57 Felon)
4. **Sea - Navy (4):**
   - *Aircraft Carrier:* `charles_de_gaulle_aircraft_carrier.glb` (*French Navy Carrier - Anomaly*)
   - *Combatants:* `kirov-class_cruiser.glb` (Nuclear Battlecruiser), `sovremenny-class_destroyer.glb` (Guided Missile Destroyer), `steregushchiy_class_corvette.glb` (Multi-Role Corvette)
5. **Air Defense - SAM (1):**
   - `s-400.glb` (S-400 Triumf Long-Range SAM TEL)

---

#### 🇺🇸 USA (18 Models)
1. **Land - Tanks (3):**
   - `t29_heavy_tank.glb` (T29 Heavy Tank, US Experimental 1947)
   - `is-7_heavy_tank.glb` (*Soviet IS-7 Heavy Tank - Severe Anomaly*)
   - `chieftain_mk-5.glb` (*British Chieftain MBT - Severe Anomaly*)
2. **Air - Strategic Bombers (3):**
   - `b-52.glb` (B-52H Stratofortress, Subsonic Heavy Bomber)
   - `B1.glb` (B-1B Lancer, Supersonic Variable-Sweep Bomber)
   - `B2.glb` (B-2 Spirit, Stealth Flying Wing Bomber)
3. **Air - Fighters (7):**
   - *Gen 3:* `F-4.glb` (F-4 Phantom II), `F-5.glb` (F-5 Tiger II)
   - *Gen 4:* `F-15.glb` (F-15 Eagle), `F-16.glb` (F-16 Fighting Falcon), `F-18.glb` (F/A-18 Hornet)
   - *Gen 5:* `F-22.glb` (F-22 Raptor), `F-35.glb` (F-35 Lightning II)
4. **Sea - Navy (4):**
   - *Aircraft Carrier:* `uss_nimitz_cvn-68_aircraft_carrier.glb` (Nimitz-class Nuclear Aircraft Carrier)
   - *Combatants:* `Brandenburg_class_frigate.glb` (*German Navy Frigate - Anomaly*), `Roose-type-054a_class_frigate.glb` (*Chinese PLAN Frigate - Anomaly*), `Makin-Island.glb` (*Impostor WWII Destroyer*)
5. **Air Defense - SAM (1):**
   - `Patriot.glb` (MIM-104 Patriot Medium-Range SAM M901 TEL)

---

### 5.2 Category Gap Analysis

| Category | Russian Faction Status | USA Faction Status | Gap Assessment |
|---|---|---|---|
| **Modern Main Battle Tanks (MBT)** | **CRITICAL GAP:** Only WWII KV-1 variants present. Zero T-72, T-80, T-90, or T-14. | **CRITICAL GAP:** Zero M1 Abrams. Only experimental T29 and misfiled foreign tanks (IS-7, Chieftain). | Neither faction has a standard modern Main Battle Tank matching the contemporary game era. |
| **Fighter Aircraft (Gen 3, 4, 5)** | **COMPLETE:** 6 fighters spanning MiG-21 to Su-57. | **COMPLETE:** 7 fighters spanning F-4 to F-22 and F-35. | Excellent air superiority coverage on both sides. |
| **Strategic Bombers** | **COMPLETE:** Tu-95, Tu-22M3, Tu-160. | **COMPLETE:** B-52, B-1B, B-2 Spirit. | Perfect symmetrical triad (Turboprop/Long-range, Variable-sweep, Stealth/Heavy). |
| **Surface Ships (w/ Missile Launchers)** | **ADEQUATE:** Kirov (VLS Granit), Sovremenny (Moskit ASM), Steregushchiy (Kalibr/Uran). | **SEVERELY COMPROMISED:** Foreign frigates (German/Chinese), impostor destroyer (`Makin-Island`), zero Arleigh Burke destroyer or Ticonderoga cruiser. | USA has zero authentic US surface combatants (cruiser, destroyer, or frigate). |
| **Long-Range Air Defense (SAM)** | **PRESENT:** S-400 Triumf (160m umbrella in-game). | **PARTIAL / GAP:** Patriot is medium-range (110m). USA lacks dedicated strategic long-range SAM (THAAD or SM-6). | Asymmetrical range doctrines. |
| **Short-Range Air Defense (SHORAD / Point Defense)** | **TOTAL GAP:** Neither Pantsir-S1, Tor-M2, nor Tunguska exists. | **TOTAL GAP:** Neither AN/TWQ-1 Avenger, M-SHORAD, nor LAV-AD exists. | **CRITICAL GAP FOR BOTH:** Combined-arms tactical gameplay has zero mobile close-range anti-air/point defense units. |

---

## 6. Recommendations & Technical Action Plan Before Import

1. **Purge & Replace Foreign/Impostor Assets:**
   - Remove `is-7` and `chieftain` from USA; acquire a real **M1A2 Abrams** model.
   - Remove `charles_de_gaulle` from Russia; acquire **Admiral Kuznetsov** or drop carrier if unused.
   - Remove `Brandenburg` and `Roose-type-054a` from USA; acquire an **Arleigh Burke-class Destroyer** (DDG-51).
   - Discard the fake `Makin-Island.glb` (duplicate of WWII destroyer).
   - Add a modern Russian MBT (**T-90M** or **T-72B3**) to replace the redundant trio of WWII KV-1 tanks.
2. **Source Missing Short-Range Air Defense (SHORAD):**
   - Russia: **Pantsir-S1** or **Tor-M2**.
   - USA: **AN/TWQ-1 Avenger** (Humvee platform) or **M-SHORAD** (Stryker platform).
3. **Decimation & Draco Compression:**
   - Decimate `uss_nimitz` (391k tris down to <60k) and `tu-22` (126k down to <40k) in Blender.
   - Run Draco compression on all models to bring total uncompressed size (260 MB) down under **25 MB**.
4. **Articulate Monolithic Meshes:**
   - Tanks intended for gameplay must have separated `turret` and `gun_barrel` nodes.
   - Aircraft must have separated `landing_gear` and `weapon_bay_doors` for animations.
5. **Establish Centralized `src/render/modelConfig.js`:**
   - Define exact scale factors, bounding radius, waterline offset, ground offset, and axis rotations per vehicle.
6. **Compile Comprehensive `LICENSES.md`:**
   - Track authors, Sketchfab URLs, and creative commons licenses before public release.
