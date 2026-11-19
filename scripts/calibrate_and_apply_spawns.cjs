const fs = require('fs');

const mapsFile = 'data/maps.json';
const mapsData = JSON.parse(fs.readFileSync(mapsFile, 'utf8'));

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

// 1. Procedural Island (200m)
// Already satisfies >= 120m

// 2. Desert Outpost (Sinai Gulf) - 6400m -> minSpawnDistance = 3840m
const desert = mapsData.maps.find(m => m.id === 'desert_outpost');
desert.minSpawnDistanceRatio = 0.60;
desert.minSpawnDistance = 3840;
desert.spawnPoints = {
  player: {
    land: { x: -1700, y: Math.round(getGridHeight(MAP_GRIDS.desert_outpost, -1700, 1400) * 10) / 10 + 0.45, z: 1400, heading: 0.9 },
    sea: { x: -2200, y: 0, z: -1600, heading: 0.8 },
    air: { x: -2100, y: 150, z: 1600, heading: 0.8 }
  },
  enemy: {
    land: { x: 1700, y: Math.round(getGridHeight(MAP_GRIDS.desert_outpost, 1700, -1400) * 10) / 10 + 0.45, z: -1400, heading: -2.2 },
    sea: { x: 2200, y: 0, z: 1600, heading: -2.3 },
    air: { x: 2100, y: 150, z: -1600, heading: -2.3 }
  }
};
// Update bases
if (desert.bases) {
  desert.bases.player.ground_base.position = { x: -1700, y: desert.spawnPoints.player.land.y, z: 1400 };
  desert.bases.player.ground_base.spawnPoint.position = { x: -1700, y: desert.spawnPoints.player.land.y, z: 1400 };
  desert.bases.enemy.ground_base.position = { x: 1700, y: desert.spawnPoints.enemy.land.y, z: -1400 };
  desert.bases.enemy.ground_base.spawnPoint.position = { x: 1700, y: desert.spawnPoints.enemy.land.y, z: -1400 };
}

// 3. Industrial Airbase - 5500m -> minSpawnDistance = 3300m
const ind = mapsData.maps.find(m => m.id === 'industrial_airbase');
ind.size = { width: 5500, height: 400, depth: 5500 };
ind.minSpawnDistanceRatio = 0.60;
ind.minSpawnDistance = 3300;
ind.spawnPoints = {
  player: {
    land: { x: -1600, y: Math.round(getGridHeight(MAP_GRIDS.industrial_airbase, -1600, -1100) * 10) / 10 + 0.45, z: -1100, heading: 0.8 },
    sea: { x: -2000, y: -25, z: 1600, heading: 0.8 },
    air: { x: -1900, y: 160, z: -1700, heading: 0.8 }
  },
  enemy: {
    land: { x: 1600, y: Math.round(getGridHeight(MAP_GRIDS.industrial_airbase, 1600, 1100) * 10) / 10 + 0.45, z: 1100, heading: -2.3 },
    sea: { x: 2000, y: -25, z: -1600, heading: -2.3 },
    air: { x: 1900, y: 160, z: 1700, heading: -2.3 }
  }
};
if (ind.bases) {
  ind.bases.player.ground_base.position = { x: -1600, y: ind.spawnPoints.player.land.y, z: -1100 };
  ind.bases.player.ground_base.spawnPoint.position = { x: -1600, y: ind.spawnPoints.player.land.y, z: -1100 };
  ind.bases.enemy.ground_base.position = { x: 1600, y: ind.spawnPoints.enemy.land.y, z: 1100 };
  ind.bases.enemy.ground_base.spawnPoint.position = { x: 1600, y: ind.spawnPoints.enemy.land.y, z: 1100 };
}

// 4. Fortress Island - 5200m -> minSpawnDistance = 3120m
const fort = mapsData.maps.find(m => m.id === 'fortress_island');
fort.size = { width: 5200, height: 800, depth: 5200 };
fort.minSpawnDistanceRatio = 0.60;
fort.minSpawnDistance = 3120;
fort.spawnPoints = {
  player: {
    land: { x: -1100, y: Math.round(getGridHeight(MAP_GRIDS.fortress_island, -1100, -1200) * 10) / 10 + 0.45, z: -1200, heading: 0.8 },
    sea: { x: -1900, y: 0, z: 1800, heading: 0.8 },
    air: { x: -2000, y: 180, z: -1900, heading: 0.8 }
  },
  enemy: {
    land: { x: 1000, y: Math.round(getGridHeight(MAP_GRIDS.fortress_island, 1000, 1200) * 10) / 10 + 0.45, z: 1200, heading: -2.3 },
    sea: { x: 1900, y: 0, z: -1800, heading: -2.3 },
    air: { x: 2000, y: 180, z: 1900, heading: -2.3 }
  }
};
if (fort.bases) {
  fort.bases.player.ground_base.position = { x: -1100, y: fort.spawnPoints.player.land.y, z: -1200 };
  fort.bases.player.ground_base.spawnPoint.position = { x: -1100, y: fort.spawnPoints.player.land.y, z: -1200 };
  fort.bases.enemy.ground_base.position = { x: 1000, y: fort.spawnPoints.enemy.land.y, z: 1200 };
  fort.bases.enemy.ground_base.spawnPoint.position = { x: 1000, y: fort.spawnPoints.enemy.land.y, z: 1200 };
}

// 5. Golden City - 5600m -> minSpawnDistance = 3360m
const gold = mapsData.maps.find(m => m.id === 'golden_city');
gold.size = { width: 5600, height: 600, depth: 5600 };
gold.minSpawnDistanceRatio = 0.60;
gold.minSpawnDistance = 3360;
gold.spawnPoints = {
  player: {
    land: { x: -1600, y: Math.round(getGridHeight(MAP_GRIDS.golden_city, -1600, -1200) * 10) / 10 + 0.45, z: -1200, heading: 0.8 },
    sea: { x: -2100, y: 0, z: 1800, heading: 0.8 },
    air: { x: -2000, y: 1800, z: -1900, heading: 0.8 }
  },
  enemy: {
    land: { x: 1600, y: Math.round(getGridHeight(MAP_GRIDS.golden_city, 1600, 1200) * 10) / 10 + 0.45, z: 1200, heading: -2.3 },
    sea: { x: 2100, y: 0, z: -1800, heading: -2.3 },
    air: { x: 2000, y: 1800, z: 1900, heading: -2.3 }
  }
};
if (gold.bases) {
  gold.bases.player.ground_base.position = { x: -1600, y: gold.spawnPoints.player.land.y, z: -1200 };
  gold.bases.player.ground_base.spawnPoint.position = { x: -1600, y: gold.spawnPoints.player.land.y, z: -1200 };
  gold.bases.enemy.ground_base.position = { x: 1600, y: gold.spawnPoints.enemy.land.y, z: 1200 };
  gold.bases.enemy.ground_base.spawnPoint.position = { x: 1600, y: gold.spawnPoints.enemy.land.y, z: 1200 };
}

// 6. Sector 78 - 5600m -> minSpawnDistance = 3360m
const sec = mapsData.maps.find(m => m.id === 'sector_78');
sec.size = { width: 5600, height: 500, depth: 5600 };
sec.minSpawnDistanceRatio = 0.60;
sec.minSpawnDistance = 3360;
sec.spawnPoints = {
  player: {
    land: { x: -1600, y: Math.round(getGridHeight(MAP_GRIDS.sector_78, -1600, -1200) * 10) / 10 + 0.45, z: -1200, heading: 0.8 },
    sea: { x: -2100, y: -30, z: 1800, heading: 0.8 },
    air: { x: -2000, y: 1980, z: -1900, heading: 0.8 }
  },
  enemy: {
    land: { x: 1600, y: Math.round(getGridHeight(MAP_GRIDS.sector_78, 1600, 1200) * 10) / 10 + 0.45, z: 1200, heading: -2.3 },
    sea: { x: 2100, y: -30, z: -1800, heading: -2.3 },
    air: { x: 2000, y: 1980, z: 1900, heading: -2.3 }
  }
};
if (sec.bases) {
  sec.bases.player.ground_base.position = { x: -1600, y: sec.spawnPoints.player.land.y, z: -1200 };
  sec.bases.player.ground_base.spawnPoint.position = { x: -1600, y: sec.spawnPoints.player.land.y, z: -1200 };
  sec.bases.enemy.ground_base.position = { x: 1600, y: sec.spawnPoints.enemy.land.y, z: 1200 };
  sec.bases.enemy.ground_base.spawnPoint.position = { x: 1600, y: sec.spawnPoints.enemy.land.y, z: 1200 };
}

// 7. Sea Cave - 5600m -> minSpawnDistance = 3360m
const cave = mapsData.maps.find(m => m.id === 'sea_cave');
cave.size = { width: 5600, height: 500, depth: 5600 };
cave.minSpawnDistanceRatio = 0.60;
cave.minSpawnDistance = 3360;
cave.spawnPoints = {
  player: {
    land: { x: -1600, y: Math.round(getGridHeight(MAP_GRIDS.sea_cave, -1600, -1200) * 10) / 10 + 0.45, z: -1200, heading: 0.8 },
    sea: { x: -2100, y: 0, z: 1800, heading: 0.8 },
    air: { x: -2000, y: 220, z: -1900, heading: 0.8 }
  },
  enemy: {
    land: { x: 1600, y: Math.round(getGridHeight(MAP_GRIDS.sea_cave, 1600, 1200) * 10) / 10 + 0.45, z: 1200, heading: -2.3 },
    sea: { x: 2100, y: 0, z: -1800, heading: -2.3 },
    air: { x: 2000, y: 220, z: 1900, heading: -2.3 }
  }
};
if (cave.bases) {
  cave.bases.player.ground_base.position = { x: -1600, y: cave.spawnPoints.player.land.y, z: -1200 };
  cave.bases.player.ground_base.spawnPoint.position = { x: -1600, y: cave.spawnPoints.player.land.y, z: -1200 };
  cave.bases.enemy.ground_base.position = { x: 1600, y: cave.spawnPoints.enemy.land.y, z: 1200 };
  cave.bases.enemy.ground_base.spawnPoint.position = { x: 1600, y: cave.spawnPoints.enemy.land.y, z: 1200 };
}

fs.writeFileSync(mapsFile, JSON.stringify(mapsData, null, 2), 'utf8');
console.log('Successfully calibrated and wrote data/maps.json with >= 60% spawn separation!');
