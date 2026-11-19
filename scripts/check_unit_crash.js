import fs from 'fs';
const lines = fs.readFileSync('src/core/unit.js', 'utf8').split('\n');
lines.forEach((l, i) => {
  if (l.includes('terrainH') || l.includes('crash') || l.includes('mountain')) {
    console.log(`${i+1}: ${l}`);
  }
});
