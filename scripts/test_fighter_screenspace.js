import * as THREE from 'three';
import { Unit, getQuatAxes } from '../src/core/unit.js';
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

// Initial positions:
// Nose is at forward (+Z)
// Left wing is at local +X (which projects to screen left)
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
console.log('Spawn Left Wing NDC:', screenWing0.ndcX.toFixed(4), screenWing0.ndcY.toFixed(4));
console.log('Spawn Nose NDC:', screenNose0.ndcX.toFixed(4), screenNose0.ndcY.toFixed(4));

// Now hold Key A for 1 second (60 frames)
for (let i = 0; i < 60; i++) {
  fighter.applyDirectCommand({
    throttle: 1,
    steer: -1, // Key A
    aimDirection: { x: 0, y: 0, z: 1 },
    flightControlMode: 'mouse_aim'
  });
  fighter.update(1 / 60, gs);
  chaseCam.update(1 / 60, fighter, false, []);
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
console.log('\nAfter 1s of Key A (under current code):');
console.log('Left Wing NDC Y went from', screenWing0.ndcY.toFixed(4), 'to', screenWingA.ndcY.toFixed(4));
console.log('Nose NDC X relative to position went from', screenNose0.ndcX.toFixed(4), 'to', screenNoseA.ndcX.toFixed(4));
console.log('Left wing Y change:', (screenWingA.ndcY - screenWing0.ndcY).toFixed(4), '->', (screenWingA.ndcY < screenWing0.ndcY ? 'WENT DOWN (CORRECT)' : 'WENT UP (WRONG)'));
