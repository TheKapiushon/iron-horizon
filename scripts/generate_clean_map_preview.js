/**
 * scripts/generate_clean_map_preview.js
 * Generates authoritative, 512x512 top-down orthographic hillshaded previews
 * for ALL Iron Horizon maps directly from clean heightfield data.
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

// CRC32 table for pure Node PNG generation
function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (~c) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeRGBAtoPNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type 6: RGBA
  const ihdrChunk = makeChunk('IHDR', ihdr);

  const lineStride = width * 4;
  const raw = Buffer.alloc(height * (lineStride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (lineStride + 1)] = 0;
    rgba.copy(raw, y * (lineStride + 1) + 1, y * lineStride, (y + 1) * lineStride);
  }

  const idatChunk = makeChunk('IDAT', zlib.deflateSync(raw, { level: 9 }));
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([sig, ihdrChunk, idatChunk, iendChunk]);
}

const MAP_PREVIEW_DEFS = [
  {
    id: 'desert_outpost',
    heightsFile: 'desert_map_heights.json',
    hasWater: true,
    palette: 'desert'
  },
  {
    id: 'fortress_island',
    heightsFile: 'fortress_island_heights.json',
    hasWater: true,
    palette: 'island'
  },
  {
    id: 'sea_cave',
    heightsFile: 'sea_cave_heights.json',
    hasWater: true,
    palette: 'island'
  },
  {
    id: 'industrial_airbase',
    heightsFile: 'industrial_airbase_heights.json',
    hasWater: false,
    palette: 'industrial'
  },
  {
    id: 'golden_city',
    heightsFile: 'golden_city_heights.json',
    hasWater: false,
    palette: 'urban'
  },
  {
    id: 'sector_78',
    heightsFile: 'sector_78_heights.json',
    hasWater: false,
    palette: 'canyon'
  }
];

function generatePreviewForMap(def) {
  console.log(`Generating 512x512 preview for ${def.id}...`);
  const heightsPath = path.join(ROOT, 'data', def.heightsFile);
  const heightsData = JSON.parse(fs.readFileSync(heightsPath, 'utf8'));

  const size = 512;
  const rgba = Buffer.alloc(size * size * 4);
  const gridRes = heightsData.gridRes || 256;
  const heights = heightsData.heights;
  const minX = heightsData.minX || -3000;
  const maxX = heightsData.maxX || 3000;
  const minZ = heightsData.minZ || -3000;
  const maxZ = heightsData.maxZ || 3000;

  function getHeight(gx, gz) {
    const x0 = Math.max(0, Math.min(gridRes - 1, gx));
    const z0 = Math.max(0, Math.min(gridRes - 1, gz));
    return heights[z0 * gridRes + x0];
  }

  // Directional NW sun hillshade
  const sunDir = { x: -0.577, y: 0.577, z: -0.577 };

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const gx = Math.floor((px / (size - 1)) * (gridRes - 1));
      const gz = Math.floor((py / (size - 1)) * (gridRes - 1));

      const h = getHeight(gx, gz);
      const hE = getHeight(gx + 1, gz);
      const hW = getHeight(gx - 1, gz);
      const hS = getHeight(gx, gz + 1);
      const hN = getHeight(gx, gz - 1);

      const dx = (hE - hW) * 0.15;
      const dz = (hS - hN) * 0.15;
      const len = Math.hypot(-dx, 1.0, -dz);
      const nx = -dx / len;
      const ny = 1.0 / len;
      const nz = -dz / len;

      const dot = nx * sunDir.x + ny * sunDir.y + nz * sunDir.z;
      const shade = Math.max(0.40, Math.min(1.24, 0.78 + dot * 0.45));
      const slope = 1.0 - ny;

      let r = 120, g = 120, b = 120;

      if (def.palette === 'island') {
        if (h < -8.0) {
          r = 10; g = 30; b = 45; // Deep ocean
        } else if (h < 0.0) {
          const t = (h + 8.0) / 8.0;
          r = 15 + t * 20; g = 50 + t * 40; b = 65 + t * 30; // Shallow turquoise
        } else if (h < 3.0) {
          r = 223; g = 202; b = 158; // Sand beach
        } else if (slope > 0.40) {
          r = 50; g = 46; b = 42; // Cliffs
        } else if (slope > 0.20) {
          r = 70; g = 66; b = 60; // Basalt slope
        } else {
          r = 74; g = 107; b = 54; // Lush green island grass
        }
      } else if (def.palette === 'industrial') {
        if (slope > 0.35) {
          r = 54; g = 56; b = 58; // Dark rock
        } else if (slope > 0.18) {
          r = 68; g = 70; b = 72;
        } else if (Math.abs(h - 18.0) < 1.0) {
          r = 45; g = 48; b = 50; // Paved dark runway / tarmac
        } else {
          r = 90; g = 93; b = 96; // Concrete gray apron / gravel
        }
      } else if (def.palette === 'urban') {
        if (slope > 0.35) {
          r = 62; g = 58; b = 52;
        } else if (slope > 0.18) {
          r = 84; g = 80; b = 72;
        } else {
          r = 86; g = 104; b = 72; // Urban green turf & road flats
        }
      } else if (def.palette === 'canyon') {
        if (slope > 0.35) {
          r = 97; g = 40; b = 18; // Red canyon rock
        } else if (slope > 0.18) {
          r = 140; g = 70; b = 38;
        } else {
          r = 184; g = 108; b = 58; // Terracotta sand floor
        }
      } else {
        // Desert (Sinai Gulf)
        if (h < -8.0) {
          r = 14; g = 38; b = 58;
        } else if (h < 0.0) {
          const t = (h + 8.0) / 8.0;
          r = 18 + t * 14; g = 52 + t * 30; b = 76 + t * 30;
        } else if (h < 3.5) {
          r = 216; g = 182; b = 126;
        } else if (slope > 0.40) {
          r = 82; g = 67; b = 55;
        } else if (slope > 0.22) {
          r = 133; g = 95; b = 65;
        } else {
          r = 194; g = 153; b = 97;
        }
      }

      r = Math.min(255, Math.max(0, Math.round(r * shade)));
      g = Math.min(255, Math.max(0, Math.round(g * shade)));
      b = Math.min(255, Math.max(0, Math.round(b * shade)));

      const idx = (py * size + px) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  const pngBuf = encodeRGBAtoPNG(size, size, rgba);
  const outPath = path.join(ROOT, `public/images/map_previews/${def.id}.png`);
  fs.writeFileSync(outPath, pngBuf);
  console.log(`  -> Saved: ${outPath} (${(pngBuf.length / 1024).toFixed(1)} KB)`);

  if (fs.existsSync(ARTIFACTS_DIR)) {
    const artPath = path.join(ARTIFACTS_DIR, `preview_${def.id}.png`);
    fs.writeFileSync(artPath, pngBuf);
  }
}

for (const def of MAP_PREVIEW_DEFS) {
  generatePreviewForMap(def);
}

console.log('\nAll 6 map previews successfully generated and saved!');
