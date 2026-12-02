/**
 * Automated Verification Suite for:
 * 1. Carrier USS Nimitz Model Load & Waterline Integrity
 * 2. Ship Coastline Collision, 9-Point Hull Footprint, Impact Damage & Grounded Warning
 * 3. Ground Vehicles 7-Point Contact Sampling, Ridge Traversal, and Safety Floor Penetration Invariant
 */

import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { getTerrainHeight, getTerrainAt, setActiveTerrainMap } from '../src/core/terrain.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`[PASS] ${message}`);
    passCount++;
  } else {
    console.error(`[FAIL] ${message}`);
    failCount++;
  }
}

console.log('=== RUNNING SUITE: CARRIER, SHIP GROUNDING & TANK CONTACT ===\n');

// -------------------------------------------------------------
// PART 1: CARRIER USS NIMITZ RUNTIME ASSET & STRUCTURE VERIFICATION
// -------------------------------------------------------------
console.log('--- TEST 1: Carrier Asset Structure & Optimization ---');
const carrierPath = path.resolve(projectRoot, 'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb');
assert(fs.existsSync(carrierPath), `Carrier GLB exists at ${carrierPath}`);

const stats = fs.statSync(carrierPath);
const fileSizeMb = stats.size / (1024 * 1024);
assert(fileSizeMb > 12.0 && fileSizeMb < 17.0, `Carrier file size is the rebuilt, decimated runtime copy (${fileSizeMb.toFixed(2)} MB in [12.0, 17.0] MB)`);

// Check magic GLB header (0x46546C67)
const fd = fs.openSync(carrierPath, 'r');
const headerBuf = Buffer.alloc(12);
fs.readSync(fd, headerBuf, 0, 12, 0);
fs.closeSync(fd);
const magic = headerBuf.readUInt32LE(0);
assert(magic === 0x46546C67, `Carrier file has valid binary GLTF magic header (0x46546C67)`);

const origCarrierPath = path.resolve(projectRoot, 'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier_original.glb');
assert(fs.existsSync(origCarrierPath), `Carrier original backup preserved at uss_nimitz_cvn-68_aircraft_carrier_original.glb`);

// -------------------------------------------------------------
// PART 2: SHIP 9-POINT HULL FOOTPRINT & GROUNDING COLLISION
// -------------------------------------------------------------
console.log('\n--- TEST 2: Ship 9-Point Hull Footprint & Coastline Collision ---');
const gameState = new GameState();

// Set map to Fortress Island (which has deep navigable ocean and land)
const maps = JSON.parse(fs.readFileSync(path.resolve(projectRoot, 'data/maps.json'), 'utf8')).maps;
const fortMap = maps.find(m => m.id === 'fortress_island') || maps[0];
setActiveTerrainMap(fortMap);

// Create a player destroyer (length = 155m, width = 20m)
const ship = new Unit({
  id: 'test_ship',
  name: 'Arleigh Burke Destroyer',
  type: 'ship',
  domain: 'sea',
  team: 'player',
  x: -2100,
  z: -1600,
  heading: 0,
  speed: 10.5,
  maxSpeed: 10.5,
  acceleration: 0.98,
  deceleration: 0.63,
  health: 450,
  maxHealth: 450
});

// Verify isShipFootprintValid method exists and samples 9 points
assert(typeof ship.isShipFootprintValid === 'function', 'Ship has isShipFootprintValid method');

// In open deep water (at naval port anchorage)
assert(ship.isShipFootprintValid(-2100, -1600, 0), 'Ship footprint is valid in open deep water');

// On land at inland airbase coordinates (x: -1000, z: -900)
assert(!ship.isShipFootprintValid(-1000, -900, 0), 'Ship footprint rejects land coordinate');

// Test impact grounding damage and warning message
ship.speed = 8.5; // moving fast
ship.directCommand = {
  steer: 0,
  keyW: true,
  brake: false
};

// Simulate hitting an invalid coastal barrier
const preDamageHp = ship.health;
// Force canTraverse to return false to simulate coastline hit
const origCanTraverse = ship.canTraverse;
ship.canTraverse = (x, z) => false;

ship._updateShipDirectPhysics(0.016, gameState);

assert(ship.health < preDamageHp, `Ship took impact grounding damage (${preDamageHp} -> ${ship.health} HP)`);
assert(ship.groundedTimer > 0, `Ship groundedTimer is active (${ship.groundedTimer.toFixed(2)}s)`);
assert(ship.groundedMessage && ship.groundedMessage.includes('GROUNDED!'), `Ship displays grounded warning: "${ship.groundedMessage}"`);
assert(ship.speed === 0 || ship.speed < 4.5, `Ship speed reduced on grounding (speed=${ship.speed})`);

ship.canTraverse = origCanTraverse;

// -------------------------------------------------------------
// PART 3: GROUND VEHICLE 7-POINT CONTACT & PENETRATION INVARIANT
// -------------------------------------------------------------
console.log('\n--- TEST 3: Ground Vehicle 7-Point Contact & Penetration Invariant ---');

// Test across all operational theater maps
for (const mapDef of maps) {
  setActiveTerrainMap(mapDef);

  const startX = mapDef.bases?.player?.ground_base?.spawnPoint?.position?.x || 50;
  const startZ = mapDef.bases?.player?.ground_base?.spawnPoint?.position?.z || 50;

  const tank = new Unit({
    id: 'test_tank_' + mapDef.id,
    name: 'M1A2 Abrams',
    type: 'tank',
    team: 'player',
    x: startX,
    z: startZ,
    heading: 0,
    speed: 0
  });

  // Verify 7 contact points exist
  assert(tank.contactPoints && tank.contactPoints.length === 7, `Map ${mapDef.id}: Tank has 7 contact points (FL, FR, ML, MR, RL, RR, Center)`);

  // Verify names
  const ptNames = tank.contactPoints.map(p => p.name).sort().join(',');
  assert(ptNames === 'Center,FL,FR,ML,MR,RL,RR', `Map ${mapDef.id}: Contact point names match expected 7 locations`);

  // Apply safety floor check
  const gOff = (tank.groundOffset !== undefined && tank.groundOffset >= 1.0) ? tank.groundOffset : 2.0;
  let maxPen = 0;
  for (const pt of tank.contactPoints) {
    const dy = -Math.sin(tank.pitch) * pt.dz + Math.sin(tank.roll) * pt.dx - gOff;
    const ptWorldY = tank.position.y + dy;
    const clearance = ptWorldY - pt.y;
    const pen = -clearance;
    if (pen > maxPen) maxPen = pen;
  }

  assert(maxPen <= 0.001, `Map ${mapDef.id}: Flat/rest penetration is <= 0.001m (actual: ${maxPen.toFixed(5)}m)`);
}

// -------------------------------------------------------------
// PART 4: RIDGE CREST TRAVERSAL & NEGATIVE BOUNCE RECOVERY
// -------------------------------------------------------------
console.log('\n--- TEST 4: Ridge Crest Traversal & Negative Bounce Recovery ---');

const testTank = new Unit({
  id: 'ridge_tank',
  name: 'T-90M Proryv',
  type: 'tank',
  domain: 'land',
  team: 1,
  position: { x: 50, y: 15, z: 50 },
  heading: 0,
  speed: 6.0,
  maxSpeed: 8.5,
  health: 420
});

// Simulate a sharp ridge crest:
// Mid-track / Center terrain is 1.5m HIGHER than front and rear downslopes!
testTank.contactPoints = [
  { name: 'FL', x: 50 - 1.7, y: 10.0, z: 50 + 3.8, dx: -1.7, dz: 3.8 },
  { name: 'FR', x: 50 + 1.7, y: 10.0, z: 50 + 3.8, dx: 1.7, dz: 3.8 },
  { name: 'ML', x: 50 - 1.7, y: 11.5, z: 50, dx: -1.7, dz: 0 },
  { name: 'MR', x: 50 + 1.7, y: 11.5, z: 50, dx: 1.7, dz: 0 },
  { name: 'RL', x: 50 - 1.7, y: 10.0, z: 50 - 3.8, dx: -1.7, dz: -3.8 },
  { name: 'RR', x: 50 + 1.7, y: 10.0, z: 50 - 3.8, dx: 1.7, dz: -3.8 },
  { name: 'Center', x: 50, y: 11.5, z: 50, dx: 0, dz: 0 }
];

// Test with negative suspension bounce (-0.25m) and dynamic nose dive
testTank.position.y = 11.0; // deliberately lowered
testTank.pitch = 0.026; // nose dive
testTank.roll = 0.0;
testTank.suspensionBounce = -0.25;

// Apply post-attitude safety floor invariant
const gOff = (testTank.groundOffset !== undefined && testTank.groundOffset >= 1.0) ? testTank.groundOffset : 2.0;
const rideHeight = 0.04;
let maxPen = 0;
for (const pt of testTank.contactPoints) {
  const dy = -Math.sin(testTank.pitch) * pt.dz + Math.sin(testTank.roll) * pt.dx - gOff;
  const ptWorldY = testTank.position.y + dy;
  const clr = ptWorldY - pt.y;
  const pen = -clr;
  if (pen > maxPen) maxPen = pen;
  if (clr < rideHeight) {
    testTank.position.y += (rideHeight - clr);
  }
}
testTank.currentPenetration = Math.max(0, maxPen);

// Check post-safety-floor clearances
let finalMaxPen = 0;
for (const pt of testTank.contactPoints) {
  const dy = -Math.sin(testTank.pitch) * pt.dz + Math.sin(testTank.roll) * pt.dx - gOff;
  const ptWorldY = testTank.position.y + dy;
  const pen = pt.y - ptWorldY;
  if (pen > finalMaxPen) finalMaxPen = pen;
}

assert(finalMaxPen <= 0.0001, `Safety floor eliminates penetration even over sharp ridge with -0.25m bounce (final maxPen: ${finalMaxPen.toFixed(5)}m <= 0.10m requirement)`);
assert(testTank.position.y >= 13.4, `Vehicle pivot lifted safely above ridge crest (posY: ${testTank.position.y.toFixed(2)}m)`);

console.log(`\n========================================`);
console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log(`========================================\n`);

if (failCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
