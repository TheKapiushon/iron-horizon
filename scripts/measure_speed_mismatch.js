/**
 * scripts/measure_speed_mismatch.js
 * Headless measurement tool for Task 1:
 * Measures real-world 3D displacement speed in m/s vs displayed HUD speed (km/h & Mach),
 * and calculates map traversal time across the 6400m Sinai Gulf map.
 */

import { Unit } from '../src/core/unit.js';
import { getSpeedKmh, getMachNumber, getSpeedConversionFactor, SIM_TO_DISPLAY_FACTOR, SPEED_CONVERSION_FACTORS } from '../src/core/unitConversions.js';

console.log('========================================================================');
console.log('   TASK 1: HEADLESS AIRCRAFT SPEED & SCALE MISMATCH MEASUREMENT');
console.log('========================================================================\n');

// 1. Instantiate F-15 Eagle at full throttle with afterburner
const f15 = new Unit({
  id: 'f-15',
  name: 'F-15 Eagle',
  type: 'fighter',
  domain: 'air',
  hasAfterburner: true
}, 0, 80, 0, 0);

f15.setDirectControlled(true);
f15.canTraverse = () => true;

// Simulate 20 seconds of flight at full throttle (WEP)
const dt = 1 / 60;
for (let i = 0; i < 1200; i++) {
  f15.applyDirectCommand({ throttle: 1.0, steer: 0, brake: false });
  f15.update(dt, null);
}

const realSpeedMps = f15.speed;
const currentConversionFactor = getSpeedConversionFactor('air', 'fighter');
const displayedKmh = getSpeedKmh(f15.speed, 'air', 'fighter');
const displayedMach = getMachNumber(displayedKmh);
const displayedMpsEquivalent = displayedKmh / 3.6;

// Sinai Gulf playable map diameter (from data/maps.json bounds radius: 3200)
const mapDiameterMeters = 6400.0;
const timeToCrossSeconds = mapDiameterMeters / realSpeedMps;

console.log('--- MEASURED RESULTS (BEFORE FIX) ---');
console.log(`Aircraft Model                : F-15 Eagle (Length in GLB: 19.4m)`);
console.log(`Real World Speed in Engine    : ${realSpeedMps.toFixed(2)} m/s (${(realSpeedMps * 3.6).toFixed(1)} km/h)`);
console.log(`Displayed HUD Speed           : ${displayedKmh} km/h (Mach ${displayedMach.toFixed(2)})`);
console.log(`Equivalent Displayed Speed    : ${displayedMpsEquivalent.toFixed(2)} m/s`);
console.log(`Speed Conversion Factor (Air) : ${currentConversionFactor} (Factor 36.0 = 10.0 * 3.6)`);
console.log(`Map Traversal Distance        : ${mapDiameterMeters} meters (Sinai Gulf)`);
console.log(`Time to Cross Map at Real Spd : ${timeToCrossSeconds.toFixed(1)} seconds (${(timeToCrossSeconds / 60).toFixed(2)} minutes)`);
console.log(`Time to Cross Map at Mach 2   : ${(mapDiameterMeters / 680.0).toFixed(1)} seconds`);
console.log(`Scale Mismatch Ratio          : ${(displayedMpsEquivalent / realSpeedMps).toFixed(1)}x\n`);

console.log('--- ROOT CAUSE DIAGNOSIS ---');
console.log('1. The 3D aircraft model is 19.4 units long, which matches real-world F-15 dimensions (19.4 meters).');
console.log('   Therefore, 1 simulation unit in 3D world space is exactly 1 real meter.');
console.log('2. In src/core/unitConversions.js, SPEED_CONVERSION_FACTORS.air was hardcoded to 36.0 (10.0 * 3.6).');
console.log('3. As a result, when the aircraft was physically moving at ~67 m/s (241 km/h - low subsonic Cessna speed),');
console.log('   the HUD displayed 2412 km/h (~Mach 2.0).');
console.log('4. The visual flight speed through the 3D scene was 10 times slower than indicated, making Mach 2 feel like a crawl!\n');
