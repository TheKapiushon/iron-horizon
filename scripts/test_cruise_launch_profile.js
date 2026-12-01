/**
 * Iron Horizon - Stage 111: Ship-launched cruise missile launch profile suite
 *
 * Scope: the flight path of a land-attack cruise missile fired from a ship's deck/VLS cell
 * (Space key) or from the Tab tactical map. Nothing else is exercised.
 *
 * What it proves:
 *   1. data/weapons.json carries the per-missile launch profile (2000 m boost altitude,
 *      cruise speed, pitch-over rate, terminal dive start distance + angle).
 *   2. The real ship launch path (Unit#_updateShipShooting) hands that profile, and the
 *      ship's heading, to the real Projectile, starting from the model's deck launch cell.
 *   3. Phase 1 is a vertical climb: no horizontal drift while the booster is burning.
 *   4. Phase 2 reaches the boost altitude and cruises there on a curved route (a planned
 *      dogleg, then a bounded yaw rate onto the target bearing) - not the straight
 *      ship -> target line.
 *   5. Phase 3 dives at the data-driven angle and hits the designated point within a few
 *      metres (land structures and moving ships).
 *   6. Close targets adapt: the apex scales down and the missile never overshoots.
 *
 * Run: node scripts/test_cruise_launch_profile.js
 */

import assert from 'assert';
import weaponsConfig from '../data/weapons.json' assert { type: 'json' };
import { Unit } from '../src/core/unit.js';

const weapons = weaponsConfig.weapons || weaponsConfig;
const DT = 1 / 60;

let passCount = 0;
let failCount = 0;

function it(desc, fn) {
  try {
    fn();
    console.log(`  [PASS] ${desc}`);
    passCount++;
  } catch (err) {
    console.error(`  [FAIL] ${desc}: ${err.message}`);
    failCount++;
  }
}

const round = (v, d = 2) => Number(v.toFixed(d));
const deg = (r) => (r * 180) / Math.PI;

const CRUISE_IDS = ['ship_cruise_missile', 'tomahawk', 'ship_land_attack'];

// ---------------------------------------------------------------------------
// World stub: water around the ship, land beyond the shoreline radius
// ---------------------------------------------------------------------------
function makeWorld({ waterRadius = 400, landHeight = 40, structures = [] } = {}) {
  const world = {
    units: [],
    projectiles: [],
    impacts: [],
    wind: { x: 0, z: 0 },
    structureHits: [],
    getUnits() { return this.units; },
    getUnitById(id) { return this.units.find(u => u.id === id) || null; },
    getTerrainAt(x, z) {
      const d = Math.hypot(x, z);
      if (d <= waterRadius) return { height: 0, type: 'water' };
      return { height: landHeight, type: 'land' };
    },
    getTerrainHeight(x, z) {
      return Math.hypot(x, z) <= waterRadius ? 0 : landHeight;
    },
    getWind() { return this.wind; },
    addProjectile(p) { this.projectiles.push(p); },
    addRecentImpact(i) { this.impacts.push(i); },
    getFlares() { return []; },
    isLineOfSightBlocked() { return false; },
    baseManager: {
      structures,
      damageStructure(id, amount) {
        const s = structures.find(x => x.id === id);
        if (!s || s.isDestroyed) return { success: false };
        s.hp = Math.max(0, s.hp - amount);
        world.structureHits.push({ id, amount });
        return { success: true };
      }
    }
  };
  return world;
}

function makeShip({ heading = 0 } = {}) {
  const ship = new Unit({
    id: 'test_ship',
    type: 'ship',
    team: 'player',
    x: 0,
    z: 0,
    heading,
    loadout: [
      { slot: 1, weaponId: 'naval_battery_127mm', ammo: 20 },
      { slot: 2, weaponId: 'ship_aa_cannon_40mm', ammo: 40 },
      { slot: 3, weaponId: 'ship_ciws_phalanx', ammo: 500 },
      { slot: 4, weaponId: 'ship_cruise_missile', ammo: 8 }
    ]
  });
  // Direct-control idles the hull at the waterline; keep the firing geometry stable.
  ship.position.y = 12;
  ship.selectedWeaponIndex = 3;
  ship.selectedMissileIndex = 4;
  return ship;
}

function resetWeapon(ship) {
  const wpn = ship.weapons.find(w => w.id === 'ship_cruise_missile');
  wpn.currentAmmo = 8;
  wpn.state = 'READY';
  wpn.reloadTimer = 0;
  wpn.cycleTimer = 0;
  ship.missileCooldownTimer = 0;
  return wpn;
}

/**
 * Fires one real cruise missile from the ship's deck cell through the production launch path.
 */
function fireCruise({ ship, world, target, targetId, structureId = null }) {
  resetWeapon(ship);
  ship.designatedGroundPos = { ...target };
  ship.designatedGroundTargetId = targetId || null;
  ship.designatedStructureId = structureId;
  ship.directCommand = { secondaryFire: true };
  ship._updateShipShooting(DT, world);
  ship.directCommand = null;
  return world.projectiles[world.projectiles.length - 1] || null;
}

/**
 * Flies the projectile until it detonates and records the flight telemetry.
 */
function fly(world, proj, { liveTarget = null, maxSeconds = 200 } = {}) {
  const launch = { x: proj.position.x, y: proj.position.y, z: proj.position.z };
  const aim0 = { x: proj.targetPosition.x, z: proj.targetPosition.z };
  const ux = aim0.x - launch.x;
  const uz = aim0.z - launch.z;
  const uLen = Math.hypot(ux, uz) || 1;
  const dirX = ux / uLen;
  const dirZ = uz / uLen;

  const telemetry = {
    launch,
    peakY: launch.y,
    peakAlt: 0,
    maxLateral: 0,
    maxOvershoot: -Infinity,
    cruiseMinY: Infinity,
    cruiseMaxY: -Infinity,
    stages: [],
    verticalDrift: null,
    verticalVy: null,
    pathLength: 0,
    pathLengthPrev: { x: launch.x, y: launch.y, z: launch.z },
    lastSecond: [],
    impact: null
  };

  let steps = 0;
  let maxSteps = 60 * maxSeconds;
  while (proj.alive && steps < maxSteps) {
    if (liveTarget && liveTarget.health > 0) {
      const h = liveTarget.heading || 0;
      const spd = liveTarget.speed || 0;
      liveTarget.position.x += Math.sin(h) * spd * DT;
      liveTarget.position.z += Math.cos(h) * spd * DT;
    }

    proj.update(DT, world);

    const p = proj.position;
    telemetry.pathLength += Math.hypot(
      p.x - telemetry.pathLengthPrev.x,
      p.y - telemetry.pathLengthPrev.y,
      p.z - telemetry.pathLengthPrev.z
    );
    telemetry.pathLengthPrev = { x: p.x, y: p.y, z: p.z };
    if (telemetry.stages[telemetry.stages.length - 1] !== proj.cruiseStage) {
      telemetry.stages.push(proj.cruiseStage);
    }
    if (p.y > telemetry.peakY) telemetry.peakY = p.y;
    if (proj.cruiseStage === 'cruise') {
      telemetry.cruiseMinY = Math.min(telemetry.cruiseMinY, p.y);
      telemetry.cruiseMaxY = Math.max(telemetry.cruiseMaxY, p.y);
    }
    // Perpendicular deviation from the straight launch -> target line (path curvature proof).
    const lat = Math.abs((p.x - launch.x) * dirZ - (p.z - launch.z) * dirX);
    if (lat > telemetry.maxLateral) telemetry.maxLateral = lat;
    // Along-track distance past the target (positive = overflown the target).
    const over = (p.x - aim0.x) * dirX + (p.z - aim0.z) * dirZ;
    if (over > telemetry.maxOvershoot) telemetry.maxOvershoot = over;

    if (proj.lifetime >= 1.2 && proj.lifetime < 1.22 && telemetry.verticalDrift === null) {
      telemetry.verticalDrift = Math.hypot(p.x - launch.x, p.z - launch.z);
      telemetry.verticalVy = proj.velocity.y;
    }
    if (proj.alive) {
      telemetry.lastSecond.push({ t: proj.lifetime, y: p.y, vx: proj.velocity.x, vy: proj.velocity.y, vz: proj.velocity.z });
      if (telemetry.lastSecond.length > 40) telemetry.lastSecond.shift();
    }
    steps++;
  }

  telemetry.peakAlt = telemetry.peakY - launch.y;
  telemetry.tof = proj.lifetime;
  telemetry.alive = proj.alive;
  telemetry.impact = { ...proj.position };
  telemetry.impactedSomething = proj.hasImpacted;
  telemetry.impactUnitId = proj.impactUnitId;

  const aim = liveTarget ? liveTarget.position : proj.targetPosition;
  telemetry.missHoriz = Math.hypot(proj.position.x - aim.x, proj.position.z - aim.z);
  telemetry.miss3d = Math.hypot(proj.position.x - aim.x, proj.position.y - aim.y, proj.position.z - aim.z);
  const straight = Math.hypot(proj.position.x - launch.x, proj.position.y - launch.y, proj.position.z - launch.z) || 1;
  telemetry.pathRatio = telemetry.pathLength / straight;

  // Descent angle over the final ~0.3 s of flight.
  const tail = telemetry.lastSecond;
  if (tail.length >= 6) {
    const a = tail[0];
    const b = tail[tail.length - 1];
    const vy = b.y - a.y;
    const vh = Math.hypot(b.vx, b.vz) * (b.t - a.t);
    telemetry.terminalDiveAngle = Math.abs(deg(Math.atan2(vy, Math.max(1e-6, vh))));
  } else {
    telemetry.terminalDiveAngle = 0;
  }

  return telemetry;
}

console.log('=====================================================================');
console.log('  STAGE 111 - SHIP-LAUNCHED CRUISE MISSILE LAUNCH PROFILE SUITE      ');
console.log('=====================================================================\n');

// ---------------------------------------------------------------------------
// SUITE 1: data parameters
// ---------------------------------------------------------------------------
console.log('--- SUITE 1: per-missile launch profile in data/weapons.json ---');

it('All land-attack cruise missiles carry a launchProfile with the required parameters', () => {
  for (const id of CRUISE_IDS) {
    const spec = weapons[id];
    assert(spec, `weapons.json must define ${id}`);
    assert.strictEqual(spec.category, 'land-attack cruise missile', `${id} must stay a land-attack cruise missile`);
    const lp = spec.launchProfile;
    assert(lp, `${id} must have a launchProfile`);
    for (const key of ['boostAltitude', 'cruiseSpeed', 'pitchOverRate', 'terminalDiveDistance', 'terminalDiveAngle']) {
      assert(Number.isFinite(lp[key]), `${id}.launchProfile.${key} must be a finite number`);
    }
    assert.strictEqual(lp.boostAltitude, 2000, `${id} boost altitude must be 2000 m`);
    assert(lp.cruiseSpeed > spec.speed, `${id} cruise speed must exceed the legacy ballistic speed`);
    assert(lp.pitchOverRate > 0, `${id} pitch-over rate must be positive`);
    assert(lp.terminalDiveAngle > 0 && lp.terminalDiveAngle < 90, `${id} terminal dive angle must be 0..90 deg`);
    assert(lp.terminalDiveDistance > 0, `${id} terminal dive distance must be positive`);
  }
});

// ---------------------------------------------------------------------------
// SUITE 2: plumbing through the real ship launch path
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 2: real ship launch path (Unit#_updateShipShooting -> Projectile) ---');

const plumbing = (() => {
  const world = makeWorld({ waterRadius: 400 });
  const ship = makeShip({ heading: 0.6 });
  const target = { x: 1200, y: 40, z: 2600 };
  const structure = { id: 'struct_radar', position: { ...target }, hp: 300, maxHp: 300, isDestroyed: false, team: 'enemy' };
  world.baseManager.structures.push(structure);
  world.units.push(ship);

  const proj = fireCruise({ ship, world, target, targetId: 'struct_radar', structureId: 'struct_radar' });
  return { ship, proj };
})();

it('The ship launch path creates a cruise missile with the data-driven profile', () => {
  assert(plumbing.proj, 'A cruise missile must be launched');
  assert.strictEqual(plumbing.proj.isCruiseMissile, true, 'Projectile must be a cruise missile');
  assert(plumbing.proj.launchProfile, 'Projectile must carry a launch profile');
  assert.strictEqual(plumbing.proj.launchProfile.boostAltitude, 2000, 'Profile boost altitude must be 2000 m');
  assert.strictEqual(plumbing.proj.launchProfile.cruiseSpeed, weapons.ship_cruise_missile.launchProfile.cruiseSpeed,
    'Profile cruise speed must come from weapons.json');
  assert.strictEqual(round(plumbing.proj.launchHeading, 5), round(plumbing.ship.heading, 5),
    'Projectile must receive the ship heading for the fly-out leg');
});

it('Launch position is the model deck launch cell, not the hull centre', () => {
  const p = plumbing.proj.position;
  const d = Math.hypot(p.x - plumbing.ship.position.x, p.z - plumbing.ship.position.z);
  assert(d > 0.5 && d < 80, `Launch offset ${d.toFixed(2)} m must be a real deck cell, not the ship centre`);
  assert(p.y > plumbing.ship.position.y, 'Missile must start above the waterline deck, not inside the hull');
});

// ---------------------------------------------------------------------------
// SUITE 3: Phase 1 vertical boost
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 3: Phase 1 - vertical booster climb ---');

const vertical = (() => {
  const world = makeWorld({ waterRadius: 500 });
  const ship = makeShip({ heading: 0 });
  const target = { x: 0, y: 40, z: 3000 };
  const structure = { id: 's1', position: { ...target }, hp: 400, maxHp: 400, isDestroyed: false, team: 'enemy' };
  world.baseManager.structures.push(structure);
  world.units.push(ship);
  const proj = fireCruise({ ship, world, target, targetId: 's1', structureId: 's1' });
  return fly(world, proj);
})();

it('Missile leaves the cell straight up (no horizontal drift, vertical velocity)', () => {
  assert(vertical.verticalDrift !== null, 'Telemetry at t=0.4 s must be captured');
  assert(vertical.verticalDrift < 3.0, `Horizontal drift ${vertical.verticalDrift.toFixed(2)} m must be < 3 m`);
  assert(vertical.verticalVy > 80, `Vertical velocity ${vertical.verticalVy.toFixed(1)} m/s must show a burning booster`);
});

it('Missile climbs to the data-driven boost altitude (2000 m above the launch point)', () => {
  assert(vertical.peakAlt > 1900 && vertical.peakAlt < 2120,
    `Peak altitude ${vertical.peakAlt.toFixed(1)} m must be ~2000 m above the launch point`);
});

it('Flight visits the full phase sequence climb -> pitch_over -> cruise -> terminal_dive', () => {
  const stages = vertical.stages;
  for (const s of ['climb', 'pitch_over', 'cruise', 'terminal_dive']) {
    assert(stages.includes(s), `Phase ${s} must occur (got ${stages.join(' -> ')})`);
  }
  const order = stages.filter((s, i) => i === 0 || s !== stages[i - 1]);
  assert.deepStrictEqual(order, ['climb', 'pitch_over', 'cruise', 'terminal_dive'],
    `Phase order must be forward-only, got ${order.join(' -> ')}`);
});

// ---------------------------------------------------------------------------
// SUITE 4: Phase 2 cruise
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 4: Phase 2 - pitch-over and curved cruise ---');

it('Cruise segment holds altitude within 80 m of the boost ceiling', () => {
  const dev = Math.max(Math.abs(vertical.cruiseMaxY - vertical.peakY), Math.abs(vertical.cruiseMinY - vertical.peakY));
  assert(Number.isFinite(dev), 'Cruise altitude samples must exist');
  assert(dev < 80, `Cruise altitude deviation ${dev.toFixed(1)} m must stay < 80 m`);
});

it('Path is curved, not the straight ship -> target line', () => {
  assert(vertical.maxLateral > 120,
    `Max lateral deviation ${vertical.maxLateral.toFixed(1)} m must show a real curved route (> 120 m)`);
});

// ---------------------------------------------------------------------------
// SUITE 5: Phase 3 terminal dive + accuracy
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 5: Phase 3 - terminal dive and impact accuracy ---');

it('Terminal phase dives steeply (data angle 60 deg)', () => {
  assert(vertical.terminalDiveAngle > 40 && vertical.terminalDiveAngle < 88,
    `Terminal descent angle ${vertical.terminalDiveAngle.toFixed(1)} deg must follow the 60 deg profile`);
});

it('Missile hits the designated land structure within 3 m', () => {
  assert(vertical.impactedSomething, 'Missile must detonate');
  assert(vertical.missHoriz <= 3.0, `Horizontal miss ${vertical.missHoriz.toFixed(2)} m must be <= 3 m`);
});

// ---------------------------------------------------------------------------
// SUITE 6: 10-launch matrix
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 6: 10 launches at different distances and bearings ---');

const CASES = [
  { range: 4000, bearing: 0, heading: 0.35 },
  { range: 3500, bearing: 45, heading: 0.9 },
  { range: 3000, bearing: 90, heading: 2.4 },
  { range: 2600, bearing: 135, heading: 0.2 },
  { range: 2400, bearing: 180, heading: 2.9 },
  { range: 2000, bearing: 225, heading: 1.1 },
  { range: 1600, bearing: 270, heading: 3.0 },
  { range: 1200, bearing: 315, heading: 0.5 },
  { range: 700, bearing: 20, heading: 2.2 },
  { range: 350, bearing: 200, heading: 0.8 }
];

const MATRIX = CASES.map((c, i) => {
  const world = makeWorld({ waterRadius: Math.min(400, c.range * 0.45) });
  const ship = makeShip({ heading: c.heading });
  world.units.push(ship);
  const b = (c.bearing * Math.PI) / 180;
  const target = { x: Math.sin(b) * c.range, y: 40, z: Math.cos(b) * c.range };
  const structure = { id: `m${i}`, position: { ...target }, hp: 500, maxHp: 500, isDestroyed: false, team: 'enemy' };
  world.baseManager.structures.push(structure);

  const proj = fireCruise({ ship, world, target, targetId: structure.id, structureId: structure.id });
  if (!proj) return { ...c, launched: false };
  const tele = fly(world, proj);
  return {
    ...c,
    launched: true,
    peakAlt: tele.peakAlt,
    miss: tele.missHoriz,
    lateral: tele.maxLateral,
    pathRatio: tele.pathRatio,
    overshoot: tele.maxOvershoot,
    diveAngle: tele.terminalDiveAngle,
    tof: tele.tof,
    impacted: tele.impactedSomething,
    stages: tele.stages.join('>')
  };
});

console.log('  #  range  bearing  peakAlt  miss  path/lin  lateral  overshoot  dive  ToF   result');
for (let i = 0; i < MATRIX.length; i++) {
  const r = MATRIX[i];
  console.log(
    `  ${String(i + 1).padStart(2)} ${String(r.range).padStart(6)} ${String(r.bearing).padStart(7)} ` +
    `${r.peakAlt.toFixed(0).padStart(8)} ${r.miss.toFixed(2).padStart(6)} ${r.pathRatio.toFixed(2).padStart(6)} ${r.lateral.toFixed(0).padStart(8)} ` +
    `${r.overshoot.toFixed(0).padStart(10)} ${r.diveAngle.toFixed(0).padStart(5)} ${r.tof.toFixed(1).padStart(5)} ` +
    `${r.impacted ? 'HIT' : 'MISS'}`
  );
}
console.log(`  (distances in m, alt/miss/lateral/overshoot in m, dive in deg, ToF in s)\n`);

it('All 10 launches leave the ship and detonate', () => {
  for (const r of MATRIX) {
    assert(r.launched, `Launch at ${r.range} m / ${r.bearing} deg must fire`);
    assert(r.impacted, `Launch at ${r.range} m / ${r.bearing} deg must detonate`);
  }
});

it('All 10 launches hit within 3 m of the designated point', () => {
  for (const r of MATRIX) {
    assert(r.miss <= 3.0, `Miss at ${r.range} m / ${r.bearing} deg is ${r.miss.toFixed(2)} m (limit 3 m)`);
  }
});

it('Long-range launches (>= 2000 m) reach the 2000 m boost ceiling', () => {
  for (const r of MATRIX.filter(x => x.range >= 2000)) {
    assert(r.peakAlt > 1880 && r.peakAlt < 2120,
      `Launch at ${r.range} m peaked at ${r.peakAlt.toFixed(0)} m instead of ~2000 m`);
  }
});

it('Every launch flies a curved route and never overshoots the target', () => {
  for (const r of MATRIX) {
    assert(r.pathRatio > 1.10,
      `Launch at ${r.range} m flew ${r.pathRatio.toFixed(2)}x the straight-line distance; the route must curve`);
    if (r.range >= 1200) {
      assert(r.lateral > 120, `Launch at ${r.range} m has no lateral route curvature (${r.lateral.toFixed(0)} m)`);
    }
    assert(r.overshoot < 60, `Launch at ${r.range} m overshot the target by ${r.overshoot.toFixed(0)} m`);
  }
});

// ---------------------------------------------------------------------------
// SUITE 7: close-range adaptation
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 7: short shots adapt the vertical profile ---');

it('A 350 m shot gets a proportionally lower apex (no over-climb)', () => {
  const close = MATRIX[MATRIX.length - 1];
  assert(close.peakAlt < 500, `Close shot peaked at ${close.peakAlt.toFixed(0)} m; it must stay low`);
  assert(close.peakAlt > 100, `Close shot still needs a real booster climb, got ${close.peakAlt.toFixed(0)} m`);
});

it('A 700 m shot peaks below the full boost altitude', () => {
  const near = MATRIX[MATRIX.length - 2];
  assert(near.peakAlt < 800, `700 m shot peaked at ${near.peakAlt.toFixed(0)} m; the profile must adapt`);
});

// ---------------------------------------------------------------------------
// SUITE 8: moving sea target
// ---------------------------------------------------------------------------
console.log('\n--- SUITE 8: moving sea target ---');

const sea = (() => {
  const world = makeWorld({ waterRadius: Infinity });
  const ship = makeShip({ heading: 1.4 });
  world.units.push(ship);
  const tgt = {
    id: 'sea_tgt',
    type: 'ship',
    domain: 'sea',
    baseClass: 'ship',
    team: 'enemy',
    health: 900,
    maxHp: 900,
    heading: 1.9,
    speed: 8,
    position: { x: 300, y: 12, z: 2500 },
    takeCompartmentDamage() { return { hitZone: 'hull' }; },
    takeDamage() { return 0; }
  };
  world.units.push(tgt);

  const proj = fireCruise({ ship, world, target: { ...tgt.position }, targetId: tgt.id });
  const tele = fly(world, proj, { liveTarget: tgt });
  return { tele, moved: Math.hypot(tgt.position.x - 300, tgt.position.z - 2500) };
})();

it('The target ship really moved during the flight (live tracking is meaningful)', () => {
  assert(sea.moved > 40, `Target displacement ${sea.moved.toFixed(0)} m over the flight must be significant`);
});

it('Cruise missile hits the moving sea target within 8 m', () => {
  assert(sea.tele.impactedSomething, 'Missile must detonate on/around the target ship');
  assert(sea.tele.missHoriz <= 8.0, `Sea target miss ${sea.tele.missHoriz.toFixed(2)} m must be <= 8 m`);
  assert.strictEqual(sea.tele.impactUnitId, 'sea_tgt', 'Impact must be registered against the tracked ship');
});

// ---------------------------------------------------------------------------
console.log('\n=====================================================================');
console.log(`  RESULT: ${passCount} PASSED / ${failCount} FAILED`);
console.log('=====================================================================');
if (failCount > 0) process.exit(1);
