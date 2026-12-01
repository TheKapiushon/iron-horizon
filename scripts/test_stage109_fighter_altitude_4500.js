/**
 * scripts/test_stage109_fighter_altitude_4500.js
 * Automated Verification Suite for Stage 109:
 * Raising Fighter Aircraft Maximum Altitude Ceiling from 1200m to 4500m
 * with Soft Ceiling Aerodynamics, Altitude Hold, HUD Accuracy, and AI Compatibility.
 */

import assert from 'assert';
import fs from 'fs';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { getAltitudeM, SIM_TO_DISPLAY_FACTOR } from '../src/core/unitConversions.js';

console.log('================================================================');
console.log('  STAGE 109: FIGHTER MAXIMUM ALTITUDE (1200M -> 4500M) SUITE     ');
console.log('================================================================\n');

let totalAssertions = 0;
let passedAssertions = 0;

function check(desc, fn) {
  totalAssertions++;
  try {
    fn();
    passedAssertions++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    throw err;
  }
}

// ----------------------------------------------------------------
// TEST SUITE 1: Configuration & Service Ceiling Audit
// ----------------------------------------------------------------
console.log('--- TEST SUITE 1: Configuration & Service Ceiling Audit ---');

const physicsData = JSON.parse(fs.readFileSync('data/physics.json', 'utf8'));
const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8')).units;
const publicUnitsData = JSON.parse(fs.readFileSync('public/data/units.json', 'utf8')).units;

check('data/physics.json aircraft.ceiling is 450.0 (4500m display)', () => {
  assert.strictEqual(physicsData.aircraft.ceiling, 450.0, 'aircraft.ceiling must be 450.0');
});

check('data/physics.json bomber ceiling and cruise are strictly preserved (4000m / 3000m)', () => {
  assert.strictEqual(physicsData.bomber.ceiling, 4000.0, 'bomber.ceiling must remain 4000.0');
  assert.strictEqual(physicsData.bomber.cruiseAltitude, 3000.0, 'bomber.cruiseAltitude must remain 3000.0');
});

const fighterList = [
  'f-16', 'f-5', 'f-15', 'f-18', 'f-35', 'f-22', 'a-10', 'f-4',
  'mig-29', 'su-27', 'su-35', 'su-57', 'mig-23', 'mig-21', 'fighter'
];

check('All 15 fighter airframes in data/units.json configured with flightCeiling: 450', () => {
  for (const fId of fighterList) {
    const spec = unitsData[fId];
    assert.ok(spec, `Fighter ${fId} exists in data/units.json`);
    assert.strictEqual(spec.flightCeiling, 450, `Fighter ${fId} flightCeiling must be 450`);
  }
});

check('All 15 fighter airframes in public/data/units.json match flightCeiling: 450', () => {
  for (const fId of fighterList) {
    const spec = publicUnitsData[fId];
    assert.ok(spec, `Fighter ${fId} exists in public/data/units.json`);
    assert.strictEqual(spec.flightCeiling, 450, `Public fighter ${fId} flightCeiling must be 450`);
  }
});

const bomberList = ['b-52', 'b1', 'b2', 'tu-160', 'tu-22', 'tu-95'];
check('Strategic bombers in data/units.json remain untouched (ceiling: 4000, cruise: 3000)', () => {
  for (const bId of bomberList) {
    const spec = unitsData[bId];
    assert.ok(spec, `Bomber ${bId} exists`);
    assert.strictEqual(spec.flightCeiling, 4000, `Bomber ${bId} flightCeiling must remain 4000`);
    assert.strictEqual(spec.cruiseAltitude, 3000, `Bomber ${bId} cruiseAltitude must remain 3000`);
  }
});

// ----------------------------------------------------------------
// TEST SUITE 2: Absence of 1200m Clamp
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 2: Absence of 1200m Hard Clamp ---');

check('Fighter climbs through 120.0 sim units (1200m) without any clamp or pitch forced leveling', () => {
  const fighter = new Unit({
    id: 'test_fighter_1200m',
    type: 'f-16',
    team: 'player',
    x: 0,
    y: 115.0, // 1150m
    z: 0
  });
  fighter.setDirectControlled(true);
  fighter.speed = 42.0;

  // Command climb with nose up
  fighter.directCommand = {
    arrowPitch: 1, // Nose up
    throttlePercent: 100,
    flightControlMode: 'direct'
  };

  let passed120 = false;
  for (let frame = 0; frame < 120; frame++) {
    fighter.update(1.0 / 60.0);
    if (fighter.position.y > 120.0) {
      passed120 = true;
    }
  }

  assert.ok(passed120, 'Fighter must smoothly climb past 120.0 sim units (1200m)');
  assert.ok(fighter.position.y > 125.0, `Fighter continues climbing freely (actual y: ${fighter.position.y.toFixed(2)} > 125.0)`);
  assert.ok(fighter.velocity.y > 0, `Vertical climb velocity remains positive at 1200m+ (vy: ${fighter.velocity.y.toFixed(2)})`);
});

// ----------------------------------------------------------------
// TEST SUITE 3: Soft Ceiling Aerodynamics (4000m -> 4500m Fade)
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Soft Ceiling Aerodynamics & Smooth 4500m Transition ---');

check('Climb authority decays smoothly between 400.0 (4000m) and 450.0 (4500m)', () => {
  const fighter = new Unit({
    id: 'test_fighter_soft_ceiling',
    type: 'f-15',
    team: 'player',
    x: 0,
    y: 390.0, // 3900m
    z: 0
  });
  fighter.setDirectControlled(true);
  fighter.speed = 48.0;

  fighter.directCommand = {
    arrowPitch: 1,
    throttlePercent: 110,
    flightControlMode: 'direct'
  };

  // Measure vertical climb rate at 420.0 (below soft ceiling: 100% authority)
  fighter.position.y = 420.0;
  fighter.velocity = { x: 0, y: 15.0, z: 40.0 };
  fighter.update(1.0 / 60.0);
  const vyAt420 = fighter.velocity.y;

  // Measure vertical climb rate at 438.0 (midway in soft ceiling zone: ~52% proximity)
  fighter.position.y = 438.0;
  fighter.velocity = { x: 0, y: 15.0, z: 40.0 };
  fighter.update(1.0 / 60.0);
  const vyAt438 = fighter.velocity.y;

  // Measure vertical climb rate at 448.0 (near top: 92% proximity)
  fighter.position.y = 448.0;
  fighter.velocity = { x: 0, y: 15.0, z: 40.0 };
  fighter.update(1.0 / 60.0);
  const vyAt448 = fighter.velocity.y;

  assert.ok(vyAt438 < vyAt420, `Mid-zone vertical climb (${vyAt438.toFixed(2)}) must be less than full authority (${vyAt420.toFixed(2)})`);
  assert.ok(vyAt448 < vyAt438, `Near-top vertical climb (${vyAt448.toFixed(2)}) must fade significantly below mid-zone (${vyAt438.toFixed(2)})`);
});

check('Fighter stabilizes smoothly at 450.0 (4500m) and cannot exceed ceiling meaningfully', () => {
  const fighter = new Unit({
    id: 'test_fighter_max_climb',
    type: 'f-22',
    team: 'player',
    x: 0,
    y: 442.0, // 4420m
    z: 0
  });
  fighter.setDirectControlled(true);
  fighter.speed = 52.0;
  fighter.velocity = { x: 0, y: 14.0, z: 40.0 };
  fighter.directCommand = {
    arrowPitch: 1, // Continuous hard pull up
    throttlePercent: 110,
    flightControlMode: 'direct'
  };

  // Run 300 simulation frames (~5 seconds of sustained hard climb into ceiling)
  let maxY = 0;
  for (let f = 0; f < 300; f++) {
    fighter.update(1.0 / 60.0);
    if (fighter.position.y > maxY) maxY = fighter.position.y;
  }

  assert.ok(maxY >= 448.0, `Fighter reached ceiling altitude (maxY: ${maxY.toFixed(2)} >= 448.0)`);
  assert.ok(maxY <= 450.5, `Fighter did not exceed ceiling buffer (maxY: ${maxY.toFixed(2)} <= 450.5)`);
  assert.ok(fighter.position.y <= 450.5, `Final altitude settled at or below 450.5 (actual: ${fighter.position.y.toFixed(2)})`);
});

// ----------------------------------------------------------------
// TEST SUITE 4: Altitude Hold Stability at 4500m
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Altitude Hold Stability at 4500m ---');

check('Level flight at 450.0 sim units (4500m) holds altitude stably over 180 frames (drift < 0.05m)', () => {
  const fighter = new Unit({
    id: 'test_fighter_alt_hold',
    type: 'su-57',
    team: 'player',
    x: 0,
    y: 450.0,
    z: 0
  });
  fighter.setDirectControlled(true);
  fighter.speed = 46.0;
  fighter.directCommand = {
    arrowPitch: 0,
    arrowRoll: 0,
    throttlePercent: 100,
    flightControlMode: 'direct'
  };

  const initialY = fighter.position.y;
  for (let f = 0; f < 180; f++) {
    fighter.update(1.0 / 60.0);
  }
  const altDrift = Math.abs(fighter.position.y - initialY);
  assert.ok(altDrift < 0.05, `Altitude drift in level cruise at 4500m must be < 0.05m (actual: ${altDrift.toFixed(5)}m)`);
});

check('Fighter at 4500m can dive back down with 100% full authority', () => {
  const fighter = new Unit({
    id: 'test_fighter_dive',
    type: 'f-35',
    team: 'player',
    x: 0,
    y: 450.0,
    z: 0
  });
  fighter.setDirectControlled(true);
  fighter.speed = 40.0;
  fighter.directCommand = {
    arrowPitch: -1, // Nose down dive
    throttlePercent: 100,
    flightControlMode: 'direct'
  };

  for (let f = 0; f < 60; f++) {
    fighter.update(1.0 / 60.0);
  }

  assert.ok(fighter.position.y < 445.0, `Fighter dives freely away from ceiling (y: ${fighter.position.y.toFixed(2)} < 445.0)`);
  assert.ok(fighter.velocity.y < -3.0, `Negative vertical velocity establishes promptly in dive (vy: ${fighter.velocity.y.toFixed(2)})`);
});

// ----------------------------------------------------------------
// TEST SUITE 5: Telemetry & HUD Altitude Accuracy
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 5: Telemetry & HUD Altitude Accuracy ---');

check('SIM_TO_DISPLAY_FACTOR is exactly 10.0', () => {
  assert.strictEqual(SIM_TO_DISPLAY_FACTOR, 10.0);
});

check('getAltitudeM converts sim units to display meters accurately at 1200m, 3000m, 4500m', () => {
  assert.strictEqual(getAltitudeM(0.0), 0, 'y=0 -> 0m');
  assert.strictEqual(getAltitudeM(55.0), 550, 'y=55 -> 550m (standard fighter cruise)');
  assert.strictEqual(getAltitudeM(120.0), 1200, 'y=120 -> 1200m (former ceiling)');
  assert.strictEqual(getAltitudeM(300.0), 3000, 'y=300 -> 3000m (high-altitude test)');
  assert.strictEqual(getAltitudeM(450.0), 4500, 'y=450 -> 4500m (new ceiling)');
});

// ----------------------------------------------------------------
// TEST SUITE 6: AI Fighter Operations & GameState Boundary Tolerance
// ----------------------------------------------------------------
console.log('\n--- TEST SUITE 6: AI Fighter Operations & Boundary Tolerance ---');

check('AI fighter _calculateHeightAndAttitude supports cruise and target altitudes up to 450.0 (4500m)', () => {
  const aiFighter = new Unit({
    id: 'ai_su35',
    type: 'su-35',
    team: 'enemy',
    x: 100,
    y: 400.0,
    z: 100
  });

  // AI with target at 440.0 sim units (4400m)
  aiFighter.target = {
    domain: 'air',
    position: { x: 120, y: 440.0, z: 120 }
  };

  const att = aiFighter._calculateHeightAndAttitude(100, 100);
  assert.strictEqual(att.y, 440.0, 'AI fighter calculates combat altitude matching high target at 4400m');
});

check('GameState _checkPlayableBounds produces zero false out-of-bounds warnings at 4500m', () => {
  const gameState = new GameState();
  gameState.activeMap = {
    playableBounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000, flightCeiling: 1500 }
  };

  const highFighter = new Unit({
    id: 'player_f16_4500m',
    type: 'f-16',
    team: 'player',
    x: 0,
    y: 450.0, // 4500m
    z: 0
  });
  highFighter.setDirectControlled(true);

  gameState.selectedUnitId = highFighter.id;
  gameState.directControlUnit = highFighter;
  gameState.entities = [highFighter];

  gameState._checkPlayableBounds(0.016);

  assert.strictEqual(gameState.outOfBoundsState.warning, false, 'No false warning banner at 4500m altitude');
  assert.strictEqual(gameState.outOfBoundsState.out, false, 'Fighter at 4500m is within valid playable combat space');
});

// ----------------------------------------------------------------
// Summary
// ----------------------------------------------------------------
console.log('\n================================================================');
console.log(`  ALL ${passedAssertions}/${totalAssertions} ASSERTIONS PASSED (100% SUCCESS)`);
console.log('================================================================\n');
