/**
 * Iron Horizon - Engine and Exhaust Nozzle Specification Generator
 * 
 * Generates data/engines.json covering all catalog vehicles with accurate:
 * - nozzleCount, nozzle positions, radius, direction [dx, dy, dz]
 * - hasAfterburner boolean
 * - nozzleShape ('circular', 'rectangular', 'slot')
 * - exhaustEffect ('afterburner', 'smoke_shimmer', 'heat_shimmer_only', 'diesel_exhaust')
 * - flameLength in meters
 */

import fs from 'fs';

const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;
const realCatalog = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf8')).models;

const enginesData = {
  metadata: {
    generatedAt: new Date().toISOString(),
    schemaVersion: "1.0.0",
    description: "Physical engine and exhaust nozzle specifications per model (nozzleCount, nozzle positions, radius, direction, hasAfterburner, nozzleShape, exhaustEffect)",
    nozzleShapes: ["circular", "rectangular", "slot"],
    exhaustEffects: ["afterburner", "smoke_shimmer", "heat_shimmer_only", "diesel_exhaust"]
  },
  models: {}
};

// Hand-crafted verified real-world engine configurations
const specializedAircraft = {
  // F-35 Lightning II: 1 Pratt & Whitney F135 engine with afterburner (circular)
  'f-35': {
    name: 'Pratt & Whitney F135-PW-100/600',
    nozzleCount: 1,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.8,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_c', name: 'Main Vectoring Nozzle', position: { x: 0.0, y: 0.15, z: -7.45 }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F-16 Fighting Falcon: 1 General Electric F110 / P&W F100 with afterburner (circular)
  'f-16': {
    name: 'General Electric F110-GE-129 Turbofan',
    nozzleCount: 1,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.5,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_c', name: 'Main Centerline Exhaust Nozzle', position: { x: 0.0, y: 0.05, z: -7.10 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F-22 Raptor: 2 Pratt & Whitney F119-PW-100 with 2D thrust-vectoring rectangular stealth nozzles
  'f-22': {
    name: '2x Pratt & Whitney F119-PW-100 2D Vectoring Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'rectangular',
    exhaustEffect: 'afterburner',
    flameLength: 5.2,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left 2D Stealth Vectoring Nozzle', position: { x: 1.15, y: 0.08, z: -8.85 }, radius: 0.44, width: 0.88, height: 0.46, direction: [0, 0, -1], shape: 'rectangular' },
      { id: 'nozzle_r', name: 'Right 2D Stealth Vectoring Nozzle', position: { x: -1.15, y: 0.08, z: -8.85 }, radius: 0.44, width: 0.88, height: 0.46, direction: [0, 0, -1], shape: 'rectangular' }
    ]
  },

  // Su-57 Felon: 2 Saturn AL-41F1 / Izdeliye 30 with 3D TVC afterburners
  'su-57': {
    name: '2x NPO Saturn AL-41F1 / Izdeliye 30 3D TVC Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.5,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left 3D TVC Nozzle', position: { x: 1.35, y: -0.05, z: -9.45 }, radius: 0.46, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right 3D TVC Nozzle', position: { x: -1.35, y: -0.05, z: -9.45 }, radius: 0.46, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // Su-35 Flanker-E: 2 Saturn AL-41F1S with 3D TVC afterburners
  'su-35': {
    name: '2x Saturn AL-41F1S Thrust-Vectoring Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.4,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left TVC Engine Nozzle', position: { x: 1.25, y: -0.02, z: -10.40 }, radius: 0.46, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right TVC Engine Nozzle', position: { x: -1.25, y: -0.02, z: -10.40 }, radius: 0.46, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // Su-27 Flanker: 2 Saturn AL-31F with afterburner
  'su-27': {
    name: '2x Saturn AL-31F Afterburning Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.3,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 1.25, y: -0.02, z: -10.35 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -1.25, y: -0.02, z: -10.35 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F-15 Eagle: 2 Pratt & Whitney F100 with afterburner
  'f-15': {
    name: '2x Pratt & Whitney F100-PW-229 Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.0,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 1.10, y: 0.05, z: -8.95 }, radius: 0.44, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -1.10, y: 0.05, z: -8.95 }, radius: 0.44, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F/A-18 Hornet: 2 General Electric F404 with afterburner
  'f-18': {
    name: '2x General Electric F404-GE-402 Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.6,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 0.72, y: 0.02, z: -7.90 }, radius: 0.40, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -0.72, y: 0.02, z: -7.90 }, radius: 0.40, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F-4 Phantom II: 2 General Electric J79 with afterburner
  'f-4': {
    name: '2x General Electric J79-GE-17 Turbojets',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.8,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 0.85, y: -0.15, z: -8.60 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -0.85, y: -0.15, z: -8.60 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // F-5 Tiger II: 2 General Electric J85 with afterburner
  'f-5': {
    name: '2x General Electric J85-GE-21 Turbojets',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 3.8,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 0.52, y: 0.02, z: -6.75 }, radius: 0.32, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -0.52, y: 0.02, z: -6.75 }, radius: 0.32, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // MiG-29 Fulcrum: 2 Klimov RD-33 with afterburner
  'mig-29': {
    name: '2x Klimov RD-33 Afterburning Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.8,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 1.05, y: 0.0, z: -7.95 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -1.05, y: 0.0, z: -7.95 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // MiG-23 Flogger: 1 Khachaturov R-35 with afterburner
  'mig-23': {
    name: 'Khachaturov R-35-300 Afterburning Turbojet',
    nozzleCount: 1,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.6,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_c', name: 'Centerline Nozzle', position: { x: 0.0, y: 0.08, z: -7.80 }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // MiG-21 Fishbed: 1 Tumansky R-25 with afterburner
  'mig-21': {
    name: 'Tumansky R-25-300 Afterburning Turbojet',
    nozzleCount: 1,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.2,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_c', name: 'Centerline Nozzle', position: { x: 0.0, y: 0.05, z: -6.90 }, radius: 0.42, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // A-10 Thunderbolt II: 2 General Electric TF34 nacelles (NO afterburner, smoke & shimmer)
  'a-10': {
    name: '2x General Electric TF34-GE-100A High-Bypass Turbofans',
    nozzleCount: 2,
    hasAfterburner: false,
    nozzleShape: 'circular',
    exhaustEffect: 'smoke_shimmer',
    flameLength: 0.0,
    afterburnerThreshold: 1.0,
    nozzles: [
      { id: 'nozzle_nacelle_l', name: 'Left Nacelle Exhaust', position: { x: 1.85, y: 1.15, z: -3.40 }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_nacelle_r', name: 'Right Nacelle Exhaust', position: { x: -1.85, y: 1.15, z: -3.40 }, radius: 0.48, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // B-2 Spirit: 4 GE F118 buried engines, 2 upper-surface slot exhausts (NO afterburner, subtle heat shimmer only)
  'b-2': {
    name: '4x General Electric F118-GE-100 Non-Afterburning Turbofans (Buried Stealth Installation)',
    nozzleCount: 2,
    hasAfterburner: false,
    nozzleShape: 'slot',
    exhaustEffect: 'heat_shimmer_only',
    flameLength: 0.0,
    afterburnerThreshold: 1.0,
    nozzles: [
      { id: 'slot_exhaust_l', name: 'Left Upper-Surface Stealth Exhaust Slot', position: { x: 3.65, y: 0.72, z: -4.10 }, radius: 0.35, width: 1.60, height: 0.20, direction: [0, 0, -1], shape: 'slot' },
      { id: 'slot_exhaust_r', name: 'Right Upper-Surface Stealth Exhaust Slot', position: { x: -3.65, y: 0.72, z: -4.10 }, radius: 0.35, width: 1.60, height: 0.20, direction: [0, 0, -1], shape: 'slot' }
    ]
  },
  'b2': {
    name: '4x General Electric F118-GE-100 Non-Afterburning Turbofans (Buried Stealth Installation)',
    nozzleCount: 2,
    hasAfterburner: false,
    nozzleShape: 'slot',
    exhaustEffect: 'heat_shimmer_only',
    flameLength: 0.0,
    afterburnerThreshold: 1.0,
    nozzles: [
      { id: 'slot_exhaust_l', name: 'Left Upper-Surface Stealth Exhaust Slot', position: { x: 3.65, y: 0.72, z: -4.10 }, radius: 0.35, width: 1.60, height: 0.20, direction: [0, 0, -1], shape: 'slot' },
      { id: 'slot_exhaust_r', name: 'Right Upper-Surface Stealth Exhaust Slot', position: { x: -3.65, y: 0.72, z: -4.10 }, radius: 0.35, width: 1.60, height: 0.20, direction: [0, 0, -1], shape: 'slot' }
    ]
  },

  // B-52 Stratofortress: 8 Pratt & Whitney TF33 in 4 twin pods (NO afterburner, thin smoke and shimmer)
  'b-52': {
    name: '8x Pratt & Whitney TF33-P-3 Turbofans in 4 Twin Underwing Pods',
    nozzleCount: 8,
    hasAfterburner: false,
    nozzleShape: 'circular',
    exhaustEffect: 'smoke_shimmer',
    flameLength: 0.0,
    afterburnerThreshold: 1.0,
    nozzles: [
      { id: 'nozzle_pod1_l1', name: 'Inboard Left Pod (Inner)', position: { x: 10.15, y: -2.25, z: -1.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod1_l2', name: 'Inboard Left Pod (Outer)', position: { x: 10.95, y: -2.25, z: -1.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod2_l3', name: 'Outboard Left Pod (Inner)', position: { x: 17.85, y: -1.85, z: -4.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod2_l4', name: 'Outboard Left Pod (Outer)', position: { x: 18.65, y: -1.85, z: -4.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod3_r1', name: 'Inboard Right Pod (Inner)', position: { x: -10.15, y: -2.25, z: -1.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod3_r2', name: 'Inboard Right Pod (Outer)', position: { x: -10.95, y: -2.25, z: -1.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod4_r3', name: 'Outboard Right Pod (Inner)', position: { x: -17.85, y: -1.85, z: -4.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_pod4_r4', name: 'Outboard Right Pod (Outer)', position: { x: -18.65, y: -1.85, z: -4.40 }, radius: 0.38, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // B-1B Lancer: 4 General Electric F101 afterburning turbofans in 2 twin nacelles
  'b1': {
    name: '4x General Electric F101-GE-102 Afterburning Turbofans',
    nozzleCount: 4,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.6,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l1', name: 'Left Nacelle Inner', position: { x: 2.15, y: -0.65, z: -7.50 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_l2', name: 'Left Nacelle Outer', position: { x: 3.05, y: -0.65, z: -7.50 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r1', name: 'Right Nacelle Inner', position: { x: -2.15, y: -0.65, z: -7.50 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r2', name: 'Right Nacelle Outer', position: { x: -3.05, y: -0.65, z: -7.50 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // Tu-160 Blackjack: 4 Kuznetsov NK-32 afterburning turbofans in 2 twin nacelles
  'tu-160': {
    name: '4x Kuznetsov NK-32 Afterburning Turbofans',
    nozzleCount: 4,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 6.2,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l1', name: 'Left Nacelle Inner', position: { x: 2.45, y: -0.80, z: -10.80 }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_l2', name: 'Left Nacelle Outer', position: { x: 3.55, y: -0.80, z: -10.80 }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r1', name: 'Right Nacelle Inner', position: { x: -2.45, y: -0.80, z: -10.80 }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r2', name: 'Right Nacelle Outer', position: { x: -3.55, y: -0.80, z: -10.80 }, radius: 0.52, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // Tu-22M Backfire: 2 Kuznetsov NK-25 afterburning turbofans
  'tu-22': {
    name: '2x Kuznetsov NK-25 Afterburning Turbofans',
    nozzleCount: 2,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 5.8,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_l', name: 'Left Engine Nozzle', position: { x: 1.15, y: 0.65, z: -13.20 }, radius: 0.50, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_r', name: 'Right Engine Nozzle', position: { x: -1.15, y: 0.65, z: -13.20 }, radius: 0.50, direction: [0, 0, -1], shape: 'circular' }
    ]
  },

  // Tu-95 Bear: 4 Kuznetsov NK-12 turboprops (NO afterburner)
  'tu-95': {
    name: '4x Kuznetsov NK-12MV Turboprops with Contra-Rotating Propellers',
    nozzleCount: 4,
    hasAfterburner: false,
    nozzleShape: 'circular',
    exhaustEffect: 'smoke_shimmer',
    flameLength: 0.0,
    afterburnerThreshold: 1.0,
    nozzles: [
      { id: 'nozzle_nacelle_l1', name: 'Inboard Left Nacelle Exhaust', position: { x: 7.20, y: 0.40, z: -3.10 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_nacelle_l2', name: 'Outboard Left Nacelle Exhaust', position: { x: 13.80, y: 0.60, z: -6.40 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_nacelle_r1', name: 'Inboard Right Nacelle Exhaust', position: { x: -7.20, y: 0.40, z: -3.10 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' },
      { id: 'nozzle_nacelle_r2', name: 'Outboard Right Nacelle Exhaust', position: { x: -13.80, y: 0.60, z: -6.40 }, radius: 0.35, direction: [0, 0, -1], shape: 'circular' }
    ]
  }
};

// Generic engine builder for ground tanks, warships, SAMs, and any unlisted units
function buildGenericVehicleEngines(mId, cfg, real) {
  const len = real?.length || 10.0;
  const w = real?.width || 3.5;
  const h = real?.height || 2.8;

  if (cfg.force === 'land' || cfg.category === 'tank') {
    return {
      name: `${cfg.name || mId} Main Diesel/Gas Turbine Powerplant`,
      nozzleCount: 1,
      hasAfterburner: false,
      nozzleShape: 'circular',
      exhaustEffect: 'diesel_exhaust',
      flameLength: 0.0,
      afterburnerThreshold: 1.0,
      nozzles: [
        { id: 'exhaust_main', name: 'Rear Hull Exhaust Louver', position: { x: 0.0, y: h * 0.45, z: -len * 0.48 }, radius: 0.28, direction: [0, 0, -1], shape: 'circular' }
      ]
    };
  }

  if (cfg.force === 'air_defense' || cfg.category === 'sam') {
    return {
      name: `${cfg.name || mId} Heavy Chassis Diesel Engine`,
      nozzleCount: 1,
      hasAfterburner: false,
      nozzleShape: 'circular',
      exhaustEffect: 'diesel_exhaust',
      flameLength: 0.0,
      afterburnerThreshold: 1.0,
      nozzles: [
        { id: 'exhaust_chassis', name: 'Side Chassis Exhaust Pipe', position: { x: w * 0.42, y: h * 0.28, z: -len * 0.25 }, radius: 0.18, direction: [1, 0, 0], shape: 'circular' }
      ]
    };
  }

  if (cfg.force === 'sea' || cfg.category === 'ship' || cfg.category === 'cruiser' || cfg.category === 'destroyer' || cfg.category === 'frigate' || cfg.category === 'corvette' || cfg.category === 'carrier') {
    return {
      name: `${cfg.name || mId} Marine Propulsion Gas Turbines / Nuclear Boilers`,
      nozzleCount: 2,
      hasAfterburner: false,
      nozzleShape: 'circular',
      exhaustEffect: 'smoke_shimmer',
      flameLength: 0.0,
      afterburnerThreshold: 1.0,
      nozzles: [
        { id: 'funnel_fwd', name: 'Forward Funnel Stack', position: { x: 0.0, y: h * 0.95, z: len * 0.08 }, radius: 1.2, direction: [0, 1, 0], shape: 'circular' },
        { id: 'funnel_aft', name: 'Aft Funnel Stack', position: { x: 0.0, y: h * 0.92, z: -len * 0.12 }, radius: 1.2, direction: [0, 1, 0], shape: 'circular' }
      ]
    };
  }

  // Fallback air
  return {
    name: `${cfg.name || mId} Standard Aircraft Powerplant`,
    nozzleCount: 1,
    hasAfterburner: true,
    nozzleShape: 'circular',
    exhaustEffect: 'afterburner',
    flameLength: 4.5,
    afterburnerThreshold: 0.85,
    nozzles: [
      { id: 'nozzle_c', name: 'Centerline Nozzle', position: { x: 0.0, y: 0.0, z: -len * 0.48 }, radius: 0.45, direction: [0, 0, -1], shape: 'circular' }
    ]
  };
}

// Build entries for every model in models.json
for (const [mId, cfg] of Object.entries(modelsCatalog)) {
  const real = realCatalog[mId];
  let engineSpec = null;

  if (specializedAircraft[mId]) {
    engineSpec = specializedAircraft[mId];
  } else {
    engineSpec = buildGenericVehicleEngines(mId, cfg, real);
  }

  enginesData.models[mId] = {
    modelId: mId,
    name: engineSpec.name,
    force: cfg.force,
    category: cfg.category,
    nozzleCount: engineSpec.nozzleCount,
    hasAfterburner: engineSpec.hasAfterburner,
    nozzleShape: engineSpec.nozzleShape,
    exhaustEffect: engineSpec.exhaustEffect,
    flameLength: engineSpec.flameLength || (engineSpec.hasAfterburner ? 4.5 : 0.0),
    afterburnerThreshold: engineSpec.afterburnerThreshold !== undefined ? engineSpec.afterburnerThreshold : 0.85,
    nozzles: engineSpec.nozzles
  };
}

// Default fallback aliases: fighter, bomber, tank, sam_long, sam_medium, ship, b-2, f35, b-1b, tu-22m
if (enginesData.models['b2']) {
  enginesData.models['b-2'] = { ...enginesData.models['b2'], modelId: 'b-2' };
}
if (enginesData.models['b1']) {
  enginesData.models['b-1b'] = { ...enginesData.models['b1'], modelId: 'b-1b' };
  enginesData.models['b1b'] = { ...enginesData.models['b1'], modelId: 'b1b' };
}
if (enginesData.models['tu-22']) {
  enginesData.models['tu-22m'] = { ...enginesData.models['tu-22'], modelId: 'tu-22m' };
  enginesData.models['tu22m'] = { ...enginesData.models['tu-22'], modelId: 'tu22m' };
}
if (enginesData.models['f-35']) {
  enginesData.models['f35'] = { ...enginesData.models['f-35'], modelId: 'f35' };
}
enginesData.models['fighter'] = { ...enginesData.models['f-16'], modelId: 'fighter' };
enginesData.models['bomber'] = { ...enginesData.models['b-52'], modelId: 'bomber' };
if (enginesData.models['m1a2_abrams']) {
  enginesData.models['tank'] = { ...enginesData.models['m1a2_abrams'], modelId: 'tank' };
}
if (enginesData.models['s-400']) {
  enginesData.models['sam_long'] = { ...enginesData.models['s-400'], modelId: 'sam_long' };
}
if (enginesData.models['patriot']) {
  enginesData.models['sam_medium'] = { ...enginesData.models['patriot'], modelId: 'sam_medium' };
}
if (enginesData.models['kirov-class_cruiser'] || enginesData.models['arleigh_burke_destroyer']) {
  enginesData.models['ship'] = { ...(enginesData.models['kirov-class_cruiser'] || enginesData.models['arleigh_burke_destroyer']), modelId: 'ship' };
}

fs.writeFileSync('data/engines.json', JSON.stringify(enginesData, null, 2), 'utf8');
console.log('✓ Successfully generated data/engines.json for', Object.keys(enginesData.models).length, 'models.');
