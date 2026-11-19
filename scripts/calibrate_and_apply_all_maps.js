import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

console.log('=== CALIBRATING ALL 7 MAPS FOR 60% MIN SPAWN DISTANCE ===\n');

for (const m of mapsData.maps) {
  setActiveTerrainMap(m.id);
  const maxAxis = Math.max(m.size.width, m.size.depth);
  const minReq = Math.round(maxAxis * 0.6);
  m.minSpawnDistanceRatio = 0.6;
  m.minSpawnDistance = minReq;

  const r = m.playableBounds?.radius || (maxAxis / 2);
  const rWarn = m.playableBounds?.warningRadius || (r * 0.85);

  console.log(`\n---------------- ${m.id} (${m.name}) [MaxAxis: ${maxAxis}, 60%: ${minReq}m] ----------------`);

  // 1. Land Search
  const stepL = Math.max(5, Math.floor(r / 40));
  let landCandidates = [];
  for (let x = -rWarn; x <= rWarn; x += stepL) {
    for (let z = -rWarn; z <= rWarn; z += stepL) {
      if (m.playableBounds?.type === 'circle' && (x*x + z*z > rWarn*rWarn*0.95)) continue;
      const info = getTerrainAt(x, z);
      if (info.type === 'land' && info.isDrivable && info.slope < 0.35) {
        landCandidates.push({ x, z, h: info.height, slope: info.slope });
      }
    }
  }

  // Find best land pair
  let bestLand = null, maxLandD = 0;
  for (let i = 0; i < landCandidates.length; i++) {
    for (let j = i + 1; j < landCandidates.length; j++) {
      const d = Math.hypot(landCandidates[i].x - landCandidates[j].x, landCandidates[i].z - landCandidates[j].z);
      if (d >= minReq && d > maxLandD) {
        maxLandD = d;
        bestLand = (landCandidates[i].x + landCandidates[i].z < landCandidates[j].x + landCandidates[j].z)
          ? [landCandidates[i], landCandidates[j]]
          : [landCandidates[j], landCandidates[i]];
      }
    }
  }

  // 2. Sea Search
  const stepS = Math.max(10, Math.floor(r / 30));
  let seaCandidates = [];
  for (let x = -rWarn; x <= rWarn; x += stepS) {
    for (let z = -rWarn; z <= rWarn; z += stepS) {
      if (m.playableBounds?.type === 'circle' && (x*x + z*z > rWarn*rWarn*0.95)) continue;
      const info = getTerrainAt(x, z);
      if (info.type === 'sea' && info.isNavigable && info.waterDepth >= 3.5) {
        seaCandidates.push({ x, z, h: info.height, depth: info.waterDepth });
      }
    }
  }

  let bestSea = null, maxSeaD = 0;
  for (let i = 0; i < seaCandidates.length; i++) {
    for (let j = i + 1; j < seaCandidates.length; j++) {
      const d = Math.hypot(seaCandidates[i].x - seaCandidates[j].x, seaCandidates[i].z - seaCandidates[j].z);
      if (d >= minReq && d > maxSeaD) {
        maxSeaD = d;
        bestSea = (seaCandidates[i].x + seaCandidates[i].z < seaCandidates[j].x + seaCandidates[j].z)
          ? [seaCandidates[i], seaCandidates[j]]
          : [seaCandidates[j], seaCandidates[i]];
      }
    }
  }

  console.log(`  Land: found ${landCandidates.length} pts, bestDist=${maxLandD.toFixed(1)}m`);
  if (bestLand) {
    console.log(`    Player: (${bestLand[0].x}, ${bestLand[0].z}, h=${bestLand[0].h.toFixed(1)})`);
    console.log(`    Enemy:  (${bestLand[1].x}, ${bestLand[1].z}, h=${bestLand[1].h.toFixed(1)})`);
  }
  console.log(`  Sea:  found ${seaCandidates.length} pts, bestDist=${maxSeaD.toFixed(1)}m`);
  if (bestSea) {
    console.log(`    Player: (${bestSea[0].x}, ${bestSea[0].z}, depth=${bestSea[0].depth.toFixed(1)}m)`);
    console.log(`    Enemy:  (${bestSea[1].x}, ${bestSea[1].z}, depth=${bestSea[1].depth.toFixed(1)}m)`);
  }
}
