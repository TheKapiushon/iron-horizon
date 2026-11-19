import fs from 'fs';
import { setActiveTerrainMap, getTerrainAt } from '../src/core/terrain.js';

const maps = JSON.parse(fs.readFileSync('data/maps.json', 'utf8')).maps;

for (const m of maps) {
  setActiveTerrainMap(m.id);
  const maxR = (m.playableBounds && m.playableBounds.radius) || 1500;
  const warnR = (m.playableBounds && m.playableBounds.warningRadius) || (maxR * 0.85);

  let deepWaterCells = [];
  // Sample a grid
  const step = m.id === 'procedural_island' ? 10 : 100;
  const range = m.id === 'procedural_island' ? 100 : Math.min(2200, warnR * 0.8);

  for (let x = -range; x <= range; x += step) {
    for (let z = -range; z <= range; z += step) {
      const d = Math.hypot(x, z);
      if (d > warnR * 0.75) continue; // Must be safely inside combat zone
      const t = getTerrainAt(x, z);
      if (t.type === 'sea' && t.waterDepth >= 8.0) {
        deepWaterCells.push({ x, z, depth: t.waterDepth, dist: d });
      }
    }
  }

  console.log(`Map ${m.id} (${m.name}): found ${deepWaterCells.length} safe deepwater locations (radius < ${warnR * 0.75})`);
  if (deepWaterCells.length > 0) {
    deepWaterCells.sort((a, b) => b.depth - a.depth);
    const playerCand = deepWaterCells.find(c => c.x < 0 && c.z < 0) || deepWaterCells[0];
    const enemyCand = deepWaterCells.find(c => c.x > 0 && c.z > 0) || deepWaterCells[deepWaterCells.length - 1];
    console.log(`  Suggested Player: (${playerCand.x}, ${playerCand.z}) depth=${playerCand.depth.toFixed(1)} dist=${playerCand.dist.toFixed(1)}`);
    console.log(`  Suggested Enemy:  (${enemyCand.x}, ${enemyCand.z}) depth=${enemyCand.depth.toFixed(1)} dist=${enemyCand.dist.toFixed(1)}`);
  }
}
