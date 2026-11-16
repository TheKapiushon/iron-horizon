import * as THREE from 'three';
import { Unit, getQuatAxes } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

function projectScreen(point, camera) {
  const p = new THREE.Vector3(point.x, point.y, point.z);
  p.project(camera);
  return { ndcX: p.x, ndcY: p.y, ndcZ: p.z };
}

// Test Tank with current logic vs fixed logic
console.log('Testing Tank steering in Screen Space:');
const gs = new GameState();
const tank = gs.spawnUnit('tank', 'player', 0, 0, 0);
tank.setDirectControlled(true);

const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const scene = new THREE.Scene();
const chaseCam = new ChaseCamera(cam, scene);
chaseCam.setUnit(tank);
chaseCam.update(0.016, tank, false, []);

// Initial nose position (1 meter ahead of tank)
const noseInitial = new THREE.Vector3(
  tank.position.x + Math.sin(tank.heading) * 3,
  tank.position.y + 1,
  tank.position.z + Math.cos(tank.heading) * 3
);
const screenNose0 = projectScreen(noseInitial, cam);
console.log('Initial tank nose NDC X:', screenNose0.ndcX.toFixed(4));

// Now simulate Key A (steer = -1) for 1 second (60 frames)
// Under existing code:
for (let i = 0; i < 60; i++) {
  tank.applyDirectCommand({ throttle: 1, steer: -1 });
  tank.update(1 / 60, gs);
}
const noseAfterA = new THREE.Vector3(
  tank.position.x + Math.sin(tank.heading) * 3,
  tank.position.y + 1,
  tank.position.z + Math.cos(tank.heading) * 3
);
const screenNoseA = projectScreen(noseAfterA, cam);
console.log('After Key A (under current code) tank nose NDC X:', screenNoseA.ndcX.toFixed(4));
console.log('Notice: under current code, nose moved to:', screenNoseA.ndcX > 0 ? 'SCREEN RIGHT (+X)' : 'SCREEN LEFT (-X)');
