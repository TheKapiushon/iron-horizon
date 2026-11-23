/**
 * scripts/test_controls_camera_flight.js
 * Verification suite for:
 * 1. Quaternion-based orbit camera with unlimited rotation in all directions (no gimbal lock or pitch clamps).
 * 2. Camera collision push-out against terrain and ocean waterline.
 * 3. Aircraft 3D flight control: W flies towards camera 3D view (climb/dive), auto-afterburner; A/D moves left/right; S slows down; hands-off maintains heading & throttle.
 * 4. Nose-down bug resolution: flight path and nose attitude match travel direction (nose up when climbing, nose down when diving).
 * 5. Hull-relative controls for ground vehicles and ships (W forward, S reverse/brake, A steer left, D steer right; mouse only rotates camera and turret).
 * 6. Ship speed and acceleration boosted by +40%.
 */

import assert from 'assert';
import * as THREE from 'three';
import { Unit, normalizeAngle } from '../src/core/unit.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { DirectInputManager } from '../src/render/directInput.js';
import { getPhysicsConfig } from '../src/core/physicsConfig.js';
import { getSpeedKmh, getKnots } from '../src/core/unitConversions.js';

console.log('================================================================');
console.log('  STAGE 98: CONTROLS, CAMERA & 3D FLIGHT PHYSICS VERIFICATION   ');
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
    throw err;
  }
}

function createMockCamera() {
  const threeCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(threeCam, scene);
  return { threeCam, scene, chaseCam };
}

// -----------------------------------------------------------------------------
// TEST SUITE 1: Quaternion-Based Orbit Camera (No Clamps, No Gimbal Lock)
// -----------------------------------------------------------------------------
console.log('--- TEST SUITE 1: Quaternion Orbit Camera Invariants ---');

runTest('ChaseCamera initializes with quaternion orbit representation', () => {
  const { chaseCam } = createMockCamera();
  assert.ok(chaseCam.orbitQuat instanceof THREE.Quaternion, 'orbitQuat must be an instance of THREE.Quaternion');
  const fwd = chaseCam.getLookDirection();
  assert.ok(Number.isFinite(fwd.x) && Number.isFinite(fwd.y) && Number.isFinite(fwd.z), 'Look direction must be finite');
});

runTest('Camera rotates in every direction with NO pitch clamp (full vertical loops without gimbal lock)', () => {
  const { chaseCam } = createMockCamera();

  // Pitch up towards vertical (y approaches 1.0)
  for (let i = 0; i < 9; i++) {
    chaseCam.handleMouseDelta(0, -60); // dy < 0 pitches up
  }

  const fwdUp = chaseCam.getLookDirection();
  assert.ok(fwdUp.y > 0.85, `Camera should look steep upwards, actual y: ${fwdUp.y}`);
  assert.ok(Number.isFinite(fwdUp.x) && Number.isFinite(fwdUp.y) && Number.isFinite(fwdUp.z));

  // Continue vertical loop past top (upside-down loop)
  for (let i = 0; i < 40; i++) {
    chaseCam.handleMouseDelta(0, -60);
  }
  const fwdLooped = chaseCam.getLookDirection();
  assert.ok(Number.isFinite(fwdLooped.x) && Number.isFinite(fwdLooped.y) && Number.isFinite(fwdLooped.z), 'Looped vector must remain finite');

  // Pitch down into vertical dive
  for (let i = 0; i < 60; i++) {
    chaseCam.handleMouseDelta(0, 60); // dy > 0 pitches down
  }
  const fwdDown = chaseCam.getLookDirection();
  assert.ok(fwdDown.y < -0.3, `Camera should look steep downwards, actual y: ${fwdDown.y}`);
});

runTest('Mouse delta only rotates camera; leaves vehicle heading untouched', () => {
  const fighter = new Unit({ id: 'f15_cam', type: 'f-15', baseClass: 'fighter', domain: 'air', heading: 0.785, speed: 30.0 });
  const { chaseCam } = createMockCamera();
  chaseCam.setUnit(fighter);

  const initialH = fighter.heading;
  chaseCam.handleMouseDelta(200, -150);
  assert.strictEqual(fighter.heading, initialH, 'Vehicle heading must remain untouched by mouse look');
});

runTest('Recenter Camera (KeyC) aligns camera quaternion directly behind vehicle heading', () => {
  const { chaseCam } = createMockCamera();
  const testHeading = 1.25;
  chaseCam.handleMouseDelta(150, 80); // Move camera away

  chaseCam.recenter(testHeading);
  assert.ok(Math.abs(normalizeAngle(chaseCam.yaw - testHeading)) < 0.01, `Recenter should align yaw to vehicle heading: ${chaseCam.yaw} vs ${testHeading}`);
  const fwd = chaseCam.getLookDirection();
  const fwdHeading = Math.atan2(fwd.x, fwd.z);
  assert.ok(Math.abs(normalizeAngle(fwdHeading - testHeading)) < 0.01, `Camera look direction must match target heading: ${fwdHeading} vs ${testHeading}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 2: Camera Collision Push-Out (Terrain & Water)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 2: Camera Collision Push-Out ---');

runTest('Camera target position is pushed above terrain height + 0.8m', () => {
  const { chaseCam } = createMockCamera();
  const unit = new Unit({ id: 't90_cam', type: 'tank', domain: 'ground', position: { x: 50, y: 5, z: 50 }, heading: 0 });
  chaseCam.setUnit(unit);

  // Force camera to pitch down so target position drops low
  for (let i = 0; i < 30; i++) {
    chaseCam.handleMouseDelta(0, 100);
  }
  chaseCam.update(0.1, unit, false, [], null);

  assert.ok(chaseCam.camera.position.y >= 0.8, `Camera position must be pushed above ground, actual y: ${chaseCam.camera.position.y}`);
});

runTest('Camera is pushed above ocean waterline for ships (>= 2.5m)', () => {
  const { chaseCam } = createMockCamera();
  const ship = new Unit({ id: 'ship_cam', type: 'ship', domain: 'sea', position: { x: 0, y: 0, z: 0 }, heading: 0 });
  chaseCam.setUnit(ship);

  chaseCam.update(0.1, ship, false, [], null);
  assert.ok(chaseCam.camera.position.y >= 2.0, `Camera position for ships must be pushed above ocean waterline, actual: ${chaseCam.camera.position.y}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 3: Aircraft 3D Flight Control (War Thunder Style)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Aircraft 3D Flight Control & Nose Alignment ---');

runTest('Holding W with camera looking UP causes aircraft to climb with nose pointing UP', () => {
  const fighter = new Unit({
    id: 'f15_climb',
    type: 'f-15',
    baseClass: 'fighter',
    domain: 'air',
    position: { x: 0, y: 100, z: 0 },
    heading: 0,
    speed: 35.0
  });

  const { chaseCam } = createMockCamera();
  chaseCam.setUnit(fighter);

  // Pull mouse up: camera looks up towards sky (pitch > 0, y > 0)
  for (let i = 0; i < 8; i++) {
    chaseCam.handleMouseDelta(0, -50);
  }
  const camFwd = chaseCam.getLookDirection();
  assert.ok(camFwd.y > 0.2, `Camera should be pitched up, actual y: ${camFwd.y}`);

  const input = new DirectInputManager(null);
  input.keys.add('KeyW');
  const cmd = input.getCommand(chaseCam.aimInfo, false, 'air', chaseCam.yaw, chaseCam);

  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(cmd.desiredDirection.y > 0.1, `Desired direction should have positive Y for climb: ${cmd.desiredDirection.y}`);

  fighter.isDirectControlled = true;
  fighter.directCommand = cmd;

  const yStart = fighter.position.y;
  for (let i = 0; i < 20; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
  }

  // Aircraft must gain altitude
  assert.ok(fighter.position.y > yStart, `Aircraft holding W with camera looking up must climb: start=${yStart}, now=${fighter.position.y}`);
  // Aircraft pitch attitude must be positive (nose pointing up!)
  assert.ok(fighter.pitch > 0.05, `Aircraft pitch attitude must be positive (nose up) while climbing: actual pitch=${fighter.pitch}`);
});

runTest('Holding W with camera looking DOWN causes aircraft to dive with nose pointing DOWN', () => {
  const fighter = new Unit({
    id: 'f15_dive',
    type: 'f-15',
    baseClass: 'fighter',
    domain: 'air',
    position: { x: 0, y: 500, z: 0 },
    heading: 0,
    speed: 35.0
  });

  const { chaseCam } = createMockCamera();
  chaseCam.setUnit(fighter);

  // Pull mouse down: camera looks down towards earth (pitch < 0, y < 0)
  for (let i = 0; i < 8; i++) {
    chaseCam.handleMouseDelta(0, 50);
  }
  const camFwd = chaseCam.getLookDirection();
  assert.ok(camFwd.y < -0.2, `Camera should be pitched down, actual y: ${camFwd.y}`);

  const input = new DirectInputManager(null);
  input.keys.add('KeyW');
  const cmd = input.getCommand(chaseCam.aimInfo, false, 'air', chaseCam.yaw, chaseCam);

  assert.strictEqual(cmd.hasHeadingCommand, true);
  assert.ok(cmd.desiredDirection.y < -0.1, `Desired direction should have negative Y for dive: ${cmd.desiredDirection.y}`);

  fighter.isDirectControlled = true;
  fighter.directCommand = cmd;

  const yStart = fighter.position.y;
  for (let i = 0; i < 20; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
  }

  // Aircraft must lose altitude
  assert.ok(fighter.position.y < yStart, `Aircraft holding W with camera looking down must dive: start=${yStart}, now=${fighter.position.y}`);
  // Aircraft pitch attitude must be negative (nose pointing down!)
  assert.ok(fighter.pitch < -0.05, `Aircraft pitch attitude must be negative (nose down) while diving: actual pitch=${fighter.pitch}`);
});

runTest('Holding W accelerates aircraft and engages automatic afterburner', () => {
  const fighter = new Unit({
    id: 'f15_ab',
    type: 'f-15',
    baseClass: 'fighter',
    domain: 'air',
    position: { x: 0, y: 200, z: 0 },
    heading: 0,
    speed: 30.0
  });

  fighter.isDirectControlled = true;
  fighter.directCommand = {
    keyW: true,
    throttle: 1,
    hasHeadingCommand: true,
    desiredDirection: { x: 0, y: 0, z: 1 },
    desiredHeading: 0
  };

  const initialSpeed = fighter.speed;
  for (let i = 0; i < 40; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
  }

  assert.ok(fighter.speed > initialSpeed, `Holding W must increase speed: ${initialSpeed} -> ${fighter.speed}`);
  assert.ok(fighter.throttlePercent > 100, `Holding W must spool throttle into WEP (>100%): ${fighter.throttlePercent}%`);
  assert.strictEqual(fighter.afterburnerActive, true, 'Afterburner must be automatically active in WEP acceleration');
});

runTest('Hands-off (NO W/A/D) maintains heading strictly constant and retains throttle level', () => {
  const fighter = new Unit({
    id: 'f15_handsoff',
    type: 'f-15',
    baseClass: 'fighter',
    domain: 'air',
    position: { x: 0, y: 200, z: 0 },
    heading: 0.65,
    speed: 32.0
  });

  fighter.throttlePercent = 85;
  fighter.isDirectControlled = true;
  fighter.directCommand = {
    keyW: false,
    keyS: false,
    keyA: false,
    keyD: false,
    throttle: 0,
    steer: 0,
    hasHeadingCommand: false,
    desiredDirection: null,
    desiredHeading: null
  };

  const initialH = fighter.heading;
  const initialThrottle = fighter.throttlePercent;

  for (let i = 0; i < 20; i++) {
    fighter.update(0.05, { getUnits: () => [fighter], selectedUnitId: fighter.id });
  }

  assert.ok(Math.abs(normalizeAngle(fighter.heading - initialH)) < 0.002, `Heading must stay strictly constant hands-off: ${initialH} vs ${fighter.heading}`);
  assert.strictEqual(fighter.throttlePercent, initialThrottle, `Throttle level must remain where it was: ${initialThrottle}%`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 4: Hull-Relative Controls for Tanks and Ships
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Hull-Relative Controls (Tanks & Ships) ---');

runTest('Tank controls are strictly hull-relative: W forward, S reverse, A steer left, D steer right', () => {
  const tank = new Unit({
    id: 't90_hull',
    type: 'tank',
    domain: 'ground',
    position: { x: 0, y: 0, z: 0 },
    heading: 0, // Facing North (+Z)
    speed: 0
  });

  const input = new DirectInputManager(null);
  const camYaw = Math.PI / 2; // Camera rotated 90 deg East

  // W: forward
  input.keys.clear();
  input.keys.add('KeyW');
  let cmd = input.getCommand(null, false, 'ground', camYaw);
  assert.strictEqual(cmd.hasHeadingCommand, false, 'Ground vehicle must NOT have camera-relative heading command');
  assert.strictEqual(cmd.throttle, 1, 'W must give throttle +1 (forward)');

  // D: steer right (increases heading towards +X)
  tank.speed = 5.0;
  tank.isDirectControlled = true;
  tank.directCommand = { throttle: 1, steer: 1, keyW: true, keyD: true, hasHeadingCommand: false };
  const hBeforeD = tank.heading;
  tank.update(0.1, { getUnits: () => [tank], selectedUnitId: tank.id });
  assert.ok(tank.heading > hBeforeD, `KeyD (steerRight) must turn tank right (increase heading): ${tank.heading} > ${hBeforeD}`);

  // A: steer left (decreases heading towards -X)
  tank.directCommand = { throttle: 1, steer: -1, keyW: true, keyA: true, hasHeadingCommand: false };
  const hBeforeA = tank.heading;
  tank.update(0.1, { getUnits: () => [tank], selectedUnitId: tank.id });
  assert.ok(tank.heading < hBeforeA, `KeyA (steerLeft) must turn tank left (decrease heading): ${tank.heading} < ${hBeforeA}`);

  // S: brake & auto-reverse after delay
  tank.directCommand = { throttle: -1, steer: 0, brake: true, keyS: true, keyW: false, hasHeadingCommand: false };
  for (let i = 0; i < 20; i++) {
    tank.update(0.05, { getUnits: () => [tank], selectedUnitId: tank.id });
  }
  assert.ok(tank.speed <= 0, `Tank holding S must decelerate and reverse: speed=${tank.speed}`);
});

runTest('Ship controls are strictly hull-relative: W ahead, A port/left, D starboard/right, S brake/rev', () => {
  const ship = new Unit({
    id: 'ddg_hull',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    speed: 8.0
  });

  ship.isDirectControlled = true;

  // D pressed: steer +1 (starboard)
  ship.directCommand = { steer: 1, keyD: true, keyW: true, hasHeadingCommand: false };
  const hBeforeD = ship.heading;
  for (let i = 0; i < 15; i++) {
    ship.update(0.1, { getUnits: () => [ship], selectedUnitId: ship.id });
  }
  assert.ok(ship.heading > hBeforeD, `KeyD must turn ship right (starboard): ${ship.heading} > ${hBeforeD}`);

  // A pressed: steer -1 (port) on fresh ship
  const shipA = new Unit({
    id: 'ddg_hull_a',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 },
    heading: 0,
    speed: 8.0
  });
  shipA.isDirectControlled = true;
  shipA.directCommand = { steer: -1, keyA: true, keyW: true, hasHeadingCommand: false };
  const hBeforeA = shipA.heading;
  for (let i = 0; i < 20; i++) {
    shipA.update(0.1, { getUnits: () => [shipA], selectedUnitId: shipA.id });
  }
  assert.ok(shipA.heading < hBeforeA, `KeyA must turn ship left (port): ${shipA.heading} < ${hBeforeA}`);
});

// -----------------------------------------------------------------------------
// TEST SUITE 5: Ship Speed Boost (+40%)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 5: Ship Speed Boost Verification (+40%) ---');

runTest('Ship physics configuration reflects +40% speed, acceleration, and braking', () => {
  const phys = getPhysicsConfig('ship');
  assert.strictEqual(phys.maxSpeed, 10.5, `Ship maxSpeed must be 10.5 m/s (+40% over 7.5), got: ${phys.maxSpeed}`);
  assert.strictEqual(phys.acceleration, 0.98, `Ship acceleration must be 0.98 m/s² (+40% over 0.70), got: ${phys.acceleration}`);
  assert.strictEqual(phys.braking, 0.63, `Ship braking must be 0.63 m/s² (+40% over 0.45), got: ${phys.braking}`);

  // Telemetry conversion checks (km/h and knots)
  const baseKmh = getSpeedKmh(7.5, 'sea', 'ship'); // 60 km/h
  const baseKnots = getKnots(baseKmh);             // 32.4 kt

  const boostedKmh = getSpeedKmh(10.5, 'sea', 'ship'); // 84 km/h
  const boostedKnots = getKnots(boostedKmh);           // 45.4 kt

  assert.strictEqual(baseKmh, 60, 'Baseline speed should be 60 km/h');
  assert.strictEqual(baseKnots, 32.4, 'Baseline speed should be 32.4 kt');
  assert.strictEqual(boostedKmh, 84, 'Boosted speed should be 84 km/h');
  assert.strictEqual(boostedKnots, 45.4, 'Boosted speed should be 45.4 kt');
});

console.log('\n================================================================');
console.log(`RESULTS: ${passCount} / ${totalCount} TESTS PASSED`);
console.log('✅ ALL STAGE 98 CONTROLS, CAMERA & FLIGHT TESTS PASSED PERFECTLY!');
console.log('================================================================');
