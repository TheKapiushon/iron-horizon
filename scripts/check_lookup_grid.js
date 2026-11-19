import fs from 'fs';
const content = fs.readFileSync('src/core/terrain.js', 'utf8').split('\n');
content.forEach((line, idx) => {
  if (line.includes('lookupGridHeight') || (idx >= 60 && idx <= 120)) {
    console.log(`${idx + 1}: ${line}`);
  }
});
