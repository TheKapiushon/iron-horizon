/**
 * Iron Horizon - Carrier GLB auditor (no dependencies, no browser).
 *
 * Usage:
 *   node scripts/audit_carrier_glb.mjs                 # audits both original + runtime
 *   node scripts/audit_carrier_glb.mjs <path.glb> ...   # audits the given files
 *   node scripts/audit_carrier_glb.mjs --json           # machine readable
 *
 * It parses the GLB JSON chunk directly, so it reports what the file actually
 * contains (primitive modes, accessor counts, node transforms, images, buffer
 * views), not what a loader happens to build.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const DEFAULTS = [
  'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier_original.glb',
  'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb'
];

const MAD = {
  carrierId: 'uss_nimitz_cvn-68_aircraft_carrier',
  runtimePath: 'public/models/runtime/USA/USA-Navy/Aircraft Carrier/uss_nimitz_cvn-68_aircraft_carrier.glb'
};

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const files = args.filter((a) => !a.startsWith('--'));

function readGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('utf8', 0, 4) !== 'glTF') throw new Error('not a GLB (bad magic)');
  const version = buf.readUInt32LE(4);
  const total = buf.readUInt32LE(8);
  let offset = 12;
  let json = null;
  let bin = null;
  while (offset < buf.length) {
    const len = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (type === 0x4e4f534a) json = JSON.parse(buf.toString('utf8', start, start + len));
    else if (type === 0x004e4942) bin = buf.subarray(start, start + len);
    offset = start + len;
  }
  if (!json) throw new Error('GLB has no JSON chunk');
  return { buf, version, declaredLength: total, json, bin };
}

const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function mul(a, b) {
  // column-major 4x4 multiply: r = a * b
  const r = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + row] * b[c * 4 + k];
      r[c * 4 + row] = s;
    }
  }
  return r;
}

function fromTRS(node) {
  if (node.matrix) return node.matrix.slice();
  const t = node.translation || [0, 0, 0];
  const q = node.rotation || [0, 0, 0, 1];
  const s = node.scale || [1, 1, 1];
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return [
    (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
    (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
    (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
    t[0], t[1], t[2], 1
  ];
}

function transformPoint(m, p) {
  const [x, y, z] = p;
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

function bboxCorners(min, max) {
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push([i & 1 ? max[0] : min[0], i & 2 ? max[1] : min[1], i & 4 ? max[2] : min[2]]);
  }
  return out;
}

function emptyBox() {
  return { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
}

function addPoint(box, p) {
  for (let i = 0; i < 3; i++) {
    if (p[i] < box.min[i]) box.min[i] = p[i];
    if (p[i] > box.max[i]) box.max[i] = p[i];
  }
}

function fin(box) {
  if (!isFinite(box.min[0])) return null;
  return {
    min: box.min.map((v) => +v.toFixed(3)),
    max: box.max.map((v) => +v.toFixed(3)),
    size: box.max.map((v, i) => +(v - box.min[i]).toFixed(3))
  };
}

const MODE = { 0: 'POINTS', 1: 'LINES', 2: 'LINE_LOOP', 3: 'LINE_STRIP', 4: 'TRIANGLES', 5: 'TRIANGLE_STRIP', 6: 'TRIANGLE_FAN' };

function audit(file) {
  const abs = path.isAbsolute(file) ? file : path.join(ROOT, file);
  const rel = path.relative(ROOT, abs).replace(/\\/g, '/');
  const { buf, version, declaredLength, json, bin } = readGlb(abs);
  const g = json;

  const accessors = g.accessors || [];
  const meshes = g.meshes || [];
  const nodes = g.nodes || [];
  const materials = g.materials || [];
  const images = g.images || [];
  const textures = g.textures || [];
  const bufferViews = g.bufferViews || [];
  const scenes = g.scenes || [];
  const scene = scenes[g.scene || 0] || scenes[0] || { nodes: [] };

  // --- hierarchy walk: world matrices per node instance ---
  const world = new Map();
  const instances = []; // one entry per node instance (a mesh may be instanced N times)
  const stack = (scene.nodes || []).map((i) => ({ index: i, matrix: IDENT, depth: 0, parent: null }));
  const seenDepth = new Map();
  let maxDepth = 0;
  while (stack.length) {
    const cur = stack.pop();
    const node = nodes[cur.index];
    if (!node) continue;
    const local = fromTRS(node);
    const m = mul(cur.matrix, local);
    maxDepth = Math.max(maxDepth, cur.depth);
    const inst = { index: cur.index, name: node.name || `node_${cur.index}`, matrix: m, depth: cur.depth, mesh: node.mesh, hasChildren: !!(node.children && node.children.length) };
    instances.push(inst);
    if (node.mesh !== undefined) {
      if (!world.has(node.mesh)) world.set(node.mesh, []);
      world.get(node.mesh).push({ node: inst.name, matrix: m });
    }
    seenDepth.set(cur.index, Math.max(seenDepth.get(cur.index) || 0, cur.depth));
    for (const c of node.children || []) {
      stack.push({ index: c, matrix: m, depth: cur.depth + 1, parent: cur.index });
    }
  }

  // --- primitives ---
  let triangles = 0;
  let lineSegments = 0;
  let pointCount = 0;
  let primitives = 0;
  const modes = {};
  const degeneratePrims = [];
  const meshReport = [];
  const rawBox = emptyBox();
  const scaledBox = emptyBox();
  const MAD_SCALE = 0.024958;
  const MAD_ROT_Y = -Math.PI / 2;
  const rotY = (p) => {
    const c = Math.cos(MAD_ROT_Y), s = Math.sin(MAD_ROT_Y);
    return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
  };

  meshes.forEach((mesh, mi) => {
    const entry = {
      index: mi,
      name: mesh.name || `mesh_${mi}`,
      primitives: (mesh.primitives || []).length,
      triangles: 0,
      lines: 0,
      modes: [],
      materials: [],
      nodeInstances: (world.get(mi) || []).length,
      attributes: new Set()
    };
    (mesh.primitives || []).forEach((prim, pi) => {
      primitives++;
      const mode = prim.mode === undefined ? 4 : prim.mode;
      modes[MODE[mode] || mode] = (modes[MODE[mode] || mode] || 0) + 1;
      entry.modes.push(MODE[mode] || mode);
      const acc = accessors[prim.indices !== undefined ? prim.indices : prim.attributes?.POSITION];
      const count = acc ? acc.count : 0;
      let tris = 0, lines = 0, pts = 0;
      if (mode === 4) tris = Math.floor(count / 3);
      else if (mode === 1) lines = Math.floor(count / 2);
      else if (mode === 0) pts = count;
      if (mode === 4 && !prim.indices) tris = Math.floor(count / 3); // non-indexed triangles
      triangles += tris;
      lineSegments += lines;
      pointCount += pts;
      entry.triangles += tris;
      entry.lines += lines;
      if (prim.material !== undefined) entry.materials.push(materials[prim.material]?.name || `mat_${prim.material}`);
      for (const k of Object.keys(prim.attributes || {})) entry.attributes.add(k);
      if (mode === 4 && tris === 0) degeneratePrims.push(`${entry.name}#${pi}`);
      // bbox from POSITION accessor min/max (all instances)
      const posAcc = accessors[prim.attributes?.POSITION];
      if (posAcc && posAcc.min && posAcc.max) {
        for (const inst of world.get(mi) || []) {
          for (const corner of bboxCorners(posAcc.min, posAcc.max)) {
            const p = transformPoint(inst.matrix, corner);
            addPoint(rawBox, p);
            const sp = rotY(p).map((v) => v * MAD_SCALE);
            addPoint(scaledBox, sp);
          }
        }
      }
    });
    entry.attributes = [...entry.attributes].join(',');
    meshReport.push(entry);
  });

  // --- materials ---
  const matNames = materials.map((m) => m.name || 'unnamed');
  const matUse = new Array(materials.length).fill(0);
  meshes.forEach((mesh) => (mesh.primitives || []).forEach((p) => {
    if (p.material !== undefined) matUse[p.material]++;
  }));
  const unusedMaterials = matNames.filter((_, i) => matUse[i] === 0);

  // --- images / textures ---
  let texBytes = 0;
  const imageReport = images.map((img, i) => {
    const bv = img.bufferView !== undefined ? bufferViews[img.bufferView] : null;
    const bytes = bv ? bv.byteLength : 0;
    texBytes += bytes;
    return { index: i, name: img.name || `image_${i}`, mimeType: img.mimeType || '(uri)', bytes, bufferView: img.bufferView };
  });
  const largestImage = imageReport.slice().sort((a, b) => b.bytes - a.bytes)[0] || null;
  const ktx2 = imageReport.filter((i) => /ktx2|basis/i.test(i.mimeType)).length;
  const webp = imageReport.filter((i) => /webp/i.test(i.mimeType)).length;

  const finRaw = fin(rawBox);
  const finScaled = fin(scaledBox);
  const scaledSize = finScaled ? finScaled.size : [0, 0, 0];
  const longest = ['X (width)', 'Y (height)', 'Z (length)'][scaledSize.indexOf(Math.max(...scaledSize))];

  // hull bottom = min Y of the scaled box; MAD waterline is set by waterlineOffset
  return {
    file: rel,
    bytes: buf.length,
    glbVersion: version,
    declaredLength,
    lengthMatches: declaredLength === buf.length,
    generator: g.asset?.generator || '(none)',
    extensionsUsed: g.extensionsUsed || [],
    resourceCounts: {
      scenes: scenes.length,
      nodes: nodes.length,
      nodeInstances: instances.length,
      maxDepth,
      meshes: meshes.length,
      primitives,
      materials: materials.length,
      textures: textures.length,
      images: images.length,
      accessors: accessors.length,
      bufferViews: bufferViews.length
    },
    geometry: { triangles, lineSegments, pointCount, modes, degeneratePrims: degeneratePrims.slice(0, 20), degenerateCount: degeneratePrims.length },
    bbox: {
      modelUnits: finRaw,
      scaledMeters: finScaled,
      longestAxis: longest
    },
    textures: {
      count: textures.length,
      images: imageReport.length,
      bytes: texBytes,
      largest: largestImage,
      ktx2,
      webp
    },
    duplicates: meshReport.filter((m) => m.nodeInstances > 1).map((m) => ({ name: m.name, instances: m.nodeInstances, triangles: m.triangles })),
    emptyMeshes: meshReport.filter((m) => m.triangles === 0 && m.lines === 0),
    topMeshes: meshReport.slice().sort((a, b) => b.triangles - a.triangles).slice(0, 12).map((m) => ({ name: m.name, tris: m.triangles, lines: m.lines, modes: [...new Set(m.modes)], materials: m.materials, instances: m.nodeInstances })),
    lineMeshes: meshReport.filter((m) => m.lines > 0).slice(0, 20).map((m) => ({ name: m.name, lines: m.lines, tris: m.triangles })),
    materialsUnused: unusedMaterials,
    binBytes: bin ? bin.length : 0
  };
}

function print(r) {
  const { file } = r;
  console.log(`\n=== ${file} ===`);
  console.log(`size ${(r.bytes / 1048576).toFixed(2)} MB  glb v${r.glbVersion}  declared=${r.declaredLength} ${r.lengthMatches ? '(ok)' : '(MISMATCH)'}  generator="${r.generator}"`);
  console.log(`extensions: ${r.extensionsUsed.length ? r.extensionsUsed.join(', ') : '(none)'}`);
  const c = r.resourceCounts;
  console.log(`nodes ${c.nodes} (${c.nodeInstances} instances, depth ${c.maxDepth})  meshes ${c.meshes}  primitives ${c.primitives}  materials ${c.materials}  textures ${c.textures}  images ${c.images}`);
  console.log(`triangles ${r.geometry.triangles.toLocaleString()}   line segments ${r.geometry.lineSegments.toLocaleString()}   points ${r.geometry.pointCount.toLocaleString()}   modes ${JSON.stringify(r.geometry.modes)}`);
  console.log(`degenerate triangle primitives: ${r.geometry.degenerateCount}${r.geometry.degeneratePrims.length ? ' -> ' + r.geometry.degeneratePrims.slice(0, 8).join(', ') : ''}`);
  const b = r.bbox;
  if (b.modelUnits) {
    console.log(`bbox model units: min ${JSON.stringify(b.modelUnits.min)} max ${JSON.stringify(b.modelUnits.max)} size ${JSON.stringify(b.modelUnits.size)}`);
    console.log(`bbox @ MAD scale ${JSON.stringify(b.scaledMeters.size)} m  longest axis ${b.longestAxis}  hull bottom Y ${b.scaledMeters.min[1]} m`);
  }
  console.log(`textures: ${r.textures.images} images, ${(r.textures.bytes / 1048576).toFixed(2)} MB, ktx2 ${r.textures.ktx2}, webp ${r.textures.webp}, largest ${r.textures.largest ? `${r.textures.largest.name} ${(r.textures.largest.bytes / 1024).toFixed(0)} KB ${r.textures.largest.mimeType}` : '-'}`);
  if (r.duplicates.length) {
    console.log(`duplicate mesh instances: ${r.duplicates.length}`);
    r.duplicates.slice(0, 8).forEach((d) => console.log(`  - ${d.name} x${d.instances} (${d.triangles} tris)`));
  } else {
    console.log('duplicate mesh instances: none');
  }
  if (r.emptyMeshes.length) console.log(`empty meshes: ${r.emptyMeshes.map((m) => m.name).join(', ')}`);
  if (r.lineMeshes.length) {
    console.log(`line geometry meshes: ${r.lineMeshes.length}`);
    r.lineMeshes.forEach((m) => console.log(`  - ${m.name}: ${m.lines} line segments, ${m.tris} tris`));
  }
  if (r.materialsUnused.length) console.log(`unused materials: ${r.materialsUnused.length} -> ${r.materialsUnused.slice(0, 10).join(', ')}`);
  console.log('top meshes:');
  r.topMeshes.forEach((m) => console.log(`  ${m.tris.toLocaleString().padStart(9)} tris  ${m.lines ? String(m.lines) + ' lines ' : ''}${m.instances > 1 ? 'x' + m.instances + ' ' : ''}${m.name}  [${[...new Set(m.materials)].join(', ')}]`));
}

const targets = files.length ? files : DEFAULTS;
const results = [];
for (const f of targets) {
  try {
    results.push(audit(f));
  } catch (e) {
    results.push({ file: f, error: e.message });
  }
}

if (asJson) {
  console.log(JSON.stringify({ carrierId: MAD.carrierId, generatedAt: new Date().toISOString(), assets: results }, null, 2));
} else {
  console.log('Iron Horizon - carrier GLB audit');
  results.forEach((r) => (r.error ? console.log(`\n=== ${r.file} ===\nERROR: ${r.error}`) : print(r)));
}
