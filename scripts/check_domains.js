import fs from 'fs';
const data = JSON.parse(fs.readFileSync('D:/IronHorizon/data/maps.json', 'utf8'));
data.maps.forEach(m => {
  console.log(`Map ${m.id}: supportedDomains=${JSON.stringify(m.supportedDomains)}, supportedVehicles=${JSON.stringify(m.supportedVehicles)}`);
});
