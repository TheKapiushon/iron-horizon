const fs = require('fs');
const path = require('path');
const THREE = require('three');

// In node.js we can parse glTF accessors directly to get accurate bounding boxes without canvas/DOM
function analyzeGLBGeometry(filePath) {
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

  // Find root node transforms
  // Sketchfab models typically have root node 0 with child node 1 having a -90 deg X rotation
  // Let's inspect node hierarchy
  let totalVerts = 0;
  let totalTris = 0;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  // Track node hierarchy transforms
  const nodeMatrices = new Array(gltf.nodes.length);
  for (let i = 0; i < gltf.nodes.length; i++) {
    nodeMatrices[i] = new THREE.Matrix4();
  }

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
      for (const childIdx of node.children) {
        computeNodeMatrix(childIdx, worldM);
      }
    }
  }

  const defaultScene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
  const rootNodes = defaultScene ? defaultScene.nodes : [0];
  const identity = new THREE.Matrix4();
  for (const rootIdx of rootNodes) {
    computeNodeMatrix(rootIdx, identity);
  }

  // Now transform all mesh vertices by their node's world matrix
  const meshBounds = [];
  for (let nIdx = 0; nIdx < gltf.nodes.length; nIdx++) {
    const node = gltf.nodes[nIdx];
    if (node.mesh === undefined) continue;

    const mesh = gltf.meshes[node.mesh];
    const worldM = nodeMatrices[nIdx];

    for (const prim of mesh.primitives) {
      const pos = getBufferData(prim.attributes.POSITION);
      if (!pos) continue;

      const p = new THREE.Vector3();
      for (let i = 0; i < pos.length; i += 3) {
        p.set(pos[i], pos[i + 1], pos[i + 2]);
        p.applyMatrix4(worldM);

        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
        totalVerts++;
      }

      if (prim.indices !== undefined) {
        const idx = getBufferData(prim.indices);
        totalTris += idx.length / 3;
      }
    }
  }

  return {
    filename: path.basename(filePath),
    totalVerts,
    totalTris: Math.round(totalTris),
    worldBounds: {
      min: [minX, minY, minZ].map(v => Math.round(v * 100) / 100),
      max: [maxX, maxY, maxZ].map(v => Math.round(v * 100) / 100),
      size: [maxX - minX, maxY - minY, maxZ - minZ].map(v => Math.round(v * 100) / 100),
      center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2].map(v => Math.round(v * 100) / 100)
    }
  };
}

const dir = 'D:/IronHorizon/assets/maps';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.glb'));
const results = files.map(f => analyzeGLBGeometry(path.join(dir, f)));
console.log(JSON.stringify(results, null, 2));
