/**
 * scripts/generate_clean_map_preview.js
 * Generates an authoritative, 512x512 top-down orthographic hillshaded preview
 * for Sinai Gulf (desert_outpost) directly from clean heightfield data.
 */

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import desertHeightsData from '../data/desert_map_heights.json' assert { type: 'json' };

const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/58f76eb7-1402-4266-895b-87ed2d8a805b';
const PUBLIC_PREVIEW_PATH = 'D:/IronHorizon/public/images/map_previews/desert_outpost.png';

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

  // Raw scanlines with filter byte 0 (None)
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

function generateCleanPreview() {
  console.log('Generating 512x512 clean top-down orthographic preview for Sinai Gulf...');
  const size = 512;
  const rgba = Buffer.alloc(size * size * 4);

  const gridRes = desertHeightsData.gridRes || 512;
  const heights = desertHeightsData.heights;
  const minX = desertHeightsData.minX || -3200;
  const maxX = desertHeightsData.maxX || 3200;
  const minZ = desertHeightsData.minZ || -3200;
  const maxZ = desertHeightsData.maxZ || 3200;

  function getHeight(gx, gz) {
    const x0 = Math.max(0, Math.min(gridRes - 1, gx));
    const z0 = Math.max(0, Math.min(gridRes - 1, gz));
    return heights[z0 * gridRes + x0];
  }

  // Sun direction for directional hillshading (from top-left: NW)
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

      // Normal from finite differences
      const dx = (hE - hW) * 0.12;
      const dz = (hS - hN) * 0.12;
      const len = Math.hypot(-dx, 1.0, -dz);
      const nx = -dx / len;
      const ny = 1.0 / len;
      const nz = -dz / len;

      // Hillshade diffuse factor
      const dot = nx * sunDir.x + ny * sunDir.y + nz * sunDir.z;
      const shade = Math.max(0.42, Math.min(1.22, 0.78 + dot * 0.44));

      const slope = 1.0 - ny;

      let r, g, b;
      if (h < -8.0) {
        // Deep Gulf water
        r = 14; g = 38; b = 58;
      } else if (h < 0.0) {
        // Shallow coastal water
        const t = (h + 8.0) / 8.0;
        r = 18 + t * 14; g = 52 + t * 30; b = 76 + t * 30;
      } else if (h < 3.5) {
        // Sandy beach / shoreline
        r = 216; g = 182; b = 126;
      } else if (slope > 0.40) {
        // Steep mountain cliffs
        r = 82; g = 67; b = 55;
      } else if (slope > 0.22) {
        // Rocky slopes
        r = 133; g = 95; b = 65;
      } else if (h > 180.0) {
        // Granite peaks
        r = 62; g = 54; b = 48;
      } else {
        // Desert sand & plains
        r = 194; g = 153; b = 97;
      }

      // Apply 3D relief hillshade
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

  // Draw Coordinate Helper: world to pixel
  function worldToPixel(wx, wz) {
    const px = Math.round(((wx - minX) / (maxX - minX)) * (size - 1));
    const py = Math.round(((wz - minZ) / (maxZ - minZ)) * (size - 1));
    return { px, py };
  }

  function drawDisk(cx, cy, radius, r, g, b, a = 255) {
    for (let y = cy - radius; y <= cy + radius; y++) {
      for (let x = cx - radius; x <= cx + radius; x++) {
        if (x >= 0 && x < size && y >= 0 && y < size) {
          if (Math.hypot(x - cx, y - cy) <= radius) {
            const idx = (y * size + x) * 4;
            rgba[idx] = r;
            rgba[idx + 1] = g;
            rgba[idx + 2] = b;
            rgba[idx + 3] = a;
          }
        }
      }
    }
  }

  function drawRing(cx, cy, radius, thickness, r, g, b, a = 255) {
    for (let y = cy - radius - thickness; y <= cy + radius + thickness; y++) {
      for (let x = cx - radius - thickness; x <= cx + radius + thickness; x++) {
        if (x >= 0 && x < size && y >= 0 && y < size) {
          const d = Math.hypot(x - cx, y - cy);
          if (d >= radius - thickness && d <= radius + thickness) {
            const idx = (y * size + x) * 4;
            rgba[idx] = r;
            rgba[idx + 1] = g;
            rgba[idx + 2] = b;
            rgba[idx + 3] = a;
          }
        }
      }
    }
  }

  function drawLine(x0, y0, x1, y1, thickness, r, g, b, a = 255) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const steps = Math.max(Math.abs(dx), Math.abs(dy)) * 2;
    for (let s = 0; s <= steps; s++) {
      const cx = Math.round(x0 + (dx * s) / steps);
      const cy = Math.round(y0 + (dy * s) / steps);
      drawDisk(cx, cy, thickness, r, g, b, a);
    }
  }

  // 1. Draw Player Airfield Runway: (-1800, -800) to (-600, -400)
  const rwyStart = worldToPixel(-1800, -800);
  const rwyEnd = worldToPixel(-600, -400);
  // Dark runway asphalt
  drawLine(rwyStart.px, rwyStart.py, rwyEnd.px, rwyEnd.py, 3, 30, 36, 42);
  // White runway centerline
  drawLine(rwyStart.px, rwyStart.py, rwyEnd.px, rwyEnd.py, 1, 240, 240, 240);

  // 2. Draw Player Bases & Spawns (Cyan/Blue Theme)
  const pAirfield = worldToPixel(-1200, -600);
  drawRing(pAirfield.px, pAirfield.py, 9, 2, 56, 189, 248);
  drawDisk(pAirfield.px, pAirfield.py, 4, 14, 165, 233);

  const pGround = worldToPixel(-1700, 1400);
  drawRing(pGround.px, pGround.py, 10, 2, 34, 197, 94);
  drawDisk(pGround.px, pGround.py, 4, 34, 197, 94);

  const pSea = worldToPixel(-2200, -1600);
  drawRing(pSea.px, pSea.py, 11, 2, 99, 102, 241);
  drawDisk(pSea.px, pSea.py, 4, 99, 102, 241);

  // 3. Draw Hostile Bases & Spawns (Red/Orange Theme)
  const eGround = worldToPixel(1700, -1400);
  drawRing(eGround.px, eGround.py, 10, 2, 239, 68, 68);
  drawDisk(eGround.px, eGround.py, 4, 239, 68, 68);

  const eSea = worldToPixel(2200, 1600);
  drawRing(eSea.px, eSea.py, 11, 2, 249, 115, 22);
  drawDisk(eSea.px, eSea.py, 4, 249, 115, 22);

  // 4. Playable Boundary Ring (radius: 3200m -> radius: ~255px)
  drawRing(256, 256, 252, 1, 100, 116, 139, 180);

  // Encode PNG
  const pngBuffer = encodeRGBAtoPNG(size, size, rgba);

  // Save to public images
  fs.writeFileSync(PUBLIC_PREVIEW_PATH, pngBuffer);
  console.log(`Saved clean map preview to ${PUBLIC_PREVIEW_PATH} (${(pngBuffer.length / 1024).toFixed(1)} KB)`);

  // Save copy to artifacts directory
  const artifactPath = path.join(ARTIFACTS_DIR, 'stage89_clean_preview_sinai.png');
  fs.writeFileSync(artifactPath, pngBuffer);
  console.log(`Saved artifact copy to ${artifactPath}`);
}

generateCleanPreview();
