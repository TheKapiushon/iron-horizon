const fs = require('fs');
const path = require('path');
const THREE = require('three');

const MAP_CONFIGS = [
  {
    id: 'desert_outpost',
    name: 'Sinai Gulf (Desert Map)',
    rawFile: 'new_map.glb',
    scale: 100.0,
    offset: { x: 267.0, y: 0.0, z: -182.0 },
    bounds: { minX: -3200, maxX: 3200, minZ: -3200, maxZ: 3200 },
    seaLevel: 0.0,
    gridRes: 256
  },
  {
    id: 'fortress_island',
    name: 'Fortress Island',
    rawFile: 'fortress_island.glb',
    scale: 0.55,
    offset: { x: -2584.2, y: 0.0, z: 2758.3 },
    bounds: { minX: -3500, maxX: 3500, minZ: -3500, maxZ: 3500 },
    seaLevel: 0.0,
    gridRes: 256
  },
  {
    id: 'golden_city',
    name: 'Golden City Waterfront',
    rawFile: 'gm_goldencity_map_3_-_32.glb',
    scale: 5.0,
    offset: { x: 0.0, y: -15.0, z: 15.0 },
    bounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 },
    seaLevel: 0.0,
    gridRes: 128
  },
  {
    id: 'industrial_airbase',
    name: 'Industrial Airbase',
    rawFile: 'chicken_shoot_gun_-_industrial_map.glb',
    scale: 12.0,
    offset: { x: 0.0, y: 10.0, z: 0.0 },
    bounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 },
    seaLevel: -25.0,
    gridRes: 128
  },
  {
    id: 'sector_78',
    name: 'Sector 78 Outpost',
    rawFile: 'map_78.glb',
    scale: 4.5,
    offset: { x: 6.3, y: -10.0, z: 335.5 },
    bounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 },
    seaLevel: -30.0,
    gridRes: 128
  },
  {
    id: 'sea_cave',
    name: 'Umanose Sea Arches',
    rawFile: 'umanosehorseback_sea_cave.glb',
    scale: 38.0,
    offset: { x: 1123.3, y: 0.0, z: 852.0 },
    bounds: { minX: -3000, maxX: 3000, minZ: -3000, maxZ: 3000 },
    seaLevel: 0.0,
    gridRes: 128
  }
];

function buildHeightGridForMap(cfg) {
  const filePath = path.join('D:/IronHorizon/assets/maps', cfg.rawFile);
  console.log(`\n========================================`);
  console.log(`Processing ${cfg.name} (${cfg.rawFile})...`);
  const t0 = Date.now();

  const buf = fs.readFileSync(filePath);
  const jsonChunkLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonChunkLen));
  const binDataOffset = 20 + jsonChunkLen + 8;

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

  // Compute node hierarchy transforms
  const nodeMatrices = new Array(gltf.nodes.length);
  for (let i = 0; i < gltf.nodes.length; i++) nodeMatrices[i] = new THREE.Matrix4();

  function computeNodeMatrix(nodeIdx, parentMatrix) {
    const node = gltf.nodes[nodeIdx];
    const m = new THREE.Matrix4();
    if (node.matrix) {
      m.fromArray(node.matrix);
    } else {
      const pos = node.translation ? new THREE.Vector3(...node.translation) : new THREE.Vector3();
      const rot = node.rotation ? new THREE.Quaternion(...node.rotation) : new THREE.Quaternion();
      const scl = node.scale ? new THREE.Vector3(...node.scale) : new THREE.Vector3(1, 1, 1);
      m.compose(pos, rot, scl);
    }
    const worldM = parentMatrix.clone().multiply(m);
    nodeMatrices[nodeIdx] = worldM;
    if (node.children) {
      for (const childIdx of node.children) computeNodeMatrix(childIdx, worldM);
    }
  }

  const defaultScene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
  const rootNodes = defaultScene ? defaultScene.nodes : [0];
  const identity = new THREE.Matrix4();
  for (const rootIdx of rootNodes) computeNodeMatrix(rootIdx, identity);

  // Extract triangles in world coordinates
  const triangles = [];
  const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();

  // For massive models (like 1.3M triangles in sea cave), subsample or filter to avoid memory bloat
  const stepTri = (gltf.meshes.length > 100 || gltf.accessors.length > 500) ? 1 : 1;

  for (let nIdx = 0; nIdx < gltf.nodes.length; nIdx++) {
    const node = gltf.nodes[nIdx];
    if (node.mesh === undefined) continue;
    const mesh = gltf.meshes[node.mesh];
    const worldM = nodeMatrices[nIdx];

    for (const prim of mesh.primitives) {
      const pos = getBufferData(prim.attributes.POSITION);
      if (!pos) continue;

      if (prim.indices !== undefined) {
        const idx = getBufferData(prim.indices);
        for (let i = 0; i < idx.length; i += 3 * stepTri) {
          const i0 = idx[i] * 3, i1 = idx[i + 1] * 3, i2 = idx[i + 2] * 3;
          p0.set(pos[i0], pos[i0 + 1], pos[i0 + 2]).applyMatrix4(worldM);
          p1.set(pos[i1], pos[i1 + 1], pos[i1 + 2]).applyMatrix4(worldM);
          p2.set(pos[i2], pos[i2 + 1], pos[i2 + 2]).applyMatrix4(worldM);

          // Apply map scale and origin offset
          const x0 = p0.x * cfg.scale + cfg.offset.x;
          const y0 = p0.y * cfg.scale + cfg.offset.y;
          const z0 = p0.z * cfg.scale + cfg.offset.z;

          const x1 = p1.x * cfg.scale + cfg.offset.x;
          const y1 = p1.y * cfg.scale + cfg.offset.y;
          const z1 = p1.z * cfg.scale + cfg.offset.z;

          const x2 = p2.x * cfg.scale + cfg.offset.x;
          const y2 = p2.y * cfg.scale + cfg.offset.y;
          const z2 = p2.z * cfg.scale + cfg.offset.z;

          const minX = Math.min(x0, x1, x2), maxX = Math.max(x0, x1, x2);
          const minZ = Math.min(z0, z1, z2), maxZ = Math.max(z0, z1, z2);

          triangles.push({
            p0: { x: x0, y: y0, z: z0 },
            p1: { x: x1, y: y1, z: z1 },
            p2: { x: x2, y: y2, z: z2 },
            minX, maxX, minZ, maxZ
          });
        }
      }
    }
  }

  console.log(`Extracted ${triangles.length} triangles in ${(Date.now() - t0)}ms`);

  // 2D Spatial Binning
  const BIN_SIZE = 80.0;
  const MAP_MIN_X = cfg.bounds.minX, MAP_MAX_X = cfg.bounds.maxX;
  const MAP_MIN_Z = cfg.bounds.minZ, MAP_MAX_Z = cfg.bounds.maxZ;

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

  const GRID_RES = cfg.gridRes;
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
        // Smooth seabed slope or ground floor outside mesh boundary
        if (cfg.seaLevel >= 0.0) {
          const dist = Math.hypot(x, z);
          const seabed = -18.0 - Math.min(30.0, Math.max(0.0, (dist - 2800) * 0.04));
          heights[idx] = Math.round(seabed * 100) / 100;
        } else {
          heights[idx] = cfg.seaLevel;
        }
      }
    }
  }

  console.log(`Rasterized ${GRID_RES}x${GRID_RES} grid: ${hits} hits in ${(Date.now() - t0)}ms`);

  const gridData = {
    id: cfg.id,
    gridRes: GRID_RES,
    minX: MAP_MIN_X,
    maxX: MAP_MAX_X,
    minZ: MAP_MIN_Z,
    maxZ: MAP_MAX_Z,
    stepX: Math.round(stepX * 1000) / 1000,
    stepZ: Math.round(stepZ * 1000) / 1000,
    heights: Array.from(heights)
  };

  const outPath = `D:/IronHorizon/data/${cfg.id}_heights.json`;
  fs.writeFileSync(outPath, JSON.stringify(gridData));
  console.log(`Saved: ${outPath} (${(fs.statSync(outPath).size / 1024).toFixed(1)} KB)`);
  return gridData;
}

for (const cfg of MAP_CONFIGS) {
  buildHeightGridForMap(cfg);
}
console.log('\nAll 6 height grids generated successfully!');
