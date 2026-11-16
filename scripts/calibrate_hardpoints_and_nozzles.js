import fs from 'fs';

const realCatalog = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf8')).models;
const modelsJson = JSON.parse(fs.readFileSync('data/models.json', 'utf8'));
const unitsJson = JSON.parse(fs.readFileSync('data/units.json', 'utf8'));

// Aircraft configuration definitions with verified physical hardpoints and nozzles
const aircraftConfigs = {
  'f-16': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_c', offset: [0, 0.05, -4.85], diameter: 0.95 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'M61A1 Vulcan 20mm Cannon', type: 'gun', offset: { x: 0.85, y: 0.35, z: 2.4 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: 4.80, y: 0.12, z: -1.35 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Station 9: Right Wingtip (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: -4.80, y: 0.12, z: -1.35 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: 1.85, y: -0.15, z: -0.80 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Station 7: Right Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: -1.85, y: -0.15, z: -0.80 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Station 5: Centerline Pylon (Bombs/Pods)', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.55, z: 0.2 }, rotation: [0, 0, 0] }
    ]
  },
  'f-22': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-0.85, 0.08, -9.45], diameter: 0.90 },
      { id: 'nozzle_r', offset: [0.85, 0.08, -9.45], diameter: 0.90 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'M61A2 Vulcan 20mm Cannon', type: 'gun', offset: { x: -1.25, y: 0.45, z: 3.2 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Outboard Station (AIM-9)', type: 'pylon', pylonHeight: 0.06, offset: { x: 5.15, y: -0.15, z: -2.40 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Outboard Station (AIM-9)', type: 'pylon', pylonHeight: 0.06, offset: { x: -5.15, y: -0.15, z: -2.40 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Inboard Station (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: 2.85, y: -0.22, z: -1.10 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Inboard Station (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: -2.85, y: -0.22, z: -1.10 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Main Internal Weapons Bay (GBU/AIM-120)', type: 'pylon', pylonHeight: 0.16, offset: { x: 0, y: -0.50, z: 0.6 }, rotation: [0, 0, 0] }
    ]
  },
  'f-5': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-0.42, 0.02, -6.10], diameter: 0.65 },
      { id: 'nozzle_r', offset: [0.42, 0.02, -6.10], diameter: 0.65 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'Twin M39A2 20mm Cannons', type: 'gun', offset: { x: 0.25, y: 0.30, z: 4.2 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Wingtip Rail (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: 3.95, y: 0.08, z: -1.45 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Wingtip Rail (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: -3.95, y: 0.08, z: -1.45 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Inboard Underwing (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: 1.65, y: -0.12, z: -0.75 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Inboard Underwing (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: -1.65, y: -0.12, z: -0.75 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Centerline Drop Tank / Bomb Station', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.42, z: 0.3 }, rotation: [0, 0, 0] }
    ]
  },
  'b-52': {
    hasAfterburner: false,
    nozzles: [],
    hardpoints: [
      { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -1.65, z: 6.0 }, rotation: [0, 0, 0] },
      { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -1.75, z: 0.0 }, rotation: [0, 0, 0] },
      { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -1.65, z: -6.0 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Heavy HSAB Wing Pylon', type: 'pylon', pylonHeight: 0.25, offset: { x: 6.2, y: -0.85, z: -1.5 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Heavy HSAB Wing Pylon', type: 'pylon', pylonHeight: 0.25, offset: { x: -6.2, y: -0.85, z: -1.5 }, rotation: [0, 0, 0] }
    ]
  },
  'f-35': {
    hasAfterburner: true,
    nozzles: [{ id: 'nozzle_c', offset: [0, 0.08, -7.73], diameter: 1.05 }],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'GAU-22/A 25mm Cannon', type: 'gun', offset: { x: 0.95, y: 0.40, z: 2.6 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Outboard Station (AIM-9)', type: 'pylon', pylonHeight: 0.06, offset: { x: 4.95, y: -0.10, z: -1.6 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Outboard Station (AIM-9)', type: 'pylon', pylonHeight: 0.06, offset: { x: -4.95, y: -0.10, z: -1.6 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Inboard Station (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: 2.25, y: -0.18, z: -0.9 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Inboard Station (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: -2.25, y: -0.18, z: -0.9 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Internal Weapon Bay', type: 'pylon', pylonHeight: 0.16, offset: { x: 0, y: -0.52, z: 0.4 }, rotation: [0, 0, 0] }
    ]
  },
  'f-15': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-0.92, 0.05, -9.65], diameter: 0.95 },
      { id: 'nozzle_r', offset: [0.92, 0.05, -9.65], diameter: 0.95 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'M61A1 Vulcan 20mm Cannon', type: 'gun', offset: { x: -1.15, y: 0.45, z: 3.2 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Station 2: Left Wing Outboard (AIM-9)', type: 'pylon', pylonHeight: 0.08, offset: { x: 5.65, y: -0.15, z: -1.8 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Station 8: Right Wing Outboard (AIM-9)', type: 'pylon', pylonHeight: 0.08, offset: { x: -5.65, y: -0.15, z: -1.8 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Station 1: Left Wing Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.14, offset: { x: 2.65, y: -0.22, z: -0.9 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Station 7: Right Wing Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.14, offset: { x: -2.65, y: -0.22, z: -0.9 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Station 5: Centerline Pylon', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.58, z: 0.2 }, rotation: [0, 0, 0] }
    ]
  },
  'f-18': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-0.65, 0.05, -8.84], diameter: 0.88 },
      { id: 'nozzle_r', offset: [0.65, 0.05, -8.84], diameter: 0.88 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'M61A2 Vulcan 20mm Cannon', type: 'gun', offset: { x: 0, y: 0.35, z: 4.8 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: 5.55, y: 0.10, z: -1.85 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Station 9: Right Wingtip (AIM-9)', type: 'pylon', pylonHeight: 0.05, offset: { x: -5.55, y: 0.10, z: -1.85 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: 2.15, y: -0.15, z: -0.95 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Station 7: Right Inboard (AIM-120)', type: 'pylon', pylonHeight: 0.12, offset: { x: -2.15, y: -0.15, z: -0.95 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Station 5: Centerline Pylon', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.52, z: 0.2 }, rotation: [0, 0, 0] }
    ]
  },
  'su-57': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-1.05, 0.05, -11.17], diameter: 0.95 },
      { id: 'nozzle_r', offset: [1.05, 0.05, -11.17], diameter: 0.95 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon', type: 'gun', offset: { x: -1.15, y: 0.40, z: 3.4 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Wing Outboard (R-73)', type: 'pylon', pylonHeight: 0.06, offset: { x: 5.65, y: -0.15, z: -2.6 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Wing Outboard (R-73)', type: 'pylon', pylonHeight: 0.06, offset: { x: -5.65, y: -0.15, z: -2.6 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Wing Inboard (R-77)', type: 'pylon', pylonHeight: 0.12, offset: { x: 2.95, y: -0.22, z: -1.2 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Wing Inboard (R-77)', type: 'pylon', pylonHeight: 0.12, offset: { x: -2.95, y: -0.22, z: -1.2 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Tandem Internal Weapons Bay', type: 'pylon', pylonHeight: 0.16, offset: { x: 0, y: -0.48, z: 0.5 }, rotation: [0, 0, 0] }
    ]
  },
  'su-35': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-1.15, 0.05, -13.82], diameter: 0.95 },
      { id: 'nozzle_r', offset: [1.15, 0.05, -13.82], diameter: 0.95 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon', type: 'gun', offset: { x: -1.25, y: 0.45, z: 3.8 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip (R-73)', type: 'pylon', pylonHeight: 0.05, offset: { x: 7.25, y: 0.12, z: -2.85 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Station 12: Right Wingtip (R-73)', type: 'pylon', pylonHeight: 0.05, offset: { x: -7.25, y: 0.12, z: -2.85 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard (R-77)', type: 'pylon', pylonHeight: 0.14, offset: { x: 3.15, y: -0.22, z: -1.15 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Station 10: Right Inboard (R-77)', type: 'pylon', pylonHeight: 0.14, offset: { x: -3.15, y: -0.22, z: -1.15 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Station 6: Centerline Belly Station', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.62, z: 0.2 }, rotation: [0, 0, 0] }
    ]
  },
  'mig-29': {
    hasAfterburner: true,
    nozzles: [
      { id: 'nozzle_l', offset: [-0.85, 0.05, -11.97], diameter: 0.85 },
      { id: 'nozzle_r', offset: [0.85, 0.05, -11.97], diameter: 0.85 }
    ],
    hardpoints: [
      { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon', type: 'gun', offset: { x: 0.95, y: 0.40, z: 3.2 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Outboard Station (R-73)', type: 'pylon', pylonHeight: 0.06, offset: { x: 4.85, y: -0.12, z: -1.95 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Outboard Station (R-73)', type: 'pylon', pylonHeight: 0.06, offset: { x: -4.85, y: -0.12, z: -1.95 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Inboard Station (R-77)', type: 'pylon', pylonHeight: 0.12, offset: { x: 2.15, y: -0.18, z: -0.85 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Inboard Station (R-77)', type: 'pylon', pylonHeight: 0.12, offset: { x: -2.15, y: -0.18, z: -0.85 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Centerline Drop Tank / Bomb Station', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -0.52, z: 0.2 }, rotation: [0, 0, 0] }
    ]
  }
};

// Generic fallback calculator for any remaining air units based on real_dimensions
function computeGenericAirConfig(id, real) {
  const len = real?.length || 15.0;
  const w = real?.width || 10.0;
  const h = real?.height || 4.5;
  const isBomber = (realCatalog[id]?.longestAxis === 'wingspan' && w > 30) || id.includes('tu-') || id.includes('b1') || id.includes('b2');

  if (isBomber) {
    const isSupersonic = (id === 'tu-160' || id === 'b1' || id === 'tu-22');
    return {
      hasAfterburner: isSupersonic,
      nozzles: isSupersonic ? [
        { id: 'nozzle_l', offset: [-w * 0.04, -h * 0.05, -len * 0.48], diameter: 1.1 },
        { id: 'nozzle_r', offset: [w * 0.04, -h * 0.05, -len * 0.48], diameter: 1.1 }
      ] : [],
      hardpoints: [
        { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -h * 0.15, z: len * 0.12 }, rotation: [0, 0, 0] },
        { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -h * 0.16, z: 0.0 }, rotation: [0, 0, 0] },
        { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', type: 'bay', offset: { x: 0, y: -h * 0.15, z: -len * 0.12 }, rotation: [0, 0, 0] }
      ]
    };
  }

  // Fighter / Attack
  const isTwin = !['mig-21', 'mig-23', 'f-16', 'f-35'].includes(id);
  const isA10 = id === 'a-10';
  return {
    hasAfterburner: !isA10,
    nozzles: isA10 ? [] : (isTwin ? [
      { id: 'nozzle_l', offset: [-w * 0.06, 0.05, -len * 0.48], diameter: 0.85 },
      { id: 'nozzle_r', offset: [w * 0.06, 0.05, -len * 0.48], diameter: 0.85 }
    ] : [
      { id: 'nozzle_c', offset: [0, 0.05, -len * 0.48], diameter: 0.95 }
    ]),
    hardpoints: [
      { id: 'hp_internal_gun', name: 'Cannon', type: 'gun', offset: { x: w * 0.08, y: h * 0.08, z: len * 0.18 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_out', name: 'Left Wing Outboard', type: 'pylon', pylonHeight: 0.06, offset: { x: w * 0.46, y: -h * 0.02, z: -len * 0.12 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_out', name: 'Right Wing Outboard', type: 'pylon', pylonHeight: 0.06, offset: { x: -w * 0.46, y: -h * 0.02, z: -len * 0.12 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_l_in', name: 'Left Wing Inboard', type: 'pylon', pylonHeight: 0.12, offset: { x: w * 0.22, y: -h * 0.05, z: -len * 0.06 }, rotation: [0, 0, 0] },
      { id: 'hp_wing_r_in', name: 'Right Wing Inboard', type: 'pylon', pylonHeight: 0.12, offset: { x: -w * 0.22, y: -h * 0.05, z: -len * 0.06 }, rotation: [0, 0, 0] },
      { id: 'hp_fuselage_c', name: 'Centerline Station', type: 'pylon', pylonHeight: 0.18, offset: { x: 0, y: -h * 0.12, z: len * 0.02 }, rotation: [0, 0, 0] }
    ]
  };
}

// 1. Update data/models.json with nozzles and hasAfterburner
for (const [id, m] of Object.entries(modelsJson.models)) {
  if (m.force === 'air') {
    const cfg = aircraftConfigs[id] || computeGenericAirConfig(id, realCatalog[id]);
    m.hasAfterburner = cfg.hasAfterburner;
    m.nozzles = cfg.nozzles;
    m.hardpoints = cfg.hardpoints;
  }
}
fs.writeFileSync('data/models.json', JSON.stringify(modelsJson, null, 2), 'utf8');
console.log('✓ Updated data/models.json with nozzles and hardpoints for all air models.');

// 2. Update data/units.json with calibrated hardpoints
for (const [id, u] of Object.entries(unitsJson.units)) {
  if (u.domain === 'air') {
    const cfg = aircraftConfigs[id] || computeGenericAirConfig(id, realCatalog[id]);
    u.hardpoints = cfg.hardpoints;
    if (cfg.hasAfterburner !== undefined) {
      u.hasAfterburner = cfg.hasAfterburner;
    }
  }
}
// Also update base 'fighter' and 'bomber' in units.json
unitsJson.units.fighter.hardpoints = aircraftConfigs['f-16'].hardpoints;
unitsJson.units.fighter.hasAfterburner = true;
unitsJson.units.bomber.hardpoints = aircraftConfigs['b-52'].hardpoints;
unitsJson.units.bomber.hasAfterburner = false;

fs.writeFileSync('data/units.json', JSON.stringify(unitsJson, null, 2), 'utf8');
console.log('✓ Updated data/units.json with calibrated hardpoints for all air units.');
