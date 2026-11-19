import fs from 'fs';
const maps = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));
const ia = maps.maps.find(m => m.id === 'industrial_airbase');
console.log('industrial_airbase in maps.json:', JSON.stringify(ia, null, 2).slice(0, 1500));
