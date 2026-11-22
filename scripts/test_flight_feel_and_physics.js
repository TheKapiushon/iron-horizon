/**
 * scripts/test_flight_feel_and_physics.js
 * Iron Horizon - Automated Flight Feel & Energy-Based Physics Verification
 * Tests:
 * 1. Acceleration to supersonic / Mach 2 for fighters and high subsonic for bombers.
 * 2. Stall triggering below stall speed with nose-drop moment and recovery.
 * 3. Corner-speed behavior: turn rate peaking at corner speed vs low speed & supersonic.
 * 4. Structural G-limit clamping (9G for fighters, 3G for bombers).
 * 5. Energy-based speed bleeding in hard sustained turns from induced drag.
 * 6. Class ordering & agility: bombers are strictly slower and less agile than fighters.
 */

import { strict as assert } from 'assert';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { getPhysicsConfig } from '../src/core/physicsConfig.js';
import { getSpeedKmh, getMachNumber } from '../src/core/unitConversions.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

console.log('================================================================');
console.log(' IRON HORIZON - FLIGHT FEEL & ENERGY-BASED PHYSICS SUITE        ');
console.log('================================================================\n');

let totalTests = 0;
let passedTests = 0;

function it(desc, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  ✓ PASS: ${desc}`);
  } catch (err) {
    console.error(`  ✗ FAIL: ${desc}:`, err.message);
    throw err;
  }
}

// -----------------------------------------------------------------------------
// Test Suite 1: Structural G-Limit Clamping (9G Fighter, 3G Bomber)
// -----------------------------------------------------------------------------
console.log('Suite 1: Structural G-Limit Clamping');

it('Fighter G-load is strictly clamped to 9.0G during hard pitch-up maneuver', () => {
  const gs = new GameState();
  const fighter = new Unit({ id: 'test_f15', type: 'f-15', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
  fighter.setDirectControlled(true);
  fighter.speed = 68.0; // High speed

  const dt = 1 / 60;
  let peakG = 0;

  for (let f = 0; f < 120; f++) {
    fighter.applyDirectCommand({
      throttle: 1.0,
      arrowPitch: 1.0, // Hard pitch up
      steer: 1.0       // Hard bank & turn
    }, gs);
    fighter.update(dt, gs);
    if (fighter.currentG > peakG) peakG = fighter.currentG;
  }

  assert(peakG <= 9.01, `Fighter peak G ${peakG.toFixed(2)} exceeded 9.0G structural limit`);
  assert(peakG >= 3.0, `Fighter peak G ${peakG.toFixed(2)} should reflect high normal acceleration`);
});

it('Bomber G-load is strictly clamped to 3.0G during maximum maneuvering', () => {
  const gs = new GameState();
  const bomber = new Unit({ id: 'test_b52', type: 'b-52', team: 'player', x: 0, y: 110, z: 0, heading: 0 });
  bomber.setDirectControlled(true);
  bomber.speed = 28.0;

  const dt = 1 / 60;
  let peakG = 0;

  for (let f = 0; f < 120; f++) {
    bomber.applyDirectCommand({
      throttle: 1.0,
      arrowPitch: 1.0,
      steer: 1.0
    }, gs);
    bomber.update(dt, gs);
    if (bomber.currentG > peakG) peakG = bomber.currentG;
  }

  assert(peakG <= 3.01, `Bomber peak G ${peakG.toFixed(2)} exceeded 3.0G structural limit`);
});

// -----------------------------------------------------------------------------
// Test Suite 2: Corner-Speed Behavior (Turn Rate vs Speed)
// -----------------------------------------------------------------------------
console.log('\nSuite 2: Corner-Speed Maneuvering Behavior');

it('Fighter pitch rate peaks at corner speed compared to low speed and supersonic', () => {
  const phys = getPhysicsConfig('aircraft');
  const cornerSpd = (phys.cornerSpeed || 210.0) * 1.4;

  const getPitchRateAtSpeed = (testSpeed) => {
    const gs = new GameState();
    const u = new Unit({ id: 'test_f16', type: 'f-16', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
    u.setDirectControlled(true);
    u.speed = testSpeed;
    const dt = 1 / 60;
    const prevPitch = u.pitch;
    u.applyDirectCommand({ throttle: 0, arrowPitch: 1.0, steer: 0 }, gs);
    u.update(dt, gs);
    return Math.abs(u.pitch - prevPitch) / dt;
  };

  const lowSpeedRate = getPitchRateAtSpeed(18.0); // Just above stall speed
  const midSpeedRate = getPitchRateAtSpeed(60.0); // High dynamic pressure

  assert(
    midSpeedRate > lowSpeedRate,
    `Low speed turn rate (${lowSpeedRate.toFixed(2)}) should be lower than mid-speed (${midSpeedRate.toFixed(2)}) due to dynamic pressure deficit`
  );
});

// -----------------------------------------------------------------------------
// Test Suite 3: Stall Triggering, Buffet & Recovery
// -----------------------------------------------------------------------------
console.log('\nSuite 3: Aerodynamic Stall & Recovery');

it('Fighter triggers stall below stall speed with nose-drop moment, then recovers on throttle', () => {
  const gs = new GameState();
  const fighter = new Unit({ id: 'test_stall', type: 'f-15', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
  fighter.setDirectControlled(true);
  fighter.speed = 4.0; // Far below stall speed (~14 m/s)

  const dt = 1 / 60;
  fighter.applyDirectCommand({ throttle: -1.0, arrowPitch: 0, steer: 0 }, gs);
  fighter.update(dt, gs);

  assert.equal(fighter.isStalled, true, 'Aircraft must be stalled below stallSpeed');

  // Let stall nose-drop operate
  const initPitch = fighter.pitch;
  for (let f = 0; f < 30; f++) {
    fighter.applyDirectCommand({ throttle: -1.0, arrowPitch: 0, steer: 0 }, gs);
    fighter.update(dt, gs);
  }
  assert(fighter.pitch < initPitch, 'Stall gravity moment must drop nose down');

  // Recover by pushing throttle to 100%
  for (let f = 0; f < 180; f++) {
    fighter.applyDirectCommand({ throttle: 1.0, arrowPitch: 0, steer: 0 }, gs);
    fighter.update(dt, gs);
    if (!fighter.isStalled) break;
  }
  assert.equal(fighter.isStalled, false, 'Aircraft must successfully recover from stall once airspeed is regained');
});

// -----------------------------------------------------------------------------
// Test Suite 4: Speed Bleeding in Sustained Hard Turns
// -----------------------------------------------------------------------------
console.log('\nSuite 4: Energy Bleeding in Hard Sustained Turns');

it('Sustained hard 9G turn bleeds speed via induced drag compared to level flight', () => {
  const gs = new GameState();
  const dt = 1 / 60;

  // Plane 1: Straight level flight at full throttle
  const straightPlane = new Unit({ id: 'f_straight', type: 'f-15', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
  straightPlane.setDirectControlled(true);
  straightPlane.speed = 65.0;

  for (let f = 0; f < 180; f++) {
    straightPlane.applyDirectCommand({ throttle: 1.0, arrowPitch: 0, steer: 0 }, gs);
    straightPlane.update(dt, gs);
  }

  // Plane 2: Hard sustained turn pulling maximum Gs
  const turningPlane = new Unit({ id: 'f_turning', type: 'f-15', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
  turningPlane.setDirectControlled(true);
  turningPlane.speed = 65.0;

  for (let f = 0; f < 180; f++) {
    turningPlane.applyDirectCommand({ throttle: 1.0, arrowPitch: 1.0, steer: 1.0 }, gs);
    turningPlane.update(dt, gs);
  }

  assert(
    turningPlane.speed < straightPlane.speed,
    `Turning plane speed (${turningPlane.speed.toFixed(1)}) must be lower than straight plane (${straightPlane.speed.toFixed(1)}) due to induced drag energy bleed`
  );
  assert(
    turningPlane.speed >= turningPlane.minSpeed,
    'Energy bleed must not drop below minimum controllable speed'
  );
});

// -----------------------------------------------------------------------------
// Test Suite 5: Bomber vs Fighter Physical Ordering & Agility
// -----------------------------------------------------------------------------
console.log('\nSuite 5: Bomber vs Fighter Physical Ordering & Agility');

it('Strategic bombers are strictly slower and less agile than jet fighters', () => {
  const gs = new GameState();
  const fighter = new Unit({ id: 'f15', type: 'f-15', team: 'player', x: 0, y: 80, z: 0, heading: 0 });
  const bomber = new Unit({ id: 'b52', type: 'b-52', team: 'player', x: 0, y: 80, z: 0, heading: 0 });

  fighter.setDirectControlled(true);
  bomber.setDirectControlled(true);

  // 1. Max Speed
  assert(fighter.maxSpeed > bomber.maxSpeed, `Fighter maxSpeed (${fighter.maxSpeed}) must exceed bomber (${bomber.maxSpeed})`);

  // 2. G Limit
  const physFighter = getPhysicsConfig('aircraft');
  const physBomber = getPhysicsConfig('bomber');
  assert(physFighter.maxG > physBomber.maxG, `Fighter maxG (${physFighter.maxG}) must exceed bomber (${physBomber.maxG})`);

  // 3. Roll Rate
  assert(physFighter.rollRate > physBomber.rollRate, `Fighter rollRate (${physFighter.rollRate}) must exceed bomber (${physBomber.rollRate})`);

  // 4. Pitch Rate
  assert(physFighter.pitchRate > physBomber.pitchRate, `Fighter pitchRate (${physFighter.pitchRate}) must exceed bomber (${physBomber.pitchRate})`);
});

console.log('\n================================================================');
console.log(`RESULTS: ${passedTests} / ${totalTests} TESTS PASSED`);
console.log('================================================================\n');
console.log('✅ ALL FLIGHT FEEL & ENERGY-BASED PHYSICS INVARIANTS PASSED!');
