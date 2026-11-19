import fs from 'fs';
const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));
data.maps.forEach(m => {
  console.log(`\nMap: ${m.id}`);
  console.log(`  weatherPreset:`, m.weatherPreset);
  console.log(`  aiNav:`, JSON.stringify(m.aiNav, null, 2));
});
