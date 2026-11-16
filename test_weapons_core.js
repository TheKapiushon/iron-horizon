import assert from 'assert';
import weaponsConfig from './data/weapons.json' assert { type: 'json' };
import unitsConfig from './data/units.json' assert { type: 'json' };
import { createWeaponsForUnit } from './src/core/weapon.js';
import { Unit } from './src/core/unit.js';
import { GameState } from './src/core/gameState.js';

console.log('--- 1. Testing data/weapons.json schema ---');
const requiredProps = [
  'id', 'displayName', 'type', 'damage', 'blastRadius', 'range', 'speed',
  'reloadTime', 'ammoCount', 'guidance', 'turnRate', 'lockTime', 'seekerFov',
  'targetDomains', 'vfxKey', 'sfxKey'
];

const weapons = weaponsConfig.weapons;
assert.ok(weapons && Object.keys(weapons).length >= 10, 'weapons.json must contain weapons');

for (const [id, spec] of Object.entries(weapons)) {
  for (const prop of requiredProps) {
    assert.ok(spec[prop] !== undefined, `Weapon ${id} missing required property: ${prop}`);
  }
  assert.ok(Array.isArray(spec.targetDomains) && spec.targetDomains.length > 0, `Weapon ${id} targetDomains must be non-empty array`);
  console.log(`  ✓ ${id}: ${spec.displayName} (${spec.type}, ${spec.guidance}, range: ${spec.range})`);
}

console.log('\n--- 2. Testing unit loadouts in units.json ---');
const unitTypes = ['fighter', 'tank', 'ship'];
for (const ut of unitTypes) {
  const spec = unitsConfig.units[ut];
  assert.ok(Array.isArray(spec.hardpoints) && spec.hardpoints.length > 0, `${ut} must have hardpoints`);
  assert.ok(Array.isArray(spec.loadout) && spec.loadout.length > 0, `${ut} must have loadout`);
  console.log(`  ✓ ${ut} has ${spec.hardpoints.length} hardpoints and ${spec.loadout.length} weapons in loadout`);
}

console.log('\n--- 3. Testing Unit weapon instantiation & switching ---');
const fighter = new Unit({ type: 'fighter', team: 'player', x: 0, z: 0 });
assert.ok(fighter.weapons && fighter.weapons.length === 6, 'Fighter must have 6 loadout weapons');
assert.strictEqual(fighter.selectedWeaponIndex, 0, 'Default selected weapon index must be 0');
assert.strictEqual(fighter.getActiveWeapon().id, 'fighter_cannon_20mm', 'Active weapon must be cannon');
assert.strictEqual(fighter.ammo, 400, 'Initial fighter ammo must match cannon (400)');

// Test weapon selection
fighter.selectWeapon(1);
assert.strictEqual(fighter.selectedWeaponIndex, 1, 'Selected index must be 1');
assert.strictEqual(fighter.getActiveWeapon().id, 'aam_short_heat', 'Active weapon must be heat-seeking AAM');
assert.strictEqual(fighter.ammo, 2, 'Active ammo must be 2');

// Test cycle weapon
fighter.cycleWeapon(1);
assert.strictEqual(fighter.getActiveWeapon().id, 'aam_med_radar', 'Cycle +1 must switch to radar AAM');
fighter.cycleWeapon(-1);
assert.strictEqual(fighter.getActiveWeapon().id, 'aam_short_heat', 'Cycle -1 must switch back');

console.log('  ✓ Fighter weapon selection & cycling passed');

console.log('\n--- 4. Testing Tank & Ship loadouts ---');
const tank = new Unit({ type: 'tank', team: 'player', x: 0, z: 0 });
assert.strictEqual(tank.weapons.length, 4, 'Tank must have 4 weapons (AP, HE, Smoke, Coax MG)');
assert.strictEqual(tank.getActiveWeapon().id, 'tank_cannon_75mm_ap');
assert.strictEqual(tank.ammo, 20);

tank.selectWeapon(3); // Coax MG
assert.strictEqual(tank.getActiveWeapon().id, 'tank_coax_mg');
assert.strictEqual(tank.ammo, 500);

const ship = new Unit({ type: 'ship', team: 'player', x: 80, z: 0 });
assert.strictEqual(ship.weapons.length, 5, 'Ship must have 5 weapons');
assert.strictEqual(ship.getActiveWeapon().id, 'naval_battery_128mm_he');
assert.strictEqual(ship.ammo, 60);

console.log('  ✓ Tank and Ship weapon instantiation passed');

console.log('\n--- 5. Testing Weapon Discharge & Cooldown in Simulation ---');
const gameState = new GameState();
const pFighter = gameState.getUnits().find(u => u.team === 'player' && u.type === 'fighter');
pFighter.selectWeapon(1); // Sidewinder missile (ammo: 2)
assert.strictEqual(pFighter.ammo, 2);

// Simulate direct control fire command
pFighter.setDirectControlled(true);
pFighter.applyDirectCommand({
  fire: true,
  throttle: 0.5,
  steer: 0
});

// Update unit
const initialProjs = gameState.getProjectiles().length;
pFighter.update(0.016, gameState);

assert.strictEqual(pFighter.ammo, 1, 'Ammo must decrease to 1 after discharge');
assert.ok(pFighter.getActiveWeapon().reloadTimer > 0, 'Reload timer must be active');
assert.strictEqual(gameState.getProjectiles().length, initialProjs + 1, 'Projectile must be spawned in gameState');

const spawnedProj = gameState.getProjectiles()[gameState.getProjectiles().length - 1];
assert.strictEqual(spawnedProj.projectileType, 'missile', 'Spawned projectile must be missile');
assert.strictEqual(spawnedProj.guidance, 'heat', 'Missile must have heat guidance');
assert.strictEqual(spawnedProj.blastRadius, 3.5, 'Missile must have blastRadius 3.5');

console.log('  ✓ Direct Control weapon discharge, ammo consumption, and projectile spawning passed');

console.log('\n--- 6. Testing AI Autonomous Target & Weapon Matching ---');
const tankEnemy = new Unit({ type: 'tank', team: 'enemy', x: 10, z: 10 });
gameState.entities.push(tankEnemy);

// When AI vehicle has AAM selected (air-only) and sees tankEnemy (land domain),
// it should auto-select a valid weapon that can target land (e.g. cannon or bomb)
pFighter.setDirectControlled(false);
pFighter.selectWeapon(1); // heat seeker (air only)
assert.strictEqual(pFighter.getActiveWeapon().canTargetDomain('land'), false);

// Fire at tank
pFighter.fireAt(tankEnemy, gameState);
assert.ok(pFighter.getActiveWeapon().canTargetDomain('land'), 'Autonomous fireAt must auto-switch to weapon that can target land');

console.log('  ✓ Autonomous domain weapon validation passed');

console.log('\nALL SUB-STAGE 5A CORE UNIT TESTS PASSED!');
