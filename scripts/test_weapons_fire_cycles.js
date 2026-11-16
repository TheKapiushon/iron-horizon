/**
 * Iron Horizon - Comprehensive Automated Verification Suite for Weapon Fire Cycles & Reload State Machine
 * Deterministic simulation verification at 60Hz.
 * 
 * Verifies:
 * 1. Exact bug regression: Direct Control weapons firing repeatedly (no timer freeze).
 * 2. Every weapon category fires full magazine at its fireRate, reloads, and fires again.
 * 3. Survives weapon switching mid-sequence.
 * 4. Distinct behavior for key held (continuous fire) vs key clicked (semi-auto).
 * 5. All 6 vehicle types: fighter, tank, ship, sam_long, sam_medium, bomber.
 */

import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { WeaponInstance, RELOAD_STATE, getAllWeaponsConfig } from '../src/core/weapon.js';
import unitsConfig from '../data/units.json' assert { type: 'json' };

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition, message, details = '') {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${message}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${message} ${details ? `(${details})` : ''}`);
  }
}

console.log('========================================================================');
console.log(' IRON HORIZON - WEAPON FIRE CYCLES & SUSTAINED RELOAD VERIFICATION');
console.log('========================================================================\n');

// --------------------------------------------------------------------------
// SUITE 1: REGRESSION TEST FOR DIRECT CONTROL TIMER FREEZE BUG
// --------------------------------------------------------------------------
console.log('--- SUITE 1: Regression Test: Direct Control Weapon Fire Timer Freeze ---');
{
  const gs = new GameState();
  gs.setMap('procedural_island');

  const fighter = new Unit({ id: 'reg_fighter', type: 'fighter', team: 'player', x: 0, y: 50, z: 0 });
  fighter.speed = 35;
  fighter.isDirectControlled = true;
  gs.addEntity(fighter);

  fighter.selectWeapon(0); // 20mm Vulcan cannon
  const cannon = fighter.getActiveWeapon();
  const initAmmo = cannon.currentAmmo; // 400

  // Frame 1: Discharge
  fighter.directCommand = { fire: true, primaryFire: true, aimDirection: { x: 0, y: 0, z: 1 } };
  fighter.update(0.016, gs);

  assert(cannon.currentAmmo === initAmmo - 1, 'Frame 1: First bullet discharged (400 -> 399)');
  assert(cannon.cycleTimer > 0, `Frame 1: cycleTimer set to ${cannon.cycleTimer.toFixed(3)}s`);

  // Simulate next 10 frames with trigger held: cycleTimer MUST decrement and trigger second shot
  let shotCount = 1;
  for (let f = 2; f <= 15; f++) {
    const ammoBefore = cannon.currentAmmo;
    fighter.directCommand = { fire: true, primaryFire: true, aimDirection: { x: 0, y: 0, z: 1 } };
    fighter.update(0.016, gs);
    if (cannon.currentAmmo < ammoBefore) {
      shotCount++;
    }
  }

  assert(shotCount >= 2, `Direct control weapon fires repeatedly under sustained fire (Fired ${shotCount} shots in 15 frames)`);
  assert(cannon.currentAmmo <= initAmmo - 2, `Cannon ammo decrements continuously (Current: ${cannon.currentAmmo} / ${initAmmo})`);
}

// --------------------------------------------------------------------------
// SUITE 2: EVERY WEAPON CATEGORY (FULL MAGAZINE -> RELOAD -> FIRE AGAIN)
// --------------------------------------------------------------------------
console.log('\n--- SUITE 2: Category Full Magazine Discharge, Reload & Secondary Cycle ---');

const categoriesToTest = [
  { category: 'cannon', weaponId: 'spaag_cannon_30mm', testMag: 5, testRes: 10, fireRate: 10, reloadTime: 1.0 },
  { category: 'MG', weaponId: 'tank_coax_mg', testMag: 10, testRes: 20, fireRate: 12.5, reloadTime: 1.2 },
  { category: 'air-to-air missile', weaponId: 'aam_short_heat', testMag: 2, testRes: 2, fireRate: 2.0, reloadTime: 1.5 },
  { category: 'SAM', weaponId: 'sam_missile_short', testMag: 2, testRes: 2, fireRate: 1.0, reloadTime: 1.5 },
  { category: 'anti-ship missile', weaponId: 'ship_heavy_asm', testMag: 2, testRes: 2, fireRate: 1.0, reloadTime: 2.0 },
  { category: 'land-attack cruise missile', weaponId: 'ship_cruise_missile', testMag: 2, testRes: 2, fireRate: 1.0, reloadTime: 2.0 },
  { category: 'guided bomb', weaponId: 'bomb_guided_gbu', testMag: 2, testRes: 2, fireRate: 1.0, reloadTime: 1.5 },
  { category: 'free-fall bomb', weaponId: 'bomb_500lb', testMag: 2, testRes: 2, fireRate: 1.0, reloadTime: 1.5 },
  { category: 'rocket', weaponId: 'rocket_pod_unguided', testMag: 4, testRes: 4, fireRate: 4.0, reloadTime: 1.0 },
  { category: 'CIWS', weaponId: 'ship_ciws_phalanx', testMag: 15, testRes: 30, fireRate: 25.0, reloadTime: 1.0 }
];

const allWeaponsCatalog = getAllWeaponsConfig();

for (const item of categoriesToTest) {
  const baseSpec = allWeaponsCatalog[item.weaponId];
  assert(Boolean(baseSpec), `Catalog contains weapon [${item.weaponId}] for category [${item.category}]`);

  const spec = {
    ...baseSpec,
    magazineSize: item.testMag,
    reserveAmmo: item.testRes,
    fireRate: item.fireRate,
    reloadTime: item.reloadTime
  };

  const w = new WeaponInstance(spec, { slot: 1, ammo: item.testMag, reserveAmmo: item.testRes });
  const cycleTime = 1.0 / item.fireRate;

  // Step 1: Discharge full magazine round by round at exact fireRate
  let firedInMag = 0;
  for (let r = 0; r < item.testMag; r++) {
    assert(w.isReady(), `[${item.category}] Ready for round ${r + 1}/${item.testMag}`);
    const ok = w.discharge();
    assert(ok, `[${item.category}] Round ${r + 1} discharged successfully`);
    firedInMag++;

    if (r < item.testMag - 1) {
      assert(w.state === RELOAD_STATE.FIRING, `[${item.category}] Enters FIRING during cycleTimer`);
      assert(!w.isReady(), `[${item.category}] Blocked during cycleTimer`);
      // Advance cycle time
      w.update(cycleTime + 0.005);
      assert(w.state === RELOAD_STATE.READY, `[${item.category}] Returns to READY after cycleTimer expires`);
    }
  }

  assert(w.currentAmmo === 0, `[${item.category}] Magazine fully exhausted (0 rounds remaining)`);
  assert(w.state === RELOAD_STATE.RELOADING, `[${item.category}] Automatically entered RELOADING state`);
  assert(w.reloadTimer > 0, `[${item.category}] Reload timer active (${w.reloadTimer.toFixed(2)}s)`);

  // Step 2: Advance half reload time -> still reloading
  w.update(item.reloadTime * 0.5);
  assert(w.state === RELOAD_STATE.RELOADING && !w.isReady(), `[${item.category}] Discharge blocked mid-reload`);

  // Step 3: Complete reload
  w.update(item.reloadTime * 0.5 + 0.05);
  assert(w.state === RELOAD_STATE.READY && w.isReady(), `[${item.category}] Reload complete, weapon returns to READY`);
  assert(w.currentAmmo === item.testMag, `[${item.category}] Magazine replenished to full capacity (${item.testMag})`);
  assert(w.reserveAmmo === item.testRes - item.testMag, `[${item.category}] Reserve ammo decremented (${w.reserveAmmo}/${item.testRes})`);

  // Step 4: Fire from second magazine
  const ok2 = w.discharge();
  assert(ok2 && w.currentAmmo === item.testMag - 1, `[${item.category}] Successfully discharges first round from 2nd magazine`);
}

// --------------------------------------------------------------------------
// SUITE 3: WEAPON SWITCHING MID-SEQUENCE
// --------------------------------------------------------------------------
console.log('\n--- SUITE 3: Mid-Sequence Weapon Switching Invariance ---');
{
  const gs = new GameState();
  gs.setMap('procedural_island');

  const unit = new Unit({ id: 'sw_jet', type: 'fighter', team: 'player', x: 0, y: 50, z: 0 });
  unit.speed = 30;
  unit.isDirectControlled = true;
  gs.addEntity(unit);

  // 1. Fire Weapon 0 (Vulcan Cannon)
  unit.selectWeapon(0);
  const wpn0 = unit.getActiveWeapon();
  const initW0 = wpn0.currentAmmo; // 400

  for (let f = 0; f < 30; f++) {
    unit.directCommand = { fire: true, primaryFire: true, aimDirection: { x: 0, y: 0, z: 1 } };
    unit.update(0.016, gs);
  }
  const midW0 = wpn0.currentAmmo;
  assert(midW0 < initW0, `Weapon 0 expended rounds (Initial: ${initW0} -> Current: ${midW0})`);

  // 2. Switch to Weapon 3 (Hydra 70 Rocket Pod) mid-sequence
  unit.selectWeapon(3);
  const wpn3 = unit.getActiveWeapon();
  assert(wpn3.id === 'rocket_pod_unguided', 'Switched to Rocket Pod slot');
  const initW3 = wpn3.currentAmmo; // 16

  for (let f = 0; f < 30; f++) {
    unit.directCommand = { fire: true, secondaryFire: true, dropAirToGround: true, aimDirection: { x: 0, y: 0, z: 1 } };
    unit.update(0.016, gs);
  }
  const midW3 = wpn3.currentAmmo;
  assert(midW3 < initW3, `Weapon 3 expended rockets mid-sequence (Initial: ${initW3} -> Current: ${midW3})`);

  // 3. Switch BACK to Weapon 0
  unit.selectWeapon(0);
  assert(unit.getActiveWeapon() === wpn0, 'Switched back to Weapon 0');
  assert(wpn0.currentAmmo === midW0, `Weapon 0 preserved exact ammo count across weapon switch (${wpn0.currentAmmo})`);

  // 4. Resume firing Weapon 0 immediately
  const ammoBeforeResume = wpn0.currentAmmo;
  for (let f = 0; f < 30; f++) {
    unit.directCommand = { fire: true, primaryFire: true, aimDirection: { x: 0, y: 0, z: 1 } };
    unit.update(0.016, gs);
  }
  assert(wpn0.currentAmmo < ammoBeforeResume, `Weapon 0 seamlessly resumes sustained fire after switch (Current: ${wpn0.currentAmmo})`);

  // 5. Verify Weapon 3 also preserved its state
  assert(wpn3.currentAmmo === midW3, `Unselected Weapon 3 preserved exact ammo count in background (${wpn3.currentAmmo})`);
}

// --------------------------------------------------------------------------
// SUITE 4: KEY CLICKED (SEMI-AUTO) VS KEY HELD (FULL AUTO)
// --------------------------------------------------------------------------
console.log('\n--- SUITE 4: Key Clicked (Semi-Auto) vs Key Held (Full Auto) ---');
{
  const gs = new GameState();
  gs.setMap('procedural_island');

  const tank = new Unit({ id: 'ctrl_tank', type: 'tank', team: 'player', x: 0, y: 5, z: 0 });
  tank.isDirectControlled = true;
  gs.addEntity(tank);

  // Weapon 3: 7.62mm Coaxial MG (250 rounds, rate=12.5)
  tank.selectWeapon(3);
  const mg = tank.getActiveWeapon();
  const initMg = mg.currentAmmo;

  // TEST A: Key Clicked (Single Tap for 1 frame)
  tank.directCommand = { fire: true, secondaryFire: true };
  tank.update(0.016, gs);
  assert(mg.currentAmmo === initMg - 1, 'Key Click: Exactly 1 round discharged on initial keydown frame');

  // Next 30 frames: Key released (idle)
  for (let f = 0; f < 30; f++) {
    tank.directCommand = { fire: false, secondaryFire: false };
    tank.update(0.016, gs);
  }
  assert(mg.currentAmmo === initMg - 1, 'Key Released: Zero additional rounds discharged during 30 frames idle');

  // Second Click (1 frame)
  tank.directCommand = { fire: true, secondaryFire: true };
  tank.update(0.016, gs);
  assert(mg.currentAmmo === initMg - 2, 'Second Click: Exactly 1 additional round discharged on second tap');

  // TEST B: Key Held (Continuous fire for 60 frames = 1.0 second)
  const ammoBeforeHold = mg.currentAmmo;
  for (let f = 0; f < 60; f++) {
    tank.directCommand = { fire: true, secondaryFire: true };
    tank.update(0.016, gs);
  }
  const firedDuringHold = ammoBeforeHold - mg.currentAmmo;
  // 12.5 rounds/sec => in 1.0s should fire ~12 to 13 rounds
  assert(firedDuringHold >= 11 && firedDuringHold <= 14, `Key Held: Automatic fire discharges at sustained rate (${firedDuringHold} rounds in 1.0s @ 12.5 rps)`);
}

// --------------------------------------------------------------------------
// SUITE 5: VEHICLE TYPE MATRIX LOGS & SUSTAINED FIRING TESTS
// --------------------------------------------------------------------------
console.log('\n--- SUITE 5: Vehicle Matrix Sustained Firing Verification ---');

const vehicleSpecs = [
  { type: 'fighter', testDuration: 180, altitude: 50, speed: 32, fireKey: 'primaryFire', wIdx: 0, minExpectedFires: 25 },
  { type: 'tank', testDuration: 180, altitude: 5, speed: 0, fireKey: 'primaryFire', wIdx: 0, minExpectedFires: 1 },
  { type: 'tank', testDuration: 180, altitude: 5, speed: 0, fireKey: 'secondaryFire', wIdx: 3, minExpectedFires: 30 },
  { type: 'ship', testDuration: 180, altitude: 0, speed: 0, fireKey: 'primaryFire', wIdx: 3, minExpectedFires: 15 },
  { type: 'bomber', testDuration: 180, altitude: 80, speed: 28, fireKey: 'dropAirToGround', wIdx: 0, minExpectedFires: 2 },
  { type: 'sam_long', testDuration: 300, altitude: 15, speed: 0, fireKey: 'primaryFire', wIdx: 0, minExpectedFires: 1, needsAerialTarget: true },
  { type: 'sam_medium', testDuration: 300, altitude: 15, speed: 0, fireKey: 'primaryFire', wIdx: 0, minExpectedFires: 1, needsAerialTarget: true }
];

for (const v of vehicleSpecs) {
  const gs = new GameState();
  gs.setMap('procedural_island');

  const unit = new Unit({ id: `mtx_${v.type}_${v.wIdx}`, type: v.type, team: 'player', x: 0, y: v.altitude, z: 0 });
  unit.speed = v.speed;
  unit.isDirectControlled = true;
  gs.addEntity(unit);

  let enemy = null;
  if (v.needsAerialTarget) {
    enemy = new Unit({ id: `tgt_air_${v.type}`, type: 'fighter', team: 'enemy', x: 0, y: 60, z: 80 });
    enemy.speed = 20;
    gs.addEntity(enemy);
  }

  unit.selectWeapon(v.wIdx);
  const activeW = unit.getActiveWeapon();
  const initAmmo = activeW.currentAmmo;
  const initRes = activeW.reserveAmmo;
  const projsBefore = gs.getProjectiles().length;

  for (let f = 0; f < v.testDuration; f++) {
    const cmd = {
      fire: true,
      aimDirection: v.needsAerialTarget ? { x: 0, y: 0.5, z: 0.8 } : { x: 0, y: 0, z: 1 }
    };
    cmd[v.fireKey] = true;
    unit.directCommand = cmd;
    unit.update(0.016, gs);
  }

  const projsAfter = gs.getProjectiles().length;
  const totalProjectiles = projsAfter - projsBefore;
  const ammoConsumed = (initAmmo + initRes) - (activeW.currentAmmo + activeW.reserveAmmo);

  console.log(`  [Vehicle: ${v.type.toUpperCase()}] Weapon: ${activeW.displayName} (${activeW.id})`);
  console.log(`    Initial Ammo: ${initAmmo} (Res: ${initRes}) | Final Ammo: ${activeW.currentAmmo} (Res: ${activeW.reserveAmmo})`);
  console.log(`    Projectiles Spawned: ${totalProjectiles} | Total Rounds Expended: ${ammoConsumed} | State: ${activeW.state}`);

  assert(totalProjectiles >= v.minExpectedFires || ammoConsumed >= v.minExpectedFires,
    `[${v.type.toUpperCase()}] Fired sustained sequence (Expected >= ${v.minExpectedFires}, Actual: ${Math.max(totalProjectiles, ammoConsumed)})`);
}

console.log('\n========================================================================');
console.log(` RESULTS: ${passedTests} / ${totalTests} assertions passed (${((passedTests / totalTests) * 100).toFixed(1)}%)`);
console.log('========================================================================\n');

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
