/**
 * Iron Horizon - minimal PNG encoder (RGBA8, no dependency).
 *
 * Used by the asset pipelines for orthographic audit renders, so a model's real
 * orientation and proportions can be inspected without a browser.
 */

import zlib from 'zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([length, typeBuf, data, crc]);
}

/** Encodes an RGBA8 buffer (width * height * 4) as a PNG. */
export function encodePng(width, height, rgba) {
  const src = Buffer.isBuffer(rgba) ? rgba : Buffer.from(rgba.buffer, rgba.byteOffset || 0, rgba.byteLength || rgba.length);
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    src.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

/**
 * Creates a simple software rasterizer for orthographic model views.
 *
 * Triangles are projected, z-buffered and shaded by a fixed headlight, which is
 * enough to read proportions, deck layout and silhouette.
 */
export function createRaster(width, height) {
  const color = Buffer.alloc(width * height * 4);
  const depth = new Float32Array(width * height).fill(Infinity);
  for (let i = 0; i < width * height; i++) {
    color[i * 4] = 14;
    color[i * 4 + 1] = 18;
    color[i * 4 + 2] = 24;
    color[i * 4 + 3] = 255;
  }

  const plot = (x, y, z, r, g, b) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (z >= depth[i]) return;
    depth[i] = z;
    color[i * 4] = r;
    color[i * 4 + 1] = g;
    color[i * 4 + 2] = b;
  };

  return {
    width,
    height,
    color,
    /** Draws one triangle from already-projected screen coords (x, y, depth). */
    triangle(p0, p1, p2, nx, ny, nz) {
      const minX = Math.max(0, Math.floor(Math.min(p0[0], p1[0], p2[0])));
      const maxX = Math.min(width - 1, Math.ceil(Math.max(p0[0], p1[0], p2[0])));
      const minY = Math.max(0, Math.floor(Math.min(p0[1], p1[1], p2[1])));
      const maxY = Math.min(height - 1, Math.ceil(Math.max(p0[1], p1[1], p2[1])));
      if (maxX < minX || maxY < minY) return;
      const area = (p1[0] - p0[0]) * (p2[1] - p0[1]) - (p2[0] - p0[0]) * (p1[1] - p0[1]);
      if (Math.abs(area) < 1e-9) return;
      const inv = 1 / area;
      const shade = 0.35 + 0.65 * Math.abs(nx * 0.45 + ny * 0.75 + nz * 0.48);
      const r = Math.min(255, Math.round(150 * shade));
      const g = Math.min(255, Math.round(158 * shade));
      const b = Math.min(255, Math.round(168 * shade));
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const w0 = ((p1[0] - x) * (p2[1] - y) - (p2[0] - x) * (p1[1] - y)) * inv;
          const w1 = ((p2[0] - x) * (p0[1] - y) - (p0[0] - x) * (p2[1] - y)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-6 || w1 < -1e-6 || w2 < -1e-6) continue;
          const z = p0[2] * w0 + p1[2] * w1 + p2[2] * w2;
          plot(x, y, z, r, g, b);
        }
      }
    },
    /** Draws an axis-aligned line for scale bars / waterlines. */
    line(x0, y0, x1, y1, r = 255, g = 80, b = 80) {
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = Math.round(x0 + (x1 - x0) * t);
        const y = Math.round(y0 + (y1 - y0) * t);
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const idx = (y * width + x) * 4;
        color[idx] = r;
        color[idx + 1] = g;
        color[idx + 2] = b;
      }
    },
    toPng() {
      return encodePng(width, height, color);
    }
  };
}
