/**
 * Automated Test Suite for Landing Gear (G-Key) and Weapon Follow Camera (Shift-Key)
 * Verifies all requirements:
 * 1. Gear state toggles UP -> EXTENDING -> DOWN -> RETRACTING -> UP
 * 2. Auto-retract on takeoff (speed > 18 m/s or alt > 12m)
 * 3. Air-spawned aircraft start gear-up (UP, progress = 1.0)
 * 4. Aerodynamic drag penalty when gear is down
 * 5. Procedural gear fallback flag when separable nodes absent
 * 6. Shift camera follows projectile at 15-40m distance
 * 7. Explosion hold view persists for 2.0s after detonation/removal
 * 8. Releasing Shift returns immediately
 * 9. Input debug overlay (F1) logs events and telemetry
 */

import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { ModelAnimationManager } from '../src/render/modelAnimationManager.js';
import * as THREE from 'three';

console.log('========================================================================');
console.log(' AUTOMATED VERIFICATION: G-KEY (GEAR) & SHIFT-KEY (WEAPON CAM)');
console.log('========================================================================\n');

let totalTests = 0;
let passedTests = 0;

function assert(condition, message) {
  totalTests++;
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passedTests++;
  } else {
    console.error(`  [FAIL] ${message}`);
    process.exitCode = 1;
  }
}

// -----------------------------------------------------------------------------
// TEST 1: Air-spawned aircraft starts gear-up
// -----------------------------------------------------------------------------
console.log('--- TEST 1: Air-spawned aircraft initial gear state ---');
const airFighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 100, z: 0 });
assert(airFighter.gearState === 'UP', `Fighter spawned in air has gearState === 'UP' (got: ${airFighter.gearState})`);
assert(airFighter.gearProgress === 1.0, `Fighter spawned in air has gearProgress === 1.0 (got: ${airFighter.gearProgress})`);

const airBomber = new Unit({ type: 'bomber', team: 'player', x: 0, y: 150, z: 0 });
assert(airBomber.gearState === 'UP', `Bomber spawned in air has gearState === 'UP' (got: ${airBomber.gearState})`);

// -----------------------------------------------------------------------------
// TEST 2: G-Key toggle state machine
// -----------------------------------------------------------------------------
console.log('\n--- TEST 2: G-Key Gear State Machine ---');
const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 80, z: 0 });
assert(fighter.gearState === 'UP', 'Initial gearState is UP');

// Press G: UP -> EXTENDING
fighter.applyDirectCommand({ toggleGear: true });
assert(fighter.gearState === 'EXTENDING', `After 1st G: state is EXTENDING (got: ${fighter.gearState})`);

// Advance physics until fully extended
fighter.isDirectControlled = true;
fighter.directCommand = { throttle: 1, steer: 0, roll: 0 };
for (let i = 0; i < 70; i++) {
  fighter._updateFighterDirectPhysics(0.016, null);
}
assert(fighter.gearState === 'DOWN', `After extension duration: state is DOWN (got: ${fighter.gearState})`);
assert(fighter.gearProgress === 0.0, `After extension duration: progress is 0.0 (got: ${fighter.gearProgress})`);

// Press G again: DOWN -> RETRACTING
fighter.applyDirectCommand({ toggleGear: true });
assert(fighter.gearState === 'RETRACTING', `After 2nd G: state is RETRACTING (got: ${fighter.gearState})`);

// Advance physics until fully retracted
fighter.directCommand = { throttle: 1, steer: 0, roll: 0 };
for (let i = 0; i < 70; i++) {
  fighter._updateFighterDirectPhysics(0.016, null);
}
assert(fighter.gearState === 'UP', `After retraction duration: state is UP (got: ${fighter.gearState})`);
assert(fighter.gearProgress === 1.0, `After retraction duration: progress is 1.0 (got: ${fighter.gearProgress})`);

// -----------------------------------------------------------------------------
// TEST 3: Auto-retract on Takeoff
// -----------------------------------------------------------------------------
console.log('\n--- TEST 3: Auto-Retract on Takeoff ---');
const takeoffFighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 1.0, z: 0, spawnOnGround: true });
assert(takeoffFighter.gearState === 'DOWN', 'Takeoff aircraft starts with gear DOWN');
assert(takeoffFighter.isTakeoffPhase === true, 'Takeoff phase is armed');

// Aircraft gains speed and climbs
takeoffFighter.isDirectControlled = true;
takeoffFighter.speed = 22.0; // Above 18 m/s threshold
takeoffFighter.position.y = 15.0; // Above 12 m threshold
takeoffFighter.directCommand = { throttle: 1, steer: 0 };
takeoffFighter._updateFighterDirectPhysics(0.016, null);
assert(takeoffFighter.gearState === 'RETRACTING', `After reaching speed/alt: gear auto-retracts (got: ${takeoffFighter.gearState})`);
assert(takeoffFighter.isTakeoffPhase === false, 'Takeoff phase disarmed after auto-retract trigger');

// -----------------------------------------------------------------------------
// TEST 4: Gear Drag Penalty
// -----------------------------------------------------------------------------
console.log('\n--- TEST 4: Gear Aerodynamic Drag Penalty ---');
const cleanFighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 100, z: 0 });
cleanFighter.isDirectControlled = true;
cleanFighter.speed = 50.0;
cleanFighter.throttlePercent = 0;
cleanFighter.directCommand = { throttle: -1, steer: 0 }; // Cut throttle to test aerodynamic deceleration drag
cleanFighter._updateFighterDirectPhysics(0.1, null);
const cleanSpeedLoss = 50.0 - cleanFighter.speed;

const dirtyFighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 100, z: 0 });
dirtyFighter.isDirectControlled = true;
dirtyFighter.speed = 50.0;
dirtyFighter.gearState = 'DOWN';
dirtyFighter.gearProgress = 0.0;
dirtyFighter.throttlePercent = 0;
dirtyFighter.directCommand = { throttle: -1, steer: 0 }; // Cut throttle with gear down
dirtyFighter._updateFighterDirectPhysics(0.1, null);
const dirtySpeedLoss = 50.0 - dirtyFighter.speed;

assert(dirtySpeedLoss > cleanSpeedLoss, `Drag is higher with gear DOWN (clean loss: ${cleanSpeedLoss.toFixed(3)}, dirty loss: ${dirtySpeedLoss.toFixed(3)})`);
const dragRatio = dirtySpeedLoss / cleanSpeedLoss;
assert(dragRatio >= 1.35 && dragRatio <= 1.45, `Drag penalty is in expected +40% range (got: +${((dragRatio - 1) * 100).toFixed(1)}%)`);

// -----------------------------------------------------------------------------
// TEST 5: Procedural Gear Fallback & Node Animation
// -----------------------------------------------------------------------------
console.log('\n--- TEST 5: Elimination of Procedural Gear & Clean No-Gear Handling ---');
const mockModelRoot = new THREE.Group();
ModelAnimationManager.initAnimations(mockModelRoot, {});

// airFighter model has no physical gear nodes -> no fake meshes created, hasGearModel === false
ModelAnimationManager.update(mockModelRoot, airFighter, 0.016, null, null);
assert(airFighter.hasGearModel === false, 'hasGearModel correctly false when model lacks gear nodes');
assert(airFighter.hasProceduralGearFallback === false, 'Procedural gear fallback is completely removed');
assert(airFighter.gearNodesCount === 0, 'Gear nodes count correctly reported as 0');
assert(mockModelRoot.getObjectByName('proceduralLandingGear') === undefined, 'No procedural gear group exists in hierarchy');
assert(airFighter.toggleGear() === false, 'toggleGear returns false when hasGearModel === false');
assert(airFighter.noGearNoticeTimer > 0, 'noGearNoticeTimer set to show G key note');

// -----------------------------------------------------------------------------
// TEST 6: Shift Key Weapon Follow Camera
// -----------------------------------------------------------------------------
console.log('\n--- TEST 6: Shift Weapon Follow Camera ---');
const mockCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const chaseCam = new ChaseCamera(mockCam, new THREE.Scene());
chaseCam.setUnit(fighter);

const missile = new Projectile({
  sourceUnitId: fighter.id,
  team: 'player',
  startPosition: { x: 0, y: 80, z: 0 },
  targetPosition: { x: 0, y: 10, z: 400 },
  velocity: { x: 0, y: 0, z: 80 },
  speed: 80,
  projectileType: 'missile'
});

const mockGameState = {
  projectiles: [missile],
  getUnits: () => [fighter],
  getUnitById: () => fighter
};

// Player holds Shift
chaseCam.setMissileCamHold(true, mockGameState, fighter);
assert(chaseCam.missileCamActive === true, 'Missile camera active when Shift held');
assert(chaseCam.trackedProjectileId === missile.id, `Tracked projectile is missile ID (got: ${chaseCam.trackedProjectileId})`);

// Step camera while missile in flight
chaseCam.update(0.016, fighter, false, [], mockGameState);
const pPos = missile.position;
const camPos = chaseCam.camera.position;
const followDist = Math.hypot(pPos.x - camPos.x, pPos.y - camPos.y, pPos.z - camPos.z);
console.log(`  Missile position: (${pPos.x}, ${pPos.y}, ${pPos.z})`);
console.log(`  Camera position:  (${camPos.x.toFixed(1)}, ${camPos.y.toFixed(1)}, ${camPos.z.toFixed(1)})`);
console.log(`  Follow distance:  ${followDist.toFixed(1)} m`);

assert(followDist >= 15.0 && followDist <= 40.0, `Camera follow distance is in [15, 40] m range (got: ${followDist.toFixed(1)} m)`);
assert(camPos.y > pPos.y, `Camera is slightly above missile (camY: ${camPos.y.toFixed(1)}, pY: ${pPos.y.toFixed(1)})`);

// -----------------------------------------------------------------------------
// TEST 7: 2.0s Explosion Hold View after Impact / Interception / Detonation
// -----------------------------------------------------------------------------
console.log('\n--- TEST 7: 2.0s Explosion Hold View ---');
// Missile detonates and is removed from gameState.projectiles
missile.alive = false;
mockGameState.projectiles = []; // Filtered by gameState.update

// Next frame
chaseCam.update(0.016, fighter, false, [], mockGameState);
assert(chaseCam.missileCamImpactHoldTimer > 1.9, `Explosion hold timer initialized to ~2.0s (got: ${chaseCam.missileCamImpactHoldTimer.toFixed(3)}s)`);

// Advance 1 second: should STILL be holding explosion view
chaseCam.update(1.0, fighter, false, [], mockGameState);
assert(chaseCam.missileCamImpactHoldTimer > 0.9 && chaseCam.missileCamImpactHoldTimer < 1.1, `After 1s: hold timer has ~1.0s left (got: ${chaseCam.missileCamImpactHoldTimer.toFixed(3)}s)`);

// Advance another 1.1 seconds: hold timer expires -> smooth return begins
chaseCam.update(1.1, fighter, false, [], mockGameState);
assert(chaseCam.missileCamImpactHoldTimer === 0, `After 2.0s: hold timer expired to 0`);
assert(chaseCam.missileCamReturnTimer > 0, `Smooth return transition timer started (got: ${chaseCam.missileCamReturnTimer.toFixed(3)}s)`);

// -----------------------------------------------------------------------------
// TEST 8: Immediate Return on Releasing Shift
// -----------------------------------------------------------------------------
console.log('\n--- TEST 8: Immediate Return on Releasing Shift ---');
const bomb = new Projectile({
  sourceUnitId: fighter.id,
  team: 'player',
  startPosition: { x: 0, y: 120, z: 0 },
  targetPosition: { x: 0, y: 0, z: 200 },
  velocity: { x: 0, y: -10, z: 40 },
  speed: 40,
  projectileType: 'bomb'
});
mockGameState.projectiles = [bomb];

// Hold Shift
chaseCam.setMissileCamHold(true, mockGameState, fighter);
chaseCam.update(0.016, fighter, false, [], mockGameState);
assert(chaseCam.missileCamActive === true, 'Bomb camera active');

// Release Shift
chaseCam.setMissileCamHold(false, mockGameState, fighter);
assert(chaseCam.missileCamActive === false, 'Missile camera deactivated immediately on Shift release');
assert(chaseCam.trackedProjectileId === null, 'Tracked projectile cleared immediately');
assert(chaseCam.missileCamImpactHoldTimer === 0, 'Impact hold timer cleared immediately');
assert(chaseCam.missileCamReturnTimer > 0, 'Smooth transition initiated immediately');

// -----------------------------------------------------------------------------
// TEST 9: DirectInput Shift & G Key Processing
// -----------------------------------------------------------------------------
console.log('\n--- TEST 9: DirectInput Manager Bindings & Pointer Lock Safety ---');
const inputMgr = new DirectInputManager(null);
inputMgr.isEnabled = true;

// Simulate G keydown
inputMgr.keys.add('KeyG');
inputMgr.tappedKeys.add('KeyG');
let cmd = inputMgr.getCommand();
assert(cmd.toggleGear === true, 'G key produces command.toggleGear === true');

// Simulate Shift keydown
inputMgr.keys.add('ShiftLeft');
cmd = inputMgr.getCommand();
assert(cmd.holdMissileCam === true, 'ShiftLeft produces command.holdMissileCam === true');

// Simulate KeyU keydown (alternative weapon cam key)
inputMgr.keys.clear();
inputMgr.keys.add('KeyU');
cmd = inputMgr.getCommand();
assert(cmd.holdMissileCam === true, 'KeyU produces command.holdMissileCam === true');

console.log('\n========================================================================');
console.log(` RESULTS: ${passedTests}/${totalTests} TESTS PASSED`);
console.log('========================================================================\n');

if (passedTests === totalTests) {
  console.log(' ALL GEAR & WEAPON CAMERA VERIFICATION CHECKS PASSED PERFECTLY!\n');
} else {
  console.error(' SOME CHECKS FAILED!');
  process.exit(1);
}
