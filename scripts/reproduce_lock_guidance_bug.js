/**
 * Headless reproduction: trace radar lock → weapon fire → projectile guidance
 * This script tests the full chain step by step
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { createWeaponsForUnit } from '../src/core/weapon.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

// Read raw data
const sensorsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sensors.json'), 'utf8')).sensors;

console.log('=== Radar Lock & Guidance Bug Reproduction ===\n');

// Create a fighter unit - use type 'f-15' so it picks up the actual spec
const fighter = new Unit({
  id: 'f15_repro',
  type: 'f-15',
  team: 'player',
  x: 0,
  y: 50,
  z: 0,
  heading: 0,
  sensorId: 'sensor_fighter_aesa'
});

fighter.sensorWarmupTime = 0;
fighter.domain = 'air';
fighter.baseClass = 'fighter';

// Create a target (enemy fighter) at 600m ahead
const target = new Unit({
  id: 'enemy_fighter',
  type: 'mig-29',
  team: 'enemy',
  x: 600,
  y: 50,
  z: 0,
  heading: 0
});
target.domain = 'air';
target.baseClass = 'fighter';

// Set up weapons for the fighter - find the AAM weapon
const aamWeapon = fighter.weapons.find(w => w.type === 'missile' && (w.guidance === 'radar' || w.guidance === 'IR'));
console.log(`Found AAM: ${aamWeapon ? aamWeapon.name : 'NONE'}`);
if (aamWeapon) {
  console.log(`  guidance: ${aamWeapon.guidance}, type: ${aamWeapon.type}, range: ${aamWeapon.range}`);
}

// Create game state
const gameState = {
  entities: [fighter, target],
  getUnits: () => [fighter, target],
  getUnitById: (id) => id === fighter.id ? fighter : id === target.id ? target : null,
  getFlares: () => [],
  addProjectile: (proj) => {
    console.log(`[GAMESTATE] Added projectile: ${proj.id}, guidance=${proj.guidance}, targetUnitId=${proj.targetUnitId}`);
  }
};

// Step 1: Update sensors (radar tracks)
console.log('\n--- Step 1: Update Unit Sensors ---');
const sensorConfig = sensorsData['sensor_fighter_aesa'];
console.log(`Sensor: ${sensorConfig.name}`);
console.log(`  lockRangeMax: ${sensorConfig.lockRangeMax}m`);
console.log(`  lockRangeSolid: ${sensorConfig.lockRangeSolid}m`);
console.log(`  lockTime: ${sensorConfig.lockTime}s`);

// Manually set up radar tracks like updateUnitSensors would
fighter.radarTracks = [];
const candidates = [target];
for (const t of candidates) {
  if (t.id === fighter.id || t.team === fighter.team || t.health <= 0) continue;
  // Domain capability check
  if (t.domain === 'air' && !sensorConfig.canDetectAir) continue;
  // Scan cone check - simplified
  const dx = t.position.x - fighter.position.x;
  const dz = t.position.z - fighter.position.z;
  const dist = Math.hypot(dx, dz);
  console.log(`  Target at distance: ${dist.toFixed(1)}m (max lock range: ${sensorConfig.lockRangeMax}m)`);

  if (dist <= sensorConfig.lockRangeMax) {
    fighter.radarTracks.push({
      id: t.id,
      unit: t,
      distance: Math.round(dist),
      azDiffDeg: 0,
      elDiffDeg: 0,
      bearingDeg: 0,
      rcs: 3.0,
      effectiveRange: Math.round(sensorConfig.lockRangeMax),
      isStealth: false,
      domain: t.domain,
      type: t.type
    });
    console.log(`  → Added radar track, distance ${dist.toFixed(1)}m within lock range`);
  }
}

// Step 2: Simulate lock state machine progression
console.log('\n--- Step 2: Simulate Lock State Machine ---');

// Simulate the lock progression: pressing lock key should progress from 'searching' → 'locking' → 'locked'
fighter.lockState = 'searching';
fighter.lockTimer = 0;
fighter.lockedTargetId = null;
fighter.lockProgress = 0;
fighter.potentialTargetId = target.id;

// Simulate pressing the lock key (KeyT or KeyF)
const isLockReq = true; // Player is holding lock key

// Call updateLockStateMachine logic
const sensor = fighter.sensor || sensorConfig;
const reqLockTime = sensor.lockTime || 1.2;
const isFighter = (fighter.baseClass === 'fighter' || fighter.type === 'fighter');
const lockRangeMaxMeters = sensor.lockRangeMax || 1000.0;
const lockRangeSolidMeters = sensor.lockRangeSolid || 500.0;

// Simulate: lock key pressed
if (isLockReq) {
  console.log('  Lock key pressed, cycling/acquiring track...');
  // From sensorSystem.js lines 342-370: when lockCommand is true
  if (fighter.lockState === 'locked' && fighter.radarTracks.length > 1) {
    // Cycle to next track - not our case
  } else if (fighter.lockState !== 'locking' && fighter.lockState !== 'locked') {
    // Find best track
    const pool = fighter.radarTracks;
    const sorted = [...pool].sort((a, b) => a.distance - b.distance);
    fighter.potentialTargetId = sorted[0].id;
    fighter.lockState = 'locking';
    fighter.lockTimer = 0;
    fighter.lockProgress = 0;
    console.log(`  → Lock state: locking, potentialTargetId: ${fighter.potentialTargetId}`);
  }
}

// Now simulate dt steps of lock progression
for (let step = 0; step < 20; step++) {
  const dt = 0.1; // 100ms steps

  // Simulate lock timer accumulation
  if (fighter.lockState === 'locking') {
    fighter.lockTimer += dt;
    const distSim = fighter.radarTracks[0] ? fighter.radarTracks[0].distance : 0;
    const distMeters = distSim * 10.0; // Simulated distance

    // Progress calculation (fighter-specific)
    const distProgress = Math.max(0.0, Math.min(1.0, (lockRangeMaxMeters - distMeters) / (lockRangeMaxMeters - lockRangeSolidMeters)));
    const timeProgress = Math.min(1.0, fighter.lockTimer / reqLockTime);
    fighter.lockProgress = Math.max(distProgress, timeProgress);

    console.log(`  Step ${step}: lockTimer=${fighter.lockTimer.toFixed(1)}s, lockProgress=${fighter.lockProgress.toFixed(2)}, distMeters=${distMeters.toFixed(1)}m`);

    // Check if solid lock achieved
    if ((isFighter && distMeters <= lockRangeSolidMeters) || fighter.lockProgress >= 1.0) {
      fighter.lockState = 'locked';
      fighter.lockedTargetId = fighter.potentialTargetId;
      console.log(`  ✓ SOLID LOCK achieved at ${distMeters.toFixed(1)}m after ${fighter.lockTimer.toFixed(1)}s!`);
      console.log(`  → lockedTargetId: ${fighter.lockedTargetId}`);
      break;
    }
  }
}

// Step 3: Check weapon lockedTargetId propagation
console.log('\n--- Step 3: Weapon lockedTargetId Propagation ---');
if (fighter.lockState === 'locked' && fighter.lockedTargetId) {
  if (aamWeapon) {
    aamWeapon.lockedTargetId = fighter.lockedTargetId;
    console.log(`  ✓ Active weapon lockedTargetId set to: ${aamWeapon.lockedTargetId}`);
    console.log(`  → Weapon guidance: ${aamWeapon.guidance}`);
    console.log(`  → Weapon type: ${aamWeapon.type}`);
  } else {
    console.log(`  ✗ No AAM weapon found`);
  }
} else {
  console.log('  ✗ Lock not achieved - lockState:', fighter.lockState);
}

// Step 4: Fire AAM and create projectile
console.log('\n--- Step 4: Fire AAM and Create Projectile ---');

let secWeapon;
let isSecTriggered;
let tgtId;

if (fighter.lockState === 'locked' && aamWeapon && aamWeapon.guidance === 'radar') {
  // This is what _updateFighterGuns does when firing AAM
  secWeapon = aamWeapon;
  isSecTriggered = true;

  // Get target ID from weapon's lockedTargetId
  tgtId = secWeapon.lockedTargetId || fighter.designatedGroundTargetId || fighter.lockedTargetId || fighter.targetEnemyId || fighter.radarTargetId;
  console.log(`  tgtId from weapon lockedTargetId: ${tgtId}`);

  // Create projectile as _updateFighterGuns would
  const guidance = secWeapon.guidance || 'none';
  const pType = secWeapon.type || 'missile';
  const pSpeed = secWeapon.speed || 150;

  const proj = new Projectile({
    sourceUnitId: fighter.id,
    sourceType: fighter.type,
    targetUnitId: tgtId || null,
    team: fighter.team,
    startPosition: { x: fighter.position.x, y: fighter.position.y + 0.5, z: fighter.position.z },
    targetPosition: { x: target.position.x, y: target.position.y, z: target.position.z },
    speed: pSpeed,
    damage: secWeapon.damage || 80,
    projectileType: pType,
    category: secWeapon.category || pType,
    weaponId: secWeapon.id || null,
    warheadWeight: secWeapon.warheadWeight || 10,
    range: secWeapon.range || 1600,
    fuseType: secWeapon.fuseType || 'proximity',
    proximityRadius: (secWeapon.fuseType === 'proximity') ? 4.0 : 0,
    seekerCone: secWeapon.seekerCone || 50,
    isCruiseMissile: false,
    gravity: 0,
    velocity: {
      x: 0, y: 35.0, z: 0  // Simplified launch velocity
    },
    blastRadius: secWeapon.blastRadius || 4.0,
    guidance: guidance,
    turnRate: secWeapon.turnRate || 0,
    cep: secWeapon.cep !== undefined ? secWeapon.cep : 0,
    glideRatio: secWeapon.glideRatio || 0,
    vfxKey: secWeapon.vfxKey || 'vfx_missile_radar',
    sfxKey: secWeapon.sfxKey || 'sfx_missile_launch'
  });

  console.log(`  ✓ Projectile created:`);
  console.log(`    - id: ${proj.id}`);
  console.log(`    - guidance: ${proj.guidance}`);
  console.log(`    - targetUnitId: ${proj.targetUnitId}`);
  console.log(`    - targetPosition: (${proj.targetPosition.x}, ${proj.targetPosition.y}, ${proj.targetPosition.z})`);
  console.log(`    - seekerCone: ${proj.seekerCone}°`);

  // Step 5: Simulate projectile update with guidance
  console.log('\n--- Step 5: Projectile Guidance Update ---');

  // Simulate a few frames of guidance
  for (let frame = 0; frame < 30; frame++) {
    const dt = 1/60; // 60 FPS
    proj.update(dt, gameState);

    const dist = Math.hypot(
      proj.targetPosition.x - proj.position.x,
      proj.targetPosition.y - proj.position.y,
      proj.targetPosition.z - proj.position.z
    );

    console.log(`  Frame ${frame}: proj.pos=(${proj.position.x.toFixed(1)}, ${proj.position.y.toFixed(1)}, ${proj.position.z.toFixed(1)}), ` +
      `targetPos=(${proj.targetPosition.x}, ${proj.targetPosition.y}, ${proj.targetPosition.z}), ` +
      `dist=${dist.toFixed(1)}m, guidance=${proj.guidance}, alive=${proj.alive}`);

    if (!proj.alive) {
      console.log(`  → Projectile ${proj.alive ? 'still alive' : 'impacted'}`);
      break;
    }
  }

  // Check final state
  const finalDist = Math.hypot(
    proj.targetPosition.x - proj.position.x,
    proj.targetPosition.y - proj.position.y,
    proj.targetPosition.z - proj.position.z
  );
  console.log(`\n--- Final Result ---`);
  console.log(`  Initial distance to target: ~600m`);
  console.log(`  Final distance after guidance: ${finalDist.toFixed(1)}m`);
  console.log(`  Miss distance: ${((600 - finalDist)).toFixed(1)}m`);
  if (proj.alive && finalDist < 10) {
    console.log(`  ✓ SUCCESS: Projectile hit the target!`);
  } else if (!proj.alive) {
    console.log(`  → Projectile terminated (impacted or expired)`);
  } else {
    console.log(`  ✗ FAILURE: Projectile missed the target or guidance not working`);
  }

} else {
  console.log('  ✗ Cannot fire AAM: lockState not locked or weapon guidance not radar');
  console.log(`  lockState: ${fighter.lockState}`);
  console.log(`  activeWpn.guidance: ${aamWeapon ? aamWeapon.guidance : 'no weapon'}`);
}

console.log('\n=== End of Reproduction ===');
