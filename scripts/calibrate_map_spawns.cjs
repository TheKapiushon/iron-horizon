const fs = require('fs');
const path = require('path');

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

// Height grid loaders for elevation & domain check
const MAP_GRIDS = {
  desert_outpost: JSON.parse(fs.readFileSync('data/desert_map_heights.json', 'utf8')),
  industrial_airbase: JSON.parse(fs.readFileSync('data/industrial_airbase_heights.json', 'utf8')),
  fortress_island: JSON.parse(fs.readFileSync('data/fortress_island_heights.json', 'utf8')),
  golden_city: JSON.parse(fs.readFileSync('data/golden_city_heights.json', 'utf8')),
  sector_78: JSON.parse(fs.readFileSync('data/sector_78_heights.json', 'utf8')),
  sea_cave: JSON.parse(fs.readFileSync('data/sea_cave_heights.json', 'utf8'))
};

function getGridHeight(grid, x, z) {
  if (!grid || !grid.heights) return 0;
  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) return -25.0;
  const gx = (x - grid.minX) / grid.stepX;
  const gz = (z - grid.minZ) / grid.stepZ;
  const x0 = Math.max(0, Math.min(grid.gridRes - 1, Math.floor(gx)));
  const x1 = Math.max(0, Math.min(grid.gridRes - 1, x0 + 1));
  const z0 = Math.max(0, Math.min(grid.gridRes - 1, Math.floor(gz)));
  const z1 = Math.max(0, Math.min(grid.gridRes - 1, z0 + 1));
  const fx = gx - x0;
  const fz = gz - z0;
  const h00 = grid.heights[z0 * grid.gridRes + x0];
  const h10 = grid.heights[z0 * grid.gridRes + x1];
  const h01 = grid.heights[z1 * grid.gridRes + x0];
  const h11 = grid.heights[z1 * grid.gridRes + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
}

mapsData.maps.forEach(m => {
  const maxAxis = Math.max(m.size.width, m.size.depth);
  const minRequired = Math.round(maxAxis * 0.60);
  m.minSpawnDistanceRatio = 0.60;
  m.minSpawnDistance = minRequired;
  console.log(`\nMap: ${m.id} | maxAxis: ${maxAxis} | minRequired: ${minRequired}`);

  // Test current distances
  const dL = Math.hypot(m.spawnPoints.player.land.x - m.spawnPoints.enemy.land.x, m.spawnPoints.player.land.z - m.spawnPoints.enemy.land.z);
  const dS = Math.hypot(m.spawnPoints.player.sea.x - m.spawnPoints.enemy.sea.x, m.spawnPoints.player.sea.z - m.spawnPoints.enemy.sea.z);
  const dA = Math.hypot(m.spawnPoints.player.air.x - m.spawnPoints.enemy.air.x, m.spawnPoints.player.air.z - m.spawnPoints.enemy.air.z);
  console.log(`  Current: Land: ${Math.round(dL)}m | Sea: ${Math.round(dS)}m | Air: ${Math.round(dA)}m`);
});
