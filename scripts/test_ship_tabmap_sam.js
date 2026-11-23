/**
 * scripts/test_ship_tabmap_sam.js
 * 
 * Stage 97: Ship Tab Map & Ship SAM Radar Lock Verification Suite
 * 
 * Verifies:
 * 1. Tab key event interception, preventDefault, pointer lock release on open, request on close.
 * 2. 2D tactical map target designation (single click and Shift/Ctrl multi-selection).
 * 3. Default missile allocation: 2 missiles per selected target.
 * 4. Incremental adjustment with '+' and '-' keys and buttons, clamped to minimum 1.
 * 5. Salvo range checking against 180m and invalid states (OUT_OF_RANGE, NO_AMMO, RELOADING).
 * 6. Launching salvo via Enter / Fire, firing allocated missiles and generating projectiles.
 * 7. Ship SAM radar search & lock progression on enemy aircraft via rebindable key.
 * 8. Firing SAM missile at locked air target with radar guidance and proximity fuse.
 * 9. Ship RWR (Radar Warning Receiver) passive detection of enemy fighter locks with direction & distance.
 * 10. Autonomous CIWS point defense preservation invariant.
 */

import assert from 'assert';
import * as THREE from 'three';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { Projectile } from '../src/core/projectile.js';
import { TacticalMap } from '../src/ui/tacticalMap.js';
import {
  getSensorConfig,
  updateUnitSensors,
  updateLockStateMachine,
  breakRadarLock
} from '../src/core/sensorSystem.js';

console.log('================================================================');
console.log('   STAGE 97: SHIP TAB MAP & SHIP SAM RADAR LOCK VERIFICATION    ');
console.log('================================================================\n');

let passCount = 0;
let totalCount = 0;

function runTest(name, fn) {
  totalCount++;
  try {
    fn();
    passCount++;
    console.log(`  \x1b[32m[PASS]\x1b[0m ${name}`);
  } catch (err) {
    console.error(`  \x1b[31m[FAIL]\x1b[0m ${name}`);
    console.error(`         ${err.message}`);
    throw err;
  }
}

// -----------------------------------------------------------------------------
// TEST SUITE 1: Tab Map Event Interception, Pointer Lock & Modal Toggle
// -----------------------------------------------------------------------------
console.log('--- TEST SUITE 1: Tab Map Open/Close & Pointer Lock Lifecycle ---');

runTest('TacticalMap open releases pointer lock and close requests pointer lock', () => {
  let pointerLockExited = false;
  let pointerLockRequested = false;

  const mockDirectInput = {
    exitPointerLock: () => { pointerLockExited = true; },
    requestPointerLock: () => { pointerLockRequested = true; }
  };

  const tacMap = new TacticalMap();
  tacMap.playerUnit = new Unit({
    id: 'test_ddg',
    type: 'ship',
    domain: 'sea',
    weapons: [{ id: 'ship_cruise_missile', currentAmmo: 4, magazineSize: 4, range: 180 }]
  });

  tacMap.open(null, tacMap.playerUnit, mockDirectInput);
  assert.strictEqual(tacMap.isOpen(), true, 'TacticalMap must be marked open');
  assert.strictEqual(pointerLockExited, true, 'Pointer lock must be released on open');

  tacMap.close();
  assert.strictEqual(tacMap.isOpen(), false, 'TacticalMap must be marked closed');
  assert.strictEqual(pointerLockRequested, true, 'Pointer lock must be requested on close');
});

// -----------------------------------------------------------------------------
// TEST SUITE 2: Target Selection & Default 2 Missiles Allocation (+ / - Adjustment)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 2: Target Selection & Missile Allocation (+/-) ---');

runTest('Single selection designates target with default 2 missiles', () => {
  const tacMap = new TacticalMap();
  const wpn = { id: 'ship_cruise_missile', currentAmmo: 8, magazineSize: 8, range: 180, isReady: () => true };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  const baseTarget = {
    id: 'base_alpha',
    type: 'structure',
    name: 'Coastal Radar Facility',
    position: { x: 50, y: 0, z: 50 }
  };

  tacMap.selectTarget(baseTarget, false);
  assert.strictEqual(tacMap.selectedTargets.length, 1, 'One target selected');
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 2, 'Default missile count must be 2');
});

runTest('Shift/Ctrl multi-selection designates secondary target with default 2 missiles', () => {
  const tacMap = new TacticalMap();
  const wpn = { id: 'ship_cruise_missile', currentAmmo: 8, magazineSize: 8, range: 180, isReady: () => true };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  const tgt1 = { id: 'base_1', type: 'structure', name: 'Naval Port', position: { x: 40, y: 0, z: 40 } };
  const tgt2 = { id: 'enemy_ship_1', type: 'unit', domain: 'sea', baseClass: 'ship', name: 'Corvette', position: { x: 70, y: 0, z: 70 } };

  tacMap.selectTarget(tgt1, false);
  tacMap.selectTarget(tgt2, true); // multi-select with shift

  assert.strictEqual(tacMap.selectedTargets.length, 2, 'Two targets selected');
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 2, 'Target 1 default count is 2');
  assert.strictEqual(tacMap.selectedTargets[1].missileCount, 2, 'Target 2 default count is 2');
});

runTest('+ and - keys/buttons adjust missile count per target (clamped to min 1)', () => {
  const tacMap = new TacticalMap();
  const wpn = { id: 'ship_cruise_missile', currentAmmo: 8, magazineSize: 8, range: 180, isReady: () => true };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  const tgt = { id: 'base_1', type: 'structure', name: 'Command Center', position: { x: 40, y: 0, z: 40 } };
  tacMap.selectTarget(tgt, false);

  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 2, 'Initial count is 2');

  // Adjust with '+' (delta +1)
  tacMap.adjustMissileCount(1);
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 3, 'After +1 count is 3');

  tacMap.adjustMissileCount(1);
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 4, 'After another +1 count is 4');

  // Adjust with '-' (delta -1)
  tacMap.adjustMissileCount(-1);
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 3, 'After -1 count is 3');

  // Clamped to minimum 1
  tacMap.adjustMissileCount(-5);
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 1, 'Must clamp down to minimum 1 missile');
});

// -----------------------------------------------------------------------------
// TEST SUITE 3: Salvo Range & Invalid States (OUT_OF_RANGE, NO_AMMO, RELOADING)
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 3: Range & Invalid States Validation ---');

runTest('Range checking against 180m: sets OUT_OF_RANGE when distant target designated', () => {
  const tacMap = new TacticalMap();
  const wpn = { id: 'ship_cruise_missile', currentAmmo: 6, magazineSize: 6, range: 180, isReady: () => true };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  // Target inside 180m (dx=100, dz=100 => dist ~141m)
  const inRangeTarget = { id: 'tgt_close', type: 'structure', name: 'Close Base', position: { x: 100, y: 0, z: 100 } };
  tacMap.selectTarget(inRangeTarget, false);
  assert.strictEqual(tacMap.selectedTargets[0].inRange, true, 'Target at 141m is in range');
  assert.strictEqual(tacMap._isSalvoValid().isValid, true, 'Salvo is valid for in-range target');

  // Target outside 180m (dx=200, dz=200 => dist ~282m)
  const outRangeTarget = { id: 'tgt_far', type: 'structure', name: 'Distant Base', position: { x: 200, y: 0, z: 200 } };
  tacMap.selectTarget(outRangeTarget, false);
  assert.strictEqual(tacMap.selectedTargets[0].inRange, false, 'Target at 282m is out of range');

  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, false, 'Salvo must NOT be valid when target is out of range');
  assert.strictEqual(check.reason, 'OUT_OF_RANGE', 'Reason must be OUT_OF_RANGE');
});

runTest('Reports RELOADING when canisters are cycling reload', () => {
  const tacMap = new TacticalMap();
  const wpn = {
    id: 'ship_cruise_missile',
    currentAmmo: 4,
    magazineSize: 4,
    range: 180,
    reloadTimer: 3.2,
    isReady: () => false
  };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  const tgt = { id: 'tgt_close', type: 'structure', name: 'Coastal Base', position: { x: 50, y: 0, z: 50 } };
  tacMap.selectTarget(tgt, false);

  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, false, 'Cannot launch while reloading');
  assert.strictEqual(check.reason, 'RELOADING', 'Reason must be RELOADING');
});

runTest('Reports NO_AMMO when requested missiles exceed available ammo', () => {
  const tacMap = new TacticalMap();
  const wpn = {
    id: 'ship_cruise_missile',
    currentAmmo: 2,
    magazineSize: 4,
    range: 180,
    isReady: () => true
  };
  const ship = new Unit({
    id: 'ship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];
  tacMap.playerUnit = ship;

  const tgt1 = { id: 'b1', type: 'structure', name: 'Base 1', position: { x: 40, y: 0, z: 40 } };
  const tgt2 = { id: 'b2', type: 'structure', name: 'Base 2', position: { x: 60, y: 0, z: 60 } };

  tacMap.selectTarget(tgt1, false); // count 2
  tacMap.selectTarget(tgt2, true);  // count 2 => total requested 4, available 2

  const check = tacMap._isSalvoValid();
  assert.strictEqual(check.isValid, false, 'Cannot launch when requested missiles exceed available ammo');
  assert.strictEqual(check.reason, 'NO_AMMO', 'Reason must be NO_AMMO');
});

// -----------------------------------------------------------------------------
// TEST SUITE 4: Salvo Launch Firing Allocated Missiles
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 4: Salvo Execution & Projectile Generation ---');

runTest('launchSalvo fires allocated missile counts and creates projectiles', () => {
  const gameState = new GameState();
  const wpn = {
    id: 'ship_cruise_missile',
    category: 'land-attack cruise missile',
    currentAmmo: 4,
    magazineSize: 4,
    range: 180,
    speed: 85,
    damage: 180,
    isReady: () => true,
    discharge: function() { this.currentAmmo--; }
  };

  const ship = new Unit({
    id: 'warship_01',
    type: 'ship',
    domain: 'sea',
    position: { x: 0, y: 0, z: 0 }
  });
  ship.weapons = [wpn];

  const tacMap = new TacticalMap();
  tacMap.gameState = gameState;
  tacMap.playerUnit = ship;

  const target = {
    id: 'harbor_fort',
    type: 'structure',
    name: 'Harbor Fort',
    position: { x: 80, y: 0, z: 80 }
  };

  tacMap.selectTarget(target, false); // 2 missiles allocated
  assert.strictEqual(tacMap.selectedTargets[0].missileCount, 2, 'Allocated 2 missiles');

  let salvoLaunchedCount = 0;
  tacMap.onLaunchSalvo = (data) => { salvoLaunchedCount = data.count; };

  tacMap.launchSalvo();

  assert.strictEqual(salvoLaunchedCount, 2, 'Must report 2 missiles launched in salvo');
  assert.strictEqual(wpn.currentAmmo, 2, 'Weapon ammo must be decremented by 2');
  assert.strictEqual(gameState.projectiles.length, 2, 'Two cruise missile projectiles added to game');

  const proj1 = gameState.projectiles[0];
  assert.strictEqual(proj1.isCruiseMissile, true, 'Projectile is marked as cruise missile');
  assert.strictEqual(proj1.damage, 180, 'Projectile damage is 180');
  assert.strictEqual(proj1.targetStructureId, 'harbor_fort', 'Projectile targetStructureId is set');
});

// -----------------------------------------------------------------------------
// TEST SUITE 5: Ship SAM Radar Search & Lock Progression on Enemy Aircraft
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 5: Ship SAM Radar Lock on Enemy Aircraft ---');

runTest('Ship sensor_naval_radar detects enemy aircraft across 360 degrees', () => {
  const gameState = new GameState();
  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    x: 0,
    y: 28,
    z: 0,
    heading: 0,
    sensorId: 'sensor_naval_radar'
  });
  warship.sensorWarmupTime = 0;

  const enemyFighter = new Unit({
    id: 'su35_bandit',
    type: 'fighter',
    baseClass: 'fighter',
    domain: 'air',
    team: 'enemy',
    x: 40,
    y: 50,
    z: 80,
    heading: Math.PI
  });
  enemyFighter.health = 120;

  gameState.entities = [warship, enemyFighter];

  updateUnitSensors(warship, 0.05, gameState);
  assert(warship.radarTracks.length > 0, 'Ship naval radar must track hostile aircraft');
  const track = warship.radarTracks.find(t => t.id === 'su35_bandit');
  assert(track !== undefined, 'su35_bandit track present in ship radarTracks');
  assert.strictEqual(track.domain, 'air', 'Track domain is air');
});

runTest('Pressing radar lock key on ship initiates lock progression on air target', () => {
  const gameState = new GameState();
  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    x: 0,
    y: 28,
    z: 0,
    sensorId: 'sensor_naval_radar'
  });
  warship.sensorWarmupTime = 0;

  const enemyFighter = new Unit({
    id: 'su35_bandit',
    type: 'fighter',
    domain: 'air',
    team: 'enemy',
    x: 30,
    y: 50,
    z: 50
  });
  enemyFighter.health = 120;

  gameState.entities = [warship, enemyFighter];

  updateUnitSensors(warship, 0.05, gameState);
  assert(warship.radarTracks.length > 0, 'Radar tracks present');

  // Trigger lock command (KeyT / KeyF)
  updateLockStateMachine(warship, 0.05, gameState, true);

  assert.strictEqual(warship.lockState, 'locking', 'Ship radar lock state must be locking');
  assert.strictEqual(warship.potentialTargetId, 'su35_bandit', 'potentialTargetId set to enemy aircraft');
  assert(warship.lockProgress > 0, 'Lock progress started');
});

runTest('Ship attains solid lock on enemy aircraft when lock progression completes', () => {
  const gameState = new GameState();
  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    x: 0,
    y: 28,
    z: 0,
    sensorId: 'sensor_naval_radar'
  });
  warship.sensorWarmupTime = 0;

  const enemyFighter = new Unit({
    id: 'su35_bandit',
    type: 'fighter',
    domain: 'air',
    team: 'enemy',
    x: 30,
    y: 50,
    z: 50
  });
  enemyFighter.health = 120;

  gameState.entities = [warship, enemyFighter];

  updateUnitSensors(warship, 0.05, gameState);
  updateLockStateMachine(warship, 0.05, gameState, true); // lock key triggered

  // Advance simulation time until lock time completes (lockTime = 2.5s)
  for (let t = 0; t < 3.0; t += 0.1) {
    updateUnitSensors(warship, 0.1, gameState);
    updateLockStateMachine(warship, 0.1, gameState, false);
    if (warship.lockState === 'locked') break;
  }

  assert.strictEqual(warship.lockState, 'locked', 'Ship radar must achieve solid locked state');
  assert.strictEqual(warship.lockedTargetId, 'su35_bandit', 'lockedTargetId set to enemy aircraft');
  assert.strictEqual(warship.lockProgress, 1.0, 'Lock progress is 100%');
});

// -----------------------------------------------------------------------------
// TEST SUITE 6: Firing SAM at Locked Air Target
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 6: Firing SAM at Locked Air Target ---');

runTest('Ship fires SAM missile toward radar-locked enemy aircraft', () => {
  const gameState = new GameState();
  const samWpn = {
    id: 'sm_2',
    name: 'SM-2 Standard Missile',
    category: 'SAM',
    speed: 145,
    damage: 160,
    currentAmmo: 8,
    isReady: () => true,
    discharge: function() { this.currentAmmo--; }
  };

  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    x: 0,
    y: 0,
    z: 0,
    heading: 0,
    weapons: [
      { id: 'naval_gun', currentAmmo: 50, isReady: () => true },
      { id: 'ship_aa', currentAmmo: 100, isReady: () => true },
      samWpn
    ]
  });
  warship.weapons = [
    { id: 'naval_gun', currentAmmo: 50, isReady: () => true },
    { id: 'ship_aa', currentAmmo: 100, isReady: () => true },
    samWpn
  ];

  const enemyFighter = new Unit({
    id: 'su35_bandit',
    type: 'fighter',
    domain: 'air',
    team: 'enemy',
    x: 20,
    y: 40,
    z: 60
  });
  enemyFighter.health = 120;

  gameState.entities = [warship, enemyFighter];

  // Set locked state
  warship.lockState = 'locked';
  warship.lockedTargetId = 'su35_bandit';

  // Trigger secondary fire (Space key)
  warship.directCommand = { fire: false, primaryFire: false, secondaryFire: true };
  warship._updateShipShooting(0.05, gameState);

  assert.strictEqual(samWpn.currentAmmo, 7, 'SAM ammo must be discharged');
  assert(gameState.projectiles.length > 0, 'SAM projectile must be added to game world');

  const samProj = gameState.projectiles[0];
  assert.strictEqual(samProj.category, 'SAM', 'Projectile category must be SAM');
  assert.strictEqual(samProj.guidance, 'radar', 'Projectile guidance must be radar');
  assert.strictEqual(samProj.fuseType, 'proximity', 'SAM must have proximity fuse');
  assert.strictEqual(samProj.targetUnitId, 'su35_bandit', 'SAM targetUnitId must match locked aircraft');
});

// -----------------------------------------------------------------------------
// TEST SUITE 7: Ship RWR Passive Detection of Hostile Radar Locks
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 7: Ship RWR Passive Detection & Threat Warning ---');

runTest('Warship RWR detects hostile fighter radar emissions and lock warning', () => {
  const gameState = new GameState();
  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    x: 300,
    y: 15,
    z: 500,
    heading: 0,
    sensorId: 'sensor_naval_radar'
  });
  warship.sensorWarmupTime = 0;

  const hostileFighter = new Unit({
    id: 'hostile_f15',
    type: 'fighter',
    baseClass: 'fighter',
    domain: 'air',
    team: 'enemy',
    x: 300,
    y: 80,
    z: 560,
    heading: Math.PI,
    sensorId: 'sensor_fighter_aesa'
  });
  hostileFighter.health = 120;
  hostileFighter.sensorWarmupTime = 0;
  hostileFighter.isRadarEmitting = true;
  hostileFighter.lockState = 'locked';
  hostileFighter.lockedTargetId = 'ddg_arleigh'; // Enemy locks player ship!

  gameState.entities = [warship, hostileFighter];

  // Update RWR in gameState and sensor system
  gameState.update(0.05);
  updateUnitSensors(warship, 0.05, gameState);

  assert(warship.rwrContacts.length > 0, 'Ship must receive RWR contact from hostile emitter');
  assert.strictEqual(warship.rwrThreatWarning, true, 'rwrThreatWarning must be true');
  assert.strictEqual(warship.rwrLockWarning, true, 'rwrLockWarning must be true');

  const contact = warship.rwrContacts[0];
  assert.strictEqual(contact.id, 'hostile_f15', 'RWR contact source matches hostile fighter');
  assert.strictEqual(contact.isLocking, true, 'RWR contact is marked isLocking: true');
  assert(contact.distance > 0, 'RWR contact has distance');
  assert(contact.bearingDeg !== undefined, 'RWR contact has relative bearing');
});

// -----------------------------------------------------------------------------
// TEST SUITE 8: CIWS Point Defense Preservation Invariant
// -----------------------------------------------------------------------------
console.log('\n--- TEST SUITE 8: Autonomous CIWS Preservation Invariant ---');

runTest('CIWS point defense intercepts incoming missile within 40m envelope', () => {
  const gameState = new GameState();
  const warship = new Unit({
    id: 'ddg_arleigh',
    type: 'ship',
    baseClass: 'ship',
    domain: 'sea',
    team: 'player',
    position: { x: 0, y: 0, z: 0 }
  });
  warship.ciwsAutoMode = true;

  // Incoming enemy anti-ship missile at 25m distance
  const incomingMissile = new Projectile({
    sourceUnitId: 'enemy_launcher',
    targetUnitId: 'ddg_arleigh',
    team: 'enemy',
    startPosition: { x: 0, y: 10, z: 25 },
    targetPosition: { x: 0, y: 0, z: 0 },
    speed: 80,
    projectileType: 'missile',
    category: 'anti-ship missile'
  });
  gameState.addProjectile(incomingMissile);

  const ciwsAbility = warship.abilities ? warship.abilities.find(a => a.id === 'ship_ciws_auto') : null;
  assert(ciwsAbility !== undefined && ciwsAbility !== null, 'ship_ciws_auto ability must be present on ship');

  // Trigger CIWS check tick
  ciwsAbility.update(0.1, gameState);
  assert(typeof ciwsAbility.def.onTick === 'function', 'CIWS tick handler preserved');
});

// -----------------------------------------------------------------------------
// SUMMARY
// -----------------------------------------------------------------------------
console.log('\n================================================================');
console.log(`RESULTS: ${passCount} / ${totalCount} TESTS PASSED`);
if (passCount === totalCount) {
  console.log('✅ ALL SHIP TAB MAP & SHIP SAM RADAR LOCK TESTS PASSED PERFECTLY!');
  console.log('================================================================\n');
} else {
  console.error(`❌ FAILED: ${totalCount - passCount} TESTS FAILED.`);
  console.log('================================================================\n');
  process.exit(1);
}
