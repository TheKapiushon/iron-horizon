/**
 * Automated Verification Suite for Bases, Spawn Points & Structures
 * Tests War Thunder-style base infrastructure, spawn point validation,
 * anti-stacking jitter, temporary spawn protection, structure destruction, and AI parity.
 */

import assert from 'assert';
import { GameState } from '../src/core/gameState.js';
import { baseManager } from '../src/core/baseManager.js';
import mapsConfig from '../data/maps.json' assert { type: 'json' };

console.log('================================================================');
console.log('  TEST SUITE: WAR THUNDER BASES, SPAWN SELECTION & STRUCTURES  ');
console.log('================================================================\n');

let passCount = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passCount++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(err);
    process.exit(1);
  }
}

// 1. Map Base Definitions & Schemas
test('Both maps have friendly and enemy bases defined in data/maps.json', () => {
  for (const map of mapsConfig.maps) {
    assert(map.bases, `Map ${map.id} must define bases`);
    assert(map.bases.player, `Map ${map.id} must define player bases`);
    assert(map.bases.enemy, `Map ${map.id} must define enemy bases`);

    for (const team of ['player', 'enemy']) {
      const tb = map.bases[team];
      assert(tb.airfield, `Map ${map.id} team ${team} must have an airfield`);
      assert(tb.ground_base, `Map ${map.id} team ${team} must have a ground_base`);
      assert(tb.naval_port, `Map ${map.id} team ${team} must have a naval_port`);

      // Airfield specs
      assert(tb.airfield.runway, `Airfield must have a runway`);
      assert(tb.airfield.runway.start && tb.airfield.runway.end, `Runway must have start and end coords`);
      assert(tb.airfield.airSpawn, `Airfield must have in-air ingress spawn`);
      assert(tb.airfield.airSpawn.altitude > 0, `Air spawn must have positive altitude`);
      assert(Array.isArray(tb.airfield.structures) && tb.airfield.structures.length > 0, `Airfield must host structures`);

      // Ground base specs
      assert(tb.ground_base.spawnPoint, `Ground base must have spawnPoint`);
      assert(Array.isArray(tb.ground_base.structures) && tb.ground_base.structures.length > 0, `Ground base must host structures`);

      // Naval port specs
      assert(tb.naval_port.spawnPoint, `Naval port must have spawnPoint`);
      assert(Array.isArray(tb.naval_port.structures) && tb.naval_port.structures.length > 0, `Naval port must host structures`);
    }
  }
});

test('Base structures have valid HP, types, and ticket score penalties', () => {
  for (const map of mapsConfig.maps) {
    for (const team of ['player', 'enemy']) {
      for (const base of Object.values(map.bases[team])) {
        for (const s of base.structures) {
          assert(s.id, 'Structure must have ID');
          assert(s.name, 'Structure must have name');
          assert(['radar', 'sam', 'depot', 'hangar', 'bunker', 'pier'].includes(s.type), `Invalid structure type: ${s.type}`);
          assert(s.hp > 0 && s.maxHp > 0, 'Structure must have positive HP');
          assert(s.points > 0, 'Structure must have ticket value');
          assert(s.position && typeof s.position.x === 'number', 'Structure must have 3D coordinates');
        }
      }
    }
  }
});

// 2. BaseManager Initialization & Query API
test('BaseManager initializes bases and structures correctly', () => {
  const sinaiMap = mapsConfig.maps.find(m => m.id === 'desert_outpost');
  baseManager.init(sinaiMap);

  const playerBases = baseManager.getBases('player');
  const enemyBases = baseManager.getBases('enemy');
  assert.strictEqual(playerBases.length, 3, 'Must have 3 player bases (airfield, ground, naval)');
  assert.strictEqual(enemyBases.length, 3, 'Must have 3 enemy bases (airfield, ground, naval)');

  const allStructures = baseManager.getBaseStructures();
  assert(allStructures.length >= 12, 'Must have at least 12 total structures on Sinai Gulf');
});

// 3. Domain Validation for Vehicles
test('Spawn points validate vehicle domain compatibility strictly', () => {
  // Aircraft
  const fighterSpawns = baseManager.getSpawnPoints('fighter', 'player');
  const runwaySp = fighterSpawns.find(p => p.type === 'runway');
  const airSp = fighterSpawns.find(p => p.type === 'air');
  const groundSp = fighterSpawns.find(p => p.type === 'ground');
  const navalSp = fighterSpawns.find(p => p.type === 'naval');

  assert(runwaySp.isValidForVehicle, 'Fighter must be valid on runway');
  assert(airSp.isValidForVehicle, 'Fighter must be valid for air ingress spawn');
  assert(!groundSp.isValidForVehicle, 'Fighter must NOT be valid on ground armor base');
  assert(!navalSp.isValidForVehicle, 'Fighter must NOT be valid on naval port');

  // Tank
  const tankSpawns = baseManager.getSpawnPoints('tank', 'player');
  const tankRunway = tankSpawns.find(p => p.type === 'runway');
  const tankAir = tankSpawns.find(p => p.type === 'air');
  const tankGround = tankSpawns.find(p => p.type === 'ground');
  const tankNaval = tankSpawns.find(p => p.type === 'naval');

  assert(!tankRunway.isValidForVehicle, 'Tank must NOT be valid on runway');
  assert(!tankAir.isValidForVehicle, 'Tank must NOT be valid in air');
  assert(tankGround.isValidForVehicle, 'Tank must be valid on ground base');
  assert(!tankNaval.isValidForVehicle, 'Tank must NOT be valid in sea port');

  // Ship
  const shipSpawns = baseManager.getSpawnPoints('ship', 'player');
  const shipRunway = shipSpawns.find(p => p.type === 'runway');
  const shipGround = shipSpawns.find(p => p.type === 'ground');
  const shipNaval = shipSpawns.find(p => p.type === 'naval');

  assert(!shipRunway.isValidForVehicle, 'Ship must NOT be valid on runway');
  assert(!shipGround.isValidForVehicle, 'Ship must NOT be valid on ground');
  assert(shipNaval.isValidForVehicle, 'Ship must be valid on naval port');

  // SAM Batteries (Ground Domain)
  const samSpawns = baseManager.getSpawnPoints('sam_long', 'player');
  const samGround = samSpawns.find(p => p.type === 'ground');
  assert(samGround.isValidForVehicle, 'SAM must be valid on ground base');
});

test('validateSpawnPoint method returns descriptive error on domain violation', () => {
  const groundSp = baseManager.getSpawnPoints('tank', 'player').find(p => p.type === 'ground');
  const navalSp = baseManager.getSpawnPoints('ship', 'player').find(p => p.type === 'naval');

  const validTank = baseManager.validateSpawnPoint(groundSp.id, 'tank', 'player');
  assert.strictEqual(validTank.valid, true);

  const invalidTankSea = baseManager.validateSpawnPoint(navalSp.id, 'tank', 'player');
  assert.strictEqual(invalidTankSea.valid, false);
  assert(invalidTankSea.reason.includes('cannot deploy'), 'Must provide clear reason');
});

// 4. Anti-Stacking Jitter & Spawn Transforms
test('calculateSpawnTransform applies anti-stacking jitter offsets when multiple units spawn', () => {
  const groundSp = baseManager.getSpawnPoints('tank', 'player').find(p => p.type === 'ground');

  const unit1 = { position: { x: groundSp.position.x, z: groundSp.position.z }, health: 100 };
  const t1 = baseManager.calculateSpawnTransform(groundSp, 'tank', [unit1]);

  const unit2 = { position: { x: t1.x, z: t1.z }, health: 100 };
  const t2 = baseManager.calculateSpawnTransform(groundSp, 'tank', [unit1, unit2]);

  const dist = Math.hypot(t1.x - t2.x, t1.z - t2.z);
  assert(dist > 10.0, `Successive spawns must have anti-stacking distance > 10m (got ${dist.toFixed(2)}m)`);
  assert(t1.heading === groundSp.heading, 'Heading must match spawn point orientation');
});

test('Runway spawn sets gear DOWN and zero initial speed; Air spawn sets gear UP and cruise speed', () => {
  const runwaySp = baseManager.getSpawnPoints('fighter', 'player').find(p => p.type === 'runway');
  const airSp = baseManager.getSpawnPoints('fighter', 'player').find(p => p.type === 'air');

  const trRunway = baseManager.calculateSpawnTransform(runwaySp, 'fighter', []);
  assert.strictEqual(trRunway.gearState, 'DOWN', 'Runway spawn must have landing gear DOWN');
  assert.strictEqual(trRunway.speed, 0, 'Runway spawn must have 0 initial speed');

  const trAir = baseManager.calculateSpawnTransform(airSp, 'fighter', []);
  assert.strictEqual(trAir.gearState, 'UP', 'Air spawn must have landing gear UP');
  assert(trAir.speed >= 25.0, 'Air spawn must have cruise speed >= 25 m/s');
  assert(trAir.y >= 40.0, 'Air spawn must have altitude >= 40m');
});

// 5. Spawn Protection Immunity & Breaking Rules
test('Spawn protection renders unit immune to damage, breaking on weapon fire or distance', () => {
  const gs = new GameState();
  const unit = gs.spawnPlayerVehicle({ vehicleType: 'tank' });

  assert.strictEqual(unit.isSpawnProtected, true, 'Unit must have spawn protection upon deployment');
  assert(unit.spawnProtectionTime > 5.0, 'Protection duration must be ~6.0s');

  const initialHp = unit.health;
  // Apply direct damage: must be blocked by shield
  unit.takeDamage(150);
  assert.strictEqual(unit.health, initialHp, 'Health must remain untouched while spawn-protected');

  // Compartment damage must also be blocked
  unit.takeCompartmentDamage(200);
  assert.strictEqual(unit.health, initialHp, 'Compartment damage must be blocked while spawn-protected');

  // Test weapon firing breaks protection
  unit.breakSpawnProtection();
  assert.strictEqual(unit.isSpawnProtected, false, 'Firing weapon must immediately cancel spawn protection');
  assert.strictEqual(unit.spawnProtectionTime, 0, 'Protection timer must reset to 0');

  // Now damage must apply
  unit.takeDamage(50);
  assert(unit.health < initialHp, 'Damage must apply after spawn protection is broken');
});

test('Spawn protection cancels when unit moves more than 35m from spawn origin', () => {
  const gs = new GameState();
  const unit = gs.spawnPlayerVehicle({ vehicleType: 'tank' });

  assert.strictEqual(unit.isSpawnProtected, true);

  // Move 10m: still protected
  unit.position.x += 10;
  unit.update(0.1, gs);
  assert.strictEqual(unit.isSpawnProtected, true, 'Unit should remain protected within 35m');

  // Move 40m total: breaks protection
  unit.position.x += 30;
  unit.update(0.1, gs);
  assert.strictEqual(unit.isSpawnProtected, false, 'Moving > 35m must cancel spawn protection');
});

test('Spawn protection naturally expires after duration elapses', () => {
  const gs = new GameState();
  const unit = gs.spawnPlayerVehicle({ vehicleType: 'tank' });

  assert.strictEqual(unit.isSpawnProtected, true);

  // Advance simulation by 7.0 seconds
  unit.update(7.0, gs);
  assert.strictEqual(unit.isSpawnProtected, false, 'Spawn protection must expire after 6.0s');
});

// 6. Base Structures Destruction & Ticket Deduction
test('Damage to base structures reduces HP and deducting team tickets upon destruction', () => {
  const gs = new GameState();
  gs.teamTickets = { player: 2000, enemy: 2000 };

  const radar = gs.getBaseStructures('enemy').find(s => s.type === 'radar');
  assert(radar, 'Must find enemy radar structure');

  const initialHp = radar.hp;
  const initialEnemyTickets = gs.teamTickets.enemy;

  // Apply partial damage
  const res1 = gs.damageStructure(radar.id, 100);
  assert.strictEqual(res1.destroyed, false);
  assert.strictEqual(radar.hp, initialHp - 100);
  assert.strictEqual(gs.teamTickets.enemy, initialEnemyTickets, 'Tickets should not drop before destruction');

  // Destroy structure
  const res2 = gs.damageStructure(radar.id, 500);
  assert.strictEqual(res2.destroyed, true);
  assert.strictEqual(radar.isDestroyed, true);
  assert.strictEqual(radar.hp, 0);
  assert.strictEqual(gs.teamTickets.enemy, initialEnemyTickets - radar.points, 'Enemy tickets must drop by structure points');
});

// 7. AI Uses Same Spawn Points Parity
test('AI units in GameState spawn at enemy base spawn points with proper domains', () => {
  const gs = new GameState();
  const units = gs.getUnits();

  const enemyAir = units.find(u => u.team === 'enemy' && u.domain === 'air');
  const enemyLand = units.find(u => u.team === 'enemy' && u.domain === 'land');
  const enemySea = units.find(u => u.team === 'enemy' && u.domain === 'sea');

  assert(enemyAir, 'Enemy air unit must exist');
  assert(enemyLand, 'Enemy land unit must exist');
  assert(enemySea, 'Enemy sea unit must exist');

  // Verify proximity to enemy bases
  const enemyBases = gs.getBases('enemy');
  const af = enemyBases.find(b => b.type === 'airfield');
  const gb = enemyBases.find(b => b.type === 'ground_base');
  const np = enemyBases.find(b => b.type === 'naval_port');

  const distAir = Math.hypot(enemyAir.position.x - af.position.x, enemyAir.position.z - af.position.z);
  const distLand = Math.hypot(enemyLand.position.x - gb.position.x, enemyLand.position.z - gb.position.z);
  const distSea = Math.hypot(enemySea.position.x - np.position.x, enemySea.position.z - np.position.z);

  assert(distAir < 400.0, `Enemy air unit must spawn near airfield (got ${distAir.toFixed(1)}m)`);
  assert(distLand < 100.0, `Enemy land unit must spawn near ground base (got ${distLand.toFixed(1)}m)`);
  assert(distSea < 100.0, `Enemy sea unit must spawn near naval port (got ${distSea.toFixed(1)}m)`);
});

// 8. Tactical Map Data Payload
test('getTacticalMapData returns full serializable state for UI and Tab map', () => {
  const gs = new GameState();
  const mapData = gs.getTacticalMapData();

  assert(mapData.bounds, 'Must include map bounds');
  assert(mapData.bases.length >= 6, 'Must include friendly and enemy bases');
  assert(mapData.structures.length >= 12, 'Must include all structures with HP and status');
  assert(mapData.playerSpawns.length >= 4, 'Must include player spawn points');
  assert(mapData.units.length >= 6, 'Must include active unit telemetry blips');
  assert(mapData.teamTickets.player > 0, 'Must include team tickets');
});

console.log(`\n================================================================`);
console.log(`  ALL ${passCount} AUTOMATED TESTS PASSED SUCCESSFULLY (100%)    `);
console.log(`================================================================`);
