import fs from 'fs';

const content = fs.readFileSync('src/core/terrain.js', 'utf8').split('\n');
content.forEach((line, idx) => {
  if (line.includes('getTerrainHeight') || line.includes('map') || line.includes('desert') || line.includes('sea_cave') || line.includes('industrial') || line.includes('golden') || line.includes('fortress') || line.includes('sector')) {
    console.log(`${idx + 1}: ${line.slice(0, 90)}`);
  }
});
