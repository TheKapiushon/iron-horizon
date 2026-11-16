/**
 * build_roster_units.js
 * Generates and merges unit specifications for all 35 roster units across USA and Russia
 * directly into data/units.json based on their class templates and model data.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const unitsPath = path.join(rootDir, 'data/units.json');
const modelsPath = path.join(rootDir, 'data/models.json');
const factionsPath = path.join(rootDir, 'data/factions.json');

const unitsData = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));
const modelsData = JSON.parse(fs.readFileSync(modelsPath, 'utf8'));
const factionsData = JSON.parse(fs.readFileSync(factionsPath, 'utf8'));

const baseFighter = unitsData.units.fighter;
const baseBomber = unitsData.units.bomber;
const baseTank = unitsData.units.tank;
const baseShip = unitsData.units.ship;
const baseSamLong = unitsData.units.sam_long;
const baseSamMed = unitsData.units.sam_medium;

// Specific variant configurations
const variantOverrides = {
  // USA Fighters
  'f-22': {
    name: 'F-22 Raptor',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 215,
    speed: 32,
    maxSpeed: 52,
    turnRate: 1.55,
    armor: 15,
    sensorRange: 240,
    stealth: true,
    abilities: ['stealth_mode', 'afterburner', 'flares']
  },
  'f-35': {
    name: 'F-35 Lightning II',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 205,
    speed: 28,
    maxSpeed: 44,
    turnRate: 1.45,
    armor: 16,
    sensorRange: 280,
    stealth: true,
    abilities: ['sensor_fusion', 'afterburner', 'flares']
  },
  'f-15': {
    name: 'F-15 Eagle',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 225,
    speed: 34,
    maxSpeed: 54,
    turnRate: 1.48,
    armor: 18,
    sensorRange: 220,
    abilities: ['afterburner', 'flares']
  },
  'f-16': {
    name: 'F-16 Fighting Falcon',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 195,
    speed: 30,
    maxSpeed: 48,
    turnRate: 1.62,
    armor: 14,
    sensorRange: 190,
    abilities: ['afterburner', 'flares']
  },
  'f-18': {
    name: 'F/A-18 Hornet',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 215,
    speed: 29,
    maxSpeed: 46,
    turnRate: 1.50,
    armor: 17,
    sensorRange: 200,
    abilities: ['afterburner', 'flares']
  },
  'f-4': {
    name: 'F-4 Phantom II',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 230,
    speed: 31,
    maxSpeed: 48,
    turnRate: 1.25,
    armor: 20,
    sensorRange: 150,
    abilities: ['afterburner', 'flares']
  },
  'f-5': {
    name: 'F-5 Tiger II',
    faction: 'usa',
    baseClass: 'fighter',
    hp: 175,
    speed: 27,
    maxSpeed: 42,
    turnRate: 1.55,
    armor: 12,
    sensorRange: 130,
    abilities: ['flares']
  },

  // USA Bombers
  'b-52': {
    name: 'B-52H Stratofortress',
    faction: 'usa',
    baseClass: 'bomber',
    hp: 520,
    speed: 17,
    turnRate: 0.70,
    armor: 32,
    sensorRange: 160,
    maxPayloadWeight: 24000,
    abilities: ['flares']
  },
  'b1': {
    name: 'B-1B Lancer',
    faction: 'usa',
    baseClass: 'bomber',
    hp: 470,
    speed: 22,
    turnRate: 0.82,
    armor: 24,
    sensorRange: 180,
    maxPayloadWeight: 18000,
    abilities: ['flares']
  },
  'b2': {
    name: 'B-2 Spirit',
    faction: 'usa',
    baseClass: 'bomber',
    hp: 440,
    speed: 18,
    turnRate: 0.72,
    armor: 22,
    sensorRange: 210,
    stealth: true,
    maxPayloadWeight: 16000,
    abilities: ['stealth_mode', 'flares']
  },

  // USA SAM
  'patriot': {
    name: 'MIM-104 Patriot M901',
    faction: 'usa',
    baseClass: 'sam_medium',
    hp: 290,
    speed: 8.5,
    armor: 26,
    sensorRange: 220,
    attackRange: 110,
    abilities: ['radar_silent', 'relocation_convoy']
  },

  // USA Tanks
  't29_heavy_tank': {
    name: 'T29 Heavy Tank',
    faction: 'usa',
    baseClass: 'tank',
    hp: 390,
    speed: 8.5,
    armor: 78,
    attackDamage: 235,
    attackRange: 85,
    sensorRange: 140,
    abilities: ['smoke_screen']
  },
  'chieftain_mk-5': {
    name: 'Chieftain Mk 5 (NATO)',
    faction: 'usa',
    baseClass: 'tank',
    hp: 370,
    speed: 9.2,
    armor: 85,
    attackDamage: 270,
    attackRange: 95,
    sensorRange: 155,
    abilities: ['smoke_screen', 'active_protection']
  },
  'is-7_heavy_tank': {
    name: 'IS-7 Evaluator (Captured)',
    faction: 'usa',
    baseClass: 'tank',
    hp: 420,
    speed: 9.8,
    armor: 95,
    attackDamage: 310,
    attackRange: 80,
    sensorRange: 135,
    abilities: ['smoke_screen']
  },

  // USA Ships
  'makin-island': {
    name: 'USS Makin Island Escort',
    faction: 'usa',
    baseClass: 'ship',
    hp: 820,
    speed: 8.5,
    armor: 60,
    attackDamage: 140,
    sensorRange: 190,
    abilities: ['decoys', 'ciws_auto']
  },
  'brandenburg_class_frigate': {
    name: 'Brandenburg Frigate (NATO)',
    faction: 'usa',
    baseClass: 'ship',
    hp: 760,
    speed: 9.0,
    armor: 55,
    attackDamage: 160,
    sensorRange: 210,
    abilities: ['decoys', 'ciws_auto']
  },
  'roose-type-054a_class_frigate': {
    name: 'Type 054A Evaluator',
    faction: 'usa',
    baseClass: 'ship',
    hp: 740,
    speed: 9.2,
    armor: 52,
    attackDamage: 155,
    sensorRange: 200,
    abilities: ['decoys', 'ciws_auto']
  },
  'uss_nimitz_cvn-68_aircraft_carrier': {
    name: 'USS Nimitz (CVN-68)',
    faction: 'usa',
    baseClass: 'ship',
    hp: 1900,
    speed: 7.8,
    armor: 90,
    attackDamage: 80,
    sensorRange: 360,
    abilities: ['resupply_aura', 'ciws_auto']
  },

  // Russia Fighters
  'su-57': {
    name: 'Su-57 Felon',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 215,
    speed: 33,
    maxSpeed: 53,
    turnRate: 1.58,
    armor: 16,
    sensorRange: 250,
    stealth: true,
    abilities: ['stealth_mode', 'afterburner', 'flares']
  },
  'su-35': {
    name: 'Su-35 Flanker-E',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 225,
    speed: 32,
    maxSpeed: 51,
    turnRate: 1.60,
    armor: 18,
    sensorRange: 230,
    abilities: ['afterburner', 'flares']
  },
  'su-27': {
    name: 'Su-27 Flanker',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 220,
    speed: 31,
    maxSpeed: 50,
    turnRate: 1.45,
    armor: 17,
    sensorRange: 200,
    abilities: ['afterburner', 'flares']
  },
  'mig-29': {
    name: 'MiG-29 Fulcrum',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 200,
    speed: 30,
    maxSpeed: 48,
    turnRate: 1.56,
    armor: 15,
    sensorRange: 180,
    abilities: ['afterburner', 'flares']
  },
  'mig-23': {
    name: 'MiG-23UB Flogger',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 210,
    speed: 32,
    maxSpeed: 52,
    turnRate: 1.28,
    armor: 18,
    sensorRange: 160,
    abilities: ['afterburner', 'flares']
  },
  'mig-21': {
    name: 'MiG-21bis Fishbed',
    faction: 'russia',
    baseClass: 'fighter',
    hp: 170,
    speed: 28,
    maxSpeed: 44,
    turnRate: 1.50,
    armor: 11,
    sensorRange: 125,
    abilities: ['flares']
  },

  // Russia Bombers
  'tu-160': {
    name: 'Tupolev Tu-160 Blackjack',
    faction: 'russia',
    baseClass: 'bomber',
    hp: 500,
    speed: 23,
    turnRate: 0.78,
    armor: 26,
    sensorRange: 190,
    maxPayloadWeight: 22000,
    abilities: ['flares']
  },
  'tu-22': {
    name: 'Tupolev Tu-22M3 Backfire',
    faction: 'russia',
    baseClass: 'bomber',
    hp: 450,
    speed: 21,
    turnRate: 0.85,
    armor: 23,
    sensorRange: 180,
    maxPayloadWeight: 16000,
    abilities: ['flares']
  },
  'tu-95': {
    name: 'Tupolev Tu-95 Bear',
    faction: 'russia',
    baseClass: 'bomber',
    hp: 510,
    speed: 17,
    turnRate: 0.68,
    armor: 30,
    sensorRange: 170,
    maxPayloadWeight: 20000,
    abilities: ['flares']
  },

  // Russia SAM
  's-400': {
    name: 'S-400 Triumf TEL',
    faction: 'russia',
    baseClass: 'sam_long',
    hp: 330,
    speed: 7.8,
    armor: 30,
    sensorRange: 260,
    attackRange: 160,
    abilities: ['radar_silent', 'relocation_convoy']
  },

  // Russia Tanks
  'russian_tank_kv-122_prototype': {
    name: 'KV-122 Prototype',
    faction: 'russia',
    baseClass: 'tank',
    hp: 400,
    speed: 8.8,
    armor: 75,
    attackDamage: 295,
    attackRange: 80,
    sensorRange: 135,
    abilities: ['smoke_screen']
  },
  'russian_tank_kv-1s': {
    name: 'KV-1S Heavy Tank',
    faction: 'russia',
    baseClass: 'tank',
    hp: 330,
    speed: 11.2,
    armor: 60,
    attackDamage: 185,
    attackRange: 75,
    sensorRange: 145,
    abilities: ['smoke_screen']
  },
  'russian_tank_kv1_up-_armored': {
    name: 'KV-1 Ekranami',
    faction: 'russia',
    baseClass: 'tank',
    hp: 420,
    speed: 7.6,
    armor: 92,
    attackDamage: 185,
    attackRange: 75,
    sensorRange: 130,
    abilities: ['smoke_screen']
  },

  // Russia Ships
  'kirov-class_cruiser': {
    name: 'Kirov Battlecruiser',
    faction: 'russia',
    baseClass: 'ship',
    hp: 1250,
    speed: 7.2,
    armor: 85,
    attackDamage: 280,
    sensorRange: 240,
    abilities: ['decoys', 'ciws_auto']
  },
  'sovremenny-class_destroyer': {
    name: 'Sovremenny Destroyer',
    faction: 'russia',
    baseClass: 'ship',
    hp: 880,
    speed: 8.4,
    armor: 65,
    attackDamage: 220,
    sensorRange: 210,
    abilities: ['decoys', 'ciws_auto']
  },
  'steregushchiy_class_corvette': {
    name: 'Steregushchiy Corvette',
    faction: 'russia',
    baseClass: 'ship',
    hp: 580,
    speed: 10.5,
    armor: 48,
    attackDamage: 160,
    sensorRange: 190,
    abilities: ['decoys', 'ciws_auto']
  },
  'charles_de_gaulle_aircraft_carrier': {
    name: 'Fleet Carrier Flagship',
    faction: 'russia',
    baseClass: 'ship',
    hp: 1800,
    speed: 7.6,
    armor: 85,
    attackDamage: 80,
    sensorRange: 350,
    abilities: ['resupply_aura', 'ciws_auto']
  }
};

const getBaseClass = (cls) => {
  switch (cls) {
    case 'fighter': return baseFighter;
    case 'bomber': return baseBomber;
    case 'tank': return baseTank;
    case 'ship': return baseShip;
    case 'sam_long': return baseSamLong;
    case 'sam_medium': return baseSamMed;
    default: return baseFighter;
  }
};

// Build and merge all 35 models
let count = 0;
for (const [modelId, override] of Object.entries(variantOverrides)) {
  const modelMeta = modelsData.models[modelId];
  if (!modelMeta) {
    console.warn(`[Warning] Model ${modelId} not found in models.json!`);
    continue;
  }

  const base = getBaseClass(override.baseClass);
  const spec = JSON.parse(JSON.stringify(base));

  // Override specific properties
  spec.id = modelId;
  spec.name = override.name;
  spec.faction = override.faction;
  spec.modelId = modelId;
  spec.baseClass = override.baseClass;
  spec.sensorRange = override.sensorRange || 180;
  spec.abilities = override.abilities || base.abilities || [];
  if (override.stealth) spec.stealth = true;

  if (override.hp) spec.hp = override.hp;
  if (override.speed) spec.speed = override.speed;
  if (override.turnRate) spec.turnRate = override.turnRate;
  if (override.armor) spec.armor = override.armor;
  if (override.attackDamage) spec.attackDamage = override.attackDamage;
  if (override.attackRange) spec.attackRange = override.attackRange;
  if (override.maxPayloadWeight) spec.maxPayloadWeight = override.maxPayloadWeight;

  // Visual offsets from models.json
  spec.modelScale = modelMeta.scale;
  spec.modelOffset = modelMeta.pivot;
  spec.groundOffset = modelMeta.groundOffset || 0;
  spec.waterlineOffset = modelMeta.waterlineOffset || 0;
  spec.targetLength = modelMeta.targetLength || 4.0;

  unitsData.units[modelId] = spec;
  count++;
}

// Add faction tag to existing base generic templates
unitsData.units.fighter.faction = 'neutral';
unitsData.units.tank.faction = 'neutral';
unitsData.units.ship.faction = 'neutral';
unitsData.units.sam_long.faction = 'russia';
unitsData.units.sam_medium.faction = 'usa';
unitsData.units.bomber.faction = 'neutral';

fs.writeFileSync(unitsPath, JSON.stringify(unitsData, null, 2), 'utf8');
console.log(`[Success] Successfully generated and merged ${count} roster unit variants into ${unitsPath}!`);
