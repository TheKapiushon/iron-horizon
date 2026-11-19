import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

// Search helper to find best points
function findBestLandPoint(mapId, targetXSign, targetZSign, minR, maxR) {
  setActiveTerrainMap(mapId);
  let best = null;
  for (let r = minR; r <= maxR; r += 20) {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.15) {
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if (Math.sign(x) === targetXSign && (targetZSign === 0 || Math.sign(z) === targetZSign)) {
        const info = getTerrainAt(x, z);
        if (info.type === 'land' && info.isDrivable) {
          if (!best || info.slope < best.slope) {
            best = { x: Math.round(x), z: Math.round(z), y: Math.round(info.height * 10) / 10, slope: info.slope };
          }
        }
      }
    }
  }
  return best;
}

function findBestWaterPoint(mapId, targetXSign, targetZSign, minR, maxR) {
  setActiveTerrainMap(mapId);
  let best = null;
  for (let r = minR; r <= maxR; r += 25) {
    for (let angle = 0; angle < Math.PI * 2; angle += 0.15) {
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      if ((targetXSign === 0 || Math.sign(x) === targetXSign) && (targetZSign === 0 || Math.sign(z) === targetZSign)) {
        const info = getTerrainAt(x, z);
        if (info.type === 'sea' && info.isNavigable) {
          if (!best || info.waterDepth > best.depth) {
            best = { x: Math.round(x), z: Math.round(z), y: 0, depth: info.waterDepth };
          }
        }
      }
    }
  }
  return best;
}

console.log('Searching for optimal coordinates for problematic maps...\n');

// 1. sea_cave enemy ground
console.log('sea_cave Enemy Land:', findBestLandPoint('sea_cave', 1, 0, 150, 450));

// 2. golden_city enemy naval
console.log('golden_city Enemy Water:', findBestWaterPoint('golden_city', -1, 1, 400, 800));

// 3. golden_city player runway
setActiveTerrainMap('golden_city');
console.log('golden_city Land around X=300, Z=-200:');
for (let dx = 200; dx <= 400; dx += 50) {
  for (let dz = -300; dz <= -100; dz += 50) {
    const t = getTerrainAt(dx, dz);
    if (t.type === 'land') console.log(`  (${dx}, ${dz}): h=${t.height.toFixed(1)}, slope=${t.slope.toFixed(3)}`);
  }
}

// 4. procedural_island runway
setActiveTerrainMap('procedural_island');
console.log('procedural_island Land around center:');
for (let x = -30; x <= 30; x += 10) {
  const t = getTerrainAt(x, 0);
  console.log(`  (${x}, 0): h=${t.height.toFixed(1)}, slope=${t.slope.toFixed(3)}`);
}
// Find flat strip for procedural_island runway
for (let z = -40; z <= 40; z += 10) {
  const t1 = getTerrainAt(-25, z);
  const t2 = getTerrainAt(25, z);
  const mid = getTerrainAt(0, z);
  console.log(`  Row z=${z}: (-25: ${t1.height.toFixed(1)}, 0: ${mid.height.toFixed(1)}, +25: ${t2.height.toFixed(1)})`);
}
