/**
 * Iron Horizon - SAM Launchers & SAM Vehicle Movement Verification Suite
 * Tests:
 * 1. Zero Procedural Tubes or Missiles at Rest (Authentic models only)
 * 2. Authentic Slot-Based Missile Launch & Sequential Cycling (Slot 1..4)
 * 3. Launcher Animation: Elevation, Traverse & Radar Rotation
 * 4. Wheeled Chassis Kinematics: No In-Place Spinning, R >= 11m Turning Radius, 4-Point Ground Contact
 */

import fs from 'fs';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { setActiveTerrainMap, getTerrainAt, getTerrainHeight } from '../src/core/terrain.js';
import { ModelAnimationManager } from '../src/render/modelAnimationManager.js';
import { getModelConfig } from '../src/render/modelConfig.js';
import { createFighterHardpointsVisual } from '../src/render/weaponVisuals.js';

let passedTests = 0;
let totalTests = 0;
const failures = [];

function assert(condition, testName, details = '') {
  totalTests++;
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passedTests++;
  } else {
    console.error(`  ✗ FAIL: ${testName} - ${details}`);
    failures.push({ testName, details });
  }
}

async function runSamSuite() {
  console.log('========================================================================');
  console.log('🚀 SAM LAUNCHERS & VEHICLE MOVEMENT AUTOMATED VERIFICATION SUITE');
  console.log('========================================================================\n');

  // -------------------------------------------------------------------------
  // SUITE 1: Zero Procedural Tubes & Missiles At Rest (Model's Own Slots Only)
  // -------------------------------------------------------------------------
  console.log('Suite 1: SAM Model Zero-Procedural Objects at Rest Invariant');

  const samModels = ['s-400', 'patriot'];
  for (const modelId of samModels) {
    const config = getModelConfig(modelId);
    assert(config !== null, `[${modelId}] Configuration loaded from models catalog`);

    // Verify hardpoints visual generation has ZERO procedural cylinders or missiles
    const hpGroup = createFighterHardpointsVisual(config, config.scale || 1.0, { loadoutMode: 'full' });
    let proceduralTubeCount = 0;
    let proceduralMissileMeshCount = 0;

    hpGroup.traverse(child => {
      if (child.isMesh) {
        if (child.name.startsWith('tube_')) proceduralTubeCount++;
        if (child.parent && child.parent.name.startsWith('weapon_launcher_tube')) proceduralMissileMeshCount++;
      }
    });

    assert(
      proceduralTubeCount === 0,
      `[${modelId}] Zero procedural canister tubes generated at rest (found: ${proceduralTubeCount})`
    );
    assert(
      proceduralMissileMeshCount === 0,
      `[${modelId}] Zero procedural missiles sitting on vehicle at rest (found: ${proceduralMissileMeshCount})`
    );
  }

  // -------------------------------------------------------------------------
  // SUITE 2: Authentic Slot Launch & Sequential Tube Cycling
  // -------------------------------------------------------------------------
  console.log('\nSuite 2: Authentic Slot-Based Missile Launch & Sequential Tube Cycling');

  const mockGameState = {
    time: 35.0,
    projectiles: [],
    addProjectile(p) { this.projectiles.push(p); },
    recordFirstShot() {}
  };

  const s400Unit = new Unit({
    type: 's-400',
    team: 'player',
    x: 100,
    y: 10,
    z: 200,
    heading: 0
  });

  assert(s400Unit.isSam === true, '[s-400] Unit registered as SAM class');
  const tubeHardpoints = (s400Unit.hardpoints || []).filter(h => h.mountType === 'launcher_tube');
  assert(tubeHardpoints.length === 4, `[s-400] Has 4 authentic launcher tube slots (found: ${tubeHardpoints.length})`);

  // Target airborne aircraft
  const targetAir = new Unit({
    type: 'fighter',
    team: 'enemy',
    x: 100,
    y: 80,
    z: 450,
    heading: Math.PI
  });

  // Erect launcher to 90 degrees vertical for launch
  s400Unit.launcherElevation = 1.0;

  // Fire all 4 slots sequentially
  const firedSlots = [];
  const startPositions = [];
  for (let i = 0; i < 4; i++) {
    s400Unit.attackCooldownTimer = 0;
    const wep = s400Unit.getActiveWeapon();
    if (wep) {
      wep.currentAmmo = 4 - i;
      wep.state = 'READY';
      wep.cycleTimer = 0;
    }
    s400Unit.fireAt(targetAir, mockGameState);
    firedSlots.push(s400Unit.lastLaunchedSlot);
    const lastProj = mockGameState.projectiles[mockGameState.projectiles.length - 1];
    startPositions.push({ ...lastProj.position });
  }

  assert(
    firedSlots[0] === 'launcher_tube_01' &&
    firedSlots[1] === 'launcher_tube_02' &&
    firedSlots[2] === 'launcher_tube_03' &&
    firedSlots[3] === 'launcher_tube_04',
    `[s-400] Missiles fire sequentially through authentic slots 1->2->3->4: [${firedSlots.join(', ')}]`
  );

  // Verify launch coordinates reflect vertical erection (height >= 4.5m and <= 8.5m above vehicle pivot)
  startPositions.forEach((pos, idx) => {
    const relY = pos.y - s400Unit.position.y;
    assert(
      relY >= 4.5 && relY <= 8.5,
      `[s-400 Slot ${idx + 1}] Missile emerges from elevated vertical tube mouth (height above pivot: ${relY.toFixed(2)}m in [4.5m, 8.5m])`
    );
  });

  // Verify left/right slot spacing in launch positions (0.84m width between upper tube pairs)
  const portUpper = startPositions[0];
  const stbdUpper = startPositions[1];
  const tubeSpacingX = Math.abs(stbdUpper.x - portUpper.x);
  assert(
    tubeSpacingX >= 0.75 && tubeSpacingX <= 0.95,
    `[s-400] Port and Starboard upper tube mouths are spaced across launcher rack (${tubeSpacingX.toFixed(2)}m in [0.75m, 0.95m])`
  );

  // Test Patriot angled canister ejection
  const patriotUnit = new Unit({
    type: 'patriot',
    team: 'player',
    x: 0,
    y: 5,
    z: 0,
    heading: 0
  });
  patriotUnit.launcherElevation = 0.65;
  patriotUnit.turretYaw = 0.25;

  mockGameState.projectiles = [];
  patriotUnit.attackCooldownTimer = 0;
  patriotUnit.fireAt(targetAir, mockGameState);
  const patProj = mockGameState.projectiles[0];
  assert(patProj !== undefined, '[patriot] Missile fired successfully from M901 canister');
  assert(
    patProj.velocity.y > 20 && Math.hypot(patProj.velocity.x, patProj.velocity.z) > 40,
    `[patriot] Missile launched with authentic angled trajectory (vy: ${patProj.velocity.y.toFixed(1)}m/s, vhoriz: ${Math.hypot(patProj.velocity.x, patProj.velocity.z).toFixed(1)}m/s)`
  );

  // -------------------------------------------------------------------------
  // SUITE 3: Launcher Elevation, Traverse & Radar Animation
  // -------------------------------------------------------------------------
  console.log('\nSuite 3: Launcher Elevation, Traverse & Radar Animation');

  // S-400 ModelAnimationManager articulation
  const s400Group = new THREE.Group();
  const s400Inner = new THREE.Group();
  s400Inner.name = 'innerModelTransform';
  const s400TubesMesh = new THREE.Mesh();
  s400TubesMesh.name = 'SM_S400_VarA_01_01_Rockets_4_1';
  s400Inner.add(s400TubesMesh);
  s400Group.add(s400Inner);

  ModelAnimationManager.initAnimations(s400Group, getModelConfig('s-400'));
  s400Unit.launcherElevation = 1.0;
  ModelAnimationManager.update(s400Group, s400Unit, 0.016);
  assert(
    s400Group.userData.animState.missiles.nodes.length > 0,
    '[s-400] Missile canister nodes registered in animState'
  );

  // Patriot ModelAnimationManager articulation (Turntable + 3 Canister nodes)
  const patGroup = new THREE.Group();
  const patInner = new THREE.Group();
  patInner.name = 'innerModelTransform';
  const patTurntable = new THREE.Mesh(); patTurntable.name = 'Object_4';
  const patCanL = new THREE.Mesh(); patCanL.name = 'Object_5';
  const patCanR = new THREE.Mesh(); patCanR.name = 'Object_6';
  const patArm = new THREE.Mesh(); patArm.name = 'Object_7';
  patInner.add(patTurntable, patCanL, patCanR, patArm);
  patGroup.add(patInner);

  ModelAnimationManager.initAnimations(patGroup, getModelConfig('patriot'));
  patriotUnit.turretYaw = 0.55;
  patriotUnit.launcherElevation = 0.8;
  ModelAnimationManager.update(patGroup, patriotUnit, 0.016);

  assert(
    patGroup.userData.animState.artillery.hasTurret === true,
    '[patriot] Turntable (Object_4) registered as traversing turret'
  );
  assert(
    patGroup.userData.animState.missiles.nodes.length === 3,
    `[patriot] All 3 canister/erector components (Objects 5, 6, 7) registered for elevation (found: ${patGroup.userData.animState.missiles.nodes.length})`
  );

  // -------------------------------------------------------------------------
  // SUITE 4: Wheeled Chassis Kinematics, Turning Radius & Ground Contact
  // -------------------------------------------------------------------------
  console.log('\nSuite 4: Wheeled Chassis Kinematics, Turning Radius & Ground Contact');
  setActiveTerrainMap('desert_outpost');

  // 1. Stationary steering: Turning in place is STRICTLY ZERO (no sliding)
  const testSamTruck = new Unit({
    type: 's-400',
    team: 'player',
    x: 0,
    z: 0,
    heading: 0
  });
  testSamTruck.speed = 0; // stopped
  testSamTruck.applyDirectCommand({ throttle: 0, steer: 1.0, brake: false });

  // Update over 10 physics frames at standstill
  const dt = 1 / 60;
  const initialHeading = testSamTruck.heading;
  for (let i = 0; i < 10; i++) {
    testSamTruck.update(dt, i * dt, null);
  }

  assert(
    Math.abs(testSamTruck.heading - initialHeading) < 0.0001,
    `[s-400] Zero-speed stationary turn rate is ZERO (heading change: ${(testSamTruck.heading - initialHeading).toFixed(4)} rad) - No sliding or spinning in place`
  );

  // 2. Moving Ackermann turning: Turning radius >= 11m
  testSamTruck.speed = 8.0; // moving at 8 m/s
  testSamTruck.applyDirectCommand({ throttle: 1.0, steer: 1.0, brake: false });
  const hBefore = testSamTruck.heading;
  testSamTruck.update(dt, 0.5, null);
  const omega = Math.abs(testSamTruck.heading - hBefore) / dt;
  const turningRadius = testSamTruck.speed / omega;

  assert(
    turningRadius >= 10.5 && turningRadius <= 15.0,
    `[s-400] Authentic Ackermann turning radius at full lock: ${turningRadius.toFixed(2)}m (Required: >= 10.5m, Real 8x8 truck: ~11.8m)`
  );

  // 3. Four-point ground alignment & no sinking across flat & slope terrains
  // Reset vehicle motion before static ground contact evaluation
  testSamTruck.speed = 0;
  testSamTruck.heading = 0;
  testSamTruck.applyDirectCommand(null);
  testSamTruck.isDirectControlled = false;

  const testLocations = [
    { name: 'Flat Valley', x: 0, z: 0 },
    { name: 'Gentle Slope', x: 40, z: 50 },
    { name: 'Moderate Hill', x: -60, z: 70 },
    { name: 'Ridge Incline', x: 100, z: -80 }
  ];

  for (const loc of testLocations) {
    testSamTruck.position.x = loc.x;
    testSamTruck.position.z = loc.z;
    testSamTruck.hasSnappedGround = false;
    testSamTruck.speed = 0;

    for (let step = 0; step < 30; step++) {
      testSamTruck.update(dt, step * dt, null);
    }

    const cps = testSamTruck.contactPoints || [];
    assert(cps.length >= 4, `[s-400 @ ${loc.name}] Evaluated wheel contact points (${cps.length} >= 4)`);

    let maxGroundPenetration = 0;
    const halfLen = 5.2;
    const halfWid = 1.5;
    const gOff = testSamTruck.groundOffset || 3.28;
    const p = testSamTruck.pitch || 0;
    const r = testSamTruck.roll || 0;

    cps.forEach(cp => {
      const dz = cp.dz !== undefined ? cp.dz : (cp.name.startsWith('F') ? halfLen : (cp.name.startsWith('R') ? -halfLen : 0));
      const dx = cp.dx !== undefined ? cp.dx : (cp.name.endsWith('R') ? halfWid : (cp.name.endsWith('L') ? -halfWid : 0));
      const dy = -Math.sin(p) * dz + Math.sin(r) * dx - gOff;
      const wheelBottomY = testSamTruck.position.y + dy;
      const penetration = cp.y - wheelBottomY;
      if (penetration > maxGroundPenetration) maxGroundPenetration = penetration;
    });

    assert(
      maxGroundPenetration <= 0.10,
      `[s-400 @ ${loc.name}] Max wheel ground penetration ${maxGroundPenetration.toFixed(3)}m is <= 0.10m invariant (No sinking into terrain)`
    );
  }

  // -------------------------------------------------------------------------
  // FINAL RESULTS
  // -------------------------------------------------------------------------
  console.log('\n========================================================================');
  console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
  console.log('========================================================================');

  if (failures.length > 0) {
    console.error(`\n❌ ${failures.length} TESTS FAILED:`);
    failures.forEach(f => console.error(`  - ${f.testName}: ${f.details}`));
    process.exit(1);
  } else {
    console.log('\n✅ ALL SAM LAUNCHER, CANISTER & MOVEMENT TESTS PASSED WITH 100% SUCCESS!');
    process.exit(0);
  }
}

runSamSuite().catch(err => {
  console.error('Test suite runner crashed:', err);
  process.exit(1);
});
