import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');

const unitsPath = path.join(root, 'data', 'units.json');
const data = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));

const units = data.units;

// 1. Fighter
units.fighter.maxPayloadWeight = 4500;
units.fighter.loadoutSlots = [
  {
    slot: 1,
    name: "Internal Cannon",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["fighter_cannon_20mm"],
    defaultWeaponId: "fighter_cannon_20mm"
  },
  {
    slot: 2,
    name: "Wingtip Pylons (IR Dogfight)",
    mountType: "external pylon",
    allowedCategories: ["air-to-air missile"],
    allowedWeapons: ["aam_short_heat"],
    defaultWeaponId: "aam_short_heat"
  },
  {
    slot: 3,
    name: "Inboard Wing Pylons (Radar BVR)",
    mountType: "external pylon",
    allowedCategories: ["air-to-air missile"],
    allowedWeapons: ["aam_med_radar"],
    defaultWeaponId: "aam_med_radar"
  },
  {
    slot: 4,
    name: "Fuselage Station A (Rockets / Guided)",
    mountType: "external pylon",
    allowedCategories: ["rocket", "guided bomb"],
    allowedWeapons: ["rocket_pod_unguided", "bomb_guided_gbu"],
    defaultWeaponId: "rocket_pod_unguided"
  },
  {
    slot: 5,
    name: "Fuselage Station B (500lb / Guided)",
    mountType: "external pylon",
    allowedCategories: ["free-fall bomb", "guided bomb"],
    allowedWeapons: ["bomb_500lb", "bomb_guided_gbu"],
    defaultWeaponId: "bomb_500lb"
  },
  {
    slot: 6,
    name: "Centerline Heavy Pylon (2000lb)",
    mountType: "external pylon",
    allowedCategories: ["free-fall bomb"],
    allowedWeapons: ["bomb_2000lb"],
    defaultWeaponId: "bomb_2000lb"
  }
];

// 2. Tank
units.tank.maxPayloadWeight = 6000;
units.tank.loadoutSlots = [
  {
    slot: 1,
    name: "Main Gun (Armor Piercing AP)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["tank_cannon_75mm_ap", "tank_cannon_120mm_ap"],
    defaultWeaponId: "tank_cannon_75mm_ap"
  },
  {
    slot: 2,
    name: "Main Gun (HEAT / Shaped Charge)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["tank_cannon_75mm_he", "tank_cannon_120mm_heat"],
    defaultWeaponId: "tank_cannon_75mm_he"
  },
  {
    slot: 3,
    name: "Main Gun (HE / Smoke)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["tank_cannon_75mm_smoke", "tank_cannon_120mm_he"],
    defaultWeaponId: "tank_cannon_75mm_smoke"
  },
  {
    slot: 4,
    name: "Coaxial Machine Gun",
    mountType: "turret",
    allowedCategories: ["MG"],
    allowedWeapons: ["tank_coax_mg"],
    defaultWeaponId: "tank_coax_mg"
  }
];

// 3. Ship
units.ship.maxPayloadWeight = 45000;
units.ship.loadoutSlots = [
  {
    slot: 1,
    name: "Main Naval Battery (HE Shell)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["naval_battery_128mm_he"],
    defaultWeaponId: "naval_battery_128mm_he"
  },
  {
    slot: 2,
    name: "Main Naval Battery (AP Shell)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["naval_battery_128mm_ap"],
    defaultWeaponId: "naval_battery_128mm_ap"
  },
  {
    slot: 3,
    name: "Main Naval Battery (SAP Shell)",
    mountType: "turret",
    allowedCategories: ["cannon"],
    allowedWeapons: ["naval_battery_128mm_sap"],
    defaultWeaponId: "naval_battery_128mm_sap"
  },
  {
    slot: 4,
    name: "Close-In Weapon System / Anti-Air",
    mountType: "turret",
    allowedCategories: ["cannon", "CIWS"],
    allowedWeapons: ["ship_aa_cannon_40mm", "ship_ciws_phalanx"],
    defaultWeaponId: "ship_aa_cannon_40mm"
  },
  {
    slot: 5,
    name: "VLS Land-Attack Cruise Missile (Tomahawk)",
    mountType: "VLS",
    allowedCategories: ["land-attack cruise missile"],
    allowedWeapons: ["ship_cruise_missile"],
    defaultWeaponId: "ship_cruise_missile"
  },
  {
    slot: 6,
    name: "Anti-Ship Cruise Missile (Harpoon)",
    mountType: "external pylon",
    allowedCategories: ["anti-ship missile"],
    allowedWeapons: ["ship_heavy_asm", "ship_asm_missile"],
    defaultWeaponId: "ship_heavy_asm"
  }
];

// 4. SAM Long (S-400)
units.sam_long.maxPayloadWeight = 8000;
units.sam_long.loadoutSlots = [
  {
    slot: 1,
    name: "Long-Range SAM Canister (48N6E)",
    mountType: "turret",
    allowedCategories: ["SAM"],
    allowedWeapons: ["sam_missile_long"],
    defaultWeaponId: "sam_missile_long"
  }
];

// 5. SAM Medium (Patriot)
units.sam_medium.maxPayloadWeight = 4000;
units.sam_medium.loadoutSlots = [
  {
    slot: 1,
    name: "Medium-Range SAM Canister (PAC-3)",
    mountType: "turret",
    allowedCategories: ["SAM"],
    allowedWeapons: ["sam_missile_med"],
    defaultWeaponId: "sam_missile_med"
  }
];

// 6. Strategic Bomber
units.bomber = {
  id: "bomber",
  name: "Strategic Bomber",
  domain: "air",
  hp: 350,
  speed: 18,
  minSpeed: 9,
  turnRate: 1.4,
  acceleration: 8,
  deceleration: 5,
  turnAcceleration: 3.0,
  turnDeceleration: 4.5,
  bankingFactor: 0.40,
  rollDamping: 5,
  pitchDamping: 4,
  diveAccelFactor: 10,
  climbDecelFactor: 12,
  stallBuffetFrequency: 24,
  stallBuffetAmplitude: 0.035,
  turnSlowdownFactor: 0.4,
  arrivalRadius: 6.0,
  attackDamage: 240,
  attackRange: 45,
  attackCooldown: 4,
  projectileSpeed: 35,
  projectileType: "bomb",
  armor: 25,
  damageVariance: 0.15,
  damageMultipliers: {
    fighter: 0.8,
    tank: 1.5,
    ship: 1.4,
    air: 0.5,
    land: 1.5,
    sea: 1.4
  },
  maxPayloadWeight: 16000,
  hardpoints: [
    {
      id: "hp_bay_fwd",
      name: "Forward Internal Bomb Bay",
      type: "bay",
      offset: { x: 0, y: -0.3, z: 0.8 },
      rotation: [0, 0, 0]
    },
    {
      id: "hp_bay_mid",
      name: "Mid Internal Bomb Bay",
      type: "bay",
      offset: { x: 0, y: -0.3, z: 0.0 },
      rotation: [0, 0, 0]
    },
    {
      id: "hp_bay_aft",
      name: "Aft Internal Bomb Bay",
      type: "bay",
      offset: { x: 0, y: -0.3, z: -0.8 },
      rotation: [0, 0, 0]
    }
  ],
  loadoutSlots: [
    {
      slot: 1,
      name: "Forward Bay (Heavy Free-Fall Bomb)",
      mountType: "internal bay",
      allowedCategories: ["free-fall bomb"],
      allowedWeapons: ["bomber_heavy_bomb_freefall"],
      defaultWeaponId: "bomber_heavy_bomb_freefall"
    },
    {
      slot: 2,
      name: "Mid Bay (Heavy Guided Bomb)",
      mountType: "internal bay",
      allowedCategories: ["guided bomb"],
      allowedWeapons: ["bomber_guided_heavy_bomb"],
      defaultWeaponId: "bomber_guided_heavy_bomb"
    },
    {
      slot: 3,
      name: "Aft Bay (Cluster Munition)",
      mountType: "internal bay",
      allowedCategories: ["guided bomb", "free-fall bomb"],
      allowedWeapons: ["bomber_cluster_bomb"],
      defaultWeaponId: "bomber_cluster_bomb"
    }
  ],
  loadout: [
    {
      slot: 1,
      weaponId: "bomber_heavy_bomb_freefall",
      hardpointIds: ["hp_bay_fwd"],
      ammo: 4
    },
    {
      slot: 2,
      weaponId: "bomber_guided_heavy_bomb",
      hardpointIds: ["hp_bay_mid"],
      ammo: 4
    },
    {
      slot: 3,
      weaponId: "bomber_cluster_bomb",
      hardpointIds: ["hp_bay_aft"],
      ammo: 6
    }
  ],
  modelScale: 0.35,
  modelRotation: [0, -1.570796, 0],
  modelOffset: [0, 0, 0],
  cameraConfig: {
    fighterScreenWidthRatio: 0.70,
    fighterScreenAnchorY: 0.64,
    wingspan: 6.2,
    chaseDistance: 22.0,
    chaseHeight: 3.5,
    pitchOffset: 0.0,
    minDistance: 12.0,
    maxDistance: 45.0,
    normalFov: 50,
    sightFov: 28,
    fovTransitionSpeed: 6,
    cameraSmoothing: 10,
    speedLagFactor: 1.5,
    speedFovBoost: 10,
    screenAnchorY: 0.64,
    centerOffsetY: 0.0,
    sightOffset: { x: 0, y: 2.0, z: 4 }
  },
  directControlConfig: {
    stallSpeed: 11,
    minSpeed: 9,
    cruiseSpeed: 24,
    maxSpeed: 36,
    wepSpeed: 40,
    acceleration: 7,
    deceleration: 4.5,
    diveAccelFactor: 10,
    climbDecelFactor: 12,
    stallBuffetFrequency: 24,
    stallBuffetAmplitude: 0.035,
    maxPitchRate: 1.1,
    maxRollRate: 1.6,
    maxYawRate: 0.8,
    mouseAimSensitivity: 1.0
  }
};

fs.writeFileSync(unitsPath, JSON.stringify(data, null, 2), 'utf8');

// Also sync public/data/units.json
const pubUnitsPath = path.join(root, 'public', 'data', 'units.json');
fs.writeFileSync(pubUnitsPath, JSON.stringify(data, null, 2), 'utf8');

console.log('[OK] Updated data/units.json and public/data/units.json successfully.');
