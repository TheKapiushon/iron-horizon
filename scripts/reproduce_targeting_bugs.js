/**
 * Reproduction Script for Targeting Systems & Pod Flight Controls Bugs
 */

import { Unit } from '../src/core/unit.js';
import { Projectile } from '../src/core/projectile.js';
import { ChaseCamera } from '../src/render/chaseCamera.js';
import * as THREE from 'three';

console.log('========================================================================');
console.log(' REPRODUCING TARGETING SYSTEMS & POD FLIGHT CONTROL BUGS');
console.log('========================================================================\n');

// -----------------------------------------------------------------------------
// BUG 1 REPRO: Targeting Pod aimDirection causing airplane to dive in mouse_aim
// -----------------------------------------------------------------------------
console.log('--- Checking Bug 1: Pod view breaks flight controls in mouse-aim ---');
const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, y: 100, z: 0 });
fighter.isDirectControlled = true;
fighter.speed = 30.0;
const initialPitch = fighter.pitch || 0;

// Simulate aimDirection pointing downward from pod gimbal looking at ground (-45 deg pitch)
const podGimbalAimDir = { x: 0, y: -0.707, z: 0.707 };

// Simulate 1 second of flight with pod active and pilot hands off keyboard (no steering)
fighter.directCommand = {
  throttle: 0,
  steer: 0,
  aimDirection: podGimbalAimDir,
  flightControlMode: 'mouse_aim',
  isPodView: true
};

for (let i = 0; i < 60; i++) {
  fighter._updateFighterDirectPhysics(0.016, null);
}

console.log(`Initial pitch: ${initialPitch}, Pitch after 1s in pod view: ${fighter.pitch}`);
// In Three.js, pitching nose down increases pitch / changes forward vector downwards
const updatedFwdY = fighter.quaternion ? (2 * (fighter.quaternion.x * fighter.quaternion.z + fighter.quaternion.w * fighter.quaternion.y)) : 0;
console.log(`Forward vector Y after 1s: ${updatedFwdY}`);
const bug1Dived = (fighter.pitch > 0.3 || fighter.position.y < 95);
console.log(`Bug 1 Repro (Aircraft pitched down / dived because of pod gimbal direction): ${bug1Dived ? 'CONFIRMED' : 'NOT REPRODUCED'}`);

// -----------------------------------------------------------------------------
// BUG 2 REPRO: Slight mouse movement breaks pod lock
// -----------------------------------------------------------------------------
console.log('\n--- Checking Bug 2: Small mouse movement breaks pod lock ---');
const mockCam = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
const chaseCam = new ChaseCamera(mockCam, new THREE.Scene());
chaseCam.setUnit(fighter);
chaseCam.setPodView(true, fighter);

// Lock a ground point
chaseCam.podLockedPos = { x: 50, y: 0, z: 200 };
chaseCam.podLockedTargetId = 'bunker_1';

console.log(`Pod locked state before slew: lockedPos =`, chaseCam.podLockedPos);

// Simulate typical mouse movement of 4 pixels (slight touch under pointer lock)
chaseCam.slewPodGimbal(3, 3);
console.log(`Pod locked state after 4px mouse slew: lockedPos =`, chaseCam.podLockedPos);
const bug2LockBroken = (chaseCam.podLockedPos === null);
console.log(`Bug 2 Repro (Small 4px mouse movement broke pod lock): ${bug2LockBroken ? 'CONFIRMED' : 'NOT REPRODUCED'}`);

// -----------------------------------------------------------------------------
// BUG 3 REPRO: Guided bomb dropped with 'FLIR-TV' or 'guided bomb' guidance homing check
// -----------------------------------------------------------------------------
console.log('\n--- Checking Bug 3: Guided Bomb Guidance Homing Check ---');
const bomb = new Projectile({
  sourceUnitId: fighter.id,
  team: 'player',
  startPosition: { x: 0, y: 120, z: 0 },
  targetPosition: { x: 0, y: 0, z: 250 },
  speed: 40,
  projectileType: 'bomb',
  category: 'guided bomb',
  guidance: 'laser'
});

// Update bomb for 10 frames
for (let i = 0; i < 10; i++) {
  bomb.update(0.016, { getFlares: () => [] });
}
console.log(`Bomb targetPosition:`, bomb.targetPosition, `Current position:`, bomb.position, `Velocity:`, bomb.velocity);

console.log('\nReproduction check complete.');
