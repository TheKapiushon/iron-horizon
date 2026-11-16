import * as THREE from 'three';
import { Unit, getQuatAxes, quatFromAxisAngle, quatMultiply, quatNormalize } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

function projectScreen(point, camera) {
  const p = new THREE.Vector3(point.x, point.y, point.z);
  p.project(camera);
  return { ndcX: p.x, ndcY: p.y, ndcZ: p.z };
}

// Test with updated signs
const gs = new GameState();
const fighter = gs.spawnUnit('fighter', 'player', 0, 0, 0);
fighter.setDirectControlled(true);

const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const scene = new THREE.Scene();
const chaseCam = new ChaseCamera(cam, scene);
chaseCam.setUnit(fighter);
chaseCam.update(0.016, fighter, false, []);

const axes0 = getQuatAxes(fighter.quaternion);
const leftWing0 = new THREE.Vector3(
  fighter.position.x + axes0.right.x * 1.8,
  fighter.position.y + axes0.right.y * 1.8,
  fighter.position.z + axes0.right.z * 1.8
);
const nose0 = new THREE.Vector3(
  fighter.position.x + axes0.fwd.x * 3.0,
  fighter.position.y + axes0.fwd.y * 3.0,
  fighter.position.z + axes0.fwd.z * 3.0
);
const screenWing0 = projectScreen(leftWing0, cam);
const screenNose0 = projectScreen(nose0, cam);

console.log('Initial Left Wing NDC:', screenWing0.ndcX.toFixed(4), screenWing0.ndcY.toFixed(4));
console.log('Initial Nose NDC:', screenNose0.ndcX.toFixed(4), screenNose0.ndcY.toFixed(4));

// Simulate 1 second of Key A with:
// desiredBank = steer * 1.35
// dYaw += -steer * maxYawRate * 0.45 * dt
for (let i = 0; i < 60; i++) {
  // Let's manually apply the updated logic to fighter
  const dt = 1 / 60;
  const steer = -1; // Key A
  const maxRollRate = 3.4;
  const maxYawRate = 1.4;

  const axes = getQuatAxes(fighter.quaternion);
  const right = axes.right;
  const fwd = axes.fwd;

  const desiredBank = steer * 1.35; // -1.35 for steer = -1
  const currentBank = Math.asin(Math.max(-1, Math.min(1, right.y)));
  const bankError = desiredBank - currentBank;
  const dRoll = Math.sign(bankError) * Math.min(Math.abs(bankError), maxRollRate * dt);
  const dYaw = -steer * maxYawRate * 0.45 * dt; // +maxYawRate * 0.45 * dt

  const qPitch = quatFromAxisAngle(1, 0, 0, 0);
  const qYaw = quatFromAxisAngle(0, 1, 0, dYaw);
  const qRoll = quatFromAxisAngle(0, 0, 1, dRoll);
  const dq = quatMultiply(qYaw, quatMultiply(qPitch, qRoll));
  fighter.quaternion = quatNormalize(quatMultiply(fighter.quaternion, dq));

  fighter.position.x += fwd.x * fighter.speed * dt;
  fighter.position.z += fwd.z * fighter.speed * dt;
}

const axesA = getQuatAxes(fighter.quaternion);
const leftWingA = new THREE.Vector3(
  fighter.position.x + axesA.right.x * 1.8,
  fighter.position.y + axesA.right.y * 1.8,
  fighter.position.z + axesA.right.z * 1.8
);
const noseA = new THREE.Vector3(
  fighter.position.x + axesA.fwd.x * 3.0,
  fighter.position.y + axesA.fwd.y * 3.0,
  fighter.position.z + axesA.fwd.z * 3.0
);
const screenWingA = projectScreen(leftWingA, cam);
const screenNoseA = projectScreen(noseA, cam);

console.log('\nAfter 1s of Key A (with fixed signs):');
console.log('Left Wing NDC Y went from', screenWing0.ndcY.toFixed(4), 'to', screenWingA.ndcY.toFixed(4), '->', (screenWingA.ndcY < screenWing0.ndcY ? 'WENT DOWN (CORRECT!)' : 'WENT UP'));
console.log('Nose NDC X relative to position went from', screenNose0.ndcX.toFixed(4), 'to', screenNoseA.ndcX.toFixed(4), '->', (screenNoseA.ndcX < screenNose0.ndcX ? 'MOVED LEFT (CORRECT!)' : 'MOVED RIGHT'));
