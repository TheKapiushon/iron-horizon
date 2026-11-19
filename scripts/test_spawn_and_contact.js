/**
 * Iron Horizon - Automated Verification Suite: Spawn Distances & Sensor-Gated Engagement
 *
 * Requirements:
 * 1. Spawn zones: friendly and enemy spawn zones placed far apart (>= 60% of longest axis).
 *    Enforce distance in data/maps.json and test all 7 maps.
 * 2. Opening phase: AI starts in deploy/advance state according to doctrine.
 * 3. Engagement starts only after contact (sensors or weapon range). No unit attacks what it cannot see.
 * 4. Sensible positioning for type (ships in open water, tanks on drivable ground, SAM on high ground, aircraft at cruise altitude).
 *    No clustering or standing on top of each other.
 * 5. Simulate 60s and assert:
 *    - First contact happens after a minimum time and distance.
 *    - No combat in the first N seconds (N >= 10s).
 *    - Units spread out at t=0 (no clustering).
 *    - Player is not placed inside enemy range at t=0.
 */

import assert from 'assert';
import fs from 'fs';
import { GameState } from '../src/core/gameState.js';
import { EnemyAI } from '../src/ai/enemyAI.js';
import { navGrid } from '../src/ai/navGrid.js';
import { setActiveTerrainMap, getTerrainAt, getTerrainHeight } from '../src/core/terrain.js';

console.log('================================================================================');
console.log('🧪 TEST: SPAWN ZONES, ANTI-CLUSTERING & SENSOR-GATED ENGAGEMENT VERIFICATION');
console.log('================================================================================\n');

// -----------------------------------------------------------------------------
// TEST 1: MAPS CONFIGURATION & MINIMUM SPAWN DISTANCES (ALL 7 MAPS)
// -----------------------------------------------------------------------------
console.log('▶ [TEST 1] Verifying data/maps.json minSpawnDistance (>= 60% max axis on all 7 maps)...');
const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));
assert.ok(Array.isArray(mapsData.maps) && mapsData.maps.length >= 7, 'Must have at least 7 maps');

for (const m of mapsData.maps) {
  const maxAxis = Math.max(m.size.width, m.size.depth);
  const minExpected = Math.round(maxAxis * 0.6);

  assert.ok(m.minSpawnDistanceRatio >= 0.6, `Map ${m.id} minSpawnDistanceRatio must be >= 0.6`);
  assert.ok(m.minSpawnDistance >= minExpected, `Map ${m.id} minSpawnDistance (${m.minSpawnDistance}m) must be >= 60% max axis (${minExpected}m)`);

  // Check land spawn distance
  const pLand = m.spawnPoints?.player?.land;
  const eLand = m.spawnPoints?.enemy?.land;
  assert.ok(pLand && eLand, `Map ${m.id} must define player and enemy land spawns`);
  const dLand = Math.hypot(pLand.x - eLand.x, pLand.z - eLand.z);
  assert.ok(dLand >= m.minSpawnDistance, `Map ${m.id} land spawn distance ${dLand.toFixed(1)}m must be >= ${m.minSpawnDistance}m`);

  // Check sea spawn distance
  const pSea = m.spawnPoints?.player?.sea;
  const eSea = m.spawnPoints?.enemy?.sea;
  assert.ok(pSea && eSea, `Map ${m.id} must define player and enemy sea spawns`);
  const dSea = Math.hypot(pSea.x - eSea.x, pSea.z - eSea.z);
  assert.ok(dSea >= m.minSpawnDistance, `Map ${m.id} sea spawn distance ${dSea.toFixed(1)}m must be >= ${m.minSpawnDistance}m`);

  // Check air spawn distance
  const pAir = m.spawnPoints?.player?.air;
  const eAir = m.spawnPoints?.enemy?.air;
  assert.ok(pAir && eAir, `Map ${m.id} must define player and enemy air spawns`);
  const dAir = Math.hypot(pAir.x - eAir.x, pAir.z - eAir.z);
  assert.ok(dAir >= m.minSpawnDistance, `Map ${m.id} air spawn distance ${dAir.toFixed(1)}m must be >= ${m.minSpawnDistance}m`);

  // Check bases ground base distance
  const pGb = m.bases?.player?.ground_base?.spawnPoint?.position;
  const eGb = m.bases?.enemy?.ground_base?.spawnPoint?.position;
  assert.ok(pGb && eGb, `Map ${m.id} must define player and enemy ground bases`);
  const dGb = Math.hypot(pGb.x - eGb.x, pGb.z - eGb.z);
  assert.ok(dGb >= m.minSpawnDistance, `Map ${m.id} ground base distance ${dGb.toFixed(1)}m must be >= ${m.minSpawnDistance}m`);

  console.log(`  ✓ Map: ${m.id.padEnd(20)} | MaxAxis: ${maxAxis}m | MinDist: ${m.minSpawnDistance}m | Land: ${dLand.toFixed(1)}m | Sea: ${dSea.toFixed(1)}m | Air: ${dAir.toFixed(1)}m`);
}
console.log('✔ [TEST 1 PASSED] All 7 maps enforce >= 60% spawn separation!\n');

// -----------------------------------------------------------------------------
// TEST 2: UNIT PLACEMENT, SENSIBLE DOMAIN ASSIGNMENT & DE-CLUSTERING AT t = 0
// -----------------------------------------------------------------------------
console.log('▶ [TEST 2] Verifying sensible positions and de-clustering across maps...');
for (const testMapId of ['procedural_island', 'desert_outpost', 'fortress_island']) {
  const gameState = new GameState();
  gameState.setMap(testMapId);
  navGrid.initGrid(testMapId);

  const enemyAI = new EnemyAI();
  gameState.resetMatch(['fighter', 'tank', 'ship'], ['fighter', 'tank', 'ship'], { randomizeRoster: false });
  enemyAI.startNewMatch({ difficultyId: 'medium', randomizeRoster: false }, gameState);

  const units = gameState.getUnits();
  assert.equal(units.length, 6, `Map ${testMapId} should spawn 6 units`);

  // 1. Sensible positions per unit type
  for (const u of units) {
    const t = getTerrainAt(u.position.x, u.position.z);
    if (u.domain === 'land') {
      if (!t.isDrivable && t.slope >= 0.60) {
        console.log('FAILING UNIT:', u.id, u.team, u.type, 'domain:', u.domain, 'pos:', u.position, 'terrain:', t);
      }
      assert.ok(t.type === 'land', `Land unit ${u.id} must be on land (got ${t.type})`);
      assert.ok(t.isDrivable || t.slope < 0.60, `Land unit ${u.id} must be on drivable terrain`);
    } else if (u.domain === 'sea') {
      assert.ok(t.type === 'sea' || t.waterDepth >= 2.5, `Sea unit ${u.id} must be in open water (depth: ${t.waterDepth}m)`);
    } else if (u.domain === 'air') {
      assert.ok(u.position.y >= 35.0, `Air unit ${u.id} must spawn at cruise altitude (y: ${u.position.y}m)`);
    }
  }

  // 2. Intra-team de-clustering: No two units within the same team can overlap (dist >= 15m)
  const players = units.filter(u => u.team === 'player');
  const enemies = units.filter(u => u.team === 'enemy');

  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const d = Math.hypot(players[i].position.x - players[j].position.x, players[i].position.z - players[j].position.z);
      assert.ok(d >= 15.0, `Player units ${players[i].id} and ${players[j].id} clustered too close: ${d.toFixed(1)}m < 15m`);
    }
  }
  for (let i = 0; i < enemies.length; i++) {
    for (let j = i + 1; j < enemies.length; j++) {
      const d = Math.hypot(enemies[i].position.x - enemies[j].position.x, enemies[i].position.z - enemies[j].position.z);
      assert.ok(d >= 15.0, `Enemy units ${enemies[i].id} and ${enemies[j].id} clustered too close: ${d.toFixed(1)}m < 15m`);
    }
  }

  // 3. Player is not placed inside enemy weapon range at t=0
  for (const p of players) {
    for (const e of enemies) {
      const d = Math.hypot(p.position.x - e.position.x, p.position.z - e.position.z);
      const maxAxis = Math.max(gameState.activeMap?.size?.width || 200, gameState.activeMap?.size?.depth || 200);
      const enemyWeaponRange = (e.getActiveWeapon ? e.getActiveWeapon()?.range : e.attackRange) || 55;
      const minSafeDist = maxAxis < 500 ? (maxAxis * 0.6) : (enemyWeaponRange + 30);
      assert.ok(d >= minSafeDist, `Player ${p.id} placed inside enemy ${e.id} range at t=0! Dist: ${d.toFixed(1)}m, MinSafe: ${minSafeDist}m`);
    }
  }

  console.log(`  ✓ Map: ${testMapId.padEnd(20)} | All 6 units sensibly positioned & de-clustered!`);
}
console.log('✔ [TEST 2 PASSED] Sensible positioning, intra-team spread & zero spawn-camping verified!\n');

// -----------------------------------------------------------------------------
// TEST 3: 60-SECOND SIMULATION: NO COMBAT IN FIRST N SECONDS & GATED CONTACT
// -----------------------------------------------------------------------------
console.log('▶ [TEST 3] Running 60.0s simulation @ 60Hz (3,600 ticks) on desert_outpost (Sinai Gulf)...');

const simMapId = 'desert_outpost';
const gameState = new GameState();
gameState.setMap(simMapId);
navGrid.initGrid(simMapId);

const enemyAI = new EnemyAI();
gameState.resetMatch(['fighter', 'tank', 'ship'], ['fighter', 'tank', 'ship'], { randomizeRoster: false });
enemyAI.startNewMatch({ difficultyId: 'medium', randomizeRoster: false }, gameState);

const FIXED_DT = 1 / 60;
const DURATION_SEC = 60;
const TOTAL_TICKS = DURATION_SEC * 60;
const NO_COMBAT_GRACE_PERIOD_SEC = 30.0; // N = 30 seconds strict grace
const MIN_FIRST_CONTACT_TIME_SEC = 30.0; // No contact permitted in first 30 seconds
const MIN_FIRST_CONTACT_DIST_METERS = 40.0;

let firstProjectileTick = null;
let firstDamageTick = null;
let projectileCountAtGrace = 0;
let thisRecorded = false;
let initialHpSum = 0;
for (const u of gameState.getUnits()) initialHpSum += u.health;

for (let tick = 1; tick <= TOTAL_TICKS; tick++) {
  const simTime = tick * FIXED_DT;

  gameState.update(FIXED_DT);
  enemyAI.update(FIXED_DT, gameState);
  if (gameState.hasFirstContact && !thisRecorded) {
    console.log(`  [SIMULATION] First contact occurred at tick ${tick} (t=${simTime.toFixed(2)}s, dist=${gameState.firstContactDistance?.toFixed(1)}m)`);
    thisRecorded = true;
  }

  // Track projectiles
  if (gameState.projectiles.length > 0 && firstProjectileTick === null) {
    firstProjectileTick = tick;
  }

  // Track damage
  let currentHpSum = 0;
  for (const u of gameState.getUnits()) currentHpSum += u.health;
  if (currentHpSum < initialHpSum && firstDamageTick === null) {
    firstDamageTick = tick;
  }

  if (simTime <= NO_COMBAT_GRACE_PERIOD_SEC) {
    projectileCountAtGrace += gameState.projectiles.length;
    assert.equal(gameState.projectiles.length, 0, `Combat occurred prematurely at t=${simTime.toFixed(2)}s (tick ${tick})!`);
    assert.equal(currentHpSum, initialHpSum, `Damage dealt prematurely at t=${simTime.toFixed(2)}s!`);
  }

  // Verify opening phase states
  if (tick === 60) { // t = 1.0s
    for (const u of gameState.getUnits()) {
      if (u.team === 'enemy') {
        const aiState = u.aiState;
        assert.ok(
          aiState === 'defensive_cap' || aiState === 'recon_patrol' || aiState === 'patrolling' ||
          aiState === 'advancing_routes' || aiState === 'defensive_line' || aiState === 'sam_umbrella' ||
          aiState === 'naval_transit' || aiState === 'naval_patrol' || aiState === 'searching',
          `Enemy unit ${u.id} must be in opening deploy/advance state at t=1.0s (got: ${aiState})`
        );
      }
    }
  }
}

const firstShotTime = firstProjectileTick ? (firstProjectileTick * FIXED_DT) : null;
const firstDamageTime = firstDamageTick ? (firstDamageTick * FIXED_DT) : null;

console.log(`\n[SIMULATION RESULTS: 60s @ 60Hz]`);
console.log(`  • First Contact Recorded:      ${gameState.hasFirstContact ? 'YES' : 'NO'}`);
if (gameState.hasFirstContact) {
  console.log(`    - Time of First Contact:     ${gameState.firstContactTime.toFixed(2)}s`);
  console.log(`    - Distance at First Contact: ${gameState.firstContactDistance.toFixed(1)}m`);
  console.log(`    - Contact Units:             ${gameState.firstContactUnits.unitA} vs ${gameState.firstContactUnits.unitB}`);
}
console.log(`  • First Projectile Fired:      ${firstShotTime ? firstShotTime.toFixed(2) + 's' : 'None'}`);
console.log(`  • First Damage Dealt:          ${firstDamageTime ? firstDamageTime.toFixed(2) + 's' : 'None'}`);

// Assertions:
assert.ok(firstShotTime === null || firstShotTime >= NO_COMBAT_GRACE_PERIOD_SEC, `No weapon fire allowed in first ${NO_COMBAT_GRACE_PERIOD_SEC}s (fired at ${firstShotTime}s)`);
assert.ok(firstDamageTime === null || firstDamageTime >= NO_COMBAT_GRACE_PERIOD_SEC, `No damage allowed in first ${NO_COMBAT_GRACE_PERIOD_SEC}s (damaged at ${firstDamageTime}s)`);
assert.ok(gameState.hasFirstContact, 'First contact must occur during the 60s match');
assert.ok(gameState.firstContactTime >= MIN_FIRST_CONTACT_TIME_SEC, `First contact must occur after deployment movement (got ${gameState.firstContactTime}s, min required: ${MIN_FIRST_CONTACT_TIME_SEC}s)`);
assert.ok(gameState.firstContactDistance >= MIN_FIRST_CONTACT_DIST_METERS, `First contact distance must be >= ${MIN_FIRST_CONTACT_DIST_METERS}m (got ${gameState.firstContactDistance}m)`);

console.log('\n✔ [TEST 3 PASSED] 60-second headless simulation satisfied all timing & contact invariants!');
console.log('================================================================================');
console.log('🎉 ALL SPAWN & CONTACT ENFORCEMENT TESTS PASSED PERFECTLY!');
console.log('================================================================================\n');
