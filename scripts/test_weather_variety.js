/**
 * Iron Horizon - Automated Verification Test Suite:
 * Weather Variety, Weighted Distribution, Overcast Bug Elimination & Environment Polish
 */

import fs from 'fs';
import path from 'path';
import {
  WEATHER_WEIGHTS,
  TIME_OF_DAY_LIST,
  WEATHER_PRESETS,
  TIME_OF_DAY_PRESETS,
  rollRandomWeather,
  rollRandomTimeOfDay,
  rollMatchEnvironment
} from '../src/core/environmentConfig.js';
import { setTerrainWeather, getTerrainWeather } from '../src/core/terrain.js';

// ----------------------------------------------------------------------
// Lightweight Browser DOM Mock for MenuManager
// ----------------------------------------------------------------------
class MockElement {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase();
    this.style = {};
    this.classList = {
      add: () => {},
      remove: () => {},
      contains: () => false
    };
    this.children = [];
    this.attributes = new Map();
  }
  getAttribute(name) { return this.attributes.get(name) || ''; }
  setAttribute(name, val) { this.attributes.set(name, val); }
  querySelector() { return new MockElement(); }
  querySelectorAll() { return []; }
  addEventListener() {}
  appendChild(child) { this.children.push(child); return child; }
}

globalThis.document = {
  createElement: (tag) => new MockElement(tag),
  getElementById: () => new MockElement(),
  querySelector: () => new MockElement(),
  querySelectorAll: () => []
};
globalThis.window = {
  innerWidth: 1920,
  innerHeight: 1080,
  devicePixelRatio: 1,
  location: { search: '' },
  addEventListener: () => {}
};
globalThis.localStorage = {
  _data: {},
  getItem(k) { return this._data[k] || null; },
  setItem(k, v) { this._data[k] = String(v); },
  removeItem(k) { delete this._data[k]; }
};

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

async function runTests() {
  console.log('================================================================');
  console.log(' TEST SUITE: WEATHER VARIETY, WEIGHTS & SKY DYNAMICS VERIFICATION');
  console.log('================================================================\n');

  // --- GROUP 1: Core Architecture Rule ---
  console.log('--- GROUP 1: Core Decoupling Architecture Rule ---');
  const envConfigSource = fs.readFileSync('D:/IronHorizon/src/core/environmentConfig.js', 'utf8');
  assert(!envConfigSource.match(/import.*from.*['"].*three/i), 'src/core/environmentConfig.js does not import three');
  assert(!envConfigSource.match(/import.*from.*['"].*render/i), 'src/core/environmentConfig.js does not import render');
  assert(!envConfigSource.includes('document.'), 'src/core/environmentConfig.js has no DOM references');

  // --- GROUP 2: Mathematical Distribution & Weights ---
  console.log('\n--- GROUP 2: Mathematical Distribution & Probability Weights ---');
  const sumWeights = Object.values(WEATHER_WEIGHTS).reduce((a, b) => a + b, 0);
  assert(Math.abs(sumWeights - 1.0) < 0.0001, `Weather weights sum exactly to 1.00 (${sumWeights.toFixed(4)})`);
  assert(WEATHER_WEIGHTS.clear === 0.35, 'Clear weight is exactly 35%');
  assert(WEATHER_WEIGHTS.partly_cloudy === 0.25, 'Partly cloudy weight is exactly 25%');
  assert(WEATHER_WEIGHTS.overcast === 0.15, 'Overcast weight is exactly 15%');
  assert(WEATHER_WEIGHTS.rain === 0.10, 'Rain weight is exactly 10%');
  assert(WEATHER_WEIGHTS.fog === 0.08, 'Fog weight is exactly 8%');
  assert(WEATHER_WEIGHTS.storm === 0.07, 'Storm weight is exactly 7%');
  assert(TIME_OF_DAY_LIST.length === 6, 'Exactly 6 times of day supported');

  // --- GROUP 3: 200 Simulated Match Starts (User Requirement 4) ---
  console.log('\n--- GROUP 3: 200 Simulated Match Starts Testing ---');
  const weatherCounts = { clear: 0, partly_cloudy: 0, overcast: 0, rain: 0, fog: 0, storm: 0 };
  const todCounts = {};

  const TOTAL_STARTS = 200;
  for (let i = 0; i < TOTAL_STARTS; i++) {
    const env = rollMatchEnvironment();
    weatherCounts[env.weather] = (weatherCounts[env.weather] || 0) + 1;
    todCounts[env.timeOfDay] = (todCounts[env.timeOfDay] || 0) + 1;
  }

  console.log('200 Starts Distribution:');
  for (const [w, count] of Object.entries(weatherCounts)) {
    const pct = ((count / TOTAL_STARTS) * 100).toFixed(1);
    const expected = (WEATHER_WEIGHTS[w] * 100).toFixed(1);
    console.log(`  • ${w.padEnd(14)}: ${String(count).padStart(3)} (${pct}% vs expected ${expected}%)`);
  }

  assert(weatherCounts.clear >= 40 && weatherCounts.clear <= 100, `Clear count ${weatherCounts.clear} is within expected binomial bounds [40, 100]`);
  assert(weatherCounts.partly_cloudy >= 25 && weatherCounts.partly_cloudy <= 75, `Partly cloudy count ${weatherCounts.partly_cloudy} is within expected bounds [25, 75]`);
  assert(weatherCounts.overcast >= 12 && weatherCounts.overcast <= 50, `Overcast count ${weatherCounts.overcast} is within expected bounds [12, 50]`);
  assert(weatherCounts.rain >= 6 && weatherCounts.rain <= 40, `Rain count ${weatherCounts.rain} is within expected bounds [6, 40]`);
  assert(weatherCounts.fog >= 4 && weatherCounts.fog <= 35, `Fog count ${weatherCounts.fog} is within expected bounds [4, 35]`);
  assert(weatherCounts.storm >= 3 && weatherCounts.storm <= 35, `Storm count ${weatherCounts.storm} is within expected bounds [3, 35]`);

  // Ensure all 6 weather states and 6 times of day occurred
  assert(Object.values(weatherCounts).every(c => c > 0), 'Every single weather state occurred in 200 simulated starts');
  assert(Object.keys(todCounts).length === 6, 'All 6 times of day occurred in 200 simulated starts');

  // High-N statistical verification (10,000 rolls for law of large numbers convergence)
  console.log('\n--- GROUP 3B: High-N Law of Large Numbers Convergence (10,000 rolls) ---');
  const largeCounts = { clear: 0, partly_cloudy: 0, overcast: 0, rain: 0, fog: 0, storm: 0 };
  for (let i = 0; i < 10000; i++) {
    const w = rollRandomWeather();
    largeCounts[w]++;
  }
  for (const [w, count] of Object.entries(largeCounts)) {
    const measuredRatio = count / 10000;
    const expectedRatio = WEATHER_WEIGHTS[w];
    const diff = Math.abs(measuredRatio - expectedRatio);
    assert(diff < 0.02, `Weather '${w}' ratio ${measuredRatio.toFixed(3)} matches expected ${expectedRatio.toFixed(3)} within 2% margin`);
  }

  // --- GROUP 4: Match Setup Forced Value Hook ---
  console.log('\n--- GROUP 4: Match Setup Hook to Force Weather & Time of Day ---');
  const forcedStorm = rollMatchEnvironment({ forceWeather: 'storm', forceTimeOfDay: 'dawn' });
  assert(forcedStorm.weather === 'storm', 'forceWeather hook forced storm');
  assert(forcedStorm.timeOfDay === 'dawn', 'forceTimeOfDay hook forced dawn');
  assert(forcedStorm.isForcedWeather === true, 'isForcedWeather flag is true');
  assert(forcedStorm.isForcedTimeOfDay === true, 'isForcedTimeOfDay flag is true');

  const { MenuManager } = await import('../src/ui/menuManager.js');
  const container = new MockElement();
  let capturedMatch = null;
  const mm = new MenuManager(container, {
    onStartGame: (p) => { capturedMatch = p; }
  });

  // Test forcing through MenuManager hook
  mm.setForcedEnvironment({ weather: 'fog', timeOfDay: 'night' });
  mm.startGame();
  assert(capturedMatch.weather === 'fog', 'MenuManager setForcedEnvironment hook forced fog on match start');
  assert(capturedMatch.timeOfDay === 'night', 'MenuManager setForcedEnvironment hook forced night on match start');

  // Test MenuManager auto roll when not forced
  mm.setForcedEnvironment({ weather: null, timeOfDay: null });
  mm.selectedWeather = 'auto';
  mm.selectedTimeOfDay = 'auto';
  mm.startGame();
  assert(WEATHER_PRESETS[capturedMatch.weather] !== undefined, `MenuManager rolled valid auto weather: ${capturedMatch.weather}`);
  assert(TIME_OF_DAY_PRESETS[capturedMatch.timeOfDay] !== undefined, `MenuManager rolled valid auto timeOfDay: ${capturedMatch.timeOfDay}`);

  // --- GROUP 5: Visual Variety & Clear Weather Invariants ---
  console.log('\n--- GROUP 5: Visual Variety & Clear Sky Invariants ---');
  const clear = WEATHER_PRESETS.clear;
  const overcast = WEATHER_PRESETS.overcast;
  const fog = WEATHER_PRESETS.fog;
  const storm = WEATHER_PRESETS.storm;

  // Clear Sky Invariants: Must look crisp, blue, bright sun, sparse clouds
  assert(clear.skyRayleigh >= 3.0, `Clear skyRayleigh (${clear.skyRayleigh}) provides rich azure blue scattering`);
  assert(clear.skyTurbidity <= 2.5, `Clear skyTurbidity (${clear.skyTurbidity}) is pristine without milky overcast haze`);
  assert(clear.sunIntensityMult >= 1.25, `Clear sunIntensityMult (${clear.sunIntensityMult}) provides radiant sunlight`);
  assert(clear.fogDensityBase <= 0.0001, `Clear fogDensityBase (${clear.fogDensityBase}) guarantees sharp, crisp horizon`);
  assert(clear.cloudCover <= 0.10, `Clear cloudCover (${clear.cloudCover}) guarantees sparse wispy clouds`);
  assert(clear.sparseCloudsOnly === true, 'Clear sparseCloudsOnly is true to suppress dense cloud decks');
  assert(clear.water.deepColorHex !== overcast.water.deepColorHex, 'Clear water color is distinct from overcast water color');
  assert(clear.visibilityFactor === 1.00, 'Clear weather provides 100% nominal optical line-of-sight');

  // Overcast Invariants
  assert(overcast.skyTurbidity > clear.skyTurbidity * 3, 'Overcast skyTurbidity is >3x higher than clear for heavy diffuse cloud cover');
  assert(overcast.sunIntensityMult < clear.sunIntensityMult * 0.5, 'Overcast sun intensity is cut by >50%');
  assert(overcast.cloudCover >= 0.80, 'Overcast cloud cover is dense (>=80%)');

  // Fog Invariants
  assert(fog.fogDensityBase > clear.fogDensityBase * 30, 'Fog density is >30x denser than clear for true whiteout');
  assert(fog.visibilityFactor <= 0.40, 'Fog attenuates sensor visibility by >60%');

  // Storm Invariants
  assert(storm.waveHeightMult >= 2.0, 'Storm waveHeightMult is >= 2.0 for violent ocean swells');
  assert(storm.lightning === true, 'Storm triggers thunder and lightning flashes');

  // Water Colors Variety
  const colorsSet = new Set(Object.values(WEATHER_PRESETS).map(w => w.water.deepColorHex));
  assert(colorsSet.size === 6, 'All 6 weather presets have unique water colors');

  // --- GROUP 6: Core Terrain Synchronization ---
  console.log('\n--- GROUP 6: Core Terrain Weather Synchronization ---');
  setTerrainWeather(WEATHER_PRESETS.storm);
  let tw = getTerrainWeather();
  assert(tw.waveHeightMult === WEATHER_PRESETS.storm.waveHeightMult, 'Core terrain matches storm waveHeightMult');
  assert(tw.visibilityFactor === WEATHER_PRESETS.storm.visibilityFactor, 'Core terrain matches storm visibilityFactor');

  setTerrainWeather(WEATHER_PRESETS.clear);
  tw = getTerrainWeather();
  assert(tw.waveHeightMult === WEATHER_PRESETS.clear.waveHeightMult, 'Core terrain matches clear waveHeightMult');
  assert(tw.visibilityFactor === 1.00, 'Core terrain matches clear visibilityFactor');

  console.log('\n================================================================');
  console.log(` RESULTS: ${passed} passed, ${failed} failed`);
  console.log('================================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
