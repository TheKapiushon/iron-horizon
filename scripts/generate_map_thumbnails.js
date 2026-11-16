/**
 * Topographic Hillshade Map Thumbnail Generator
 * Generates high-fidelity top-down tactical previews for all 7 maps.
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import mapsConfig from '../data/maps.json' assert { type: 'json' };
import { setActiveTerrainMap, getTerrainAt, getActiveTerrainMap } from '../src/core/terrain.js';

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = ((c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1));
  crcTable[n] = c;
}
function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function createPNG(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  function makeChunk(type, data) {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type, 'ascii');
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const rawData = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowOffset = y * (1 + width * 4);
    rawData[rowOffset] = 0;
    for (let x = 0; x < width; x++) {
      const srcIdx = (y * width + x) * 4;
      const dstIdx = rowOffset + 1 + x * 4;
      rawData[dstIdx] = rgbaBuffer[srcIdx];
      rawData[dstIdx+1] = rgbaBuffer[srcIdx+1];
      rawData[dstIdx+2] = rgbaBuffer[srcIdx+2];
      rawData[dstIdx+3] = rgbaBuffer[srcIdx+3];
    }
  }
  const idat = zlib.deflateSync(rawData);
  return Buffer.concat([signature, makeChunk('IHDR', ihdr), makeChunk('IDAT', idat), makeChunk('IEND', Buffer.alloc(0))]);
}

const WIDTH = 320;
const HEIGHT = 180;
const outDir = 'D:/IronHorizon/public/images/map_previews';
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

const artifactDir = 'C:/Users/Norozi/.gemini/antigravity/brain/3f6ecf98-e401-4a39-a979-0088240397fd';

console.log('Generating top-down topographic hillshade thumbnails for 7 maps...');

for (const map of mapsConfig.maps) {
  setActiveTerrainMap(map.id);
  const bounds = map.playableBounds || { minX: -1000, maxX: 1000, minZ: -1000, maxZ: 1000 };
  const seaLevel = map.seaLevel || 0;
  const isArctic = (map.id === 'sector_78');
  const isDesert = (map.id === 'desert_outpost');

  const minX = bounds.minX;
  const maxX = bounds.maxX;
  const minZ = bounds.minZ;
  const maxZ = bounds.maxZ;

  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;

  const rgba = Buffer.alloc(WIDTH * HEIGHT * 4);

  // Height grid cache
  const heights = new Float32Array(WIDTH * HEIGHT);
  for (let py = 0; py < HEIGHT; py++) {
    const wz = minZ + (py / (HEIGHT - 1)) * spanZ;
    for (let px = 0; px < WIDTH; px++) {
      const wx = minX + (px / (WIDTH - 1)) * spanX;
      const t = getTerrainAt(wx, wz);
      heights[py * WIDTH + px] = t.rawHeight !== undefined ? t.rawHeight : t.height;
    }
  }

  // Directional sun light for hillshade: from top-left (NW)
  const lx = -0.577;
  const ly = 0.577;
  const lz = -0.577;

  for (let py = 0; py < HEIGHT; py++) {
    for (let px = 0; px < WIDTH; px++) {
      const idx = py * WIDTH + px;
      const h = heights[idx];
      const isWater = (h <= seaLevel + 0.1);

      // Compute normal via central difference
      const left = px > 0 ? heights[idx - 1] : h;
      const right = px < WIDTH - 1 ? heights[idx + 1] : h;
      const up = py > 0 ? heights[idx - WIDTH] : h;
      const down = py < HEIGHT - 1 ? heights[idx + WIDTH] : h;

      const dzdx = (right - left) * 0.5;
      const dzdy = (down - up) * 0.5;

      const nx = -dzdx;
      const ny = 3.0; // scale factor
      const nz = -dzdy;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      const ndotl = Math.max(0.1, (nx * lx + ny * ly + nz * lz) * invLen);

      let r = 0, g = 0, b = 0;

      if (isWater) {
        // Deep water / shallow water
        const depth = Math.max(0, seaLevel - h);
        const shallowFactor = Math.min(1.0, depth / 25.0);
        r = Math.floor(10 - shallowFactor * 4);
        g = Math.floor(30 - shallowFactor * 12);
        b = Math.floor(52 - shallowFactor * 18);
      } else {
        // Land elevation color ramp
        const alt = h - seaLevel;
        let baseR, baseG, baseB;

        if (isArctic) {
          if (alt < 15) { baseR = 75; baseG = 90; baseB = 100; }
          else if (alt < 45) { baseR = 120; baseG = 135; baseB = 145; }
          else { baseR = 190; baseG = 205; baseB = 220; }
        } else if (isDesert) {
          if (alt < 15) { baseR = 90; baseG = 80; baseB = 55; }
          else if (alt < 45) { baseR = 135; baseG = 115; baseB = 75; }
          else { baseR = 165; baseG = 140; baseB = 95; }
        } else {
          // Island / temperate / volcanic
          if (alt < 6) { baseR = 55; baseG = 65; baseB = 45; } // coast
          else if (alt < 25) { baseR = 40; baseG = 58; baseB = 35; } // lowland
          else if (alt < 65) { baseR = 60; baseG = 65; baseB = 50; } // midland
          else { baseR = 95; baseG = 90; baseB = 80; } // peak
        }

        // Apply hillshade
        const shade = 0.55 + ndotl * 0.75;
        r = Math.min(255, Math.floor(baseR * shade));
        g = Math.min(255, Math.floor(baseG * shade));
        b = Math.min(255, Math.floor(baseB * shade));

        // Subtle contour lines every 20m elevation
        if (Math.abs(alt % 20) < 1.2) {
          r = Math.floor(r * 0.82);
          g = Math.floor(g * 0.82);
          b = Math.floor(b * 0.82);
        }
      }

      const pIdx = idx * 4;
      rgba[pIdx] = r;
      rgba[pIdx + 1] = g;
      rgba[pIdx + 2] = b;
      rgba[pIdx + 3] = 255;
    }
  }

  // Draw Runways & Bases overlay directly onto the thumbnail
  function worldToPixel(wx, wz) {
    return {
      x: Math.round(((wx - minX) / spanX) * (WIDTH - 1)),
      y: Math.round(((wz - minZ) / spanZ) * (HEIGHT - 1))
    };
  }

  function drawPixel(px, py, pr, pg, pb) {
    if (px >= 0 && px < WIDTH && py >= 0 && py < HEIGHT) {
      const idx = (py * WIDTH + px) * 4;
      rgba[idx] = pr;
      rgba[idx+1] = pg;
      rgba[idx+2] = pb;
      rgba[idx+3] = 255;
    }
  }

  function drawThickLine(p1, p2, width, pr, pg, pb) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return;
    const steps = Math.ceil(dist * 2);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = p1.x + dx * t;
      const cy = p1.y + dy * t;
      for (let ox = -width; ox <= width; ox++) {
        for (let oy = -width; oy <= width; oy++) {
          if (ox*ox + oy*oy <= width*width) {
            drawPixel(Math.round(cx + ox), Math.round(cy + oy), pr, pg, pb);
          }
        }
      }
    }
  }

  function drawMarker(cx, cy, radius, pr, pg, pb) {
    for (let ox = -radius; ox <= radius; ox++) {
      for (let oy = -radius; oy <= radius; oy++) {
        if (ox*ox + oy*oy <= radius*radius) {
          drawPixel(cx + ox, cy + oy, pr, pg, pb);
        }
      }
    }
  }

  // Runways
  for (const team of ['player', 'enemy']) {
    const af = map.bases?.[team]?.airfield;
    if (af && af.runway) {
      const p1 = worldToPixel(af.runway.start.x, af.runway.start.z);
      const p2 = worldToPixel(af.runway.end.x, af.runway.end.z);
      drawThickLine(p1, p2, 2, team === 'player' ? 0 : 255, team === 'player' ? 220 : 60, team === 'player' ? 255 : 60);
    }
  }

  // Base Markers
  for (const team of ['player', 'enemy']) {
    const isP = (team === 'player');
    const pr = isP ? 0 : 255;
    const pg = isP ? 200 : 50;
    const pb = isP ? 255 : 50;
    for (const b of Object.values(map.bases?.[team] || {})) {
      if (b.position) {
        const bp = worldToPixel(b.position.x, b.position.z);
        drawMarker(bp.x, bp.y, 3, pr, pg, pb);
      }
    }
  }

  const pngBuffer = createPNG(WIDTH, HEIGHT, rgba);
  const outPath = path.join(outDir, `${map.id}.png`);
  fs.writeFileSync(outPath, pngBuffer);
  console.log(`Saved thumbnail: ${outPath} (${pngBuffer.length} bytes)`);

  if (fs.existsSync(artifactDir)) {
    fs.writeFileSync(path.join(artifactDir, `map_thumb_${map.id}.png`), pngBuffer);
  }
}

console.log('All 7 map thumbnails successfully generated!');
