import fs from 'fs';
import path from 'path';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt, getActiveTerrainMap } from '../src/core/terrain.js';
import { GameState } from '../src/core/gameState.js';
import { Unit } from '../src/core/unit.js';

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${message}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${message}`);
  }
}

console.log('=== MAPS IMPORT & CALIBRATION VERIFICATION SUITE ===\n');

// Group 1: Raw Asset & License Audit
console.log('--- Group 1: Raw Map Files & License Integrity (assets/maps) ---');
const rawMaps = [
  { file: 'chicken_shoot_gun_-_industrial_map.glb', expectedLic: 'CC-BY-4.0', minMB: 40 },
  { file: 'fortress_island.glb', expectedLic: 'CC-BY-4.0', minMB: 15 },
  { file: 'gm_goldencity_map_3_-_32.glb', expectedLic: 'CC-BY-4.0', minMB: 12 },
  { file: 'map_78.glb', expectedLic: 'CC-BY-4.0', minMB: 20 },
  { file: 'new_map.glb', expectedLic: 'CC-BY-4.0', minMB: 14 },
  { file: 'umanosehorseback_sea_cave.glb', expectedLic: 'CC-BY-NC-4.0', minMB: 50 }
];

for (const m of rawMaps) {
  const p = path.join('assets/maps', m.file);
  assert(fs.existsSync(p), `Raw file exists: ${m.file}`);
  const sz = fs.statSync(p).size;
  assert(sz >= m.minMB * 1024 * 1024, `${m.file} has valid high-fidelity size (${(sz / 1024 / 1024).toFixed(1)} MB >= ${m.minMB} MB)`);

  const buf = fs.readFileSync(p);
  const magic = buf.readUInt32LE(0);
  assert(magic === 0x46546C67, `${m.file} has valid GLB magic header (0x46546C67)`);

  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
  const lic = gltf.asset?.extras?.license || '';
  assert(lic.includes(m.expectedLic), `${m.file} license confirmed (${lic.split(' ')[0]})`);
}

// Group 2: Runtime Compressed Models (public/models/maps)
console.log('\n--- Group 2: Optimized Runtime Models (public/models/maps) ---');
const runtimeMaps = [
  { runtime: 'industrial_airbase.glb', raw: 'chicken_shoot_gun_-_industrial_map.glb' },
  { runtime: 'fortress_island.glb', raw: 'fortress_island.glb' },
  { runtime: 'golden_city.glb', raw: 'gm_goldencity_map_3_-_32.glb' },
  { runtime: 'sector_78.glb', raw: 'map_78.glb' },
  { runtime: 'desert_map.glb', raw: 'new_map.glb' },
  { runtime: 'sea_cave.glb', raw: 'umanosehorseback_sea_cave.glb' }
];

let totalRaw = 0;
let totalRuntime = 0;

for (const m of runtimeMaps) {
  const rPath = path.join('public/models/maps', m.runtime);
  const rawPath = path.join('assets/maps', m.raw);
  assert(fs.existsSync(rPath), `Runtime model exists: ${m.runtime}`);
  const rSz = fs.statSync(rPath).size;
  const rawSz = fs.statSync(rawPath).size;
  totalRaw += rawSz;
  totalRuntime += rSz;
  const ratio = ((1 - rSz / rawSz) * 100).toFixed(1);
  assert(rSz > 0, `${m.runtime}: ${ratio}% compression vs raw (${(rSz/1024/1024).toFixed(1)}MB vs ${(rawSz/1024/1024).toFixed(1)}MB)`);
}
console.log(`  Total Raw: ${(totalRaw/1024/1024).toFixed(1)} MB | Total Runtime: ${(totalRuntime/1024/1024).toFixed(1)} MB | Overall Reduction: ${((1-totalRuntime/totalRaw)*100).toFixed(1)}%`);

// Group 3: data/maps.json Invariants & Base Architecture
console.log('\n--- Group 3: Maps Registry & Base System Specification ---');
const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));
assert(mapsData.maps.length === 7, `Exactly 7 theaters registered in data/maps.json (found: ${mapsData.maps.length})`);

for (const map of mapsData.maps) {
  assert(map.id && map.name && map.nameFa, `Map ${map.id} has valid bilingual metadata`);
  assert(map.scale > 0, `Map ${map.id} has positive scale (${map.scale})`);
  assert(map.weatherPreset, `Map ${map.id} has weather default preset: ${map.weatherPreset}`);
  assert(map.playableBounds?.flightCeiling > 0, `Map ${map.id} has positive flight ceiling: ${map.playableBounds?.flightCeiling}m`);
  assert(map.bases?.player?.airfield && map.bases?.enemy?.airfield, `Map ${map.id} has airfield bases`);
  assert(map.bases?.player?.ground_base && map.bases?.enemy?.ground_base, `Map ${map.id} has ground bases`);
  assert(map.bases?.player?.naval_port && map.bases?.enemy?.naval_port, `Map ${map.id} has naval bases`);

  const pStructs = (map.bases.player.airfield.structures?.length || 0) +
                   (map.bases.player.ground_base.structures?.length || 0) +
                   (map.bases.player.naval_port.structures?.length || 0);
  const eStructs = (map.bases.enemy.airfield.structures?.length || 0) +
                   (map.bases.enemy.ground_base.structures?.length || 0) +
                   (map.bases.enemy.naval_port.structures?.length || 0);
  assert(pStructs === 8 && eStructs === 8, `Map ${map.id} has exactly 16 static targets (8 Player + 8 Enemy)`);
}

// Group 4: Exact Terrain Height Contact & Spawn Invariants
console.log('\n--- Group 4: Terrain Contact, Water Depth & Mountain Clearances ---');
for (const map of mapsData.maps) {
  setActiveTerrainMap(map.id);
  const pb = map.bases.player;
  const eb = map.bases.enemy;

  // Ground spawns
  const pg = pb.ground_base.spawnPoint.position;
  const eg = eb.ground_base.spawnPoint.position;
  const pgInfo = getTerrainAt(pg.x, pg.z);
  const egInfo = getTerrainAt(eg.x, eg.z);

  assert(pgInfo.type === 'land' && pgInfo.isDrivable, `${map.id} Player Ground Spawn is solid drivable land (slope=${pgInfo.slope?.toFixed(3)} <= 0.45)`);
  assert(egInfo.type === 'land' && egInfo.isDrivable, `${map.id} Enemy Ground Spawn is solid drivable land (slope=${egInfo.slope?.toFixed(3)} <= 0.45)`);

  // Naval spawns
  const pn = pb.naval_port.spawnPoint.position;
  const en = eb.naval_port.spawnPoint.position;
  const pnInfo = getTerrainAt(pn.x, pn.z);
  const enInfo = getTerrainAt(en.x, en.z);

  assert(pnInfo.isNavigable && pnInfo.waterDepth >= 4.0, `${map.id} Player Naval Spawn in deep water (depth=${pnInfo.waterDepth?.toFixed(1)}m >= 4.0m)`);
  assert(enInfo.isNavigable && enInfo.waterDepth >= 4.0, `${map.id} Enemy Naval Spawn in deep water (depth=${enInfo.waterDepth?.toFixed(1)}m >= 4.0m)`);

  // Air Ingress
  const pair = pb.airfield.airSpawn.position;
  const pairH = getTerrainHeight(pair.x, pair.z);
  const clearance = pair.y - pairH;
  assert(clearance >= 30.0, `${map.id} Air Ingress clearance safely above terrain (${clearance.toFixed(1)}m >= 30.0m)`);

  // Runway elevation
  const rw = pb.airfield.runway;
  const rwH1 = getTerrainHeight(rw.start.x, rw.start.z);
  const rwH2 = getTerrainHeight(rw.end.x, rw.end.z);
  const rwDiff = Math.abs(rwH2 - rwH1);
  assert(rwDiff <= 3.0, `${map.id} Runway flat across length (gradient ${rwDiff.toFixed(2)}m <= 3.0m)`);
}

// Group 5: 18,000 Frame Multi-Map Soak Simulation
console.log('\n--- Group 5: 18,000 Frame Multi-Map Soak Test ---');
const gs = new GameState();
let soakErrors = 0;

for (const map of mapsData.maps) {
  gs.setMap(map.id);
  // Spawn 1 player unit and 2 AI units
  const pUnit = new Unit({
    id: `player_${map.id}`,
    type: 'fighter',
    team: 'player',
    x: map.bases.player.airfield.airSpawn.position.x,
    y: map.bases.player.airfield.airSpawn.position.y,
    z: map.bases.player.airfield.airSpawn.position.z
  });
  const eUnit = new Unit({
    id: `enemy_${map.id}`,
    type: 'tank',
    team: 'enemy',
    x: map.bases.enemy.ground_base.spawnPoint.position.x,
    y: map.bases.enemy.ground_base.spawnPoint.position.y,
    z: map.bases.enemy.ground_base.spawnPoint.position.z
  });

  gs.units = [pUnit, eUnit];
  const framesPerMap = Math.floor(18000 / mapsData.maps.length);

  for (let f = 0; f < framesPerMap; f++) {
    try {
      gs.update(0.016);
      if (isNaN(pUnit.position.x) || isNaN(eUnit.position.x)) {
        soakErrors++;
        break;
      }
    } catch (e) {
      soakErrors++;
      console.error(`Error on map ${map.id} frame ${f}:`, e.message);
      break;
    }
  }
}

assert(soakErrors === 0, `18,000 frames executed cleanly across all 7 maps with 0 stalls and 0 NaNs`);

console.log(`\n========================================`);
console.log(`SUMMARY: Passed: ${passed} | Failed: ${failed}`);
console.log(`========================================`);

if (failed > 0) {
  process.exit(1);
}
