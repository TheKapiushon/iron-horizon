/**
 * Iron Horizon - Comprehensive Verification Suite for Data-Driven Weapons, Reload & Abilities
 * Deterministic simulation verification at 60Hz.
 */

import { WeaponInstance, RELOAD_STATE, createWeaponsForUnit, getAllWeaponsConfig } from '../src/core/weapon.js';
import { LoadoutManager } from '../src/core/loadoutManager.js';
import { Projectile } from '../src/core/projectile.js';
import { Unit } from '../src/core/unit.js';
import { GameState } from '../src/core/gameState.js';
import { createAbilitiesForUnit, ABILITY_DEFINITIONS } from '../src/core/abilities.js';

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
console.log(' IRON HORIZON - WEAPONS, RELOAD STATE MACHINE & ABILITY TEST SUITE');
console.log('========================================================================\n');

// --------------------------------------------------------------------------
// SUITE 1: DATA-DRIVEN WEAPONS & LOADOUT VALIDATION API
// --------------------------------------------------------------------------
console.log('--- SUITE 1: Data-Driven Weapons & Loadout Validation API ---');
const allWeapons = getAllWeaponsConfig();
assert(Object.keys(allWeapons).length >= 20, `Weapons catalog has ${Object.keys(allWeapons).length} weapons (>= 20 required)`);

// Check required schema fields on every weapon
let allSchemaValid = true;
const requiredFields = ['id', 'name', 'category', 'damage', 'blastRadius', 'speed', 'range', 'fireRate', 'magazineSize', 'reserveAmmo', 'reloadTime', 'guidance', 'lockTime', 'seekerCone', 'fuseType', 'mountType', 'weight'];

for (const [wid, wspec] of Object.entries(allWeapons)) {
  for (const field of requiredFields) {
    if (wspec[field] === undefined) {
      allSchemaValid = false;
      console.error(`Missing field "${field}" on weapon "${wid}"`);
    }
  }
}
assert(allSchemaValid, 'Every weapon definition conforms strictly to the data-driven schema');

// Test Loadout validation on all 6 unit types
const unitTypes = ['fighter', 'tank', 'ship', 'sam_long', 'sam_medium', 'bomber'];
for (const uType of unitTypes) {
  const defLoadout = LoadoutManager.getDefaultLoadout(uType);
  const valResult = LoadoutManager.validateLoadout(uType, defLoadout);
  assert(valResult.valid, `Default loadout for [${uType}] is valid (weight: ${valResult.totalWeight}/${valResult.maxWeight} kg)`);
}

// Test overweight rejection
const overweightFighter = [
  { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 400 },
  { slot: 2, weaponId: 'bomb_2000lb', ammo: 5 }, // 5 x 900kg = 4500kg + cannon => exceeds 4500kg
  { slot: 3, weaponId: 'bomb_2000lb', ammo: 2 }
];
const overResult = LoadoutManager.validateLoadout('fighter', overweightFighter);
assert(!overResult.valid, 'Loadout validation successfully rejects payload exceeding maxPayloadWeight');

// --------------------------------------------------------------------------
// SUITE 2: RELOAD STATE MACHINE (READY -> FIRING -> RELOADING -> EMPTY -> RESUPPLY)
// --------------------------------------------------------------------------
console.log('\n--- SUITE 2: Reload State Machine & Lifecycle ---');

// Test weapon with 2-round magazine and 4 reserve rounds
const autocannonSpec = {
  id: 'test_autocannon',
  name: 'Test Autocannon',
  category: 'cannon',
  damage: 25,
  blastRadius: 0,
  speed: 100,
  range: 50,
  fireRate: 5.0, // 5 rounds/sec => cycleTimer 0.2s
  magazineSize: 2,
  reserveAmmo: 4,
  reloadTime: 2.0,
  guidance: 'dumb',
  lockTime: 0,
  seekerCone: 0,
  fuseType: 'impact',
  mountType: 'turret',
  weight: 200
};
const wpn = new WeaponInstance(autocannonSpec, { slot: 1, ammo: 2, reserveAmmo: 4 });

assert(wpn.state === RELOAD_STATE.READY, 'Initial weapon state is READY');
assert(wpn.currentAmmo === 2 && wpn.reserveAmmo === 4, 'Initial ammo counts: 2 mag / 4 reserve');

// Fire 1st round
const shot1 = wpn.discharge();
assert(shot1 && wpn.currentAmmo === 1, 'First round discharged, 1 round remaining in mag');
assert(wpn.state === RELOAD_STATE.FIRING, 'Weapon enters FIRING state while cycleTimer active');

// Advance cycleTimer to return to READY
wpn.update(0.25);
assert(wpn.state === RELOAD_STATE.READY, 'Weapon returns to READY after cycleTimer expires');

// Fire 2nd round (empties magazine)
const shot2 = wpn.discharge();
assert(shot2 && wpn.currentAmmo === 0, 'Second round discharged, magazine now empty (0)');
assert(wpn.state === RELOAD_STATE.RELOADING, 'Weapon automatically enters RELOADING state on magazine exhaustion');
assert(wpn.reloadTimer > 0, `Reload timer initialized to ${wpn.reloadTime}s`);

// Cannot fire while reloading
assert(!wpn.discharge(), 'Discharge blocked during RELOADING state');

// Advance time partially (reload not finished)
wpn.update(wpn.reloadTime * 0.5);
assert(wpn.state === RELOAD_STATE.RELOADING, 'Weapon remains in RELOADING state mid-duration');

// Finish reload duration
wpn.update(wpn.reloadTime * 0.5 + 0.05);
assert(wpn.state === RELOAD_STATE.READY, 'Weapon finishes reload and returns to READY');
assert(wpn.currentAmmo === 2, 'Magazine replenished to full capacity from reserve pool');
assert(wpn.reserveAmmo === 2, 'Reserve pool decremented accordingly (4 -> 2)');

// Empty out all remaining ammunition
wpn.discharge(); // mag: 1
wpn.update(0.25);
wpn.discharge(); // mag: 0 -> reload from reserve (2 -> 0)
wpn.update(wpn.reloadTime + 0.05); // mag: 2, reserve: 0
wpn.discharge(); // mag: 1, reserve: 0
wpn.update(0.25);
wpn.discharge(); // mag: 0, reserve: 0 -> EMPTY!

assert(wpn.state === RELOAD_STATE.EMPTY, 'Weapon transitions to EMPTY when both magazine and reserve are exhausted');
assert(!wpn.startReload(), 'Manual reload rejected when in EMPTY state with 0 reserves');

// Test Resupply Zone
wpn.update(1.0, null, null, 0, true); // In resupply zone
assert(wpn.state === RELOAD_STATE.RESUPPLY, 'Weapon enters RESUPPLY state when entering friendly resupply zone');
wpn.resupply(true);
assert(wpn.currentAmmo === 2 && wpn.state === RELOAD_STATE.READY, 'Weapon successfully replenished from resupply zone back to READY');

// --------------------------------------------------------------------------
// SUITE 3: RELOAD INTERRUPTION & MANUAL RELOAD (KEY R)
// --------------------------------------------------------------------------
console.log('\n--- SUITE 3: Manual Reload (Key R) & Interruption ---');
const flakSpec = allWeapons['ship_aa_cannon_40mm'];
const wpnFlak = new WeaponInstance(flakSpec, { slot: 1, ammo: 40, reserveAmmo: 200 });

// Mag has 40/40, cannot reload if full
assert(!wpnFlak.startReload(), 'Cannot reload when magazine is already full');

// Fire 10 rounds
for (let i = 0; i < 10; i++) {
  wpnFlak.currentAmmo--;
}
assert(wpnFlak.currentAmmo === 30, 'Expended 10 rounds, magazine has 30/40');

// Trigger manual reload (Key R)
const manualRel = wpnFlak.startReload();
assert(manualRel && wpnFlak.state === RELOAD_STATE.RELOADING, 'Manual reload (Key R) initiates RELOADING on partial magazine');

// Cancel / interrupt reload (e.g. player switched weapons)
const cancelled = wpnFlak.cancelReload();
assert(cancelled && wpnFlak.state === RELOAD_STATE.READY, 'Reload interruption returns weapon safely to READY');
assert(wpnFlak.currentAmmo === 30, 'Interrupted reload preserves existing magazine ammunition');

// --------------------------------------------------------------------------
// SUITE 4: COUNTERMEASURES & SEEKER CONE SEDUCTION
// --------------------------------------------------------------------------
console.log('\n--- SUITE 4: Countermeasures & Seeker Seduction ---');
const gameState = new GameState();
gameState.setMap('procedural_island');

const targetJet = new Unit({ id: 'jet_target', type: 'fighter', team: 'enemy', x: 0, z: 40 });
targetJet.position.y = 18; // Cruising altitude
targetJet.heading = 0;
targetJet.speed = 25;
targetJet.health = 199;
gameState.entities.push(targetJet);

// 1. Heat-seeking missile (AIM-9) vs Flare Countermeasure
const heatMissile = new Projectile({
  sourceUnitId: 'jet_shooter',
  sourceType: 'fighter',
  targetUnitId: targetJet.id,
  team: 'player',
  startPosition: { x: 0, y: 18, z: 0 },
  targetPosition: { x: 0, y: 18, z: 40 },
  speed: 110,
  damage: 85,
  projectileType: 'missile',
  category: 'air-to-air missile',
  guidance: 'IR',
  turnRate: 2.4,
  seekerCone: 35,
  velocity: { x: 0, y: 0, z: 110 }
});
gameState.addProjectile(heatMissile);

// Deploy decoy flare near the target jet
const flare = {
  id: 'flare_decoy_1',
  sourceUnitId: targetJet.id,
  team: 'enemy',
  position: { x: 2, y: 18, z: 35 },
  velocity: { x: 5, y: -2, z: 10 },
  lifetime: 4.0,
  temperature: 2200
};
gameState.addFlare(flare);

// Run simulation steps
for (let i = 0; i < 20; i++) {
  heatMissile.update(0.016, gameState);
  if (heatMissile.decoyedByFlareId) break;
}
assert(heatMissile.decoyedByFlareId === 'flare_decoy_1', 'IR heat-seeking missile was successfully seduced by decoy flare!');

// 2. Seeker Cone Limit & Loss of Lock
const radarMissile = new Projectile({
  sourceUnitId: 'jet_shooter',
  sourceType: 'fighter',
  targetUnitId: targetJet.id,
  team: 'player',
  startPosition: { x: 0, y: 18, z: 0 },
  targetPosition: { x: 0, y: 18, z: 40 },
  speed: 130,
  damage: 110,
  projectileType: 'missile',
  category: 'air-to-air missile',
  guidance: 'radar',
  turnRate: 1.5,
  seekerCone: 40,
  velocity: { x: 0, y: 0, z: 130 }
});
// Place target far out on beam (> seekerCone / 2)
targetJet.position.x = 80;
targetJet.position.y = 18;
targetJet.position.z = 10;
radarMissile.update(0.016, gameState);
assert(radarMissile.lossOfLock && radarMissile.guidance === 'none', 'Missile loses lock when target maneuvers outside seeker cone');

// 3. Proximity Fuse Detonation
const samMissile = new Projectile({
  sourceUnitId: 'sam_battery',
  sourceType: 'sam_long',
  targetUnitId: targetJet.id,
  team: 'player',
  startPosition: { x: 80, y: 18, z: 14 },
  targetPosition: { x: 80, y: 18, z: 10 },
  speed: 150,
  damage: 220,
  projectileType: 'missile',
  category: 'SAM',
  fuseType: 'proximity',
  proximityRadius: 6.0,
  velocity: { x: 0, y: 0, z: -150 }
});
samMissile.update(0.016, gameState);
assert(!samMissile.alive && samMissile.hasImpacted, 'Proximity fuse detonated within proximityRadius (6.0m) of hostile aircraft');

// --------------------------------------------------------------------------
// SUITE 5: CRUISE MISSILE TRAJECTORY (CLIMB -> CRUISE -> TERMINAL DIVE)
// --------------------------------------------------------------------------
console.log('\n--- SUITE 5: Land-Attack Cruise Missile (Tomahawk) Profile ---');
// Launch over open sea from naval destroyer
const cruiseProfile = allWeapons.ship_cruise_missile.launchProfile;
const cruiseMissile = new Projectile({
  sourceUnitId: 'destroyer_1',
  sourceType: 'ship',
  targetUnitId: null,
  team: 'player',
  startPosition: { x: 0, y: 12, z: 0 },
  targetPosition: { x: 0, y: 0, z: 3000 },
  speed: 85,
  damage: 180,
  projectileType: 'missile',
  category: 'land-attack cruise missile',
  fuseType: 'impact',
  isCruiseMissile: true,
  velocity: { x: 0, y: 32, z: 0 },
  launchProfile: cruiseProfile,
  launchHeading: 0
});

assert(cruiseMissile.cruiseStage === 'climb', 'Cruise missile starts in [climb] vertical boost phase');

// Phase 1 vertical boost -> Phase 2 pitch-over/cruise -> Phase 3 terminal dive.
// Stage 111 replaced the old 10 m terrain-following contour with a 2000 m VLS launch profile.
let peakAltitude = cruiseMissile.position.y;
let cruiseAltitude = 0;
let reachedCruise = false;
const seenStages = new Set();
for (let step = 0; step < 60 * 45; step++) {
  cruiseMissile.update(0.016, gameState);
  peakAltitude = Math.max(peakAltitude, cruiseMissile.position.y);
  seenStages.add(cruiseMissile.cruiseStage);
  if (cruiseMissile.cruiseStage === 'cruise') {
    reachedCruise = true;
    cruiseAltitude = cruiseMissile.position.y;
  }
  if (cruiseMissile.cruiseStage === 'terminal_dive' || cruiseMissile.hasImpacted) break;
}

assert(seenStages.has('pitch_over'), 'Cruise missile pitches over smoothly from the vertical boost');
assert(reachedCruise, 'Cruise missile transitions to [cruise] stage');
assert(peakAltitude - 12 >= cruiseProfile.boostAltitude - 100,
  `Cruise missile reaches its boost altitude (peak ${(peakAltitude - 12).toFixed(0)} m AGL)`);
assert(cruiseAltitude > 1500, `Cruise missile cruises at altitude, not a low contour (alt: ${cruiseAltitude.toFixed(0)} m)`);
assert(cruiseMissile.cruiseStage === 'terminal_dive' || cruiseMissile.hasImpacted, 'Cruise missile transitions to [terminal_dive] near target');

// --------------------------------------------------------------------------
// SUITE 6: VEHICLE ABILITIES SYSTEM
// --------------------------------------------------------------------------
console.log('\n--- SUITE 6: Vehicle Abilities & Cooldowns ---');

// 1. Tank Smoke & APS
const tank = new Unit({ id: 'tank_test', type: 'tank', team: 'player', x: 10, z: 10 });
const tankAbilities = createAbilitiesForUnit(tank);
assert(tankAbilities.length === 3, 'Tank has 3 distinct abilities (smoke, active_protection, thermal_zoom)');

const smokeAb = tankAbilities.find(a => a.id === 'tank_smoke');
const smokeRes = smokeAb.trigger(gameState);
assert(smokeRes.success, 'Tank smoke screen ability triggered successfully');
assert(smokeAb.cooldownTimer > 0, `Smoke screen entered cooldown (${smokeAb.cooldownTimer.toFixed(1)}s)`);

const apsAb = tankAbilities.find(a => a.id === 'tank_active_protection');
apsAb.trigger(gameState);
assert(tank.apsActive, 'Tank active protection (APS) engaged');

// Test APS intercepting incoming hostile rocket
const incomingRocket = new Projectile({
  sourceUnitId: 'enemy_launcher',
  sourceType: 'fighter',
  targetUnitId: tank.id,
  team: 'enemy',
  startPosition: { x: 10, y: tank.position.y, z: 17 }, // 7m away at matching elevation
  targetPosition: { x: 10, y: tank.position.y, z: 10 },
  speed: 95,
  damage: 40,
  projectileType: 'rocket',
  velocity: { x: 0, y: 0, z: -95 }
});
gameState.addProjectile(incomingRocket);
apsAb.update(0.016, gameState);
assert(!incomingRocket.alive, 'Tank APS successfully intercepted hostile incoming rocket at 7m range!');

// 2. Fighter Flares & Afterburner
const fighter = new Unit({ id: 'fighter_test', type: 'fighter', team: 'player', x: 0, z: 0 });
const ftrAbilities = createAbilitiesForUnit(fighter);
const flaresAb = ftrAbilities.find(a => a.id === 'fighter_flares_chaff');
const flaresRes = flaresAb.trigger(gameState);
assert(flaresRes.success, 'Fighter deployed flares/chaff bundle');

const abAb = ftrAbilities.find(a => a.id === 'fighter_afterburner');
abAb.trigger(gameState);
assert(fighter.afterburnerBoostActive, 'Fighter afterburner boost engaged');

// 3. SAM Radar Toggle & Relocation
const sam = new Unit({ id: 'sam_test', type: 'sam_long', team: 'player', x: 20, z: 20 });
const samAbilities = createAbilitiesForUnit(sam);
const radarAb = samAbilities.find(a => a.id === 'sam_radar_toggle');
radarAb.trigger(gameState);
assert(sam.radarSilentMode === true, 'SAM radar switched to SILENT mode (no RF emissions)');

const relocAb = samAbilities.find(a => a.id === 'sam_relocate');
relocAb.trigger(gameState);
assert(sam.relocateModeActive === true, 'SAM entered high-speed relocation convoy mode');

// 4. Ship Decoys & CIWS Auto Mode
const ship = new Unit({ id: 'ship_test', type: 'ship', team: 'player', x: 50, z: 50 });
const shipAbilities = createAbilitiesForUnit(ship);
const decoyAb = shipAbilities.find(a => a.id === 'ship_decoys');
const decoyRes = decoyAb.trigger(gameState);
assert(decoyRes.success, 'Ship launched SRBOC/Nulka active radar/IR decoys');

const ciwsAb = shipAbilities.find(a => a.id === 'ship_ciws_auto');
ciwsAb.trigger(gameState);
assert(ship.ciwsAutoMode === true, 'Ship CIWS autonomous air-defense point-defense mode active');

// --------------------------------------------------------------------------
// SUITE 7: STRATEGIC BOMBER SPECIFICATION & LOADOUT
// --------------------------------------------------------------------------
console.log('\n--- SUITE 7: Strategic Bomber Specification & Loadout ---');
const bomber = new Unit({ id: 'bomber_test', type: 'bomber', team: 'player', x: 0, z: 0 });
assert(bomber.domain === 'air', 'Bomber domain is air');
assert(bomber.weapons.length === 3, 'Bomber has 3 internal bay weapon racks');
const allBombs = bomber.weapons.every(w => w.category === 'free-fall bomb' || w.category === 'guided bomb');
assert(allBombs, 'Bomber carries exclusively bombs in internal bays');

console.log('\n========================================================================');
console.log(` RESULTS: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
console.log('========================================================================');

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
