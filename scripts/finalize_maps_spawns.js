import fs from 'fs';

const mapsPath = 'data/maps.json';
const mapsData = JSON.parse(fs.readFileSync(mapsPath, 'utf8'));

for (const m of mapsData.maps) {
  if (m.id === 'procedural_island') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -72;
      m.spawnPoints.player.sea.y = 0;
      m.spawnPoints.player.sea.z = -56;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 72;
      m.spawnPoints.enemy.sea.y = 0;
      m.spawnPoints.enemy.sea.z = 56;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -72, y: 0, z: -56 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 72, y: 0, z: 56 };
    }
  } else if (m.id === 'sea_cave') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -800;
      m.spawnPoints.player.sea.y = 0;
      m.spawnPoints.player.sea.z = 1600;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 1600;
      m.spawnPoints.enemy.sea.y = 0;
      m.spawnPoints.enemy.sea.z = 800;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -800, y: 0, z: 1600 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 1600, y: 0, z: 800 };
    }
  } else if (m.id === 'golden_city' || m.id === 'sector_78') {
    m.supportedDomains = m.supportedDomains.filter(d => d !== 'sea');
    m.supportedVehicles = m.supportedVehicles.filter(v => v !== 'ship');
  }
}

fs.writeFileSync(mapsPath, JSON.stringify(mapsData, null, 2), 'utf8');
console.log('Successfully updated procedural_island, sea_cave, golden_city, sector_78 in data/maps.json!');
