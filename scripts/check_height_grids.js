import fs from 'fs';
const ia = JSON.parse(fs.readFileSync('data/industrial_airbase_heights.json', 'utf8'));
const s78 = JSON.parse(fs.readFileSync('data/sector_78_heights.json', 'utf8'));
const gc = JSON.parse(fs.readFileSync('data/golden_city_heights.json', 'utf8'));
const fi = JSON.parse(fs.readFileSync('data/fortress_island_heights.json', 'utf8'));
const sc = JSON.parse(fs.readFileSync('data/sea_cave_heights.json', 'utf8'));
const dm = JSON.parse(fs.readFileSync('data/desert_map_heights.json', 'utf8'));

console.log('industrial_airbase bounds:', ia.minX, ia.maxX, ia.minZ, ia.maxZ);
console.log('sector_78 bounds:', s78.minX, s78.maxX, s78.minZ, s78.maxZ);
console.log('golden_city bounds:', gc.minX, gc.maxX, gc.minZ, gc.maxZ);
console.log('fortress_island bounds:', fi.minX, fi.maxX, fi.minZ, fi.maxZ);
console.log('sea_cave bounds:', sc.minX, sc.maxX, sc.minZ, sc.maxZ);
console.log('desert_map bounds:', dm.minX, dm.maxX, dm.minZ, dm.maxZ);
