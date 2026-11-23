/**
 * Iron Horizon - Automated Stage 4 Physics Verification (Bug 4)
 * ARCHITECTURE RULE: Headless pure logic only.
 * Asserts all vehicle parameters from data/physics.json and live tuning integration.
 */

import { Unit } from '../src/core/unit.js';
import { getPhysicsConfig, updatePhysicsParam, resetPhysicsToDefaults, exportPhysicsJson } from '../src/core/physicsConfig.js';
import { GameState } from '../src/core/gameState.js';

console.log('========================================================');
console.log('   STAGE 4: VEHICLE PHYSICS & LIVE TUNING VERIFICATION  ');
console.log('========================================================\n');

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

// 1. Validate data/physics.json structure & starting values
console.log('TEST SUITE 1: data/physics.json Structure & Reference Values');
const physAll = getPhysicsConfig();
assert(physAll.aircraft !== undefined, 'Aircraft physics category defined');
assert(physAll.tank !== undefined, 'Tank physics category defined');
assert(physAll.ship !== undefined, 'Ship physics category defined');
assert(physAll.sam_long !== undefined, 'SAM Long physics category defined');
assert(physAll.sam_medium !== undefined, 'SAM Medium physics category defined');

// Aircraft parameters
const ac = physAll.aircraft;
assert(ac.maxSpeed === 48.0, `Aircraft maxSpeed = 48.0 m/s (actual: ${ac.maxSpeed})`);
assert(ac.stallSpeed === 14.0, `Aircraft stallSpeed = 14.0 m/s (actual: ${ac.stallSpeed})`);
assert(ac.rollRate === 3.4, `Aircraft rollRate = 3.4 rad/s (actual: ${ac.rollRate})`);
assert(ac.pitchRate === 1.9, `Aircraft pitchRate = 1.9 rad/s (actual: ${ac.pitchRate})`);
assert(ac.turnRate === 1.4, `Aircraft turnRate = 1.4 rad/s (actual: ${ac.turnRate})`);
assert(ac.ceiling === 120.0, `Aircraft ceiling = 120.0 m (actual: ${ac.ceiling})`);
assert(ac.climbRate === 16.0, `Aircraft climbRate = 16.0 (actual: ${ac.climbRate})`);
assert(ac.diveAccel === 14.0, `Aircraft diveAccel = 14.0 (actual: ${ac.diveAccel})`);

// Tank parameters
const tk = physAll.tank;
assert(tk.maxSpeed === 9.5, `Tank maxSpeed = 9.5 m/s (actual: ${tk.maxSpeed})`);
assert(tk.acceleration === 5.0, `Tank acceleration = 5.0 m/s² (actual: ${tk.acceleration})`);
assert(tk.braking === 14.0, `Tank braking = 14.0 m/s² (actual: ${tk.braking})`);
assert(tk.hullTurnRate === 1.4, `Tank hullTurnRate = 1.4 rad/s (actual: ${tk.hullTurnRate})`);
assert(tk.turretRate === 1.25, `Tank turretRate = 1.25 rad/s (actual: ${tk.turretRate})`);
assert(tk.gunElevationLimits.minPitch === -0.16, `Tank gun minPitch = -0.16 rad (actual: ${tk.gunElevationLimits.minPitch})`);
assert(tk.gunElevationLimits.maxPitch === 0.40, `Tank gun maxPitch = 0.40 rad (actual: ${tk.gunElevationLimits.maxPitch})`);
assert(tk.slopeLimit === 0.55, `Tank slopeLimit = 0.55 (actual: ${tk.slopeLimit})`);
assert(tk.suspensionStiffness === 26.0, `Tank suspensionStiffness = 26.0 (actual: ${tk.suspensionStiffness})`);

// Ship parameters (Boosted +40%)
const sh = physAll.ship;
assert(sh.maxSpeed === 10.5, `Ship maxSpeed = 10.5 m/s (actual: ${sh.maxSpeed})`);
assert(sh.acceleration === 0.98, `Ship acceleration = 0.98 m/s² (actual: ${sh.acceleration})`);
assert(sh.braking === 0.63, `Ship braking = 0.63 m/s² (actual: ${sh.braking})`);
assert(sh.rudderRate === 0.45, `Ship rudderRate = 0.45 rad/s (actual: ${sh.rudderRate})`);
assert(sh.turningRadius === 55.0, `Ship turningRadius = 55.0 m (actual: ${sh.turningRadius})`);
assert(sh.waveResponse.pitchClampDeg === 6.0, `Ship wave pitchClamp = 6.0 deg (actual: ${sh.waveResponse.pitchClampDeg})`);
assert(sh.waveResponse.rollClampDeg === 12.0, `Ship wave rollClamp = 12.0 deg (actual: ${sh.waveResponse.rollClampDeg})`);

// 2. Test Live Parameter Tuning & Runtime Effect on Unit Simulation
console.log('\nTEST SUITE 2: Live Tuning Updates & Immediate Unit Reaction');
const gs = new GameState();

// Tank live speed tune test
const tank = new Unit({ type: 'tank', team: 'player', x: 0, z: 0 });
tank.isDirectControlled = true;
tank.directCommand = { throttle: 1.0, steer: 0, brake: false };

// Simulate 2 seconds with default maxSpeed
for (let i = 0; i < 120; i++) tank.update(1 / 60, gs);
const defaultTopSpeed = tank.speed;
assert(defaultTopSpeed > 8.0, `Tank accelerated to normal top speed (${defaultTopSpeed.toFixed(2)} m/s)`);

// Live tune tank maxSpeed from 9.5 to 16.0
updatePhysicsParam('tank', 'maxSpeed', 16.0);
for (let i = 0; i < 120; i++) tank.update(1 / 60, gs);
assert(tank.speed > defaultTopSpeed + 2.0, `Live tuned tank maxSpeed: new speed reached ${tank.speed.toFixed(2)} m/s`);

// Reset to defaults
resetPhysicsToDefaults();
assert(getPhysicsConfig('tank').maxSpeed === 9.5, 'Reset restored default tank maxSpeed = 9.5 m/s');

// 3. Test Slope Limit Invariant for Tank
console.log('\nTEST SUITE 3: Tank Slope Limit Mechanics');
tank.slopeGrade = 0.65; // Steeper than 0.55 slope limit
const speedBeforeSlip = tank.speed;
tank.update(1 / 60, gs);
assert(tank.speed < speedBeforeSlip, `Slope grade > 0.55 causes track slippage and speed bleed (speed: ${tank.speed.toFixed(2)} m/s)`);

// 4. Test Fighter Flight Ceiling and Stall Invariants
console.log('\nTEST SUITE 4: Fighter Flight Ceiling & Stall Authority');
const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, z: 0 });
fighter.isDirectControlled = true;
fighter.position.y = 125.0; // Above 120m ceiling
fighter.directCommand = { throttle: 1.0, steer: 0, aimDirection: { x: 0, y: 1, z: 1 } };
fighter.update(1 / 60, gs);
assert(fighter.position.y <= 120.0, `Fighter clamped to flight ceiling (y: ${fighter.position.y.toFixed(2)}m <= 120.0m)`);

// Low speed stall
fighter.speed = 10.0; // Below 14.0 m/s stallSpeed
fighter.update(1 / 60, gs);
assert(fighter.isStalled === true, 'Fighter stall triggered when airspeed falls below stallSpeed (14 m/s)');

// 5. Test Ship Rudder and Wave Response Clamping
console.log('\nTEST SUITE 5: Ship Wave Clamping & Turning Circle');
const ship = new Unit({ type: 'ship', team: 'player', x: 0, z: 0 });
ship.isDirectControlled = true;
ship.directCommand = { steer: 1.0, telegraphDelta: 3 }; // FULL ahead, full right rudder
for (let i = 0; i < 60; i++) ship.update(1 / 60, gs);

assert(Math.abs(ship.pitch) <= 6.05 * Math.PI / 180, `Ship pitch strictly clamped within +-6 deg (pitch: ${(ship.pitch * 180 / Math.PI).toFixed(2)} deg)`);
assert(Math.abs(ship.roll) <= 12.05 * Math.PI / 180, `Ship roll strictly clamped within +-12 deg (roll: ${(ship.roll * 180 / Math.PI).toFixed(2)} deg)`);
assert(ship.angularVelocity !== undefined, 'Ship angular velocity computed via turning radius');

console.log('\n========================================================');
console.log(`TEST SUMMARY: ${passed} Passed, ${failed} Failed`);
console.log('========================================================');

if (failed > 0) process.exit(1);
