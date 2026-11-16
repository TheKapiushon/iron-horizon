import fs from 'fs';
import path from 'path';

const modelsData = JSON.parse(fs.readFileSync('scripts/models_evaluated.json'));
const partsData = JSON.parse(fs.readFileSync('scripts/detailed_parts_audit.json'));

let md = `# Iron Horizon - Comprehensive 3D Model & Roster Audit

**Date of Audit:** November 2026  
**Target Directory:** \`D:\\IronHorizon\\assets\\models\`  
**Audit Scope:** READ-ONLY inspection of all 35 GLB 3D models across Russian and American factions.  
**Strict Compliance Rule:** No asset files were modified, moved, renamed, or deleted.

---

## 1. Executive Summary & Inventory Overview

A recursive scan of \`D:\\IronHorizon\\assets\\models\` discovered **35 GLB files** totaling **259.98 MB** uncompressed footprint.
- **Russia (17 models, 149.33 MB):** 3 Tanks, 3 Strategic Bombers, 6 Fighters (Gen 3/4/5), 4 Naval vessels (1 Carrier, 3 Combatants), 1 Air Defense SAM.
- **USA (18 models, 110.65 MB):** 3 Tanks, 3 Strategic Bombers, 7 Fighters (Gen 3/4/5), 4 Naval vessels (1 Carrier, 3 Combatants), 1 Air Defense SAM.

All 35 models are valid GLB binary containers. Zero broken internal textures or missing external image paths were detected (all textures are embedded as PNG/JPEG buffers inside GLB chunks). However, severe architectural anomalies exist regarding:
1. **Extreme polycount disparity** (ranging from 3,528 triangles up to 391,597 triangles on a single ship).
2. **Wild scale discrepancies** (models span from 0.17 units up to 55,166 units, representing cm, mm, meters, and inches).
3. **Severe faction misattributions** (Soviet heavy tank IS-7, British Chieftain, German Brandenburg frigate, and Chinese Type 054A frigate placed under USA; French Charles de Gaulle carrier placed under Russia).
4. **Duplicate geometry** (\`Makin-Island.glb\` is an exact duplicate of the British/Dutch WWII destroyer *Icarus* already used in \`Ship.glb\`, rather than the USS Makin Island LHD-8 amphibious assault ship).
5. **Absence of licenses and documentation** (zero README or LICENSE files in the entire assets directory).

---

## 2. Comprehensive Model Audit Table

| # | Country | Force | Category | File Name | Format | Size (MB) | Triangles | Vertices | Materials | Textures | Bounding Box [X, Y, Z] (Model Units) | Estimated Real Dimensions (L × W × H m) | Up / Fwd Axis | Nodes / Meshes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
`;

modelsData.forEach((m, idx) => {
  const sizeMB = (m.fileSize / (1024 * 1024)).toFixed(2);
  const ref = m.ref;
  const realDimStr = ref ? `${ref.l} × ${ref.w} × ${ref.h} m` : 'N/A';
  const bboxStr = '[' + m.dimX.toFixed(1) + ', ' + m.dimY.toFixed(1) + ', ' + m.dimZ.toFixed(1) + ']';
  const axesStr = m.axes.upAxis + ' / ' + m.axes.forwardAxis;
  
  md += `| ${idx + 1} | **${m.country}** | ${m.force} | ${m.category} | \`${m.fileName}\` | GLB | ${sizeMB} MB | ${m.totalTriangles.toLocaleString()} | ${m.totalVertices.toLocaleString()} | ${m.materialCount} | ${m.textureCount} | ${bboxStr} | ${realDimStr} | ${axesStr} | ${m.nodeCount} / ${m.meshCount} |\n`;
});

md += `
---

## 3. Separable Parts & Hierarchy Analysis

Vehicle simulation mechanics (turret traversing, gun barrel elevation/recoil, landing gear retraction, weapon bay door opening, propeller spinning, missile canister erector actuation) require articulated scene-graph sub-nodes with proper pivot placement.

### 3.1 Detailed Separable Parts Breakdown

`;

modelsData.forEach((m, idx) => {
  const p = partsData[m.fileName];
  md += `#### ${idx + 1}. \`${m.relPath}\` (${m.ref ? m.ref.name : m.fileName})\n`;
  md += `- **Vehicle Class:** ${m.force} - ${m.category}\n`;
  md += `- **Single Fused Mesh:** **${p.isFused ? 'YES (Monolithic)' : 'NO (Has Sub-Nodes)'}**\n`;
  if (p.fusedReason) {
    md += `- **Structural Note:** *${p.fusedReason}*\n`;
  }
  
  const sections = [];
  if (p.landingGearNodes && p.landingGearNodes.length > 0) {
    sections.push(`- **Landing Gear (${p.landingGearNodes.length} nodes):** \`${p.landingGearNodes.slice(0, 10).join('`, `')}${p.landingGearNodes.length > 10 ? '... [truncated]' : ''}\``);
  }
  if (p.bayDoorNodes && p.bayDoorNodes.length > 0) {
    sections.push(`- **Weapon Bay Doors (${p.bayDoorNodes.length} nodes):** \`${p.bayDoorNodes.join('`, `')}\``);
  }
  if (p.turretNodes && p.turretNodes.length > 0) {
    sections.push(`- **Turret Nodes (${p.turretNodes.length} nodes):** \`${p.turretNodes.join('`, `')}\``);
  }
  if (p.barrelNodes && p.barrelNodes.length > 0) {
    sections.push(`- **Gun Barrel Nodes (${p.barrelNodes.length} nodes):** \`${p.barrelNodes.join('`, `')}\``);
  }
  if (p.radarNodes && p.radarNodes.length > 0) {
    sections.push(`- **Radar / Antennas (${p.radarNodes.length} nodes):** \`${p.radarNodes.join('`, `')}\``);
  }
  if (p.rotorPropNodes && p.rotorPropNodes.length > 0) {
    sections.push(`- **Rotors / Propellers (${p.rotorPropNodes.length} nodes):** \`${p.rotorPropNodes.slice(0, 6).join('`, `')}\``);
  }
  if (p.missileNodes && p.missileNodes.length > 0) {
    sections.push(`- **Missile Canisters / Launchers (${p.missileNodes.length} nodes):** \`${p.missileNodes.join('`, `')}\``);
  }
  if (p.pylonNodes && p.pylonNodes.length > 0) {
    sections.push(`- **Hardpoint Pylons / Rails (${p.pylonNodes.length} nodes):** \`${p.pylonNodes.join('`, `')}\``);
  }
  if (p.flapNodes && p.flapNodes.length > 0) {
    sections.push(`- **Flaps / Ailerons / Control Surfaces (${p.flapNodes.length} nodes):** \`${p.flapNodes.slice(0, 8).join('`, `')}${p.flapNodes.length > 8 ? '... [truncated]' : ''}\``);
  }
  if (p.otherSeparable && p.otherSeparable.length > 0) {
    sections.push(`- **Other Separated Components:** ${p.otherSeparable.join('; ')}`);
  }

  if (sections.length > 0) {
    md += sections.join('\n') + '\n\n';
  } else {
    md += `- **Separable Parts:** *None detected. Mesh primitives are fused into static hull/body.*\n\n`;
  }
});

md += `
### 3.2 Explicit List of Fused Monolithic Meshes

The following models are single fused meshes with **no separable moving mechanical parts** (turrets cannot turn, barrels cannot elevate, landing gear cannot retract, bomb bays cannot open):

1. \`Russia/Russia-Navy/Ships/steregushchiy_class_corvette.glb\` (3 nodes, single fused hull without rotating 100mm turret or radar)
2. \`Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb\` (6 nodes, fused hull and deck)
3. \`Russia/Russia-Fighters/Gen 3/mig-21.glb\` (9 nodes, airframe and gear baked solid)
4. \`USA/USA-Navy/Ships/Brandenburg_class_frigate.glb\` (3 nodes, monolithic frigate mesh)
5. \`USA/USA-Fighters/Gen 4/F-15.glb\` (9 nodes, fused solid airframe)
6. \`USA/USA-Fighters/Gen 4/F-18.glb\` (9 nodes, fused solid airframe)
7. \`USA/USA-Tanks/is-7_heavy_tank.glb\` (Hull, turret, and main gun are 100% fused into Object_3; only tracks are separate)
8. \`USA/USA-Tanks/t29_heavy_tank.glb\` (Hull, turret, and main gun are 100% fused into Object_3; only tracks are separate)
9. \`Russia/Russia-Tanks/russian_tank_kv-122_prototype.glb\` (Turret and barrel fused to upper hull)
10. \`Russia/Russia-Tanks/russian_tank_kv-1s.glb\` (Turret and barrel fused to upper hull)
11. \`Russia/Russia-Tanks/russian_tank_kv1_up-_armored.glb\` (Turret and barrel fused to upper hull)

> [!WARNING]
> For gameplay integration in Iron Horizon, **Tanks require independent turret and gun barrel nodes** to allow War Thunder style aiming and recoil. If \`is-7\`, \`t29\`, or the \`kv-1\` series are imported as player-operable or direct-control combatants, their turrets cannot rotate without splitting the 3D meshes in Blender first. Only \`chieftain_mk-5.glb\` possesses distinct separated \`Turret_995\` and \`Cannon_128\` nodes.

---

## 4. Problem & Risk Flagging

### 4.1 Extreme Polycounts & Performance Budgets

Several models possess triangle counts that represent severe WebGL rendering bottlenecks, especially when multiple units are rendered in combined-arms matches.

| Vehicle File | Category | Triangle Count | Proposed Class Budget | Over-Budget Ratio | Risk Assessment |
|---|---|---|---|---|---|
| \`uss_nimitz_cvn-68_aircraft_carrier.glb\` | Navy (Carrier) | **391,597** | 40,000 - 60,000 | **6.5× Over Budget** | **CRITICAL:** Will cripple mobile/laptop WebGL frame rates; severe draw-call overhead. |
| \`Makin-Island.glb\` | Navy (Amphibious) | **248,206** | 35,000 - 50,000 | **5.0× Over Budget** | **CRITICAL:** High geometric complexity (2,200 sub-nodes); duplicate of WWII destroyer. |
| \`tu-22.glb\` | Strategic Bomber | **126,317** | 25,000 - 45,000 | **2.8× Over Budget** | **HIGH:** Dense geometry on wings and engines. Needs decimation. |
| \`F-22.glb\` | Gen 5 Fighter | **106,393** | 20,000 - 35,000 | **3.0× Over Budget** | **HIGH:** Unoptimized internal cockpit and gear meshes. Compare to \`F-35.glb\` (12,168 tris). |
| \`tu-95.glb\` | Strategic Bomber | **83,283** | 30,000 - 50,000 | **1.7× Over Budget** | **MEDIUM:** Propeller disk and engine cowlings are high-poly. |
| \`Roose-type-054a_class_frigate.glb\` | Navy (Frigate) | **67,742** | 30,000 - 45,000 | **1.5× Over Budget** | **MEDIUM:** Detail railings and VLS cells. |
| \`kirov-class_cruiser.glb\` | Navy (Cruiser) | **66,056** | 35,000 - 50,000 | **1.3× Over Budget** | **MEDIUM:** Acceptable for a capital cruiser, but needs Draco compression. |
| \`B2.glb\` | Strategic Bomber | **61,507** | 20,000 - 35,000 | **1.8× Over Budget** | **MEDIUM:** Flying wing airframe has unnecessarily dense tessellation. |
| \`chieftain_mk-5.glb\` | Battle Tank | **55,147** | 20,000 - 30,000 | **1.8× Over Budget** | **MEDIUM:** Detailed running gear suspension and applique armor. |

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
   - \`charles_de_gaulle_aircraft_carrier.glb\`: Length = **55,166.2 units** (Exported in millimeters: $55.16\text{m} \times 1000$ or scaled $\approx 210\times$ real meters).
   - \`uss_nimitz_cvn-68_aircraft_carrier.glb\`: Length = **13,321.6 units** (Exported in inches or decimeters; real length $332.8\text{m} \implies \approx 40\times$).
   - Real-world Nimitz is $332.8\text{m}$ and Charles de Gaulle is $261.5\text{m}$, but in model units, Charles de Gaulle is **4.1× LARGER** than Nimitz!
2. **Naval Frigates / Combatants:**
   - \`Roose-type-054a_class_frigate.glb\`: Length = **135.5 units** (Exported in true meters: real length is 134m $\implies 1.0\times$).
   - \`Brandenburg_class_frigate.glb\`: Length = **4.17 units** (Exported at miniature scale $\approx 0.03\times$).
   - \`steregushchiy_class_corvette.glb\`: Length = **3.25 units** ($\approx 0.03\times$).
   - \`sovremenny-class_destroyer.glb\`: Length = **1.11 units** ($\approx 0.007\times$).
   - \`kirov-class_cruiser.glb\`: Length = **0.17 units** ($\approx 0.0007\times$).
   - If spawned side-by-side, Type 054A is **780× bigger** than the Kirov battlecruiser!
3. **Fighter Aircraft:**
   - \`Su-27.glb\`: Length = **24.38 units** (True meters: real length is 21.9m $\implies 1.1\times$).
   - \`F-22.glb\`: Length = **18.91 units** (True meters: real length is 18.9m $\implies 1.0\times$).
   - \`F-35.glb\`: Length = **18.48 units** (True meters $\implies 1.1\times$).
   - \`F-16.glb\`: Length = **9.14 units** (Scaled $\approx 0.6\times$ real).
   - \`F-15.glb\`: Length = **218.48 units** (Scaled $\approx 11.2\times$ real, in decimeters/feet).
   - \`Su-35.glb\`: Length = **218.76 units** (Scaled $\approx 10\times$ real).
   - \`mig-23.glb\`: Length = **442.76 units** (Scaled $\approx 26.5\times$ real).
4. **Main Battle Tanks:**
   - \`is-7_heavy_tank.glb\` & \`t29_heavy_tank.glb\`: Length = **2.50 units** ($\approx 0.33\times$ real length).
   - \`russian_tank_kv-122_prototype.glb\`: Length = **364.71 units** ($\approx 54\times$ real length).
   - \`chieftain_mk-5.glb\`: Length = **459.92 units** ($\approx 61\times$ real length).
5. **Air Defense SAM Batteries:**
   - \`Patriot.glb\`: Dimensions = **[22.6, 11.1, 10.2] units** (Real semitrailer is $\approx 10\text{m} \times 2.8\text{m} \times 3.6\text{m} \implies \approx 2.2\times$).
   - \`s-400.glb\`: Dimensions = **[1422.7, 876.5, 1580.3] units** (Exported in centimeters $\approx 100\times$).

> [!IMPORTANT]
> **A dedicated scaling configuration file (such as \`src/render/modelConfig.js\` or scaling entries in \`data/units.json\`) is MANDATORY** before any of these models can be loaded into the scene. Never apply ad-hoc scaling hacks inside game simulation logic.

### 4.3 Severe Faction & Historical Misattributions

Several assets are located in historically, nationally, and tactically incorrect folders:
1. **Soviet Tank under USA:** \`USA/USA-Tanks/is-7_heavy_tank.glb\` is the Soviet Object 260 (IS-7 Heavy Tank), developed in Leningrad in 1948. It is cataloged under USA!
2. **British Tank under USA:** \`USA/USA-Tanks/chieftain_mk-5.glb\` is the British Royal Armoured Corps Main Battle Tank, cataloged under USA!
3. **French Carrier under Russia:** \`Russia/Russia-Navy/Aircraft Carrier/charles_de_gaulle_aircraft_carrier.glb\` is the flagship of the French Marine Nationale (R91 Charles de Gaulle), cataloged under Russia!
4. **German Frigate under USA:** \`USA/USA-Navy/Ships/Brandenburg_class_frigate.glb\` is the German Navy (Deutsche Marine) F123 frigate, cataloged under USA!
5. **Chinese Frigate under USA:** \`USA/USA-Navy/Ships/Roose-type-054a_class_frigate.glb\` is the Chinese People's Liberation Army Navy (PLAN) Jiangkai II class frigate, cataloged under USA!

### 4.4 Duplicates & Identity Mismatches

1. **\`Makin-Island.glb\` Impostor Asset:**
   - File is named \`Makin-Island.glb\` and placed under \`USA/USA-Navy/Ships/\` (supposed to represent the Wasp/America-class amphibious assault ship USS Makin Island LHD-8).
   - In reality, all 94 internal mesh nodes are named \`BSD005_Icarus_1941_midfront_...\`, containing British 120mm QF Mk IX turrets, Bofors 40mm, and 533mm torpedo tubes.
   - **Root Cause:** This is an exact clone/source of the WWII destroyer asset already present in \`public/models/Ship.glb\` (Destroyer Gerard Callenburgh / HMS Icarus). It has 248,206 triangles and is completely unrelated to USS Makin Island.
2. **Duplication with Existing Production Models:**
   - \`USA/USA-Fighters/Gen 5/F-35.glb\` (1.47 MB, 12,168 tris) is the uncompressed source of \`public/models/Fighter.glb\` (which was Draco-compressed to 1.45 MB).
   - \`USA/USA-AntiAirs/Patriot.glb\` (2.59 MB, 13,649 tris) is the source of \`public/models/sam_patriot.glb\` (Draco compressed to 2.94 MB).
   - \`Russia/Russia-AntiAirs/s-400.glb\` (17.42 MB, 27,898 tris) is the uncompressed source of \`public/models/sam_s400.glb\` (Draco compressed to 1.05 MB).

### 4.5 Inconsistent File & Folder Naming

Files exhibit chaotic casing, spacing, and delimiter conventions:
- Mixed case and hyphens: \`B1.glb\`, \`B2.glb\` vs \`b-52.glb\`
- Underscore vs hyphen vs space: \`F-4.glb\`, \`Mig-29.glb\`, \`mig-21.glb\`, \`Su-27.glb\`
- Typos and hybrid naming: \`russian_tank_kv1_up-_armored.glb\` (trailing hyphen inside underscore), \`Roose-type-054a_class_frigate.glb\` (Roose prefix)
- Capitalized subfolders: \`Gen 3\`, \`Gen 4\`, \`Gen 5\` with spaces, vs \`Aircraft Carrier\` with space vs \`Ships\`.

### 4.6 Missing License & Attribution Documentation

- There is **no \`LICENSE\` or \`README.md\` file anywhere in \`assets/models/\`**.
- Models originate from Sketchfab, TurboSquid, or 3D community repositories with unrecorded authors and licensing terms.
- Commercial or open-source distribution without valid CC-BY attributions or commercial clearance poses legal risk.

---

## 5. Country Roster & Gap Analysis

### 5.1 Faction Roster as Defined by the Disk Files

#### 🇷🇺 Russia (17 Models)
1. **Land - Tanks (3):**
   - \`russian_tank_kv-1s.glb\` (KV-1S WWII Heavy Tank, 1942)
   - \`russian_tank_kv-122_prototype.glb\` (KV-122 Prototype, 1944)
   - \`russian_tank_kv1_up-_armored.glb\` (KV-1 Ekranami, 1941)
2. **Air - Strategic Bombers (3):**
   - \`tu-160.glb\` (Tupolev Tu-160 Blackjack, Supersonic Variable-Sweep)
   - \`tu-22.glb\` (Tupolev Tu-22M3 Backfire, Supersonic Variable-Sweep)
   - \`tu-95.glb\` (Tupolev Tu-95 Bear, Turboprop Strategic Bomber)
3. **Air - Fighters (6):**
   - *Gen 3:* \`mig-21.glb\` (MiG-21bis Fishbed), \`mig-23.glb\` (MiG-23UB Flogger)
   - *Gen 4:* \`Mig-29.glb\` (MiG-29 Fulcrum), \`Su-27.glb\` (Su-27 Flanker)
   - *Gen 5:* \`Su-35.glb\` (Su-35 Flanker-E / Gen 4++), \`Su-57.glb\` (Su-57 Felon)
4. **Sea - Navy (4):**
   - *Aircraft Carrier:* \`charles_de_gaulle_aircraft_carrier.glb\` (*French Navy Carrier - Anomaly*)
   - *Combatants:* \`kirov-class_cruiser.glb\` (Nuclear Battlecruiser), \`sovremenny-class_destroyer.glb\` (Guided Missile Destroyer), \`steregushchiy_class_corvette.glb\` (Multi-Role Corvette)
5. **Air Defense - SAM (1):**
   - \`s-400.glb\` (S-400 Triumf Long-Range SAM TEL)

---

#### 🇺🇸 USA (18 Models)
1. **Land - Tanks (3):**
   - \`t29_heavy_tank.glb\` (T29 Heavy Tank, US Experimental 1947)
   - \`is-7_heavy_tank.glb\` (*Soviet IS-7 Heavy Tank - Severe Anomaly*)
   - \`chieftain_mk-5.glb\` (*British Chieftain MBT - Severe Anomaly*)
2. **Air - Strategic Bombers (3):**
   - \`b-52.glb\` (B-52H Stratofortress, Subsonic Heavy Bomber)
   - \`B1.glb\` (B-1B Lancer, Supersonic Variable-Sweep Bomber)
   - \`B2.glb\` (B-2 Spirit, Stealth Flying Wing Bomber)
3. **Air - Fighters (7):**
   - *Gen 3:* \`F-4.glb\` (F-4 Phantom II), \`F-5.glb\` (F-5 Tiger II)
   - *Gen 4:* \`F-15.glb\` (F-15 Eagle), \`F-16.glb\` (F-16 Fighting Falcon), \`F-18.glb\` (F/A-18 Hornet)
   - *Gen 5:* \`F-22.glb\` (F-22 Raptor), \`F-35.glb\` (F-35 Lightning II)
4. **Sea - Navy (4):**
   - *Aircraft Carrier:* \`uss_nimitz_cvn-68_aircraft_carrier.glb\` (Nimitz-class Nuclear Aircraft Carrier)
   - *Combatants:* \`Brandenburg_class_frigate.glb\` (*German Navy Frigate - Anomaly*), \`Roose-type-054a_class_frigate.glb\` (*Chinese PLAN Frigate - Anomaly*), \`Makin-Island.glb\` (*Impostor WWII Destroyer*)
5. **Air Defense - SAM (1):**
   - \`Patriot.glb\` (MIM-104 Patriot Medium-Range SAM M901 TEL)

---

### 5.2 Category Gap Analysis

| Category | Russian Faction Status | USA Faction Status | Gap Assessment |
|---|---|---|---|
| **Modern Main Battle Tanks (MBT)** | **CRITICAL GAP:** Only WWII KV-1 variants present. Zero T-72, T-80, T-90, or T-14. | **CRITICAL GAP:** Zero M1 Abrams. Only experimental T29 and misfiled foreign tanks (IS-7, Chieftain). | Neither faction has a standard modern Main Battle Tank matching the contemporary game era. |
| **Fighter Aircraft (Gen 3, 4, 5)** | **COMPLETE:** 6 fighters spanning MiG-21 to Su-57. | **COMPLETE:** 7 fighters spanning F-4 to F-22 and F-35. | Excellent air superiority coverage on both sides. |
| **Strategic Bombers** | **COMPLETE:** Tu-95, Tu-22M3, Tu-160. | **COMPLETE:** B-52, B-1B, B-2 Spirit. | Perfect symmetrical triad (Turboprop/Long-range, Variable-sweep, Stealth/Heavy). |
| **Surface Ships (w/ Missile Launchers)** | **ADEQUATE:** Kirov (VLS Granit), Sovremenny (Moskit ASM), Steregushchiy (Kalibr/Uran). | **SEVERELY COMPROMISED:** Foreign frigates (German/Chinese), impostor destroyer (\`Makin-Island\`), zero Arleigh Burke destroyer or Ticonderoga cruiser. | USA has zero authentic US surface combatants (cruiser, destroyer, or frigate). |
| **Long-Range Air Defense (SAM)** | **PRESENT:** S-400 Triumf (160m umbrella in-game). | **PARTIAL / GAP:** Patriot is medium-range (110m). USA lacks dedicated strategic long-range SAM (THAAD or SM-6). | Asymmetrical range doctrines. |
| **Short-Range Air Defense (SHORAD / Point Defense)** | **TOTAL GAP:** Neither Pantsir-S1, Tor-M2, nor Tunguska exists. | **TOTAL GAP:** Neither AN/TWQ-1 Avenger, M-SHORAD, nor LAV-AD exists. | **CRITICAL GAP FOR BOTH:** Combined-arms tactical gameplay has zero mobile close-range anti-air/point defense units. |

---

## 6. Recommendations & Technical Action Plan Before Import

1. **Purge & Replace Foreign/Impostor Assets:**
   - Remove \`is-7\` and \`chieftain\` from USA; acquire a real **M1A2 Abrams** model.
   - Remove \`charles_de_gaulle\` from Russia; acquire **Admiral Kuznetsov** or drop carrier if unused.
   - Remove \`Brandenburg\` and \`Roose-type-054a\` from USA; acquire an **Arleigh Burke-class Destroyer** (DDG-51).
   - Discard the fake \`Makin-Island.glb\` (duplicate of WWII destroyer).
   - Add a modern Russian MBT (**T-90M** or **T-72B3**) to replace the redundant trio of WWII KV-1 tanks.
2. **Source Missing Short-Range Air Defense (SHORAD):**
   - Russia: **Pantsir-S1** or **Tor-M2**.
   - USA: **AN/TWQ-1 Avenger** (Humvee platform) or **M-SHORAD** (Stryker platform).
3. **Decimation & Draco Compression:**
   - Decimate \`uss_nimitz\` (391k tris down to <60k) and \`tu-22\` (126k down to <40k) in Blender.
   - Run Draco compression on all models to bring total uncompressed size (260 MB) down under **25 MB**.
4. **Articulate Monolithic Meshes:**
   - Tanks intended for gameplay must have separated \`turret\` and \`gun_barrel\` nodes.
   - Aircraft must have separated \`landing_gear\` and \`weapon_bay_doors\` for animations.
5. **Establish Centralized \`src/render/modelConfig.js\`:**
   - Define exact scale factors, bounding radius, waterline offset, ground offset, and axis rotations per vehicle.
6. **Compile Comprehensive \`LICENSES.md\`:**
   - Track authors, Sketchfab URLs, and creative commons licenses before public release.
`;

fs.writeFileSync('D:/IronHorizon/assets/models/MODEL_AUDIT.md', md, 'utf8');
console.log('Successfully written D:/IronHorizon/assets/models/MODEL_AUDIT.md (' + md.length + ' bytes)');
