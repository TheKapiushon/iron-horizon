/**
 * scripts/test_stage2_cameras_headless.js
 * Headless Invariant Test Suite for STAGE 2: Cameras & Sight Views
 */

import * as THREE from 'three';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

const DT = 0.0166667; // 60Hz
let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

console.log('========================================================');
console.log('    STAGE 2: THIRD-PERSON CAMERAS & SIGHTS INVARIANTS   ');
console.log('========================================================\n');

// Mock scene and camera
const threeCamera = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 3000);
const threeScene = new THREE.Scene();
const chaseCamera = new ChaseCamera(threeCamera, threeScene);

// ---------------------------------------------------------------------
// TEST SUITE 1: FIGHTER CHASE CAMERA & DYNAMICS
// ---------------------------------------------------------------------
console.log('TEST SUITE 1: Fighter Chase Camera & Dynamics');
{
  const gameState = new GameState({ mapId: 'desert_outpost' });
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, z: 0, heading: 0 });
  fighter.position.y = 50.0;
  fighter.speed = 16.0;
  fighter.isDirectControlled = true;

  chaseCamera.setUnit(fighter);

  // Invariant 1.1: Base distance and height match config
  assert(chaseCamera.targetDistance === 18, `Fighter target distance is 18m (got: ${chaseCamera.targetDistance})`);
  assert(chaseCamera.normalFov === 50, `Fighter normal FOV is 50 deg (got: ${chaseCamera.normalFov})`);

  // Advance 30 frames with fighter accelerating to max speed
  fighter.speed = 52.0; // High speed
  for (let i = 0; i < 30; i++) {
    chaseCamera.update(DT, fighter, false, []);
  }

  // Invariant 1.2: Dynamic FOV expansion with speed
  assert(threeCamera.fov > 54, `FOV widened with speed (current FOV: ${threeCamera.fov.toFixed(1)} deg > 50 deg)`);

  // Invariant 1.3: Speed lag increases chase distance
  assert(chaseCamera.distance > 18.5, `Speed lag smoothly extended camera distance (${chaseCamera.distance.toFixed(2)}m > 18m)`);

  // Invariant 1.4: Free-look mode rotates camera while maintaining level flight
  chaseCamera.setFreeLook(true);
  chaseCamera.handleMouseDelta(150, -80); // Look right and up
  chaseCamera.update(DT, fighter, false, []);

  assert(Math.abs(chaseCamera.freeLookYaw) > 0.1, `Free-look yaw offset active (${(chaseCamera.freeLookYaw * 180 / Math.PI).toFixed(1)} deg)`);

  // Invariant 1.5: Free-look springs back to center when released
  chaseCamera.setFreeLook(false);
  for (let i = 0; i < 60; i++) {
    chaseCamera.update(DT, fighter, false, []);
  }
  assert(Math.abs(chaseCamera.freeLookYaw) < 0.01, `Free-look smoothly spring-backed to center (${chaseCamera.freeLookYaw.toFixed(4)} rad)`);

  // Invariant 1.6: Sight Mode (RMB) zooms FOV to narrow sight view
  chaseCamera.update(DT, fighter, true, []); // RMB held
  for (let i = 0; i < 30; i++) {
    chaseCamera.update(DT, fighter, true, []);
  }
  assert(threeCamera.fov < 32, `Sight mode zoomed into narrow FOV (${threeCamera.fov.toFixed(1)} deg < 32 deg)`);

  // Release returns to chase camera
  for (let i = 0; i < 30; i++) {
    chaseCamera.update(DT, fighter, false, []);
  }
  assert(threeCamera.fov > 45, `Sight mode release returned to normal chase FOV (${threeCamera.fov.toFixed(1)} deg)`);
}

// ---------------------------------------------------------------------
// TEST SUITE 2: TANK CAMERA & TURRET TRACKING
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 2: Tank Camera & Turret Tracking');
{
  const gameState = new GameState({ mapId: 'desert_outpost' });
  const tank = new Unit({ type: 'tank', team: 'player', x: 0, z: 0, heading: 0 });
  tank.isDirectControlled = true;
  gameState.addEntity(tank);

  chaseCamera.setUnit(tank);

  // Invariant 2.1: Tank chase camera config
  assert(chaseCamera.targetDistance === 13, `Tank target distance is 13m (got: ${chaseCamera.targetDistance})`);

  // Move mouse right to aim 35 degrees right (positive dx = mouse right)
  chaseCamera.handleMouseDelta(300, 0);
  const aimInfo = chaseCamera.update(DT, tank, false, []);

  // Tank updates turret to follow aim
  const initialTurretYaw = tank.turretYaw;
  for (let i = 0; i < 25; i++) {
    tank.applyDirectCommand({ aimDirection: aimInfo.direction });
    tank.update(DT, gameState);
  }

  // Invariant 2.2: Turret rotated towards camera aim direction with inertia
  assert(tank.turretYaw > initialTurretYaw + 0.1, `Turret rotated towards camera aim (turretYaw: ${(tank.turretYaw * 180 / Math.PI).toFixed(1)} deg)`);

  // Invariant 2.3: Tank gunner sight zoom (RMB)
  for (let i = 0; i < 30; i++) {
    chaseCamera.update(DT, tank, true, []);
  }
  assert(threeCamera.fov <= 22, `Tank gunner sight zoomed in (${threeCamera.fov.toFixed(1)} deg <= 22 deg)`);
  assert(chaseCamera.isSightMode === true, 'Tank sight mode active');
}

// ---------------------------------------------------------------------
// TEST SUITE 3: SHIP HIGHER CHASE CAMERA & WAVE STABILIZATION
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 3: Ship Wave-Stabilized Chase Camera');
{
  const ship = new Unit({ type: 'ship', team: 'player', x: 0, z: 0, heading: 0 });
  ship.isDirectControlled = true;

  chaseCamera.setUnit(ship);

  // Invariant 3.1: Ship uses higher, farther camera
  assert(chaseCamera.targetDistance === 32, `Ship chase distance is 32m (got: ${chaseCamera.targetDistance})`);

  // Simulate heavy wave pitching and rolling
  ship.pitch = 0.10; // ~6 deg
  ship.roll = 0.20;  // ~12 deg
  ship.position.y = 1.8;

  chaseCamera.update(DT, ship, false, []);

  // Invariant 3.2: Camera UP vector is strictly upright (0, 1, 0)
  assert(threeCamera.up.y === 1 && threeCamera.up.x === 0 && threeCamera.up.z === 0, 'Ship camera up vector strictly upright (0, 1, 0)');

  // Invariant 3.3: Focus point Y is stabilized against wave heaving
  assert(chaseCamera.focusPoint.y < 9.5 && chaseCamera.focusPoint.y > 8.0, `Focus point Y anchored near calm waterline (${chaseCamera.focusPoint.y.toFixed(2)}m)`);
}

// ---------------------------------------------------------------------
// TEST SUITE 4: SAM SHOULDER CAMERA & RADAR VIEW
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 4: SAM Shoulder Camera');
{
  const sam = new Unit({ type: 'sam_long', team: 'player', x: 0, z: 0, heading: 0 });
  sam.isDirectControlled = true;

  chaseCamera.setUnit(sam);

  // Advance 20 ticks
  for (let i = 0; i < 20; i++) {
    chaseCamera.update(DT, sam, false, []);
  }

  // Invariant 4.1: Camera position has over-the-shoulder lateral offset
  assert(Math.abs(threeCamera.position.x) > 1.0, `SAM camera positioned over launcher shoulder (offset X: ${threeCamera.position.x.toFixed(2)}m)`);
}

// ---------------------------------------------------------------------
// TEST SUITE 5: CAMERA SETTINGS (DISTANCE, SENSITIVITY, INVERT-Y)
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 5: Camera Settings (Distance, Sensitivity, Invert-Y)');
{
  chaseCamera.setCameraSettings({
    distanceScale: 1.5,
    sensitivityScale: 2.0,
    invertY: true
  });

  assert(chaseCamera.distanceScale === 1.5, `Distance scale set to 1.5 (got: ${chaseCamera.distanceScale})`);
  assert(chaseCamera.sensitivityScale === 2.0, `Sensitivity scale set to 2.0 (got: ${chaseCamera.sensitivityScale})`);
  assert(chaseCamera.invertY === true, 'Invert-Y set to true');

  const prePitch = chaseCamera.pitch;
  chaseCamera.handleMouseDelta(0, -50); // Moving mouse up (forward) under Invert-Y
  // Invert Y: moving mouse up decreases pitch angle (inverting standard behavior)
  assert(chaseCamera.pitch < prePitch, `Invert-Y correctly reversed vertical mouse delta (pitch: ${chaseCamera.pitch.toFixed(4)} < ${prePitch.toFixed(4)})`);
}

console.log('\n========================================================');
console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('========================================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
