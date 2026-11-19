import fs from 'fs';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));
mapsData.maps.forEach(m => {
  console.log(`- ${m.id}:`, Object.keys(m).filter(k => k.toLowerCase().includes('model') || k.toLowerCase().includes('path') || k.toLowerCase().includes('file') || k.toLowerCase().includes('url')));
  console.log('   assetPath/model:', m.assetPath, m.model, m.modelFile, m.glbPath);
});
