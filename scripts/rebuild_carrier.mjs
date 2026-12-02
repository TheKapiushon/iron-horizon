/**
 * Iron Horizon - carrier rebuild pipeline.
 *
 * Turns the downloaded USS Nimitz GLB into a clean, optimized runtime asset,
 * the way the maps were rebuilt (repeatable script, real measurements, verified
 * output):
 *   1. load the untouched source (`assets/models/...`) and apply the Sketchfab
 *      root matrix so the mesh is in a real Y-up frame,
 *   2. scale to 332.8 m, put the origin on the waterline at mid-length and the
 *      waterline centreline, bow toward +Z — no rotation/pivot rig in the data,
 *   3. merge the 22 solid meshes into hull / deck / details (3 draw calls),
 *   4. decimate to LOD1/LOD2 by vertex clustering (1 draw call each),
 *   5. derive a simplified hull collision outline from the waterline section,
 *      and a deck parking layout (noses toward the bow, no overlaps),
 *   6. build a low-poly deck-fighter proxy from the real F-18 model,
 *   7. write the runtime GLB, `data/carrier_hull.json` and `data/deck_slots.json`
 *      plus `data/carrier_build.json` metrics and orthographic audit views.
 *
 * Usage:
 *   node scripts/rebuild_carrier.mjs --measure   # triangle counts per cell size
 *   node scripts/rebuild_carrier.mjs             # full rebuild + artifacts
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parseGlb, buildGlb, readAccessor, makeBufferBuilder, MODE } from './lib/glb.mjs';
import { decodeDracoPrimitive } from './lib/draco.mjs';
import { createRaster } from './lib/png.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets/models/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb');
const F18 = path.join(ROOT, 'public/models/runtime/USA/USA-Fighters/Gen 4/F-18.glb');
const OUT_DIR = path.join(ROOT, 'public/models/runtime/USA/USA-Navy/Aircraft Carrier');
const OUT_GLB = path.join(OUT_DIR, 'uss_nimitz_cvn-68_aircraft_carrier.glb');
const OUT_FIGHTER = path.join(OUT_DIR, 'carrier_deck_fighter.glb');
const HULL_DATA = path.join(ROOT, 'data/carrier_hull.json');
const SLOTS_DATA = path.join(ROOT, 'data/deck_slots.json');
const MANIFEST = path.join(ROOT, 'data/carrier_build.json');
const VIEW_DIR = path.join(ROOT, 'evidence/carrier_pipeline_views');

const TARGET_LENGTH = 332.8;
const MEASURE = process.argv.includes('--measure');

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(VIEW_DIR, { recursive: true });

/* ------------------------------------------------------------------ loading */

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiply(a, b) {
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + row] * b[c * 4 + k];
      r[c * 4 + row] = sum;
    }
  }
  return r;
}

function nodeMatrix(node) {
  if (node.matrix) return node.matrix.slice();
  const [tx, ty, tz] = node.translation || [0, 0, 0];
  const [x, y, z, w] = node.rotation || [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale || [1, 1, 1];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1
  ];
}

function applyMatrix(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

/**
 * Loads a GLB into flat parts in world space. Node transforms are essential:
 * some downloaded models store quantized positions and put the real scale and
 * orientation on the node hierarchy, so mesh-local data alone is meaningless.
 */
async function loadGltf(file) {
  const { json, bin } = parseGlb(fs.readFileSync(file));
  const decoded = new Map();
  const parts = [];
  let dropped = 0;

  const decodeMesh = async (mi) => {
    if (decoded.has(mi)) return decoded.get(mi);
    const out = [];
    for (const prim of json.meshes[mi].primitives || []) {
      if ((prim.mode ?? MODE.TRIANGLES) !== MODE.TRIANGLES || prim.attributes.POSITION === undefined) {
        dropped++;
        continue;
      }
      let data;
      if (prim.extensions && prim.extensions.KHR_draco_mesh_compression) {
        data = await decodeDracoPrimitive(bin, json, prim);
      } else {
        const positions = readAccessor(json, bin, prim.attributes.POSITION);
        const normals = prim.attributes.NORMAL !== undefined ? readAccessor(json, bin, prim.attributes.NORMAL) : null;
        const indices = prim.indices !== undefined
          ? Uint32Array.from(readAccessor(json, bin, prim.indices))
          : Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
        data = { positions, normals, indices };
      }
      out.push({
        materialName: json.materials?.[prim.material]?.name || `material_${prim.material}`,
        positions: data.positions,
        normals: data.normals,
        indices: data.indices
      });
    }
    decoded.set(mi, out);
    return out;
  };

  const scene = (json.scenes || [])[json.scene || 0] || { nodes: [] };
  const stack = (scene.nodes || []).map((i) => ({ index: i, matrix: IDENTITY }));
  while (stack.length) {
    const { index, matrix } = stack.pop();
    const node = json.nodes?.[index];
    if (!node) continue;
    const world = multiply(matrix, nodeMatrix(node));
    if (node.mesh !== undefined) {
      for (const prim of await decodeMesh(node.mesh)) {
        const positions = new Float32Array(prim.positions.length);
        for (let i = 0; i < prim.positions.length; i += 3) {
          const v = applyMatrix(world, prim.positions[i], prim.positions[i + 1], prim.positions[i + 2]);
          positions[i] = v[0]; positions[i + 1] = v[1]; positions[i + 2] = v[2];
        }
        let normals = null;
        if (prim.normals) {
          normals = new Float32Array(prim.normals.length);
          for (let i = 0; i < prim.normals.length; i += 3) {
            const nx = world[0] * prim.normals[i] + world[4] * prim.normals[i + 1] + world[8] * prim.normals[i + 2];
            const ny = world[1] * prim.normals[i] + world[5] * prim.normals[i + 1] + world[9] * prim.normals[i + 2];
            const nz = world[2] * prim.normals[i] + world[6] * prim.normals[i + 1] + world[10] * prim.normals[i + 2];
            const len = Math.hypot(nx, ny, nz) || 1;
            normals[i] = nx / len; normals[i + 1] = ny / len; normals[i + 2] = nz / len;
          }
        }
        parts.push({ meshIndex: node.mesh, materialName: prim.materialName, positions, normals, indices: prim.indices });
      }
    }
    for (const child of node.children || []) stack.push({ index: child, matrix: world });
  }
  return { json, parts, dropped };
}

console.log('Iron Horizon - carrier rebuild pipeline');
const src = await loadGltf(SOURCE);

// World (Y-up) bounds and waterline section to derive the single clean frame.
const rawMin = [Infinity, Infinity, Infinity];
const rawMax = [-Infinity, -Infinity, -Infinity];
const waterSection = [];
for (const part of src.parts) {
  const p = part.positions;
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i], y = p[i + 1], z = p[i + 2];
    if (x < rawMin[0]) rawMin[0] = x;
    if (y < rawMin[1]) rawMin[1] = y;
    if (z < rawMin[2]) rawMin[2] = z;
    if (x > rawMax[0]) rawMax[0] = x;
    if (y > rawMax[1]) rawMax[1] = y;
    if (z > rawMax[2]) rawMax[2] = z;
  }
}
const rawSize = rawMax.map((v, i) => v - rawMin[i]);
const scale = TARGET_LENGTH / rawSize[0];

const waterEps = 1.0 / scale;
for (const part of src.parts) {
  const p = part.positions;
  for (let i = 0; i < p.length; i += 3) {
    if (Math.abs(p[i + 1]) <= waterEps) waterSection.push([p[i], p[i + 2]]);
  }
}
const wb = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
for (const [x, z] of waterSection) {
  wb.minX = Math.min(wb.minX, x); wb.maxX = Math.max(wb.maxX, x);
  wb.minZ = Math.min(wb.minZ, z); wb.maxZ = Math.max(wb.maxZ, z);
}
const centerX = (wb.minX + wb.maxX) / 2;
const centerZ = (wb.minZ + wb.maxZ) / 2;

// Model frame: metres, waterline Y=0, mid-length/centreline at 0, bow +Z.
function toModel(x, y, z) {
  const mx = (x - centerX) * scale;
  const mz = (z - centerZ) * scale;
  return [-mz, y * scale, mx];
}

const parts = src.parts.map((part) => {
  const p = part.positions;
  const positions = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const v = toModel(p[i], p[i + 1], p[i + 2]);
    positions[i] = v[0]; positions[i + 1] = v[1]; positions[i + 2] = v[2];
  }
  let normals = null;
  if (part.normals) {
    normals = new Float32Array(part.normals.length);
    for (let i = 0; i < part.normals.length; i += 3) {
      normals[i] = -part.normals[i + 2];
      normals[i + 1] = part.normals[i + 1];
      normals[i + 2] = part.normals[i];
    }
  }
  return { ...part, positions, normals };
});

const bounds = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
let sourceTris = 0;
for (const part of parts) {
  sourceTris += part.indices.length / 3;
  for (let i = 0; i < part.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const v = part.positions[i + k];
      if (v < bounds.min[k]) bounds.min[k] = v;
      if (v > bounds.max[k]) bounds.max[k] = v;
    }
  }
}
const size = bounds.max.map((v, i) => v - bounds.min[i]);

console.log(`source: ${src.parts.length} solid parts, ${src.dropped} line prims dropped, ${Math.round(sourceTris).toLocaleString()} triangles`);
console.log(`frame: L ${size[2].toFixed(2)} m (Z) × W ${size[0].toFixed(2)} m (X) × H ${size[1].toFixed(2)} m (Y), scale ${scale.toFixed(6)}`);
console.log(`waterline: Y=0, hull bottom ${bounds.min[1].toFixed(2)} m, waterline beam ${((wb.maxZ - wb.minZ) * scale).toFixed(2)} m, top ${bounds.max[1].toFixed(2)} m`);

/* ----------------------------------------------------------- roles & merge */

const DECK_MATERIALS = new Set(['material_3']);
const roleOf = (name) => (DECK_MATERIALS.has(name) ? 'deck' : ['material_37', 'material_43', 'Color_000', 'material_41', 'material_42', 'material_9', 'material_2', 'DimGray', 'Charcoal', 'material_1', 'material', 'material_0', 'material_5', 'material_4', 'Red_1'].includes(name) ? 'details' : 'hull');

const roles = { hull: newParts(), deck: newParts(), details: newParts() };
function newParts() { return { positions: [], normals: [], indices: [] }; }

let deckTop = -Infinity;
for (const part of parts) {
  const role = roleOf(part.materialName);
  const bucket = roles[role];
  const base = bucket.positions.length / 3;
  for (let i = 0; i < part.positions.length; i++) bucket.positions.push(part.positions[i]);
  for (let i = 0; i < part.normals.length; i++) bucket.normals.push(part.normals[i]);
  for (let i = 0; i < part.indices.length; i++) bucket.indices.push(part.indices[i] + base);
  if (role === 'deck') for (let i = 1; i < part.positions.length; i += 3) deckTop = Math.max(deckTop, part.positions[i]);
}
for (const role of Object.keys(roles)) {
  roles[role].positions = new Float32Array(roles[role].positions);
  roles[role].normals = new Float32Array(roles[role].normals);
  roles[role].indices = Uint32Array.from(roles[role].indices);
}
const roleTris = {
  hull: roles.hull.indices.length / 3,
  deck: roles.deck.indices.length / 3,
  details: roles.details.indices.length / 3
};

/* ------------------------------------------------------------- decimation */

function clusterDecimate(group, cellSize) {
  const cells = new Map();
  const sums = [];
  const counts = [];
  const normalSums = [];
  const map = new Uint32Array(group.positions.length / 3);
  for (let i = 0, v = 0; i < group.positions.length; i += 3, v++) {
    const key = `${Math.round(group.positions[i] / cellSize)},${Math.round(group.positions[i + 1] / cellSize)},${Math.round(group.positions[i + 2] / cellSize)}`;
    let index = cells.get(key);
    if (index === undefined) {
      index = sums.length / 3;
      cells.set(key, index);
      sums.push(0, 0, 0);
      counts.push(0);
      normalSums.push(0, 0, 0);
    }
    map[v] = index;
    sums[index * 3] += group.positions[i];
    sums[index * 3 + 1] += group.positions[i + 1];
    sums[index * 3 + 2] += group.positions[i + 2];
    counts[index]++;
    normalSums[index * 3] += group.normals[i];
    normalSums[index * 3 + 1] += group.normals[i + 1];
    normalSums[index * 3 + 2] += group.normals[i + 2];
  }
  const positions = new Float32Array(sums.length);
  const normals = new Float32Array(sums.length);
  for (let i = 0; i < counts.length; i++) {
    const c = counts[i] || 1;
    positions[i * 3] = sums[i * 3] / c;
    positions[i * 3 + 1] = sums[i * 3 + 1] / c;
    positions[i * 3 + 2] = sums[i * 3 + 2] / c;
    const len = Math.hypot(normalSums[i * 3], normalSums[i * 3 + 1], normalSums[i * 3 + 2]) || 1;
    normals[i * 3] = normalSums[i * 3] / len;
    normals[i * 3 + 1] = normalSums[i * 3 + 1] / len;
    normals[i * 3 + 2] = normalSums[i * 3 + 2] / len;
  }
  const seen = new Set();
  const indices = [];
  for (let i = 0; i < group.indices.length; i += 3) {
    const a = map[group.indices[i]], b = map[group.indices[i + 1]], c = map[group.indices[i + 2]];
    if (a === b || b === c || a === c) continue;
    const lo = Math.min(a, b, c), hi = Math.max(a, b, c), mid = a + b + c - lo - hi;
    const key = `${lo}_${mid}_${hi}`;
    if (seen.has(key)) continue;
    seen.add(key);
    indices.push(a, b, c);
  }
  return { positions, normals, indices: Uint32Array.from(indices) };
}

function mergeRoles(list) {
  const out = { positions: [], normals: [], indices: [] };
  for (const group of list) {
    const base = out.positions.length / 3;
    for (let i = 0; i < group.positions.length; i++) out.positions.push(group.positions[i]);
    for (let i = 0; i < group.normals.length; i++) out.normals.push(group.normals[i]);
    for (let i = 0; i < group.indices.length; i++) out.indices.push(group.indices[i] + base);
  }
  return { positions: new Float32Array(out.positions), normals: new Float32Array(out.normals), indices: Uint32Array.from(out.indices) };
}

if (MEASURE) {
  console.log(`roles: hull ${Math.round(roleTris.hull).toLocaleString()} / deck ${Math.round(roleTris.deck).toLocaleString()} / details ${Math.round(roleTris.details).toLocaleString()} triangles`);
  const all = mergeRoles([roles.hull, roles.deck, roles.details]);
  for (const cell of [0.05, 0.1, 0.2, 0.3, 0.45, 0.7, 1.0, 1.4, 2.0]) {
    const lod = clusterDecimate(all, cell);
    console.log(`  cell ${String(cell).padStart(4)} m -> ${String(lod.indices.length / 3).padStart(7)} tris`);
  }
  process.exit(0);
}

/* --------------------------------------------------- deck heightfield & mask */

// 1 m heightfield of the topmost surface: the flight deck is the dominant
// plateau, and anything standing well above it blocks parking.
const CELL = 1.0;
const deckMin = { x: -48, z: -175 };
const deckMax = { x: 48, z: 175 };
const gridW = Math.ceil((deckMax.x - deckMin.x) / CELL) + 1;
const gridH = Math.ceil((deckMax.z - deckMin.z) / CELL) + 1;
const topY = new Float32Array(gridW * gridH).fill(-Infinity);
const cellX = (i) => deckMin.x + i * CELL;
const cellZ = (j) => deckMin.z + j * CELL;

const all = mergeRoles([roles.hull, roles.deck, roles.details]);
for (let i = 0; i < all.indices.length; i += 3) {
  const a = all.indices[i] * 3, b = all.indices[i + 1] * 3, c = all.indices[i + 2] * 3;
  const ax = all.positions[a], ay = all.positions[a + 1], az = all.positions[a + 2];
  const bx = all.positions[b], by = all.positions[b + 1], bz = all.positions[b + 2];
  const cx = all.positions[c], cy = all.positions[c + 1], cz = all.positions[c + 2];
  const minI = Math.max(0, Math.floor((Math.min(ax, bx, cx) - deckMin.x) / CELL));
  const maxI = Math.min(gridW - 1, Math.ceil((Math.max(ax, bx, cx) - deckMin.x) / CELL));
  const minJ = Math.max(0, Math.floor((Math.min(az, bz, cz) - deckMin.z) / CELL));
  const maxJ = Math.min(gridH - 1, Math.ceil((Math.max(az, bz, cz) - deckMin.z) / CELL));
  const area2 = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  if (Math.abs(area2) < 1e-12) continue;
  for (let j = minJ; j <= maxJ; j++) {
    const pz = cellZ(j);
    for (let i = minI; i <= maxI; i++) {
      const px = cellX(i);
      const w0 = ((bx - px) * (cz - pz) - (cx - px) * (bz - pz)) / area2;
      const w1 = ((cx - px) * (az - pz) - (ax - px) * (cz - pz)) / area2;
      const w2 = 1 - w0 - w1;
      if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
      const y = ay * w0 + by * w1 + cy * w2;
      const k = j * gridW + i;
      if (y > topY[k]) topY[k] = y;
    }
  }
}

// Plateau: the largest horizontal area above the waterline (the flight deck).
const bins = new Map();
for (let k = 0; k < topY.length; k++) {
  if (!(topY[k] > 8)) continue;
  const bin = Math.round(topY[k] / 0.25) * 0.25;
  bins.set(bin, (bins.get(bin) || 0) + CELL * CELL);
}
const plateauBins = [...bins.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
const plateau = plateauBins[0][0];
console.log(`heightfield: top bins ${plateauBins.map(([y, a]) => `Y ${y} m (${a} m²)`).join(', ')}`);

const deckMask = new Uint8Array(gridW * gridH);
const blocked = new Uint8Array(gridW * gridH);
for (let k = 0; k < topY.length; k++) {
  if (!isFinite(topY[k])) continue;
  if (Math.abs(topY[k] - plateau) <= 0.5) deckMask[k] = 1;
  else if (topY[k] > plateau + 1.8) blocked[k] = 1;
}
// Clearance around structures (island, masts, cranes) and the deck edge.
const blockedDilated = new Uint8Array(gridW * gridH);
const reach = 3;
for (let j = 0; j < gridH; j++) {
  for (let i = 0; i < gridW; i++) {
    if (!blocked[j * gridW + i]) continue;
    for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
      if (di * di + dj * dj > reach * reach) continue;
      const ii = i + di, jj = j + dj;
      if (ii >= 0 && ii < gridW && jj >= 0 && jj < gridH) blockedDilated[jj * gridW + ii] = 1;
    }
  }
}

function deckFree(x, z, margin = 5.0) {
  const i = Math.round((x - deckMin.x) / CELL);
  const j = Math.round((z - deckMin.z) / CELL);
  const r = Math.ceil(margin / CELL);
  for (let dj = -r; dj <= r; dj++) {
    for (let di = -r; di <= r; di++) {
      if (di * di + dj * dj > r * r) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= gridW || jj >= gridH) return false;
      const k = jj * gridW + ii;
      if (!deckMask[k] || blockedDilated[k]) return false;
    }
  }
  return true;
}

let deckCells = 0;
for (let k = 0; k < deckMask.length; k++) if (deckMask[k]) deckCells++;
if (process.argv.includes('--map')) {
  console.log('deck map (columns X -48..48, rows Z +172..-172; . free deck, # structure, o no deck):');
  for (let j = gridH - 1; j >= 0; j -= 6) {
    let line = '';
    for (let i = 0; i < gridW; i += 2) {
      const k = j * gridW + i;
      line += deckMask[k] ? (blockedDilated[k] ? '#' : '.') : 'o';
    }
    console.log(line);
  }
}
console.log(`deck: plateau ${(deckCells * CELL * CELL).toFixed(0)} m² at Y≈${plateau.toFixed(2)} m, deck plate top ${deckTop.toFixed(2)} m`);
// Deck width profile (which end is the bow?) and the island position.
let ib = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
for (let j = 0; j < gridH; j++) {
  let minX = Infinity, maxX = -Infinity;
  for (let i = 0; i < gridW; i++) {
    const k = j * gridW + i;
    if (blocked[k]) {
      const x = cellX(i), z = cellZ(j);
      ib.minX = Math.min(ib.minX, x); ib.maxX = Math.max(ib.maxX, x);
      ib.minZ = Math.min(ib.minZ, z); ib.maxZ = Math.max(ib.maxZ, z);
    }
    if (deckMask[k]) { minX = Math.min(minX, cellX(i)); maxX = Math.max(maxX, cellX(i)); }
  }
  if (j % 20 === 0 && isFinite(minX)) console.log(`  deck at Z ${cellZ(j).toFixed(0).padStart(5)} m: X ${minX.toFixed(0).padStart(4)} .. ${maxX.toFixed(0).padStart(4)} (width ${(maxX - minX).toFixed(0)} m)`);
}
console.log(`structures above deck: X ${ib.minX.toFixed(1)}..${ib.maxX.toFixed(1)}, Z ${ib.minZ.toFixed(1)}..${ib.maxZ.toFixed(1)}`);

/* -------------------------------------------------------------- parking slots */

const slots = [];
const MIN_SEP = 12.0; // folded F/A-18 length ~ 17 m; 12 m keeps a safe gap
const ROWS = [-30, -16, 16, 30]; // port angled deck, port inner, starboard inner, starboard
const PER_ROW = 6;
for (const x of ROWS) {
  const valid = [];
  for (let z = -152; z <= 150; z += 6) {
    if (deckFree(x, z, 5.0)) valid.push(z);
  }
  if (valid.length === 0) continue;
  // Spread the row evenly over its clear length instead of packing the bow.
  const picks = [];
  for (let n = 0; n < PER_ROW; n++) {
    const target = valid[0] + ((valid[valid.length - 1] - valid[0]) * n) / Math.max(1, PER_ROW - 1);
    let best = null;
    for (const z of valid) {
      if (picks.some((p) => Math.abs(p - z) < MIN_SEP)) continue;
      if (best === null || Math.abs(z - target) < Math.abs(best - target)) best = z;
    }
    if (best !== null) picks.push(best);
  }
  for (const z of picks.sort((a, b) => b - a)) {
    slots.push({ position: [x, +(deckTop + 0.05).toFixed(2), z] });
  }
}

// Deterministic ids and headings (noses toward the bow), port rows follow the angled deck.
const headingFor = (x) => (x < -10 ? -0.12 : x > 20 ? 0.0 : 0.0);
const deckSlots = slots.map((s, i) => ({
  slotId: `deck_${String(i + 1).padStart(2, '0')}`,
  position: s.position,
  heading: +headingFor(s.position[0]).toFixed(3),
  aircraftType: i % 3 === 0 ? 'f-35' : 'f-18',
  role: s.position[2] > 60 ? 'bow_park' : s.position[2] < -60 ? 'stern_park' : 'midships_park'
}));

if (deckSlots.length < 20) {
  console.error(`REFUSING TO WRITE: only ${deckSlots.length} valid parking slots (need >= 20)`);
  process.exit(1);
}
// Verify: inside the deck mask, clear of structures, and no overlaps.
for (let i = 0; i < deckSlots.length; i++) {
  const s = deckSlots[i];
  if (!deckFree(s.position[0], s.position[2], 4.5)) throw new Error(`slot ${s.slotId} is not on clear deck`);
  for (let j = i + 1; j < deckSlots.length; j++) {
    const d = Math.hypot(s.position[0] - deckSlots[j].position[0], s.position[2] - deckSlots[j].position[2]);
    if (d < MIN_SEP) throw new Error(`slots ${s.slotId}/${deckSlots[j].slotId} overlap (${d.toFixed(1)} m)`);
  }
}

/* ------------------------------------------------------------ collision hull */

// Deck outline polygon (per-row starboard/port edges of the free deck mask):
// parked aircraft sit on the flight deck, which overhangs the waterline hull.
const deckStarboard = [];
const deckPort = [];
for (let j = 0; j < gridH; j += 2) {
  let maxI = -1;
  for (let i = gridW - 1; i >= 0; i--) {
    if (deckMask[j * gridW + i] && !blockedDilated[j * gridW + i]) { maxI = i; break; }
  }
  if (maxI >= 0) deckStarboard.push([+cellX(maxI).toFixed(1), +cellZ(j).toFixed(1)]);
  let minI = -1;
  for (let i = 0; i < gridW; i++) {
    if (deckMask[j * gridW + i] && !blockedDilated[j * gridW + i]) { minI = i; break; }
  }
  if (minI >= 0) deckPort.push([+cellX(minI).toFixed(1), +cellZ(j).toFixed(1)]);
}
const deckOutline = deckStarboard.concat(deckPort.reverse());

// 2D convex outline of the real waterline section (Andrew monotone chain).
const sectionPoints = waterSection
  .filter(([, z]) => z !== undefined)
  .map(([x, z]) => [-(z - centerZ) * scale, (x - centerX) * scale])
  .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
function cross(o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); }
const lower = [];
for (const p of sectionPoints) {
  while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
  lower.push(p);
}
const upper = [];
for (let i = sectionPoints.length - 1; i >= 0; i--) {
  const p = sectionPoints[i];
  while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
  upper.push(p);
}
let outline = lower.slice(0, -1).concat(upper.slice(0, -1));

// Simplify the outline: keep at most 28 points spaced >= 6 m apart.
function simplify(points, minSpacing, maxPoints) {
  const out = [];
  for (const p of points) {
    if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) >= minSpacing) out.push(p);
  }
  if (out.length > maxPoints) {
    const step = out.length / maxPoints;
    const reduced = [];
    for (let i = 0; i < maxPoints; i++) reduced.push(out[Math.floor(i * step)]);
    return reduced;
  }
  return out;
}
outline = simplify(outline, 8, 28).map(([x, z]) => [+x.toFixed(2), +z.toFixed(2)]);

const islandPoints = [];
for (let role of ['hull', 'details']) {
  const g = roles[role];
  for (let i = 0; i < g.positions.length; i += 3) {
    if (g.positions[i + 1] > deckTop + 3) islandPoints.push([g.positions[i], g.positions[i + 2]]);
  }
}
const islandBox = islandPoints.reduce((box, [x, z]) => ({
  minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x),
  minZ: Math.min(box.minZ, z), maxZ: Math.max(box.maxZ, z)
}), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });

// Point-in-polygon (ray cast) used by the runtime grounding check.
const hullData = {
  carrierId: 'uss_nimitz_cvn-68_aircraft_carrier',
  generatedAt: new Date().toISOString(),
  frame: { units: 'meters', up: '+Y', forward: '+Z', origin: 'waterline, mid-length, centreline' },
  draft: +(-bounds.min[1]).toFixed(2),
  deckHeight: +deckTop.toFixed(2),
  length: +size[2].toFixed(2),
  beam: +((wb.maxZ - wb.minZ) * scale).toFixed(2),
  deckWidth: +(size[0]).toFixed(2),
  outline,
  deckOutline,
  island: Object.fromEntries(Object.entries(islandBox).map(([k, v]) => [k, +v.toFixed(2)])),
  samplePoints: 0
};

/* ------------------------------------------------------- deck fighter proxy */

const config = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models.json'), 'utf8'));
const f18Config = config.models?.['f-18'] || {};
const fighter = await loadGltf(F18);
const fScale = f18Config.scale || 1;
const fRot = f18Config.rotation || [0, 0, 0];
const fPivot = f18Config.pivot || [0, 0, 0];
const cosY = Math.cos(fRot[1]), sinY = Math.sin(fRot[1]);
const cosX = Math.cos(fRot[0]), sinX = Math.sin(fRot[0]);
const fighterGroups = [];
for (const part of fighter.parts) {
  const out = new Float32Array(part.positions.length);
  for (let i = 0; i < part.positions.length; i += 3) {
    let x = part.positions[i], y = part.positions[i + 1], z = part.positions[i + 2];
    // pivot is a translation in model units, applied before scale (see modelLoader.createInstance)
    x += fPivot[0]; y += fPivot[1]; z += fPivot[2];
    let y1 = y * cosX - z * sinX;
    let z1 = y * sinX + z * cosX;
    let x1 = x * cosY + z1 * sinY;
    let z2 = -x * sinY + z1 * cosY;
    out[i] = x1 * fScale; out[i + 1] = y1 * fScale; out[i + 2] = z2 * fScale;
  }
  const normals = new Float32Array(part.normals.length);
  for (let i = 0; i < part.normals.length; i += 3) {
    const x = part.normals[i], y = part.normals[i + 1], z = part.normals[i + 2];
    let y1 = y * cosX - z * sinX;
    let z1 = y * sinX + z * cosX;
    let x1 = x * cosY + z1 * sinY;
    let z2 = -x * sinY + z1 * cosY;
    normals[i] = x1; normals[i + 1] = y1; normals[i + 2] = z2;
  }
  fighterGroups.push({ positions: out, normals, indices: part.indices });
}
const fighterMerged = mergeRoles(fighterGroups);

// Some downloaded CAD meshes carry stray vertices at astronomical coordinates;
// trim to a robust percentile box so they cannot collapse the proxy.
function robustBounds(positions, trim = 0.004) {
  const axes = [[], [], []];
  for (let i = 0; i < positions.length; i += 3) {
    axes[0].push(positions[i]); axes[1].push(positions[i + 1]); axes[2].push(positions[i + 2]);
  }
  return axes.map((list) => {
    list.sort((a, b) => a - b);
    return [list[Math.floor(list.length * trim)], list[Math.min(list.length - 1, Math.floor(list.length * (1 - trim)))] ];
  });
}
const robust = robustBounds(fighterMerged.positions);
console.log(`deck fighter source: ${fighter.parts.length} parts, trimmed bbox X ${robust[0].map((v) => +v.toFixed(2))} Y ${robust[1].map((v) => +v.toFixed(2))} Z ${robust[2].map((v) => +v.toFixed(2))}`);

// Keep only triangles fully inside the robust box, then re-centre on wheels.
const kept = { positions: [], normals: [], indices: [] };
const inside = (p, i) =>
  p[i] >= robust[0][0] && p[i] <= robust[0][1] &&
  p[i + 1] >= robust[1][0] && p[i + 1] <= robust[1][1] &&
  p[i + 2] >= robust[2][0] && p[i + 2] <= robust[2][1];
for (let i = 0; i < fighterMerged.indices.length; i += 3) {
  const tri = [fighterMerged.indices[i], fighterMerged.indices[i + 1], fighterMerged.indices[i + 2]];
  if (!tri.every((v) => inside(fighterMerged.positions, v * 3))) continue;
  const base = kept.positions.length / 3;
  for (const v of tri) {
    for (let k = 0; k < 3; k++) {
      kept.positions.push(fighterMerged.positions[v * 3 + k]);
      kept.normals.push(fighterMerged.normals[v * 3 + k]);
    }
  }
  kept.indices.push(base, base + 1, base + 2);
}
const fighterClean = {
  positions: new Float32Array(kept.positions),
  normals: new Float32Array(kept.normals),
  indices: Uint32Array.from(kept.indices)
};
const fighterSize = [0, 1, 2].map((k) => robust[k][1] - robust[k][0]);
const fighterScale = 17.1 / fighterSize[2];
const fb = {
  min: [0, 1, 2].map((k) => robust[k][0]),
  max: [0, 1, 2].map((k) => robust[k][1])
};
for (let i = 0; i < fighterClean.positions.length; i += 3) {
  fighterClean.positions[i] = (fighterClean.positions[i] - (fb.min[0] + fb.max[0]) / 2) * fighterScale;
  fighterClean.positions[i + 1] = (fighterClean.positions[i + 1] - fb.min[1]) * fighterScale;
  fighterClean.positions[i + 2] = (fighterClean.positions[i + 2] - (fb.min[2] + fb.max[2]) / 2) * fighterScale;
}
const fighterProxy = clusterDecimate(fighterClean, 0.18);
console.log(`deck fighter proxy: ${Math.round(fighterClean.indices.length / 3).toLocaleString()} -> ${Math.round(fighterProxy.indices.length / 3).toLocaleString()} triangles, length ${(fighterSize[2] * fighterScale).toFixed(1)} m`);

/* ------------------------------------------------------------------- writers */

function writeGlb(file, lodEntries, materialDefs) {
  const builder = makeBufferBuilder();
  const gltf = {
    asset: { version: '2.0', generator: 'Iron Horizon carrier rebuild pipeline' },
    scene: 0,
    scenes: [{ name: 'uss_nimitz_cvn-68_aircraft_carrier', nodes: [0] }],
    nodes: [{ name: 'uss_nimitz_cvn-68_aircraft_carrier', children: [] }],
    meshes: [],
    materials: materialDefs,
    accessors: [],
    bufferViews: builder.bufferViews,
    buffers: [{ byteLength: 0 }]
  };
  const addAccessor = (data, type, componentType, target) => {
    const accessor = builder.addAccessor(data, type, componentType, target);
    gltf.accessors.push(accessor);
    return gltf.accessors.length - 1;
  };
  const metrics = [];
  for (const entry of lodEntries) {
    const node = { name: entry.name, children: [] };
    const nodeIndex = gltf.nodes.length;
    gltf.nodes.push(node);
    gltf.nodes[0].children.push(nodeIndex);
    let lodTris = 0;
    for (const primitive of entry.primitives) {
      const posAccessor = addAccessor(primitive.positions, 'VEC3', 5126, 34962);
      const nrmAccessor = addAccessor(primitive.normals, 'VEC3', 5126, 34962);
      const idxAccessor = addAccessor(Uint32Array.from(primitive.indices), 'SCALAR', 5125, 34963);
      gltf.meshes.push({
        name: `${entry.name}_${primitive.role}`,
        primitives: [{ attributes: { POSITION: posAccessor, NORMAL: nrmAccessor }, indices: idxAccessor, material: primitive.material, mode: 4 }]
      });
      const meshNode = { name: `${entry.name}_${primitive.role}`, mesh: gltf.meshes.length - 1 };
      const meshNodeIndex = gltf.nodes.length;
      gltf.nodes.push(meshNode);
      node.children.push(meshNodeIndex);
      lodTris += primitive.indices.length / 3;
    }
    metrics.push({ name: entry.name, triangles: Math.round(lodTris) });
  }
  const bin = builder.build();
  gltf.buffers[0].byteLength = bin.length;
  const glb = buildGlb(gltf, bin);
  fs.writeFileSync(file, glb);
  return { bytes: glb.length, metrics };
}

const MATERIALS = [
  // The source mesh mixes winding directions (its 18,611 m2 flight-deck plate
  // is wound face-down), so the carrier must render double-sided or the deck
  // disappears and the hull reads inside-out.
  { name: 'carrier_hull_grey', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.33, 0.35, 0.38, 1], metallicFactor: 0.05, roughnessFactor: 0.62 } },
  { name: 'carrier_deck_dark', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.10, 0.11, 0.12, 1], metallicFactor: 0.0, roughnessFactor: 0.85 } },
  { name: 'carrier_detail_grey', doubleSided: true, pbrMetallicRoughness: { baseColorFactor: [0.55, 0.57, 0.59, 1], metallicFactor: 0.0, roughnessFactor: 0.5 } }
];

// LOD0 stays visually complete but drops triangles that are invisible at range.
// LOD0 keeps the full source triangles: vertex-cluster decimation collapses
// the 6 cm hull/deck plates into a single averaged surface whose opposing
// normals cancel out, which punched holes through the carrier and made it read
// black/inside-out. Decimation is only safe for the distance LODs.
const lod0Parts = [
  { role: 'hull', material: 0, ...roles.hull },
  { role: 'deck', material: 1, ...roles.deck },
  { role: 'details', material: 2, ...roles.details }
];
const lod0All = mergeRoles(lod0Parts.map((p) => ({ positions: p.positions, normals: p.normals, indices: p.indices })));
const lod1 = clusterDecimate(lod0All, 0.6);
const lod2 = clusterDecimate(lod0All, 1.8);

const carrier = writeGlb(OUT_GLB, [
  { name: 'carrier_lod0', primitives: lod0Parts },
  { name: 'carrier_lod1', primitives: [{ role: 'body', material: 0, ...lod1 }] },
  { name: 'carrier_lod2', primitives: [{ role: 'body', material: 0, ...lod2 }] }
], MATERIALS);

const proxy = writeGlb(OUT_FIGHTER, [
  { name: 'carrier_deck_fighter', primitives: [{ role: 'body', material: 0, ...fighterProxy }] }
], [{ name: 'deck_fighter_grey', pbrMetallicRoughness: { baseColorFactor: [0.38, 0.4, 0.43, 1], metallicFactor: 0.05, roughnessFactor: 0.6 } }]);

fs.writeFileSync(HULL_DATA, JSON.stringify(hullData, null, 2));
fs.writeFileSync(SLOTS_DATA, JSON.stringify({
  carrierId: 'uss_nimitz_cvn-68_aircraft_carrier',
  name: 'USS Nimitz CVN-68 flight deck parking layout',
  flightDeckY: +deckTop.toFixed(2),
  deck: {
    minX: +Math.min(...deckSlots.map((s) => s.position[0])).toFixed(1),
    maxX: +Math.max(...deckSlots.map((s) => s.position[0])).toFixed(1),
    minZ: +Math.min(...deckSlots.map((s) => s.position[2])).toFixed(1),
    maxZ: +Math.max(...deckSlots.map((s) => s.position[2])).toFixed(1)
  },
  minSeparation: MIN_SEP,
  model: 'carrier_deck_fighter.glb',
  lods: { near: 240, detail: 80, far: 900 },
  slots: deckSlots
}, null, 2));

const manifest = {
  carrierId: 'uss_nimitz_cvn-68_aircraft_carrier',
  generatedAt: new Date().toISOString(),
  pipeline: 'scripts/rebuild_carrier.mjs',
  source: path.relative(ROOT, SOURCE).replace(/\\/g, '/'),
  sourceSizeMB: +(fs.statSync(SOURCE).size / 1048576).toFixed(2),
  output: path.relative(ROOT, OUT_GLB).replace(/\\/g, '/'),
  outputSizeMB: +(carrier.bytes / 1048576).toFixed(2),
  deckFighterProxy: path.relative(ROOT, OUT_FIGHTER).replace(/\\/g, '/'),
  deckFighterTriangles: Math.round(fighterProxy.indices.length / 3),
  frame: { units: 'meters', up: '+Y', forward: '+Z', origin: 'waterline, mid-length, centreline' },
  scale: 1,
  rotation: [0, 0, 0],
  pivot: [0, 0, 0],
  waterlineOffset: 0,
  realDimensions: {
    length: +size[2].toFixed(2),
    width: +size[0].toFixed(2),
    height: +size[1].toFixed(2),
    draft: +(-bounds.min[1]).toFixed(2),
    waterlineBeam: hullData.beam,
    deckHeight: hullData.deckHeight
  },
  bounds: { min: bounds.min.map((v) => +v.toFixed(2)), max: bounds.max.map((v) => +v.toFixed(2)) },
  meshes: { solid: src.parts.length, linesDropped: src.dropped, mergedRoles: 3 },
  triangles: {
    source: Math.round(sourceTris),
    lod0: Math.round(lod0Parts.reduce((sum, p) => sum + p.indices.length / 3, 0)),
    lod1: Math.round(lod1.indices.length / 3),
    lod2: Math.round(lod2.indices.length / 3),
    byRole: { hull: Math.round(roleTris.hull), deck: Math.round(roleTris.deck), details: Math.round(roleTris.details) },
    lod0ByRole: { hull: Math.round(lod0Parts[0].indices.length / 3), deck: Math.round(lod0Parts[1].indices.length / 3), details: Math.round(lod0Parts[2].indices.length / 3) }
  },
  collision: { hullData: path.relative(ROOT, HULL_DATA).replace(/\\/g, '/'), outlinePoints: outline.length },
  parking: { slots: deckSlots.length, minSeparation: MIN_SEP, file: path.relative(ROOT, SLOTS_DATA).replace(/\\/g, '/') }
};
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));

console.log(`\nwrote ${manifest.output} (${manifest.outputSizeMB} MB)`);
console.log(`LOD0 ${manifest.triangles.lod0.toLocaleString()} tris (hull ${manifest.triangles.lod0ByRole.hull.toLocaleString()}, deck ${manifest.triangles.lod0ByRole.deck.toLocaleString()}, details ${manifest.triangles.lod0ByRole.details.toLocaleString()}), LOD1 ${manifest.triangles.lod1.toLocaleString()}, LOD2 ${manifest.triangles.lod2.toLocaleString()}`);
console.log(`collision outline: ${outline.length} points, draft ${hullData.draft} m, beam ${hullData.beam} m, deck ${hullData.deckHeight} m`);
console.log(`parking: ${deckSlots.length} slots, min separation ${MIN_SEP} m, file ${manifest.parking.file}`);
console.log(`deck fighter proxy: ${manifest.deckFighterTriangles} tris`);

/* --------------------------------------------------------------- audit views */

function renderView(name, width, height, axes, projectPoint, cell = 1) {
  const raster = createRaster(width, height);
  const pad = 22;
  const all = mergeRoles([roles.hull, roles.deck, roles.details]);
  const proj = [];
  for (let i = 0; i < all.positions.length; i += 3) {
    proj.push(projectPoint(all.positions[i], all.positions[i + 1], all.positions[i + 2], width, height, pad));
  }
  const tris = all.indices;
  for (let i = 0; i < tris.length; i += 3) {
    raster.triangle(proj[tris[i]], proj[tris[i + 1]], proj[tris[i + 2]], 0, 0.75, 0.7);
  }
  const water = projectPoint(0, 0, 0, width, height, pad);
  raster.line(14, water[1], width - 14, water[1]);
  if (name === 'top') {
    for (const s of deckSlots) {
      const p = projectPoint(s.position[0], s.position[1], s.position[2], width, height, pad);
      raster.line(p[0] - 4, p[1], p[0] + 4, p[1], 255, 220, 60);
      raster.line(p[0], p[1] - 4, p[0], p[1] + 4, 255, 220, 60);
    }
  }
  fs.writeFileSync(path.join(VIEW_DIR, `${name}.png`), raster.toPng());
  console.log(`wrote evidence/carrier_pipeline_views/${name}.png`);
}

const fits = (points, w, h, pad, xRange, yRange) => {
  const k = Math.min((w - pad * 2) / (xRange[1] - xRange[0]), (h - pad * 2) / (yRange[1] - yRange[0]));
  return { k, cx: (xRange[0] + xRange[1]) / 2, cy: (yRange[0] + yRange[1]) / 2, w, h, pad };
};

const sideFit = fits(null, 1400, 460, 24, [bounds.min[2], bounds.max[2]], [bounds.min[1], bounds.max[1]]);
renderView('side_waterline', 1400, 460, 'side', (x, y, z, w, h, pad) => {
  const { k, cx, cy } = sideFit;
  return [w / 2 + (z - cx) * k, h / 2 - (y - cy) * k, 0];
});
const topFit = fits(null, 1400, 560, 24, [bounds.min[0], bounds.max[0]], [bounds.min[2], bounds.max[2]]);
renderView('top', 1400, 560, 'top', (x, y, z, w, h, pad) => {
  const { k, cx, cy } = topFit;
  return [w / 2 + (x - cx) * k, h / 2 - (z - cy) * k, -y];
});
const frontFit = fits(null, 720, 560, 24, [bounds.min[0], bounds.max[0]], [bounds.min[1], bounds.max[1]]);
renderView('front_stern_on', 720, 560, 'front', (x, y, z, w, h, pad) => {
  const { k, cx, cy } = frontFit;
  return [w / 2 - (x - cx) * k, h / 2 - (y - cy) * k, z];
});

console.log('\nrebuild complete.');
