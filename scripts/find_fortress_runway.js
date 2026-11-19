import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

setActiveTerrainMap('fortress_island');
console.log('Searching flat runway strip on fortress_island...');
for (let r = 100; r <= 500; r += 50) {
  for (let angle = 0; angle < Math.PI * 2; angle += 0.3) {
    const cx = Math.cos(angle) * r;
    const cz = Math.sin(angle) * r;
    // Check 100m strip along X
    const h1 = getTerrainHeight(cx - 40, cz);
    const h2 = getTerrainHeight(cx + 40, cz);
    const h0 = getTerrainHeight(cx, cz);
    const diff = Math.max(Math.abs(h1 - h0), Math.abs(h2 - h0));
    if (h0 > 2.0 && diff < 1.0) {
      console.log(`  Candidate Runway center=(${cx.toFixed(1)}, ${cz.toFixed(1)}): h0=${h0.toFixed(2)}, diff=${diff.toFixed(2)}`);
    }
  }
}
