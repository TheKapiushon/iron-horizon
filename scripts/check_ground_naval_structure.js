import fs from 'fs';
const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));
console.log('ground_base structure:', JSON.stringify(data.maps[1].bases.player.ground_base, null, 2));
console.log('naval_port structure:', JSON.stringify(data.maps[1].bases.player.naval_port, null, 2));
