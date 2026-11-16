import fs from 'fs';
import path from 'path';

const data = JSON.parse(fs.readFileSync('scripts/models_evaluated.json'));

data.forEach(m => {
  // Let's determine the nose / forward direction and up axis from bbox and aspect ratio
  console.log(`${m.fileName.padEnd(42)} | Dims: [${m.dimX.toFixed(1)}, ${m.dimY.toFixed(1)}, ${m.dimZ.toFixed(1)}] | Axis Up: ${m.axes.upAxis} | Len: ${m.axes.lengthAxis}`);
});
