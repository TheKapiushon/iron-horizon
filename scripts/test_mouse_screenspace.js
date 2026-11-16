import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const scene = new THREE.Scene();
const chaseCam = new ChaseCamera(cam, scene);

const gs = new GameState();
const tank = gs.spawnUnit('tank', 'player', 0, 0, 0);
tank.setDirectControlled(true);

chaseCam.setUnit(tank);
chaseCam.update(0.016, tank, false, []);

// Initial aim raycast
const initialAim = chaseCam.update(0.016, tank, false, []);
// Clone camera before mouse move
const oldCam = cam.clone();
oldCam.matrixWorld.copy(cam.matrixWorld);
oldCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
oldCam.projectionMatrix.copy(cam.projectionMatrix);

// Mouse move to the right (dx = +100) under CURRENT code
chaseCam.handleMouseDelta(100, 0);
const aimCurrent = chaseCam.update(0.016, tank, false, []);

const pAimCurrent = new THREE.Vector3(aimCurrent.point.x, aimCurrent.point.y, aimCurrent.point.z);
pAimCurrent.project(oldCam);
console.log('Under current code, moving mouse RIGHT moved aim point to NDC X:', pAimCurrent.x.toFixed(4));
console.log('Notice: under current code, aim point moved to:', pAimCurrent.x > 0 ? 'SCREEN RIGHT (+X)' : 'SCREEN LEFT (-X)');

// Now test with inverted yaw: handleMouseDelta(-200, 0)
chaseCam.handleMouseDelta(-200, 0); // net -100 from original
const aimInverted = chaseCam.update(0.016, tank, false, []);
const pAimInverted = new THREE.Vector3(aimInverted.point.x, aimInverted.point.y, aimInverted.point.z);
pAimInverted.project(oldCam);
console.log('With negated yaw, moving mouse RIGHT moved aim point to NDC X:', pAimInverted.x.toFixed(4));
console.log('Notice: with negated yaw, aim point moved to:', pAimInverted.x > 0 ? 'SCREEN RIGHT (+X)' : 'SCREEN LEFT (-X)');
