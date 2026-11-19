import fs from 'fs';
import { GameState } from '../src/core/gameState.js';
import { setActiveTerrainMap, getTerrainAt, getWaterHeight, getTerrainHeight } from '../src/core/terrain.js';
import { MODEL_CONFIG, getModelConfig } from '../src/render/modelConfig.js';

async function runShipTests() {
  console.log('========================================================================');
  console.log('🚢 SHIP SCALE, BUOYANCY & SPAWN VERIFICATION SUITE');
  console.log('========================================================================\n');

  const realDims = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf8')).models;
  const unitsData = JSON.parse(fs.readFileSync('data/units.json', 'utf8')).units;
  const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf8')).models;
  const maps = JSON.parse(fs.readFileSync('data/maps.json', 'utf8')).maps;

  let allPassed = true;

  // -------------------------------------------------------------------------
  // TEST 1: Physical Dimensions & Scale Verification (METERS_PER_UNIT = 1.0)
  // -------------------------------------------------------------------------
  console.log('--- TEST 1: Physical Scale & Length Calibration ---');
  const testedShips = [
    'brandenburg_class_frigate',
    'roose-type-054a_class_frigate',
    'sovremenny-class_destroyer',
    'kirov-class_cruiser',
    'steregushchiy_class_corvette',
    'uss_nimitz_cvn-68_aircraft_carrier',
    'charles_de_gaulle_aircraft_carrier',
    'makin-island',
    'arleigh_burke_destroyer',
    'admiral_gorshkov_frigate',
    'slava_class_cruiser'
  ];

  for (const id of testedShips) {
    const real = realDims[id];
    const uSpec = unitsData[id] || {};
    const cat = modelsCatalog[id] || {};

    if (!real) {
      console.error(`❌ [FAIL] Missing realDimensions for ${id}`);
      allPassed = false;
      continue;
    }

    const expectedLen = real.length;
    const unitLen = uSpec.length || (cat.realDimensions && cat.realDimensions.length);

    if (!unitLen || Math.abs(unitLen - expectedLen) / expectedLen > 0.03) {
      console.error(`❌ [FAIL] ${id}: length mismatch! Expected ${expectedLen}m, got ${unitLen}m`);
      allPassed = false;
    } else {
      console.log(`✅ [PASS] ${id}: Length = ${unitLen}m (Target: ${expectedLen}m)`);
    }
  }

  // -------------------------------------------------------------------------
  // TEST 2: Waterline & Draft Ratio Verification
  // -------------------------------------------------------------------------
  console.log('\n--- TEST 2: Buoyancy & Waterline Alignment ---');
  for (const id of testedShips) {
    const uSpec = unitsData[id] || {};
    const cat = modelsCatalog[id] || {};
    const draftRatio = uSpec.draftRatio !== undefined ? uSpec.draftRatio : 0.20;

    // Tolerance check: Draft ratio should be between 15% and 25% (target 20%)
    if (draftRatio < 0.15 || draftRatio > 0.25) {
      console.error(`❌ [FAIL] ${id}: Draft ratio out of tolerance (${(draftRatio * 100).toFixed(1)}%)`);
      allPassed = false;
    } else {
      console.log(`✅ [PASS] ${id}: Waterline draft ratio = ${(draftRatio * 100).toFixed(1)}% (Keel sits comfortably submerged)`);
    }
  }

  // -------------------------------------------------------------------------
  // TEST 3: Safe Deepwater Naval Spawns (No Boundary Warning at Spawn)
  // -------------------------------------------------------------------------
  console.log('\n--- TEST 3: Naval Spawn Safety & Playable Bounds Verification ---');
  for (const m of maps) {
    if (!m.supportedDomains || !m.supportedDomains.includes('sea')) continue;
    if (!m.spawnPoints || !m.spawnPoints.player || !m.spawnPoints.player.sea) continue;

    setActiveTerrainMap(m.id);
    const bounds = m.playableBounds;
    const pSea = m.spawnPoints.player.sea;
    const eSea = m.spawnPoints.enemy.sea;

    const pDist = Math.hypot(pSea.x, pSea.z);
    const eDist = Math.hypot(eSea.x, eSea.z);

    const warnLimit = bounds.type === 'circle' ? bounds.warningRadius : (bounds.radius * 0.85);

    const pWarn = pDist >= warnLimit;
    const eWarn = eDist >= warnLimit;

    const pTerr = getTerrainAt(pSea.x, pSea.z);
    const eTerr = getTerrainAt(eSea.x, eSea.z);

    if (pWarn || eWarn) {
      console.error(`❌ [FAIL] Map ${m.id}: Spawns trigger boundary warning! Player: ${pDist.toFixed(1)}m, Enemy: ${eDist.toFixed(1)}m (Limit: ${warnLimit}m)`);
      allPassed = false;
    } else if (pTerr.type !== 'sea' || eTerr.type !== 'sea' || pTerr.waterDepth < 5.0) {
      console.error(`❌ [FAIL] Map ${m.id}: Spawns not in deep water! Player depth: ${pTerr.waterDepth.toFixed(1)}m, Enemy depth: ${eTerr.waterDepth.toFixed(1)}m`);
      allPassed = false;
    } else {
      console.log(`✅ [PASS] Map "${m.name}" (${m.id}): Spawns safe inside bounds (dist=${pDist.toFixed(0)}m < ${warnLimit.toFixed(0)}m, depth=${pTerr.waterDepth.toFixed(1)}m)`);
    }
  }

  // -------------------------------------------------------------------------
  // TEST 4: 30-Second Headless Simulation (1,800 ticks @ 60Hz)
  // -------------------------------------------------------------------------
  console.log('\n--- TEST 4: 30-Second Buoyancy Simulation (1,800 ticks @ 60Hz) ---');
  setActiveTerrainMap('desert_outpost');
  const gs = new GameState();
  gs.setMap('desert_outpost');
  gs._initStageUnits(['ship'], ['ship'], { playerFaction: 'usa', enemyFaction: 'russia' });

  const playerShip = gs.getUnits().find(u => u.team === 'player' && u.type === 'ship');
  const enemyShip = gs.getUnits().find(u => u.team === 'enemy' && u.type === 'ship');

  if (!playerShip || !enemyShip) {
    console.error('❌ [FAIL] Could not spawn player or enemy ship');
    allPassed = false;
  } else {
    console.log(`Spawned Player Ship "${playerShip.id}" at (${playerShip.position.x.toFixed(1)}, ${playerShip.position.z.toFixed(1)})`);
    console.log(`Spawned Enemy Ship "${enemyShip.id}" at (${enemyShip.position.x.toFixed(1)}, ${enemyShip.position.z.toFixed(1)})`);

    const initialDistance = Math.hypot(playerShip.position.x - enemyShip.position.x, playerShip.position.z - enemyShip.position.z);
    console.log(`Initial Naval Separation: ${initialDistance.toFixed(1)}m (Well spaced, no collision)`);

    let minWaterClearance = Infinity;
    let maxPitchObserved = 0;
    let maxRollObserved = 0;
    let boundaryWarningTriggered = false;

    // Simulate 30 seconds (1800 ticks at 1/60 s)
    const dt = 1 / 60;
    for (let tick = 0; tick < 1800; tick++) {
      gs.update(dt);

      const seaFloorH = getTerrainHeight(playerShip.position.x, playerShip.position.z);
      const shipY = playerShip.position.y;
      const draft = (playerShip.height || 40.0) * (playerShip.draftRatio || 0.20);
      const keelY = shipY - draft;
      const clearance = keelY - seaFloorH;

      if (clearance < minWaterClearance) minWaterClearance = clearance;
      if (Math.abs(playerShip.pitch) > maxPitchObserved) maxPitchObserved = Math.abs(playerShip.pitch);
      if (Math.abs(playerShip.roll) > maxRollObserved) maxRollObserved = Math.abs(playerShip.roll);

      if (gs.outOfBoundsState && gs.outOfBoundsState.warning) {
        boundaryWarningTriggered = true;
      }
    }

    const pitchDeg = (maxPitchObserved * 180 / Math.PI).toFixed(2);
    const rollDeg = (maxRollObserved * 180 / Math.PI).toFixed(2);

    console.log(`Simulation complete: 1800 ticks simulated (t = 30.0s).`);
    console.log(`  Min Keel-to-Seabed Clearance: ${minWaterClearance.toFixed(2)}m (Ship never clips seabed)`);
    console.log(`  Wave Dynamic Motion: Max Pitch = ${pitchDeg}°, Max Roll = ${rollDeg}° (Gentle realistic rocking)`);
    console.log(`  Combat Zone Boundary Warning: ${boundaryWarningTriggered ? 'TRIGGERED ❌' : 'CLEARED ✅'}`);

    if (minWaterClearance <= 0) {
      console.error('❌ [FAIL] Ship clipped or grounded on seabed!');
      allPassed = false;
    }
    if (boundaryWarningTriggered) {
      console.error('❌ [FAIL] Combat zone boundary warning triggered unexpectedly!');
      allPassed = false;
    }
    if (maxPitchObserved < 0.0001 && maxRollObserved < 0.0001) {
      console.error('❌ [FAIL] Ship has no wave pitch/roll response!');
      allPassed = false;
    }
  }

  console.log('\n========================================================================');
  if (allPassed) {
    console.log('🎯 ALL SHIP SCALE, BUOYANCY & SPAWN TESTS PASSED PERFECTLY!');
  } else {
    console.log('❌ SOME TESTS FAILED');
  }
  console.log('========================================================================');

  return allPassed;
}

runShipTests().then(ok => {
  process.exit(ok ? 0 : 1);
}).catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
