/**
 * Iron Horizon - Automated Invariant Tests for STAGE D (Speed Lines)
 * Proves:
 *   1. Opacity is strictly 0.0 at spawn and at low / cruise speed (< 70% of maxSpeed)
 *   2. Opacity fades in smoothly via smoothstep as speed approaches and exceeds 70% of maxSpeed
 *   3. Afterburner / WEP boost provides extra distinct streak intensity
 *   4. Deceleration smoothly fades streaks back to 0.0
 *   5. Non-aircraft vehicles (tank, ship, sam_long, sam_medium) NEVER show speed lines
 *   6. Geometry is ultra-thin and placed near the screen periphery / edges
 *   7. Speed lines thresholds exist in data/physics.json and react to live tuning
 */

import * as THREE from 'three';
import { AltitudeCues } from '../src/render/altitudeCues.js';
import { getPhysicsConfig, updatePhysicsParam, resetPhysicsToDefaults } from '../src/core/physicsConfig.js';
import physicsJson from '../data/physics.json' assert { type: 'json' };

let passedTests = 0;
let totalTests = 0;

function assert(condition, message) {
  totalTests++;
  if (!condition) {
    console.error(`❌ FAIL: ${message}`);
    throw new Error(`Assertion failed: ${message}`);
  } else {
    console.log(`  ✓ PASS: ${message}`);
    passedTests++;
  }
}

console.log('====================================================');
console.log('STAGE D: SPEED LINES INVARIANT TESTS');
console.log('====================================================\n');

// -------------------------------------------------------------------
// TEST 1: Config File & F4 Tuning Integration
// -------------------------------------------------------------------
console.log('TEST GROUP 1: Config Data & Live Tuning Schema');
{
  assert(physicsJson.aircraft.speedLines !== undefined, 'data/physics.json contains speedLines block under aircraft');
  const sl = physicsJson.aircraft.speedLines;
  assert(sl.minSpeedRatio === 0.70, `minSpeedRatio is set to 0.70 (got ${sl.minSpeedRatio})`);
  assert(sl.maxOpacity <= 0.35, `maxOpacity is subtle (got ${sl.maxOpacity} <= 0.35)`);
  assert(sl.afterburnerBoost > 0, `afterburnerBoost is defined (got ${sl.afterburnerBoost})`);

  // Test live parameter update
  const originalMin = sl.minSpeedRatio;
  updatePhysicsParam('aircraft', 'speedLines.minSpeedRatio', 0.80);
  assert(getPhysicsConfig('aircraft').speedLines.minSpeedRatio === 0.80, 'updatePhysicsParam updates speedLines.minSpeedRatio live');
  updatePhysicsParam('aircraft', 'speedLines.minSpeedRatio', originalMin);
}

// -------------------------------------------------------------------
// TEST 2: Mesh Geometry & Peripheral Edge Placement
// -------------------------------------------------------------------
console.log('\nTEST GROUP 2: Geometry & Radial Screen-Edge Placement');
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const cues = new AltitudeCues(scene, camera);

  assert(cues.streakMeshes.length > 30, `AltitudeCues created ${cues.streakMeshes.length} streak meshes`);

  let allNearEdges = true;
  for (const mesh of cues.streakMeshes) {
    if (mesh.userData.r < 1.30) {
      allNearEdges = false;
      break;
    }
  }
  assert(allNearEdges, 'All speed streak meshes are placed near screen edges (radial r >= 1.30, center left clear)');
}

// -------------------------------------------------------------------
// TEST 3: Speed Thresholds & Smoothstep Opacity on Fighter
// -------------------------------------------------------------------
console.log('\nTEST GROUP 3: Fighter Speed Thresholds & Smoothstep');
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const cues = new AltitudeCues(scene, camera);

  const mockFighter = {
    type: 'fighter',
    domain: 'air',
    position: { x: 0, y: 50, z: 0 },
    speed: 0,
    worldSpeedScale: 1.4,
    isWepActive: false,
    throttlePercent: 0
  };

  const maxAirspeed = 48.0 * 1.4; // 67.2 m/s

  // 1. At spawn / stationary (speed = 0)
  for (let i = 0; i < 30; i++) cues.update(0.016, mockFighter);
  assert(cues.streakMeshes[0].material.opacity === 0.0, 'Opacity is 0.0 at spawn (speed = 0)');

  // 2. At low speed (speed = 15 m/s, ~22% of max)
  mockFighter.speed = 15.0;
  for (let i = 0; i < 30; i++) cues.update(0.016, mockFighter);
  assert(cues.streakMeshes[0].material.opacity === 0.0, 'Opacity is 0.0 at low speed (15 m/s)');

  // 3. At cruise speed (speed = 32 m/s, ~47.6% of max < 70% threshold)
  mockFighter.speed = 32.0;
  for (let i = 0; i < 40; i++) cues.update(0.016, mockFighter);
  assert(cues.streakMeshes[0].material.opacity === 0.0, `Opacity is 0.0 at cruise speed (32 m/s = ${(32/maxAirspeed*100).toFixed(1)}% of max < 70%)`);

  // 4. At 68% of max speed (just below 70% threshold)
  mockFighter.speed = maxAirspeed * 0.68;
  for (let i = 0; i < 30; i++) cues.update(0.016, mockFighter);
  assert(cues.streakMeshes[0].material.opacity === 0.0, 'Opacity remains strictly 0.0 below 70% of max speed');

  // 5. At 85% of max speed (in the fade-in zone)
  mockFighter.speed = maxAirspeed * 0.85;
  for (let i = 0; i < 40; i++) cues.update(0.016, mockFighter);
  const opacity85 = cues.streakMeshes[0].material.opacity;
  assert(opacity85 > 0.02 && opacity85 < 0.25, `Opacity fades in smoothly at 85% speed (opacity = ${opacity85.toFixed(3)})`);

  // 6. At 100% max speed (military power)
  mockFighter.speed = maxAirspeed * 1.0;
  for (let i = 0; i < 40; i++) cues.update(0.016, mockFighter);
  const opacity100 = cues.streakMeshes[0].material.opacity;
  assert(opacity100 > opacity85, `Opacity increases at 100% max speed (${opacity100.toFixed(3)} > ${opacity85.toFixed(3)})`);

  // 7. Afterburner / WEP engaged (throttlePercent = 110%, isWepActive = true)
  mockFighter.isWepActive = true;
  mockFighter.throttlePercent = 110;
  mockFighter.speed = maxAirspeed * 1.08;
  for (let i = 0; i < 40; i++) cues.update(0.016, mockFighter);
  const opacityWep = cues.streakMeshes[0].material.opacity;
  assert(opacityWep > opacity100, `Afterburner engagement boosts opacity higher (${opacityWep.toFixed(3)} > ${opacity100.toFixed(3)})`);
  assert(opacityWep <= 0.35, `Afterburner opacity remains subtle and tasteful (${opacityWep.toFixed(3)} <= 0.35)`);

  // 8. Smooth fade out on deceleration
  mockFighter.isWepActive = false;
  mockFighter.throttlePercent = 50;
  mockFighter.speed = 25.0; // below threshold
  for (let i = 0; i < 60; i++) cues.update(0.016, mockFighter);
  assert(cues.streakMeshes[0].material.opacity < 0.01, `Deceleration smoothly fades opacity back to ~0 (${cues.streakMeshes[0].material.opacity.toFixed(4)})`);
}

// -------------------------------------------------------------------
// TEST 4: Non-Aircraft Vehicles Never Show Speed Lines
// -------------------------------------------------------------------
console.log('\nTEST GROUP 4: Ground & Naval Exemption');
{
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 1000);
  const cues = new AltitudeCues(scene, camera);

  const nonAirVehicles = ['tank', 'ship', 'sam_long', 'sam_medium'];

  for (const vType of nonAirVehicles) {
    const mockUnit = {
      type: vType,
      position: { x: 0, y: 0, z: 0 },
      speed: 100.0 // extreme high speed
    };
    for (let i = 0; i < 20; i++) cues.update(0.016, mockUnit);
    assert(cues.streakMeshes[0].material.opacity === 0.0, `[${vType}] Speed lines are strictly 0.0 regardless of speed`);
  }
}

console.log('\n====================================================');
console.log(`STAGE D TEST SUMMARY: ${passedTests}/${totalTests} TESTS PASSED (100%)`);
console.log('====================================================');
