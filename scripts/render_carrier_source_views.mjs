/**
 * Iron Horizon - orthographic views of the decoded carrier source.
 *
 * Loads the downloaded GLB, applies the Sketchfab root matrix (Y-up), then draws
 * side (X/Y), top (X/Z) and front (Z/Y) views with a red waterline estimate so
 * the model's real orientation and proportions can be read from pixels.
 *
 * Usage: node scripts/render_carrier_source_views.mjs [outDir]
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseGlb, readAccessor, MODE } from './lib/glb.mjs';
import { createRaster } from './lib/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets/models/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb');
const outDir = path.resolve(ROOT, process.argv[2] || 'evidence/carrier_source_views');
fs.mkdirSync(outDir, { recursive: true });

const { json: gltf, bin } = parseGlb(fs.readFileSync(SOURCE));
const R = gltf.nodes[0].matrix.slice();

const triangles = [];
for (const mesh of gltf.meshes) {
  for (const prim of mesh.primitives || []) {
    if ((prim.mode ?? MODE.TRIANGLES) !== MODE.TRIANGLES) continue;
    if (prim.attributes.POSITION === undefined) continue;
    const positions = readAccessor(gltf, bin, prim.attributes.POSITION);
    const indices = prim.indices !== undefined
      ? readAccessor(gltf, bin, prim.indices)
      : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
    const verts = new Float32Array(positions.length);
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i], y = positions[i + 1], z = positions[i + 2];
      verts[i] = R[0] * x + R[4] * y + R[8] * z + R[12];
      verts[i + 1] = R[1] * x + R[5] * y + R[9] * z + R[13];
      verts[i + 2] = R[2] * x + R[6] * y + R[10] * z + R[14];
    }
    triangles.push({ verts, indices });
  }
}

let min = [Infinity, Infinity, Infinity];
let max = [-Infinity, -Infinity, -Infinity];
for (const t of triangles) {
  for (let i = 0; i < t.verts.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (t.verts[i + k] < min[k]) min[k] = t.verts[i + k];
      if (t.verts[i + k] > max[k]) max[k] = t.verts[i + k];
    }
  }
}
const size = max.map((v, i) => v - min[i]);
console.log('bounds', min.map((v) => v.toFixed(1)), max.map((v) => v.toFixed(1)), 'size', size.map((v) => v.toFixed(1)));

const SCALE = 332.8 / size[0];

// Waterline estimate: hull bottom at the main lower hull band (mesh bodies), draft 11.3 m.
const DRAFT_M = 11.3;
const trim = 0.004;
const sortedY = [];
for (const t of triangles) for (let i = 1; i < t.verts.length; i += 3) sortedY.push(t.verts[i]);
sortedY.sort((a, b) => a - b);
const hullBottom = sortedY[Math.floor(sortedY.length * trim)];
const waterlineY = hullBottom + DRAFT_M / SCALE;
console.log(`hull bottom (p${(trim * 100).toFixed(1)}) ${hullBottom.toFixed(1)} raw, waterline ${waterlineY.toFixed(1)} raw`);

function render(name, axes, w, h) {
  const raster = createRaster(w, h);
  const [ax, ay, ad] = axes; // screen x axis, screen y axis, depth axis (signed)
  const sx = (size[ax] || 1), sy = (size[ay] || 1);
  const pad = 30;
  const k = Math.min((w - pad * 2) / sx, (h - pad * 2) / sy);
  const project = (v) => [
    pad + (v[ax] - min[ax]) * k + (w - pad * 2 - sx * k) / 2,
    h - pad - (v[ay] - min[ay]) * k - (h - pad * 2 - sy * k) / 2,
    0
  ];
  const depthOf = (v) => v[ad] * (ad === 2 ? -1 : 1);
  let tri = 0;
  for (const t of triangles) {
    for (let i = 0; i < t.indices.length; i += 3) {
      const a = t.indices[i], b = t.indices[i + 1], c = t.indices[i + 2];
      const pa = [t.verts[a * 3], t.verts[a * 3 + 1], t.verts[a * 3 + 2]];
      const pb = [t.verts[b * 3], t.verts[b * 3 + 1], t.verts[b * 3 + 2]];
      const pc = [t.verts[c * 3], t.verts[c * 3 + 1], t.verts[c * 3 + 2]];
      const ux = pb[0] - pa[0], uy = pb[1] - pa[1], uz = pb[2] - pa[2];
      const vx = pc[0] - pa[0], vy = pc[1] - pa[1], vz = pc[2] - pa[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      const p0 = project(pa), p1 = project(pb), p2 = project(pc);
      p0[2] = depthOf(pa); p1[2] = depthOf(pb); p2[2] = depthOf(pc);
      raster.triangle(p0, p1, p2, nx / len, ny / len, nz / len);
      tri++;
    }
  }
  // waterline marker
  const wy = h - 30 - (waterlineY - min[ay]) * k - (h - pad * 2 - sy * k) / 2;
  raster.line(20, wy, w - 20, wy);
  fs.writeFileSync(path.join(outDir, `${name}.png`), raster.toPng());
  console.log(`wrote ${name}.png (${tri} triangles, ${w}x${h})`);
}

render('side_x_y', [0, 1, 2], 1400, 420);
render('top_x_z', [0, 2, 1], 1400, 520);
render('front_z_y', [2, 1, 0], 760, 520);
