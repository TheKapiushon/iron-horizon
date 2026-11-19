import fs from 'fs';
const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));
console.log('Player base keys for map 0:', Object.keys(data.maps[0].bases?.player || {}));
console.log('Player base keys for map 1:', Object.keys(data.maps[1].bases?.player || {}));
console.log('Sample player base 1 keys content:', JSON.stringify(data.maps[1].bases?.player, null, 2).slice(0, 1000));
