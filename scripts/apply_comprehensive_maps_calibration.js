import fs from 'fs';
import { setActiveTerrainMap, getTerrainHeight, getTerrainAt } from '../src/core/terrain.js';

const mapsData = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));

const CALIBRATIONS = {
  procedural_island: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 120,
    spawnPoints: {
      player: {
        land: { x: -50, y: 7.0, z: -40, heading: 0.8 },
        sea: { x: -85, y: 0, z: -50, heading: 0.8 },
        air: { x: -65, y: 45, z: -65, heading: 0.8 }
      },
      enemy: {
        land: { x: 50, y: 4.6, z: 45, heading: -2.3 },
        sea: { x: 85, y: 0, z: 50, heading: -2.3 },
        air: { x: 65, y: 45, z: 65, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -50, y: 12, z: -45 }, airSpawn: { x: -55, y: 45, z: -50, heading: 0.8 }, runway: { start: { x: -65, y: 12, z: -45 }, end: { x: -35, y: 12, z: -45 }, heading: 0 } },
        ground_base: { pos: { x: -50, y: 7.0, z: -40 }, sam: { x: -45, y: 7.2, z: -35 } },
        naval_port: { pos: { x: -85, y: 0, z: -50 } }
      },
      enemy: {
        airfield: { pos: { x: 50, y: 12, z: 45 }, airSpawn: { x: 55, y: 45, z: 50, heading: -2.3 }, runway: { start: { x: 35, y: 12, z: 45 }, end: { x: 65, y: 12, z: 45 }, heading: 0 } },
        ground_base: { pos: { x: 50, y: 4.6, z: 45 }, sam: { x: 45, y: 6.0, z: 40 } },
        naval_port: { pos: { x: 85, y: 0, z: 50 } }
      }
    }
  },
  desert_outpost: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1460,
    spawnPoints: {
      player: {
        land: { x: -750, y: 35.0, z: 200, heading: 1.4 },
        sea: { x: -600, y: 0, z: -800, heading: 0.8 },
        air: { x: -800, y: 90, z: -800, heading: 0.8 }
      },
      enemy: {
        land: { x: 650, y: 15.6, z: -500, heading: -1.7 },
        sea: { x: 600, y: 0, z: 800, heading: -2.3 },
        air: { x: 800, y: 90, z: 800, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -800, y: 31.2, z: 200 }, airSpawn: { x: -800, y: 90, z: 200, heading: 1.4 }, runway: { start: { x: -900, y: 31.2, z: 200 }, end: { x: -700, y: 31.2, z: 200 }, heading: 0 } },
        ground_base: { pos: { x: -750, y: 35.0, z: 200 }, sam: { x: -720, y: 38.0, z: 220 } },
        naval_port: { pos: { x: -600, y: 0, z: -800 } }
      },
      enemy: {
        airfield: { pos: { x: 450, y: 72.0, z: -900 }, airSpawn: { x: 600, y: 110, z: -900, heading: -1.7 }, runway: { start: { x: 380, y: 73.0, z: -900 }, end: { x: 520, y: 70.0, z: -900 }, heading: 0 } },
        ground_base: { pos: { x: 650, y: 15.6, z: -500 }, sam: { x: 680, y: 22.0, z: -480 } },
        naval_port: { pos: { x: 600, y: 0, z: 800 } }
      }
    }
  },
  industrial_airbase: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1020,
    spawnPoints: {
      player: {
        land: { x: -550, y: 12, z: -250, heading: 0.8 },
        sea: { x: -880, y: -25, z: -880, heading: 0.8 },
        air: { x: -600, y: 65, z: -400, heading: 0.8 }
      },
      enemy: {
        land: { x: 550, y: 12, z: 250, heading: -2.3 },
        sea: { x: 880, y: -25, z: 880, heading: -2.3 },
        air: { x: 600, y: 65, z: 400, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -550, y: 4.5, z: -340 }, airSpawn: { x: -600, y: 65, z: -400, heading: 0.8 }, runway: { start: { x: -620, y: 4.5, z: -340 }, end: { x: -480, y: 4.5, z: -340 }, heading: 0 } },
        ground_base: { pos: { x: -550, y: 12, z: -250 }, sam: { x: -520, y: 14, z: -220 } },
        naval_port: { pos: { x: -880, y: -25, z: -880 } }
      },
      enemy: {
        airfield: { pos: { x: 550, y: 12.2, z: 340 }, airSpawn: { x: 600, y: 65, z: 400, heading: -2.3 }, runway: { start: { x: 480, y: 12.2, z: 340 }, end: { x: 620, y: 12.2, z: 340 }, heading: 0 } },
        ground_base: { pos: { x: 550, y: 12, z: 250 }, sam: { x: 520, y: 14, z: 220 } },
        naval_port: { pos: { x: 880, y: -25, z: 880 } }
      }
    }
  },
  fortress_island: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1140,
    spawnPoints: {
      player: {
        land: { x: -550, y: 5, z: -350, heading: 0.8 },
        sea: { x: -770, y: 0, z: -350, heading: 0.5 },
        air: { x: -650, y: 65, z: -450, heading: 0.8 }
      },
      enemy: {
        land: { x: 550, y: 5, z: 350, heading: -2.3 },
        sea: { x: 770, y: 0, z: 350, heading: -2.6 },
        air: { x: 650, y: 65, z: 450, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -550, y: 4.0, z: -450 }, airSpawn: { x: -650, y: 65, z: -450, heading: 0.8 }, runway: { start: { x: -620, y: 4.0, z: -450 }, end: { x: -480, y: 4.0, z: -450 }, heading: 0 } },
        ground_base: { pos: { x: -550, y: 5, z: -350 }, sam: { x: -520, y: 8, z: -320 } },
        naval_port: { pos: { x: -770, y: 0, z: -350 } }
      },
      enemy: {
        airfield: { pos: { x: 550, y: 4.0, z: 450 }, airSpawn: { x: 650, y: 65, z: 450, heading: -2.3 }, runway: { start: { x: 480, y: 4.0, z: 450 }, end: { x: 620, y: 4.0, z: 450 }, heading: 0 } },
        ground_base: { pos: { x: 550, y: 5, z: 350 }, sam: { x: 520, y: 8, z: 320 } },
        naval_port: { pos: { x: 770, y: 0, z: 350 } }
      }
    }
  },
  golden_city: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1080,
    spawnPoints: {
      player: {
        land: { x: 200, y: 5, z: -550, heading: 0.8 },
        sea: { x: -450, y: 0, z: -550, heading: 0.5 },
        air: { x: -200, y: 65, z: -600, heading: 0.8 }
      },
      enemy: {
        land: { x: 200, y: 5, z: 550, heading: -2.3 },
        sea: { x: -450, y: 0, z: 550, heading: -2.6 },
        air: { x: 200, y: 65, z: 600, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: 200, y: 5.2, z: -550 }, airSpawn: { x: -200, y: 65, z: -600, heading: 0.8 }, runway: { start: { x: 200, y: 5.2, z: -620 }, end: { x: 200, y: 5.2, z: -480 }, heading: 0 } },
        ground_base: { pos: { x: 200, y: 5, z: -550 }, sam: { x: 230, y: 5, z: -520 } },
        naval_port: { pos: { x: -450, y: 0, z: -550 } }
      },
      enemy: {
        airfield: { pos: { x: 200, y: 5.2, z: 550 }, airSpawn: { x: 200, y: 65, z: 600, heading: -2.3 }, runway: { start: { x: 200, y: 5.2, z: 480 }, end: { x: 200, y: 5.2, z: 620 }, heading: 0 } },
        ground_base: { pos: { x: 200, y: 5, z: 550 }, sam: { x: 230, y: 5, z: 520 } },
        naval_port: { pos: { x: -450, y: 0, z: 550 } }
      }
    }
  },
  sector_78: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1020,
    spawnPoints: {
      player: {
        land: { x: -550, y: 12, z: -250, heading: 0.8 },
        sea: { x: -880, y: -30, z: -880, heading: 0.8 },
        air: { x: -600, y: 65, z: -400, heading: 0.8 }
      },
      enemy: {
        land: { x: 550, y: 12, z: 250, heading: -2.3 },
        sea: { x: 880, y: -30, z: 880, heading: -2.3 },
        air: { x: 600, y: 65, z: 400, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -550, y: 3.5, z: -340 }, airSpawn: { x: -600, y: 65, z: -400, heading: 0.8 }, runway: { start: { x: -620, y: 3.5, z: -340 }, end: { x: -480, y: 3.5, z: -340 }, heading: 0 } },
        ground_base: { pos: { x: -550, y: 12, z: -250 }, sam: { x: -520, y: 14, z: -220 } },
        naval_port: { pos: { x: -880, y: -30, z: -880 } }
      },
      enemy: {
        airfield: { pos: { x: 550, y: 12.2, z: 340 }, airSpawn: { x: 600, y: 65, z: 400, heading: -2.3 }, runway: { start: { x: 480, y: 12.2, z: 340 }, end: { x: 620, y: 12.2, z: 340 }, heading: 0 } },
        ground_base: { pos: { x: 550, y: 12, z: 250 }, sam: { x: 520, y: 14, z: 220 } },
        naval_port: { pos: { x: 880, y: -30, z: 880 } }
      }
    }
  },
  sea_cave: {
    minSpawnDistanceRatio: 0.6,
    minSpawnDistance: 1080,
    spawnPoints: {
      player: {
        land: { x: -500, y: 5, z: -400, heading: 0.8 },
        sea: { x: -630, y: 0, z: -450, heading: 0.5 },
        air: { x: -600, y: 65, z: -450, heading: 0.8 }
      },
      enemy: {
        land: { x: 500, y: 5, z: 400, heading: -2.3 },
        sea: { x: 630, y: 0, z: 450, heading: -2.6 },
        air: { x: 600, y: 65, z: 450, heading: -2.3 }
      }
    },
    bases: {
      player: {
        airfield: { pos: { x: -500, y: 3.3, z: -400 }, airSpawn: { x: -600, y: 65, z: -450, heading: 0.8 }, runway: { start: { x: -570, y: 3.3, z: -400 }, end: { x: -430, y: 3.3, z: -400 }, heading: 0 } },
        ground_base: { pos: { x: -500, y: 5, z: -400 }, sam: { x: -470, y: 7, z: -380 } },
        naval_port: { pos: { x: -630, y: 0, z: -450 } }
      },
      enemy: {
        airfield: { pos: { x: 500, y: 25.8, z: 400 }, airSpawn: { x: 600, y: 65, z: 450, heading: -2.3 }, runway: { start: { x: 430, y: 25.8, z: 400 }, end: { x: 570, y: 25.8, z: 400 }, heading: 0 } },
        ground_base: { pos: { x: 500, y: 5, z: 400 }, sam: { x: 470, y: 7, z: 380 } },
        naval_port: { pos: { x: 630, y: 0, z: 450 } }
      }
    }
  }
};

for (const m of mapsData.maps) {
  const cal = CALIBRATIONS[m.id];
  if (!cal) continue;

  setActiveTerrainMap(m.id);
  m.minSpawnDistanceRatio = cal.minSpawnDistanceRatio;
  m.minSpawnDistance = cal.minSpawnDistance;

  // Update spawnPoints
  m.spawnPoints = cal.spawnPoints;

  // Update bases
  for (const team of ['player', 'enemy']) {
    const teamCal = cal.bases[team];
    const teamBases = m.bases[team];

    if (teamBases.airfield && teamCal.airfield) {
      teamBases.airfield.position = { ...teamCal.airfield.pos };
      if (teamBases.airfield.airSpawn) {
        teamBases.airfield.airSpawn.position = { ...teamCal.airfield.airSpawn };
        teamBases.airfield.airSpawn.heading = teamCal.airfield.airSpawn.heading;
      }
      if (teamBases.airfield.runway) {
        teamBases.airfield.runway.start = { ...teamCal.airfield.runway.start };
        teamBases.airfield.runway.end = { ...teamCal.airfield.runway.end };
        teamBases.airfield.runway.heading = teamCal.airfield.runway.heading;
      }
      // Reposition airfield structures near airfield
      if (teamBases.airfield.structures) {
        teamBases.airfield.structures.forEach((s, idx) => {
          s.position = {
            x: teamCal.airfield.pos.x + (idx + 1) * 15,
            y: teamCal.airfield.pos.y,
            z: teamCal.airfield.pos.z + (idx % 2 === 0 ? 15 : -15)
          };
        });
      }
    }

    if (teamBases.ground_base && teamCal.ground_base) {
      teamBases.ground_base.position = { ...teamCal.ground_base.pos };
      if (teamBases.ground_base.spawnPoint) {
        teamBases.ground_base.spawnPoint.position = { ...teamCal.ground_base.pos };
      }
      if (teamBases.ground_base.structures) {
        teamBases.ground_base.structures.forEach((s, idx) => {
          if (s.type === 'sam' && teamCal.ground_base.sam) {
            s.position = { ...teamCal.ground_base.sam };
          } else {
            s.position = {
              x: teamCal.ground_base.pos.x + (idx + 1) * 12,
              y: teamCal.ground_base.pos.y,
              z: teamCal.ground_base.pos.z + (idx % 2 === 0 ? 12 : -12)
            };
          }
        });
      }
    }

    if (teamBases.naval_port && teamCal.naval_port) {
      teamBases.naval_port.position = { ...teamCal.naval_port.pos };
      if (teamBases.naval_port.spawnPoint) {
        teamBases.naval_port.spawnPoint.position = { ...teamCal.naval_port.pos };
      }
      if (teamBases.naval_port.structures) {
        teamBases.naval_port.structures.forEach((s, idx) => {
          s.position = {
            x: teamCal.naval_port.pos.x + (idx + 1) * 15,
            y: teamCal.naval_port.pos.y,
            z: teamCal.naval_port.pos.z + (idx % 2 === 0 ? 15 : -15)
          };
        });
      }
    }
  }
}

// Write back to data/maps.json and public/data/maps.json
fs.writeFileSync('data/maps.json', JSON.stringify(mapsData, null, 2), 'utf8');
fs.writeFileSync('public/data/maps.json', JSON.stringify(mapsData, null, 2), 'utf8');
console.log('Successfully written calibrated maps to data/maps.json and public/data/maps.json\n');
