import * as THREE from 'three';
import { Unit, getQuatAxes } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';

const cam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const scene = new THREE.Scene();
const chaseCam = new ChaseCamera(cam, scene);

const gs = new GameState();
const fighter = gs.spawnUnit('fighter', 'player', 0, 0, 0);
fighter.setDirectControlled(true);

chaseCam.setUnit(fighter);
chaseCam.update(0.016, fighter, false, []);

console.log('Fighter position:', fighter.position);
console.log('Camera position:', cam.position);
console.log('Camera look direction:', cam.getWorldDirection(new THREE.Vector3()));

// Aim raycast
const aim = chaseCam.update(0.016, fighter, false, []);
console.log('Aim point:', aim.point);

// Now simulate mouse deltaX to the RIGHT (dx = +100)
console.log('\n--- Simulating mouse deltaX = +100 (move mouse to the right) ---');
chaseCam.handleMouseDelta(100, 0);
const aimAfterMouseRight = chaseCam.update(0.016, fighter, false, []);
console.log('Aim point after mouse right:', aimAfterMouseRight.point);

// Project aim points through camera BEFORE mouse move vs AFTER mouse move
// Wait: what is the projected coordinate of aimAfterMouseRight in the PREVIOUS camera frame?
// When you move the mouse right, the camera rotates. In the player's view, the new aim point should be to the RIGHT of the screen relative to the previous aim point!
