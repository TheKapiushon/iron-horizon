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
    { id: 'hp_internal_gun', name: 'M61A1 Vulcan 20mm Cannon Port', localPosition: { x: 0.85, y: 0.35, z: 2.40 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip Rail (AIM-9)', localPosition: { x: 4.80, y: 0.12, z: -1.35 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_r_out', name: 'Station 9: Right Wingtip Rail (AIM-9)', localPosition: { x: -4.80, y: 0.12, z: -1.35 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard Pylon (AIM-120)', localPosition: { x: 1.85, y: -0.15, z: -0.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_wing_r_in', name: 'Station 7: Right Inboard Pylon (AIM-120)', localPosition: { x: -1.85, y: -0.15, z: -0.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_fuselage_c', name: 'Station 5: Centerline Belly Station (Heavy Bomb)', localPosition: { x: 0.0, y: -0.55, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium', 'rocket'], maxWeight: 1200 }
  ],
  'f-22': [
    { id: 'hp_internal_gun', name: 'M61A2 Vulcan 20mm Cannon Port', localPosition: { x: -1.25, y: 0.45, z: 3.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_bay_side_l', name: 'Left Side Weapon Bay (AIM-9X)', localPosition: { x: 1.15, y: -0.10, z: 0.85 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short'], maxWeight: 200 },
    { id: 'hp_bay_side_r', name: 'Right Side Weapon Bay (AIM-9X)', localPosition: { x: -1.15, y: -0.10, z: 0.85 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_short'], maxWeight: 200 },
    { id: 'hp_fuselage_c', name: 'Main Belly Weapon Bay (AIM-120 / GBU-31)', localPosition: { x: 0.0, y: -0.50, z: 0.60 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'bomb_heavy', 'bomb_medium'], maxWeight: 2000 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Pylon (Ferry/Non-stealth)', localPosition: { x: 5.15, y: -0.15, z: -2.40 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short', 'aam_medium'], maxWeight: 600 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Pylon (Ferry/Non-stealth)', localPosition: { x: -5.15, y: -0.15, z: -2.40 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short', 'aam_medium'], maxWeight: 600 },
    { id: 'hp_wing_l_in', name: 'Left Wing Inboard Pylon (Ferry/Non-stealth)', localPosition: { x: 2.85, y: -0.22, z: -1.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Right Wing Inboard Pylon (Ferry/Non-stealth)', localPosition: { x: -2.85, y: -0.22, z: -1.10 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy'], maxWeight: 1200 }
  ],
  'f-35': [
    { id: 'hp_internal_gun', name: 'GAU-22/A 25mm Cannon Port', localPosition: { x: 0.95, y: 0.40, z: 2.60 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_fuselage_c', name: 'Main Internal Weapon Bay (JDAM / AMRAAM)', localPosition: { x: 0.0, y: -0.52, z: 0.40 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'bomb_heavy', 'bomb_medium'], maxWeight: 1800 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wing Outboard Rail (AIM-9X)', localPosition: { x: 4.95, y: -0.10, z: -1.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_r_out', name: 'Station 11: Right Wing Outboard Rail (AIM-9X)', localPosition: { x: -4.95, y: -0.10, z: -1.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Wing Inboard Pylon (AIM-120)', localPosition: { x: 2.25, y: -0.18, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1100 },
    { id: 'hp_wing_r_in', name: 'Station 9: Right Wing Inboard Pylon (AIM-120)', localPosition: { x: -2.25, y: -0.18, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1100 }
  ],
  'f-5': [
    { id: 'hp_internal_gun', name: 'Twin M39A2 20mm Cannons', localPosition: { x: 0.25, y: 0.30, z: 4.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 180 },
    { id: 'hp_wing_l_out', name: 'Left Wingtip Rail (AIM-9)', localPosition: { x: 3.95, y: 0.08, z: -1.45 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_r_out', name: 'Right Wingtip Rail (AIM-9)', localPosition: { x: -3.95, y: 0.08, z: -1.45 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 150 },
    { id: 'hp_wing_l_in', name: 'Left Inboard Underwing Pylon', localPosition: { x: 1.65, y: -0.12, z: -0.75 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 800 },
    { id: 'hp_wing_r_in', name: 'Right Inboard Underwing Pylon', localPosition: { x: -1.65, y: -0.12, z: -0.75 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 800 },
    { id: 'hp_fuselage_c', name: 'Centerline Station (Drop Tank / Bomb)', localPosition: { x: 0.0, y: -0.42, z: 0.30 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1000 }
  ],
  'b-52': [
    { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0.0, y: -1.65, z: 6.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 9000 },
    { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', localPosition: { x: 0.0, y: -1.75, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 9000 },
    { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -1.65, z: -6.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 9000 },
    { id: 'hp_wing_l_in', name: 'Left Heavy HSAB Wing Pylon', localPosition: { x: 6.20, y: -0.85, z: -1.50 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'cruise_missile'], maxWeight: 5000 },
    { id: 'hp_wing_r_in', name: 'Right Heavy HSAB Wing Pylon', localPosition: { x: -6.20, y: -0.85, z: -1.50 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'cruise_missile'], maxWeight: 5000 }
  ],
  'tu-160': [
    { id: 'hp_bay_fwd', name: 'Forward Tandem Weapon Bay', localPosition: { x: 0.0, y: -1.55, z: 5.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 12000 },
    { id: 'hp_bay_mid', name: 'Center Rotary Launcher Station', localPosition: { x: 0.0, y: -1.60, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 12000 },
    { id: 'hp_bay_aft', name: 'Aft Tandem Weapon Bay', localPosition: { x: 0.0, y: -1.55, z: -5.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 12000 }
  ],
  'b1': [
    { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0.0, y: -1.25, z: 4.80 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
    { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', localPosition: { x: 0.0, y: -1.30, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
    { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -1.25, z: -4.80 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 }
  ],
  'b2': [
    { id: 'hp_bay_fwd', name: 'Left Internal Rotary Launcher Bay', localPosition: { x: 1.80, y: -0.90, z: 0.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 10000 },
    { id: 'hp_bay_mid', name: 'Center Internal Rotary Launcher Bay', localPosition: { x: 0.0, y: -0.95, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 10000 },
    { id: 'hp_bay_aft', name: 'Right Internal Rotary Launcher Bay', localPosition: { x: -1.80, y: -0.90, z: 0.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 10000 }
  ],
  'tu-22': [
    { id: 'hp_bay_fwd', name: 'Forward Rotary Bomb Bay', localPosition: { x: 0.0, y: -1.35, z: 3.80 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 6000 },
    { id: 'hp_bay_mid', name: 'Centerline Heavy ASM Recess', localPosition: { x: 0.0, y: -1.40, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'anti_ship', 'cruise_missile'], maxWeight: 6000 },
    { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -1.35, z: -3.80 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light'], maxWeight: 6000 }
  ],
  'tu-95': [
    { id: 'hp_bay_fwd', name: 'Forward Heavy Bomb Bay', localPosition: { x: 0.0, y: -1.50, z: 4.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
    { id: 'hp_bay_mid', name: 'Centerline Bomb Bay Section', localPosition: { x: 0.0, y: -1.55, z: 0.00 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
    { id: 'hp_bay_aft', name: 'Aft Bomb Bay Section', localPosition: { x: 0.0, y: -1.50, z: -4.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 }
  ],
  'su-57': [
    { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon Port', localPosition: { x: -1.15, y: 0.40, z: 3.40 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_fuselage_c', name: 'Main Tandem Internal Weapon Bay', localPosition: { x: 0.0, y: -0.48, z: 0.50 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['aam_medium', 'bomb_heavy', 'bomb_medium'], maxWeight: 2000 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Pylon (R-73)', localPosition: { x: 5.65, y: -0.15, z: -2.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 200 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Pylon (R-73)', localPosition: { x: -5.65, y: -0.15, z: -2.60 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 200 },
    { id: 'hp_wing_l_in', name: 'Left Wing Inboard Pylon (R-77)', localPosition: { x: 2.95, y: -0.22, z: -1.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Right Wing Inboard Pylon (R-77)', localPosition: { x: -2.95, y: -0.22, z: -1.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1200 }
  ],
  'su-35': [
    { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon Port', localPosition: { x: -1.25, y: 0.45, z: 3.80 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip Rail (R-73)', localPosition: { x: 7.25, y: 0.12, z: -2.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 180 },
    { id: 'hp_wing_r_out', name: 'Station 12: Right Wingtip Rail (R-73)', localPosition: { x: -7.25, y: 0.12, z: -2.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 180 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard Pylon (R-77)', localPosition: { x: 3.15, y: -0.22, z: -1.15 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Station 10: Right Inboard Pylon (R-77)', localPosition: { x: -3.15, y: -0.22, z: -1.15 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1200 },
    { id: 'hp_fuselage_c', name: 'Station 6: Centerline Belly Station', localPosition: { x: 0.0, y: -0.62, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1500 }
  ],
  'mig-29': [
    { id: 'hp_internal_gun', name: 'GSh-30-1 30mm Cannon Port', localPosition: { x: 0.95, y: 0.40, z: 3.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wing Outboard (R-73)', localPosition: { x: 4.85, y: -0.12, z: -1.95 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_r_out', name: 'Station 6: Right Wing Outboard (R-73)', localPosition: { x: -4.85, y: -0.12, z: -1.95 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_l_in', name: 'Station 2: Left Wing Inboard (R-77)', localPosition: { x: 2.15, y: -0.18, z: -0.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_wing_r_in', name: 'Station 5: Right Wing Inboard (R-77)', localPosition: { x: -2.15, y: -0.18, z: -0.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_medium', 'rocket'], maxWeight: 1000 },
    { id: 'hp_fuselage_c', name: 'Station 4: Centerline Station', localPosition: { x: 0.0, y: -0.52, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1200 }
  ],
  'f-15': [
    { id: 'hp_internal_gun', name: 'M61A1 Vulcan 20mm Cannon', localPosition: { x: -1.15, y: 0.45, z: 3.20 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 2: Left Wing Outboard (AIM-9)', localPosition: { x: 5.65, y: -0.15, z: -1.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 180 },
    { id: 'hp_wing_r_out', name: 'Station 8: Right Wing Outboard (AIM-9)', localPosition: { x: -5.65, y: -0.15, z: -1.80 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 180 },
    { id: 'hp_wing_l_in', name: 'Station 1: Left Wing Inboard (AIM-120)', localPosition: { x: 2.65, y: -0.22, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy'], maxWeight: 1200 },
    { id: 'hp_wing_r_in', name: 'Station 7: Right Wing Inboard (AIM-120)', localPosition: { x: -2.65, y: -0.22, z: -0.90 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy'], maxWeight: 1200 },
    { id: 'hp_fuselage_c', name: 'Station 5: Centerline Station', localPosition: { x: 0.0, y: -0.58, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1500 }
  ],
  'f-18': [
    { id: 'hp_internal_gun', name: 'M61A2 Vulcan 20mm Cannon Nose', localPosition: { x: 0.0, y: 0.35, z: 4.80 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Station 1: Left Wingtip Rail (AIM-9)', localPosition: { x: 5.55, y: 0.10, z: -1.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_r_out', name: 'Station 9: Right Wingtip Rail (AIM-9)', localPosition: { x: -5.55, y: 0.10, z: -1.85 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_l_in', name: 'Station 3: Left Inboard Pylon (AIM-120)', localPosition: { x: 2.15, y: -0.15, z: -0.95 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1100 },
    { id: 'hp_wing_r_in', name: 'Station 7: Right Inboard Pylon (AIM-120)', localPosition: { x: -2.15, y: -0.15, z: -0.95 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1100 },
    { id: 'hp_fuselage_c', name: 'Station 5: Centerline Station', localPosition: { x: 0.0, y: -0.52, z: 0.20 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1300 }
  ]
};

// Generic generator for any remaining air model
function buildGenericAirHardpoints(mId, cfg, real) {
  const len = real?.length || 15.0;
  const w = real?.width || 10.0;
  const h = real?.height || 4.5;
  const isBomber = (real?.longestAxis === 'wingspan' && w > 30) || mId.includes('tu-') || mId.includes('b1') || mId.includes('b2');

  if (isBomber) {
    return [
      { id: 'hp_bay_fwd', name: 'Forward Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.15, z: len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
      { id: 'hp_bay_mid', name: 'Mid Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.16, z: 0.0 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 },
      { id: 'hp_bay_aft', name: 'Aft Internal Bomb Bay', localPosition: { x: 0.0, y: -h * 0.15, z: -len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'internal_bay', allowedCategories: ['bomb_heavy', 'bomb_medium', 'bomb_light', 'cruise_missile'], maxWeight: 8000 }
    ];
  }

  // Fighter / Attack
  return [
    { id: 'hp_internal_gun', name: 'Internal Gun Port', localPosition: { x: w * 0.08, y: h * 0.08, z: len * 0.18 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['cannon_auto'], maxWeight: 250 },
    { id: 'hp_wing_l_out', name: 'Left Wing Outboard Rail', localPosition: { x: w * 0.46, y: -h * 0.02, z: -len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_r_out', name: 'Right Wing Outboard Rail', localPosition: { x: -w * 0.46, y: -h * 0.02, z: -len * 0.12 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_short'], maxWeight: 160 },
    { id: 'hp_wing_l_in', name: 'Left Wing Inboard Pylon', localPosition: { x: w * 0.22, y: -h * 0.05, z: -len * 0.06 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1000 },
    { id: 'hp_wing_r_in', name: 'Right Wing Inboard Pylon', localPosition: { x: -w * 0.22, y: -h * 0.05, z: -len * 0.06 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['aam_medium', 'bomb_heavy', 'rocket'], maxWeight: 1000 },
    { id: 'hp_fuselage_c', name: 'Centerline Station', localPosition: { x: 0.0, y: -h * 0.12, z: len * 0.02 }, localOrientation: [0, 0, 0], mountType: 'external_pylon', allowedCategories: ['bomb_heavy', 'bomb_medium'], maxWeight: 1200 }
  ];
}

// Tanks / Armored Vehicles
function buildTankHardpoints(mId, cfg, real) {
  const len = real?.length || 9.5;
  const h = real?.height || 2.4;
  return [
    { id: 'gun_main', name: '120mm/125mm Smoothbore Main Gun Muzzle', localPosition: { x: 0.0, y: 1.45, z: len * 0.46 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['shell_ap', 'shell_he'], maxWeight: 2500 },
    { id: 'gun_coax', name: 'Coaxial Machine Gun (7.62mm)', localPosition: { x: 0.25, y: 1.45, z: len * 0.18 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['bullet_coax'], maxWeight: 80 }
  ];
}

// SAM Air Defense
function buildSamHardpoints(mId, cfg, real) {
  const len = real?.length || 12.0;
  const isS400 = mId.includes('s-400') || mId.includes('sam_long');
  if (isS400) {
    return [
      { id: 'tube_01', name: 'VLS Canister 1 (48N6E2)', localPosition: { x: 0.65, y: 4.20, z: -1.20 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_heavy'], maxWeight: 2000 },
      { id: 'tube_02', name: 'VLS Canister 2 (48N6E2)', localPosition: { x: -0.65, y: 4.20, z: -1.20 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_heavy'], maxWeight: 2000 },
      { id: 'tube_03', name: 'VLS Canister 3 (48N6E2)', localPosition: { x: 0.65, y: 4.20, z: -2.60 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_heavy'], maxWeight: 2000 },
      { id: 'tube_04', name: 'VLS Canister 4 (48N6E2)', localPosition: { x: -0.65, y: 4.20, z: -2.60 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_heavy'], maxWeight: 2000 }
    ];
  }
  // Patriot / Avenger / Pantsir
  return [
    { id: 'tube_01', name: 'Canister Tube 1 (MIM-104)', localPosition: { x: 0.60, y: 2.80, z: 0.80 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_medium'], maxWeight: 1000 },
    { id: 'tube_02', name: 'Canister Tube 2 (MIM-104)', localPosition: { x: -0.60, y: 2.80, z: 0.80 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_medium'], maxWeight: 1000 },
    { id: 'tube_03', name: 'Canister Tube 3 (MIM-104)', localPosition: { x: 0.60, y: 3.40, z: 0.80 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_medium'], maxWeight: 1000 },
    { id: 'tube_04', name: 'Canister Tube 4 (MIM-104)', localPosition: { x: -0.60, y: 3.40, z: 0.80 }, localOrientation: [-0.65, 0, 0], mountType: 'launcher_tube', allowedCategories: ['sam_medium'], maxWeight: 1000 }
  ];
}

// Ships / Surface Fleet
function buildShipHardpoints(mId, cfg, real) {
  const len = real?.length || 155.0;
  const w = real?.width || 20.0;
  return [
    { id: 'turret_main', name: '127mm/130mm Naval Gun Turret', localPosition: { x: 0.0, y: 6.5, z: len * 0.35 }, localOrientation: [0, 0, 0], mountType: 'turret', allowedCategories: ['shell_he'], maxWeight: 15000 },
    { id: 'vls_bow_01', name: 'Mk 41 / 3S14 Forward VLS Array Port', localPosition: { x: 2.8, y: 5.8, z: len * 0.22 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'vls_cell', allowedCategories: ['cruise_missile', 'sam_heavy', 'anti_ship'], maxWeight: 2000 },
    { id: 'vls_bow_02', name: 'Mk 41 / 3S14 Forward VLS Array Starboard', localPosition: { x: -2.8, y: 5.8, z: len * 0.22 }, localOrientation: [-Math.PI * 0.5, 0, 0], mountType: 'vls_cell', allowedCategories: ['cruise_missile', 'sam_heavy', 'anti_ship'], maxWeight: 2000 },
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
hardpointsData.models['fighter'] = hardpointsData.models['f-16'];
hardpointsData.models['bomber'] = hardpointsData.models['b-52'];
hardpointsData.models['tank'] = hardpointsData.models['m1a2_abrams'] || hardpointsData.models['leopard_2a7v'];
hardpointsData.models['sam_long'] = hardpointsData.models['s-400'];
hardpointsData.models['sam_medium'] = hardpointsData.models['patriot'];
hardpointsData.models['ship'] = hardpointsData.models['arleigh_burke_destroyer'] || hardpointsData.models['destroyer'];

fs.writeFileSync('data/hardpoints.json', JSON.stringify(hardpointsData, null, 2), 'utf8');
console.log('✓ Successfully generated data/hardpoints.json for', Object.keys(hardpointsData.models).length, 'models.');
