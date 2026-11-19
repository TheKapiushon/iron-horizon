import fs from 'fs';
import { setActiveTerrainMap, getTerrainAt, getTerrainHeight } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

for (const m of mapsData.maps) {
  if (m.id === 'procedural_island' || m.id === 'desert_outpost') continue;
  setActiveTerrainMap(m.id);
  const drivable = [];
  const sea = [];

  for (let x = -2500; x <= 2500; x += 50) {
    for (let z = -2500; z <= 2500; z += 50) {
      const p = getTerrainAt(x, z);
      if (p.type === 'land' && p.isDrivable) {
        drivable.push({ x, z, h: p.height, slope: p.slope });
      } else if (p.type === 'sea' && p.waterDepth >= 4.0) {
        sea.push({ x, z, depth: p.waterDepth });
      }
    }
  }

  // Find pair with max distance
  let maxLandD = 0, bestLand = null;
  for (let i = 0; i < drivable.length; i += 2) {
    for (let j = i + 1; j < drivable.length; j += 2) {
      const d = Math.hypot(drivable[i].x - drivable[j].x, drivable[i].z - drivable[j].z);
      if (d > maxLandD) {
        maxLandD = d;
        bestLand = [drivable[i], drivable[j]];
      }
    }
  }

  let maxSeaD = 0, bestSea = null;
  for (let i = 0; i < sea.length; i += 5) {
    for (let j = i + 1; j < sea.length; j += 5) {
      const d = Math.hypot(sea[i].x - sea[j].x, sea[i].z - sea[j].z);
      if (d > maxSeaD) {
        maxSeaD = d;
        bestSea = [sea[i], sea[j]];
      }
    }
  }

  console.log(`\nMap: ${m.id}`);
  console.log(`  Drivable count: ${drivable.length} | Max Land Dist: ${Math.round(maxLandD)}m`, bestLand);
  console.log(`  Sea count: ${sea.length} | Max Sea Dist: ${Math.round(maxSeaD)}m`, bestSea);
}
