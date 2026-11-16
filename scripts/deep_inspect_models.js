import fs from 'fs';
import path from 'path';

const MODELS_ROOT = 'D:/IronHorizon/assets/models';

function multiplyMatrix(out, a, b) {
  const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3];
  const a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7];
  const a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11];
  const a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];

  let b0 = b[0], b1 = b[1], b2 = b[2], b3 = b[3];
  out[0] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[1] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[2] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[3] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[4]; b1 = b[5]; b2 = b[6]; b3 = b[7];
  out[4] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[5] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[6] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[7] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[8]; b1 = b[9]; b2 = b[10]; b3 = b[11];
  out[8] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[9] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[10] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[11] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;

  b0 = b[12]; b1 = b[13]; b2 = b[14]; b3 = b[15];
  out[12] = b0 * a00 + b1 * a10 + b2 * a20 + b3 * a30;
  out[13] = b0 * a01 + b1 * a11 + b2 * a21 + b3 * a31;
  out[14] = b0 * a02 + b1 * a12 + b2 * a22 + b3 * a32;
  out[15] = b0 * a03 + b1 * a13 + b2 * a23 + b3 * a33;
  return out;
}

function getNodeMatrix(node) {
  if (node.matrix) return [...node.matrix];
  const m = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
  const t = node.translation || [0,0,0];
  const r = node.rotation || [0,0,0,1]; // x, y, z, w
  const s = node.scale || [1,1,1];

  const x = r[0], y = r[1], z = r[2], w = r[3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;

  const sx = s[0], sy = s[1], sz = s[2];

  m[0] = (1 - (yy + zz)) * sx;
  m[1] = (xy + wz) * sx;
  m[2] = (xz - wy) * sx;
  m[3] = 0;

  m[4] = (xy - wz) * sy;
  m[5] = (1 - (xx + zz)) * sy;
  m[6] = (yz + wx) * sy;
  m[7] = 0;

  m[8] = (xz + wy) * sz;
  m[9] = (yz - wx) * sz;
  m[10] = (1 - (xx + yy)) * sz;
  m[11] = 0;

  m[12] = t[0];
  m[13] = t[1];
  m[14] = t[2];
  m[15] = 1;

  return m;
}

function transformPoint(p, m) {
  const x = p[0], y = p[1], z = p[2];
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14]
  ];
}

function analyzeModel(filePath) {
  const buf = fs.readFileSync(filePath);
  const fileSize = buf.length;
  
  let offset = 12;
  let json = null;
  let binBuffer = null;

  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkType === 0x4E4F534A) {
      json = JSON.parse(buf.toString('utf8', offset, offset + chunkLength));
    } else if (chunkType === 0x004E4942) {
      binBuffer = buf.subarray(offset, offset + chunkLength);
    }
    offset += chunkLength;
  }

  const accessors = json.accessors || [];
  const meshes = json.meshes || [];
  const nodes = json.nodes || [];
  const materials = json.materials || [];
  const textures = json.textures || [];
  const images = json.images || [];

  // Polygons & Vertices
  let totalTriangles = 0;
  let totalVertices = 0;

  for (const mesh of meshes) {
    for (const prim of (mesh.primitives || [])) {
      if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (posAcc) totalVertices += (posAcc.count || 0);
      }
      if (prim.indices !== undefined) {
        const indAcc = accessors[prim.indices];
        if (indAcc) {
          const mode = prim.mode !== undefined ? prim.mode : 4;
          if (mode === 4) totalTriangles += Math.floor(indAcc.count / 3);
          else if (mode === 5 || mode === 6) totalTriangles += Math.max(0, indAcc.count - 2);
        }
      } else if (prim.attributes && prim.attributes.POSITION !== undefined) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (posAcc) totalTriangles += Math.floor(posAcc.count / 3);
      }
    }
  }

  // Broken or missing textures check
  const brokenTextures = [];
  const embeddedImages = [];
  images.forEach((img, i) => {
    if (img.bufferView !== undefined) {
      embeddedImages.push(`embedded_${i}_${img.mimeType || 'unknown'}`);
    } else if (img.uri) {
      if (img.uri.startsWith('data:')) {
        embeddedImages.push(`data_uri_${i}`);
      } else {
        const absPath = path.resolve(path.dirname(filePath), img.uri);
        if (!fs.existsSync(absPath)) {
          brokenTextures.push(img.uri);
        } else {
          embeddedImages.push(`external_found_${img.uri}`);
        }
      }
    }
  });

  // Build node transform hierarchy
  const parentMap = new Map();
  nodes.forEach((n, idx) => {
    if (n.children) {
      n.children.forEach(c => parentMap.set(c, idx));
    }
  });

  const worldMatrices = new Array(nodes.length);
  function computeWorldMatrix(nodeIdx) {
    if (worldMatrices[nodeIdx]) return worldMatrices[nodeIdx];
    const local = getNodeMatrix(nodes[nodeIdx]);
    if (parentMap.has(nodeIdx)) {
      const parentM = computeWorldMatrix(parentMap.get(nodeIdx));
      const res = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
      multiplyMatrix(res, parentM, local);
      worldMatrices[nodeIdx] = res;
    } else {
      worldMatrices[nodeIdx] = local;
    }
    return worldMatrices[nodeIdx];
  }

  for (let i = 0; i < nodes.length; i++) {
    computeWorldMatrix(i);
  }

  // Compute transformed bounding box
  let worldMin = [Infinity, Infinity, Infinity];
  let worldMax = [-Infinity, -Infinity, -Infinity];
  let hasGeometry = false;

  nodes.forEach((node, nodeIdx) => {
    if (node.mesh !== undefined && meshes[node.mesh]) {
      const mesh = meshes[node.mesh];
      const wm = worldMatrices[nodeIdx] || [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
      for (const prim of (mesh.primitives || [])) {
        if (prim.attributes && prim.attributes.POSITION !== undefined) {
          const posAcc = accessors[prim.attributes.POSITION];
          if (posAcc && posAcc.min && posAcc.max) {
            hasGeometry = true;
            // Test all 8 corners of the primitive bounding box
            const min = posAcc.min;
            const max = posAcc.max;
            const corners = [
              [min[0], min[1], min[2]],
              [max[0], min[1], min[2]],
              [min[0], max[1], min[2]],
              [max[0], max[1], min[2]],
              [min[0], min[1], max[2]],
              [max[0], min[1], max[2]],
              [min[0], max[1], max[2]],
              [max[0], max[1], max[2]]
            ];
            for (const c of corners) {
              const tc = transformPoint(c, wm);
              for (let a = 0; a < 3; a++) {
                if (tc[a] < worldMin[a]) worldMin[a] = tc[a];
                if (tc[a] > worldMax[a]) worldMax[a] = tc[a];
              }
            }
          }
        }
      }
    }
  });

  if (!hasGeometry) {
    worldMin = [0,0,0];
    worldMax = [0,0,0];
  }

  const dimX = worldMax[0] - worldMin[0];
  const dimY = worldMax[1] - worldMin[1];
  const dimZ = worldMax[2] - worldMin[2];

  // Determine primary axes based on dimensions
  // Typically:
  // For vehicles, the longest horizontal axis is length, second is width, vertical is height.
  // In glTF convention: +Y is Up, +Z is Forward or -Z is Forward, +X is Right.
  // Let's check which axis is vertical (height) and which is longitudinal (length).
  const dims = [
    { axis: 'X', val: dimX },
    { axis: 'Y', val: dimY },
    { axis: 'Z', val: dimZ }
  ].sort((a,b) => b.val - a.val);

  // Analyze node names
  const nodeNames = nodes.map(n => n.name || '').filter(Boolean);
  const meshNames = meshes.map(m => m.name || '').filter(Boolean);

  // Group separable parts with their specific node names
  const separable = {
    landingGear: [],
    bayDoors: [],
    turret: [],
    gunBarrel: [],
    radar: [],
    rotorPropeller: [],
    missilesCanisters: [],
    pylons: [],
    flapsAilerons: [],
    wheelsTracks: [],
    cockpitCanopy: []
  };

  const gearRe = /(gear|wheel|tire|strut|chassis|atterrisseur|train|roue)/i;
  const bayRe = /(bay|door|trap|porte|soute|trappe)/i;
  const turretRe = /(turret|tourelle|tower|turr|bashnya)/i;
  const barrelRe = /(barrel|gun|cannon|canon|tube|muzzle|stvol|pushka)/i;
  const radarRe = /(radar|dish|antenna|ant|dome|radome|locat)/i;
  const rotorRe = /(rotor|prop|propeller|blade|helice|vint)/i;
  const missileRe = /(missile|rocket|canister|launcher|pod|torpedo|raket|pu)/i;
  const pylonRe = /(pylon|rail|rack|support|podveska)/i;
  const flapRe = /(flap|aileron|rudder|elevator|slat|spoiler|elevon|gouverne|winglet|stabiliz|keel)/i;
  const wheelTrackRe = /(track|chenille|sprocket|roller|idler|koles|gusen)/i;
  const cockpitRe = /(canopy|cockpit|glass|verriere|fonar)/i;

  nodeNames.forEach(name => {
    if (gearRe.test(name)) separable.landingGear.push(name);
    if (bayRe.test(name)) separable.bayDoors.push(name);
    if (turretRe.test(name)) separable.turret.push(name);
    if (barrelRe.test(name)) separable.gunBarrel.push(name);
    if (radarRe.test(name)) separable.radar.push(name);
    if (rotorRe.test(name)) separable.rotorPropeller.push(name);
    if (missileRe.test(name)) separable.missilesCanisters.push(name);
    if (pylonRe.test(name)) separable.pylons.push(name);
    if (flapRe.test(name)) separable.flapsAilerons.push(name);
    if (wheelTrackRe.test(name)) separable.wheelsTracks.push(name);
    if (cockpitRe.test(name)) separable.cockpitCanopy.push(name);
  });

  const totalSeparableNodes = Object.values(separable).reduce((acc, arr) => acc + arr.length, 0);
  const isFused = nodes.length <= 3 || (meshes.length === 1 && totalSeparableNodes === 0);

  return {
    fileSize,
    totalTriangles,
    totalVertices,
    materialCount: materials.length,
    materials: materials.map(m => m.name || 'unnamed'),
    textureCount: textures.length,
    imageCount: images.length,
    brokenTextures,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    dimX: Number(dimX.toFixed(4)),
    dimY: Number(dimY.toFixed(4)),
    dimZ: Number(dimZ.toFixed(4)),
    worldMin: worldMin.map(v => Number(v.toFixed(4))),
    worldMax: worldMax.map(v => Number(v.toFixed(4))),
    nodeNames,
    separable,
    isFused
  };
}

function scanDir(dir) {
  const results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...scanDir(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.glb')) {
      results.push(fullPath);
    }
  }
  return results;
}

const files = scanDir(MODELS_ROOT);
const detailed = [];

for (const f of files) {
  const relPath = path.relative(MODELS_ROOT, f).replace(/\\/g, '/');
  const segs = relPath.split('/');
  const country = segs[0];
  const forceRaw = segs[1] || '';
  let force = 'Unknown';
  let category = 'Unknown';

  if (forceRaw.includes('AntiAir')) {
    force = 'Air Defense';
    category = 'SAM / Anti-Air';
  } else if (forceRaw.includes('Bomber')) {
    force = 'Air';
    category = 'Strategic Bomber';
  } else if (forceRaw.includes('Fighter')) {
    force = 'Air';
    category = segs[2] ? `Fighter (${segs[2]})` : 'Fighter';
  } else if (forceRaw.includes('Navy')) {
    force = 'Sea';
    category = segs[2] ? `Navy (${segs[2]})` : 'Navy';
  } else if (forceRaw.includes('Tank')) {
    force = 'Land';
    category = 'Tank';
  }

  const res = analyzeModel(f);
  detailed.push({
    relPath,
    fileName: path.basename(f),
    country,
    force,
    category,
    ...res
  });
}

fs.writeFileSync('scripts/detailed_model_audit.json', JSON.stringify(detailed, null, 2));
console.log(`Analyzed ${detailed.length} models. Written to scripts/detailed_model_audit.json`);
