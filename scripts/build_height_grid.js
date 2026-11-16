import fs from 'fs';
import path from 'path';

const glbPath = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const buf = fs.readFileSync(glbPath);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
const binDataOffset = 20 + jsonLen + 8;

function getBufferData(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = binDataOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  if (acc.componentType === 5126) {
    return new Float32Array(buf.buffer, buf.byteOffset + off, acc.count * (acc.type === 'VEC3' ? 3 : 2));
  } else if (acc.componentType === 5123) {
    return new Uint16Array(buf.buffer, buf.byteOffset + off, acc.count);
  } else if (acc.componentType === 5125) {
    return new Uint32Array(buf.buffer, buf.byteOffset + off, acc.count);
  }
}

const SCALE = 40.0;
const OFFSET_X = 2.6705 * SCALE;
const OFFSET_Z = -1.818 * SCALE;

console.log('Building terrain triangles from GLB...');
const triangles = []; // array of [p0, p1, p2] in world coordinates

gltf.meshes.forEach(mesh => {
  const prim = mesh.primitives[0];
  const pos = getBufferData(prim.attributes.POSITION);
  const idx = getBufferData(prim.indices);

  for (let i = 0; i < idx.length; i += 3) {
    const i0 = idx[i] * 3;
    const i1 = idx[i + 1] * 3;
    const i2 = idx[i + 2] * 3;

    const p0 = {
      x: pos[i0] * SCALE + OFFSET_X,
      y: pos[i0 + 2] * SCALE,
      z: -pos[i0 + 1] * SCALE + OFFSET_Z
    };
    const p1 = {
      x: pos[i1] * SCALE + OFFSET_X,
      y: pos[i1 + 2] * SCALE,
      z: -pos[i1 + 1] * SCALE + OFFSET_Z
    };
    const p2 = {
      x: pos[i2] * SCALE + OFFSET_X,
      y: pos[i2 + 2] * SCALE,
      z: -pos[i2 + 1] * SCALE + OFFSET_Z
    };

    // Bounding box for triangle in 2D (XZ)
    const minX = Math.min(p0.x, p1.x, p2.x);
    const maxX = Math.max(p0.x, p1.x, p2.x);
    const minZ = Math.min(p0.z, p1.z, p2.z);
    const maxZ = Math.max(p0.z, p1.z, p2.z);

    triangles.push({ p0, p1, p2, minX, maxX, minZ, maxZ });
  }
});

console.log(`Extracted ${triangles.length} triangles.`);

// Build 2D spatial binning grid for ultra-fast raycasting
const BIN_SIZE = 40.0;
const MAP_MIN_X = -1300.0, MAP_MAX_X = 1300.0;
const MAP_MIN_Z = -1200.0, MAP_MAX_Z = 1200.0;

const binsX = Math.ceil((MAP_MAX_X - MAP_MIN_X) / BIN_SIZE);
const binsZ = Math.ceil((MAP_MAX_Z - MAP_MIN_Z) / BIN_SIZE);
const bins = Array.from({ length: binsX * binsZ }, () => []);

triangles.forEach(tri => {
  const bx0 = Math.max(0, Math.floor((tri.minX - MAP_MIN_X) / BIN_SIZE));
  const bx1 = Math.min(binsX - 1, Math.floor((tri.maxX - MAP_MIN_X) / BIN_SIZE));
  const bz0 = Math.max(0, Math.floor((tri.minZ - MAP_MIN_Z) / BIN_SIZE));
  const bz1 = Math.min(binsZ - 1, Math.floor((tri.maxZ - MAP_MIN_Z) / BIN_SIZE));

  for (let bz = bz0; bz <= bz1; bz++) {
    for (let bx = bx0; bx <= bx1; bx++) {
      bins[bz * binsX + bx].push(tri);
    }
  }
});

function raycastY(x, z) {
  const bx = Math.floor((x - MAP_MIN_X) / BIN_SIZE);
  const bz = Math.floor((z - MAP_MIN_Z) / BIN_SIZE);
  if (bx < 0 || bx >= binsX || bz < 0 || bz >= binsZ) return null;

  const candidateTris = bins[bz * binsX + bx];
  let highestY = -Infinity;
  let found = false;

  for (let i = 0; i < candidateTris.length; i++) {
    const { p0, p1, p2, minX, maxX, minZ, maxZ } = candidateTris[i];
    if (x < minX || x > maxX || z < minZ || z > maxZ) continue;

    // Barycentric coordinates point-in-triangle test in XZ
    const dX = x - p2.x;
    const dZ = z - p2.z;
    const dX21 = p2.x - p1.x;
    const dZ12 = p1.z - p2.z;
    const d = dZ12 * (p0.x - p2.x) + dX21 * (p0.z - p2.z);
    if (Math.abs(d) < 0.000001) continue;

    const s = (dZ12 * dX + dX21 * dZ) / d;
    const t = ((p2.z - p0.z) * dX + (p0.x - p2.x) * dZ) / d;
    const u = 1.0 - s - t;

    if (s >= -0.001 && t >= -0.001 && u >= -0.001) {
      const y = s * p0.y + t * p1.y + u * p2.y;
      if (y > highestY) {
        highestY = y;
        found = true;
      }
    }
  }

  return found ? highestY : null;
}

// Generate precomputed 256x256 height grid
console.log('Rasterizing 256x256 height grid...');
const GRID_RES = 256;
const heights = new Float32Array(GRID_RES * GRID_RES);

const stepX = (MAP_MAX_X - MAP_MIN_X) / (GRID_RES - 1);
const stepZ = (MAP_MAX_Z - MAP_MIN_Z) / (GRID_RES - 1);

let hits = 0;
for (let gz = 0; gz < GRID_RES; gz++) {
  const z = MAP_MIN_Z + gz * stepZ;
  for (let gx = 0; gx < GRID_RES; gx++) {
    const x = MAP_MIN_X + gx * stepX;
    const y = raycastY(x, z);
    const idx = gz * GRID_RES + gx;
    if (y !== null) {
      heights[idx] = Math.round(y * 100) / 100;
      hits++;
    } else {
      // Outside mesh boundary: drops down smoothly into seabed (-25m)
      const distFromCenter = Math.hypot(x, z);
      const edgeDepth = -15.0 - Math.min(20.0, Math.max(0.0, (distFromCenter - 1100.0) * 0.08));
      heights[idx] = Math.round(edgeDepth * 100) / 100;
    }
  }
}

console.log(`Height grid complete: ${hits} / ${GRID_RES * GRID_RES} cells hit terrain geometry.`);

const gridData = {
  id: 'desert_outpost',
  gridRes: GRID_RES,
  minX: MAP_MIN_X,
  maxX: MAP_MAX_X,
  minZ: MAP_MIN_Z,
  maxZ: MAP_MAX_Z,
  stepX: Math.round(stepX * 1000) / 1000,
  stepZ: Math.round(stepZ * 1000) / 1000,
  heights: Array.from(heights)
};

const outPath = path.resolve('D:/IronHorizon/data/desert_map_heights.json');
fs.writeFileSync(outPath, JSON.stringify(gridData));
console.log(`Saved precomputed height grid to: ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
