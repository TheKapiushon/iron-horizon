const fs = require('fs');
const path = require('path');

console.log('================================================================');
console.log(' IRON HORIZON - REAL-WORLD SCALE MAPS & TERRAIN TEST SUITE');
console.log('================================================================');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    console.log(`  ✓ ${message}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    failed++;
  }
}

const mapsConfig = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));

// 1. Audit downloaded maps
console.log('\n[Group 1: Downloaded Map Assets & Registration]');
const rawMapsDir = 'D:/IronHorizon/assets/maps';
const expectedFiles = [
  'chicken_shoot_gun_-_industrial_map.glb',
  'fortress_island.glb',
  'gm_goldencity_map_3_-_32.glb',
  'map_78.glb',
  'new_map.glb',
  'umanosehorseback_sea_cave.glb'
];

expectedFiles.forEach(f => {
  const p = path.join(rawMapsDir, f);
  assert(fs.existsSync(p), `Raw downloaded map asset exists: ${f} (${(fs.statSync(p).size / 1024 / 1024).toFixed(1)} MB)`);
});

// 2. Map registration & Procedural fallback hiding
console.log('\n[Group 2: Playable Maps vs Procedural Debug Fallback]');
const proceduralMap = mapsConfig.maps.find(m => m.id === 'procedural_island');
assert(proceduralMap !== undefined, 'Procedural island is retained in maps catalog');
assert(proceduralMap.debugOnly === true && proceduralMap.hidden === true, 'Procedural island is strictly marked as debugOnly: true and hidden: true');

const playableMaps = mapsConfig.maps.filter(m => !m.debugOnly && !m.hidden);
assert(playableMaps.length === 6, `Exactly 6 playable maps exist in normal selection (found ${playableMaps.length})`);
assert(mapsConfig.defaultMap === 'desert_outpost', `Default map is a real downloaded map: ${mapsConfig.defaultMap}`);

// 3. Real-World Scale Calibration
console.log('\n[Group 3: Real-World Scale vs Vehicle Calibration (METERS_PER_UNIT = 1.0)]');
const VEHICLES = {
  frigate: 139.0, // Brandenburg class
  destroyer: 156.0, // Sovremenny class
  carrier: 333.0, // Nimitz class
  fighter: 19.4, // F-15 / Su-27
  tank: 9.77 // Abrams
};

playableMaps.forEach(map => {
  const R = map.playableBounds.radius;
  const diameter = R * 2;
  assert(diameter >= 5000, `${map.name}: combat zone diameter is real-world scale (${diameter}m >= 5000m)`);

  const destRatio = (VEHICLES.destroyer / R) * 100;
  assert(destRatio <= 5.5, `${map.name}: 156m destroyer is ${destRatio.toFixed(1)}% of combat radius (realistic naval scale)`);

  const carrierRatio = (VEHICLES.carrier / R) * 100;
  assert(carrierRatio <= 12.0, `${map.name}: 333m carrier fits with ample maneuvering room (${carrierRatio.toFixed(1)}% of R)`);

  const flightSecAtMach1 = R / 340.0;
  assert(flightSecAtMach1 >= 8.5, `${map.name}: Mach 1 jet takes ${flightSecAtMach1.toFixed(1)}s to fly from center to border (realistic combat airspace)`);
});

// 4. Precomputed Height Grids & Terrain Contact
console.log('\n[Group 4: Precomputed Height Grids & Terrain Contact]');
playableMaps.forEach(map => {
  const gridPath = `D:/IronHorizon/data/${map.id}_heights.json`;
  assert(fs.existsSync(gridPath), `Height grid exists for ${map.id} (${(fs.statSync(gridPath).size / 1024).toFixed(1)} KB)`);

  const grid = JSON.parse(fs.readFileSync(gridPath, 'utf8'));
  assert(grid.gridRes >= 128, `${map.id}: grid resolution is ${grid.gridRes}x${grid.gridRes}`);
  assert(grid.minX <= -2500 && grid.maxX >= 2500, `${map.id}: grid covers broad world bounds [${grid.minX}, ${grid.maxX}]`);

  // Verify Player Land Spawn
  const pLand = map.spawnPoints.player.land;
  assert(pLand.y >= map.seaLevel, `${map.id}: player land spawn is above sea level (y=${pLand.y}, seaLevel=${map.seaLevel})`);
  const distLand = Math.hypot(pLand.x, pLand.z);
  assert(distLand < map.playableBounds.radius * 0.75, `${map.id}: player land spawn is well inside boundary (${Math.round(distLand)}m < ${Math.round(map.playableBounds.radius * 0.75)}m)`);

  // Verify Player Sea Spawn
  const pSea = map.spawnPoints.player.sea;
  const distSea = Math.hypot(pSea.x, pSea.z);
  assert(distSea < map.playableBounds.radius * 0.85, `${map.id}: player sea spawn is inside boundary (${Math.round(distSea)}m)`);
  if (map.seaLevel >= 0.0) {
    assert(pSea.y === map.seaLevel, `${map.id}: naval spawn is at sea level y=${map.seaLevel}`);
  }

  // Verify Airfield Runway
  const af = map.bases?.player?.airfield;
  assert(af !== undefined && af.runway !== undefined, `${map.id}: airfield has defined runway`);
  if (af && af.runway) {
    assert(af.runway.length >= 1000, `${map.id}: runway length is ${af.runway.length}m (>= 1000m)`);
    assert(af.runway.width >= 50, `${map.id}: runway width is ${af.runway.width}m (>= 50m)`);
  }
});

// 5. Combat Zone Boundary Invariants
console.log('\n[Group 5: Combat Zone Boundary Invariants]');
playableMaps.forEach(map => {
  const b = map.playableBounds;
  assert(b.type === 'circle', `${map.id}: boundary type is circle`);
  assert(b.warningRadius < b.radius, `${map.id}: warning radius (${b.warningRadius}m) is inside boundary (${b.radius}m)`);
  assert(b.flightCeiling >= 1200, `${map.id}: flight ceiling is realistic (${b.flightCeiling}m >= 1200m)`);

  // Check all bases are inside playable bounds
  const checkBase = (team, bType) => {
    const base = map.bases?.[team]?.[bType];
    if (base && base.position) {
      const d = Math.hypot(base.position.x, base.position.z);
      assert(d < b.warningRadius, `${map.id} ${team} ${bType} at (${base.position.x}, ${base.position.z}) is inside warning perimeter (${Math.round(d)}m < ${b.warningRadius}m)`);
    }
  };

  checkBase('player', 'airfield');
  checkBase('player', 'ground_base');
  checkBase('player', 'naval_port');
  checkBase('enemy', 'airfield');
  checkBase('enemy', 'ground_base');
  checkBase('enemy', 'naval_port');
});

console.log('\n================================================================');
console.log(` RESULTS: ${passed} passed, ${failed} failed (${(passed / (passed + failed) * 100).toFixed(1)}%)`);
console.log('================================================================');

if (failed > 0) process.exit(1);
