import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

console.log('=== ACCURATE TERRAIN CONTACT AUDIT ===\n');

for (const map of mapsData.maps) {
  setActiveTerrainMap(map.id);
  const seaLevel = map.seaLevel !== undefined ? map.seaLevel : 0;

  console.log(`\n---------------- ${map.id} (${map.name}) [seaLevel: ${seaLevel}] ----------------`);

  const pb = map.bases?.player;
  const eb = map.bases?.enemy;

  // Ground Spawns
  const pgPos = pb?.ground_base?.spawnPoint?.position;
  const egPos = eb?.ground_base?.spawnPoint?.position;

  const pgH = pgPos ? getTerrainHeight(pgPos.x, pgPos.z) : null;
  const egH = egPos ? getTerrainHeight(egPos.x, egPos.z) : null;

  const pgAt = pgPos ? getTerrainAt(pgPos.x, pgPos.z) : null;
  const egAt = egPos ? getTerrainAt(egPos.x, egPos.z) : null;

  console.log(`Player Ground Spawn: cfg=(${pgPos?.x}, ${pgPos?.y}, ${pgPos?.z}) | terrainH=${pgH?.toFixed(2)}m, isLand=${pgAt?.type === 'land'}, slope=${pgAt?.slope?.toFixed(3)}, drivable=${pgAt?.isDrivable}`);
  console.log(`Enemy Ground Spawn:  cfg=(${egPos?.x}, ${egPos?.y}, ${egPos?.z}) | terrainH=${egH?.toFixed(2)}m, isLand=${egAt?.type === 'land'}, slope=${egAt?.slope?.toFixed(3)}, drivable=${egAt?.isDrivable}`);

  // Naval Spawns
  const pnPos = pb?.naval_port?.spawnPoint?.position;
  const enPos = eb?.naval_port?.spawnPoint?.position;

  const pnH = pnPos ? getTerrainHeight(pnPos.x, pnPos.z) : null;
  const enH = enPos ? getTerrainHeight(enPos.x, enPos.z) : null;

  const pnAt = pnPos ? getTerrainAt(pnPos.x, pnPos.z) : null;
  const enAt = enPos ? getTerrainAt(enPos.x, enPos.z) : null;

  console.log(`Player Naval Spawn:  cfg=(${pnPos?.x}, ${pnPos?.y}, ${pnPos?.z}) | terrainH=${pnH?.toFixed(2)}m, waterDepth=${pnAt?.waterDepth?.toFixed(2)}m, isNavigable=${pnAt?.isNavigable}`);
  console.log(`Enemy Naval Spawn:   cfg=(${enPos?.x}, ${enPos?.y}, ${enPos?.z}) | terrainH=${enH?.toFixed(2)}m, waterDepth=${enAt?.waterDepth?.toFixed(2)}m, isNavigable=${enAt?.isNavigable}`);

  // Airfield Runway & Air Ingress
  const prw = pb?.airfield?.runway;
  const rwStartH = prw ? getTerrainHeight(prw.start.x, prw.start.z) : 0;
  const rwEndH = prw ? getTerrainHeight(prw.end.x, prw.end.z) : 0;
  console.log(`Player Runway: cfgY=${prw?.start?.y} | startTerrain=${rwStartH.toFixed(2)}m, endTerrain=${rwEndH.toFixed(2)}m`);

  const pair = pb?.airfield?.airSpawn?.position;
  const pairH = pair ? getTerrainHeight(pair.x, pair.z) : 0;
  console.log(`Player Air Ingress: cfgAlt=${pair?.y}m | terrainH=${pairH.toFixed(2)}m, clearance=${(pair?.y - pairH).toFixed(2)}m`);
}
