/**
 * scripts/test_bomber_altitude_ccip.js
 * Automated Verification Suite for Bombers: 3000m Altitude, CCIP & Continuous Salvo Release
 */

import assert from 'assert';
import fs from 'fs';
import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { GameState } from '../src/core/gameState.js';
import { BaseManager } from '../src/core/baseManager.js';
import { PerceptionManager } from '../src/ai/perception.js';
import { getAltitudeM } from '../src/core/unitConversions.js';
import { getTerrainHeight } from '../src/core/terrain.js';

console.log('================================================================');
console.log('  STAGE 95: BOMBERS 3000M ALTITUDE, CCIP & CONTINUOUS RELEASE   ');
console.log('================================================================\n');

// ----------------------------------------------------------------
// TEST SUITE 1: Configuration & Cruise Altitude at 3000m
// ----------------------------------------------------------------
console.log('--- TEST SUITE 1: Configuration & 3000m Cruise Altitude ---');

const physicsData = JSON.parse(fs.readFileSync('data/physics.json', 'utf8'));
const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8')).units;

const bomberPhys = physicsData.bomber;
assert.strictEqual(bomberPhys.cruiseAltitude, 3000.0, 'Bomber cruiseAltitude in data/physics.json must be 3000.0');
assert.strictEqual(bomberPhys.ceiling, 4000.0, 'Bomber ceiling in data/physics.json must be 4000.0');
assert.strictEqual(bomberPhys.bombReleaseSpacing, 0.12, 'Bomber bombReleaseSpacing in data/physics.json must be 0.12s');
console.log('  [PASS] data/physics.json bomber config verified (cruise: 3000m, ceiling: 4000m, spacing: 0.12s)');

const bomberList = ['b-52', 'b1', 'b2', 'tu-160', 'tu-22', 'tu-95'];
for (const bId of bomberList) {
  const spec = unitsData[bId];
  assert.ok(spec, `Bomber ${bId} exists in data/units.json`);
  assert.strictEqual(spec.cruiseAltitude, 3000, `${bId} cruiseAltitude is 3000`);
  assert.strictEqual(spec.flightCeiling, 4000, `${bId} flightCeiling is 4000`);
  assert.strictEqual(spec.directControlConfig.flightCeiling, 4000, `${bId} directControlConfig.flightCeiling is 4000`);
}
console.log(`  [PASS] All bomber airframes (${bomberList.join(', ')}) verified at 3000m cruise and 4000m ceiling`);

// ----------------------------------------------------------------
// TEST SUITE 2: Air Spawn, Level Cruise Flight Stability & Zero False Warnings
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 2: Air Spawn, Level Cruise Stability & Out-of-Bounds Checks ---');

const baseMgr = new BaseManager();
const spawnPoint = { team: 'player', spawnMode: 'air', x: 0, z: 0, heading: 0 };
const spawnTransform = baseMgr.calculateSpawnTransform(spawnPoint, 'b-52');

assert.ok(spawnTransform.y >= 3000.0, `Bomber air spawn altitude must be >= 3000m (actual: ${spawnTransform.y}m)`);
assert.strictEqual(spawnTransform.gearState, 'UP', 'Airborne bomber spawns with gear UP');
console.log(`  [PASS] Bomber spawned airborne at y = ${spawnTransform.y.toFixed(1)}m with gear retracted`);

// Instantiate Unit and test level flight cruise stability
const bomberUnit = new Unit({
  id: 'test_b52',
  type: 'b-52',
  team: 'player',
  x: 0,
  y: 3000.0,
  z: 0
});
bomberUnit.setDirectControlled(true);
bomberUnit.speed = 28.0;

const startY = bomberUnit.position.y;
for (let step = 0; step < 120; step++) { // 2.0s of level flight
  bomberUnit.update(1.0 / 60.0);
}
const drift = Math.abs(bomberUnit.position.y - startY);
assert.ok(drift < 0.05, `Level flight cruise holds altitude stably (drift: ${drift.toFixed(4)}m < 0.05m)`);
console.log(`  [PASS] Bomber maintains stable level flight cruise at 3000m (altitude drift: ${drift.toFixed(5)}m)`);

// Test AI bomber cruise waypoint calculation
const aiBomber = new Unit({
  id: 'ai_b52',
  type: 'b-52',
  team: 'enemy',
  x: 500,
  y: 3000.0,
  z: 500
});
const aiAltitudeData = aiBomber._calculateHeightAndAttitude(500, 500);
assert.ok(aiAltitudeData.y >= 3000.0, `AI bomber cruising waypoint altitude must be >= 3000m (actual: ${aiAltitudeData.y}m)`);
console.log(`  [PASS] AI bomber waypoint calculates cruise altitude = ${aiAltitudeData.y}m`);

// Verify out-of-bounds check does NOT trigger false warning at 3000m
const gameState = new GameState();
gameState.activeMap = {
  playableBounds: { minX: -2000, maxX: 2000, minZ: -2000, maxZ: 2000, flightCeiling: 1500 }
};
gameState.selectedUnitId = bomberUnit.id;
gameState.directControlUnit = bomberUnit;
gameState.entities = [bomberUnit];
gameState._checkPlayableBounds(0.016);

assert.strictEqual(gameState.outOfBoundsState.warning, false, 'No false out-of-bounds warning at 3000m cruise altitude');
assert.strictEqual(gameState.outOfBoundsState.out, false, 'Bomber at 3000m is not flagged as out-of-bounds');
console.log('  [PASS] GameState effective ceiling check verified: zero false out-of-bounds warnings at 3000m');

// ----------------------------------------------------------------
// TEST SUITE 3: Ballistic CCIP Impact Prediction Accuracy
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Ballistic CCIP Prediction vs Real Projectile Physics ---');

function simulateCcipPrediction(alt, speed, heading, pitch) {
  const cosPitch = Math.cos(pitch);
  const dirX = Math.sin(heading) * cosPitch;
  const dirY = Math.sin(pitch);
  const dirZ = Math.cos(heading) * cosPitch;

  let px = 0;
  let py = alt - 0.5;
  let pz = 0;

  let vx = dirX * speed;
  let vy = dirY * speed - 2.5;
  let vz = dirZ * speed;

  const g = 14.0;
  const drag = 0.0008;
  const dt = 0.04;
  let prevX = px, prevY = py, prevZ = pz;
  let totalTime = 0;

  for (let s = 0; s < 1000; s++) {
    prevX = px;
    prevY = py;
    prevZ = pz;

    const spd = Math.hypot(vx, vy, vz);
    const dragAcc = drag * spd * dt;
    vx -= vx * dragAcc;
    vy -= (g * dt + vy * dragAcc);
    vz -= vz * dragAcc;

    px += vx * dt;
    py += vy * dt;
    pz += vz * dt;
    totalTime += dt;

    const surfaceH = Math.max(0, getTerrainHeight(px, pz));
    if (py <= surfaceH) {
      const ratio = (prevY !== py) ? Math.max(0, Math.min(1, (prevY - surfaceH) / (prevY - py))) : 1;
      px = prevX + (px - prevX) * ratio;
      py = surfaceH;
      pz = prevZ + (pz - prevZ) * ratio;
      totalTime -= dt * (1 - ratio);
      return { x: px, y: py, z: pz, time: totalTime };
    }
  }
  return null;
}

const testAlt = 3000.0;
const testSpeed = 28.0;
const testHeading = 0.45; // ~25 degrees
const testPitch = -0.05;

const predictedImpact = simulateCcipPrediction(testAlt, testSpeed, testHeading, testPitch);
assert.ok(predictedImpact, 'CCIP ballistic trajectory successfully found ground contact');

// Now drop a real bomb using Projectile class and simulate until contact with terrain
const cosPitch = Math.cos(testPitch);
const dirX = Math.sin(testHeading) * cosPitch;
const dirY = Math.sin(testPitch);
const dirZ = Math.cos(testHeading) * cosPitch;

const realBomb = new Projectile({
  sourceUnitId: 'test_b52',
  sourceType: 'b-52',
  team: 'player',
  startPosition: { x: 0, y: testAlt - 0.5, z: 0 },
  projectileType: 'bomb',
  gravity: 14.0,
  drag: 0.0008,
  velocity: {
    x: dirX * testSpeed,
    y: dirY * testSpeed - 2.5,
    z: dirZ * testSpeed
  }
});

const simDt = 0.016; // 60Hz physics
let realImpactPos = null;
let simTime = 0;
let prevY = realBomb.position.y;
let prevX = realBomb.position.x;
let prevZ = realBomb.position.z;

while (simTime < 40.0) {
  prevX = realBomb.position.x;
  prevY = realBomb.position.y;
  prevZ = realBomb.position.z;

  realBomb.update(simDt, gameState);
  simTime += simDt;

  const surfH = Math.max(0, getTerrainHeight(realBomb.position.x, realBomb.position.z));
  if (!realBomb.alive || realBomb.position.y <= surfH) {
    const ratio = (prevY !== realBomb.position.y) ? Math.max(0, Math.min(1, (prevY - surfH) / (prevY - realBomb.position.y))) : 1;
    realImpactPos = {
      x: prevX + (realBomb.position.x - prevX) * ratio,
      y: surfH,
      z: prevZ + (realBomb.position.z - prevZ) * ratio
    };
    break;
  }
}

assert.ok(realImpactPos, 'Real bomb projectile detonated on ground contact');

const impactError = Math.hypot(realImpactPos.x - predictedImpact.x, realImpactPos.z - predictedImpact.z);
console.log(`  [PASS] CCIP Predicted Impact: (${predictedImpact.x.toFixed(2)}, ${predictedImpact.z.toFixed(2)}) fall time: ${predictedImpact.time.toFixed(1)}s`);
console.log(`  [PASS] Real Bomb Impact Point: (${realImpactPos.x.toFixed(2)}, ${realImpactPos.z.toFixed(2)})`);
console.log(`  [PASS] CCIP Prediction Error: ${impactError.toFixed(3)}m (Requirement: within a few meters)`);
assert.ok(impactError < 1.0, `CCIP prediction error (${impactError.toFixed(3)}m) is strictly < 1.0m`);

// ----------------------------------------------------------------
// TEST SUITE 4: Continuous Salvo Bomb Release (Space Hold) & Bay Doors
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Continuous Salvo Bomb Release & Bay Doors ---');

const salvoBomber = new Unit({
  id: 'salvo_b52',
  type: 'b-52',
  team: 'player',
  x: 0,
  y: 3000.0,
  z: 0
});
salvoBomber.setDirectControlled(true);

const bombWpn = salvoBomber.getActiveWeapon();
assert.ok(bombWpn, 'Bomber has active weapon');
const initialAmmo = bombWpn.currentAmmo;
assert.ok(initialAmmo >= 4, `Initial bomb magazine ammo is >= 4 (actual: ${initialAmmo})`);

// 1. Initial State: Bay doors closed
assert.strictEqual(salvoBomber.bayDoorOpen, false, 'Bay doors start CLOSED');
assert.strictEqual(salvoBomber.bayDoorFactor, 0.0, 'Bay door factor is 0.0');

// 2. Hold Space (directCommand.secondaryFire = true)
let bombsDropped = 0;
const simGameState = new GameState();
simGameState.addProjectile = () => { bombsDropped++; };

const holdDuration = 0.50; // 0.5 seconds of holding Space
const stepDt = 1.0 / 60.0;
const steps = Math.round(holdDuration / stepDt);

for (let i = 0; i < steps; i++) {
  salvoBomber.directCommand = { secondaryFire: true };
  salvoBomber._updateFighterGuns(stepDt, simGameState);
  salvoBomber._updateFighterDirectPhysics(stepDt, simGameState);
}

// Spacing is 0.12s. Over 0.50s: 0.00s, 0.12s, 0.24s, 0.36s, 0.48s -> 4 to 5 bombs dropped
console.log(`  [PASS] Space held for ${holdDuration}s dropped ${bombsDropped} bombs (spacing: 0.12s)`);
assert.ok(bombsDropped >= 4, `Expected at least 4 bombs dropped continuously without reload delay (actual: ${bombsDropped})`);
assert.strictEqual(salvoBomber.bayDoorOpen, true, 'Bay doors remain OPEN while Space is held');
assert.ok(salvoBomber.bayDoorFactor > 0.8, `Bay doors fully deployed (factor: ${salvoBomber.bayDoorFactor.toFixed(2)})`);

// 3. Release Space (directCommand = {}) and advance time by 1.2s
for (let i = 0; i < 75; i++) {
  salvoBomber.directCommand = {};
  salvoBomber._updateFighterDirectPhysics(stepDt, simGameState);
}

assert.strictEqual(salvoBomber.bayDoorOpen, false, 'Bay doors close automatically after releasing Space');
assert.ok(salvoBomber.bayDoorFactor < 0.05, `Bay door factor returned to closed (factor: ${salvoBomber.bayDoorFactor.toFixed(3)})`);
console.log('  [PASS] Bay doors closed smoothly after releasing Space');

// ----------------------------------------------------------------
// TEST SUITE 5: AI Perception & Visual Detection at 3000m
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 5: AI Perception: Visual Range vs Radar Detection at 3000m ---');

const perception = new PerceptionManager();

const tankWithoutRadar = {
  id: 'ground_tank_1',
  type: 'tank',
  domain: 'land',
  position: { x: 0, y: 0, z: 0 },
  health: 200,
  isRadarEmitting: false
};

const samWithRadar = {
  id: 'sam_battery_1',
  type: 'sam_long',
  domain: 'land',
  isSam: true,
  position: { x: 0, y: 0, z: 0 },
  heading: 0,
  pitch: 0,
  turretPitch: 0.8, // 45-degree elevated radar mast
  health: 220,
  isRadarEmitting: true,
  sensor: { maxRange: 4200, refRcs: 1.0, scanCone: 360, elevationCone: 160 }
};

const highBomber = {
  id: 'high_b52',
  type: 'b-52',
  domain: 'air',
  position: { x: 100, y: 3000.0, z: 100 },
  health: 520,
  rcs: 45.0 // B-52 large RCS
};

// 1. Tank without radar attempts detection of bomber at 3000m
perception.reset();
perception.update(45.0, [tankWithoutRadar], [highBomber]);
const tankMemory = perception.knowledge.get(highBomber.id);
assert.strictEqual(tankMemory, undefined, 'Ground unit without radar CANNOT visually detect bomber at 3000m altitude');
console.log('  [PASS] Tank without radar did NOT detect bomber at 3000m (3D distance > 3000m exceeds visual range)');

// 2. SAM with radar attempts detection
perception.reset();
perception.update(45.0, [samWithRadar], [highBomber]);
const samMemory = perception.knowledge.get(highBomber.id);
assert.ok(samMemory, 'SAM with radar successfully detects bomber at 3000m via active radar RF');
console.log('  [PASS] SAM with active radar successfully acquired bomber via RCS radar detection');

console.log('\n================================================================');
console.log('RESULTS: ALL ASSERTIONS PASSED WITH 100% SUCCESS');
console.log('================================================================');
