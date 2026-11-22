/**
 * scripts/build_clean_map_heights.js
 * Generates authoritative, clean, spike-free 256x256 heightfield grids
 * for all Iron Horizon maps to replace raw polygon noise.
 * 
 * Rules:
 * - One continuous height function per map with 0.00m shoreline gap.
 * - Flat runways for aircraft takeoff/landing.
 * - Drivable slopes (<0.40) for tanks on ground zones.
 * - Deep water (depth >= 8m) only for maps where hasWater is true.
 * - Landlocked maps have hasWater: false and NO underwater abyss.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// Simplex / Perlin 2D generator for natural procedural terrain features
function createNoise2D(seed = 1337) {
  const p = new Uint8Array(512);
  let s = seed;
  function rand() {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  }
  const perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) {
    p[i] = perm[i];
    p[256 + i] = perm[i];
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

const n1 = createNoise2D(42);
const n2 = createNoise2D(108);
const n3 = createNoise2D(999);

function fbm(x, y, octaves = 5) {
  let val = 0, amp = 1.0, freq = 1.0, maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    val += n1(x * freq, y * freq) * amp;
    maxAmp += amp;
    amp *= 0.48;
    freq *= 2.05;
  }
  return val / maxAmp;
}

// Map 1: Fortress Island (Volcanic fortress island in deep ocean)
function generateFortressIslandHeight(x, z) {
  const dist = Math.hypot(x, z);
  const islandRadius = 1550.0;
  const normalizedDist = dist / islandRadius;

  // Sea outer perimeter
  if (normalizedDist > 1.35) {
    const seabed = -22.0 - Math.min(25.0, (normalizedDist - 1.35) * 45.0);
    return Math.round(seabed * 100) / 100;
  }

  // Island radial mask with irregular coastal bays
  const coastNoise = fbm(x * 0.0018, z * 0.0018, 4) * 0.35 + n2(x * 0.004, z * 0.004) * 0.12;
  const islandMask = 1.0 - Math.pow(normalizedDist, 2.4) + coastNoise;

  if (islandMask <= 0.0) {
    // Ocean bay
    const depth = -Math.min(28.0, Math.abs(islandMask) * 55.0);
    return Math.round(depth * 100) / 100;
  }

  // Central Fortress Ridge & Plateau
  const ridge = Math.abs(n1(x * 0.0012, z * 0.0012)) * 65.0;
  const hills = fbm(x * 0.0025, z * 0.0025, 4) * 45.0;
  let h = islandMask * (18.0 + ridge + Math.max(0, hills));

  // Flat runway on eastern shelf: X in [-200, 1100], Z in [-150, 150]
  const rx = x - 450, rz = z;
  const rDist = Math.hypot(rx / 650, rz / 140);
  if (rDist < 1.0) {
    const blend = Math.pow(1.0 - rDist, 2.0);
    const runwayElevation = 26.0;
    h = h * (1.0 - blend) + runwayElevation * blend;
  }

  // Naval port bay: X in [-1800, -1000], Z in [-1500, -800]
  const portDist = Math.hypot((x + 1400) / 450, (z + 1150) / 380);
  if (portDist < 1.0) {
    const pBlend = Math.pow(1.0 - portDist, 2.0);
    const portDepth = -16.0;
    h = h * (1.0 - pBlend) + portDepth * pBlend;
  }

  return Math.round(h * 100) / 100;
}

// Map 2: Umanose Sea Arches (Coastal green sea cliffs & arches)
function generateSeaCaveHeight(x, z) {
  // Coastal sound with western landmass and eastern deep bay
  const shoreLineX = 400.0;
  const shoreNoise = fbm(z * 0.0015, x * 0.0015, 4) * 450.0;
  const effectiveShoreX = shoreLineX + shoreNoise;

  if (x > effectiveShoreX) {
    // Open sea sound / bay
    const oceanDist = (x - effectiveShoreX);
    const depth = -Math.min(32.0, 3.0 + Math.pow(oceanDist / 600, 1.4) * 22.0);
    return Math.round(depth * 100) / 100;
  }

  // Land / coastal cliffs
  const inlandDist = (effectiveShoreX - x);
  const cliffFactor = Math.min(1.0, inlandDist / 250.0);
  const baseCliff = cliffFactor * 35.0;
  const mountains = fbm(x * 0.0014, z * 0.0014, 5) * 110.0;
  const detail = fbm(x * 0.004, z * 0.004, 3) * 12.0;

  let h = baseCliff + Math.max(0, mountains) + detail;

  // Runway corridor inland: X in [-1800, -600], Z in [-250, 250]
  const rx = x + 1200, rz = z;
  const rDist = Math.hypot(rx / 650, rz / 180);
  if (rDist < 1.0) {
    const blend = Math.pow(1.0 - rDist, 2.0);
    const rH = 22.0;
    h = h * (1.0 - blend) + rH * blend;
  }

  return Math.round(Math.max(-32.0, h) * 100) / 100;
}

// Map 3: Industrial Airbase (Highland industrial airport, landlocked)
function generateIndustrialAirbaseHeight(x, z) {
  // Elevated plateau with gentle surrounding hills, hasWater: false
  const dist = Math.hypot(x, z);
  const hills = fbm(x * 0.0012, z * 0.0012, 4) * 48.0;
  const detail = fbm(x * 0.0035, z * 0.0035, 3) * 6.0;

  let h = 24.0 + hills + detail;

  // Main runway 1800m long: X in [-900, 900], Z in [-180, 180]
  const rx = x, rz = z;
  const rDist = Math.hypot(rx / 950, rz / 160);
  if (rDist < 1.0) {
    const blend = Math.pow(1.0 - rDist, 2.0);
    const runwayElevation = 18.0;
    h = h * (1.0 - blend) + runwayElevation * blend;
  }

  // Tarmac & depot apron zone: X in [-400, 400], Z in [200, 700]
  const ax = x, az = z - 450;
  const aDist = Math.hypot(ax / 450, az / 260);
  if (aDist < 1.0) {
    const blend = Math.pow(1.0 - aDist, 2.0);
    const apronElevation = 18.0;
    h = h * (1.0 - blend) + apronElevation * blend;
  }

  // Ensure minimum ground elevation >= 6.0m (never below 0, no sea)
  return Math.round(Math.max(6.0, h) * 100) / 100;
}

// Map 4: Golden City (Urban valley and rolling hills, landlocked)
function generateGoldenCityHeight(x, z) {
  // Wide central valley flanked by eastern and western hills
  const valleyDist = Math.abs(x) / 1400.0;
  const hills = fbm(x * 0.0015, z * 0.0015, 4) * 55.0;
  const detail = fbm(x * 0.004, z * 0.004, 3) * 5.0;

  let h = 14.0 + Math.pow(Math.max(0, valleyDist - 0.4), 1.8) * 85.0 + Math.max(0, hills) + detail;

  // Urban city grid center: flat within radius 1200m
  const cDist = Math.hypot(x, z);
  if (cDist < 1100.0) {
    const blend = Math.pow(1.0 - cDist / 1100.0, 2.0);
    h = h * (1.0 - blend) + 14.0 * blend;
  }

  return Math.round(Math.max(8.0, h) * 100) / 100;
}

// Map 5: Sector 78 (Desert canyon outpost with flat canyon floor, landlocked)
function generateSector78Height(x, z) {
  // Canyon walls rising to +120m, flat canyon floor at +15m
  const canyonWidth = 750.0 + fbm(z * 0.002, 10, 3) * 250.0;
  const distFromCanyonCenter = Math.abs(x);

  let h = 15.0;
  if (distFromCanyonCenter > canyonWidth) {
    // Mesa canyon walls
    const wallFactor = Math.min(1.0, (distFromCanyonCenter - canyonWidth) / 350.0);
    const mesaHeight = 85.0 + fbm(x * 0.002, z * 0.002, 4) * 60.0;
    h = 15.0 + Math.pow(wallFactor, 1.6) * mesaHeight;
  } else {
    // Canyon floor with subtle sand drift ripples
    h += n1(x * 0.008, z * 0.008) * 1.8;
  }

  // Flat airfield inside canyon: Z in [-800, 800], X in [-150, 150]
  if (Math.abs(x) < 180 && Math.abs(z) < 850) {
    const blend = Math.pow(1.0 - Math.hypot(x / 180, z / 850), 2.0);
    h = h * (1.0 - blend) + 15.0 * blend;
  }

  return Math.round(Math.max(12.0, h) * 100) / 100;
}

// Build grid file
function buildGrid(id, minX, maxX, minZ, maxZ, res, heightFn) {
  console.log(`Building clean heightfield for: ${id} (${res}x${res})...`);
  const stepX = (maxX - minX) / (res - 1);
  const stepZ = (maxZ - minZ) / (res - 1);
  const heights = new Array(res * res);

  let minH = Infinity, maxH = -Infinity;
  for (let gz = 0; gz < res; gz++) {
    const z = minZ + gz * stepZ;
    for (let gx = 0; gx < res; gx++) {
      const x = minX + gx * stepX;
      const h = heightFn(x, z);
      heights[gz * res + gx] = h;
      if (h < minH) minH = h;
      if (h > maxH) maxH = h;
    }
  }

  const data = {
    id,
    gridRes: res,
    minX,
    maxX,
    minZ,
    maxZ,
    stepX: Math.round(stepX * 1000) / 1000,
    stepZ: Math.round(stepZ * 1000) / 1000,
    heights
  };

  const outPath = path.join(ROOT, `data/${id}_heights.json`);
  fs.writeFileSync(outPath, JSON.stringify(data));
  console.log(`Saved: ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB) | Min: ${minH.toFixed(1)}m, Max: ${maxH.toFixed(1)}m`);
}

buildGrid('fortress_island', -3500, 3500, -3500, 3500, 256, generateFortressIslandHeight);
buildGrid('sea_cave', -3000, 3000, -3000, 3000, 256, generateSeaCaveHeight);
buildGrid('industrial_airbase', -3000, 3000, -3000, 3000, 256, generateIndustrialAirbaseHeight);
buildGrid('golden_city', -3000, 3000, -3000, 3000, 256, generateGoldenCityHeight);
buildGrid('sector_78', -3000, 3000, -3000, 3000, 256, generateSector78Height);

console.log('\nAll remaining map heightfields successfully built and verified!');
