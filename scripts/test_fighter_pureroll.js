import * as THREE from 'three';
import { Unit, getQuatAxes, quatFromAxisAngle, quatMultiply, quatNormalize } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

function projectScreen(point, camera) {
  const p = new THREE.Vector3(point.x, point.y, point.z);
  p.project(camera);
  return { ndcX: p.x, ndcY: p.y, ndcZ: p.z };
}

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
const screenWing0 = projectScreen(leftWing0, cam);

// Now apply negative roll in place (pure roll without moving 100 meters forward)
const dt = 1 / 60;
for (let i = 0; i < 30; i++) {
  const dRoll = -3.4 * dt;
  const qRoll = quatFromAxisAngle(0, 0, 1, dRoll);
  fighter.quaternion = quatNormalize(quatMultiply(fighter.quaternion, qRoll));
}
chaseCam.update(0.016, fighter, false, []);

const axesA = getQuatAxes(fighter.quaternion);
const leftWingA = new THREE.Vector3(
  fighter.position.x + axesA.right.x * 1.8,
  fighter.position.y + axesA.right.y * 1.8,
  fighter.position.z + axesA.right.z * 1.8
);
const screenWingA = projectScreen(leftWingA, cam);

console.log('Level Left Wing NDC Y:', screenWing0.ndcY.toFixed(4));
console.log('After Left Roll NDC Y:', screenWingA.ndcY.toFixed(4));
console.log('Diff:', (screenWingA.ndcY - screenWing0.ndcY).toFixed(4));
console.log('Result:', screenWingA.ndcY < screenWing0.ndcY ? 'LEFT WING WENT DOWN (CORRECT!)' : 'LEFT WING WENT UP');
