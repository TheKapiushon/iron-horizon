/**
 * Iron Horizon - real-geometry audit of the downloaded carrier source.
 *
 * Decodes `assets/models/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb`
 * (Sketchfab, Draco-compressed) in Node and reports what the mesh actually is:
 * extents, hull-bottom percentiles, deck level, waterline section and materials.
 *
 * Usage: node scripts/audit_carrier_source.mjs [--json]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseGlb, MODE, readAccessor } from './lib/glb.mjs';
import { decodeDracoPrimitive } from './lib/draco.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets/models/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb');

const asJson = process.argv.includes('--json');

const { json: gltf, bin } = parseGlb(fs.readFileSync(SOURCE));

// Sketchfab root matrix (Z-up -> Y-up); the game currently loses it.
const rootNode = gltf.nodes[(gltf.scenes?.[gltf.scene || 0]?.nodes || [0])[0]];
const R = rootNode && rootNode.matrix ? rootNode.matrix.slice() : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function transform(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

/** Reads one primitive whether it is plain or Draco compressed. */
async function readPrimitive(prim) {
  if (prim.extensions && prim.extensions.KHR_draco_mesh_compression) {
    return decodeDracoPrimitive(bin, gltf, prim);
  }
  const positions = readAccessor(gltf, bin, prim.attributes.POSITION);
  const indices = prim.indices !== undefined
    ? Uint32Array.from(readAccessor(gltf, bin, prim.indices))
    : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
  return { positions, indices };
}

const materials = gltf.materials || [];
const meshes = [];

for (let mi = 0; mi < gltf.meshes.length; mi++) {
  const mesh = gltf.meshes[mi];
  const tris = [];
  let materialIndex = null;
  for (const prim of mesh.primitives || []) {
    if ((prim.mode ?? MODE.TRIANGLES) !== MODE.TRIANGLES) continue;
    if (prim.attributes.POSITION === undefined) continue;
    if (materialIndex === null) materialIndex = prim.material;
    const decoded = await readPrimitive(prim);
    const p = decoded.positions;
    const idx = decoded.indices;
    tris.push({ positions: p, indices: idx });
  }
  if (!tris.length) continue;
  meshes.push({ index: mi, name: mesh.name || `mesh_${mi}`, material: materials[materialIndex]?.name || `mat_${materialIndex}`, parts: tris });
}

// Decode finished: build world-space (Y-up) vertex/triangle statistics.
const stats = {
  source: path.relative(ROOT, SOURCE).replace(/\\/g, '/'),
  sourceMB: +(fs.statSync(SOURCE).size / 1048576).toFixed(2),
  meshes: meshes.length,
  materials: materials.length,
  triangles: 0,
  vertices: 0,
  bounds: { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] },
  yPercentiles: {},
  topAreaByY: new Map(),
  horizontalAreaByY: new Map(),
  perMesh: []
};

const ys = [];
const tops = new Map();

for (const mesh of meshes) {
  const mb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  let triCount = 0;
  let topArea = 0;
  for (const part of mesh.parts) {
    const p = part.positions;
    const idx = part.indices;
    triCount += idx.length / 3;
    for (let i = 0; i < p.length; i += 3) {
      const v = transform(R, p[i], p[i + 1], p[i + 2]);
      for (let k = 0; k < 3; k++) {
        if (v[k] < mb.min[k]) mb.min[k] = v[k];
        if (v[k] > mb.max[k]) mb.max[k] = v[k];
        if (v[k] < stats.bounds.min[k]) stats.bounds.min[k] = v[k];
        if (v[k] > stats.bounds.max[k]) stats.bounds.max[k] = v[k];
      }
      ys.push(v[1]);
    }
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i], b = idx[i + 1], c = idx[i + 2];
      const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2];
      const bx = p[b * 3], by = p[b * 3 + 1], bz = p[b * 3 + 2];
      const cx = p[c * 3], cy = p[c * 3 + 1], cz = p[c * 3 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      const area = 0.5 * Math.hypot(nx, ny, nz);
      const horizontal = Math.abs(ny) > 0.72 * Math.hypot(nx, ny, nz);
      if (!horizontal) continue;
      const my = (ay + by + cy) / 3;
      // raw units (Y-up) then scaled later
      tops.set(my, (tops.get(my) || 0) + area);
      topArea += area;
    }
  }
  stats.triangles += triCount;
  stats.perMesh.push({
    index: mesh.index,
    name: mesh.name,
    material: mesh.material,
    triangles: triCount,
    bounds: { min: mb.min.map((v) => +v.toFixed(1)), max: mb.max.map((v) => +v.toFixed(1)) },
    topArea: +topArea.toFixed(0)
  });
}

ys.sort((a, b) => a - b);
const pct = (p) => ys[Math.min(ys.length - 1, Math.max(0, Math.floor(ys.length * p)))];
for (const p of [0, 0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 0.5, 0.9, 0.99, 1]) {
  stats.yPercentiles[`p${(p * 100).toFixed(1)}`] = +pct(p).toFixed(1);
}
stats.vertices = ys.length;

// Bin horizontal-top area by Y (raw units) to find the flight deck plane.
const binSize = 5; // raw units ~0.125 m
const bins = new Map();
for (const [y, area] of tops) {
  const key = Math.round(y / binSize) * binSize;
  bins.set(key, (bins.get(key) || 0) + area);
}
const topBins = [...bins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([y, area]) => ({ yRaw: y, areaK: +(area / 1000).toFixed(0) }));

const size = stats.bounds.max.map((v, i) => v - stats.bounds.min[i]);
const scale = 332.8 / size[0];

if (asJson) {
  console.log(JSON.stringify({ ...stats, topBins, size }, null, 2));
  process.exit(0);
}

console.log('Iron Horizon - carrier source audit (decoded, Y-up)');
console.log(`source: ${stats.source} (${stats.sourceMB} MB)`);
console.log(`meshes ${stats.meshes}, materials ${stats.materials}, triangles ${stats.triangles.toLocaleString()}, vertices ${stats.vertices.toLocaleString()}`);
console.log(`bounds Y-up raw: min ${stats.bounds.min.map((v) => v.toFixed(1))} max ${stats.bounds.max.map((v) => v.toFixed(1))}`);
console.log(`size raw: ${size.map((v) => v.toFixed(1))}  -> scale for 332.8 m length = ${scale.toFixed(6)}`);
console.log(`scaled size m: ${size.map((v) => (v * scale).toFixed(2))}`);
console.log(`\nhull bottom percentiles (raw Y): ${JSON.stringify(stats.yPercentiles)}`);
console.log(`hull bottom p0.5 = ${pct(0.005).toFixed(1)} raw -> ${(pct(0.005) * scale).toFixed(2)} m below max-Y`);
console.log(`\ntop horizontal-surface area by Y (largest bins):`);
topBins.forEach((b) => console.log(`  Yraw ${String(b.yRaw).padStart(7)} (${(b.yRaw * scale).toFixed(2)} m from max) area ${b.areaK} k(raw²)`));
console.log('\nper-mesh (sorted by triangles):');
stats.perMesh.slice().sort((a, b) => b.triangles - a.triangles).forEach((m) => {
  console.log(`  ${String(m.index).padStart(2)} ${m.material.padEnd(12)} ${String(m.triangles).padStart(7)} tris  topArea ${String(m.topArea).padStart(8)}  X ${m.bounds.min[0]}..${m.bounds.max[0]}  Y ${m.bounds.min[1]}..${m.bounds.max[1]}  Z ${m.bounds.min[2]}..${m.bounds.max[2]}`);
});
