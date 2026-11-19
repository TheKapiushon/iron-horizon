const fs = require('fs');

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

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

for (const m of mapsData.maps) {
  if (m.id === 'procedural_island') continue;
  const grid = MAP_GRIDS[m.id];
  const seaLvl = m.seaLevel || 0;
  const rad = m.playableBounds?.radius || 3000;
  const reqDist = Math.round(Math.max(m.size.width, m.size.depth) * 0.60);

  console.log(`\n=== Finding Spawns for ${m.id} (req: ${reqDist}m, bounds: ${rad}m) ===`);

  // Find candidate land positions: within radius * 0.82, height >= seaLvl + 2.0m, low slope
  const landCandidates = [];
  const seaCandidates = [];

  for (let r = 800; r < rad * 0.85; r += 100) {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.15) {
      const x = Math.round(Math.cos(angle) * r);
      const z = Math.round(Math.sin(angle) * r);
      const h = getGridHeight(grid, x, z);
      const hX = getGridHeight(grid, x + 10, z);
      const hZ = getGridHeight(grid, x, z + 10);
      const slope = Math.hypot(hX - h, hZ - h) / 10.0;

      if (h >= seaLvl + 2.0 && slope < 0.25) {
        landCandidates.push({ x, z, y: Math.round(h * 10) / 10, slope });
      } else if (h <= seaLvl - 4.0) {
        seaCandidates.push({ x, z, y: seaLvl, depth: Math.round((seaLvl - h) * 10) / 10 });
      }
    }
  }

  // Find best land pair separated by >= reqDist
  let bestLand = null;
  let maxLandDist = 0;
  for (let i = 0; i < landCandidates.length; i += 5) {
    for (let j = i + 1; j < landCandidates.length; j += 5) {
      const d = Math.hypot(landCandidates[i].x - landCandidates[j].x, landCandidates[i].z - landCandidates[j].z);
      if (d >= reqDist && d > maxLandDist) {
        maxLandDist = d;
        bestLand = [landCandidates[i], landCandidates[j]];
      }
    }
  }

  // Find best sea pair separated by >= reqDist
  let bestSea = null;
  let maxSeaDist = 0;
  for (let i = 0; i < seaCandidates.length; i += 5) {
    for (let j = i + 1; j < seaCandidates.length; j += 5) {
      const d = Math.hypot(seaCandidates[i].x - seaCandidates[j].x, seaCandidates[i].z - seaCandidates[j].z);
      if (d >= reqDist && d > maxSeaDist) {
        maxSeaDist = d;
        bestSea = [seaCandidates[i], seaCandidates[j]];
      }
    }
  }

  console.log(`Land Pair: dist=${Math.round(maxLandDist)}m`, bestLand);
  console.log(`Sea Pair:  dist=${Math.round(maxSeaDist)}m`, bestSea);
}
