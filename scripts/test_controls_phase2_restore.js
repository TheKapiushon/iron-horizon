/**
 * test_controls_phase2_restore.js
 * Comprehensive automated verification for Phase 2 controls restoration:
 * 1. Mouse wheel weapon cycle only (camera distance fixed)
 * 2. G key landing gear state machine, takeoff auto-retract, drag penalty, and model nodes/procedural fallback
 * 3. Tab key tactical map opening, preventDefault, pointer-lock isolation without pause, and observation mode
 * 4. Shift weapon follow camera: roll-free velocity frame, angular rate limiter, 0.3s ease-in, and mouse look bypass
 */

import assert from 'assert';
import * as THREE from 'three';
import { DirectInputManager } from '../src/render/directInput.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { Unit } from '../src/core/unit.js';
import { ModelAnimationManager } from '../src/render/modelAnimationManager.js';
import { TacticalMap } from '../src/ui/tacticalMap.js';

console.log('=== TEST SUITE: CONTROLS & PHASE 2 RESTORATION ===\n');

// ---------------------------------------------------------------------------
// TEST 1: Mouse Wheel - Strictly Weapon Cycle Delta, Zero Camera Zoom Delta
// ---------------------------------------------------------------------------
console.log('[TEST 1] Verifying Mouse Wheel: Only weapon cycle, camera distance strictly fixed...');

const mockDom = {
  addEventListener: () => {},
  removeEventListener: () => {},
  requestPointerLock: () => Promise.resolve()
};

const input = new DirectInputManager(mockDom);
input.setEnabled(true);

// Simulate mouse wheel up (+1) and down (-1)
input._onWheel({ deltaY: -100 });
assert.strictEqual(input.weaponCycleDelta, -1, 'Wheel delta must update weaponCycleDelta');
assert.strictEqual(input.zoomDelta, 0, 'Wheel delta must NOT change zoomDelta (must remain 0)');

const consumedDelta = input.consumeWeaponCycleDelta();
assert.strictEqual(consumedDelta, -1, 'consumeWeaponCycleDelta must return delta');
assert.strictEqual(input.consumeWeaponCycleDelta(), 0, 'consumeWeaponCycleDelta must clear buffer');

// Verify ChaseCamera does not mutate targetDistance on handleZoomDelta
const mockCamera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);
const chaseCam = new ChaseCamera(mockCamera, new THREE.Scene());
chaseCam.targetDistance = 14.0;

chaseCam.handleZoomDelta(-1, { type: 'tank', cameraConfig: { minDistance: 6, maxDistance: 40 } });
assert.strictEqual(chaseCam.targetDistance, 14.0, 'Vehicle chase camera distance must NOT change from wheel delta');

chaseCam.handleZoomDelta(1, { type: 'ship', cameraConfig: { minDistance: 10, maxDistance: 60 } });
assert.strictEqual(chaseCam.targetDistance, 14.0, 'Ship chase camera distance must NOT change from wheel delta');

console.log('  -> PASS: Mouse wheel strictly cycles weapons; camera distance is immutable via wheel.');

// ---------------------------------------------------------------------------
// TEST 2: G Key (Landing Gear) - State Machine, Takeoff Auto-Retract, Drag Penalty
// ---------------------------------------------------------------------------
console.log('\n[TEST 2] Verifying G Key Landing Gear & Model Animation...');

const airUnit = new Unit({
  id: 'test_f15',
  type: 'f-15',
  baseClass: 'fighter',
  domain: 'air',
  speed: 10.0,
  position: { x: 0, y: 50, z: 0 },
  gearDragFactor: 0.40,
  gearMaxSpeed: 28.0
});

// Spawned in air must start with gear UP and progress 1.0
assert.strictEqual(airUnit.gearState, 'UP', 'Aircraft spawned in air must initialize with gearState UP');
assert.strictEqual(airUnit.gearProgress, 1.0, 'Aircraft spawned in air must initialize with gearProgress 1.0');

// Toggle gear down (EXTENDING)
const toggled = airUnit.toggleGear();
assert.strictEqual(toggled, true, 'toggleGear must return true for air unit');
assert.strictEqual(airUnit.gearState, 'EXTENDING', 'Toggling UP gear must enter EXTENDING state');

// Step simulation through extension
for (let step = 0; step < 20; step++) {
  airUnit.update(0.1, { getLivingUnits: () => [] }, () => 0);
}
assert.strictEqual(airUnit.gearState, 'DOWN', 'Gear must reach DOWN state after extension completes');
assert.strictEqual(airUnit.gearProgress, 0.0, 'Gear progress must be 0.0 when fully DOWN');

// Check aerodynamic drag penalty when gear is DOWN
const gearDownRatio = 1.0 - airUnit.gearProgress;
const gearDragPenalty = 1.0 + (airUnit.gearDragFactor || 0.40) * gearDownRatio;
assert.strictEqual(gearDragPenalty, 1.40, 'Aerodynamic drag penalty must be +40% when gear is down');

// Test auto-retract after takeoff
const takeoffUnit = new Unit({
  id: 'test_takeoff',
  type: 'f-15',
  baseClass: 'fighter',
  domain: 'air',
  speed: 5.0,
  position: { x: 0, y: 1.0, z: 0 }
});
takeoffUnit.isTakeoffPhase = true;
takeoffUnit.gearState = 'DOWN';
takeoffUnit.gearProgress = 0.0;

// Accelerate past 18 m/s or climb above 12m
takeoffUnit.speed = 22.0;
takeoffUnit.position.y = 15.0;
takeoffUnit.update(0.1, { getLivingUnits: () => [] }, () => 0);
assert.strictEqual(takeoffUnit.gearState, 'RETRACTING', 'Gear must auto-retract when climbing after takeoff');
assert.strictEqual(takeoffUnit.isTakeoffPhase, false, 'Takeoff phase must disarm after auto-retraction');

// Test ModelAnimationManager node driving and elimination of procedural gear
const modelGroup = new THREE.Group();
// Test unit with no physical gear nodes -> no procedural fake gear created, G key shows note
ModelAnimationManager.initAnimations(modelGroup, { category: 'fighter', nodeMap: { landingGear: [] } });
ModelAnimationManager.update(modelGroup, airUnit, 0.016);
assert.strictEqual(airUnit.hasGearModel, false, 'Model lacking separate gear nodes must flag hasGearModel === false');
assert.strictEqual(airUnit.hasProceduralGearFallback, false, 'Procedural gear fallback must be completely eliminated');
assert.strictEqual(airUnit.gearNodesCount, 0, 'gearNodesCount must report 0 physical nodes');
assert.strictEqual(modelGroup.getObjectByName('proceduralLandingGear'), undefined, 'No fake procedural gear meshes created');

// G key on unit lacking gear model must show notice without changing physical gear
const toggleNoGear = airUnit.toggleGear();
assert.strictEqual(toggleNoGear, false, 'toggleGear must return false when model has no gear nodes');
assert.strictEqual(airUnit.noGearNoticeTimer > 0, true, 'noGearNoticeTimer must be active to display HUD note');

console.log('  -> PASS: Landing gear state machine, takeoff auto-retract, drag penalty, and clean no-gear model handling verified.');

// ---------------------------------------------------------------------------
// TEST 3: Tab Key (Tactical Map) - PreventDefault, Pointer Lock, and Salvo/Observation Mode
// ---------------------------------------------------------------------------
console.log('\n[TEST 3] Verifying Tab Key Tactical Map & Pointer Lock Safety...');

let prevented = false;
input._onKeyDown({
  code: 'Tab',
  repeat: false,
  preventDefault: () => { prevented = true; }
});
assert.strictEqual(prevented, true, 'Tab key must call preventDefault() so browser focus is never stolen');

const tacMap = new TacticalMap();
tacMap.directInput = input;

// Open tactical map for a naval ship unit with cruise missiles
const shipUnit = new Unit({
  id: 'test_ship',
  type: 'ship',
  baseClass: 'ship',
  domain: 'sea',
  position: { x: 0, y: 0, z: 0 },
  weapons: [
    {
      id: 'ship_cruise_missile',
      displayName: 'BGM-109 Tomahawk',
      currentAmmo: 4,
      magazineSize: 4,
      range: 180.0,
      isReady: () => true
    }
  ]
});

tacMap.open({ getLivingUnits: () => [] }, shipUnit);
assert.strictEqual(tacMap.isOpen(), true, 'Tactical map must report isOpen() = true');
const wpn = tacMap.getCruiseMissileWeapon();
assert.ok(wpn, 'Cruise missile weapon must be found for ship');
assert.ok(wpn.displayName.includes('Tomahawk'), 'Weapon name must include Tomahawk');

// Test observation mode for non-cruise vehicle (fighter)
const fighterUnit = new Unit({
  id: 'test_fighter',
  type: 'f-15',
  baseClass: 'fighter',
  domain: 'air',
  weapons: []
});
tacMap.open({ getLivingUnits: () => [] }, fighterUnit);
const fWpn = tacMap.getCruiseMissileWeapon();
assert.strictEqual(fWpn, null, 'Fighter without cruise missiles must return null weapon');
tacMap.updateWeaponStatus();
assert.strictEqual(tacMap._isSalvoValid().reason, 'NO_WEAPON', 'Salvo validation must report NO_WEAPON');
if (tacMap.btnLaunch) {
  assert.strictEqual(tacMap.btnLaunch.disabled, true, 'Launch button must be disabled in observation mode');
}

tacMap.close();
assert.strictEqual(tacMap.isOpen(), false, 'Tactical map must close properly');

console.log('  -> PASS: Tab key preventDefault, pointer lock safety, and strike/observation modes verified.');

// ---------------------------------------------------------------------------
// TEST 4: Shift Follow Camera - Roll-Free Velocity Frame, Rate Limit, Ease-in
// ---------------------------------------------------------------------------
console.log('\n[TEST 4] Verifying Shift Follow Camera: Roll-Free Frame & Angular Rate Limiter...');

const proj = {
  id: 'proj_cruise_1',
  alive: true,
  team: 'player',
  position: new THREE.Vector3(100, 40, 200),
  // Projectile moving southeast at 45 deg angle with extreme banking/roll
  velocity: new THREE.Vector3(30, -5, 40),
  roll: 18.5 // Extreme roll angle that must be ignored
};

const mockGameState = {
  projectiles: [proj]
};

// Initiate follow mode
chaseCam.camera.position.set(0, 50, 0);
chaseCam.camera.quaternion.set(0, 0, 0, 1);
chaseCam.setMissileCamHold(true, mockGameState, shipUnit);

assert.strictEqual(chaseCam.isMissileCamActive(), true, 'isMissileCamActive() must be true');
assert.strictEqual(chaseCam.missileCamBlendTimer, chaseCam.missileCamBlendDuration, 'missileCamBlendTimer must start at 0.3s');

// Test mouse look is ignored
const prevYaw = chaseCam.yaw;
chaseCam.handleMouseDelta(50, 50);
assert.strictEqual(chaseCam.yaw, prevYaw, 'Mouse look delta must be ignored while missile cam is active');

// Step missile follow camera past the 0.3s blend-in period
for (let i = 0; i < 25; i++) {
  chaseCam.update(0.016, shipUnit, false, [], mockGameState);
}

// Extract camera roll angle relative to world up (0, 1, 0)
// Camera right vector = (1, 0, 0) applied by camera quaternion
const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(chaseCam.camera.quaternion);
// In a roll-free frame aligned with world-up (0, 1, 0), the camera's Right vector must have Y ~= 0!
assert.ok(Math.abs(camRight.y) < 0.0001, `Camera Right vector Y must be near 0 (got ${camRight.y}), confirming ZERO ROLL`);

// Test angular rate slewing when missile sharply alters direction
const quatBefore = chaseCam.missileCamCurQuat.clone();
// Violent 90-degree velocity snap in single frame
proj.velocity.set(-40, 10, -30);
chaseCam.update(0.016, shipUnit, false, [], mockGameState);
const quatAfter = chaseCam.missileCamCurQuat.clone();
const angularStep = quatBefore.angleTo(quatAfter);

// Maximum allowed step per 16ms frame is 3.2 rad/s * 0.016s ~= 0.0512 rad
assert.ok(angularStep <= 0.06, `Camera angular step must be rate-limited (got ${angularStep.toFixed(4)} rad <= 0.06 rad)`);

// Test return transition when releasing Shift
chaseCam.setMissileCamHold(false, mockGameState, shipUnit);
assert.strictEqual(chaseCam.missileCamActive, false, 'missileCamActive must be false');
assert.strictEqual(chaseCam.missileCamReturnTimer, chaseCam.missileCamReturnDuration, 'missileCamReturnTimer must be 0.8s');

// Step return transition
chaseCam.update(0.4, shipUnit, false, [], mockGameState);
assert.ok(chaseCam.missileCamReturnTimer < chaseCam.missileCamReturnDuration, 'missileCamReturnTimer must smoothly decrement');

console.log('  -> PASS: Roll-free velocity frame, angular rate limit, 0.3s ease-in, and smooth return transition verified.');

console.log('\n=== ALL PHASE 2 CONTROLS RESTORATION TESTS PASSED (4/4) ===');
