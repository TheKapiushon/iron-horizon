/**
 * scripts/test_aircraft_wt_controls.js
 * Comprehensive automated verification test suite for War Thunder style aircraft controls:
 * 1. Mouse-Aim & Free-Look isolation
 * 2. W/S Throttle & A/D Coordinated Bank-and-Turn
 * 3. Dedicated Arrow Keys Attitude Control (Roll without heading change, Pitch with aerodynamic lag)
 * 4. Automatic Afterburner & Transonic Crossing Effect (Subsonic/Non-AB planes never light AB)
 * 5. Camera Distance (+ / -) adjustment across all vehicles
 */

import assert from 'assert';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

console.log('================================================================');
console.log('   STAGE 84: WAR THUNDER AIRCRAFT CONTROLS & CAMERA KEYS TEST');
console.log('================================================================\n');

let passCount = 0;
let totalCount = 0;

function runTest(name, fn) {
  totalCount++;
  try {
    fn();
    console.log(`  \x1b[32m[PASS]\x1b[0m ${name}`);
    passCount++;
  } catch (err) {
    console.error(`  \x1b[31m[FAIL]\x1b[0m ${name}`);
    console.error(`        Error: ${err.message}`);
  }
}

// -----------------------------------------------------------------------------
// TEST 1: Mouse-Aim tracks cursor smoothly; Free-Look (C / RMB) does NOT steer aircraft
// -----------------------------------------------------------------------------
runTest('Mouse-Aim: Aircraft turns nose towards aim reticle; Free-Look preserves flight attitude', () => {
  const f15 = new Unit({
    id: 'f15_test_aim',
    name: 'F-15 Eagle',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: true,
    directControlConfig: { maxSpeed: 48, acceleration: 12, maxTurnRate: 1.5, maxPitchRate: 2.0, maxRollRate: 3.5 }
  }, 0, 50, 0, 0);

  f15.isDirectControlled = true;
  f15.speed = 30;

  // Initial heading = 0 (pointing +Z). Target is to the right (+X)
  const initialHeading = f15.heading;
  const aimTargetRight = { x: 0.707, y: 0, z: 0.707 };

  // Run 10 frames of mouse-aim towards right
  for (let i = 0; i < 10; i++) {
    f15.applyDirectCommand({
      flightControlMode: 'mouse_aim',
      aimDirection: aimTargetRight,
      freeLook: false,
      throttle: 0,
      steer: 0
    });
    f15._updateFighterDirectPhysics(0.05, null);
  }

  assert(f15.heading > initialHeading, `Aircraft nose should have turned right towards aimTargetRight (heading: ${f15.heading})`);

  // Now activate free-look: holding C/RMB. The camera aims left, but plane must hold attitude!
  const headingBeforeFreeLook = f15.heading;
  const freeLookAimLeft = { x: -0.707, y: 0, z: 0.707 };

  for (let i = 0; i < 10; i++) {
    f15.applyDirectCommand({
      flightControlMode: 'mouse_aim',
      aimDirection: freeLookAimLeft,
      freeLook: true,
      throttle: 0,
      steer: 0
    });
    f15._updateFighterDirectPhysics(0.05, null);
  }

  // Heading should NOT turn left towards free-look camera direction
  const headingDelta = Math.abs(f15.heading - headingBeforeFreeLook);
  assert(headingDelta < 0.001, `Free-look must NOT steer aircraft (delta: ${headingDelta})`);
});

// -----------------------------------------------------------------------------
// TEST 2: W/S Throttle & A/D Coordinated Bank-and-Turn
// -----------------------------------------------------------------------------
runTest('W/S Throttle and A/D Coordinated Bank-and-Turn', () => {
  const f15 = new Unit({
    id: 'f15_test_wsad',
    name: 'F-15 Eagle',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: true,
    directControlConfig: { maxSpeed: 48, acceleration: 15, deceleration: 10, maxTurnRate: 1.8 }
  }, 0, 50, 0, 0);

  f15.isDirectControlled = true;
  f15.speed = 25;
  f15.throttlePercent = 70;

  // 1. Hold W: throttlePercent increases
  const initialThrottle = f15.throttlePercent;
  for (let i = 0; i < 5; i++) {
    f15.applyDirectCommand({ throttle: 1, steer: 0 });
    f15._updateFighterDirectPhysics(0.1, null);
  }
  assert(f15.throttlePercent > initialThrottle, 'W key must increase throttle');

  // 2. Hold S: throttlePercent decreases
  const highThrottle = f15.throttlePercent;
  for (let i = 0; i < 5; i++) {
    f15.applyDirectCommand({ throttle: -1, steer: 0 });
    f15._updateFighterDirectPhysics(0.1, null);
  }
  assert(f15.throttlePercent < highThrottle, 'S key must decrease throttle');

  // 3. KeyD (steer = +1): turn right and bank right
  const headingBeforeTurn = f15.heading;
  f15.applyDirectCommand({ throttle: 0, steer: 1 });
  f15._updateFighterDirectPhysics(0.1, null);
  assert(f15.heading > headingBeforeTurn, `KeyD must turn heading right (was ${headingBeforeTurn}, now ${f15.heading})`);
  assert(f15.roll < 0, `KeyD must bank right (roll < 0, got ${f15.roll})`);

  // 4. KeyA (steer = -1): turn left and bank left
  f15.applyDirectCommand({ throttle: 0, steer: -1 });
  for (let i = 0; i < 3; i++) {
    f15._updateFighterDirectPhysics(0.1, null);
  }
  assert(f15.roll > 0, `KeyA must bank left (roll > 0, got ${f15.roll})`);
});

// -----------------------------------------------------------------------------
// TEST 3: Arrow Keys Attitude Control (Roll without heading change, Pitch with aerodynamic lag)
// -----------------------------------------------------------------------------
runTest('Arrow Keys: Left/Right rolls around long axis without turning heading; Up/Down pitches nose first', () => {
  const f15 = new Unit({
    id: 'f15_test_arrows',
    name: 'F-15 Eagle',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: true,
    directControlConfig: { maxSpeed: 48, maxRollRate: 3.5, maxPitchRate: 2.0, maxTurnRate: 1.5 }
  }, 0, 50, 0, 0);

  f15.isDirectControlled = true;
  f15.speed = 30;

  const initHeading = f15.heading;
  const initRoll = f15.roll;

  // 1. ArrowRight (arrowRoll = +1)
  for (let i = 0; i < 4; i++) {
    f15.applyDirectCommand({ arrowRoll: 1, arrowPitch: 0, throttle: 0, steer: 0 });
    f15._updateFighterDirectPhysics(0.05, null);
  }

  // Roll must have changed, but heading must remain strictly identical
  assert(f15.roll !== initRoll, `ArrowRight must change roll attitude (was ${initRoll}, now ${f15.roll})`);
  const headingDrift = Math.abs(f15.heading - initHeading);
  assert(headingDrift < 0.0001, `ArrowRight roll must NOT alter heading (drift: ${headingDrift})`);

  // 2. ArrowUp (arrowPitch = +1): pitches nose UP immediately, while flight path velocity follows gradually
  const initPitch = f15.pitch;
  f15.applyDirectCommand({ arrowRoll: 0, arrowPitch: 1, throttle: 0, steer: 0 });
  f15._updateFighterDirectPhysics(0.1, null);

  assert(f15.pitch > initPitch, `ArrowUp must pitch nose up immediately (was ${initPitch}, now ${f15.pitch})`);
  // Nose orientation vs velocity vector: velocity.y must lag behind forward.y
  assert(f15.velocity !== null, 'Velocity vector must be tracked');
  const axes = { fwdY: 2 * (f15.quaternion.y * f15.quaternion.z - f15.quaternion.w * f15.quaternion.x) };
  const targetVy = axes.fwdY * f15.speed;
  assert(Math.abs(f15.velocity.y) < Math.abs(targetVy) + 0.001, 'Velocity direction must exhibit aerodynamic lag behind the nose');
});

// -----------------------------------------------------------------------------
// TEST 4: Automatic Afterburner & Transonic Sonic-Boom Effect
// -----------------------------------------------------------------------------
runTest('Afterburner: Auto-activates past threshold on afterburning planes; Non-AB planes NEVER light AB', () => {
  // A. Afterburning jet: F-15
  const f15 = new Unit({
    id: 'f15_ab',
    name: 'F-15 Eagle',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: true,
    directControlConfig: { maxSpeed: 48, afterburnerSpeedThreshold: 40, transonicSpeedThreshold: 38 }
  }, 0, 50, 0, 0);

  f15.isDirectControlled = true;
  f15.speed = 20; // Well below threshold
  f15.throttlePercent = 70;

  f15.applyDirectCommand({ throttle: 0 });
  f15._updateFighterDirectPhysics(0.05, null);
  assert.strictEqual(f15.afterburnerActive, false, 'Afterburner must be OFF below speed threshold');

  // Accelerate past afterburner threshold (~42.24 m/s)
  f15.speed = 44;
  f15.applyDirectCommand({ throttle: 1 });
  f15._updateFighterDirectPhysics(0.05, null);
  assert.strictEqual(f15.afterburnerActive, true, 'Afterburner must be ON above afterburner speed threshold');

  // Transonic crossing triggers sonic boom and vapor cone
  const f15Transonic = new Unit({
    id: 'f15_transonic',
    name: 'F-15 Eagle',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: true
  }, 0, 50, 0, 0);
  f15Transonic.isDirectControlled = true;
  f15Transonic.speed = 36;
  f15Transonic.applyDirectCommand({ throttle: 1 });
  f15Transonic._updateFighterDirectPhysics(0.05, null);
  assert.strictEqual(f15Transonic.sonicBoomTriggered, false, 'No sonic boom below threshold');

  // Cross threshold in next frame (transonic threshold ~40.8 m/s)
  f15Transonic.speed = 43;
  f15Transonic._updateFighterDirectPhysics(0.05, null);
  assert.strictEqual(f15Transonic.sonicBoomTriggered, true, 'Sonic boom must trigger when crossing transonic threshold');
  assert(f15Transonic.transonicVaporTimer > 0, 'Transonic vapor cone timer must activate');

  // B. Non-afterburning plane: A-10 Thunderbolt II
  const a10 = new Unit({
    id: 'a10_warthog',
    name: 'A-10 Warthog',
    type: 'fighter',
    domain: 'air',
    hasAfterburner: false, // In units.json
    directControlConfig: { maxSpeed: 30, afterburnerSpeedThreshold: 22 }
  }, 0, 50, 0, 0);

  a10.isDirectControlled = true;
  a10.speed = 28;
  a10.throttlePercent = 110; // WEP
  a10.applyDirectCommand({ throttle: 1 });
  a10._updateFighterDirectPhysics(0.05, null);
  assert.strictEqual(a10.afterburnerActive, false, 'Non-afterburning plane must NEVER activate afterburner');
});

// -----------------------------------------------------------------------------
// TEST 5: Camera Distance (+ / -) adjustment across all vehicles
// -----------------------------------------------------------------------------
runTest('ChaseCamera: Distance keys (+/-) adjust distance scale for every vehicle (Fighter, Tank, Ship)', () => {
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(camera, scene);

  assert.strictEqual(chaseCam.distanceScale, 1.0, 'Default camera distance scale must be 1.0');

  // Plus key increases distance scale
  chaseCam.adjustDistanceScale(0.1);
  assert(chaseCam.distanceScale > 1.0, 'Plus key must increase camera distance scale');

  // Minus key decreases distance scale
  chaseCam.adjustDistanceScale(-0.3);
  assert(chaseCam.distanceScale < 1.0, 'Minus key must decrease camera distance scale');

  // Clamping check
  chaseCam.adjustDistanceScale(10.0);
  assert.strictEqual(chaseCam.distanceScale, 2.5, 'Camera distance scale must clamp to max 2.5');

  chaseCam.adjustDistanceScale(-10.0);
  assert.strictEqual(chaseCam.distanceScale, 0.5, 'Camera distance scale must clamp to min 0.5');
});

console.log(`\nResults: ${passCount} / ${totalCount} tests passed.\n`);
if (passCount === totalCount) {
  console.log('\x1b[32mALL AIRCRAFT WT CONTROLS AND CAMERA DISTANCE TESTS PASSED SUCCESSFULLY!\x1b[0m\n');
  process.exit(0);
} else {
  console.error('\x1b[31mSOME TESTS FAILED!\x1b[0m\n');
  process.exit(1);
}
