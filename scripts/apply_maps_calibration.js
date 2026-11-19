import fs from 'fs';

const mapsPath = 'D:/IronHorizon/data/maps.json';
const publicMapsPath = 'D:/IronHorizon/public/data/maps.json';

const data = JSON.parse(fs.readFileSync(mapsPath, 'utf8'));

// 1. procedural_island
{
  const m = data.maps.find(m => m.id === 'procedural_island');
  m.bases.player.airfield.position = { x: 0, y: 12.0, z: 0 };
  m.bases.player.airfield.runway.start = { x: -25, y: 12.0, z: 0 };
  m.bases.player.airfield.runway.end = { x: 25, y: 12.0, z: 0 };
  m.bases.player.airfield.runway.height = 12.0;
  m.bases.player.airfield.airSpawn.position = { x: -50, y: 45.0, z: 0 };
  m.bases.player.airfield.airSpawn.altitude = 45.0;

  m.bases.player.airfield.structures[0].position = { x: 0, y: 14.5, z: -15 };
  m.bases.player.airfield.structures[1].position = { x: -15, y: 12.0, z: -15 };
  m.bases.player.airfield.structures[2].position = { x: 15, y: 12.0, z: -15 };
  m.bases.player.airfield.structures[3].position = { x: 0, y: 12.0, z: 15 };

  m.bases.enemy.ground_base.position = { x: 50, y: 7.5, z: 30 };
  m.bases.enemy.ground_base.spawnPoint.position = { x: 50, y: 7.5, z: 30 };
  m.bases.enemy.ground_base.structures[0].position = { x: 55, y: 8.0, z: 40 };
  m.bases.enemy.ground_base.structures[1].position = { x: 45, y: 7.5, z: 20 };
  m.spawnPoints.enemy.land = { x: 50, y: 7.5, z: 30, heading: -1.5 };
}

// 2. desert_outpost (Sinai Gulf)
{
  const m = data.maps.find(m => m.id === 'desert_outpost');
  m.bases.player.airfield.position = { x: -420, y: 31.2, z: 120 };
  m.bases.player.airfield.runway.start = { x: -520, y: 31.2, z: 120 };
  m.bases.player.airfield.runway.end = { x: -320, y: 31.2, z: 120 };
  m.bases.player.airfield.structures.forEach(s => {
    s.position.y = 31.2 + (s.type === 'radar' ? 2.5 : 0);
  });
}

// 3. industrial_airbase
{
  const m = data.maps.find(m => m.id === 'industrial_airbase');
  m.bases.player.airfield.position.y = 4.5;
  m.bases.player.airfield.runway.start.y = 4.5;
  m.bases.player.airfield.runway.end.y = 4.5;
  m.bases.player.airfield.structures.forEach(s => {
    s.position.y = 4.5 + (s.type === 'radar' ? 2.5 : 0);
  });

  m.bases.player.naval_port.position = { x: -880, y: -25, z: -880 };
  m.bases.player.naval_port.spawnPoint.position = { x: -880, y: -25, z: -880 };
  m.bases.player.naval_port.structures[0].position = { x: -860, y: -22, z: -860 };
  m.bases.player.naval_port.structures[1].position = { x: -890, y: -24, z: -870 };
  m.spawnPoints.player.sea = { x: -880, y: -25, z: -880, heading: 0.8 };

  m.bases.enemy.naval_port.position = { x: 880, y: -25, z: 880 };
  m.bases.enemy.naval_port.spawnPoint.position = { x: 880, y: -25, z: 880 };
  m.bases.enemy.naval_port.structures[0].position = { x: 860, y: -22, z: 860 };
  m.bases.enemy.naval_port.structures[1].position = { x: 890, y: -24, z: 870 };
  m.spawnPoints.enemy.sea = { x: 880, y: -25, z: 880, heading: -2.3 };
}

// 4. fortress_island
{
  const m = data.maps.find(m => m.id === 'fortress_island');
  m.bases.player.airfield.position = { x: -342, y: 5.7, z: 532 };
  m.bases.player.airfield.runway.start = { x: -392, y: 5.7, z: 532 };
  m.bases.player.airfield.runway.end = { x: -292, y: 5.7, z: 532 };
  m.bases.player.airfield.airSpawn.position = { x: -440, y: 65, z: 532 };
  m.bases.player.airfield.structures[0].position = { x: -342, y: 8.2, z: 505 };
  m.bases.player.airfield.structures[1].position = { x: -370, y: 5.7, z: 505 };
  m.bases.player.airfield.structures[2].position = { x: -315, y: 5.7, z: 505 };
  m.bases.player.airfield.structures[3].position = { x: -342, y: 5.7, z: 555 };
}

// 5. golden_city
{
  const m = data.maps.find(m => m.id === 'golden_city');
  m.bases.player.airfield.position = { x: 200, y: 5.2, z: -200 };
  m.bases.player.airfield.runway.start = { x: 200, y: 5.2, z: -250 };
  m.bases.player.airfield.runway.end = { x: 200, y: 5.2, z: -150 };
  m.bases.player.airfield.runway.heading = 0;
  m.bases.player.airfield.airSpawn.position = { x: 200, y: 65, z: -350 };
  m.bases.player.airfield.airSpawn.heading = 0;
  m.bases.player.airfield.structures[0].position = { x: 175, y: 7.7, z: -200 };
  m.bases.player.airfield.structures[1].position = { x: 225, y: 5.2, z: -180 };
  m.bases.player.airfield.structures[2].position = { x: 175, y: 5.2, z: -220 };
  m.bases.player.airfield.structures[3].position = { x: 225, y: 5.2, z: -220 };
  m.spawnPoints.player.air = { x: 200, y: 65, z: -350, heading: 0 };

  m.bases.enemy.naval_port.position = { x: -362, y: 0, z: 171 };
  m.bases.enemy.naval_port.spawnPoint.position = { x: -362, y: 0, z: 171 };
  m.bases.enemy.naval_port.structures[0].position = { x: -385, y: 4, z: 150 };
  m.bases.enemy.naval_port.structures[1].position = { x: -340, y: 1, z: 190 };
  m.spawnPoints.enemy.sea = { x: -362, y: 0, z: 171, heading: 1.0 };
}

// 6. sector_78
{
  const m = data.maps.find(m => m.id === 'sector_78');
  m.bases.player.airfield.position.y = 3.5;
  m.bases.player.airfield.runway.start.y = 3.5;
  m.bases.player.airfield.runway.end.y = 3.5;
  m.bases.player.airfield.structures.forEach(s => {
    s.position.y = 3.5 + (s.type === 'radar' ? 2.5 : 0);
  });

  m.bases.player.naval_port.position = { x: -880, y: -30, z: -880 };
  m.bases.player.naval_port.spawnPoint.position = { x: -880, y: -30, z: -880 };
  m.bases.player.naval_port.structures[0].position = { x: -860, y: -27, z: -860 };
  m.bases.player.naval_port.structures[1].position = { x: -890, y: -29, z: -870 };
  m.spawnPoints.player.sea = { x: -880, y: -30, z: -880, heading: 0.8 };

  m.bases.enemy.naval_port.position = { x: 880, y: -30, z: 880 };
  m.bases.enemy.naval_port.spawnPoint.position = { x: 880, y: -30, z: 880 };
  m.bases.enemy.naval_port.structures[0].position = { x: 860, y: -27, z: 860 };
  m.bases.enemy.naval_port.structures[1].position = { x: 890, y: -29, z: 870 };
  m.spawnPoints.enemy.sea = { x: 880, y: -30, z: 880, heading: -2.3 };
}

// 7. sea_cave (Umanose Sea Arches)
{
  const m = data.maps.find(m => m.id === 'sea_cave');
  m.bases.enemy.ground_base.position = { x: 310, y: 3.0, z: 0 };
  m.bases.enemy.ground_base.spawnPoint.position = { x: 310, y: 3.0, z: 0 };
  m.bases.enemy.ground_base.structures[0].position = { x: 325, y: 3.5, z: -20 };
  m.bases.enemy.ground_base.structures[1].position = { x: 295, y: 3.0, z: 15 };
  m.spawnPoints.enemy.land = { x: 310, y: 3.0, z: 0, heading: -1.5 };
}

fs.writeFileSync(mapsPath, JSON.stringify(data, null, 2));
fs.writeFileSync(publicMapsPath, JSON.stringify(data, null, 2));

console.log('SUCCESSFULLY_CALIBRATED_MAPS');
