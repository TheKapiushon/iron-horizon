/**
 * scripts/test_camera_relative_wasd.js
 * Verification test suite for War Thunder style camera-relative movement scheme across ALL vehicles:
 * 1. Mouse delta strictly rotates camera (free orbit) and NEVER affects vehicle heading.
 * 2. W/A/S/D act relative to camera view angle (camYaw): W=camYaw, A=camYaw-90°, D=camYaw+90°, W+A=camYaw-45°, W+D=camYaw+45°.
 * 3. Vehicles turn toward desired heading at their authentic limited rates:
 *    - Aircraft: coordinated bank-and-turn within G and bank limits.
 *    - Tank: hull pivot/steer.
 *    - Ship: hydrodynamic rudder turn with inertia.
 *    - SAM: Ackermann wheeled kinematics when rolling, zero pivot when stopped.
 * 4. With NO key pressed, vehicle strictly maintains current heading.
 * 5. 180-degree heading reversal handled smoothly without flipping or NaN.
 * 6. Recenter camera key (KeyC) resets camera yaw directly behind the vehicle.
 */

import assert from 'assert';
import * as THREE from 'three';
import { Unit, normalizeAngle } from '../src/core/unit.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { DirectInputManager } from '../src/render/directInput.js';

console.log('================================================================');
console.log('  STAGE: CAMERA-RELATIVE WASD & WAR THUNDER ORBIT VERIFICATION');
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

// Mock mockScene & mockThreeCamera for ChaseCamera
function createMockCamera() {
  const threeCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(threeCam, scene);
  return { threeCam, scene, chaseCam };
}

function setDirectControl(unit, cmd) {
  unit.isDirectControlled = true;
  unit.directCommand = cmd;
}

// -----------------------------------------------------------------------------
// TEST SUITE 1: Mouse delta only rotates camera; vehicle heading is UNTOUCHED
// -----------------------------------------------------------------------------
console.log('--- TEST SUITE 1: Mouse Orbit Invariant (No Heading Effect) ---');

const vehicleTypes = [
  { type: 'fighter', domain: 'air' },
  { type: 'bomber', domain: 'air' },
  { type: 'tank', domain: 'ground' },
  { type: 'ship', domain: 'sea' },
  { type: 's-400', domain: 'ground', isSam: true }
];

vehicleTypes.forEach(({ type, domain, isSam }) => {
  runTest(`[${type}] Mouse movement rotates camera yaw/pitch, leaves vehicle heading strictly unchanged`, () => {
    const unit = new Unit({
      id: `test_${type}`,
      type,
      domain,
      isSam: Boolean(isSam),
      position: { x: 100, y: (domain === 'air' ? 50 : 0), z: 100 },
      heading: 0.50, // Initial heading ~28.6 degrees
      speed: 15.0
    });

    const { chaseCam } = createMockCamera();
    chaseCam.yaw = 0.50;
    chaseCam.pitch = 0.20;

    const initialUnitHeading = unit.heading;
    const initialCamYaw = chaseCam.yaw;

    // Simulate mouse movements (large mouse look gestures)
    chaseCam.handleMouseDelta(150, -80);
    assert.notStrictEqual(chaseCam.yaw, initialCamYaw, 'Camera yaw should change on mouse movement');
    assert.strictEqual(unit.heading, initialUnitHeading, 'Vehicle heading MUST remain completely unaffected by mouse delta');

    // Run direct physics step with hands-off input
    unit.isDirectControlled = true;
    unit.directCommand = {
      throttle: 0,
      steer: 0,
      hasHeadingCommand: false,
      desiredHeading: null,
      aimDirection: { x: Math.sin(chaseCam.yaw), y: 0, z: Math.cos(chaseCam.yaw) }
    };

    unit.update(0.05, { getUnits: () => [unit], selectedUnitId: unit.id });
    assert.strictEqual(unit.heading, initialUnitHeading, 'Direct physics step must not steer vehicle nose towards mouse look');
  });
});

// -----------------------------------------------------------------------------
// TEST SUITE 2: DirectInput Camera-Relative WASD Angle Mapping
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 2: DirectInput Camera-Relative Heading Mapping ---');

runTest('Camera rotated 90° East (camYaw = +π/2): W, A, D, W+A, W+D desired headings', () => {
  const input = new DirectInputManager(null);
  const camYaw = Math.PI / 2; // Looking East (+X)

  // W: forward toward camera view -> +π/2
  input.keys.clear();
  input.keys.add('KeyW');
  let cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - Math.PI / 2)) < 0.001, `W should give camYaw (+π/2), got: ${cmd.desiredHeading}`);

  // A: left of camera view -> camYaw - π/2 = 0 (North)
  input.keys.clear();
  input.keys.add('KeyA');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - 0)) < 0.001, `A should give 0 (North), got: ${cmd.desiredHeading}`);

  // D: right of camera view -> camYaw + π/2 = π (South)
  input.keys.clear();
  input.keys.add('KeyD');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - Math.PI)) < 0.001 || Math.abs(normalizeAngle(cmd.desiredHeading - (-Math.PI))) < 0.001, `D should give π (South), got: ${cmd.desiredHeading}`);

  // W + A: forward-left -> camYaw - π/4 = π/4 (+45° North-East)
  input.keys.clear();
  input.keys.add('KeyW');
  input.keys.add('KeyA');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - Math.PI / 4)) < 0.001, `W+A should give π/4, got: ${cmd.desiredHeading}`);

  // W + D: forward-right -> camYaw + π/4 = 3π/4 (+135° South-East)
  input.keys.clear();
  input.keys.add('KeyW');
  input.keys.add('KeyD');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - (3 * Math.PI / 4))) < 0.001, `W+D should give 3π/4, got: ${cmd.desiredHeading}`);
});

runTest('Camera rotated -90° West (camYaw = -π/2): W, A, D desired headings', () => {
  const input = new DirectInputManager(null);
  const camYaw = -Math.PI / 2; // Looking West (-X)

  // W: forward toward camera view -> -π/2
  input.keys.clear();
  input.keys.add('KeyW');
  let cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - (-Math.PI / 2))) < 0.001);

  // A: left of camera view -> -π/2 - π/2 = -π
  input.keys.clear();
  input.keys.add('KeyA');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - (-Math.PI))) < 0.001 || Math.abs(normalizeAngle(cmd.desiredHeading - Math.PI)) < 0.001);

  // D: right of camera view -> -π/2 + π/2 = 0 (North)
  input.keys.clear();
  input.keys.add('KeyD');
  cmd = input.getCommand(null, false, 'fighter', camYaw);
  assert.ok(Math.abs(normalizeAngle(cmd.desiredHeading - 0)) < 0.001);
});

// -----------------------------------------------------------------------------
// TEST SUITE 3: Vehicle Turning Behavior Towards Desired Heading
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Vehicle Coordinated Turn & Steering Dynamics ---');

runTest('Aircraft: Coordinated bank-and-turn into camera view heading without flipping inverted', () => {
  const fighter = new Unit({
    id: 'f15_turn',
    type: 'fighter',
    domain: 'air',
    x: 0,
    y: 150,
    z: 0,
    heading: 0, // Facing North (0)
    speed: 35.0
  });

  const desiredHeading = Math.PI / 2; // Turn right towards East (+90°)
  setDirectControl(fighter, {
    keyW: true,
    hasHeadingCommand: true,
    desiredHeading,
    camYaw: Math.PI / 2
  });

  // Run physics frames to allow aircraft to coordinate bank and turn
  for (let i = 0; i < 30; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
  }

  // Heading should have progressed clockwise towards desiredHeading
  assert.ok(fighter.heading > 0.03, `Fighter heading should turn right towards +π/2, actual: ${fighter.heading}`);
  assert.ok(fighter.heading <= desiredHeading + 0.05, `Fighter heading should not overshoot wildly: ${fighter.heading}`);
  // Aircraft should bank into the turn (negative roll for right bank in body frame)
  assert.ok(fighter.roll < 0, `Fighter should bank right into the turn, actual roll: ${fighter.roll}`);
  // Roll must stay safely within bank limits (not inverted, |roll| < 1.3 rad)
  assert.ok(Math.abs(fighter.roll) < 1.30, `Fighter bank must not invert or exceed bank limits, roll: ${fighter.roll}`);
});

runTest('Tank: Hull turns toward desired heading at limited turnRate', () => {
  const tank = new Unit({
    id: 't90_turn',
    type: 'tank',
    domain: 'ground',
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    speed: 5.0
  });

  const desiredHeading = Math.PI / 2; // Turn toward East
  setDirectControl(tank, {
    keyW: true,
    hasHeadingCommand: true,
    desiredHeading,
    camYaw: Math.PI / 2
  });

  const initialH = tank.heading;
  for (let i = 0; i < 10; i++) {
    tank.update(0.05, { getUnits: () => [tank], selectedUnitId: tank.id });
  }

  assert.ok(tank.heading > initialH + 0.1, `Tank heading should progress towards desiredHeading, actual: ${tank.heading}`);
  assert.ok(tank.heading <= desiredHeading + 0.05, 'Tank heading should not overshoot');
});

runTest('Ship: Hydrodynamic rudder turns ship with realistic inertia', () => {
  const ship = new Unit({
    id: 'cruiser_turn',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    speed: 6.0
  });
  ship.canTraverse = () => true;

  const desiredHeading = Math.PI / 2;
  setDirectControl(ship, {
    keyW: true,
    hasHeadingCommand: true,
    desiredHeading,
    camYaw: Math.PI / 2
  });

  for (let i = 0; i < 40; i++) {
    ship.update(0.05, { getUnits: () => [ship], selectedUnitId: ship.id });
  }

  assert.ok(ship.rudderAngle > 0.05, `Ship rudder should deflect to turn ship, actual rudder: ${ship.rudderAngle}`);
  assert.ok(ship.heading > 0.01, `Ship should turn towards desired heading, actual heading: ${ship.heading}`);
});

runTest('SAM Chassis: Zero turn rate when stopped (v=0), Ackermann steering when rolling', () => {
  const sam = new Unit({
    id: 's400_kinematics',
    type: 's-400',
    domain: 'ground',
    isSam: true,
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    speed: 0 // Stopped
  });

  // Stationary command: desired heading 90° right
  setDirectControl(sam, {
    hasHeadingCommand: true,
    desiredHeading: Math.PI / 2,
    keyW: false,
    keyS: false
  });

  const hBefore = sam.heading;
  sam.update(0.1, { getUnits: () => [sam], selectedUnitId: sam.id });
  assert.strictEqual(sam.heading, hBefore, 'SAM truck must have ZERO turn rate at standstill (no sliding or pivot in place)');

  // Now roll forward
  sam.speed = 8.0;
  setDirectControl(sam, {
    keyW: true,
    hasHeadingCommand: true,
    desiredHeading: Math.PI / 2
  });

  sam.update(0.1, { getUnits: () => [sam], selectedUnitId: sam.id });
  assert.ok(sam.heading > hBefore, `SAM truck should steer and turn when rolling, heading: ${sam.heading}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 4: Hands-Off Invariant (NO Key Pressed)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Hands-Off Invariant (Maintain Current Heading) ---');

vehicleTypes.forEach(({ type, domain, isSam }) => {
  runTest(`[${type}] Hands-off maintains heading strictly constant`, () => {
    const unit = new Unit({
      id: `hands_off_${type}`,
      type,
      domain,
      isSam: Boolean(isSam),
      position: { x: 50, y: (domain === 'air' ? 50 : 0), z: 50 },
      heading: 0.785, // 45 degrees
      speed: (domain === 'air' ? 30 : 6)
    });

    setDirectControl(unit, {
      throttle: 0,
      steer: 0,
      hasHeadingCommand: false,
      desiredHeading: null
    });

    const hStart = unit.heading;
    for (let i = 0; i < 10; i++) {
      unit.update(0.05, { getUnits: () => [unit], selectedUnitId: unit.id });
    }

    assert.ok(Math.abs(normalizeAngle(unit.heading - hStart)) < 0.005, `Heading should hold steady hands-off for ${type}, before: ${hStart}, after: ${unit.heading}`);
  });
});

// -----------------------------------------------------------------------------
// TEST SUITE 5: S-Key Braking & Auto-Reverse
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 5: S-Key Deceleration & Auto-Reverse ---');

runTest('Tank S-Key: Decelerates to stop without turning, engages reverse after 0.45s', () => {
  const tank = new Unit({
    id: 't90_brake',
    type: 'tank',
    domain: 'ground',
    position: { x: 0, y: 0, z: 0 },
    heading: 0.35,
    speed: 8.0
  });

  const initialH = tank.heading;

  // Step 1: Hold S while moving -> deceleration
  setDirectControl(tank, {
    keyS: true,
    brake: true,
    hasHeadingCommand: false,
    desiredHeading: null
  });

  for (let i = 0; i < 15; i++) {
    tank.update(0.05, { getUnits: () => [tank], selectedUnitId: tank.id });
  }

  assert.ok(tank.speed < 2.0, `Tank should decelerate under S brake, speed: ${tank.speed}`);
  assert.strictEqual(tank.heading, initialH, 'Tank heading must not change while braking straight');

  // Step 2: Tank comes to complete stop (speed = 0) and continues holding S
  tank.speed = 0;
  let reverseEngaged = false;
  for (let i = 0; i < 15; i++) {
    tank.update(0.05, { getUnits: () => [tank], selectedUnitId: tank.id });
    if (tank.speed < -0.1) {
      reverseEngaged = true;
      break;
    }
  }

  assert.strictEqual(reverseEngaged, true, 'Holding S after stopping must engage reverse gear');
  assert.ok(tank.speed < 0, `Tank speed should be negative in reverse: ${tank.speed}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 6: 180-Degree Heading Reversal
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 6: 180-Degree Reversal Without Flipping or NaN ---');

runTest('180-degree reversal handles smoothly without fluttering sign or NaN across frames', () => {
  const fighter = new Unit({
    id: 'f15_180',
    type: 'fighter',
    domain: 'air',
    x: 0,
    y: 150,
    z: 0,
    heading: 0, // Heading North
    speed: 35.0
  });

  // Commanded heading is exactly South (π = 180°)
  setDirectControl(fighter, {
    keyW: true,
    hasHeadingCommand: true,
    desiredHeading: Math.PI,
    camYaw: Math.PI
  });

  for (let i = 0; i < 40; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
    assert.ok(!isNaN(fighter.heading), `Heading must never be NaN at frame ${i}`);
    assert.ok(!isNaN(fighter.roll), `Roll must never be NaN at frame ${i}`);
    assert.ok(!isNaN(fighter.pitch), `Pitch must never be NaN at frame ${i}`);
    assert.ok(Math.abs(fighter.roll) < 1.30, `Roll must stay within bank limits: ${fighter.roll}`);
  }

  assert.ok(Math.abs(fighter.heading) > 0.05, `Fighter should turn smoothly away from North, current: ${fighter.heading}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 7: Recenter Camera Key (KeyC)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 7: Recenter Camera Key (KeyC) ---');

runTest('Recenter method immediately aligns camera yaw behind vehicle and resets pitch', () => {
  const { chaseCam } = createMockCamera();

  // Set camera to an arbitrary free-look orbit angle
  chaseCam.yaw = 2.45;
  chaseCam.pitch = 0.85;

  const vehicleHeading = -0.92;
  chaseCam.recenter(vehicleHeading);

  assert.ok(Math.abs(normalizeAngle(chaseCam.yaw - vehicleHeading)) < 0.001, `Camera yaw should match vehicle heading, got: ${chaseCam.yaw}`);
  assert.ok(Math.abs(chaseCam.pitch - 0.20) < 0.001, `Camera pitch should reset to standard 0.20, got: ${chaseCam.pitch}`);
  assert.strictEqual(chaseCam.freeLookYaw, 0, 'freeLookYaw should reset to 0');
  assert.strictEqual(chaseCam.freeLookPitch, 0, 'freeLookPitch should reset to 0');
});

// -----------------------------------------------------------------------------
// SUMMARY
// -----------------------------------------------------------------------------
console.log('\n================================================================');
console.log(`RESULTS: ${passCount} / ${totalCount} TESTS PASSED`);
console.log('================================================================');

if (passCount !== totalCount) {
  process.exit(1);
} else {
  console.log('✅ ALL CAMERA-RELATIVE WASD & ORBIT TESTS PASSED WITH 100% SUCCESS!');
}
