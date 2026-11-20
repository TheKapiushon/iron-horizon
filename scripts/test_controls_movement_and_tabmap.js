/**
 * scripts/test_controls_movement_and_tabmap.js
 * Verification test suite for vehicle movement controls, auto-reverse delay,
 * aircraft camera spring-back, and Tab tactical map multi-targeting.
 */

import assert from 'assert';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import { TacticalMap } from '../src/ui/tacticalMap.js';

console.log('================================================================');
console.log('   STAGE 82: CONTROLS & TAB TACTICAL MAP AUTOMATED VERIFICATION');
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
// TEST 1: Tank W/S Forward, Braking, and S Reverse Delay (0.45s)
// -----------------------------------------------------------------------------
runTest('Tank S-Key: Moving forward brakes, holding S when stopped engages reverse after 0.45s', () => {
  const tank = new Unit({
    id: 'test_m1a2',
    name: 'M1A2 Abrams',
    type: 'tank',
    domain: 'land',
    baseClass: 'tank',
    maxSpeed: 18.0,
    maxRevSpeed: 8.0,
    accel: 6.0,
    brakeForce: 12.0
  });

  // Step 1: Drive forward with W
  tank.directCommand = { throttle: 1.0, steer: 0, brake: false };
  for (let i = 0; i < 20; i++) {
    tank._updateTankDirectPhysics(0.05, null);
  }
  assert(tank.speed > 1.0, `Tank should accelerate forward, current speed: ${tank.speed}`);
  assert.strictEqual(tank.inReverseGear, false, 'Tank should not be in reverse gear');

  // Step 2: Press S while moving forward -> should brake, not reverse immediately
  tank.directCommand = { throttle: 0, steer: 0, brake: true };
  tank._updateTankDirectPhysics(0.05, null);
  assert.strictEqual(tank.isBraking, true, 'S while moving forward should engage brakes');
  assert.strictEqual(tank.inReverseGear, false, 'S while moving forward must not engage reverse immediately');

  // Decelerate until vehicle stops
  while (tank.speed > 0.15) {
    tank._updateTankDirectPhysics(0.05, null);
  }
  assert(tank.speed <= 0.15, 'Tank should decelerate to near 0');

  // Step 3: Hold S while stopped: timer accumulates until 0.45s
  tank._updateTankDirectPhysics(0.20, null);
  assert(tank.reverseHoldTimer >= 0.20, `reverseHoldTimer should advance: ${tank.reverseHoldTimer}`);
  assert.strictEqual(tank.inReverseGear, false, 'Before 0.45s delay, reverse should NOT be engaged yet');

  // Advance past 0.45s (0.20 + 0.30 = 0.50s >= 0.45s)
  tank._updateTankDirectPhysics(0.30, null);
  assert.strictEqual(tank.inReverseGear, true, 'At >= 0.45s hold, reverse gear MUST engage');

  // Continuing to hold S now drives in reverse (negative speed)
  for (let i = 0; i < 15; i++) {
    tank._updateTankDirectPhysics(0.05, null);
  }
  assert(tank.speed < -0.5, `Tank should now drive backwards with negative speed: ${tank.speed}`);

  // Step 4: Press W to cancel reverse and resume forward driving
  tank.directCommand = { throttle: 1.0, steer: 0, brake: false };
  tank._updateTankDirectPhysics(0.05, null);
  assert.strictEqual(tank.inReverseGear, false, 'Pressing W must immediately cancel reverse gear');
  assert.strictEqual(tank.reverseHoldTimer, 0, 'Pressing W must reset reverseHoldTimer');
});

// -----------------------------------------------------------------------------
// TEST 2: Tank Reverse Config Override (Disabling S Auto-Reverse)
// -----------------------------------------------------------------------------
runTest('Tank Reverse Config: autoReverseOnS=false or reverseEngageDelay=-1 disables auto-reverse', () => {
  const tank = new Unit({
    id: 'test_t90',
    name: 'T-90M',
    type: 'tank',
    domain: 'land',
    baseClass: 'tank',
    speed: 0
  });
  tank.directControlConfig = {
    reverseEngageDelay: -1, // Disabled
    autoReverseOnS: false
  };

  tank.directCommand = { throttle: 0, steer: 0, brake: true };
  for (let i = 0; i < 30; i++) {
    tank._updateTankDirectPhysics(0.05, null);
  }
  assert.strictEqual(tank.inReverseGear, false, 'Reverse gear should never engage when reverseEngageDelay is -1');
  assert.strictEqual(tank.speed, 0, 'Speed should remain 0 when reverse is disabled');
});

// -----------------------------------------------------------------------------
// TEST 3: Ship S-Key Telegraph Delay (0.50s from STOP to REV)
// -----------------------------------------------------------------------------
runTest('Ship S-Key: At STOP (telegraph index 1), holding S for 0.5s auto-shifts to REV', () => {
  const ship = new Unit({
    id: 'test_frigate',
    name: 'Frigate 054A',
    type: 'ship',
    domain: 'sea',
    baseClass: 'ship',
    speed: 0
  });

  ship.telegraphSteps = [
    { name: 'REV', speedRatio: -0.4 },
    { name: 'STOP', speedRatio: 0 },
    { name: 'SLOW', speedRatio: 0.33 },
    { name: 'HALF', speedRatio: 0.66 },
    { name: 'FULL', speedRatio: 1.0 }
  ];
  ship.currentTelegraphIndex = 1; // STOP
  ship.speed = 0;
  ship.canTraverse = () => true;
  assert.strictEqual(ship.currentTelegraphIndex, 1, 'Ship starts at STOP telegraph');

  ship.directCommand = { throttle: -1.0, brake: true, steer: 0, telegraphDelta: 0 };
  // Hold S for 0.30s (less than 0.50s threshold)
  ship._updateShipDirectPhysics(0.30, null);
  assert.strictEqual(ship.currentTelegraphIndex, 1, 'Telegraph should still be STOP before 0.5s delay');
  assert(ship.shipReverseHoldTimer >= 0.30, `shipReverseHoldTimer should accumulate: ${ship.shipReverseHoldTimer}`);

  // Hold S for additional 0.25s (total 0.55s >= 0.50s)
  ship._updateShipDirectPhysics(0.25, null);
  assert.strictEqual(ship.currentTelegraphIndex, 0, 'Telegraph should shift to REV (index 0) after 0.50s');

  // Pressing W immediately shifts up
  ship.directCommand = { throttle: 1.0, brake: false, steer: 0, telegraphDelta: 1 };
  ship._updateShipDirectPhysics(0.05, null);
  assert.strictEqual(ship.currentTelegraphIndex, 1, 'Pressing W shifts telegraph back up to STOP immediately');
});

// -----------------------------------------------------------------------------
// TEST 4: Aircraft Camera Free-Look Spring-Back
// -----------------------------------------------------------------------------
runTest('Aircraft Camera: Free-look rotation springs back smoothly to nose heading upon release', () => {
  const sceneMock = { add: () => {}, remove: () => {} };
  const camObj = new THREE.PerspectiveCamera(50, 1.77, 0.1, 1000);
  const cam = new ChaseCamera(camObj, sceneMock);

  const fighter = new Unit({
    id: 'f15_test',
    type: 'fighter',
    domain: 'air',
    baseClass: 'fighter',
    position: { x: 0, y: 300, z: 0 },
    heading: 0,
    pitch: 0,
    roll: 0
  });

  cam.freeLookActive = true;
  cam.currentUnitType = 'fighter';
  cam.currentUnitDomain = 'air';

  // User pans camera in free-look
  cam.handleMouseDelta(300, 0);
  assert(Math.abs(cam.freeLookYaw) > 0.1, `Camera freeLookYaw should be non-zero after mouse pan: ${cam.freeLookYaw}`);

  const initialYawOffset = cam.freeLookYaw;

  // Release free-look (player lets go of free-look key)
  cam.freeLookActive = false;

  // Let 10 frames pass without mouse input (simulating spring-back return)
  for (let i = 0; i < 10; i++) {
    cam.update(0.033, fighter, false, [], null);
  }

  assert(Math.abs(cam.freeLookYaw) < Math.abs(initialYawOffset),
    `Camera freeLookYaw must spring back toward zero (Initial: ${initialYawOffset}, Current: ${cam.freeLookYaw})`);
});

// -----------------------------------------------------------------------------
// TEST 5: Tab Tactical Map - Single Click & Shift/Ctrl Multi-Selection
// -----------------------------------------------------------------------------
runTest('Tab Tactical Map: Single click selects 1 target; Shift-click adds multi-targets up to ammo', () => {
  const tacMap = new TacticalMap();
  tacMap.playerUnit = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    weapons: [
      {
        id: 'ship_cruise_missile',
        displayName: 'BGM-109 Tomahawk',
        currentAmmo: 4,
        magazineSize: 4,
        range: 1500,
        isReady: () => true
      }
    ]
  });

  const tgt1 = { id: 'base_alpha', type: 'structure', name: 'Coastal Base Alpha', position: { x: 200, y: 0, z: 200 } };
  const tgt2 = { id: 'base_bravo', type: 'structure', name: 'Airfield Runway', position: { x: 400, y: 0, z: 300 } };
  const tgt3 = { id: 'enemy_ship', type: 'unit', domain: 'sea', name: 'Enemy Destroyer', position: { x: 300, y: 0, z: 500 } };

  // 1. Single click selects single target
  tacMap.selectTarget(tgt1, false);
  assert.strictEqual(tacMap.selectedTargets.length, 1, 'Single click must set 1 target');
  assert.strictEqual(tacMap.selectedTargets[0].id, 'base_alpha');

  // Single click on a different target replaces the selection
  tacMap.selectTarget(tgt2, false);
  assert.strictEqual(tacMap.selectedTargets.length, 1, 'Single click on another target replaces previous selection');
  assert.strictEqual(tacMap.selectedTargets[0].id, 'base_bravo');

  // 2. Shift/Ctrl click adds multi-target
  tacMap.selectTarget(tgt1, true); // Add tgt1
  assert.strictEqual(tacMap.selectedTargets.length, 2, 'Shift-click should add second target');

  tacMap.selectTarget(tgt3, true); // Add tgt3
  assert.strictEqual(tacMap.selectedTargets.length, 3, 'Shift-click should add third target');

  // Multi-selection is capped by currentAmmo (4)
  const tgt4 = { id: 'base_charlie', type: 'structure', name: 'Fuel Depot', position: { x: 500, y: 0, z: 200 } };
  const tgt5 = { id: 'base_delta', type: 'structure', name: 'Radar Tower', position: { x: 600, y: 0, z: 200 } };
  tacMap.selectTarget(tgt4, true);
  assert.strictEqual(tacMap.selectedTargets.length, 4, '4th target added up to ammo capacity');

  tacMap.selectTarget(tgt5, true);
  assert.strictEqual(tacMap.selectedTargets.length, 4, 'Cannot select more targets than available ammo (4)');
});

// -----------------------------------------------------------------------------
// TEST 6: Tab Tactical Map - Target Filtering by Weapon Type
// -----------------------------------------------------------------------------
runTest('Tab Tactical Map: Rejects airborne aircraft for cruise missiles and heavy guided bombs', () => {
  const tacMap = new TacticalMap();
  const shipWpn = { id: 'ship_cruise_missile', category: 'cruise missile' };
  const bombWpn = { id: 'bomber_guided_heavy_bomb', category: 'guided bomb' };

  const airTarget = { id: 'mig29', type: 'unit', domain: 'air', baseClass: 'fighter' };
  const seaTarget = { id: 'ship_enemy', type: 'unit', domain: 'sea', baseClass: 'ship' };
  const groundStructure = { id: 'bunker', type: 'structure', name: 'Ammo Bunker' };
  const tankTarget = { id: 't90', type: 'unit', domain: 'land', baseClass: 'tank' };

  // Ship cruise missile: accepts structures and ships; rejects aircraft and land armor
  assert.strictEqual(tacMap.isValidTargetForWeapon(airTarget, shipWpn), false, 'Ship cruise missile must NOT target airborne aircraft');
  assert.strictEqual(tacMap.isValidTargetForWeapon(seaTarget, shipWpn), true, 'Ship cruise missile can target enemy warship');
  assert.strictEqual(tacMap.isValidTargetForWeapon(groundStructure, shipWpn), true, 'Ship cruise missile can target ground structure');

  // Bomber guided bomb: accepts structures, tanks, ships; rejects airborne aircraft
  assert.strictEqual(tacMap.isValidTargetForWeapon(airTarget, bombWpn), false, 'Bomber guided bomb must NOT target airborne aircraft');
  assert.strictEqual(tacMap.isValidTargetForWeapon(tankTarget, bombWpn), true, 'Bomber guided bomb can target enemy tank');
  assert.strictEqual(tacMap.isValidTargetForWeapon(groundStructure, bombWpn), true, 'Bomber guided bomb can target structure');
});

// -----------------------------------------------------------------------------
// TEST 7: Salvo Range & Validity Calculation
// -----------------------------------------------------------------------------
runTest('Tab Tactical Map: Salvo validity checks ammo, range, and reload status correctly', () => {
  const tacMap = new TacticalMap();
  const wpn = {
    id: 'ship_cruise_missile',
    currentAmmo: 2,
    range: 1000,
    isReady: () => true
  };
  tacMap.playerUnit = new Unit({
    id: 'ship_01',
    type: 'ship',
    position: { x: 0, y: 0, z: 0 }
  });
  tacMap.playerUnit.weapons = [wpn];
  tacMap.maxCruiseRange = 1000;

  // No targets
  tacMap.selectedTargets = [];
  assert.strictEqual(tacMap._isSalvoValid().reason, 'NO_TARGETS');

  // In-range target (500m)
  tacMap.selectedTargets = [{ id: 'in_range', type: 'structure', position: { x: 500, y: 0, z: 0 }, inRange: true }];
  assert.strictEqual(tacMap._isSalvoValid().isValid, true);
  assert.strictEqual(tacMap._isSalvoValid().reason, 'READY');

  // Out-of-range target
  tacMap.selectedTargets = [{ id: 'out_range', type: 'structure', position: { x: 1500, y: 0, z: 0 }, inRange: false }];
  assert.strictEqual(tacMap._isSalvoValid().isValid, false);
  assert.strictEqual(tacMap._isSalvoValid().reason, 'OUT_OF_RANGE');

  // Zero ammo
  wpn.currentAmmo = 0;
  tacMap.selectedTargets = [{ id: 'in_range', type: 'structure', position: { x: 500, y: 0, z: 0 }, inRange: true }];
  assert.strictEqual(tacMap._isSalvoValid().isValid, false);
  assert.strictEqual(tacMap._isSalvoValid().reason, 'NO_AMMO');
});

console.log('\n================================================================');
console.log(`TEST RESULTS: ${passCount} / ${totalCount} PASSED (${Math.round((passCount / totalCount) * 100)}%)`);
console.log('================================================================\n');

if (passCount !== totalCount) {
  process.exit(1);
} else {
  process.exit(0);
}
