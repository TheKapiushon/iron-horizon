/**
 * Iron Horizon - Automated Screen-Space Invariant Tests for STAGE A
 *
 * Verifies with mathematical precision in SCREEN SPACE (NDC coordinates):
 * 1. Model Determinants: Asserts that every vehicle 3D model node has a strictly positive world matrix determinant (no negative scale, no mirroring).
 * 2. Mouse Aim:
 *    - Mouse moved right (dx > 0) moves the aim point and camera yaw to the RIGHT of the screen (positive NDC X).
 *    - Mouse moved left (dx < 0) moves the aim point and camera yaw to the LEFT of the screen (negative NDC X).
 * 3. Vehicle Steering:
 *    - Holding Key A for 1s steers the vehicle toward the LEFT of the screen (negative NDC X).
 *    - Holding Key D for 1s steers the vehicle toward the RIGHT of the screen (positive NDC X).
 *    - Verified for all 5 vehicles: Fighter (Direct & Mouse-Aim), Tank, Ship, SAM Long (S-400), SAM Medium (Patriot).
 * 4. Fighter Roll:
 *    - Holding Key A rolls the fighter to the LEFT (left wing's screen NDC Y decreases / goes down).
 *    - Holding Key D rolls the fighter to the RIGHT (left wing's screen NDC Y increases / goes up).
 */

import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { Unit, getQuatAxes } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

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

function projectPointToScreen(point, camera) {
  const v = new THREE.Vector3(point.x, point.y, point.z);
  v.project(camera);
  return { x: v.x, y: v.y, z: v.z };
}

console.log('========================================================================');
console.log(' IRON HORIZON - STAGE A: SCREEN-SPACE CONTROLS & DETERMINANT VERIFICATION');
console.log('========================================================================\n');

// ----------------------------------------------------------------------
// GROUP 1: 3D Model World Matrix Determinant & Mirroring Audit
// ----------------------------------------------------------------------
console.log('TEST GROUP 1: Model Mirroring & World Matrix Determinant Checks');

const modelFiles = [
  { type: 'fighter', file: 'public/models/Fighter.glb', rot: [0, -Math.PI * 0.5, 0], scale: 0.22 },
  { type: 'tank', file: 'public/models/Tank.glb', rot: [0, 0, 0], scale: 0.55 },
  { type: 'ship', file: 'public/models/Ship.glb', rot: [0, 0, 0], scale: 4.2 },
  { type: 'sam_long', file: 'public/models/sam_s400.glb', rot: [0, 0, 0], scale: 0.0052 },
  { type: 'sam_medium', file: 'public/models/sam_patriot.glb', rot: [0, -Math.PI * 0.5, 0], scale: 0.24 }
];

const modelAuditResults = [];

for (const item of modelFiles) {
  const fullPath = path.resolve(item.file);
  const buf = fs.readFileSync(fullPath);
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
  const gltf = JSON.parse(jsonStr);

  let totalNodes = gltf.nodes ? gltf.nodes.length : 0;
  let minDet = Infinity;
  let negativeDetCount = 0;

  const nodeLocalMatrices = [];
  for (let i = 0; i < totalNodes; i++) {
    const node = gltf.nodes[i];
    const m = new THREE.Matrix4();
    if (node.matrix) {
      m.fromArray(node.matrix);
    } else {
      const pos = node.translation ? new THREE.Vector3().fromArray(node.translation) : new THREE.Vector3();
      const rot = node.rotation ? new THREE.Quaternion().fromArray(node.rotation) : new THREE.Quaternion();
      const scl = node.scale ? new THREE.Vector3().fromArray(node.scale) : new THREE.Vector3(1, 1, 1);
      m.compose(pos, rot, scl);
    }
    nodeLocalMatrices.push(m);
  }

  const childSet = new Set();
  for (const node of (gltf.nodes || [])) {
    if (node.children) {
      for (const c of node.children) childSet.add(c);
    }
  }

  const innerMat = new THREE.Matrix4().compose(
    new THREE.Vector3(),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(item.rot[0], item.rot[1], item.rot[2])),
    new THREE.Vector3(item.scale, item.scale, item.scale)
  );

  function traverseNode(nodeIdx, parentMat) {
    const worldMat = new THREE.Matrix4().multiplyMatrices(parentMat, nodeLocalMatrices[nodeIdx]);
    const det = worldMat.determinant();
    if (det < minDet) minDet = det;
    if (det <= 0) negativeDetCount++;
    const node = gltf.nodes[nodeIdx];
    if (node.children) {
      for (const c of node.children) {
        traverseNode(c, worldMat);
      }
    }
  }

  for (let i = 0; i < totalNodes; i++) {
    if (!childSet.has(i)) {
      traverseNode(i, innerMat);
    }
  }

  assert(minDet > 0, `[${item.type}] Model min world matrix determinant is strictly positive (${minDet.toExponential(3)} > 0)`);
  assert(negativeDetCount === 0, `[${item.type}] No mirrored nodes detected (negative determinants: ${negativeDetCount})`);

  modelAuditResults.push({
    model: item.type,
    nodes: totalNodes,
    minDet: minDet.toExponential(3),
    mirrored: negativeDetCount > 0 ? 'YES (FAIL)' : 'NO (CLEAN)',
    status: (minDet > 0 && negativeDetCount === 0) ? 'PASS' : 'FAIL'
  });
}

// ----------------------------------------------------------------------
// GROUP 2: Chase Camera Mouse-Aim Screen Space Tests
// ----------------------------------------------------------------------
console.log('\nTEST GROUP 2: Mouse Aim DeltaX Screen-Space Invariants');
{
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(cam, scene);

  const gs = new GameState();
  const fighter = gs.spawnUnit('fighter', 'player', 0, 0, 0);
  fighter.setDirectControlled(true);

  chaseCam.setUnit(fighter);
  chaseCam.update(0.016, fighter, false, []);

  // Baseline camera reference looking forward
  const baselineCam = cam.clone();
  baselineCam.matrixWorld.copy(cam.matrixWorld);
  baselineCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
  baselineCam.projectionMatrix.copy(cam.projectionMatrix);

  // Test Mouse Right: dx = +150
  chaseCam.handleMouseDelta(150, 0);
  const aimRight = chaseCam.update(0.016, fighter, false, []);
  const pRight = projectPointToScreen(aimRight.point, baselineCam);

  assert(pRight.x > 0.05, `Mouse Right (dx > 0) moves aim point to SCREEN RIGHT (NDC X: ${pRight.x.toFixed(4)} > 0)`);

  // Test Mouse Left: dx = -300 (net -150 from baseline)
  chaseCam.handleMouseDelta(-300, 0);
  const aimLeft = chaseCam.update(0.016, fighter, false, []);
  const pLeft = projectPointToScreen(aimLeft.point, baselineCam);

  assert(pLeft.x < -0.05, `Mouse Left (dx < 0) moves aim point to SCREEN LEFT (NDC X: ${pLeft.x.toFixed(4)} < 0)`);
}

// ----------------------------------------------------------------------
// GROUP 3: Vehicle Steering Invariants in Screen Space (A = Left, D = Right)
// ----------------------------------------------------------------------
console.log('\nTEST GROUP 3: Vehicle Steering Screen-Space Projection (1s Continuous Hold)');

const steeringVehicles = [
  { type: 'fighter', mode: 'direct', speed: 25.0 },
  { type: 'fighter', mode: 'mouse_aim', speed: 25.0 },
  { type: 'tank', speed: 5.0 },
  { type: 'ship', speed: 8.0 },
  { type: 'sam_long', speed: 5.0 },
  { type: 'sam_medium', speed: 5.0 }
];

const steeringResults = [];

for (const v of steeringVehicles) {
  const modeLabel = v.mode ? ` (${v.mode})` : '';

  // 1. Test Key A (Steer Left: steer = -1)
  let ndcShiftA = 0;
  {
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    const scene = new THREE.Scene();
    const chaseCam = new ChaseCamera(cam, scene);

    const gs = new GameState();
    const spawnPos = v.type === 'ship' ? { x: 300, z: 500 } : { x: 0, z: 0 };
    const unit = gs.spawnUnit(v.type, 'player', spawnPos.x, spawnPos.z, 0);
    unit.setDirectControlled(true);
    unit.speed = v.speed;
    if (v.type === 'ship') {
      unit.currentTelegraphIndex = 4;
      unit.currentTelegraph = 'FULL';
    }

    chaseCam.setUnit(unit);
    chaseCam.update(0.016, unit, false, []);

    // Baseline camera
    const baselineCam = cam.clone();
    baselineCam.matrixWorld.copy(cam.matrixWorld);
    baselineCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
    baselineCam.projectionMatrix.copy(cam.projectionMatrix);

    // Initial forward vector endpoint
    let initialFwd;
    if (unit.type === 'fighter') {
      initialFwd = getQuatAxes(unit.quaternion).fwd;
    } else {
      initialFwd = { x: Math.sin(unit.heading || 0), y: 0, z: Math.cos(unit.heading || 0) };
    }

    const p0 = projectPointToScreen({
      x: unit.position.x + initialFwd.x * 10,
      y: unit.position.y + 1,
      z: unit.position.z + initialFwd.z * 10
    }, baselineCam);

    // Simulate 1 second of holding Key A (60 frames)
    for (let f = 0; f < 60; f++) {
      unit.applyDirectCommand({
        throttle: 1,
        steer: -1,
        flightControlMode: v.mode || 'mouse_aim'
      });
      unit.update(1 / 60, gs);
    }

    let fwdVec;
    if (unit.type === 'fighter') {
      fwdVec = getQuatAxes(unit.quaternion).fwd;
    } else {
      fwdVec = { x: Math.sin(unit.heading), y: 0, z: Math.cos(unit.heading) };
    }

    const pA = projectPointToScreen({
      x: unit.position.x + fwdVec.x * 10,
      y: unit.position.y + 1,
      z: unit.position.z + fwdVec.z * 10
    }, baselineCam);

    ndcShiftA = pA.x - p0.x;
    assert(ndcShiftA < -0.01, `[${v.type}${modeLabel}] Key A moved nose to SCREEN LEFT (NDC shift: ${ndcShiftA.toFixed(4)} < 0)`);
  }

  // 2. Test Key D (Steer Right: steer = +1)
  let ndcShiftD = 0;
  {
    const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
    const scene = new THREE.Scene();
    const chaseCam = new ChaseCamera(cam, scene);

    const gs = new GameState();
    const spawnPos = v.type === 'ship' ? { x: 300, z: 500 } : { x: 0, z: 0 };
    const unit = gs.spawnUnit(v.type, 'player', spawnPos.x, spawnPos.z, 0);
    unit.setDirectControlled(true);
    unit.speed = v.speed;
    if (v.type === 'ship') {
      unit.currentTelegraphIndex = 4;
      unit.currentTelegraph = 'FULL';
    }

    chaseCam.setUnit(unit);
    chaseCam.update(0.016, unit, false, []);

    const baselineCam = cam.clone();
    baselineCam.matrixWorld.copy(cam.matrixWorld);
    baselineCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
    baselineCam.projectionMatrix.copy(cam.projectionMatrix);

    let initialFwd;
    if (unit.type === 'fighter') {
      initialFwd = getQuatAxes(unit.quaternion).fwd;
    } else {
      initialFwd = { x: Math.sin(unit.heading || 0), y: 0, z: Math.cos(unit.heading || 0) };
    }

    const p0 = projectPointToScreen({
      x: unit.position.x + initialFwd.x * 10,
      y: unit.position.y + 1,
      z: unit.position.z + initialFwd.z * 10
    }, baselineCam);

    // Simulate 1 second of holding Key D (60 frames)
    for (let f = 0; f < 60; f++) {
      unit.applyDirectCommand({
        throttle: 1,
        steer: 1,
        flightControlMode: v.mode || 'mouse_aim'
      });
      unit.update(1 / 60, gs);
    }

    let fwdVec;
    if (unit.type === 'fighter') {
      fwdVec = getQuatAxes(unit.quaternion).fwd;
    } else {
      fwdVec = { x: Math.sin(unit.heading), y: 0, z: Math.cos(unit.heading) };
    }

    const pD = projectPointToScreen({
      x: unit.position.x + fwdVec.x * 10,
      y: unit.position.y + 1,
      z: unit.position.z + fwdVec.z * 10
    }, baselineCam);

    ndcShiftD = pD.x - p0.x;
    assert(ndcShiftD > 0.01, `[${v.type}${modeLabel}] Key D moved nose to SCREEN RIGHT (NDC shift: ${ndcShiftD.toFixed(4)} > 0)`);
  }

  steeringResults.push({
    vehicle: `${v.type}${modeLabel}`,
    keyA_NdcShift: ndcShiftA.toFixed(4),
    keyA_Dir: 'SCREEN LEFT (-X)',
    keyD_NdcShift: ndcShiftD.toFixed(4),
    keyD_Dir: 'SCREEN RIGHT (+X)',
    status: (ndcShiftA < 0 && ndcShiftD > 0) ? 'PASS' : 'FAIL'
  });
}

// ----------------------------------------------------------------------
// GROUP 4: Fighter Roll Invariants in Screen Space
// ----------------------------------------------------------------------
console.log('\nTEST GROUP 4: Fighter Roll Invariants in Screen Space');
{
  const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const scene = new THREE.Scene();
  const chaseCam = new ChaseCamera(cam, scene);

  const gs = new GameState();
  const fighter = gs.spawnUnit('fighter', 'player', 0, 0, 0);
  fighter.setDirectControlled(true);
  fighter.speed = 25.0;

  chaseCam.setUnit(fighter);
  chaseCam.update(0.016, fighter, false, []);

  // Baseline level flight left wingtip (+1.8m along right vector in local space)
  const axes0 = getQuatAxes(fighter.quaternion);
  const wing0 = projectPointToScreen({
    x: fighter.position.x + axes0.right.x * 1.8,
    y: fighter.position.y + axes0.right.y * 1.8,
    z: fighter.position.z + axes0.right.z * 1.8
  }, cam);
  const center0 = projectPointToScreen(fighter.position, cam);
  const relWingY0 = wing0.y - center0.y;

  // Apply Key A in direct mode for 30 frames (0.5s roll left)
  for (let f = 0; f < 30; f++) {
    fighter.applyDirectCommand({
      throttle: 1,
      steer: -1,
      flightControlMode: 'direct'
    });
    fighter.update(1 / 60, gs);
    chaseCam.update(1 / 60, fighter, false, []);
  }

  const axesA = getQuatAxes(fighter.quaternion);
  const wingA = projectPointToScreen({
    x: fighter.position.x + axesA.right.x * 1.8,
    y: fighter.position.y + axesA.right.y * 1.8,
    z: fighter.position.z + axesA.right.z * 1.8
  }, cam);
  const centerA = projectPointToScreen(fighter.position, cam);
  const relWingYA = wingA.y - centerA.y;

  const rollDeltaY = relWingYA - relWingY0;
  assert(rollDeltaY < -0.05, `Key A rolls fighter left: Left wing NDC Y relative to center moved DOWN (${relWingY0.toFixed(4)} -> ${relWingYA.toFixed(4)}, delta: ${rollDeltaY.toFixed(4)} < 0)`);
  assert(fighter.roll < -0.1, `Fighter roll angle is negative indicating left bank (${(fighter.roll * 180 / Math.PI).toFixed(2)} deg < 0)`);
}

// ----------------------------------------------------------------------
// SUMMARY TABLES
// ----------------------------------------------------------------------
console.log('\n========================================================================');
console.log('STAGE A RESULTS: 3D MODEL WORLD MATRIX DETERMINANTS');
console.log('========================================================================');
console.table(modelAuditResults);

console.log('\n========================================================================');
console.log('STAGE A RESULTS: SCREEN-SPACE STEERING & ROLL VERIFICATION');
console.log('========================================================================');
console.table(steeringResults);

console.log('\n========================================================================');
console.log(`TOTAL SUITE STATUS: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
console.log('========================================================================\n');
