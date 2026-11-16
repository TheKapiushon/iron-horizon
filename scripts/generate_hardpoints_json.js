import fs from 'fs';

const realCatalog = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf8')).models;
const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;

const hardpointsData = {
  metadata: {
    generatedAt: new Date().toISOString(),
    schemaVersion: "1.0.0",
    description: "Physical hardpoint specifications per model (local position, local orientation, mount type, allowed categories, max weight)",
    mountTypes: ["external_pylon", "internal_bay", "vls_cell", "turret", "launcher_tube"]
  },
  models: {}
};

// Hand-crafted verified configs for primary aircraft
const specializedAircraft = {
  'f-16': [
    { id: 'hp_internal_gun', name: 'M61A1 Vulcan 20mm Cannon Port', localPosition: { x: 0.85, y: 0.35, z: 2.40 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip Rail (AIM-9)', localPosition: { x: 4.80, y: 0.12, z: -1.35 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.05, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 150 },
    { id: 'hp_wing_r_out', name: 'Station 9: Right Wingtip Rail (AIM-9)', localPosition: { x: -4.80, y: 0.12, z: -1.35 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.05, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 150 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard Pylon (AIM-120)', localPosition: { x: 1.85, y: -0.15, z: -0.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'air-to-air missile', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_wing_r_in', name: 'Station 7: Right Inboard Pylon (AIM-120)', localPosition: { x: -1.85, y: -0.15, z: -0.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'air-to-air missile', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_fuselage_c', name: 'Station 5: Centerline Belly Station (Heavy Bomb)', localPosition: { x: 0.0, y: -0.55, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.18, allowedCategories: ['bomb_heavy', 'bomb_medium', 'air-to-ground bomb', 'rocket'], maxWeight: 1200 }
  ],
  'f-22': [
    { id: 'hp_internal_gun', name: 'M61A2 Vulcan 20mm Cannon Port', localPosition: { x: -1.25, y: 0.45, z: 3.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 250 },
    { id: 'hp_bay_side_l', name: 'Left Side Weapon Bay (AIM-9X)', localPosition: { x: 1.15, y: -0.10, z: 0.85 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_bay_side_r', name: 'Right Side Weapon Bay (AIM-9X)', localPosition: { x: -1.15, y: -0.10, z: 0.85 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_fuselage_c', name: 'Main Belly Weapon Bay (AIM-120 / GBU-31)', localPosition: { x: 0.0, y: -0.50, z: 0.60 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'bomb_heavy', 'bomb_medium', 'air-to-air missile', 'air-to-ground bomb'], maxWeight: 2000 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Pylon (Ferry/Non-stealth)', localPosition: { x: 5.15, y: -0.15, z: -2.40 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.08, allowedCategories: ['aam_short', 'aam_medium', 'air-to-air missile'], maxWeight: 600 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Pylon (Ferry/Non-stealth)', localPosition: { x: -5.15, y: -0.15, z: -2.40 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.08, allowedCategories: ['aam_short', 'aam_medium', 'air-to-air missile'], maxWeight: 600 },
    { id: 'hp_wing_l_in', name: 'Left Wing Inboard Pylon (Ferry/Non-stealth)', localPosition: { x: 2.85, y: -0.22, z: -1.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_heavy', 'air-to-ground bomb'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Right Wing Inboard Pylon (Ferry/Non-stealth)', localPosition: { x: -2.85, y: -0.22, z: -1.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_heavy', 'air-to-ground bomb'], maxWeight: 1200 }
  ],
  'f-35': [
    { id: 'hp_internal_gun', name: 'GAU-22/A 25mm Cannon Port', localPosition: { x: 0.95, y: 0.40, z: 2.60 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 250 },
    { id: 'hp_fuselage_c', name: 'Main Internal Weapon Bay (JDAM / AMRAAM)', localPosition: { x: 0.0, y: -0.52, z: 0.40 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'bomb_heavy', 'bomb_medium', 'air-to-ground bomb', 'air-to-air missile'], maxWeight: 2000 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Pylon', localPosition: { x: 4.95, y: -0.10, z: -1.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.06, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 300 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Pylon', localPosition: { x: -4.95, y: -0.10, z: -1.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.06, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 300 },
    { id: 'hp_wing_l_in', name: 'Left Wing Inboard Pylon', localPosition: { x: 2.25, y: -0.18, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_heavy', 'air-to-ground bomb'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Right Wing Inboard Pylon', localPosition: { x: -2.25, y: -0.18, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_heavy', 'air-to-ground bomb'], maxWeight: 1200 }
  ],
  'f-5': [
    { id: 'hp_internal_gun', name: 'Twin M39A2 20mm Cannons', localPosition: { x: 0.25, y: 0.30, z: 4.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 200 },
    { id: 'hp_wing_l_out', name: 'Left Wingtip Rail (AIM-9)', localPosition: { x: 3.95, y: 0.08, z: -1.45 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.05, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 150 },
    { id: 'hp_wing_r_out', name: 'Right Wingtip Rail (AIM-9)', localPosition: { x: -3.95, y: 0.08, z: -1.45 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.05, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 150 },
    { id: 'hp_wing_l_in', name: 'Left Inboard Underwing Pylon', localPosition: { x: 1.65, y: -0.12, z: -0.75 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 600 },
    { id: 'hp_wing_r_in', name: 'Right Inboard Underwing Pylon', localPosition: { x: -1.65, y: -0.12, z: -0.75 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 600 },
    { id: 'hp_fuselage_c', name: 'Centerline Drop Tank / Bomb Station', localPosition: { x: 0.0, y: -0.42, z: 0.30 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.18, allowedCategories: ['bomb_heavy', 'bomb_medium', 'air-to-ground bomb'], maxWeight: 800 }
  ],
  'b-52': [
    { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0.0, y: -1.65, z: 6.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 9000 },
    { id: 'hp_bay_mid', name: 'Center Internal Bomb Bay (CSRL Rotary Launcher)', localPosition: { x: 0.0, y: -1.75, z: 0.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 9000 },
    { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -1.65, z: -6.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 9000 },
    { id: 'hp_wing_l_in', name: 'Left Heavy HSAB Wing Pylon', localPosition: { x: 6.20, y: -0.85, z: -1.50 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.25, allowedCategories: ['bomb_heavy', 'bomb_medium', 'air-to-ground bomb'], maxWeight: 4500 },
    { id: 'hp_wing_r_in', name: 'Right Heavy HSAB Wing Pylon', localPosition: { x: -6.20, y: -0.85, z: -1.50 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.25, allowedCategories: ['bomb_heavy', 'bomb_medium', 'air-to-ground bomb'], maxWeight: 4500 }
  ],
  'b-1b': [
    { id: 'hp_bay_fwd', name: 'Forward Weapons Bay', localPosition: { x: 0.0, y: -1.20, z: 5.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 },
    { id: 'hp_bay_mid', name: 'Intermediate Weapons Bay', localPosition: { x: 0.0, y: -1.25, z: 0.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 },
    { id: 'hp_bay_aft', name: 'Aft Weapons Bay', localPosition: { x: 0.0, y: -1.20, z: -5.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 }
  ],
  'b-2': [
    { id: 'hp_bay_l', name: 'Left Main Weapons Bay (Rotary Launcher)', localPosition: { x: 1.85, y: -0.95, z: 0.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 9000 },
    { id: 'hp_bay_r', name: 'Right Main Weapons Bay (Rotary Launcher)', localPosition: { x: -1.85, y: -0.95, z: 0.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 9000 }
  ],
  'tu-160': [
    { id: 'hp_bay_fwd', name: 'Forward Rotary Weapons Bay (MKU-6-5U)', localPosition: { x: 0.0, y: -1.45, z: 6.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 10000 },
    { id: 'hp_bay_aft', name: 'Aft Rotary Weapons Bay (MKU-6-5U)', localPosition: { x: 0.0, y: -1.45, z: -6.5 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 10000 }
  ],
  'su-57': [
    { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon Port', localPosition: { x: 1.15, y: 0.35, z: 3.40 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 250 },
    { id: 'hp_bay_main_fwd', name: 'Forward Tandem Internal Bay (R-77M)', localPosition: { x: 0.0, y: -0.45, z: 1.20 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'air-to-air missile', 'bomb_medium'], maxWeight: 1500 },
    { id: 'hp_bay_main_aft', name: 'Aft Tandem Internal Bay (R-77M)', localPosition: { x: 0.0, y: -0.45, z: -1.20 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'air-to-air missile', 'bomb_medium'], maxWeight: 1500 },
    { id: 'hp_bay_side_l', name: 'Left Wing-Root Quick-Reaction Bay (R-73)', localPosition: { x: 2.10, y: -0.05, z: 0.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_bay_side_r', name: 'Right Wing-Root Quick-Reaction Bay (R-73)', localPosition: { x: -2.10, y: -0.05, z: 0.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Pylon', localPosition: { x: 5.60, y: -0.12, z: -2.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.08, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 400 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Pylon', localPosition: { x: -5.60, y: -0.12, z: -2.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.08, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 400 }
  ]
};

// Generic generation functions based on class and physical dimensions
function buildGenericAirHardpoints(mId, cfg, real) {
  const len = real?.length || 16.0;
  const span = real?.width || 12.0;
  const h = real?.height || 4.5;
  const isBomber = cfg.category === 'bomber' || mId.includes('tu-') || mId.includes('b-');

  if (isBomber) {
    return [
      { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.28, z: len * 0.14 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 },
      { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.30, z: 0.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 },
      { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.28, z: -len * 0.14 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb', 'air-to-ground bomb'], maxWeight: 8000 }
    ];
  }

  // Fighter / Attack Jet
  return [
    { id: 'hp_internal_gun', name: 'Internal Gun Port', localPosition: { x: span * 0.08, y: h * 0.08, z: len * 0.18 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon', 'cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wing Outboard', localPosition: { x: span * 0.46, y: -h * 0.02, z: -len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.06, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_wing_r_out', name: 'Station 9: Right Wing Outboard', localPosition: { x: -span * 0.46, y: -h * 0.02, z: -len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.06, allowedCategories: ['aam_short', 'air-to-air missile'], maxWeight: 200 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Wing Inboard', localPosition: { x: span * 0.22, y: -h * 0.05, z: -len * 0.06 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_medium', 'air-to-air missile', 'air-to-ground bomb'], maxWeight: 1000 },
    { id: 'hp_wing_r_in', name: 'Station 7: Right Wing Inboard', localPosition: { x: -span * 0.22, y: -h * 0.05, z: -len * 0.06 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.12, allowedCategories: ['aam_medium', 'bomb_medium', 'air-to-air missile', 'air-to-ground bomb'], maxWeight: 1000 },
    { id: 'hp_fuselage_c', name: 'Station 5: Centerline Station', localPosition: { x: 0.0, y: -h * 0.12, z: len * 0.02 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', pylonHeight: 0.18, allowedCategories: ['bomb_heavy', 'bomb_medium', 'air-to-ground bomb'], maxWeight: 1500 }
  ];
}

function buildTankHardpoints(mId, cfg, real) {
  const len = real?.length || 9.5;
  const h = real?.height || 2.8;
  return [
    { id: 'gun_main', name: '120mm/125mm Smoothbore Main Gun Muzzle', localPosition: { x: 0.0, y: h * 0.72, z: len * 0.52 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['tank_cannon', 'shell_apfsds', 'shell_he'], maxWeight: 3500 },
    { id: 'coax_mg', name: '7.62mm Coaxial Machine Gun Port', localPosition: { x: 0.22, y: h * 0.74, z: len * 0.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['coaxial_mg'], maxWeight: 50 },
    { id: 'commander_mg', name: '12.7mm Commander Heavy MG Mount', localPosition: { x: -0.45, y: h * 0.95, z: 0.10 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['coaxial_mg'], maxWeight: 120 }
  ];
}

function buildSamHardpoints(mId, cfg, real) {
  const len = real?.length || 12.0;
  const h = real?.height || 3.8;
  const isPatriot = mId.includes('patriot');
  return [
    { id: 'launcher_tube_01', name: isPatriot ? 'M901 Canister 1 (MIM-104)' : '5P85 Tube 1 (48N6E2)', localPosition: { x: 0.65, y: h * 0.85, z: -len * 0.15 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam', 'sam_missile'], maxWeight: 2000 },
    { id: 'launcher_tube_02', name: isPatriot ? 'M901 Canister 2 (MIM-104)' : '5P85 Tube 2 (48N6E2)', localPosition: { x: -0.65, y: h * 0.85, z: -len * 0.15 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam', 'sam_missile'], maxWeight: 2000 },
    { id: 'launcher_tube_03', name: isPatriot ? 'M901 Canister 3 (MIM-104)' : '5P85 Tube 3 (48N6E2)', localPosition: { x: 0.65, y: h * 0.85, z: -len * 0.35 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam', 'sam_missile'], maxWeight: 2000 },
    { id: 'launcher_tube_04', name: isPatriot ? 'M901 Canister 4 (MIM-104)' : '5P85 Tube 4 (48N6E2)', localPosition: { x: -0.65, y: h * 0.85, z: -len * 0.35 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam', 'sam_missile'], maxWeight: 2000 }
  ];
}

function buildShipHardpoints(mId, cfg, real) {
  const len = real?.length || 155.0;
  const w = real?.width || 20.0;
  return [
    { id: 'turret_main', name: '127mm/130mm Naval Gun Turret', localPosition: { x: 0.0, y: 6.5, z: len * 0.35 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['naval_gun', 'shell_he'], maxWeight: 15000 },
    { id: 'vls_bow_01', name: 'Mk 41 / 3S14 Forward VLS Array Port', localPosition: { x: 2.8, y: 5.8, z: len * 0.22 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'vls_cell', allowedCategories: ['cruise_missile', 'anti_ship', 'sam_heavy'], maxWeight: 2000 },
    { id: 'vls_bow_02', name: 'Mk 41 / 3S14 Forward VLS Array Starboard', localPosition: { x: -2.8, y: 5.8, z: len * 0.22 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'vls_cell', allowedCategories: ['cruise_missile', 'anti_ship', 'sam_heavy'], maxWeight: 2000 },
    { id: 'deck_launcher_port', name: 'Midships Angled ASM Canisters Port', localPosition: { x: w * 0.38, y: 7.2, z: -len * 0.05 }, localOrientation: [-0.45, Math.PI * 0.5, 0], mountType: 'external_pylon', allowedCategories: ['anti_ship'], maxWeight: 1200 },
    { id: 'deck_launcher_stbd', name: 'Midships Angled ASM Canisters Starboard', localPosition: { x: -w * 0.38, y: 7.2, z: -len * 0.05 }, localOrientation: [-0.45, -Math.PI * 0.5, 0], mountType: 'external_pylon', allowedCategories: ['anti_ship'], maxWeight: 1200 },
    { id: 'vls_aft_01', name: 'Aft VLS Strike Module', localPosition: { x: 0.0, y: 5.2, z: -len * 0.28 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'vls_cell', allowedCategories: ['cruise_missile', 'sam_heavy'], maxWeight: 2000 }
  ];
}

// Generate for all models in catalog
for (const [mId, cfg] of Object.entries(modelsCatalog)) {
  const real = realCatalog[mId];
  let hps = [];

  if (specializedAircraft[mId]) {
    hps = specializedAircraft[mId];
  } else if (cfg.force === 'air' || cfg.category === 'fighter' || cfg.category === 'bomber') {
    hps = buildGenericAirHardpoints(mId, cfg, real);
  } else if (cfg.force === 'land' || cfg.category === 'tank') {
    hps = buildTankHardpoints(mId, cfg, real);
  } else if (cfg.force === 'air_defense' || cfg.category === 'sam') {
    hps = buildSamHardpoints(mId, cfg, real);
  } else if (cfg.force === 'sea' || cfg.category === 'ship' || cfg.category === 'carrier' || cfg.category === 'cruiser' || cfg.category === 'destroyer' || cfg.category === 'frigate' || cfg.category === 'corvette') {
    hps = buildShipHardpoints(mId, cfg, real);
  } else {
    hps = buildGenericAirHardpoints(mId, cfg, real);
  }

  hardpointsData.models[mId] = {
    modelId: mId,
    name: cfg.name || mId,
    force: cfg.force,
    category: cfg.category,
    hardpoints: hps
  };
}

// Also add default fallback classes: fighter, bomber, tank, sam_long, sam_medium, ship
if (hardpointsData.models['f-16']) {
  hardpointsData.models['fighter'] = { ...hardpointsData.models['f-16'], modelId: 'fighter' };
}
if (hardpointsData.models['b-52']) {
  hardpointsData.models['bomber'] = { ...hardpointsData.models['b-52'], modelId: 'bomber' };
}
const defaultTank = hardpointsData.models['m1a2_abrams'] || hardpointsData.models['t-90m'] || Object.values(hardpointsData.models).find(m => m.category === 'tank');
if (defaultTank) {
  hardpointsData.models['tank'] = { ...defaultTank, modelId: 'tank' };
}
if (hardpointsData.models['s-400']) {
  hardpointsData.models['sam_long'] = { ...hardpointsData.models['s-400'], modelId: 'sam_long' };
}
const defaultSamMed = hardpointsData.models['patriot_launcher'] || hardpointsData.models['patriot'] || Object.values(hardpointsData.models).find(m => m.category === 'sam');
if (defaultSamMed) {
  hardpointsData.models['sam_medium'] = { ...defaultSamMed, modelId: 'sam_medium' };
}
const defaultShip = hardpointsData.models['arleigh_burke-class_destroyer'] || hardpointsData.models['kirov-class_cruiser'] || Object.values(hardpointsData.models).find(m => m.category === 'ship');
if (defaultShip) {
  hardpointsData.models['ship'] = { ...defaultShip, modelId: 'ship' };
}

fs.writeFileSync('data/hardpoints.json', JSON.stringify(hardpointsData, null, 2), 'utf8');
console.log('✓ Successfully generated data/hardpoints.json for', Object.keys(hardpointsData.models).length, 'models.');
