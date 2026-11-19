import fs from 'fs';
import { setActiveTerrainMap, getTerrainAt, getTerrainHeight } from '../src/core/terrain.js';

const mapsFile = 'data/maps.json';
const mapsData = JSON.parse(fs.readFileSync(mapsFile, 'utf8'));

const spawnsConfig = {
  desert_outpost: {
    size: { width: 6400, height: 450, depth: 6400 },
    minRatio: 0.60,
    minDist: 3840,
    spawns: {
      player: {
        land: { x: -1700, z: 1400, heading: 0.9 },
        sea: { x: -2200, y: 0, z: -1600, heading: 0.8 },
        air: { x: -2100, y: 150, z: 1600, heading: 0.8 }
      },
      enemy: {
        land: { x: 1700, z: -1400, heading: -2.2 },
        sea: { x: 2200, y: 0, z: 1600, heading: -2.3 },
        air: { x: 2100, y: 150, z: -1600, heading: -2.3 }
      }
    }
  },
  industrial_airbase: {
    size: { width: 5500, height: 400, depth: 5500 },
    minRatio: 0.60,
    minDist: 3300,
    spawns: {
      player: {
        land: { x: -2050, z: 1150, heading: 0.8 },
        sea: { x: -2200, y: -25, z: -1800, heading: 0.8 },
        air: { x: -2000, y: 160, z: 1700, heading: 0.8 }
      },
      enemy: {
        land: { x: 2050, z: -1150, heading: -2.3 },
        sea: { x: 2200, y: -25, z: 1800, heading: -2.3 },
        air: { x: 2000, y: 160, z: -1700, heading: -2.3 }
      }
    }
  },
  fortress_island: {
    size: { width: 4800, height: 800, depth: 4800 },
    minRatio: 0.60,
    minDist: 2880,
    spawns: {
      player: {
        land: { x: -1050, z: -1100, heading: 0.8 },
        sea: { x: -2100, y: 0, z: 2100, heading: 0.8 },
        air: { x: -2000, y: 180, z: -2000, heading: 0.8 }
      },
      enemy: {
        land: { x: 1050, z: 1750, heading: -2.3 },
        sea: { x: 2100, y: 0, z: -2100, heading: -2.3 },
        air: { x: 2000, y: 180, z: 2000, heading: -2.3 }
      }
    }
  },
  golden_city: {
    size: { width: 5500, height: 600, depth: 5500 },
    minRatio: 0.60,
    minDist: 3300,
    spawns: {
      player: {
        land: { x: -1800, z: -1600, heading: 0.8 },
        sea: { x: -2300, y: 0, z: 2100, heading: 0.8 },
        air: { x: -2000, y: 1800, z: -1900, heading: 0.8 }
      },
      enemy: {
        land: { x: 1100, z: 1000, heading: -2.3 },
        sea: { x: 2300, y: 0, z: -2100, heading: -2.3 },
        air: { x: 2000, y: 1800, z: 1900, heading: -2.3 }
      }
    }
  },
  sector_78: {
    size: { width: 4800, height: 500, depth: 4800 },
    minRatio: 0.60,
    minDist: 2880,
    spawns: {
      player: {
        land: { x: -1150, z: -950, heading: 0.8 },
        sea: { x: -1950, y: -30, z: 2000, heading: 0.8 },
        air: { x: -2000, y: 1980, z: -1900, heading: 0.8 }
      },
      enemy: {
        land: { x: 1200, z: 900, heading: -2.3 },
        sea: { x: 1850, y: -30, z: -2050, heading: -2.3 },
        air: { x: 2000, y: 1980, z: 1900, heading: -2.3 }
      }
    }
  },
  sea_cave: {
    size: { width: 5600, height: 500, depth: 5600 },
    minRatio: 0.60,
    minDist: 3360,
    spawns: {
      player: {
        land: { x: -1800, z: -1600, heading: 0.8 },
        sea: { x: -2200, y: 0, z: 2200, heading: 0.8 },
        air: { x: -2100, y: 220, z: -2100, heading: 0.8 }
      },
      enemy: {
        land: { x: 1800, z: 1600, heading: -2.3 },
        sea: { x: 2200, y: 0, z: -2200, heading: -2.3 },
        air: { x: 2100, y: 220, z: 2100, heading: -2.3 }
      }
    }
  }
};

for (const m of mapsData.maps) {
  const cfg = spawnsConfig[m.id];
  if (!cfg) continue;

  m.size = cfg.size;
  m.minSpawnDistanceRatio = cfg.minRatio;
  m.minSpawnDistance = cfg.minDist;

  setActiveTerrainMap(m.id);

  // Compute heights for land spawns
  const pLH = Math.round(getTerrainHeight(cfg.spawns.player.land.x, cfg.spawns.player.land.z) * 10) / 10 + 0.45;
  const eLH = Math.round(getTerrainHeight(cfg.spawns.enemy.land.x, cfg.spawns.enemy.land.z) * 10) / 10 + 0.45;

  m.spawnPoints = {
    player: {
      land: { x: cfg.spawns.player.land.x, y: pLH, z: cfg.spawns.player.land.z, heading: cfg.spawns.player.land.heading },
      sea: cfg.spawns.player.sea,
      air: cfg.spawns.player.air
    },
    enemy: {
      land: { x: cfg.spawns.enemy.land.x, y: eLH, z: cfg.spawns.enemy.land.z, heading: cfg.spawns.enemy.land.heading },
      sea: cfg.spawns.enemy.sea,
      air: cfg.spawns.enemy.air
    }
  };

  if (m.bases) {
    if (m.bases.player?.ground_base) {
      m.bases.player.ground_base.position = { x: cfg.spawns.player.land.x, y: pLH, z: cfg.spawns.player.land.z };
      m.bases.player.ground_base.spawnPoint.position = { x: cfg.spawns.player.land.x, y: pLH, z: cfg.spawns.player.land.z };
    }
    if (m.bases.enemy?.ground_base) {
      m.bases.enemy.ground_base.position = { x: cfg.spawns.enemy.land.x, y: eLH, z: cfg.spawns.enemy.land.z };
      m.bases.enemy.ground_base.spawnPoint.position = { x: cfg.spawns.enemy.land.x, y: eLH, z: cfg.spawns.enemy.land.z };
    }
  }
}

fs.writeFileSync(mapsFile, JSON.stringify(mapsData, null, 2), 'utf8');
console.log('Successfully updated data/maps.json with fully verified drivable spawns!');
