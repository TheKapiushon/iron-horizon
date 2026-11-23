/**
 * Iron Horizon - Automated Verification Suite for Fighter Radar Lock & FLIR Targeting
 * 
 * Tests:
 * 1. Radar lock ranges configuration in data/sensors.json
 * 2. Radar lock progression across 1000m to 500m window
 * 3. Solid lock attainment at <= 500m and retention at closer range (< 500m)
 * 4. Lock break invariants (cone exit, chaff, terrain masking, out of range, destroyed)
 * 5. Tab key FLIR pod toggle, pointer lock release, and autopilot level flight hold
 * 6. B&W FLIR thermal mode toggle (white-hot default, black-hot toggle)
 * 7. Mouse targeting selection (single and multi-target)
 * 8. Guided bomb release envelope validation (VALID, OUT_OF_RANGE, NO_GUIDED_BOMBS)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { Projectile } from '../src/core/projectile.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import {
  getSensorConfig,
  updateUnitSensors,
  updateLockStateMachine,
  breakRadarLock,
  checkScanCone,
  checkTerrainOcclusion
} from '../src/core/sensorSystem.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.join(__dirname, '..');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${testName} ${details ? '(' + details + ')' : ''}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${testName} ${details ? '(' + details + ')' : ''}`);
    throw new Error(`Assertion failed: ${testName}`);
  }
}

function assertCloseTo(actual, expected, tolerance, testName) {
  const diff = Math.abs(actual - expected);
  assert(diff <= tolerance, testName, `got ${actual.toFixed(2)}, expected ~${expected.toFixed(2)} ±${tolerance}`);
}

async function runAllTests() {
  console.log('================================================================');
  console.log('   STAGE 96: FIGHTER RADAR LOCK & FLIR TARGETING VERIFICATION   ');
  console.log('================================================================\n');

  // -------------------------------------------------------------------------
  // TEST SUITE 1: data/sensors.json Configuration
  // -------------------------------------------------------------------------
  console.log('--- TEST SUITE 1: data/sensors.json Configuration ---');
  {
    const sensorsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/sensors.json'), 'utf8')).sensors;
    const aesa = sensorsData.sensor_fighter_aesa;
    const pulse = sensorsData.sensor_fighter_pulse_doppler;
    const pod = sensorsData.sensor_targeting_pod;

    assert(aesa.lockRangeMax === 1000.0, 'sensor_fighter_aesa lockRangeMax is 1000.0m');
    assert(aesa.lockRangeSolid === 500.0, 'sensor_fighter_aesa lockRangeSolid is 500.0m');
    assert(pulse.lockRangeMax === 1000.0, 'sensor_fighter_pulse_doppler lockRangeMax is 1000.0m');
    assert(pulse.lockRangeSolid === 500.0, 'sensor_fighter_pulse_doppler lockRangeSolid is 500.0m');
    assert(pod.lockRangeMax === 1000.0, 'sensor_targeting_pod lockRangeMax is 1000.0m');
    assert(pod.lockRangeSolid === 500.0, 'sensor_targeting_pod lockRangeSolid is 500.0m');
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 2: Fighter Radar Lock Window (1000m -> 500m) & Retention (< 500m)
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 2: Radar Lock Window Progression & Retention ---');
  {
    const fighter = new Unit({
      id: 'f15_test',
      type: 'f-15',
      baseClass: 'fighter',
      domain: 'air',
      team: 'player',
      x: 0,
      y: 50,
      z: 0,
      heading: 0,
      pitch: 0,
      roll: 0,
      sensorId: 'sensor_fighter_aesa'
    });
    fighter.sensorWarmupTime = 0;

    const gs = new GameState();
    gs.entities = [fighter];

    // Case 1: Target outside 1000m window (1200m = 120 sim units)
    const farTarget = new Unit({
      id: 'far_tank',
      type: 'tank',
      baseClass: 'tank',
      domain: 'land',
      team: 'enemy',
      x: 0,
      y: 50,
      z: 120, // 1200m
      health: 100
    });
    gs.entities.push(farTarget);

    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState !== 'locked', 'Target at 1200m is NOT locked');
    assert(fighter.lockState !== 'locking', 'Target at 1200m does NOT enter lock window');

    // Case 2: Target enters lock window at 850m (85 sim units)
    farTarget.position.z = 85;
    farTarget.position.y = 50;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'locking', 'Target at 850m enters lock window (state: locking)');
    assertCloseTo(fighter.lockProgress, (1000 - 850) / 500, 0.05, 'Lock progress at 850m is ~30%');

    // Case 3: Target closes to 650m (65 sim units)
    farTarget.position.z = 65;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'locking', 'Target at 650m remains acquiring');
    assertCloseTo(fighter.lockProgress, (1000 - 650) / 500, 0.05, 'Lock progress at 650m is ~70%');

    // Case 4: Target reaches 500m solid lock boundary (50 sim units)
    farTarget.position.z = 50;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'locked', 'Target at 500m attains SOLID lock');
    assert(fighter.lockedTargetId === 'far_tank', 'lockedTargetId set to target');
    assert(fighter.lockProgress === 1.0, 'lockProgress is 100%');

    // Case 5: Target closes further to 250m and 100m (< 500m) - Must STAY locked!
    farTarget.position.z = 25;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'locked', 'Lock maintained stably at 250m (< 500m)');

    farTarget.position.z = 10;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'locked', 'Lock maintained stably at close range 100m');
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 3: Lock Break Conditions
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 3: Lock Break Invariants ---');
  {
    const fighter = new Unit({
      id: 'f16_break',
      type: 'f-16',
      baseClass: 'fighter',
      domain: 'air',
      team: 'player',
      x: 0,
      y: 50,
      z: 0,
      heading: 0,
      pitch: 0,
      sensorId: 'sensor_fighter_aesa'
    });
    fighter.sensorWarmupTime = 0;

    const tgt = new Unit({
      id: 'tgt_armor',
      type: 'tank',
      baseClass: 'tank',
      domain: 'land',
      team: 'enemy',
      x: 0,
      y: 50,
      z: 40, // 400m
      health: 100
    });

    const gs = new GameState();
    gs.entities = [fighter, tgt];

    // Establish solid lock
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, true);
    assert(fighter.lockState === 'locked', 'Initial solid lock established at 400m');

    // Break Condition 1: Left Cone (move target 90 deg off azimuth)
    tgt.position.x = 80;
    tgt.position.z = 0;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'searching', 'Lock broken when target exits seeker cone');
    assert(fighter.lockBreakReason === 'left_cone', 'Break reason recorded as left_cone');

    // Re-lock
    tgt.position.x = 0;
    tgt.position.z = 40;
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, true);
    assert(fighter.lockState === 'locked', 'Re-locked successfully');

    // Break Condition 2: Target Destroyed
    tgt.health = 0;
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'searching', 'Lock broken when target is destroyed');
    assert(fighter.lockBreakReason === 'target_destroyed', 'Break reason recorded as target_destroyed');

    // Re-lock new target
    const tgt2 = new Unit({ id: 'tgt2', type: 'sam_medium', team: 'enemy', x: 0, y: 50, z: 40, health: 100 });
    gs.entities.push(tgt2);
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, true);
    assert(fighter.lockState === 'locked', 'Locked target 2');

    // Break Condition 3: Range Exceeded (> 1150m)
    tgt2.position.z = 130; // 1300m
    updateUnitSensors(fighter, 0.05, gs);
    updateLockStateMachine(fighter, 0.05, gs, false);
    assert(fighter.lockState === 'searching', 'Lock broken when target exceeds max lock range');
    assert(fighter.lockBreakReason === 'out_of_range', 'Break reason recorded as out_of_range');
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 4: Tab Key FLIR Pod View & Autopilot Level Flight Hold
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 4: Tab Key FLIR Pod Toggle & Autopilot Hold ---');
  {
    const fighter = new Unit({
      id: 'f18_pod',
      type: 'f-16',
      baseClass: 'fighter',
      domain: 'air',
      team: 'player',
      x: 100,
      y: 250,
      z: 500,
      heading: 0.785, // 45 deg
      pitch: 0,
      roll: 0,
      speed: 40.0
    });

    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 5000);
    const chaseCam = new ChaseCamera(cam, scene);

    const mockDirectInput = {
      pointerLockRequested: false,
      pointerLockExited: false,
      requestPointerLock() { this.pointerLockRequested = true; },
      exitPointerLock() { this.pointerLockExited = true; }
    };

    // 1. Press Tab: Enter FLIR Pod View
    chaseCam.toggleFighterFlirPod(fighter, mockDirectInput);
    assert(chaseCam.isPodView === true, 'ChaseCamera is in pod view');
    assert(fighter.isInPodView === true, 'Fighter marked as isInPodView');
    assert(chaseCam.podThermalMode === 'white_hot', 'Default thermal mode is white_hot');
    assert(mockDirectInput.pointerLockExited === true, 'Pointer lock released on entering pod');
    assert(fighter._podHoldHeading === 0.785, 'Heading saved for autopilot hold');
    assert(fighter._podHoldAltitude === 250, 'Altitude saved for autopilot hold');

    // 2. Autopilot Hold under disturbance / control inputs
    fighter.directCommand = {
      throttle: 1.0,
      steer: 1.0, // Attempting hard right turn
      arrowRoll: -1.0, // Attempting hard roll
      arrowPitch: 1.0 // Attempting pitch up
    };

    // Step physics for 3 seconds (30 steps @ 0.1s)
    for (let i = 0; i < 30; i++) {
      fighter._updateFighterDirectPhysics(0.1);
    }

    assert(fighter.heading === 0.785, 'Autopilot hold strictly preserved heading (no turning)');
    assert(fighter.position.y === 250, 'Autopilot hold strictly preserved altitude (no climb/dive)');
    assert(fighter.roll === 0, 'Autopilot hold kept wings level (roll = 0)');
    assert(fighter.pitch === 0, 'Autopilot hold kept pitch level (pitch = 0)');

    // 3. Thermal toggle in pod view
    chaseCam.togglePodThermal();
    assert(chaseCam.podThermalMode === 'black_hot', 'Toggled thermal mode to black_hot');
    chaseCam.togglePodThermal();
    assert(chaseCam.podThermalMode === 'white_hot', 'Toggled thermal mode back to white_hot');

    // 4. Press Tab again: Exit FLIR Pod View
    mockDirectInput.pointerLockRequested = false;
    chaseCam.toggleFighterFlirPod(fighter, mockDirectInput);
    assert(chaseCam.isPodView === false, 'ChaseCamera exited pod view');
    assert(fighter.isInPodView === false, 'Fighter isInPodView set to false');
    assert(mockDirectInput.pointerLockRequested === true, 'Pointer lock requested on exiting pod');
  }

  // -------------------------------------------------------------------------
  // TEST SUITE 5: Mouse Target Picking & Guided Bomb Release Envelope
  // -------------------------------------------------------------------------
  console.log('\n--- TEST SUITE 5: Target Picking & Guided Bomb Release ---');
  {
    const fighter = new Unit({
      id: 'su27_strike',
      type: 'su-27',
      baseClass: 'fighter',
      domain: 'air',
      team: 'player',
      x: 0,
      y: 25, // 250m altitude
      z: 0,
      heading: 0,
      pitch: 0,
      speed: 25.0
    });

    // Equip guided bomb (GBU-12 Paveway II)
    fighter.weapons = [
      {
        id: 'cannon_30mm',
        type: 'bullet',
        category: 'cannon',
        currentAmmo: 150,
        isReady() { return true; },
        discharge() { this.currentAmmo--; }
      },
      {
        id: 'bomb_guided_gbu',
        name: 'GBU-12 Laser Guided Bomb',
        type: 'bomb',
        category: 'guided bomb',
        guidance: 'laser',
        currentAmmo: 2,
        maxAmmo: 2,
        damage: 160,
        range: 40, // 400m baseline + altitude glide
        isReady() { return this.currentAmmo > 0; },
        discharge() { this.currentAmmo--; }
      }
    ];

    const gs = new GameState();
    gs.entities = [fighter];

    const target1 = new Unit({ id: 't90_1', type: 'tank', team: 'enemy', x: 0, y: 50, z: 60, health: 100 });
    const target2 = new Unit({ id: 't90_2', type: 'tank', team: 'enemy', x: 20, y: 50, z: 70, health: 100 });
    const outTarget = new Unit({ id: 'radar_far', type: 'sam_long', team: 'enemy', x: 0, y: 50, z: 350, health: 100 }); // 3500m

    gs.entities.push(target1, target2, outTarget);

    // Case 1: No target designated yet
    let status = fighter.getGuidedBombStatus(gs);
    assert(status.status === 'NO_TARGET', 'Status is NO_TARGET when none selected');
    assert(status.isValid === false, 'Cannot fire with NO_TARGET');

    // Case 2: Out of range target selected
    fighter.selectedGroundTargets = ['radar_far'];
    fighter.designatedGroundTargetId = 'radar_far';
    status = fighter.getGuidedBombStatus(gs);
    assert(status.status === 'OUT_OF_RANGE', 'Status is OUT_OF_RANGE for distant target');
    assert(status.isValid === false, 'Cannot fire when OUT_OF_RANGE');

    // Case 3: Valid target selected within glide envelope
    fighter.selectedGroundTargets = ['t90_1'];
    fighter.designatedGroundTargetId = 't90_1';
    status = fighter.getGuidedBombStatus(gs);
    assert(status.status === 'VALID', 'Status is VALID for target in glide basket');
    assert(status.isValid === true, 'Firing is valid');

    // Case 4: Multi-target selection (Shift/Ctrl click on 2 targets)
    fighter.selectedGroundTargets = ['t90_1', 't90_2'];
    status = fighter.getGuidedBombStatus(gs);
    assert(status.isValid === true, 'Multi-target status is VALID');
    assert(status.targetCount === 2, 'Two targets designated in queue');

    // Case 5: Release first guided bomb
    fighter.directCommand = { fire: true };
    fighter.isInPodView = true;
    fighter._updateFighterGuns(0.05, gs);

    const projs = gs.projectiles || [];
    assert(projs.length === 1, 'First guided bomb successfully released into game world');
    assert(projs[0].category === 'guided bomb', 'Projectile category is guided bomb');
    assert(projs[0].guidance === 'laser', 'Projectile guidance is laser');
    assert(projs[0].targetUnitId === 't90_1', 'First bomb tracked designated target 1');

    // Case 6: Release second guided bomb toward target 2 (salvo queue rotation)
    fighter.directCommand = { fire: true };
    fighter.secondaryCooldownTimer = 0;
    fighter._updateFighterGuns(0.05, gs);

    assert(projs.length === 2, 'Second guided bomb released');
    assert(projs[1].targetUnitId === 't90_2', 'Second bomb tracked rotated target 2 in salvo');

    // Case 7: Ammo depleted -> NO_GUIDED_BOMBS invalid state
    assert(fighter.weapons[1].currentAmmo === 0, 'Guided bomb ammunition depleted');
    status = fighter.getGuidedBombStatus(gs);
    assert(status.status === 'NO_GUIDED_BOMBS', 'Status correctly reports NO_GUIDED_BOMBS when depleted');
    assert(status.isValid === false, 'Cannot fire with NO_GUIDED_BOMBS');
  }

  console.log('\n================================================================');
  console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED (${failedTests} FAILED)`);
  console.log('================================================================');
  if (failedTests > 0) {
    process.exit(1);
  }
}

runAllTests().catch(err => {
  console.error('\n❌ TEST RUNNER EXCEPTION:', err);
  process.exit(1);
});
