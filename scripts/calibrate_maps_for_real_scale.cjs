const fs = require('fs');
const path = require('path');

const mapsJsonPath = 'D:/IronHorizon/data/maps.json';
const pubMapsJsonPath = 'D:/IronHorizon/public/data/maps.json';

const mapsData = JSON.parse(fs.readFileSync(mapsJsonPath, 'utf8'));

// Load height grids for verification
const heightGrids = {};
['desert_outpost', 'fortress_island', 'golden_city', 'industrial_airbase', 'sector_78', 'sea_cave'].forEach(id => {
  try {
    heightGrids[id] = JSON.parse(fs.readFileSync(`D:/IronHorizon/data/${id}_heights.json`, 'utf8'));
  } catch (e) {
    console.warn(`Could not load height grid for ${id}:`, e.message);
  }
});

function getGridHeight(mapId, x, z) {
  const g = heightGrids[mapId];
  if (!g || !g.heights) return 0;
  if (x < g.minX || x > g.maxX || z < g.minZ || z > g.maxZ) return -20.0;
  const gx = (x - g.minX) / g.stepX;
  const gz = (z - g.minZ) / g.stepZ;
  const x0 = Math.max(0, Math.min(g.gridRes - 1, Math.floor(gx)));
  const x1 = Math.max(0, Math.min(g.gridRes - 1, x0 + 1));
  const z0 = Math.max(0, Math.min(g.gridRes - 1, Math.floor(gz)));
  const z1 = Math.max(0, Math.min(g.gridRes - 1, z0 + 1));
  const fx = gx - x0, fz = gz - z0;
  const h00 = g.heights[z0 * g.gridRes + x0];
  const h10 = g.heights[z0 * g.gridRes + x1];
  const h01 = g.heights[z1 * g.gridRes + x0];
  const h11 = g.heights[z1 * g.gridRes + x1];
  return (h00 * (1 - fx) + h10 * fx) * (1 - fz) + (h01 * (1 - fx) + h11 * fx) * fz;
}

const MAP_SPECIFICATIONS = {
  desert_outpost: {
    name: 'Sinai Gulf',
    nameFa: 'خلیج سینا (صحرای کوهستانی)',
    sourceFile: 'assets/maps/new_map.glb',
    glbPath: '/models/maps/desert_map.glb',
    scale: 100.0,
    originOffset: { x: 267.0, y: 0.0, z: -182.0 },
    seaLevel: 0.0,
    radius: 3200,
    flightCeiling: 1500,
    size: { width: 6400, height: 450, depth: 6400 },
    spawns: {
      player: {
        land: { x: -1400, z: 600, heading: 0.9 },
        sea: { x: -1800, z: -1400, heading: 0.7 },
        air: { x: -1800, z: -1200, heading: 0.75, altitude: 220 }
      },
      enemy: {
        land: { x: 1400, z: -600, heading: -2.2 },
        sea: { x: 1800, z: 1400, heading: -2.4 },
        air: { x: 1800, z: 1200, heading: -2.35, altitude: 220 }
      }
    },
    runways: {
      player: {
        start: { x: -1800, z: -800 },
        end: { x: -600, z: -400 },
        heading: 0.32,
        length: 1264,
        width: 60
      },
      enemy: {
        start: { x: 1800, z: 800 },
        end: { x: 600, z: 400 },
        heading: -2.82,
        length: 1264,
        width: 60
      }
    }
  },

  fortress_island: {
    name: 'Fortress Island',
    nameFa: 'جزیره دژ مستحکم (سنگر دریایی)',
    sourceFile: 'assets/maps/fortress_island.glb',
    glbPath: '/models/maps/fortress_island.glb',
    scale: 0.55,
    originOffset: { x: -2584.2, y: 0.0, z: 2758.3 },
    seaLevel: 0.0,
    radius: 3500,
    flightCeiling: 1500,
    size: { width: 7000, height: 800, depth: 7000 },
    spawns: {
      player: {
        land: { x: -800, z: -500, heading: 0.8 },
        sea: { x: -2100, z: -1600, heading: 0.6 },
        air: { x: -2000, z: -1800, heading: 0.7, altitude: 250 }
      },
      enemy: {
        land: { x: 800, z: 500, heading: -2.3 },
        sea: { x: 2100, z: 1600, heading: -2.5 },
        air: { x: 2000, z: 1800, heading: -2.4, altitude: 250 }
      }
    },
    runways: {
      player: {
        start: { x: -1600, z: -900 },
        end: { x: -400, z: -900 },
        heading: 0.0,
        length: 1200,
        width: 60
      },
      enemy: {
        start: { x: 1600, z: 900 },
        end: { x: 400, z: 900 },
        heading: Math.PI,
        length: 1200,
        width: 60
      }
    }
  },

  golden_city: {
    name: 'Golden City Waterfront',
    nameFa: 'شهر طلایی (کلان‌شهر ساحلی)',
    sourceFile: 'assets/maps/gm_goldencity_map_3_-_32.glb',
    glbPath: '/models/maps/golden_city.glb',
    scale: 5.0,
    originOffset: { x: 0.0, y: -15.0, z: 15.0 },
    seaLevel: 0.0,
    radius: 3000,
    flightCeiling: 1500,
    size: { width: 6000, height: 600, depth: 6000 },
    spawns: {
      player: {
        land: { x: -1000, z: -400, heading: 0.8 },
        sea: { x: -1800, z: -1400, heading: 0.6 },
        air: { x: -1600, z: -1600, heading: 0.7, altitude: 240 }
      },
      enemy: {
        land: { x: 1000, z: 400, heading: -2.3 },
        sea: { x: 1800, z: 1400, heading: -2.5 },
        air: { x: 1600, z: 1600, heading: -2.4, altitude: 240 }
      }
    },
    runways: {
      player: {
        start: { x: -1400, z: -800 },
        end: { x: -200, z: -800 },
        heading: 0.0,
        length: 1200,
        width: 60
      },
      enemy: {
        start: { x: 1400, z: 800 },
        end: { x: 200, z: 800 },
        heading: Math.PI,
        length: 1200,
        width: 60
      }
    }
  },

  industrial_airbase: {
    name: 'Industrial Airbase',
    nameFa: 'پایگاه هوایی و منطقه صنعتی',
    sourceFile: 'assets/maps/chicken_shoot_gun_-_industrial_map.glb',
    glbPath: '/models/maps/industrial_airbase.glb',
    scale: 12.0,
    originOffset: { x: 0.0, y: 10.0, z: 0.0 },
    seaLevel: -25.0,
    radius: 3000,
    flightCeiling: 1500,
    size: { width: 6000, height: 400, depth: 6000 },
    spawns: {
      player: {
        land: { x: -800, z: -400, heading: 0.8 },
        sea: { x: -1700, z: -1300, heading: 0.6 },
        air: { x: -1600, z: -1600, heading: 0.7, altitude: 220 }
      },
      enemy: {
        land: { x: 800, z: 400, heading: -2.3 },
        sea: { x: 1700, z: 1300, heading: -2.5 },
        air: { x: 1600, z: 1600, heading: -2.4, altitude: 220 }
      }
    },
    runways: {
      player: {
        start: { x: -1500, z: -700 },
        end: { x: -300, z: -700 },
        heading: 0.0,
        length: 1200,
        width: 60
      },
      enemy: {
        start: { x: 1500, z: 700 },
        end: { x: 300, z: 700 },
        heading: Math.PI,
        length: 1200,
        width: 60
      }
    }
  },

  sector_78: {
    name: 'Sector 78 Outpost',
    nameFa: 'پایگاه نظامی بخش ۷۸',
    sourceFile: 'assets/maps/map_78.glb',
    glbPath: '/models/maps/sector_78.glb',
    scale: 4.5,
    originOffset: { x: 6.3, y: -10.0, z: 335.5 },
    seaLevel: -30.0,
    radius: 3000,
    flightCeiling: 1500,
    size: { width: 6000, height: 500, depth: 6000 },
    spawns: {
      player: {
        land: { x: -900, z: -500, heading: 0.8 },
        sea: { x: -1700, z: -1300, heading: 0.6 },
        air: { x: -1600, z: -1600, heading: 0.7, altitude: 250 }
      },
      enemy: {
        land: { x: 900, z: 500, heading: -2.3 },
        sea: { x: 1700, z: 1300, heading: -2.5 },
        air: { x: 1600, z: 1600, heading: -2.4, altitude: 250 }
      }
    },
    runways: {
      player: {
        start: { x: -1400, z: -600 },
        end: { x: -200, z: -600 },
        heading: 0.0,
        length: 1200,
        width: 60
      },
      enemy: {
        start: { x: 1400, z: 600 },
        end: { x: 200, z: 600 },
        heading: Math.PI,
        length: 1200,
        width: 60
      }
    }
  },

  sea_cave: {
    name: 'Umanose Sea Arches',
    nameFa: 'صخره و غار دریایی اومانوئوسه',
    sourceFile: 'assets/maps/umanosehorseback_sea_cave.glb',
    glbPath: '/models/maps/sea_cave.glb',
    scale: 38.0,
    originOffset: { x: 1123.3, y: 0.0, z: 852.0 },
    seaLevel: 0.0,
    radius: 3000,
    flightCeiling: 1500,
    size: { width: 6000, height: 500, depth: 6000 },
    spawns: {
      player: {
        land: { x: -700, z: -300, heading: 0.8 },
        sea: { x: -1800, z: -1400, heading: 0.6 },
        air: { x: -1600, z: -1600, heading: 0.7, altitude: 240 }
      },
      enemy: {
        land: { x: 700, z: 300, heading: -2.3 },
        sea: { x: 1800, z: 1400, heading: -2.5 },
        air: { x: 1600, z: 1600, heading: -2.4, altitude: 240 }
      }
    },
    runways: {
      player: {
        start: { x: -1500, z: -800 },
        end: { x: -300, z: -800 },
        heading: 0.0,
        length: 1200,
        width: 60
      },
      enemy: {
        start: { x: 1500, z: 800 },
        end: { x: 300, z: 800 },
        heading: Math.PI,
        length: 1200,
        width: 60
      }
    }
  }
};

// Update maps
mapsData.defaultMap = 'desert_outpost';

mapsData.maps.forEach(map => {
  if (map.id === 'procedural_island') {
    map.debugOnly = true;
    map.hidden = true;
    map.name = 'Iron Atoll (Procedural Debug)';
    map.nameFa = 'جزیره آهن (دیباگ / رویه‌ای)';
    return;
  }

  const spec = MAP_SPECIFICATIONS[map.id];
  if (!spec) return;

  map.name = spec.name;
  map.nameFa = spec.nameFa;
  map.sourceFile = spec.sourceFile;
  map.glbPath = spec.glbPath;
  map.scale = spec.scale;
  map.originOffset = spec.originOffset;
  map.seaLevel = spec.seaLevel;
  map.size = spec.size;
  map.debugOnly = false;
  map.hidden = false;

  const R = spec.radius;
  map.playableBounds = {
    type: 'circle',
    radius: R,
    warningRadius: Math.round(R * 0.88),
    minX: -R,
    maxX: R,
    minZ: -R,
    maxZ: R,
    flightCeiling: spec.flightCeiling
  };

  // Compute terrain height for spawn points
  const pLandY = Math.max(spec.seaLevel + 1.0, getGridHeight(map.id, spec.spawns.player.land.x, spec.spawns.player.land.z));
  const eLandY = Math.max(spec.seaLevel + 1.0, getGridHeight(map.id, spec.spawns.enemy.land.x, spec.spawns.enemy.land.z));
  const pAirY = spec.spawns.player.air.altitude;
  const eAirY = spec.spawns.enemy.air.altitude;

  map.spawnPoints = {
    player: {
      land: { x: spec.spawns.player.land.x, y: Number(pLandY.toFixed(1)), z: spec.spawns.player.land.z, heading: spec.spawns.player.land.heading },
      sea: { x: spec.spawns.player.sea.x, y: spec.seaLevel, z: spec.spawns.player.sea.z, heading: spec.spawns.player.sea.heading },
      air: { x: spec.spawns.player.air.x, y: pAirY, z: spec.spawns.player.air.z, heading: spec.spawns.player.air.heading }
    },
    enemy: {
      land: { x: spec.spawns.enemy.land.x, y: Number(eLandY.toFixed(1)), z: spec.spawns.enemy.land.z, heading: spec.spawns.enemy.land.heading },
      sea: { x: spec.spawns.enemy.sea.x, y: spec.seaLevel, z: spec.spawns.enemy.sea.z, heading: spec.spawns.enemy.sea.heading },
      air: { x: spec.spawns.enemy.air.x, y: eAirY, z: spec.spawns.enemy.air.z, heading: spec.spawns.enemy.air.heading }
    }
  };

  // Calibrate base positions and runway
  const rwP = spec.runways.player;
  const rwE = spec.runways.enemy;
  const rwPY = getGridHeight(map.id, (rwP.start.x + rwP.end.x) / 2, (rwP.start.z + rwP.end.z) / 2);
  const rwEY = getGridHeight(map.id, (rwE.start.x + rwE.end.x) / 2, (rwE.start.z + rwE.end.z) / 2);

  if (map.bases?.player?.airfield) {
    const af = map.bases.player.airfield;
    af.position = { x: Math.round((rwP.start.x + rwP.end.x) / 2), y: Number((rwPY + 0.5).toFixed(1)), z: Math.round((rwP.start.z + rwP.end.z) / 2) };
    if (af.runway) {
      af.runway.start = { x: rwP.start.x, y: Number(rwPY.toFixed(1)), z: rwP.start.z };
      af.runway.end = { x: rwP.end.x, y: Number(rwPY.toFixed(1)), z: rwP.end.z };
      af.runway.heading = rwP.heading;
      af.runway.length = rwP.length;
      af.runway.width = rwP.width;
      af.runway.height = Number(rwPY.toFixed(1));
    }
    if (af.airSpawn) {
      af.airSpawn.position = { x: spec.spawns.player.air.x, y: pAirY, z: spec.spawns.player.air.z, heading: spec.spawns.player.air.heading };
      af.airSpawn.altitude = pAirY;
      af.airSpawn.speed = 120;
    }
  }

  if (map.bases?.enemy?.airfield) {
    const af = map.bases.enemy.airfield;
    af.position = { x: Math.round((rwE.start.x + rwE.end.x) / 2), y: Number((rwEY + 0.5).toFixed(1)), z: Math.round((rwE.start.z + rwE.end.z) / 2) };
    if (af.runway) {
      af.runway.start = { x: rwE.start.x, y: Number(rwEY.toFixed(1)), z: rwE.start.z };
      af.runway.end = { x: rwE.end.x, y: Number(rwEY.toFixed(1)), z: rwE.end.z };
      af.runway.heading = rwE.heading;
      af.runway.length = rwE.length;
      af.runway.width = rwE.width;
      af.runway.height = Number(rwEY.toFixed(1));
    }
    if (af.airSpawn) {
      af.airSpawn.position = { x: spec.spawns.enemy.air.x, y: eAirY, z: spec.spawns.enemy.air.z, heading: spec.spawns.enemy.air.heading };
      af.airSpawn.altitude = eAirY;
      af.airSpawn.speed = 120;
    }
  }

  if (map.bases?.player?.ground_base) {
    map.bases.player.ground_base.position = { x: spec.spawns.player.land.x, y: Number(pLandY.toFixed(1)), z: spec.spawns.player.land.z };
  }
  if (map.bases?.enemy?.ground_base) {
    map.bases.enemy.ground_base.position = { x: spec.spawns.enemy.land.x, y: Number(eLandY.toFixed(1)), z: spec.spawns.enemy.land.z };
  }

  if (map.bases?.player?.naval_port) {
    map.bases.player.naval_port.position = { x: spec.spawns.player.sea.x, y: spec.seaLevel, z: spec.spawns.player.sea.z };
  }
  if (map.bases?.enemy?.naval_port) {
    map.bases.enemy.naval_port.position = { x: spec.spawns.enemy.sea.x, y: spec.seaLevel, z: spec.spawns.enemy.sea.z };
  }
});

fs.writeFileSync(mapsJsonPath, JSON.stringify(mapsData, null, 2));
fs.writeFileSync(pubMapsJsonPath, JSON.stringify(mapsData, null, 2));
console.log('Successfully calibrated all maps in maps.json and public/data/maps.json');
