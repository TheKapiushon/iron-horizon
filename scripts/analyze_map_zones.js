import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

for (const map of mapsData.maps) {
  setActiveTerrainMap(map.id);
  const seaLevel = map.seaLevel !== undefined ? map.seaLevel : 0;
  const radius = map.playableBounds?.radius || 500;
  console.log(`\n=== MAP: ${map.id} (R=${radius}, seaLevel=${seaLevel}) ===`);

  let landPoints = [];
  let waterPoints = [];

  const step = Math.max(10, Math.floor(radius / 25));
  for (let x = -radius; x <= radius; x += step) {
    for (let z = -radius; z <= radius; z += step) {
      if (x * x + z * z <= radius * radius) {
        const info = getTerrainAt(x, z);
        if (info.type === 'land' && info.isDrivable) {
          landPoints.push({ x, z, y: info.height, slope: info.slope });
        } else if (info.type === 'sea' && info.isNavigable) {
          waterPoints.push({ x, z, y: info.height, depth: info.waterDepth });
        }
      }
    }
  }

  console.log(`  Drivable Land points: ${landPoints.length}, Navigable Water points: ${waterPoints.length}`);

  // Find candidate zones for Player (e.g. negative X or negative Z) and Enemy (positive X or positive Z)
  const pLand = landPoints.filter(p => p.x < -radius * 0.2);
  const eLand = landPoints.filter(p => p.x > radius * 0.2);
  const pWater = waterPoints.filter(p => p.x < -radius * 0.2 || p.z < -radius * 0.2);
  const eWater = waterPoints.filter(p => p.x > radius * 0.2 || p.z > radius * 0.2);

  console.log(`  Candidate Player Land: ${pLand.length}, Enemy Land: ${eLand.length}`);
  console.log(`  Candidate Player Water: ${pWater.length}, Enemy Water: ${eWater.length}`);

  if (pLand.length > 0) {
    // Pick smoothest land
    pLand.sort((a, b) => a.slope - b.slope);
    console.log(`  Best Player Land sample: pos=(${pLand[0].x}, ${pLand[0].y.toFixed(2)}, ${pLand[0].z}), slope=${pLand[0].slope.toFixed(3)}`);
  }
  if (eLand.length > 0) {
    eLand.sort((a, b) => a.slope - b.slope);
    console.log(`  Best Enemy Land sample:  pos=(${eLand[0].x}, ${eLand[0].y.toFixed(2)}, ${eLand[0].z}), slope=${eLand[0].slope.toFixed(3)}`);
  }
  if (pWater.length > 0) {
    pWater.sort((a, b) => b.depth - a.depth);
    console.log(`  Deepest Player Water sample: pos=(${pWater[0].x}, ${pWater[0].y.toFixed(2)}, ${pWater[0].z}), depth=${pWater[0].depth.toFixed(2)}`);
  }
  if (eWater.length > 0) {
    eWater.sort((a, b) => b.depth - a.depth);
    console.log(`  Deepest Enemy Water sample:  pos=(${eWater[0].x}, ${eWater[0].y.toFixed(2)}, ${eWater[0].z}), depth=${eWater[0].depth.toFixed(2)}`);
  }
}
