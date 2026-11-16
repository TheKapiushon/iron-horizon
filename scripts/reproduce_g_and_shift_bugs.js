/**
 * Reproduction Script for G key (gear) and Shift key (weapon camera)
 * Validates root causes before applying fixes.
 */

import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import * as THREE from 'three';

console.log('========================================================================');
console.log(' REPRODUCING G-KEY (GEAR) AND SHIFT-KEY (WEAPON CAM) BUGS');
console.log('========================================================================\n');

// 1. Test G-Key toggle on Unit
const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 80, z: 0 });
console.log('Initial Fighter gearState:', fighter.gearState, 'gearProgress:', fighter.gearProgress);

// Simulate applyDirectCommand with toggleGear: true
fighter.applyDirectCommand({ toggleGear: true });
console.log('After applyDirectCommand({ toggleGear: true }): gearState is', fighter.gearState);
const gearToggledInUnit = (fighter.gearState === 'RETRACTING' || fighter.gearState === 'EXTENDING');
console.log('Bug 1 Repro (Unit did not toggle gear in applyDirectCommand):', !gearToggledInUnit ? 'CONFIRMED' : 'NOT REPRODUCED');

// 2. Test Shift-Key when projectile impacts and is removed from gameState
const mockCamera = new THREE.PerspectiveCamera();
const chaseCam = new ChaseCamera(mockCamera, new THREE.Scene());
chaseCam.setUnit(fighter);

const missile = new Projectile({
  sourceUnitId: fighter.id,
  team: 'player',
  startPosition: { x: 0, y: 80, z: 0 },
  targetPosition: { x: 0, y: 0, z: 200 },
  velocity: { x: 0, y: 0, z: 50 },
  speed: 85,
  projectileType: 'missile'
});

const mockGameState = {
  projectiles: [missile],
  getUnits: () => [fighter],
  getUnitById: () => fighter
};

// Player holds shift to follow missile
chaseCam.setMissileCamHold(true, mockGameState, fighter);
console.log('\nMissile Cam active:', chaseCam.missileCamActive, 'Tracked ID:', chaseCam.trackedProjectileId);

// Update camera while missile alive
chaseCam.update(0.016, fighter, false, [], mockGameState);
console.log('Camera pos while missile alive:', chaseCam.camera.position);

// Now simulate impact: projectile detonates and is removed from gameState.projectiles on next step
missile.alive = false;
mockGameState.projectiles = []; // Filtered out by gameState.update

// Update camera
chaseCam.update(0.016, fighter, false, [], mockGameState);
console.log('After impact & removal: impactHoldTimer =', chaseCam.missileCamImpactHoldTimer);
const impactHoldFailed = (chaseCam.missileCamImpactHoldTimer === 0);
console.log('Bug 2 Repro (Impact hold timer never triggered when projectile filtered):', impactHoldFailed ? 'CONFIRMED' : 'NOT REPRODUCED');

console.log('\nDone.');
