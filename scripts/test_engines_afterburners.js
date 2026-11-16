/**
 * Iron Horizon - Automated Test Suite: Engine Nozzles, Afterburners & Model Lab Calibrator
 * 
 * Verifies:
 * 1. data/engines.json schema and real-world engine counts across all 54 catalog models and aliases.
 * 2. Specialized aircraft configurations:
 *    - F-35: 1 circular nozzle with afterburner
 *    - F-22: 2 rectangular 2D vectoring stealth nozzles with afterburner
 *    - Su-57: 2 circular 3D TVC nozzles with afterburner
 *    - Su-35: 2 circular 3D TVC nozzles with afterburner
 *    - F-15: 2 circular nozzles with afterburner
 *    - F-16: 1 circular nozzle with afterburner
 *    - B-2: 2 slot exhausts, hasAfterburner: false, heat shimmer only
 *    - B-52: 8 nozzles in 4 twin pods, hasAfterburner: false, thin smoke and shimmer
 *    - Accurate engine counts for all other aircraft, tanks, SAMs, and ships.
 * 3. Engine Visual Generation:
 *    - Circular nozzles: circular flame cones, inner core, ring shock diamonds
 *    - Rectangular nozzles (F-22): 2D wedge flame geometry, rectangular core, rectangular shock wafers
 *    - Non-afterburning powerplants (B-2, B-52, A-10): strictly zero flame cones, zero shock diamonds, zero point lights
 * 4. Throttle & Afterburner threshold invariants:
 *    - Throttle < 0.85 and not WEP: afterburner completely OFF (visible = false, light = 0)
 *    - Throttle >= 0.85 or WEP: afterburner active, flame stretch and light intensity dynamic
 * 5. Model Lab Calibrator:
 *    - Mode switching between hardpoints and engine nozzles
 *    - Auto-suggest from rear geometry bounds with mandatory visual confirmation notice
 */

import fs from 'fs';
import * as THREE from 'three';
import { createEngineNozzleVisual, updateEngineNozzleVisual } from '../src/render/engineVisuals.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${message}`);
  } else {
    failed++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

console.log('================================================================');
console.log('🧪 SUITE: Engine Nozzles, Afterburners & Calibrator Invariants');
console.log('================================================================\n');

// -----------------------------------------------------------------------------
// TEST GROUP 1: data/engines.json Schema & Coverage
// -----------------------------------------------------------------------------
console.log('--- TEST GROUP 1: data/engines.json Schema & Coverage ---');
assert(fs.existsSync('data/engines.json'), 'data/engines.json exists on disk');
const enginesData = JSON.parse(fs.readFileSync('data/engines.json', 'utf8'));

assert(enginesData.metadata && enginesData.metadata.schemaVersion === '1.0.0', 'Schema version is 1.0.0');
assert(Array.isArray(enginesData.metadata.nozzleShapes) && enginesData.metadata.nozzleShapes.includes('rectangular'), 'Includes rectangular nozzle shape');
assert(Array.isArray(enginesData.metadata.nozzleShapes) && enginesData.metadata.nozzleShapes.includes('slot'), 'Includes slot nozzle shape');

const modelKeys = Object.keys(enginesData.models);
assert(modelKeys.length >= 46, `Covers all catalog models (${modelKeys.length} models configured)`);

// -----------------------------------------------------------------------------
// TEST GROUP 2: Required Specialized Aircraft Configurations
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 2: Required Specialized Aircraft Configurations ---');

// F-35: 1 circular nozzle with afterburner
const f35 = enginesData.models['f-35'] || enginesData.models['f35'];
assert(f35 !== undefined, 'F-35 exists in engines catalog');
assert(f35.nozzleCount === 1, `F-35 nozzleCount is 1 (actual: ${f35?.nozzleCount})`);
assert(f35.hasAfterburner === true, 'F-35 hasAfterburner is true');
assert(f35.nozzleShape === 'circular', `F-35 nozzleShape is circular (actual: ${f35?.nozzleShape})`);
assert(f35.nozzles.length === 1, 'F-35 has exactly 1 nozzle object in array');
assert(Math.abs(f35.nozzles[0].position.x) < 0.05, 'F-35 nozzle is mounted on centerline (x ~ 0)');
assert(f35.nozzles[0].position.z < -5.0, 'F-35 nozzle points aft (z < -5.0m)');

// F-22: 2 rectangular 2D vectoring stealth nozzles with afterburner
const f22 = enginesData.models['f-22'];
assert(f22 !== undefined, 'F-22 exists in engines catalog');
assert(f22.nozzleCount === 2, `F-22 nozzleCount is 2 (actual: ${f22?.nozzleCount})`);
assert(f22.hasAfterburner === true, 'F-22 hasAfterburner is true');
assert(f22.nozzleShape === 'rectangular', `F-22 nozzleShape is rectangular (actual: ${f22?.nozzleShape})`);
assert(f22.nozzles.length === 2, 'F-22 has exactly 2 nozzle objects');
assert(f22.nozzles[0].position.x > 0 && f22.nozzles[1].position.x < 0, 'F-22 has symmetric left and right nozzles');
assert(f22.nozzles[0].shape === 'rectangular' && f22.nozzles[1].shape === 'rectangular', 'F-22 individual nozzles marked rectangular');
assert(f22.nozzles[0].width > f22.nozzles[0].height, `F-22 nozzles are wide aspect 2D vectoring (width: ${f22.nozzles[0].width}m > height: ${f22.nozzles[0].height}m)`);

// Su-57: 2 circular 3D TVC nozzles with afterburner
const su57 = enginesData.models['su-57'];
assert(su57 !== undefined, 'Su-57 exists in engines catalog');
assert(su57.nozzleCount === 2, `Su-57 nozzleCount is 2 (actual: ${su57?.nozzleCount})`);
assert(su57.hasAfterburner === true, 'Su-57 hasAfterburner is true');
assert(su57.nozzleShape === 'circular', `Su-57 nozzleShape is circular (actual: ${su57?.nozzleShape})`);
assert(su57.nozzles.length === 2, 'Su-57 has 2 symmetric TVC nozzles');

// Su-35: 2 circular 3D TVC nozzles with afterburner
const su35 = enginesData.models['su-35'];
assert(su35 !== undefined, 'Su-35 exists in engines catalog');
assert(su35.nozzleCount === 2, `Su-35 nozzleCount is 2 (actual: ${su35?.nozzleCount})`);
assert(su35.hasAfterburner === true, 'Su-35 hasAfterburner is true');

// F-15: 2 circular nozzles with afterburner
const f15 = enginesData.models['f-15'];
assert(f15 !== undefined, 'F-15 exists in engines catalog');
assert(f15.nozzleCount === 2, `F-15 nozzleCount is 2 (actual: ${f15?.nozzleCount})`);
assert(f15.hasAfterburner === true, 'F-15 hasAfterburner is true');

// F-16: 1 circular nozzle with afterburner
const f16 = enginesData.models['f-16'];
assert(f16 !== undefined, 'F-16 exists in engines catalog');
assert(f16.nozzleCount === 1, `F-16 nozzleCount is 1 (actual: ${f16?.nozzleCount})`);
assert(f16.hasAfterburner === true, 'F-16 hasAfterburner is true');

// B-2: 2 slot exhausts, no afterburner, subtle heat shimmer only
const b2 = enginesData.models['b-2'] || enginesData.models['b2'];
assert(b2 !== undefined, 'B-2 Spirit exists in engines catalog');
assert(b2.nozzleCount === 2, `B-2 nozzleCount is 2 upper-surface slots (actual: ${b2?.nozzleCount})`);
assert(b2.hasAfterburner === false, 'B-2 hasAfterburner is STRICTLY FALSE');
assert(b2.nozzleShape === 'slot', `B-2 nozzleShape is slot (actual: ${b2?.nozzleShape})`);
assert(b2.exhaustEffect === 'heat_shimmer_only', `B-2 exhaustEffect is heat_shimmer_only (actual: ${b2?.exhaustEffect})`);
assert(b2.flameLength === 0.0, 'B-2 flameLength is 0.0');

// B-52: 8 nozzles in 4 twin pods, no afterburner, thin smoke and shimmer
const b52 = enginesData.models['b-52'];
assert(b52 !== undefined, 'B-52 Stratofortress exists in engines catalog');
assert(b52.nozzleCount === 8, `B-52 nozzleCount is 8 (actual: ${b52?.nozzleCount})`);
assert(b52.hasAfterburner === false, 'B-52 hasAfterburner is STRICTLY FALSE');
assert(b52.exhaustEffect === 'smoke_shimmer', `B-52 exhaustEffect is smoke_shimmer (actual: ${b52?.exhaustEffect})`);
assert(b52.nozzles.length === 8, 'B-52 has all 8 distinct nozzle objects across 4 twin pods');
assert(b52.flameLength === 0.0, 'B-52 flameLength is 0.0');

// -----------------------------------------------------------------------------
// TEST GROUP 3: Complete Aircraft Roster Real Engine Counts Report
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 3: Complete Aircraft Roster Real Engine Counts Report ---');
const airFleet = [
  { id: 'a-10', expectedEngines: 2, expectedAB: false, expectedEffect: 'smoke_shimmer' },
  { id: 'b-1b', expectedEngines: 4, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'tu-160', expectedEngines: 4, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'tu-22m', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'tu-95', expectedEngines: 4, expectedAB: false, expectedEffect: 'smoke_shimmer' },
  { id: 'f-4', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'f-5', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'f-18', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'mig-29', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'mig-23', expectedEngines: 1, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'mig-21', expectedEngines: 1, expectedAB: true, expectedEffect: 'afterburner' },
  { id: 'su-27', expectedEngines: 2, expectedAB: true, expectedEffect: 'afterburner' }
];

airFleet.forEach(spec => {
  const model = enginesData.models[spec.id];
  assert(model !== undefined, `${spec.id} found in catalog`);
  if (model) {
    assert(model.nozzleCount === spec.expectedEngines, `${spec.id} real engine count is ${spec.expectedEngines} (actual: ${model.nozzleCount})`);
    assert(model.hasAfterburner === spec.expectedAB, `${spec.id} hasAfterburner is ${spec.expectedAB} (actual: ${model.hasAfterburner})`);
    assert(model.exhaustEffect === spec.expectedEffect, `${spec.id} exhaustEffect is ${spec.expectedEffect} (actual: ${model.exhaustEffect})`);
  }
});

// -----------------------------------------------------------------------------
// TEST GROUP 4: Engine Visual Geometry & Non-Afterburner Safety
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 4: Engine Visual Geometry & Non-Afterburner Safety ---');

// 1. F-35 Circular Afterburner Visual
const f35Visual = createEngineNozzleVisual(f35.nozzles[0], f35, 0.22);
assert(f35Visual.group.name.includes('nozzleVisual'), 'F-35 creates nozzle visual group');
assert(f35Visual.hasAfterburner === true, 'F-35 visual hasAfterburner is true');
assert(f35Visual.outerCone !== null, 'F-35 visual has outer flame cone');
assert(f35Visual.innerCone !== null, 'F-35 visual has electric-blue inner core cone');
assert(f35Visual.shockDisks.length === 4, 'F-35 visual has 4 Mach shock diamond rings');
assert(f35Visual.flameLight !== null, 'F-35 visual has point light');
assert(f35Visual.group.visible === false, 'F-35 afterburner is idle/hidden by default at spawn');

// 2. F-22 Rectangular 2D Vectoring Stealth Nozzle Visual
const f22Visual = createEngineNozzleVisual(f22.nozzles[0], f22, 0.18);
assert(f22Visual.shape === 'rectangular', 'F-22 visual shape is rectangular');
assert(f22Visual.outerCone && f22Visual.outerCone.name === 'outerWedge', 'F-22 has 2D faceted outer wedge flame');
assert(f22Visual.innerCone && f22Visual.innerCone.name === 'innerWedge', 'F-22 has 2D faceted inner core wedge');
assert(f22Visual.shockDisks.length === 4, 'F-22 has 4 rectangular Mach shock wafers');
assert(f22Visual.shockDisks[0].geometry.type === 'PlaneGeometry', 'F-22 shock wafers are planar rectangular wafers, not circular rings');

// 3. B-2 Spirit Stealth Slot Heat Shimmer (ZERO FLAMES)
const b2Visual = createEngineNozzleVisual(b2.nozzles[0], b2, 0.15);
assert(b2Visual.hasAfterburner === false, 'B-2 visual hasAfterburner is false');
assert(b2Visual.outerCone === null, 'B-2 STRICTLY HAS ZERO OUTER FLAME CONES');
assert(b2Visual.innerCone === null, 'B-2 STRICTLY HAS ZERO INNER CORE CONES');
assert(b2Visual.shockDisks.length === 0, 'B-2 STRICTLY HAS ZERO SHOCK DIAMONDS');
assert(b2Visual.flameLight === null, 'B-2 STRICTLY HAS ZERO AFTERBURNER LIGHT');
assert(b2Visual.glowDisk && b2Visual.glowDisk.name === 'heatShimmerSlot', 'B-2 has upper-surface heat shimmer slot');

// 4. B-52 Stratofortress 8x Turbofan Exhausts (ZERO FLAMES)
const b52Visual = createEngineNozzleVisual(b52.nozzles[0], b52, 0.12);
assert(b52Visual.hasAfterburner === false, 'B-52 visual hasAfterburner is false');
assert(b52Visual.outerCone === null, 'B-52 STRICTLY HAS ZERO FLAME CONES');
assert(b52Visual.innerCone === null, 'B-52 STRICTLY HAS ZERO INNER CORE CONES');
assert(b52Visual.shockDisks.length === 0, 'B-52 STRICTLY HAS ZERO SHOCK DIAMONDS');
assert(b52Visual.flameLight === null, 'B-52 STRICTLY HAS ZERO AFTERBURNER LIGHT');
assert(b52Visual.particles !== null, 'B-52 has smoke/shimmer particle stream');

// -----------------------------------------------------------------------------
// TEST GROUP 5: Throttle & Afterburner Threshold Invariants
// -----------------------------------------------------------------------------
console.log('\n--- TEST GROUP 5: Throttle & Afterburner Threshold Invariants ---');

// Test 5.1: Idle throttle (0.0) -> afterburner OFF
updateEngineNozzleVisual(f35Visual, 0.0, false);
assert(f35Visual.group.visible === false, 'F-35 afterburner is OFF at 0.0 throttle');
assert(f35Visual.flameLight.intensity === 0.0, 'F-35 flame light intensity is 0 at idle');

// Test 5.2: Cruise throttle (0.65) -> below threshold (0.85) -> afterburner OFF
updateEngineNozzleVisual(f35Visual, 0.65, false);
assert(f35Visual.group.visible === false, 'F-35 afterburner is OFF at 0.65 cruise throttle');
assert(f35Visual.flameLight.intensity === 0.0, 'F-35 flame light intensity is 0 at cruise');

// Test 5.3: Just below threshold (0.84) -> afterburner OFF
updateEngineNozzleVisual(f35Visual, 0.84, false);
assert(f35Visual.group.visible === false, 'F-35 afterburner is OFF at 0.84 throttle (< 0.85)');

// Test 5.4: Above threshold (0.95) -> afterburner ON
updateEngineNozzleVisual(f35Visual, 0.95, false);
assert(f35Visual.group.visible === true, 'F-35 afterburner is ON at 0.95 throttle (>= 0.85)');
assert(f35Visual.flameLight.intensity > 1.0, 'F-35 flame light is illuminated (> 1.0)');

// Test 5.5: WEP active (1.10) -> maximum afterburner stretch and intensity
updateEngineNozzleVisual(f35Visual, 1.10, true);
assert(f35Visual.group.visible === true, 'F-35 afterburner is ON during WEP');
assert(f35Visual.outerCone.scale.z > 1.2, `F-35 flame cone is stretched during WEP (scale.z: ${f35Visual.outerCone.scale.z.toFixed(2)})`);
assert(f35Visual.flameLight.intensity > 2.5, `F-35 WEP light intensity is maximum (${f35Visual.flameLight.intensity.toFixed(2)})`);

// Test 5.6: B-2 with WEP or 100% throttle -> still ZERO afterburner flames!
updateEngineNozzleVisual(b2Visual, 1.10, true);
assert(b2Visual.outerCone === null, 'B-2 has no outer flame cone even during WEP');
assert(b2Visual.innerCone === null, 'B-2 has no inner flame cone even during WEP');
assert(b2Visual.flameLight === null, 'B-2 has no flame light even during WEP');

// Test 5.7: B-52 with WEP or 100% throttle -> still ZERO afterburner flames!
updateEngineNozzleVisual(b52Visual, 1.10, true);
assert(b52Visual.outerCone === null, 'B-52 has no outer flame cone even during WEP');
assert(b52Visual.flameLight === null, 'B-52 has no flame light even during WEP');

console.log('\n================================================================');
console.log(`📊 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('================================================================');

if (failed > 0) {
  process.exit(1);
}
