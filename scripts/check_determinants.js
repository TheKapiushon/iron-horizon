import fs from 'fs';
import path from 'path';
import * as THREE from 'three';

const files = [
  { type: 'fighter', file: 'public/models/Fighter.glb', rot: [0, -Math.PI * 0.5, 0], scale: 0.22 },
  { type: 'tank', file: 'public/models/Tank.glb', rot: [0, 0, 0], scale: 0.55 },
  { type: 'ship', file: 'public/models/Ship.glb', rot: [0, 0, 0], scale: 4.2 },
  { type: 'sam_long', file: 'public/models/sam_s400.glb', rot: [0, 0, 0], scale: 0.0052 },
  { type: 'sam_medium', file: 'public/models/sam_patriot.glb', rot: [0, -Math.PI * 0.5, 0], scale: 0.24 }
];

for (const item of files) {
  const fullPath = path.resolve(item.file);
  const buf = fs.readFileSync(fullPath);
  
  // Read GLB header
  const magic = buf.readUInt32LE(0);
  const version = buf.readUInt32LE(4);
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  
  const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
  const gltf = JSON.parse(jsonStr);

  let negativeScales = 0;
  let totalNodes = gltf.nodes ? gltf.nodes.length : 0;
  let minDet = Infinity;

  // Build node matrices
  const nodeLocalMatrices = [];
  for (let i = 0; i < totalNodes; i++) {
    const node = gltf.nodes[i];
    const m = new THREE.Matrix4();
    if (node.matrix) {
      m.fromArray(node.matrix);
    } else {
      const pos = node.translation ? new THREE.Vector3().fromArray(node.translation) : new THREE.Vector3();
      const rot = node.rotation ? new THREE.Quaternion().fromArray(node.rotation) : new THREE.Quaternion();
      const scl = node.scale ? new THREE.Vector3().fromArray(node.scale) : new THREE.Vector3(1, 1, 1);
      if (scl.x < 0 || scl.y < 0 || scl.z < 0) {
        negativeScales++;
      }
      m.compose(pos, rot, scl);
    }
    nodeLocalMatrices.push(m);
  }

  // Find root nodes
  const childSet = new Set();
  for (const node of (gltf.nodes || [])) {
    if (node.children) {
      for (const c of node.children) childSet.add(c);
    }
  }

  // Compute world matrices starting with innerGroup transform
  const innerMat = new THREE.Matrix4().compose(
    new THREE.Vector3(),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(item.rot[0], item.rot[1], item.rot[2])),
    new THREE.Vector3(item.scale, item.scale, item.scale)
  );

  function traverseNode(nodeIdx, parentMat) {
    const worldMat = new THREE.Matrix4().multiplyMatrices(parentMat, nodeLocalMatrices[nodeIdx]);
    const det = worldMat.determinant();
    if (det < minDet) minDet = det;
    const node = gltf.nodes[nodeIdx];
    if (node.children) {
      for (const c of node.children) {
        traverseNode(c, worldMat);
      }
    }
  }

  for (let i = 0; i < totalNodes; i++) {
    if (!childSet.has(i)) {
      traverseNode(i, innerMat);
    }
  }

  console.log(`[${item.type}] Total GLTF Nodes: ${totalNodes}, Negative Scale Nodes: ${negativeScales}, Min World Matrix Det: ${minDet.toExponential(4)}, Root Det: ${innerMat.determinant().toExponential(4)}`);
}
