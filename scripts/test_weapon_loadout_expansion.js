/**
 * Iron Horizon - Weapons & Loadout Expansion Automated Test Suite
 * ARCHITECTURE RULE: Deterministic 60Hz headless verification.
 */

import assert from 'assert';
import fs from 'fs';
import path from 'path';

import weaponsConfig from '../data/weapons.json' assert { type: 'json' };
import unitsConfig from '../data/units.json' assert { type: 'json' };
import { LoadoutManager } from '../src/core/loadoutManager.js';
import { WeaponInstance, RELOAD_STATE } from '../src/core/weapon.js';
import { Projectile } from '../src/core/projectile.js';
import { Unit } from '../src/core/unit.js';
import { createAbilitiesForUnit, ABILITY_DEFINITIONS } from '../src/core/abilities.js';

let passed = 0;
let total = 0;

function it(name, fn) {
  total++;
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log('\n--- SUITE 1: Weapons Catalog Completeness & Required Fields ---');

it('weapons.json contains all required USA weapons', () => {
  const w = weaponsConfig.weapons;
  const usaWeapons = [
    'aim_9x', 'aim_120', 'aim_7', 'gbu_12', 'gbu_31', 'gbu_39',
    'agm_88', 'agm_158', 'mk_82', 'mk_84', 'agm_65', 'agm_154',
    'tomahawk', 'harpoon', 'sm_2'
  ];
  for (const id of usaWeapons) {
    assert(w[id], `Missing USA weapon: ${id}`);
  }
});

it('weapons.json contains all required Russia weapons', () => {
  const w = weaponsConfig.weapons;
  const rusWeapons = [
    'r_73', 'r_77', 'r_27', 'kh_31', 'kh_35', 'kh_59',
    'kh_101', 'kab_500', 'fab_500', 'fab_1500', 's8_rocket',
    'kalibr', 'p800_oniks'
  ];
  for (const id of rusWeapons) {
    assert(w[id], `Missing Russia weapon: ${id}`);
  }
});

it('weapons.json contains all required Tank, SAM, and Ship weapons', () => {
  const w = weaponsConfig.weapons;
  const tankWeapons = ['tank_ammo_ap', 'tank_ammo_heat', 'tank_ammo_he', 'tank_ammo_smoke', 'tank_ammo_atgm'];
  const samWeapons = ['sam_interceptor_short', 'sam_interceptor_med', 'sam_interceptor_long'];
  const shipWeapons = ['ship_anti_ship', 'ship_land_attack', 'ship_sam', 'ship_ciws', 'ship_gun'];

  for (const id of [...tankWeapons, ...samWeapons, ...shipWeapons]) {
    assert(w[id], `Missing weapon: ${id}`);
  }
});

it('every weapon in catalog has all 14 mandatory fields', () => {
  const w = weaponsConfig.weapons;
  const required = [
    'damage', 'blastRadius', 'speed', 'range', 'fireRate',
    'magazine', 'reserve', 'reloadTime', 'guidance', 'lockTime',
    'seekerCone', 'fuse', 'mountType', 'weight'
  ];
  for (const [id, weapon] of Object.entries(w)) {
    for (const f of required) {
      assert(weapon[f] !== undefined, `Weapon ${id} is missing required field: ${f}`);
    }
    assert(weapon.damage > 0, `Weapon ${id} damage must be > 0`);
    assert(weapon.speed > 0, `Weapon ${id} speed must be > 0`);
    assert(weapon.range > 0, `Weapon ${id} range must be > 0`);
    assert(weapon.weight > 0, `Weapon ${id} weight must be > 0`);
  }
});

console.log('\n--- SUITE 2: Minimum Weapon Options per Vehicle Class ---');

it('fighters have 8+ weapon options respecting mount types', () => {
  const slots = LoadoutManager.getUnitLoadoutSlots('fighter');
  const options = new Set();
  for (const s of slots) {
    for (const wid of s.allowedWeapons || []) options.add(wid);
  }
  assert(options.size >= 8, `Fighter has only ${options.size} options, expected >= 8`);
  assert(options.size >= 15, `Expected rich fighter loadout with >= 15 options, got ${options.size}`);
});

it('bombers have 6+ weapon options respecting internal bay mount', () => {
  const slots = LoadoutManager.getUnitLoadoutSlots('bomber');
  const options = new Set();
  for (const s of slots) {
    for (const wid of s.allowedWeapons || []) options.add(wid);
  }
  assert(options.size >= 6, `Bomber has only ${options.size} options, expected >= 6`);
});

it('tanks have 4+ weapon options respecting turret mount', () => {
  const slots = LoadoutManager.getUnitLoadoutSlots('tank');
  const options = new Set();
  for (const s of slots) {
    for (const wid of s.allowedWeapons || []) options.add(wid);
  }
  assert(options.size >= 4, `Tank has only ${options.size} options, expected >= 4`);
});

it('ships have 6+ weapon options respecting VLS and turret mounts', () => {
  const slots = LoadoutManager.getUnitLoadoutSlots('ship');
  const options = new Set();
  for (const s of slots) {
    for (const wid of s.allowedWeapons || []) options.add(wid);
  }
  assert(options.size >= 6, `Ship has only ${options.size} options, expected >= 6`);
});

it('SAMs have 3+ interceptor options respecting launcher mount', () => {
  const slots = LoadoutManager.getUnitLoadoutSlots('sam_long');
  const options = new Set();
  for (const s of slots) {
    for (const wid of s.allowedWeapons || []) options.add(wid);
  }
  assert(options.size >= 3, `SAM has only ${options.size} options, expected >= 3`);
});

console.log('\n--- SUITE 3: Presets per Vehicle & Strict LoadoutManager Validation ---');

it('every vehicle in units.json has all 5 validated presets', () => {
  const units = LoadoutManager.getUnitsConfig();
  const requiredPresets = ['air_superiority', 'strike', 'sead', 'anti_ship', 'ferry'];

  for (const [id, unit] of Object.entries(units)) {
    const presets = LoadoutManager.getUnitPresets(id);
    for (const pKey of requiredPresets) {
      assert(presets[pKey], `Unit "${id}" is missing preset "${pKey}"`);
      const val = LoadoutManager.validateLoadout(id, presets[pKey].loadout);
      assert(val.valid === true, `Preset "${pKey}" on unit "${id}" failed validation: ${val.errors?.join('; ')}`);
      assert(val.totalWeight <= val.maxWeight, `Preset "${pKey}" on unit "${id}" is overweight (${val.totalWeight} > ${val.maxWeight})`);
    }
  }
});

console.log('\n--- SUITE 4: Missile Flight Quality & Mechanics ---');

it('missiles exhibit boost and coast phases with matching smoke trail density', () => {
  const p = new Projectile({
    projectileType: 'missile',
    category: 'air-to-air missile',
    boostDuration: 1.5,
    speed: 100,
    startPosition: { x: 0, y: 100, z: 0 },
    velocity: { x: 0, y: 0, z: 100 }
  });

  assert.strictEqual(p.phase, 'boost');
  assert.strictEqual(p.isBoosting, true);
  assert.strictEqual(p.getSmokeTrailState().density, 1.0);

  // Advance time past boost duration
  p.update(1.6, null);
  assert.strictEqual(p.phase, 'coast');
  assert.strictEqual(p.isBoosting, false);
  assert.strictEqual(p.getSmokeTrailState().density, 0.35);
});

it('proximity fuse detonates missile when passing near hostile unit', () => {
  let impactDetonated = false;
  const mockTarget = {
    id: 'enemy_fighter',
    team: 'team2',
    health: 100,
    takeDamage: () => {},
    position: { x: 0, y: 100, z: 5.0 }
  };
  const mockGameState = {
    getUnits: () => [mockTarget],
    addRecentImpact: () => { impactDetonated = true; }
  };

  const p = new Projectile({
    sourceUnitId: 'friendly_jet',
    team: 'team1',
    projectileType: 'missile',
    category: 'air-to-air missile',
    fuseType: 'proximity',
    proximityRadius: 6.0,
    startPosition: { x: 0, y: 100, z: 0 },
    velocity: { x: 0, y: 0, z: 100 }
  });

  // Advance tick with target 5.0m away (within 6.0m proximity radius)
  p.update(0.016, mockGameState);
  assert.strictEqual(p.alive, false, 'Missile should have detonated by proximity fuse');
  assert.strictEqual(p.hasImpacted, true, 'hasImpacted should be true');
});

it('seeker cone enforces loss of lock when target maneuvers outside gimbal limit', () => {
  const mockTarget = {
    id: 'enemy_jet',
    health: 100,
    position: { x: 100, y: 0, z: 0 } // 90 degrees to the right
  };
  const mockGameState = {
    getUnitById: (id) => (id === 'enemy_jet' ? mockTarget : null)
  };

  const p = new Projectile({
    projectileType: 'missile',
    category: 'air-to-air missile',
    guidance: 'IR',
    seekerCone: 45, // Half-angle is 22.5 degrees
    targetUnitId: 'enemy_jet',
    startPosition: { x: 0, y: 0, z: 0 },
    velocity: { x: 0, y: 0, z: 100 } // Facing +Z
  });

  p.update(0.05, mockGameState);
  assert.strictEqual(p.lossOfLock, true, 'Missile should have lost lock on high-aspect target');
  assert.strictEqual(p.guidance, 'none', 'Guidance should transition to none on loss of lock');
});

it('cruise missile follows terrain altitude and transitions into terminal dive', () => {
  const mockGameState = {
    getTerrainAt: () => ({ height: 25.0, type: 'land' }),
    getUnitById: () => null
  };

  const p = new Projectile({
    projectileType: 'missile',
    category: 'land-attack cruise missile',
    isCruiseMissile: true,
    cruiseAltitude: 12.0,
    startPosition: { x: 0, y: 5.0, z: 0 },
    targetPosition: { x: 0, y: 25.0, z: 150.0 },
    velocity: { x: 0, y: 20.0, z: 80.0 }
  });

  assert.strictEqual(p.cruiseStage, 'climb');

  // Advance climb phase to reach cruise altitude (25 + 12 = 37m)
  p.position.y = 37.0;
  p.update(0.016, mockGameState);
  assert.strictEqual(p.cruiseStage, 'cruise');

  // Move close to target coordinate (horizDist <= 32m)
  p.position.z = 130.0; // Distance = 20m <= 32m
  for (let step = 0; step < 30; step++) {
    p.update(0.016, mockGameState);
  }
  assert.strictEqual(p.cruiseStage, 'terminal_dive');
  assert(p.velocity.y < 0, 'Velocity Y should be negative for steep terminal dive');
});

console.log('\n--- SUITE 5: Abilities & Countermeasure Dynamics ---');

it('createAbilitiesForUnit correctly assigns abilities to all specific vehicle classes', () => {
  const tank = { id: 'm1a2_abrams', baseClass: 'tank', domain: 'land' };
  const fighter = { id: 'f-22', baseClass: 'fighter', domain: 'air', cruiseAltitude: 55 };
  const bomber = { id: 'b-52', baseClass: 'bomber', domain: 'air', cruiseAltitude: 120 };
  const sam = { id: 's-400', baseClass: 'sam_long', domain: 'land' };
  const ship = { id: 'arleigh_burke_destroyer', baseClass: 'ship', domain: 'sea' };

  const tankAb = createAbilitiesForUnit(tank).map(a => a.id);
  assert(tankAb.includes('tank_smoke'), 'Tank missing smoke ability');
  assert(tankAb.includes('tank_active_protection'), 'Tank missing APS ability');

  const ftrAb = createAbilitiesForUnit(fighter).map(a => a.id);
  assert(ftrAb.includes('fighter_flares_chaff'), 'Fighter missing flares/chaff');
  assert(ftrAb.includes('fighter_afterburner'), 'Fighter missing afterburner');

  const bmrAb = createAbilitiesForUnit(bomber).map(a => a.id);
  assert(bmrAb.includes('fighter_flares_chaff'), 'Bomber missing flares/chaff');
  assert(!bmrAb.includes('fighter_afterburner'), 'Bomber should not have fighter afterburner boost');

  const samAb = createAbilitiesForUnit(sam).map(a => a.id);
  assert(samAb.includes('sam_radar_toggle'), 'SAM missing radar toggle');
  assert(samAb.includes('sam_relocate'), 'SAM missing relocate');

  const shipAb = createAbilitiesForUnit(ship).map(a => a.id);
  assert(shipAb.includes('ship_decoys'), 'Ship missing decoys');
  assert(shipAb.includes('ship_ciws_auto'), 'Ship missing CIWS auto');
});

it('tank active protection (APS) intercepts incoming rocket within 10m', () => {
  const tank = {
    id: 'test_tank',
    team: 'team1',
    position: { x: 0, y: 1.0, z: 0 },
    apsActive: true
  };

  const incomingRocket = {
    alive: true,
    team: 'team2',
    projectileType: 'rocket',
    position: { x: 0, y: 1.0, z: 8.0 } // 8m <= 10m
  };

  const mockGameState = {
    getProjectiles: () => [incomingRocket],
    addRecentImpact: () => {}
  };

  ABILITY_DEFINITIONS.tank_active_protection.onTick(tank, 0.016, mockGameState);
  assert.strictEqual(incomingRocket.alive, false, 'Incoming rocket should be intercepted by APS');
});

it('smoke screens block laser and FLIR-TV line-of-sight guidance', () => {
  const mockTarget = {
    id: 'target_tank',
    health: 100,
    position: { x: 0, y: 1.0, z: 50.0 }
  };
  const mockGameState = {
    getUnitById: () => mockTarget,
    isLineOfSightBlocked: () => true // Smoke screen directly between missile and target
  };

  const p = new Projectile({
    projectileType: 'missile',
    category: 'anti-tank missile',
    guidance: 'laser',
    targetUnitId: 'target_tank',
    startPosition: { x: 0, y: 1.0, z: 0 },
    velocity: { x: 0, y: 0, z: 100 }
  });

  p.update(0.016, mockGameState);
  assert.strictEqual(p.lossOfLock, true, 'Laser guided missile should lose lock through smoke');
  assert.strictEqual(p.guidance, 'none', 'Guidance should transition to none');
});

console.log('\n--- SUITE 6: Weapon Firing and Reload Cycles ---');

it('newly added weapons discharge full magazine, auto-reload, and fire from reserve', () => {
  const testIds = ['aim_9x', 'aim_120', 'gbu_39', 'r_73', 'r_77', 'tank_ammo_ap', 'sam_interceptor_short'];
  const allWeapons = weaponsConfig.weapons;

  for (const id of testIds) {
    const spec = allWeapons[id];
    assert(spec, `Weapon spec ${id} must exist`);

    const wpn = new WeaponInstance(spec, {
      slot: 1,
      ammo: spec.magazineSize,
      reserveAmmo: spec.reserveAmmo
    });

    assert.strictEqual(wpn.state, RELOAD_STATE.READY);
    assert.strictEqual(wpn.currentAmmo, spec.magazineSize);

    // Discharge entire magazine
    for (let i = 0; i < spec.magazineSize; i++) {
      wpn.cycleTimer = 0; // Simulate cadence ticks
      const fired = wpn.discharge();
      assert.strictEqual(fired, true, `Failed to fire round ${i + 1} of ${id}`);
    }

    assert.strictEqual(wpn.currentAmmo, 0);
    assert.strictEqual(wpn.state, RELOAD_STATE.RELOADING);

    // Complete reload timer
    wpn.update(spec.reloadTime + 0.1);
    assert.strictEqual(wpn.state, RELOAD_STATE.READY, `Weapon ${id} should be READY after reload`);
    assert.strictEqual(wpn.currentAmmo, spec.magazineSize, `Weapon ${id} magazine should be replenished`);

    // Fire from newly loaded magazine
    wpn.cycleTimer = 0;
    const firedSecondMag = wpn.discharge();
    assert.strictEqual(firedSecondMag, true, `Weapon ${id} failed to fire from second magazine`);
  }
});

console.log(`\n==============================================`);
console.log(`RESULTS: ${passed} / ${total} tests passed (${Math.round((passed / total) * 100)}%)`);
console.log(`==============================================\n`);
