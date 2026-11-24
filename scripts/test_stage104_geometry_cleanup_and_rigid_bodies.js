import * as THREE from 'three';
import fs from 'fs';
import path from 'path';
import { ModelAnimationManager } from '../src/render/modelAnimationManager.js';
import { getModelConfig, MODEL_CONFIG } from '../src/render/modelConfig.js';
import { Unit } from '../src/core/unit.js';

console.log('================================================================');
console.log(' STAGE 104: PROCEDURAL GEOMETRY PURGE, RIGID HULLS & SHIP PITCH ');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failCount++;
  }
}

// ---------------------------------------------------------------------------
// SUITE 1: Procedural Bay Door Purge
// ---------------------------------------------------------------------------
console.log('\n--- TEST SUITE 1: Procedural Bay Door Purge on Aircraft ---');

const airModelsToTest = ['b2', 'b-52', 'tu-160', 'su-35', 'su-57', 'f-16', 'f-5'];
for (const modelKey of airModelsToTest) {
  const config = getModelConfig(modelKey) || {};
  const root = new THREE.Group();
  root.name = 'unitModelMesh';
  const scaledNode = new THREE.Group();
  scaledNode.name = 'innerModelTransform';
  root.add(scaledNode);

  const mockUnit = {
    id: `test_${modelKey}`,
    type: 'fighter',
    domain: 'air',
    bayDoorOpen: true,
    bayDoorFactor: 1.0,
    speed: 50
  };

  ModelAnimationManager.initAnimations(root, config);
  ModelAnimationManager.update(root, mockUnit, 0.016, { dropAirToGround: true });

  const procBay = root.getObjectByName('proceduralBayDoors');
  assert(!procBay, `Model "${modelKey}" must NOT have proceduralBayDoors (actual: ${Boolean(procBay)})`);
}

// ---------------------------------------------------------------------------
// SUITE 2: Detaching Parts Fix - 360° Camera Sweep Rigid Body Invariant
// ---------------------------------------------------------------------------
console.log('\n--- TEST SUITE 2: 360° Camera Sweep & Turret/Hull Separation Test ---');

// Test Type 054A Frigate
{
  const frigateConfig = getModelConfig('roose-type-054a_class_frigate');
  const shipRoot = new THREE.Group();
  shipRoot.name = 'unitModelMesh';
  const inner = new THREE.Group();
  inner.name = 'innerModelTransform';
  shipRoot.add(inner);

  // Add mock meshes matching 054A nodes (including Object_5 which was wrongly picked as barrel)
  const obj5 = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 30));
  obj5.name = 'Object_5'; // The bow
  inner.add(obj5);

  const mockShip = {
    id: 'test_054a',
    type: 'ship',
    domain: 'sea',
    heading: 0,
    turretYaw: 0,
    turretPitch: 0
  };

  ModelAnimationManager.initAnimations(shipRoot, frigateConfig);

  // Sweep camera / aim through full 360 yaw and +-45 deg pitch
  let maxBowPitchDelta = 0;
  for (let yaw = -Math.PI; yaw <= Math.PI; yaw += 0.5) {
    for (let pitch = -0.78; pitch <= 0.78; pitch += 0.25) {
      mockShip.turretYaw = yaw;
      mockShip.turretPitch = pitch;
      ModelAnimationManager.update(shipRoot, mockShip, 0.016);
      maxBowPitchDelta = Math.max(maxBowPitchDelta, Math.abs(obj5.rotation.x));
    }
  }

  assert(maxBowPitchDelta === 0, `Type 054A frigate bow (Object_5) must stay rigid with hull during camera sweep (max delta: ${maxBowPitchDelta.toFixed(4)} rad)`);
}

// Test Chieftain MK-5 Tank
{
  const tankConfig = getModelConfig('chieftain_mk-5');
  const tankRoot = new THREE.Group();
  tankRoot.name = 'unitModelMesh';
  const inner = new THREE.Group();
  inner.name = 'innerModelTransform';
  tankRoot.add(inner);

  const obj2 = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 7));
  obj2.name = 'Object_2'; // Upper hull
  inner.add(obj2);

  const obj5 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4));
  obj5.name = 'Object_5'; // Lower chassis piece
  inner.add(obj5);

  const mockTank = {
    id: 'test_chieftain',
    type: 'tank',
    domain: 'land',
    heading: 0,
    turretYaw: 0,
    turretPitch: 0
  };

  ModelAnimationManager.initAnimations(tankRoot, tankConfig);

  let maxHullYawDelta = 0;
  let maxChassisPitchDelta = 0;
  for (let yaw = -Math.PI; yaw <= Math.PI; yaw += 0.5) {
    for (let pitch = -0.4; pitch <= 0.4; pitch += 0.2) {
      mockTank.turretYaw = yaw;
      mockTank.turretPitch = pitch;
      ModelAnimationManager.update(tankRoot, mockTank, 0.016);
      maxHullYawDelta = Math.max(maxHullYawDelta, Math.abs(obj2.rotation.y));
      maxChassisPitchDelta = Math.max(maxChassisPitchDelta, Math.abs(obj5.rotation.x));
    }
  }

  assert(maxHullYawDelta === 0, `Chieftain MK-5 hull (Object_2) must NOT detach or rotate with camera (max delta: ${maxHullYawDelta.toFixed(4)} rad)`);
  assert(maxChassisPitchDelta === 0, `Chieftain MK-5 chassis (Object_5) must NOT pitch with camera (max delta: ${maxChassisPitchDelta.toFixed(4)} rad)`);
}

// Test Leopard 2A7V Tank
{
  const leopardConfig = getModelConfig('leopard_2a7v');
  const leoRoot = new THREE.Group();
  leoRoot.name = 'unitModelMesh';
  const inner = new THREE.Group();
  inner.name = 'innerModelTransform';
  leoRoot.add(inner);

  const obj5 = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 4));
  obj5.name = 'Object_5';
  inner.add(obj5);

  const mockLeo = {
    id: 'test_leo',
    type: 'tank',
    domain: 'land',
    heading: 0,
    turretYaw: 0,
    turretPitch: 0
  };

  ModelAnimationManager.initAnimations(leoRoot, leopardConfig);

  let maxLeoDelta = 0;
  for (let pitch = -0.5; pitch <= 0.5; pitch += 0.25) {
    mockLeo.turretPitch = pitch;
    ModelAnimationManager.update(leoRoot, mockLeo, 0.016);
    maxLeoDelta = Math.max(maxLeoDelta, Math.abs(obj5.rotation.x));
  }

  assert(maxLeoDelta === 0, `Leopard 2A7V Object_5 must stay rigid with hull (max delta: ${maxLeoDelta.toFixed(4)} rad)`);
}

// ---------------------------------------------------------------------------
// SUITE 3: Whitelisted Nodes Allowed Movement (S-400 & Patriot)
// ---------------------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Whitelisted SAM Nodes Functionality ---');
{
  const s400Config = getModelConfig('s-400');
  const s400Root = new THREE.Group();
  s400Root.name = 'unitModelMesh';
  const inner = new THREE.Group();
  inner.name = 'innerModelTransform';
  s400Root.add(inner);

  const tubes = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 2));
  tubes.name = 'SM_S400_VarA_01_01_Rockets_4_1';
  inner.add(tubes);

  const mockS400 = {
    id: 'test_s400',
    type: 'sam_long',
    domain: 'land',
    isErecting: true,
    launcherPitch: 1.5708
  };

  ModelAnimationManager.initAnimations(s400Root, s400Config);
  ModelAnimationManager.update(s400Root, mockS400, 0.016);

  assert(s400Root.userData.animState.missiles.hasNodes === true, 'S-400 launcher tubes node recognized in whitelist');
}

// ---------------------------------------------------------------------------
// SUITE 4: Realistic Ship Pitch and Roll Limits at Full Speed
// ---------------------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Realistic Ship Pitch & Roll Limits at Full Speed ---');

// 1. Frigate at Full Speed (42 kt = ~21.6 m/s) on rough sea
{
  const frigate = new Unit({
    id: 'frigate_sim',
    type: 'ship',
    modelId: 'roose-type-054a_class_frigate',
    team: 'player',
    position: { x: 0, y: 0, z: 0 },
    speed: 21.6, // ~42 kt
    maxSpeed: 21.6,
    heading: 0,
    length: 134,
    width: 16
  });

  const maxAllowedPitch = 5.0 * (Math.PI / 180); // 5 degrees
  const maxAllowedRoll = 10.0 * (Math.PI / 180); // 10 degrees

  let maxPitchEncountered = 0;
  let maxRollEncountered = 0;

  for (let t = 0; t < 20; t += 0.1) {
    const gameState = { time: t, units: [frigate] };
    frigate.directCommand = { keyW: true, throttle: 1.0, steer: Math.sin(t * 0.5) };
    frigate.update(0.1, t, gameState);

    maxPitchEncountered = Math.max(maxPitchEncountered, Math.abs(frigate.pitch));
    maxRollEncountered = Math.max(maxRollEncountered, Math.abs(frigate.roll));
  }

  const pitchDeg = maxPitchEncountered * (180 / Math.PI);
  const rollDeg = maxRollEncountered * (180 / Math.PI);

  assert(maxPitchEncountered <= maxAllowedPitch + 0.001,
    `Frigate pitch at full speed must be <= 5.0 deg (actual max: ${pitchDeg.toFixed(2)} deg)`);
  assert(maxRollEncountered <= maxAllowedRoll + 0.001,
    `Frigate roll at full speed must be <= 10.0 deg (actual max: ${rollDeg.toFixed(2)} deg)`);
}

// 2. Aircraft Carrier Pitch and Roll Limits (Length > 300m)
{
  const carrier = new Unit({
    id: 'carrier_sim',
    type: 'ship',
    modelId: 'uss_nimitz_cvn-68_aircraft_carrier',
    team: 'player',
    position: { x: 0, y: 0, z: 0 },
    speed: 15.0,
    maxSpeed: 15.0,
    heading: 0,
    length: 332,
    width: 78
  });

  const maxAllowedCarrierPitch = 1.5 * (Math.PI / 180); // 1.5 degrees
  const maxAllowedCarrierRoll = 3.0 * (Math.PI / 180); // 3.0 degrees

  let maxCarrierPitch = 0;
  let maxCarrierRoll = 0;

  for (let t = 0; t < 20; t += 0.1) {
    const gameState = { time: t, units: [carrier] };
    carrier.directCommand = { keyW: true, throttle: 1.0, steer: Math.sin(t * 0.3) };
    carrier.update(0.1, t, gameState);

    maxCarrierPitch = Math.max(maxCarrierPitch, Math.abs(carrier.pitch));
    maxCarrierRoll = Math.max(maxCarrierRoll, Math.abs(carrier.roll));
  }

  const pitchDeg = maxCarrierPitch * (180 / Math.PI);
  const rollDeg = maxCarrierRoll * (180 / Math.PI);

  assert(maxCarrierPitch <= maxAllowedCarrierPitch + 0.001,
    `Aircraft carrier pitch must be <= 1.5 deg (actual max: ${pitchDeg.toFixed(2)} deg)`);
  assert(maxCarrierRoll <= maxAllowedCarrierRoll + 0.001,
    `Aircraft carrier roll must be <= 3.0 deg (actual max: ${rollDeg.toFixed(2)} deg)`);
}

console.log('\n================================================================');
console.log(`RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log('================================================================');

if (failCount > 0) {
  process.exit(1);
} else {
  console.log('✅ ALL GEOMETRY PURGE, RIGID HULL, AND SHIP PITCH INVARIANTS PASSED!');
  process.exit(0);
}
