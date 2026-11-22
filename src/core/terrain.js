/**
 * Iron Horizon - Core Terrain Simulation
 * ARCHITECTURE RULE: Pure logic only. NEVER import Three.js or src/render here.
 */

import mapsConfig from '../../data/maps.json' assert { type: 'json' };
import desertHeightsData from '../../data/desert_map_heights.json' assert { type: 'json' };
import industrialHeightsData from '../../data/industrial_airbase_heights.json' assert { type: 'json' };
import fortressHeightsData from '../../data/fortress_island_heights.json' assert { type: 'json' };
import goldenCityHeightsData from '../../data/golden_city_heights.json' assert { type: 'json' };
import sector78HeightsData from '../../data/sector_78_heights.json' assert { type: 'json' };
import seaCaveHeightsData from '../../data/sea_cave_heights.json' assert { type: 'json' };

export const MAP_HEIGHT_GRIDS = {
  desert_outpost: desertHeightsData,
  industrial_airbase: industrialHeightsData,
  fortress_island: fortressHeightsData,
  golden_city: goldenCityHeightsData,
  sector_78: sector78HeightsData,
  sea_cave: seaCaveHeightsData
};

export const MAP_SIZE = 200;
export const HALF_MAP = MAP_SIZE / 2;
export const SEA_LEVEL = 0.0;
export const ISLAND_RADIUS = 80.0;

let currentMapId = 'desert_outpost'; // Default to new desert map or active map
let activeMapConfig = mapsConfig.maps.find(m => m.id === currentMapId) || mapsConfig.maps[0];

export function setActiveTerrainMap(mapId) {
  const found = mapsConfig.maps.find(m => m.id === mapId);
  if (found) {
    currentMapId = mapId;
    activeMapConfig = found;
  }
}

export function getActiveTerrainMap() {
  return activeMapConfig;
}

/**
 * Deterministic pseudo-random / permutation for smooth procedural noise.
 */
function createNoise2D() {
  const p = new Uint8Array(512);
  const permutation = [
    151,160,137,91,90,15,131,13,201,95,96,53,194,233,7,225,140,36,103,30,69,142,
    8,99,37,240,21,10,23,190,6,148,247,120,234,75,0,26,197,62,94,252,219,203,117,
    35,11,32,57,177,33,88,237,149,56,87,174,20,125,136,171,168,68,175,74,165,71,
    134,139,48,27,166,77,146,158,231,83,111,229,122,60,211,133,230,220,105,92,41,
    55,46,245,40,244,102,143,54,65,25,63,161,1,216,80,73,209,76,132,187,208,89,
    18,169,200,196,135,130,116,188,159,86,164,100,109,198,173,186,3,64,52,217,226,
    250,124,123,5,202,38,147,118,126,255,82,85,212,207,206,59,227,47,16,58,17,182,
    189,28,42,223,183,170,213,119,248,152,2,44,154,163,70,221,153,101,155,167,43,
    172,9,129,22,39,253,19,98,108,110,79,113,224,232,178,185,112,104,218,246,97,
    228,251,34,242,193,238,210,144,12,191,179,162,241,81,51,145,235,249,14,239,
    107,49,192,214,31,181,199,106,157,184,84,204,176,115,121,50,45,127,4,150,254,
    138,236,205,93,222,114,67,29,24,72,243,141,128,195,78,66,215,61,156,180
  ];
  for (let i = 0; i < 256; i++) {
    p[i] = permutation[i];
    p[256 + i] = permutation[i];
  }

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function lerp(t, a, b) { return a + t * (b - a); }
  function grad(hash, x, y) {
    const h = hash & 7;
    const u = h < 4 ? x : y;
    const v = h < 4 ? y : x;
    return ((h & 1) === 0 ? u : -u) + ((h & 2) === 0 ? v : -v);
  }

  return function perlin(x, y) {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const u = fade(xf), v = fade(yf);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const g1 = grad(p[a], xf, yf), g2 = grad(p[b], xf - 1, yf);
    const g3 = grad(p[a + 1], xf, yf - 1), g4 = grad(p[b + 1], xf - 1, yf - 1);
    return lerp(v, lerp(u, g1, g2), lerp(u, g3, g4));
  };
}

const noise = createNoise2D();

function fbm(x, y) {
  let value = 0, amplitude = 1.0, frequency = 1.0, maxAmp = 0;
  for (let i = 0; i < 4; i++) {
    value += noise(x * frequency, y * frequency) * amplitude;
    maxAmp += amplitude;
    amplitude *= 0.45;
    frequency *= 2.1;
  }
  return value / maxAmp;
}

/**
 * Calculates continuous procedural island elevation at (x, z).
 */
export function getProceduralHeight(x, z) {
  const dist = Math.hypot(x, z);
  const normalizedDist = dist / ISLAND_RADIUS;
  let islandMask = 1.0 - Math.pow(normalizedDist, 2.2);
  const coastNoise = fbm(x * 0.035, z * 0.035) * 0.4;
  islandMask += coastNoise;

  if (islandMask <= -0.15) {
    const oceanDepth = -7.0 - Math.min(10.0, (normalizedDist - 1.1) * 15.0);
    return oceanDepth + fbm(x * 0.05, z * 0.05) * 1.5;
  }

  const hillNoise = fbm((x + 100) * 0.03, (z + 100) * 0.03);
  const detailNoise = fbm((x - 50) * 0.08, (z - 50) * 0.08) * 2.0;
  const baseHeight = islandMask * 12.0;
  const hillHeight = Math.max(0, hillNoise) * 10.0 * Math.max(0, islandMask);
  const rawElevation = baseHeight + hillHeight + detailNoise;

  if (rawElevation < SEA_LEVEL) {
    return Math.max(-8.0, rawElevation * 1.2 - 0.5);
  }
  return rawElevation;
}

/**
 * Bilinear interpolation lookup on any precomputed GLB height grid.
 */
export function lookupGridHeight(grid, x, z) {
  if (!grid || !grid.heights) return SEA_LEVEL;

  if (x < grid.minX || x > grid.maxX || z < grid.minZ || z > grid.maxZ) {
    const dist = Math.hypot(x, z);
    const borderR = Math.max(Math.abs(grid.minX), Math.abs(grid.maxX));
    return -20.0 - Math.min(25.0, Math.max(0.0, (dist - borderR) * 0.04));
  }

  const stepX = (grid.maxX - grid.minX) / (grid.gridRes - 1);
  const stepZ = (grid.maxZ - grid.minZ) / (grid.gridRes - 1);
  const gx = (x - grid.minX) / stepX;
  const gz = (z - grid.minZ) / stepZ;

  const x0 = Math.max(0, Math.min(grid.gridRes - 1, Math.floor(gx)));
  const x1 = Math.max(0, Math.min(grid.gridRes - 1, x0 + 1));
  const z0 = Math.max(0, Math.min(grid.gridRes - 1, Math.floor(gz)));
  const z1 = Math.max(0, Math.min(grid.gridRes - 1, z0 + 1));

  const fx = gx - x0;
  const fz = gz - z0;

  const h00 = grid.heights[z0 * grid.gridRes + x0];
  const h10 = grid.heights[z0 * grid.gridRes + x1];
  const h01 = grid.heights[z1 * grid.gridRes + x0];
  const h11 = grid.heights[z1 * grid.gridRes + x1];

  const top = h00 * (1 - fx) + h10 * fx;
  const btm = h01 * (1 - fx) + h11 * fx;
  return top * (1 - fz) + btm * fz;
}

/**
 * Bilinear interpolation lookup on the precomputed GLB desert height grid (backward compatibility).
 */
export function getDesertMapHeight(x, z) {
  return lookupGridHeight(desertHeightsData, x, z);
}

/**
 * Unified terrain elevation getter for active map.
 */
export function getTerrainHeight(x, z) {
  const grid = MAP_HEIGHT_GRIDS[currentMapId];
  if (grid) {
    return lookupGridHeight(grid, x, z);
  }
  return getProceduralHeight(x, z);
}

/**
 * Core query function required by specification:
 * Returns whether position is "land" or "sea", terrain height,
 * water depth, ship navigability, and tank drivability (slope constraint).
 */
export function getTerrainAt(x, z) {
  const rawHeight = getTerrainHeight(x, z);
  const hasWater = activeMapConfig.hasWater !== false && activeMapConfig.seaLevel !== null && activeMapConfig.seaLevel !== undefined;
  const seaLevel = hasWater ? activeMapConfig.seaLevel : -9999.0;
  const isLand = !hasWater || rawHeight > seaLevel;
  const waterDepth = isLand ? 0.0 : (seaLevel - rawHeight);

  // Compute local slope via finite differences
  const eps = currentMapId === 'desert_outpost' ? 4.0 : 1.0;
  const hE = getTerrainHeight(x + eps, z);
  const hW = getTerrainHeight(x - eps, z);
  const hN = getTerrainHeight(x, z + eps);
  const hS = getTerrainHeight(x, z - eps);
  const slope = Math.hypot((hE - hW) / (2 * eps), (hN - hS) / (2 * eps));

  const minNavDepth = activeMapConfig.navigableWaterMinDepth || 4.0;
  const maxSlope = activeMapConfig.maxTankSlope || 0.55;

  const isNavigable = hasWater && !isLand && waterDepth >= minNavDepth;
  const isDrivable = isLand && slope <= maxSlope;

  return {
    type: isLand ? 'land' : 'sea',
    height: isLand ? rawHeight : seaLevel,
    rawHeight,
    waterDepth,
    isNavigable,
    isDrivable,
    slope
  };
}

let currentWeather = {
  presetKey: 'clear',
  visibilityFactor: 1.0,
  waveHeightMult: 1.0,
  windSpeed: 1.0,
  windDirection: [0.707, 0.707]
};

export function setTerrainWeather(weatherConfig) {
  if (!weatherConfig) return;
  const key = weatherConfig.id || weatherConfig.presetKey || 'clear';
  let vis = 1.0;
  if (key === 'partly_cloudy') vis = 0.95;
  else if (key === 'overcast') vis = 0.85;
  else if (key === 'rain') vis = 0.70;
  else if (key === 'storm') vis = 0.50;
  else if (key === 'light_fog' || key === 'fog') vis = 0.35;

  currentWeather = {
    presetKey: key,
    visibilityFactor: weatherConfig.visibilityFactor !== undefined ? weatherConfig.visibilityFactor : vis,
    waveHeightMult: weatherConfig.waveHeightMult !== undefined ? weatherConfig.waveHeightMult : 1.0,
    windSpeed: weatherConfig.windSpeed !== undefined ? weatherConfig.windSpeed : 1.0,
    windDirection: weatherConfig.windDirection || [0.707, 0.707]
  };
}

export function getTerrainWeather() {
  return currentWeather;
}

/**
 * Single shared water height function used by both the ocean mesh/shader and water vehicles.
 * Accurately scales with weather waveHeightMult so ships match the storm or calm swells.
 */
export function getWaterHeight(x, z, time = 0) {
  const hasWater = activeMapConfig.hasWater !== false && activeMapConfig.seaLevel !== null && activeMapConfig.seaLevel !== undefined;
  if (!hasWater) return -9999.0;
  const m = currentWeather.waveHeightMult;
  const p1 = (x * 0.707 + z * 0.707) * 0.285 - time * 1.4;
  const p2 = (x * 0.382 + z * 0.924) * 0.571 - time * 1.9;
  const p3 = (-x * 0.500 + z * 0.866) * 1.047 - time * 2.5;

  const wave1 = Math.sin(p1) * 0.25 * m;
  const wave2 = Math.sin(p2) * 0.15 * m;
  const wave3 = Math.sin(p3) * 0.08 * m;

  const baseSea = activeMapConfig.seaLevel !== undefined ? activeMapConfig.seaLevel : SEA_LEVEL;
  return baseSea + wave1 + wave2 + wave3;
}
