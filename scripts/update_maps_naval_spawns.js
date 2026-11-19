import fs from 'fs';

const mapsPath = 'data/maps.json';
const mapsData = JSON.parse(fs.readFileSync(mapsPath, 'utf8'));

for (const m of mapsData.maps) {
  if (m.id === 'desert_outpost') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -1600;
      m.spawnPoints.player.sea.y = 0;
      m.spawnPoints.player.sea.z = -1000;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 1600;
      m.spawnPoints.enemy.sea.y = 0;
      m.spawnPoints.enemy.sea.z = 1000;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -1600, y: 0, z: -1000 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 1600, y: 0, z: 1000 };
    }
  } else if (m.id === 'fortress_island') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -1500;
      m.spawnPoints.player.sea.y = 0;
      m.spawnPoints.player.sea.z = -1200;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 1500;
      m.spawnPoints.enemy.sea.y = 0;
      m.spawnPoints.enemy.sea.z = 1200;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -1500, y: 0, z: -1200 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 1500, y: 0, z: 1200 };
    }
  } else if (m.id === 'industrial_airbase') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -1100;
      m.spawnPoints.player.sea.y = -25;
      m.spawnPoints.player.sea.z = -1000;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 1100;
      m.spawnPoints.enemy.sea.y = -25;
      m.spawnPoints.enemy.sea.z = 1000;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -1100, y: -25, z: -1000 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 1100, y: -25, z: 1000 };
    }
  } else if (m.id === 'procedural_island') {
    if (m.spawnPoints?.player?.sea) {
      m.spawnPoints.player.sea.x = -65;
      m.spawnPoints.player.sea.y = 0;
      m.spawnPoints.player.sea.z = -45;
    }
    if (m.spawnPoints?.enemy?.sea) {
      m.spawnPoints.enemy.sea.x = 65;
      m.spawnPoints.enemy.sea.y = 0;
      m.spawnPoints.enemy.sea.z = 45;
    }
    if (m.bases?.player?.naval_port?.spawnPoint) {
      m.bases.player.naval_port.spawnPoint.position = { x: -65, y: 0, z: -45 };
    }
    if (m.bases?.enemy?.naval_port?.spawnPoint) {
      m.bases.enemy.naval_port.spawnPoint.position = { x: 65, y: 0, z: 45 };
    }
  }
}

fs.writeFileSync(mapsPath, JSON.stringify(mapsData, null, 2), 'utf8');
console.log('Successfully updated naval spawn points in data/maps.json!');
