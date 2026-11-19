import fs from 'fs';

const mapsPath = 'D:/IronHorizon/data/maps.json';
const publicMapsPath = 'D:/IronHorizon/public/data/maps.json';

const data = JSON.parse(fs.readFileSync(mapsPath, 'utf8'));

// 1. fortress_island runway at (350, 350), height 8.16m, heading 0.9
{
  const m = data.maps.find(m => m.id === 'fortress_island');
  const cx = 350, cz = 350, h = 8.16, angle = 0.9;
  const dx = Math.sin(angle) * 35;
  const dz = Math.cos(angle) * 35;

  m.bases.player.airfield.position = { x: cx, y: h, z: cz };
  m.bases.player.airfield.runway.start = { x: Math.round(cx - dx), y: h, z: Math.round(cz - dz) };
  m.bases.player.airfield.runway.end = { x: Math.round(cx + dx), y: h, z: Math.round(cz + dz) };
  m.bases.player.airfield.runway.heading = angle;
  m.bases.player.airfield.runway.height = h;
  m.bases.player.airfield.airSpawn.position = { x: Math.round(cx - dx * 1.5), y: 65, z: Math.round(cz - dz * 1.5) };
  m.bases.player.airfield.airSpawn.heading = angle;
  m.spawnPoints.player.air = { x: Math.round(cx - dx * 1.5), y: 65, z: Math.round(cz - dz * 1.5), heading: angle };

  m.bases.player.airfield.structures[0].position = { x: cx - 20, y: h + 2.5, z: cz };
  m.bases.player.airfield.structures[1].position = { x: cx + 20, y: h, z: cz - 20 };
  m.bases.player.airfield.structures[2].position = { x: cx - 20, y: h, z: cz + 20 };
  m.bases.player.airfield.structures[3].position = { x: cx + 20, y: h, z: cz + 20 };
}

// 2. sea_cave runway at (50, -400), height 21.44m, heading 0.3
{
  const m = data.maps.find(m => m.id === 'sea_cave');
  const cx = 50, cz = -400, h = 21.44, angle = 0.3;
  const dx = Math.sin(angle) * 35;
  const dz = Math.cos(angle) * 35;

  m.bases.player.airfield.position = { x: cx, y: h, z: cz };
  m.bases.player.airfield.runway.start = { x: Math.round(cx - dx), y: h, z: Math.round(cz - dz) };
  m.bases.player.airfield.runway.end = { x: Math.round(cx + dx), y: h, z: Math.round(cz + dz) };
  m.bases.player.airfield.runway.heading = angle;
  m.bases.player.airfield.runway.height = h;
  m.bases.player.airfield.airSpawn.position = { x: Math.round(cx - dx * 1.5), y: 65, z: Math.round(cz - dz * 1.5) };
  m.bases.player.airfield.airSpawn.heading = angle;
  m.spawnPoints.player.air = { x: Math.round(cx - dx * 1.5), y: 65, z: Math.round(cz - dz * 1.5), heading: angle };

  m.bases.player.airfield.structures[0].position = { x: cx - 20, y: h + 2.5, z: cz };
  m.bases.player.airfield.structures[1].position = { x: cx + 20, y: h, z: cz - 20 };
  m.bases.player.airfield.structures[2].position = { x: cx - 20, y: h, z: cz + 20 };
  m.bases.player.airfield.structures[3].position = { x: cx + 20, y: h, z: cz + 20 };
}

fs.writeFileSync(mapsPath, JSON.stringify(data, null, 2));
fs.writeFileSync(publicMapsPath, JSON.stringify(data, null, 2));
console.log('FINAL_RUNWAYS_APPLIED');
