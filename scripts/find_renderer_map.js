import fs from 'fs';

const content = fs.readFileSync('src/render/renderer.js', 'utf8').split('\n');
content.forEach((line, idx) => {
  if (line.includes('glbUrl') || line.includes('loadMap') || line.includes('models/maps')) {
    console.log(`${idx + 1}: ${line}`);
  }
});
