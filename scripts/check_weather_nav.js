import fs from 'fs';

const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));

for (const m of data.maps) {
  console.log(`Map: ${m.id}`);
  console.log(`  weatherKeys:`, Object.keys(m).filter(k => k.toLowerCase().includes('weather')));
  console.log(`  navKeys:`, Object.keys(m).filter(k => k.toLowerCase().includes('nav') || k.toLowerCase().includes('ai') || k.toLowerCase().includes('waypoint')));
}
