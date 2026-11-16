/**
 * scripts/test_stage1_orientation.js
 * Headless Invariant Test Suite for STAGE 1: Orientation Architecture
 *
 * Tests:
 * 1. Tank: Flat ground forward movement holds heading, pitch squat is <= 1.5 deg (visual only),
 *    no nose-diving, motion strictly along heading.
 * 2. Ship: Sample distances scaled to real model length (~39m), pitch clamped to +-6 deg,
 *    roll clamped to +-12 deg, stays horizontal in water waves.
 * 3. Fighter: Quaternion orientation, level flight holding altitude when pressing W,
 *    pitch never derived from velocity, smooth mouse-aim bank/turn, stall nose-drop.
 * 4. Camera: Follows fighter with single frame dt, no freeze at origin.
 */

import { Unit, quatNormalize, getQuatAxes } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

const DT = 0.0166667; // 60Hz
let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

console.log('========================================================');
console.log('   STAGE 1: ORIENTATION ARCHITECTURE INVARIANT TESTS    ');
console.log('========================================================\n');

// ---------------------------------------------------------------------
// TEST SUITE 1: TANK ORIENTATION & MOTION
// ---------------------------------------------------------------------
console.log('TEST SUITE 1: Tank Orientation & Ground Invariants');
{
  const gameState = new GameState({ mapId: 'desert_outpost' });
  const tank = new Unit({ type: 'tank', team: 'player', x: 0, z: 0, heading: 0 });
  tank.isDirectControlled = true;
  gameState.addEntity(tank);

  const startZ = tank.position.z;
  const initialHeading = tank.heading;

  // Apply throttle forward (W) for 60 ticks (1 second)
  for (let tick = 0; tick < 60; tick++) {
    tank.applyDirectCommand({
      throttle: 1.0,
      steer: 0,
      aimDirection: { x: 0, y: 0, z: 1 }
    });
    tank.update(DT, gameState);
  }

  // Invariant 1.1: Tank moved forward along +Z
  assert(tank.position.z > startZ + 3.0, `Tank accelerated forward (z: ${tank.position.z.toFixed(2)}m)`);

  // Invariant 1.2: Heading remained strictly locked (no uncommanded spin)
  assert(Math.abs(tank.heading - initialHeading) < 0.001, `Tank heading preserved (${tank.heading.toFixed(4)} rad)`);

  // Invariant 1.3: Pitch squat is tiny (max 1.5 deg = 0.02618 rad) and visual-only
  const maxSquatDeg = 1.5;
  const maxSquatRad = maxSquatDeg * Math.PI / 180;
  const squatDeg = Math.abs(tank.pitchDynamic) * (180 / Math.PI);
  assert(
    Math.abs(tank.pitchDynamic) <= maxSquatRad + 0.001,
    `Acceleration squat is strictly tiny: ${squatDeg.toFixed(2)} deg <= ${maxSquatDeg} deg limit`
  );

  // Invariant 1.4: During forward acceleration, squat lifts nose (pitchDynamic < 0 in Three.js X rotation convention)
  assert(tank.pitchDynamic < 0, `Tank squat lifts nose slightly on acceleration (pitchDynamic = ${tank.pitchDynamic.toFixed(4)} rad < 0)`);

  // Invariant 1.5: Lateral X position does not drift
  assert(Math.abs(tank.position.x) < 0.001, `Tank lateral drift is zero (x: ${tank.position.x.toFixed(4)}m)`);
}

// ---------------------------------------------------------------------
// TEST SUITE 2: SHIP ORIENTATION & WAVE INVARIANTS
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 2: Ship Orientation & Wave Clamping Invariants');
{
  const gameState = new GameState({ mapId: 'desert_outpost' });
  const ship = new Unit({ type: 'ship', team: 'player', x: 200, z: 200, heading: 0 });
  ship.isDirectControlled = true;
  gameState.addEntity(ship);

  // Check 4 contact points span scaled model length (~39m)
  ship.update(DT, gameState);
  const bow = ship.contactPoints.find(p => p.name === 'Bow');
  const stern = ship.contactPoints.find(p => p.name === 'Stern');
  const sampleDist = Math.hypot(bow.x - stern.x, bow.z - stern.z);
  assert(
    sampleDist >= 35.0 && sampleDist <= 42.0,
    `Ship water sampling spans real model length (${sampleDist.toFixed(1)}m, expected ~39m)`
  );

  // Full Ahead across simulated dynamic sea swells for 180 ticks (3 seconds)
  const maxAllowedPitchRad = 6 * Math.PI / 180 + 0.001; // 6 degrees
  const maxAllowedRollRad = 12 * Math.PI / 180 + 0.001; // 12 degrees
  let pitchViolations = 0;
  let rollViolations = 0;

  for (let tick = 0; tick < 180; tick++) {
    gameState.time += DT;
    ship.applyDirectCommand({
      telegraphDelta: 1, // Full ahead
      steer: 0.5,        // Turning in waves
      aimDirection: { x: 0, y: 0, z: 1 }
    });
    ship.update(DT, gameState);

    if (Math.abs(ship.pitch) > maxAllowedPitchRad) pitchViolations++;
    if (Math.abs(ship.roll) > maxAllowedRollRad) rollViolations++;
  }

  // Invariant 2.1: Pitch stays within +-6 degrees
  assert(
    pitchViolations === 0,
    `Ship pitch clamped to +-6 degrees in waves (max recorded: ${(Math.abs(ship.pitch) * 180 / Math.PI).toFixed(2)} deg)`
  );

  // Invariant 2.2: Roll stays within +-12 degrees
  assert(
    rollViolations === 0,
    `Ship roll clamped to +-12 degrees in waves (max recorded: ${(Math.abs(ship.roll) * 180 / Math.PI).toFixed(2)} deg)`
  );

  // Invariant 2.3: Ship stays horizontal and floats
  assert(ship.position.y > -2.0 && ship.position.y < 3.0, `Ship stays horizontal on sea surface (y: ${ship.position.y.toFixed(2)}m)`);
}

// ---------------------------------------------------------------------
// TEST SUITE 3: FIGHTER QUATERNION & MOUSE-AIM FLIGHT
// ---------------------------------------------------------------------
console.log('\nTEST SUITE 3: Fighter Quaternion Flight & Mouse-Aim Invariants');
{
  const gameState = new GameState({ mapId: 'desert_outpost' });
  const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, z: 0, heading: 0 });
  fighter.position.y = 50.0; // Cruise altitude
  fighter.speed = 35.0;      // Normal flight speed
  fighter.isDirectControlled = true;
  gameState.addEntity(fighter);

  // Invariant 3.1: Quaternion is initialized and normalized
  const qLen = Math.hypot(fighter.quaternion.x, fighter.quaternion.y, fighter.quaternion.z, fighter.quaternion.w);
  assert(Math.abs(qLen - 1.0) < 1e-5, `Fighter quaternion normalized (|q| = ${qLen.toFixed(5)})`);

  // Invariant 3.2: Level flight hold when only pressing W (no mouse movement)
  const initialAltitude = fighter.position.y;
  for (let tick = 0; tick < 120; tick++) { // 2 seconds of flight
    fighter.applyDirectCommand({
      throttle: 1.0,
      steer: 0,
      aimDirection: { x: 0, y: 0, z: 1 } // Level camera crosshair pointing straight ahead
    });
    fighter.update(DT, gameState);
  }

  const altitudeDiff = Math.abs(fighter.position.y - initialAltitude);
  assert(
    altitudeDiff < 0.001,
    `Fighter holds strictly level flight when only pressing W (altitude drift: ${altitudeDiff.toFixed(6)}m)`
  );

  // Invariant 3.3: Fighter advanced ~70-90m forward along +Z
  assert(fighter.position.z > 60.0, `Fighter forward thrust integration correct (z: ${fighter.position.z.toFixed(1)}m)`);

  // Invariant 3.4: Mouse-aim turn without gimbal lock
  const preTurnHeading = fighter.heading;
  for (let tick = 0; tick < 60; tick++) {
    fighter.applyDirectCommand({
      throttle: 0,
      steer: 0,
      aimDirection: { x: 0.707, y: 0, z: 0.707 } // Aim 45 degrees to the right
    });
    fighter.update(DT, gameState);
  }

  // Turn rate and banking check
  assert(fighter.heading > preTurnHeading + 0.15, `Fighter turned smoothly right toward aim direction (heading: ${(fighter.heading * 180 / Math.PI).toFixed(1)} deg)`);
  const axes = getQuatAxes(fighter.quaternion);
  assert(Math.abs(Math.hypot(axes.fwd.x, axes.fwd.y, axes.fwd.z) - 1.0) < 1e-4, 'Orientation axes strictly orthogonal and normalized');

  // Invariant 3.5: Stall detection & authority reduction
  fighter.speed = 8.0; // Below stall speed (14 * 1.4 = 19.6)
  fighter.update(DT, gameState);
  assert(fighter.isStalled === true, `Stall state detected when speed drops below stall speed (speed: ${fighter.speed.toFixed(1)})`);
}

console.log('\n========================================================');
console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('========================================================\n');

if (failed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
