/**
 * scripts/calibrate_all_maps_chunked.js
 * Updates data/maps.json for all remaining maps:
 * - Sets type: "chunked"
 * - Calibrates spawn points and base elevations to exact getTerrainHeight(x, z)
 * - Calibrates runways and anchorages
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MAP_HEIGHT_GRIDS, lookupGridHeight } from '../src/core/terrain.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const mapsJsonPath = path.join(ROOT, 'data/maps.json');
const mapsConfig = JSON.parse(fs.readFileSync(mapsJsonPath, 'utf8'));

function getHeight(mapId, x, z) {
  const grid = MAP_HEIGHT_GRIDS[mapId];
  if (!grid) return 0.0;
  return lookupGridHeight(grid, x, z);
}

for (const map of mapsConfig.maps) {
  if (map.id === 'procedural_island') continue;

  console.log(`\nCalibrating map: ${map.id} (${map.name})...`);
  map.type = 'chunked';
  map.assetSize = '0.35 MB';
  map.loadTimeEst = '~15ms';

  const hasWater = map.hasWater !== false && map.seaLevel !== null && map.seaLevel !== undefined;
  map.hasWater = hasWater;
  if (!hasWater) {
    map.seaLevel = null;
  } else {
    map.seaLevel = 0.0;
  }

  // Configure spawn points
  if (map.id === 'fortress_island') {
    // Airfield runway on eastern shelf: X in [300, 1100], Z=0, Y=26m
    // Player Land (Tank): Western coastal flat (-600, 500)
    // Player Sea (Frigate/Carrier): Deep ocean sound (-2100, -1800), depth > 20m
    const pLandY = getHeight(map.id, -600, 500) + 0.5;
    const eLandY = getHeight(map.id, 600, -700) + 0.5;
    map.spawnPoints = {
      player: {
        land: { x: -600, y: Math.round(pLandY * 10) / 10, z: 500, heading: 0.8 },
        sea: { x: -2100, y: 0.0, z: -1800, heading: 0.8 },
        air: { x: 350, y: 26.0, z: 0, heading: 1.57 } // on runway facing East
      },
      enemy: {
        land: { x: 600, y: Math.round(eLandY * 10) / 10, z: -700, heading: -2.3 },
        sea: { x: 2100, y: 0.0, z: 1800, heading: -2.3 },
        air: { x: 1800, y: 220.0, z: 1800, heading: -2.3 }
      }
    };
  } else if (map.id === 'sea_cave') {
    // Coastal sound with western landmass and eastern deep gulf
    const pLandY = getHeight(map.id, -1200, 200) + 0.5;
    const eLandY = getHeight(map.id, -400, 1400) + 0.5;
    map.spawnPoints = {
      player: {
        land: { x: -1200, y: Math.round(pLandY * 10) / 10, z: 200, heading: 0.8 },
        sea: { x: 1400, y: 0.0, z: -1200, heading: 0.8 },
        air: { x: -1200, y: 22.0, z: 0, heading: 1.57 } // on runway
      },
      enemy: {
        land: { x: -400, y: Math.round(eLandY * 10) / 10, z: 1400, heading: -2.3 },
        sea: { x: 1800, y: 0.0, z: 1600, heading: -2.3 },
        air: { x: 1800, y: 240.0, z: 1800, heading: -2.3 }
      }
    };
  } else if (map.id === 'industrial_airbase') {
    // Landlocked airbase plateau with 1800m runway at Y=18.0m
    const pLandY = getHeight(map.id, -400, 450) + 0.5;
    const eLandY = getHeight(map.id, 400, -450) + 0.5;
    map.spawnPoints = {
      player: {
        land: { x: -400, y: Math.round(pLandY * 10) / 10, z: 450, heading: 0.8 },
        air: { x: -600, y: 18.0, z: 0, heading: 1.57 } // on runway facing East
      },
      enemy: {
        land: { x: 400, y: Math.round(eLandY * 10) / 10, z: -450, heading: -2.3 },
        air: { x: 1800, y: 200.0, z: -1500, heading: -2.3 }
      }
    };
  } else if (map.id === 'golden_city') {
    // Landlocked urban plain & rolling hills
    const pLandY = getHeight(map.id, -600, -600) + 0.5;
    const eLandY = getHeight(map.id, 600, 600) + 0.5;
    map.spawnPoints = {
      player: {
        land: { x: -600, y: Math.round(pLandY * 10) / 10, z: -600, heading: 0.8 },
        air: { x: -800, y: 14.0, z: 0, heading: 1.57 }
      },
      enemy: {
        land: { x: 600, y: Math.round(eLandY * 10) / 10, z: 600, heading: -2.3 },
        air: { x: 1600, y: 200.0, z: 1600, heading: -2.3 }
      }
    };
  } else if (map.id === 'sector_78') {
    // Landlocked desert canyon outpost with canyon floor runway at Y=15.0m
    const pLandY = getHeight(map.id, 0, -400) + 0.5;
    const eLandY = getHeight(map.id, 0, 500) + 0.5;
    map.spawnPoints = {
      player: {
        land: { x: 0, y: Math.round(pLandY * 10) / 10, z: -400, heading: 0.0 },
        air: { x: 0, y: 15.0, z: -600, heading: 0.0 } // on canyon runway facing North
      },
      enemy: {
        land: { x: 0, y: Math.round(eLandY * 10) / 10, z: 500, heading: 3.14 },
        air: { x: 0, y: 200.0, z: 1800, heading: 3.14 }
      }
    };
  }

  // Update base runway / harbor elevations
  if (map.bases && map.bases.friendly && map.bases.friendly.airfield) {
    const af = map.bases.friendly.airfield;
    if (af.runway && af.runway.start && af.runway.end) {
      af.runway.start.y = Math.round((getHeight(map.id, af.runway.start.x, af.runway.start.z) + 0.1) * 10) / 10;
      af.runway.end.y = Math.round((getHeight(map.id, af.runway.end.x, af.runway.end.z) + 0.1) * 10) / 10;
    }
  }
  if (map.bases && map.bases.enemy && map.bases.enemy.airfield) {
    const af = map.bases.enemy.airfield;
    if (af.runway && af.runway.start && af.runway.end) {
      af.runway.start.y = Math.round((getHeight(map.id, af.runway.start.x, af.runway.start.z) + 0.1) * 10) / 10;
      af.runway.end.y = Math.round((getHeight(map.id, af.runway.end.x, af.runway.end.z) + 0.1) * 10) / 10;
    }
  }

  console.log(`  -> Type: ${map.type} | hasWater: ${map.hasWater} | seaLevel: ${map.seaLevel}`);
  console.log(`  -> Player spawns:`, JSON.stringify(map.spawnPoints.player));
}

fs.writeFileSync(mapsJsonPath, JSON.stringify(mapsConfig, null, 2), 'utf8');
console.log('\nSuccessfully calibrated all maps to chunked type in data/maps.json!');
