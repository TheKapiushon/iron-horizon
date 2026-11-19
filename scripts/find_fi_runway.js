import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight } from '../src/core/terrain.js';

setActiveTerrainMap('fortress_island');
let best = null;
for (let x = -400; x <= 400; x += 30) {
  for (let z = -400; z <= 400; z += 30) {
    const h0 = getTerrainHeight(x, z);
    if (h0 > 2.0) {
      for (let angle = 0; angle < Math.PI; angle += 0.3) {
        const dx = Math.sin(angle) * 35;
        const dz = Math.cos(angle) * 35;
        const h1 = getTerrainHeight(x - dx, z - dz);
        const h2 = getTerrainHeight(x + dx, z + dz);
        if (h1 > 1.0 && h2 > 1.0) {
          const diff = Math.abs(h2 - h1);
          if (!best || diff < best.diff) {
            best = { x, z, h0, angle, diff, h1, h2 };
          }
        }
      }
    }
  }
}
console.log('Best fortress_island runway:', best);
