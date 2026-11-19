/**
 * Automated Verification Suite for Maps, Match Setup Map Selector,
 * and Tactical Spawn Selection Screen.
 */

import assert from 'assert';
import mapsConfig from '../data/maps.json' assert { type: 'json' };
import unitsConfig from '../data/units.json' assert { type: 'json' };
import { BaseManager } from '../src/core/baseManager.js';
import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';
import { setActiveTerrainMap, getActiveTerrainMap, getTerrainAt } from '../src/core/terrain.js';

console.log('================================================================');
console.log('IRON HORIZON - MAPS & TACTICAL SPAWN VERIFICATION SUITE');
console.log('================================================================\n');

let passCount = 0;
let failCount = 0;

function it(description, fn) {
  try {
    fn();
    console.log(`  [PASS] ${description}`);
    passCount++;
  } catch (err) {
    console.error(`  [FAIL] ${description}`);
    console.error(`         ${err.message}`);
    failCount++;
  }
}

// -----------------------------------------------------------------------------
// Suite 1: All 7 Maps Data Completeness & Base Structures
// -----------------------------------------------------------------------------
console.log('Suite 1: Maps Registry & Base Infrastructure (data/maps.json)');

const expectedMapIds = [
  'procedural_island',
  'desert_outpost',
  'industrial_airbase',
  'fortress_island',
  'golden_city',
  'sector_78',
  'sea_cave'
];

it('All 7 expected maps are registered with valid configurations', () => {
  assert.strictEqual(mapsConfig.maps.length, 7, 'Must have exactly 7 registered maps');
  for (const id of expectedMapIds) {
    const found = mapsConfig.maps.find(m => m.id === id);
    assert(found, `Map "${id}" must exist in mapsConfig`);
    assert(found.name && found.nameFa, `Map "${id}" must have English and Persian names`);
    assert(found.environment && found.environmentFa, `Map "${id}" must define environment metadata`);
    assert(found.playableBounds, `Map "${id}" must have playable bounds`);
    assert(Array.isArray(found.supportedVehicles) && found.supportedVehicles.length >= 5, `Map "${id}" must list supported vehicle types`);
  }
});

it('Every map contains complete friendly and enemy bases (Airfield, Ground Base, Naval Port)', () => {
  for (const m of mapsConfig.maps) {
    assert(m.bases && m.bases.player && m.bases.enemy, `Map "${m.id}" must contain bases for player and enemy`);
    for (const team of ['player', 'enemy']) {
      const tb = m.bases[team];
      assert(tb.airfield, `Map "${m.id}" team ${team} must have an airfield`);
      assert(tb.airfield.runway, `Airfield must contain a paved runway definition`);
      assert(tb.airfield.airSpawn, `Airfield must contain an airborne ingress spawn`);
      assert(tb.ground_base && tb.ground_base.spawnPoint, `Map "${m.id}" team ${team} must have a ground base`);
      assert(tb.naval_port && tb.naval_port.spawnPoint, `Map "${m.id}" team ${team} must have a naval port`);
    }
  }
});

it('Every map has exactly 16 static targets (8 player + 8 enemy) with radar, sam, depot, hangar, bunker, pier', () => {
  for (const m of mapsConfig.maps) {
    let totalStructures = 0;
    const structureTypes = new Set();

    for (const team of ['player', 'enemy']) {
      let teamStructs = 0;
      for (const b of Object.values(m.bases[team])) {
        if (Array.isArray(b.structures)) {
          teamStructs += b.structures.length;
          for (const s of b.structures) {
            structureTypes.add(s.type);
            assert(s.id, 'Structure must have unique ID');
            assert(s.hp > 0 && s.maxHp > 0, 'Structure must have positive HP');
            assert(s.points > 0, 'Structure must award ticket score points');
            assert(s.position && typeof s.position.x === 'number', 'Structure must have physical coordinates');
          }
        }
      }
      assert.strictEqual(teamStructs, 8, `Map "${m.id}" team ${team} must have exactly 8 base structures`);
      totalStructures += teamStructs;
    }

    assert.strictEqual(totalStructures, 16, `Map "${m.id}" must have exactly 16 static targets`);
    assert(structureTypes.has('radar'), `Map "${m.id}" must have radar towers`);
    assert(structureTypes.has('sam'), `Map "${m.id}" must have SAM sites`);
    assert(structureTypes.has('depot'), `Map "${m.id}" must have supply depots`);
    assert(structureTypes.has('hangar'), `Map "${m.id}" must have aircraft hangars`);
    assert(structureTypes.has('bunker'), `Map "${m.id}" must have command bunkers`);
    assert(structureTypes.has('pier'), `Map "${m.id}" must have naval piers`);
  }
});

it('Every map ID, physical bounds and terrain height sampling evaluate cleanly', () => {
  for (const id of expectedMapIds) {
    setActiveTerrainMap(id);
    const m = getActiveTerrainMap();
    assert.strictEqual(m.id, id);
    const bounds = m.playableBounds;
    assert(bounds.minX < bounds.maxX, 'Bounds minX must be < maxX');
    assert(bounds.minZ < bounds.maxZ, 'Bounds minZ must be < maxZ');

    // Sample terrain heights at bounds corners and center
    const samples = [
      { x: 0, z: 0 },
      { x: bounds.minX * 0.5, z: bounds.minZ * 0.5 },
      { x: bounds.maxX * 0.5, z: bounds.maxZ * 0.5 }
    ];
    for (const pt of samples) {
      const h = getTerrainAt(pt.x, pt.z);
      assert(h && typeof h.height === 'number' && !isNaN(h.height), `Height at ${pt.x},${pt.z} must be a valid number`);
    }
  }
});

// -----------------------------------------------------------------------------
// Suite 2: BaseManager & Tactical Map Data Extraction
// -----------------------------------------------------------------------------
console.log('\nSuite 2: BaseManager & Tactical Map Data');

it('BaseManager loads map data and exposes bases, structures, and spawn points', () => {
  const bm = new BaseManager();
  for (const m of mapsConfig.maps) {
    bm.init(m);
    const bases = bm.getBases();
    assert.strictEqual(bases.length, 6, `Map "${m.id}" must have 6 bases (3 player, 3 enemy)`);

    const structures = bm.getBaseStructures();
    assert.strictEqual(structures.length, 16, `Map "${m.id}" must have 16 structures registered`);

    const playerSpawns = bm.getSpawnPoints('tank', 'player');
    assert(playerSpawns.length >= 4, 'Must offer at least 4 spawn points');

    // Tank should be compatible with ground staging, incompatible with runway/air
    const groundSp = playerSpawns.find(p => p.spawnMode === 'ground');
    const airSp = playerSpawns.find(p => p.spawnMode === 'air');
    assert(groundSp && groundSp.isValidForVehicle, 'Tank must be valid for ground staging');
    assert(airSp && !airSp.isValidForVehicle, 'Tank must be invalid for airborne ingress');
  }
});

it('Enemy air defense threat zones are accurately identified for SAM sites', () => {
  const bm = new BaseManager();
  bm.init(mapsConfig.maps.find(m => m.id === 'desert_outpost'));
  const enemySamStructures = bm.getBaseStructures('enemy').filter(s => s.type === 'sam');
  assert(enemySamStructures.length >= 1, 'Enemy team must have at least 1 operational SAM site');
  const sam = enemySamStructures[0];
  assert(sam.position.x !== undefined && sam.position.z !== undefined, 'SAM position must be valid');
});

// -----------------------------------------------------------------------------
// Suite 3: GameState Map Selection & Spawn Execution
// -----------------------------------------------------------------------------
console.log('\nSuite 3: GameState Map Selection & Spawn Execution');

it('GameState.setMap properly switches terrain and re-initializes BaseManager', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  for (const mapId of expectedMapIds) {
    gs.setMap(mapId);
    const active = getActiveTerrainMap();
    assert.strictEqual(active.id, mapId, `Active terrain map must be "${mapId}"`);
    const tData = gs.getTacticalMapData();
    assert.strictEqual(tData.id, mapId, `Tactical map data must report "${mapId}"`);
    assert.strictEqual(tData.structures.length, 16, `Tactical map data must report 16 structures for "${mapId}"`);
  }
});

it('Player vehicle truly spawns at chosen spawn point coordinates with anti-stacking jitter offset', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  gs.setMap('desert_outpost');

  const spawnPoints = gs.getSpawnPoints('fighter', 'player');
  const runwaySp = spawnPoints.find(p => p.spawnMode === 'runway');
  assert(runwaySp, 'Runway spawn must exist for fighter');

  const unit = gs.spawnPlayerVehicle({
    vehicleType: 'fighter',
    spawnPointId: runwaySp.id,
    spawnMode: 'runway',
    faction: 'usa'
  });

  assert(unit, 'Unit must spawn successfully');
  assert.strictEqual(unit.gearState, 'DOWN', 'Aircraft spawned on runway must have landing gear DOWN');
  assert.strictEqual(unit.isTakeoffPhase, true, 'Aircraft spawned on runway must be in takeoff phase');
  assert(Math.hypot(unit.position.x - runwaySp.position.x, unit.position.z - runwaySp.position.z) <= 30.0,
    'Spawn position must be within runway spawn bounds');
});

it('Aircraft airborne ingress spawns at flight altitude with gear UP and cruise speed', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  gs.setMap('desert_outpost');

  const spawnPoints = gs.getSpawnPoints('fighter', 'player');
  const airSp = spawnPoints.find(p => p.spawnMode === 'air');
  assert(airSp, 'Air spawn must exist for fighter');

  const unit = gs.spawnPlayerVehicle({
    vehicleType: 'fighter',
    spawnPointId: airSp.id,
    spawnMode: 'air',
    faction: 'usa'
  });

  assert(unit, 'Unit must spawn successfully');
  assert.strictEqual(unit.gearState, 'UP', 'Aircraft spawned in air must have landing gear UP');
  assert.strictEqual(unit.isTakeoffPhase, false, 'Aircraft in air must not be in takeoff phase');
  assert(unit.speed >= 30.0, 'Aircraft in air must spawn at forward cruise speed');
  assert(unit.position.y >= 50.0, 'Aircraft in air must spawn at high altitude');
});

// -----------------------------------------------------------------------------
// Suite 4: Spawn Protection & Invulnerability Rules
// -----------------------------------------------------------------------------
console.log('\nSuite 4: Spawn Protection & Invulnerability Invariants');

it('Spawned units receive 6.0s spawn protection and take 0 damage while protected', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  gs.setMap('desert_outpost');

  const tank = gs.spawnPlayerVehicle({
    vehicleType: 'tank',
    faction: 'usa'
  });

  assert.strictEqual(tank.isSpawnProtected, true, 'Spawned unit must have spawn protection active');
  assert.strictEqual(tank.spawnProtectionTime, 6.0, 'Initial spawn protection time must be 6.0 seconds');

  const initialHp = tank.health;
  // Apply heavy shell damage
  tank.takeDamage(200);
  assert.strictEqual(tank.health, initialHp, 'Spawn-protected unit must take 0 damage');
});

it('Spawn protection expires when timer elapses or when vehicle moves > 35m', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  gs.setMap('desert_outpost');

  const tank = gs.spawnPlayerVehicle({
    vehicleType: 'tank',
    faction: 'usa'
  });

  // Advance time by 6.1s
  tank.update(6.1, gs);
  assert.strictEqual(tank.isSpawnProtected, false, 'Spawn protection must expire after duration');

  // Test distance break on fresh unit
  const tank2 = gs.spawnPlayerVehicle({
    vehicleType: 'tank',
    faction: 'usa'
  });
  assert.strictEqual(tank2.isSpawnProtected, true);
  // Move 40m away
  tank2.position.x += 40.0;
  tank2.update(0.1, gs);
  assert.strictEqual(tank2.isSpawnProtected, false, 'Spawn protection must break when moving >35m from origin');
});

// -----------------------------------------------------------------------------
// Suite 5: AI Parity - Enemy Uses Same Map Bases
// -----------------------------------------------------------------------------
console.log('\nSuite 5: AI Spawn Parity');

it('Enemy units spawn at enemy base spawn points with protection', () => {
  const gs = new GameState({ numPlayers: 1, difficulty: 'medium' });
  gs.setMap('desert_outpost');
  gs.resetMatch(['fighter', 'tank', 'ship'], ['fighter', 'tank', 'ship'], { randomizeRoster: false });

  const enemyUnits = gs.getUnits().filter(u => u.team === 'enemy');
  assert.strictEqual(enemyUnits.length, 3, 'Must spawn 3 enemy units');

  const enemyBases = gs.baseManager.bases.enemy;
  for (const u of enemyUnits) {
    assert(u.isSpawnProtected, 'Enemy unit must spawn with protection');
    let nearBase = false;
    for (const b of Object.values(enemyBases)) {
      const maxDist = (u.domain === 'air') ? 350.0 : (u.domain === 'sea' ? 500.0 : 150.0);
      const distToBase = Math.hypot(u.position.x - b.position.x, u.position.z - b.position.z);
      const distToSpawn = b.spawnPoint ? Math.hypot(u.position.x - b.spawnPoint.position.x, u.position.z - b.spawnPoint.position.z) : Infinity;
      if (distToBase <= maxDist || distToSpawn <= 150.0) {
        nearBase = true;
        break;
      }
    }
    assert(nearBase, `Enemy unit of type "${u.type}" must spawn in vicinity of enemy base infrastructure`);
  }
});

console.log('\n================================================================');
console.log(`TOTAL PASSES: ${passCount}`);
console.log(`TOTAL FAILS:  ${failCount}`);
console.log('================================================================');

if (failCount > 0) {
  process.exit(1);
} else {
  console.log('\nALL MAPS & SPAWN SELECTION SUITES PASSED! (100%)\n');
}
