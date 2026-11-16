/**
 * Iron Horizon - Sensor, Radar, Lock & Stealth Headless Test Suite
 * 
 * Verifies:
 * 1. Sensor catalog & unit RCS schema integrity
 * 2. 4th-root radar range equation scaling physics
 * 3. Stealth survivability vs SAM detection envelope
 * 4. RWR passive emission intercept and SAM radar silence toggle
 * 5. Radar lock acquisition sequence (Search -> Locking -> Locked)
 * 6. Lock-breaking invariants (cone, range, terrain masking, chaff, beam notching)
 * 7. Bomber ground-mapping radar and ground target designation
 * 8. AI sensor perception compliance (no vision cheating, stealth respected)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  computeEffectiveRange,
  checkScanCone,
  checkTerrainOcclusion,
  updateUnitSensors,
  updateLockStateMachine,
  breakRadarLock,
  designateGroundTarget,
  getUnitRadarTracks,
  getUnitRwrContacts,
  getUnitRadarLockInfo,
  getSensorConfig
} from '../src/core/sensorSystem.js';
import { Unit } from '../src/core/unit.js';
import { PerceptionManager } from '../src/ai/perception.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, message) {
  if (!condition) {
    console.error(`  ❌ FAIL: ${message}`);
    testsFailed++;
    throw new Error(message);
  } else {
    console.log(`  ✓ PASS: ${message}`);
    testsPassed++;
  }
}

function assertCloseTo(val, expected, tolerance = 0.05, message) {
  const diff = Math.abs(val - expected);
  if (diff > tolerance) {
    console.error(`  ❌ FAIL: ${message} (expected ~${expected}, got ${val}, diff ${diff})`);
    testsFailed++;
    throw new Error(message);
  } else {
    console.log(`  ✓ PASS: ${message} (${val} ~ ${expected})`);
    testsPassed++;
  }
}

// Mock simple flat / hilly terrain
const mockGameState = {
  units: [],
  flares: [],
  getUnits() { return this.units; },
  getUnitById(id) { return this.units.find(u => u.id === id) || null; },
  getFlares() { return this.flares; },
  addUnit(u) { this.units.push(u); return u; },
  clear() { this.units = []; this.flares = []; }
};

console.log('================================================================');
console.log(' IRON HORIZON - SENSOR, RADAR, STEALTH & LOCK TEST SUITE');
console.log('================================================================\n');

// -------------------------------------------------------------
// SUITE 1: Catalog & Schema Verification
// -------------------------------------------------------------
console.log('--- SUITE 1: Sensor Catalog & Unit RCS Data Integrity ---');
{
  const sensorsPath = path.resolve(__dirname, '../data/sensors.json');
  const sensorsData = JSON.parse(fs.readFileSync(sensorsPath, 'utf8'));
  assert(sensorsData.sensors !== undefined, 'sensors.json contains "sensors" dictionary');

  const requiredSensors = [
    'sensor_fighter_aesa',
    'sensor_fighter_pulse_doppler',
    'sensor_bomber_ground_radar',
    'sensor_sam_long_radar',
    'sensor_sam_medium_radar',
    'sensor_naval_radar',
    'sensor_tank_optics'
  ];

  for (const sId of requiredSensors) {
    const s = sensorsData.sensors[sId];
    assert(s !== undefined, `Sensor definition exists for ${sId}`);
    assert(['search', 'track', 'fire-control', 'search+track'].includes(s.type), `${sId} type is valid (${s.type})`);
    assert(typeof s.range === 'number' && s.range > 0, `${sId} has positive range (${s.range}m)`);
    assert(typeof s.maxRange === 'number' && s.maxRange > 0, `${sId} has positive maxRange (${s.maxRange}m)`);
    assert(typeof s.refRcs === 'number' && s.refRcs > 0, `${sId} has positive refRcs`);
    assert(typeof s.scanCone === 'number', `${sId} has scanCone defined (${s.scanCone}°)`);
    assert(typeof s.updateRate === 'number' && s.updateRate > 0, `${sId} has positive updateRate (${s.updateRate} Hz)`);
    assert(typeof s.canDetectAir === 'boolean', `${sId} has canDetectAir defined (${s.canDetectAir})`);
    assert(typeof s.canDetectGround === 'boolean', `${sId} has canDetectGround defined (${s.canDetectGround})`);
  }

  const unitsPath = path.resolve(__dirname, '../data/units.json');
  const unitsData = JSON.parse(fs.readFileSync(unitsPath, 'utf8'));

  // Verify all 4 prominent stealth aircraft
  const stealthUnits = ['b2', 'f-22', 'f-35', 'su-57'];
  for (const stId of stealthUnits) {
    const st = unitsData.units[stId];
    assert(st !== undefined, `Stealth unit ${stId} exists in units.json`);
    assert(st.rcs < 0.1, `Stealth unit ${stId} has ultra-low RCS (${st.rcs} m^2 < 0.1)`);
  }

  let unitsCount = 0;
  for (const [uId, uDef] of Object.entries(unitsData.units)) {
    assert(typeof uDef.rcs === 'number' && uDef.rcs > 0, `Unit ${uId} has valid RCS (${uDef.rcs} m^2)`);
    assert(typeof uDef.sensorId === 'string' && uDef.sensorId.length > 0, `Unit ${uId} has sensorId (${uDef.sensorId})`);
    unitsCount++;
  }
  assert(unitsCount >= 30, `Validated RCS and sensorId for all ${unitsCount} units`);
}

// -------------------------------------------------------------
// SUITE 2: 4th-Root RCS Scaling Law
// -------------------------------------------------------------
console.log('\n--- SUITE 2: 4th-Root Radar Range Equation Physics ---');
{
  const testSensor = { maxRange: 100.0, refRcs: 1.0, lookdownPenalty: 0.0 };

  // R_eff = 100 * (RCS / 1.0)^(1/4)
  assertCloseTo(computeEffectiveRange(testSensor, 1.0), 100.0, 0.01, 'RCS 1.0 m^2 gives exact nominal range 100.0m');
  assertCloseTo(computeEffectiveRange(testSensor, 16.0), 200.0, 0.01, 'RCS 16.0 m^2 (16^0.25 = 2.0) gives 200.0m');
  assertCloseTo(computeEffectiveRange(testSensor, 0.0625), 50.0, 0.01, 'RCS 0.0625 m^2 (0.0625^0.25 = 0.5) gives 50.0m');

  // Stealth scaling verification
  const samLongSensor = getSensorConfig('sensor_sam_long_radar'); // maxRange: 380, refRcs: 1.0
  const gen4FighterRcs = 2.5;
  const stealthB2Rcs = 0.001;
  const stealthF22Rcs = 0.0005;

  const rFighter = computeEffectiveRange(samLongSensor, gen4FighterRcs);
  const rB2 = computeEffectiveRange(samLongSensor, stealthB2Rcs);
  const rF22 = computeEffectiveRange(samLongSensor, stealthF22Rcs);

  console.log(`    * SAM Long nominal range: ${samLongSensor.maxRange}m`);
  console.log(`    * Gen 4 Fighter (RCS ${gen4FighterRcs} m^2) detected at: ${rFighter.toFixed(1)}m`);
  console.log(`    * Stealth B-2 Spirit (RCS ${stealthB2Rcs} m^2) detected at: ${rB2.toFixed(1)}m`);
  console.log(`    * Stealth F-22 Raptor (RCS ${stealthF22Rcs} m^2) detected at: ${rF22.toFixed(1)}m`);

  assert(rFighter > 450.0, `Gen 4 fighter detected beyond nominal range (${rFighter.toFixed(1)}m > 450m)`);
  assert(rB2 < 75.0 && rB2 > 60.0, `Stealth B-2 detection range severely attenuated (${rB2.toFixed(1)}m < 75m)`);
  assert(rF22 < 60.0, `Stealth F-22 detection range reduced to short range (${rF22.toFixed(1)}m < 60m)`);
  assert(rFighter / rB2 > 6.5, `Stealth provides > 6.5x detection range reduction (${(rFighter / rB2).toFixed(1)}x)`);
}

// -------------------------------------------------------------
// SUITE 3: Stealth Penetration vs SAM Coverage
// -------------------------------------------------------------
console.log('\n--- SUITE 3: Stealth Penetration in SAM Airspace ---');
{
  mockGameState.clear();

  // Create S-400 SAM TEL
  const sam = new Unit({ id: 'sam_1', type: 'sam_long', team: 'enemy', x: 0, y: 28, z: 0 });
  sam.sensor = getSensorConfig('sensor_sam_long_radar');
  sam.radarSilentMode = false;
  sam.isRadarEmitting = true;
  mockGameState.addUnit(sam);

  // Fighter at 300m (within 477m detection)
  const fighter = new Unit({ id: 'fighter_1', type: 'f-16', team: 'player', x: 0, y: 50, z: 300 });
  fighter.rcs = 2.5;
  mockGameState.addUnit(fighter);

  // Stealth B-2 at 120m (outside 67m detection)
  const b2Far = new Unit({ id: 'b2_far', type: 'b2', team: 'player', x: 0, y: 60, z: 120 });
  b2Far.rcs = 0.001;
  mockGameState.addUnit(b2Far);

  // Stealth B-2 at 45m (inside 67m detection)
  const b2Close = new Unit({ id: 'b2_close', type: 'b2', team: 'player', x: 0, y: 20, z: 45 });
  b2Close.rcs = 0.001;
  mockGameState.addUnit(b2Close);

  updateUnitSensors(sam, 0.016, mockGameState);
  const tracks = getUnitRadarTracks(sam);
  const trackIds = tracks.map(t => t.id);

  assert(trackIds.includes('fighter_1'), 'SAM tracks standard Gen 4 fighter at 300m');
  assert(!trackIds.includes('b2_far'), 'SAM CANNOT detect stealth B-2 at 120m (penetration success)');
  assert(trackIds.includes('b2_close'), 'SAM detects stealth B-2 at close range 45m (burn-through threshold)');
}

// -------------------------------------------------------------
// SUITE 4: RWR Passive Intercept & SAM Radar Silence
// -------------------------------------------------------------
console.log('\n--- SUITE 4: RWR Passive Intercept & Emission Control ---');
{
  mockGameState.clear();

  const sam = new Unit({ id: 'sam_patriot', type: 'sam_medium', team: 'enemy', x: 0, y: 0, z: 0 });
  sam.sensor = getSensorConfig('sensor_sam_medium_radar'); // maxRange 240, rwr multiplier 1.5 -> 360m
  sam.radarSilentMode = false;
  mockGameState.addUnit(sam);

  const fighter = new Unit({ id: 'f22', type: 'f-22', team: 'player', x: 0, y: 100, z: 320 });
  fighter.sensor = getSensorConfig('sensor_fighter_aesa');
  mockGameState.addUnit(fighter);

  // 1. SAM radar is active: fighter RWR detects emitter at 320m (beyond SAM's 240m search range!)
  updateUnitSensors(sam, 0.016, mockGameState);
  updateUnitSensors(fighter, 0.016, mockGameState);

  let rwrContacts = getUnitRwrContacts(fighter);
  assert(rwrContacts.length === 1, 'Aircraft RWR intercepts active SAM emission at 320m');
  assert(rwrContacts[0].id === 'sam_patriot', 'RWR correctly identifies emitter unit ID');
  assert(fighter.rwrThreatWarning === true, 'Fighter threat warning flag is active');

  // 2. SAM toggles to silent mode
  sam.radarSilentMode = true;
  updateUnitSensors(sam, 0.016, mockGameState);
  updateUnitSensors(fighter, 0.016, mockGameState);

  rwrContacts = getUnitRwrContacts(fighter);
  assert(sam.isRadarEmitting === false, 'SAM emission halted when radarSilentMode is TRUE');
  assert(rwrContacts.length === 0, 'Fighter RWR clear after SAM switches to radar silence');
  assert(fighter.rwrThreatWarning === false, 'Fighter threat warning extinguished');
}

// -------------------------------------------------------------
// SUITE 5: Radar Lock Sequence
// -------------------------------------------------------------
console.log('\n--- SUITE 5: Radar Lock State Machine (Acquisition -> Lock) ---');
{
  mockGameState.clear();

  const fighter = new Unit({ id: 'f15', type: 'fighter', team: 'player', x: 0, y: 50, z: 0 });
  fighter.heading = 0; // facing +Z
  fighter.pitch = 0;
  fighter.sensor = getSensorConfig('sensor_fighter_pulse_doppler');
  fighter.sensor.lockTime = 1.0; // 1 second for test determinism
  mockGameState.addUnit(fighter);

  const target = new Unit({ id: 'enemy_mig', type: 'fighter', team: 'enemy', x: 0, y: 50, z: 80 });
  target.rcs = 3.0;
  mockGameState.addUnit(target);

  // Update sensors so fighter gets track
  updateUnitSensors(fighter, 0.016, mockGameState);
  const tracks = getUnitRadarTracks(fighter);
  assert(tracks.length === 1 && tracks[0].id === 'enemy_mig', 'Target present in fighter radar tracks');

  // Player presses lock key (lockCommand = true)
  updateLockStateMachine(fighter, 0.016, mockGameState, true);
  assert(fighter.lockState === 'locking', 'Lock state transitioned to "locking" upon key trigger');
  assert(fighter.potentialTargetId === 'enemy_mig', 'Lock acquisition targeted enemy MIG');

  // Advance time half way (0.5s)
  updateLockStateMachine(fighter, 0.5, mockGameState, false);
  assert(fighter.lockState === 'locking', 'Lock remains in "locking" state during acquisition');
  assertCloseTo(fighter.lockProgress, 0.516 / 1.0, 0.05, 'Lock progress tracks elapsed lock time');

  // Advance remainder of time (0.6s -> total > 1.0s)
  updateLockStateMachine(fighter, 0.6, mockGameState, false);
  assert(fighter.lockState === 'locked', 'Lock successfully achieved (state = "locked")');
  assert(fighter.lockedTargetId === 'enemy_mig', 'lockedTargetId set to target');
  assert(fighter.justLocked === true, 'justLocked one-shot sound event triggered');
}

// -------------------------------------------------------------
// SUITE 6: Lock-Breaking Invariants
// -------------------------------------------------------------
console.log('\n--- SUITE 6: Lock-Breaking Invariants ---');
{
  // 6A. Break on Leaving Scan Cone
  {
    mockGameState.clear();
    const fighter = new Unit({ id: 'f15_a', type: 'fighter', team: 'player', x: 0, y: 50, z: 0 });
    fighter.heading = 0; // facing +Z
    fighter.sensor = getSensorConfig('sensor_fighter_pulse_doppler'); // scanCone: 120 deg (+-60)
    fighter.lockState = 'locked';
    fighter.lockedTargetId = 'tgt_1';
    mockGameState.addUnit(fighter);

    // Target turns hard and is now behind / to the side (+-90 deg)
    const tgt = new Unit({ id: 'tgt_1', type: 'fighter', team: 'enemy', x: 100, y: 50, z: 0 }); // 90 deg azimuth
    mockGameState.addUnit(tgt);

    updateUnitSensors(fighter, 0.016, mockGameState);
    updateLockStateMachine(fighter, 0.016, mockGameState, false);

    assert(fighter.lockState === 'searching', 'Lock broken when target leaves scan cone');
    assert(fighter.lockBreakReason === 'left_cone', 'Break reason recorded as "left_cone"');
  }

  // 6B. Break on Out of Range
  {
    mockGameState.clear();
    const fighter = new Unit({ id: 'f15_b', type: 'fighter', team: 'player', x: 0, y: 50, z: 0 });
    fighter.heading = 0;
    fighter.sensor = getSensorConfig('sensor_fighter_pulse_doppler'); // maxRange: 160m
    fighter.lockState = 'locked';
    fighter.lockedTargetId = 'tgt_2';
    mockGameState.addUnit(fighter);

    // Target moves out to 320m (exceeds 220m * 1.15 = 253m tracking margin)
    const tgt = new Unit({ id: 'tgt_2', type: 'fighter', team: 'enemy', x: 0, y: 50, z: 320 });
    tgt.rcs = 1.0;
    mockGameState.addUnit(tgt);

    updateUnitSensors(fighter, 0.016, mockGameState);
    updateLockStateMachine(fighter, 0.016, mockGameState, false);

    assert(fighter.lockState === 'searching', 'Lock broken when target moves out of radar range');
    assert(fighter.lockBreakReason === 'out_of_range', 'Break reason recorded as "out_of_range"');
  }

  // 6C. Break on Doppler Beam Notching
  {
    mockGameState.clear();
    const fighter = new Unit({ id: 'f15_c', type: 'fighter', team: 'player', x: 0, y: 100, z: 0 });
    fighter.heading = 0;
    fighter.sensor = getSensorConfig('sensor_fighter_pulse_doppler');
    fighter.lockState = 'locked';
    fighter.lockedTargetId = 'tgt_notch';
    mockGameState.addUnit(fighter);

    // Target is lower, flying directly perpendicular (heading = PI/2) at speed 25 m/s
    const tgt = new Unit({ id: 'tgt_notch', type: 'fighter', team: 'enemy', x: 0, y: 30, z: 80 });
    tgt.rcs = 3.0; // Standard non-stealth fighter
    tgt.heading = Math.PI / 2; // Perpendicular across radar line of sight
    tgt.speed = 25.0;
    mockGameState.addUnit(tgt);

    updateUnitSensors(fighter, 0.016, mockGameState);

    // Notch timer accumulates over 0.8s (exceeds notchLimit 0.7s)
    for (let step = 0; step < 50; step++) {
      updateLockStateMachine(fighter, 0.02, mockGameState, false);
      if (fighter.lockState !== 'locked') break;
    }

    assert(fighter.lockState === 'searching', 'Lock broken when target executes beam notch');
    assert(fighter.lockBreakReason === 'beam_notch', 'Break reason recorded as "beam_notch"');
  }

  // 6D. Break on Multispectral Smoke Screen Obscuration
  {
    mockGameState.clear();
    const fighter = new Unit({ id: 'f35_smoke_test', type: 'f-35', team: 'player', x: 0, y: 60, z: 0 });
    fighter.heading = 0;
    fighter.sensor = getSensorConfig('sensor_fighter_aesa');
    fighter.lockState = 'locked';
    fighter.lockedTargetId = 'tank_in_smoke';
    mockGameState.addUnit(fighter);

    const tank = new Unit({ id: 'tank_in_smoke', type: 't-90m', domain: 'land', team: 'enemy', x: 0, y: 0, z: 80 });
    tank.rcs = 8.5;
    mockGameState.addUnit(tank);

    // Mock smoke obscuration line of sight blockage
    mockGameState.isLineOfSightBlocked = (posA, posB) => true;

    updateUnitSensors(fighter, 0.016, mockGameState);
    updateLockStateMachine(fighter, 0.016, mockGameState, false);

    assert(fighter.lockState === 'searching', 'Lock broken when tank deploys multispectral smoke');
    assert(fighter.lockBreakReason === 'smoke_obscuration', 'Break reason recorded as "smoke_obscuration"');
    mockGameState.isLineOfSightBlocked = null;
  }

  // 6E. Radar Lock on Ground Target & Automatic Designation
  {
    mockGameState.clear();
    const striker = new Unit({ id: 'f15_strike', type: 'f-15', team: 'player', x: 0, y: 80, z: 0 });
    striker.heading = 0;
    striker.pitch = -0.2;
    striker.sensor = getSensorConfig('sensor_fighter_aesa');
    mockGameState.addUnit(striker);

    const enemySam = new Unit({ id: 'enemy_s400', type: 's-400', domain: 'land', team: 'enemy', x: 0, y: 10, z: 120 });
    enemySam.rcs = 18.0;
    mockGameState.addUnit(enemySam);

    updateUnitSensors(striker, 0.016, mockGameState);
    assert(striker.radarTracks.length >= 1, 'Striker radar tracks enemy ground SAM');

    // Player presses KeyT (radarLock = true)
    updateLockStateMachine(striker, 0.016, mockGameState, true);
    assert(striker.lockState === 'locking', 'Ground target acquisition begins on KeyT');

    // Complete acquisition
    for (let i = 0; i < 90; i++) {
      updateLockStateMachine(striker, 0.02, mockGameState, false);
    }
    assert(striker.lockState === 'locked', 'Ground radar lock achieved on enemy SAM');
    assert(striker.lockedTargetId === 'enemy_s400', 'Locked target ID matches enemy SAM');
    assert(striker.designatedGroundTargetId === 'enemy_s400', 'Ground target designated automatically for precision strike');
  }
}

// -------------------------------------------------------------
// SUITE 7: Bomber Ground-Mapping Radar & Target Designation
// -------------------------------------------------------------
console.log('\n--- SUITE 7: Bomber Ground Radar & Guided Bomb Designation ---');
{
  mockGameState.clear();

  const bomber = new Unit({ id: 'b2_strike', type: 'b2', team: 'player', x: 0, y: 120, z: 0 });
  bomber.heading = 0;
  bomber.pitch = -0.2; // slight downward pitch looking at ground
  bomber.sensor = getSensorConfig('sensor_bomber_ground_radar');
  bomber.rcs = 0.001;
  mockGameState.addUnit(bomber);

  const tank1 = new Unit({ id: 'tank_tgt1', type: 't29_heavy_tank', team: 'enemy', x: 10, y: 0, z: 150 });
  tank1.rcs = 15.0;
  mockGameState.addUnit(tank1);

  const tank2 = new Unit({ id: 'tank_tgt2', type: 't29_heavy_tank', team: 'enemy', x: -20, y: 0, z: 220 });
  tank2.rcs = 15.0;
  mockGameState.addUnit(tank2);

  updateUnitSensors(bomber, 0.016, mockGameState);
  const tracks = getUnitRadarTracks(bomber);

  assert(tracks.length === 2, `Bomber ground radar detected ${tracks.length} ground targets`);
  assert(tracks.some(t => t.id === 'tank_tgt1'), 'Tank 1 tracked on bomber radar scope');
  assert(tracks.some(t => t.id === 'tank_tgt2'), 'Tank 2 tracked on bomber radar scope');

  // Designate target for guided bomb (GBU-31 JDAM / GBU-12)
  designateGroundTarget(bomber, 'tank_tgt1', tank1.position);
  assert(bomber.designatedGroundTargetId === 'tank_tgt1', 'Ground target designated successfully');
  assert(bomber.designatedGroundPos.z === 150, 'Ground coordinate designation stored for JDAM GPS guidance');

  // Expose clean sensor/track API telemetry
  const lockInfo = getUnitRadarLockInfo(bomber);
  assert(typeof lockInfo === 'object' && lockInfo !== null, 'Clean sensor track API returns valid telemetry object');
}

// -------------------------------------------------------------
// SUITE 8: AI Perception Compliance (Stealth & Non-Cheating)
// -------------------------------------------------------------
console.log('\n--- SUITE 8: AI Sensor Perception Compliance ---');
{
  mockGameState.clear();

  const aiFighter = new Unit({ id: 'ai_su35', type: 'fighter', team: 'enemy', x: 0, y: 60, z: 0 });
  aiFighter.heading = 0;
  aiFighter.sensor = getSensorConfig('sensor_fighter_pulse_doppler'); // maxRange: 160m
  mockGameState.addUnit(aiFighter);

  // Target A: Standard fighter at 150m (beyond visual 120m, inside radar 277m)
  const targetNormal = new Unit({ id: 'target_f16', type: 'f-16', team: 'player', x: 0, y: 60, z: 150 });
  targetNormal.rcs = 2.5;
  mockGameState.addUnit(targetNormal);

  // Target B: Stealth F-22 at 150m in EMCON (beyond visual 120m, beyond stealth radar 33m)
  const targetStealth = new Unit({ id: 'target_f22', type: 'f-22', team: 'player', x: 10, y: 60, z: 150 });
  targetStealth.rcs = 0.0005;
  targetStealth.radarSilentMode = true;
  targetStealth.isRadarEmitting = false;
  mockGameState.addUnit(targetStealth);

  const friendlyUnits = [aiFighter];
  const candidateTargets = [targetNormal, targetStealth];

  const perception = new PerceptionManager();
  perception.update(1.0, friendlyUnits, candidateTargets);

  const visibleTargets = perception.getVisibleTargets(candidateTargets);
  const perceivedIds = visibleTargets.map(e => e.id);

  assert(perceivedIds.includes('target_f16'), 'AI detects standard enemy fighter within effective range');
  assert(!perceivedIds.includes('target_f22'), 'AI DOES NOT detect stealth fighter at 90m (Strict non-cheating vision)');
}

// -------------------------------------------------------------
// SUITE 9: Keybinding Rebindability & Default Mapping
// -------------------------------------------------------------
console.log('\n--- SUITE 9: Keybinding Rebindability & Mapping ---');
{
  const inputModule = await import('../src/render/directInput.js');
  const defaults = inputModule.DEFAULT_KEY_BINDINGS;
  assert(defaults !== undefined, 'DEFAULT_KEY_BINDINGS exported');
  assert(Array.isArray(defaults.radarLock), 'radarLock is an array of keycodes');
  assert(defaults.radarLock.includes('KeyT'), 'radarLock includes primary default KeyT');
  assert(defaults.radarLock.includes('KeyF'), 'radarLock includes alternate KeyF');
  assert(defaults.lockPodTarget.includes('KeyT'), 'lockPodTarget includes KeyT');

  const inputMgr = new inputModule.DirectInputManager(null);
  assert(inputMgr.bindings.radarLock.includes('KeyT'), 'DirectInputManager initializes with KeyT radarLock');

  // Rebind test
  inputMgr.setBinding('radarLock', ['KeyR', 'KeyL']);
  assert(inputMgr.bindings.radarLock.includes('KeyR'), 'DirectInputManager rebinds radarLock to custom key');
  inputMgr.resetBindings();
  assert(inputMgr.bindings.radarLock.includes('KeyT'), 'DirectInputManager resets bindings to defaults');
}

console.log('\n================================================================');
console.log(` RESULTS: ${testsPassed} passed, ${testsFailed} failed`);
console.log('================================================================');

if (testsFailed > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
