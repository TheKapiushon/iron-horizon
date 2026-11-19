import fs from 'fs';
import { setActiveTerrainMap, getTerrainAt } from '../src/core/terrain.js';

const maps = JSON.parse(fs.readFileSync('data/maps.json', 'utf8')).maps;

for (const m of maps) {
  setActiveTerrainMap(m.id);
  console.log('====================================');
  console.log('MAP:', m.id, `"${m.name}"`, 'Bounds radius:', m.playableBounds?.radius, 'warningRadius:', m.playableBounds?.warningRadius);

  const spawns = [];
  if (m.spawnPoints?.player?.sea) spawns.push({ name: 'spawnPoints.player.sea', ...m.spawnPoints.player.sea });
  if (m.spawnPoints?.enemy?.sea) spawns.push({ name: 'spawnPoints.enemy.sea', ...m.spawnPoints.enemy.sea });
  if (m.bases?.player?.naval_port?.spawnPoint) spawns.push({ name: 'bases.player.naval_port', ...m.bases.player.naval_port.spawnPoint.position });
  if (m.bases?.enemy?.naval_port?.spawnPoint) spawns.push({ name: 'bases.enemy.naval_port', ...m.bases.enemy.naval_port.spawnPoint.position });

  for (const s of spawns) {
    const terr = getTerrainAt(s.x, s.z);
    const dist = Math.hypot(s.x, s.z);
    const isOutOfBounds = m.playableBounds ? (m.playableBounds.type === 'circle' ? dist > m.playableBounds.radius : false) : false;
    const isWarning = m.playableBounds ? (m.playableBounds.type === 'circle' ? dist > m.playableBounds.warningRadius : false) : false;

    console.log(`  ${s.name} at (${s.x}, ${s.z}): dist=${dist.toFixed(1)}, type=${terr.type}, waterDepth=${terr.waterDepth}, isNavigable=${terr.isNavigable}, height=${terr.height.toFixed(2)}, warning=${isWarning}, out=${isOutOfBounds}`);
  }
}
