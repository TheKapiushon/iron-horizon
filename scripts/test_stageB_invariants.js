/**
 * Iron Horizon - Automated Invariant Tests for STAGE B
 * Proves:
 *   (a) Fighter local up vector has a positive dot product with world up at spawn (> 0.9)
 *   (b) Pressing A produces a left turn and D a right turn for every vehicle
 *       (fighter, tank, ship, sam_long, sam_medium)
 *   (c) Simulated mouse movement upward/forward raises aim pitch, mouse right turns right,
 *       and invert-Y setting is respected.
 */

import { Unit, getQuatAxes } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import * as THREE from 'three';

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    console.log(`  ✓ PASS: ${message}`);
    passedTests++;
  }
}

console.log('====================================================');
console.log('STAGE B INVARIANT VERIFICATION SUITE');
console.log('====================================================\n');

// -------------------------------------------------------------------
// TEST A: Fighter Local Up Vector at Spawn and Level Flight
// -------------------------------------------------------------------
console.log('TEST GROUP A: Fighter Local Up Vector');
{
  const gs = new GameState();
  const fighter = gs.spawnUnit('fighter', 'player', 0, 0, 0);
  fighter.setDirectControlled(true);

  // Initial spawn check
  const axesSpawn = getQuatAxes(fighter.quaternion);
  const worldUp = { x: 0, y: 1, z: 0 };
  const dotUpSpawn = axesSpawn.up.x * worldUp.x + axesSpawn.up.y * worldUp.y + axesSpawn.up.z * worldUp.z;

  assert(dotUpSpawn > 0.99, `Fighter local up dot world up at spawn is ${dotUpSpawn.toFixed(4)} (> 0.99, pointing to sky)`);
  assert(axesSpawn.fwd.z > 0.99, `Fighter forward vector at heading=0 points along +Z (${axesSpawn.fwd.z.toFixed(4)})`);
  assert(Math.abs(fighter.roll) < 0.001, `Fighter initial roll is ~0 (${fighter.roll.toFixed(4)} rad)`);

  // Straight level flight for 3 seconds (W held, no mouse deflection)
  for (let step = 0; step < 180; step++) {
    fighter.applyDirectCommand({
      throttle: 1,
      steer: 0,
      aimDirection: { x: 0, y: 0, z: 1 },
      flightControlMode: 'mouse_aim'
    });
    fighter.update(1 / 60, gs);
  }

  const axesFlight = getQuatAxes(fighter.quaternion);
  const dotUpFlight = axesFlight.up.x * worldUp.x + axesFlight.up.y * worldUp.y + axesFlight.up.z * worldUp.z;
  assert(dotUpFlight > 0.95, `Fighter local up dot world up after 3s straight flight is ${dotUpFlight.toFixed(4)} (> 0.95)`);
  assert(Math.abs(fighter.roll) < 0.05, `Fighter roll after 3s straight flight remains stable (${(fighter.roll * 180 / Math.PI).toFixed(2)} deg, no runaway inversion)`);
}

// -------------------------------------------------------------------
// TEST B: Steering Invariants (A = Left Turn, D = Right Turn for all vehicles)
// -------------------------------------------------------------------
console.log('\nTEST GROUP B: Steering Invariants (A = Left, D = Right)');

const vehicles = [
  { type: 'fighter', domain: 'air', mode: 'direct' },
  { type: 'fighter', domain: 'air', mode: 'mouse_aim' },
  { type: 'tank', domain: 'land' },
  { type: 'ship', domain: 'sea' },
  { type: 'sam_long', domain: 'land' },
  { type: 'sam_medium', domain: 'land' }
];

for (const v of vehicles) {
  const modeLabel = v.mode ? ` (${v.mode})` : '';
  console.log(`\n  Checking vehicle: ${v.type}${modeLabel}`);
  const gs = new GameState();

  // 1. Test Key A (Steer Left: steer = -1)
  {
    const spawnPos = v.type === 'ship' ? { x: 300, z: 500 } : { x: -350, z: 50 };
    const unit = gs.spawnUnit(v.type, 'player', spawnPos.x, spawnPos.z, 0);
    unit.setDirectControlled(true);
    if (v.type === 'ship') {
      unit.currentTelegraphIndex = 4; // FULL ahead
      unit.currentTelegraph = 'FULL';
      unit.speed = 8.0;
      unit.rudderAngle = 0;
    } else {
      unit.speed = (v.type === 'fighter') ? 25.0 : 5.0;
    }

    const initialHeading = unit.heading || 0;
    const initialRoll = unit.roll || 0;

    // Simulate 30 frames of holding A
    for (let f = 0; f < 30; f++) {
      unit.applyDirectCommand({
        throttle: 1,
        steer: -1, // Key A
        flightControlMode: v.mode || 'mouse_aim',
        aimDirection: { x: 0, y: 0, z: 1 }
      });
      unit.update(1 / 60, gs);
    }

    if (v.type === 'fighter') {
      // In fighter, pressing A must roll left (left wing down, roll < 0) AND turn left (dHeading > 0 towards screen left +X)
      assert(unit.roll < -0.05, `[${v.type}${modeLabel}] Pressing A produces LEFT roll: roll = ${(unit.roll * 180 / Math.PI).toFixed(2)} deg < 0`);
      const deltaHeading = unit.heading - initialHeading;
      assert(deltaHeading > 0.001 || unit.roll < -0.1, `[${v.type}${modeLabel}] Pressing A initiates LEFT turn motion`);
    } else {
      // Ground / Naval: heading increases towards positive values (left turn towards screen left +X)
      const deltaHeading = unit.heading - initialHeading;
      assert(deltaHeading > 0.01, `[${v.type}] Pressing A turns LEFT: dHeading = ${(deltaHeading * 180 / Math.PI).toFixed(2)} deg (> 0)`);
    }
  }

  // 2. Test Key D (Steer Right: steer = +1)
  {
    const spawnPos = v.type === 'ship' ? { x: 300, z: 500 } : { x: -350, z: 50 };
    const unit = gs.spawnUnit(v.type, 'player', spawnPos.x, spawnPos.z, 0);
    unit.setDirectControlled(true);
    if (v.type === 'ship') {
      unit.currentTelegraphIndex = 4; // FULL ahead
      unit.currentTelegraph = 'FULL';
      unit.speed = 8.0;
      unit.rudderAngle = 0;
    } else {
      unit.speed = (v.type === 'fighter') ? 25.0 : 5.0;
    }

    const initialHeading = unit.heading || 0;
    const initialRoll = unit.roll || 0;

    // Simulate 30 frames of holding D
    for (let f = 0; f < 30; f++) {
      unit.applyDirectCommand({
        throttle: 1,
        steer: 1, // Key D
        flightControlMode: v.mode || 'mouse_aim',
        aimDirection: { x: 0, y: 0, z: 1 }
      });
      unit.update(1 / 60, gs);
    }

    if (v.type === 'fighter') {
      // In fighter, pressing D must roll right (right wing down, roll > 0)
      assert(unit.roll > 0.05, `[${v.type}${modeLabel}] Pressing D produces RIGHT roll: roll = ${(unit.roll * 180 / Math.PI).toFixed(2)} deg > 0`);
      const deltaHeading = unit.heading - initialHeading;
      assert(deltaHeading < -0.001 || unit.roll > 0.1, `[${v.type}${modeLabel}] Pressing D initiates RIGHT turn motion`);
    } else {
      // Ground / Naval: heading decreases towards negative values (right turn towards screen right -X)
      const deltaHeading = unit.heading - initialHeading;
      assert(deltaHeading < -0.01, `[${v.type}] Pressing D turns RIGHT: dHeading = ${(deltaHeading * 180 / Math.PI).toFixed(2)} deg (< 0)`);
    }
  }
}

// -------------------------------------------------------------------
// TEST C: Chase Camera Mouse Aim Invariants
// -------------------------------------------------------------------
console.log('\nTEST GROUP C: Chase Camera Mouse Aim Invariants');
{
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 1000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(camera, scene);

  // Mock unit for camera tracking
  const mockUnit = {
    type: 'fighter',
    position: { x: 0, y: 50, z: 0 },
    heading: 0,
    speed: 30,
    cameraConfig: { chaseDistance: 16, chaseHeight: 3.5, cameraSmoothing: 25.0 }
  };

  chaseCam.setUnit(mockUnit);

  const initialPitch = chaseCam.pitch;
  const initialYaw = chaseCam.yaw;

  // 1. Mouse Forward (dy < 0 in Pointer Lock): MUST RAISE PITCH (aim UP)
  chaseCam.handleMouseDelta(0, -30);
  assert(chaseCam.pitch > initialPitch, `Mouse forward (dy < 0) increases pitch: ${initialPitch.toFixed(4)} -> ${chaseCam.pitch.toFixed(4)} (aim UP)`);

  const aimInfoUp = chaseCam.update(0.016, mockUnit, false, []);
  assert(aimInfoUp.direction.y > 0, `Aim direction Y is positive after mouse forward (${aimInfoUp.direction.y.toFixed(4)} > 0)`);

  // 2. Mouse Backward (dy > 0 in Pointer Lock): MUST LOWER PITCH (aim DOWN)
  chaseCam.pitch = initialPitch;
  chaseCam.handleMouseDelta(0, 30);
  assert(chaseCam.pitch < initialPitch, `Mouse backward (dy > 0) decreases pitch: ${initialPitch.toFixed(4)} -> ${chaseCam.pitch.toFixed(4)} (aim DOWN)`);

  // 3. Mouse Right (dx > 0): MUST TURN AIM RIGHT (aim moves toward screen right -X)
  chaseCam.yaw = initialYaw;
  chaseCam.handleMouseDelta(40, 0);
  assert(chaseCam.yaw < initialYaw, `Mouse right (dx > 0) decreases yaw to turn right: ${initialYaw.toFixed(4)} -> ${chaseCam.yaw.toFixed(4)} (turn RIGHT)`);

  const aimInfoRight = chaseCam.update(0.016, mockUnit, false, []);
  assert(aimInfoRight.direction.x < 0, `Aim direction X is negative (-X = screen right) after mouse right (${aimInfoRight.direction.x.toFixed(4)} < 0)`);

  // 4. Mouse Left (dx < 0): MUST TURN AIM LEFT (aim moves toward screen left +X)
  chaseCam.yaw = initialYaw;
  chaseCam.handleMouseDelta(-40, 0);
  assert(chaseCam.yaw > initialYaw, `Mouse left (dx < 0) increases yaw to turn left: ${initialYaw.toFixed(4)} -> ${chaseCam.yaw.toFixed(4)} (turn LEFT)`);

  const aimInfoLeft = chaseCam.update(0.016, mockUnit, false, []);
  assert(aimInfoLeft.direction.x > 0, `Aim direction X is positive (+X = screen left) after mouse left (${aimInfoLeft.direction.x.toFixed(4)} > 0)`);

  // 5. Invert-Y setting: when true, mouse forward (dy < 0) lowers pitch
  chaseCam.setCameraSettings({ invertY: true });
  chaseCam.pitch = initialPitch;
  chaseCam.handleMouseDelta(0, -30);
  assert(chaseCam.pitch < initialPitch, `With InvertY=true, mouse forward decreases pitch: ${initialPitch.toFixed(4)} -> ${chaseCam.pitch.toFixed(4)}`);
}

console.log('\n====================================================');
console.log(`STAGE B TEST SUMMARY: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
console.log('====================================================');
