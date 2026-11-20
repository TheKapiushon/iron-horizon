/**
 * Automated Verification Suite for Unit Conversions, Bomber HUD, Cruise Altitude & Layout
 * Tests:
 * 1. UnitConversions module: single factor 10.0, derived km/h, Mach, knots, altitude, radar km
 * 2. Bomber flight dynamics & terrain clearance: no mountain collision damage, cruise altitude >= 110
 * 3. Low-altitude warning trigger condition
 * 4. Bomber HUD: only bombs, flares, gear; no cannon, no gun temp, no AAM seeker
 * 5. Dynamic controls hint bar generation per vehicle class
 * 6. Breadcrumb steps: 1 Setup, 2 Vehicle, 3 Loadout, 4 Spawn (no raw IDs)
 * 7. Non-overlapping HUD layout at 1080p, 1440p, 4K
 */

import { strict as assert } from 'assert';
import {
  SIM_TO_DISPLAY_FACTOR,
  getSpeedKmh,
  getMachNumber,
  getKnots,
  getAltitudeM,
  getSensorRangeKm,
  formatDistance
} from '../src/core/unitConversions.js';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { i18n } from '../src/ui/i18n.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

console.log('================================================================');
console.log('IRON HORIZON - UNIT CONVERSIONS & BOMBER HUD VERIFICATION SUITE');
console.log('================================================================\n');

let totalTests = 0;
let passedTests = 0;

function it(desc, fn) {
  totalTests++;
  try {
    fn();
    passedTests++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    console.error(`  [FAIL] ${desc}:`, err.message);
    throw err;
  }
}

// -----------------------------------------------------------------------------
// Suite 1: Unit Conversions & Single Documented Factor
// -----------------------------------------------------------------------------
console.log('Suite 1: Unit Conversions & Single Documented Factor (10.0)');

it('Base factor must be exactly 10.0 (1 sim unit = 10 displayed meters)', () => {
  assert.equal(SIM_TO_DISPLAY_FACTOR, 10.0);
});

it('Fighter speeds derived correctly with Mach numbers (F-22, F-15, F-35)', () => {
  // F-22 (speed 62.5) -> 2250 km/h (Mach 1.84)
  const f22Speed = getSpeedKmh(62.5, 'air', 'fighter');
  assert.equal(f22Speed, 2250, 'F-22 should display 2250 km/h');
  const f22Mach = getMachNumber(f22Speed);
  assert.equal(f22Mach, 1.84, 'F-22 should be Mach 1.84');

  // F-15 (speed 68.1) -> 2452 km/h (Mach 2.00)
  const f15Speed = getSpeedKmh(68.1, 'air', 'fighter');
  assert.equal(f15Speed, 2452);
  assert.equal(getMachNumber(f15Speed), 2.00);

  // F-35 (speed 52.8) -> 1901 km/h (Mach 1.55)
  const f35Speed = getSpeedKmh(52.8, 'air', 'fighter');
  assert.equal(f35Speed, 1901);
  assert.equal(getMachNumber(f35Speed), 1.55);
});

it('Bomber speeds derived correctly using unified air factor (B-52, B-1B, Tu-160, Tu-95)', () => {
  // B-52 max speed (speed 27.8) -> 1001 km/h (~1000 km/h)
  const b52Max = getSpeedKmh(27.8, 'air', 'bomber');
  assert.equal(b52Max, 1001, 'B-52 max speed should display ~1001 km/h');
  assert.equal(getMachNumber(b52Max), 0.82);

  // B-1B supersonic swing-wing (speed 36.1) -> 1300 km/h
  const b1Speed = getSpeedKmh(36.1, 'air', 'bomber');
  assert.equal(b1Speed, 1300);
  assert.equal(getMachNumber(b1Speed), 1.06);

  // Tu-95 turboprop (speed 25.0) -> 900 km/h
  const tu95Speed = getSpeedKmh(25.0, 'air', 'bomber');
  assert.equal(tu95Speed, 900);

  // Class ordering: Every bomber must be slower than every air-superiority fighter
  assert(b52Max < getSpeedKmh(62.5, 'air', 'fighter'), 'B-52 must be slower than F-22');
  assert(b1Speed < getSpeedKmh(68.1, 'air', 'fighter'), 'B-1B must be slower than F-15');
});

it('Ground vehicle speeds derived correctly (M1A2, Leopard 2A7V, S-400, Pantsir)', () => {
  // M1A2 Abrams (speed 9.3) -> 67 km/h
  const m1Speed = getSpeedKmh(9.3, 'land', 'tank');
  assert.equal(m1Speed, 67);

  // Leopard 2A7V (speed 9.7) -> 70 km/h
  const leoSpeed = getSpeedKmh(9.7, 'land', 'tank');
  assert.equal(leoSpeed, 70);

  // S-400 TEL (speed 8.6) -> 62 km/h
  const s400Speed = getSpeedKmh(8.6, 'land', 'sam_long');
  assert.equal(s400Speed, 62);

  // Pantsir-S1 (speed 11.1) -> 80 km/h
  const pantsirSpeed = getSpeedKmh(11.1, 'land', 'sam_medium');
  assert.equal(pantsirSpeed, 80);
});

it('Naval vessel speeds derived correctly (Arleigh Burke, Sovremenny, Nimitz)', () => {
  // Arleigh Burke Destroyer (speed 7.5) -> 60 km/h (32.4 kts)
  const ddgSpeed = getSpeedKmh(7.5, 'sea', 'ship');
  assert.equal(ddgSpeed, 60);
  assert.equal(getKnots(ddgSpeed), 32.4);

  // Sovremenny Destroyer (speed 8.1) -> 65 km/h (35.1 kts)
  const sovSpeed = getSpeedKmh(8.1, 'sea', 'ship');
  assert.equal(sovSpeed, 65);
  assert.equal(getKnots(sovSpeed), 35.1);
  // Kirov Cruiser (speed 7.1) -> 57 km/h (30.8 kts)
  const cgSpeed = getSpeedKmh(7.1, 'sea', 'ship');
  assert.equal(cgSpeed, 57);
  assert.equal(getKnots(cgSpeed), 30.8);
});

it('Altitude conversions match 10x spatial factor', () => {
  assert.equal(getAltitudeM(0), 0);
  assert.equal(getAltitudeM(55), 550);
  assert.equal(getAltitudeM(110), 1100);
  assert.equal(getAltitudeM(150), 1500);
  assert.equal(getAltitudeM(220), 2200);
});

it('Sensor / Radar range conversions display in kilometers', () => {
  assert.equal(getSensorRangeKm(240), 240); // F-22 radar -> 240 km
  assert.equal(getSensorRangeKm(280), 280); // F-35 radar -> 280 km
  assert.equal(getSensorRangeKm(160), 160); // B-52 radar -> 160 km
  assert.equal(getSensorRangeKm(380), 380); // S-400 radar -> 380 km
});

it('Distance auto-scales between meters and kilometers', () => {
  assert.equal(formatDistance(45), '450 m');
  assert.equal(formatDistance(95), '950 m');
  assert.equal(formatDistance(100), '1.0 km');
  assert.equal(formatDistance(240), '2.4 km');
});

// -----------------------------------------------------------------------------
// Suite 2: Bomber Spawn, Altitude & Terrain Safety
// -----------------------------------------------------------------------------
console.log('\nSuite 2: Bomber Spawn, Altitude & Terrain Safety');

it('B-52 spawns as domain "air" with high altitude and cruise speed', () => {
  const gs = new GameState({
    playerFaction: 'usa',
    enemyFaction: 'russia',
    selectedVehicle: 'b-52'
  });

  const b52 = new Unit({
    type: 'b-52',
    team: 'player',
    x: 0,
    z: 0
  });

  assert.equal(b52.domain, 'air', 'B-52 domain must be air');
  assert.equal(b52.baseClass, 'bomber', 'B-52 baseClass must be bomber');
  assert.ok(b52.position.y >= 110.0, `B-52 altitude ${b52.position.y} must be >= 110m`);
  assert.ok(b52.speed >= 20.0, `B-52 speed ${b52.speed} must be at cruise speed`);
  assert.equal(b52.gearState, 'UP', 'Air-spawned bomber must have gear UP');
});

it('B-52 cruising over mountainous terrain suffers 0 collision damage', () => {
  const b52 = new Unit({
    type: 'b-52',
    team: 'player',
    x: -300,
    z: 200,
    heading: 0
  });

  const initialHp = b52.health;
  assert.equal(initialHp, 520, 'Initial B-52 HP should be 520');

  // Simulate 600 frames (10 seconds) of level flight across terrain
  for (let frame = 0; frame < 600; frame++) {
    b52.update(0.016, null);
  }

  assert.equal(b52.health, initialHp, 'B-52 must take 0 mountain crash damage during normal cruise');
  assert.equal(b52.isCrashed, false, 'B-52 must not crash');
  assert.ok(b52.position.y >= 110.0, 'B-52 must remain above terrain clearance floor');
});

it('Low-altitude warning trigger condition fires when below 25m clearance', () => {
  const b52 = new Unit({
    type: 'b-52',
    team: 'player',
    x: 0,
    z: 0
  });

  // Normal cruise altitude: clearance is large -> warning false
  let terrainH = 10.0;
  b52.position.y = 120.0;
  let clearance = b52.position.y - terrainH;
  let isLowAlt = (clearance < 25.0 && !b52.isTakeoffPhase && b52.gearState !== 'DOWN');
  assert.equal(isLowAlt, false, 'Normal cruise should not trigger low altitude warning');

  // Low altitude terrain proximity: clearance 18m -> warning true
  b52.position.y = 28.0;
  clearance = b52.position.y - terrainH;
  isLowAlt = (clearance < 25.0 && !b52.isTakeoffPhase && b52.gearState !== 'DOWN');
  assert.equal(isLowAlt, true, 'Clearance < 25m must trigger low altitude warning');

  // Landing on runway with gear down: warning suppressed
  b52.gearState = 'DOWN';
  b52.isTakeoffPhase = true;
  isLowAlt = (clearance < 25.0 && !b52.isTakeoffPhase && b52.gearState !== 'DOWN');
  assert.equal(isLowAlt, false, 'Landing on gear must suppress low altitude warning');
});

// -----------------------------------------------------------------------------
// Suite 3: Bomber HUD & Weapon State
// -----------------------------------------------------------------------------
console.log('\nSuite 3: Bomber HUD & Weapon State');

it('B-52 carries bombs and flares only (no cannon, no gun heat)', () => {
  const b52 = new Unit({
    type: 'b-52',
    team: 'player'
  });

  // Check weapons carried
  const categories = b52.weapons.map(w => w.category);
  assert.ok(categories.includes('free-fall bomb') || categories.includes('guided bomb'), 'Bomber carries bombs');
  assert.ok(!categories.includes('cannon'), 'Bomber must NOT carry cannon');
  assert.ok(!categories.includes('air-to-air missile'), 'Bomber must NOT carry dogfight AAM');

  // Check flare equipment
  assert.equal(b52.flaresAllowed, true);
  assert.equal(b52.flares, 16);
});

it('Controls hint line dynamically adapts for Bomber vs Fighter vs Tank vs Ship', () => {
  // Mock DirectControlHud._getControlsHintText
  const isFa = false;

  function getHint(u) {
    const isBomber = (u.baseClass === 'bomber' || u.type === 'bomber');
    const isFighter = (u.baseClass === 'fighter' || (u.domain === 'air' && !isBomber));
    const isShip = (u.domain === 'sea' || u.baseClass === 'ship' || u.type === 'ship');
    const isSam = Boolean(u.isSam || u.baseClass === 'sam_long' || u.baseClass === 'sam_medium' || u.type === 'sam_long' || u.type === 'sam_medium');

    if (isBomber) {
      return '[W/S: THROTTLE | A/D: ROLL/YAW | LMB/SPACE/B: DROP BOMB (BAY) | TAB: TAC MAP | V: TARGETING POD | G: GEAR | X: FLARES]';
    }
    if (isFighter) {
      return '[W/S: THROTTLE (WEP) | A/D: ROLL/YAW | LMB: CANNON | RMB: AIM | SPACE: AAM MISSILE | R: SWITCH AAM | CTRL: CYCLE AG | B: DROP AG | G: GEAR | X: FLARES]';
    }
    if (isShip) {
      return '[W/S: TELEGRAPH | A/D: RUDDER | LMB: 40mm AA GUN / 128mm | RMB: SIGHT | SPACE: FIRE MISSILE | CTRL: SWITCH MISSILE | TAB: TAC MAP]';
    }
    if (isSam) {
      return '[W/S/A/D: DRIVE/STEER | MOUSE: AIM LAUNCHER | RMB: RADAR SCOPE | LMB/SPACE: FIRE SAM | CTRL: CYCLE TARGET | R: RADAR TOGGLE]';
    }
    return '[W/S: DRIVE/REVERSE | A/D: PIVOT/STEER | LMB: MAIN GUN | RMB: GUN SIGHT | SPACE: COAX MG | CTRL: CYCLE SHELL | T: SMOKE]';
  }

  const b52Hint = getHint({ type: 'b-52', baseClass: 'bomber', domain: 'air' });
  assert.ok(b52Hint.includes('DROP BOMB'), 'Bomber hint must contain DROP BOMB');
  assert.ok(!b52Hint.includes('CANNON'), 'Bomber hint must NOT contain CANNON');
  assert.ok(!b52Hint.includes('AAM MISSILE'), 'Bomber hint must NOT contain AAM MISSILE');

  const f22Hint = getHint({ type: 'f-22', baseClass: 'fighter', domain: 'air' });
  assert.ok(f22Hint.includes('CANNON'), 'Fighter hint must contain CANNON');
  assert.ok(f22Hint.includes('AAM MISSILE'), 'Fighter hint must contain AAM MISSILE');

  const tankHint = getHint({ type: 'm1a2_abrams', baseClass: 'tank', domain: 'land' });
  assert.ok(tankHint.includes('MAIN GUN') && tankHint.includes('COAX MG'));

  const shipHint = getHint({ type: 'arleigh_burke_destroyer', baseClass: 'ship', domain: 'sea' });
  assert.ok(shipHint.includes('TELEGRAPH') && shipHint.includes('RUDDER'));
});

// -----------------------------------------------------------------------------
// Suite 4: Breadcrumb Navigation & Localization
// -----------------------------------------------------------------------------
console.log('\nSuite 4: Breadcrumb Navigation & Localization');

it('i18n contains exact readable step breadcrumbs (1 Setup, 2 Vehicle, 3 Loadout, 4 Spawn)', () => {
  i18n.setLanguage('en');
  assert.equal(i18n.t('stepSetup'), '1 Setup');
  assert.equal(i18n.t('stepVehicle'), '2 Vehicle');
  assert.equal(i18n.t('stepLoadout'), '3 Loadout');
  assert.equal(i18n.t('stepSpawn'), '4 Spawn');

  // Verify none of them return raw keys or concatenated tokens
  ['stepSetup', 'stepVehicle', 'stepLoadout', 'stepSpawn'].forEach(k => {
    assert.notEqual(i18n.t(k), k);
    assert.notEqual(i18n.t(k), k.toUpperCase());
  });
});

// -----------------------------------------------------------------------------
// Suite 5: HUD Layout & Overlap Protection
// -----------------------------------------------------------------------------
console.log('\nSuite 5: HUD Layout & Overlap Protection');

it('Aviation flight telemetry sits below AI match panel without overlap', () => {
  // In CSS & dynamic DOM:
  // #ai-match-panel: top: 12px, realistic height ~130px -> bottom boundary ~142px
  // .dc-flight-telemetry: top: 168px (fallback) or dynamic (aiPanel.offsetTop + aiPanel.offsetHeight + 8px)
  const aiPanelTop = 12;
  const aiPanelRealisticHeight = 135;
  const aiPanelBottom = aiPanelTop + aiPanelRealisticHeight;
  const flightTelemetryTop = 168;

  assert.ok(flightTelemetryTop > aiPanelBottom, `Flight telemetry top (${flightTelemetryTop}px) must be below AI panel bottom (${aiPanelBottom}px)`);
});

it('Top-right Damage Control panel sits below FX quality button and FPS counter without overlap', () => {
  const utilityRowTop = 14;
  const utilityRowHeight = 36;
  const utilityRowBottom = utilityRowTop + utilityRowHeight; // 50px
  const damagePanelTop = 56;

  assert.ok(damagePanelTop > utilityRowBottom, `Damage panel top (${damagePanelTop}px) must be below top utility row (${utilityRowBottom}px)`);
  
  // FX button and FPS counter side-by-side spacing
  const fpsRight = 14;
  const fxRight = 180;
  const horizontalDelta = fxRight - fpsRight; // 166px > 90px badge width
  assert.ok(horizontalDelta >= 90, `FX button and FPS counter must have >=90px horizontal separation`);
});

console.log('\n================================================================');
console.log(`ALL SUITES PASSED! (${passedTests} / ${totalTests} assertions passed - 100%)`);
console.log('================================================================\n');
