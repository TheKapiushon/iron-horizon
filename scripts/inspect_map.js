import fs from 'fs';
import path from 'path';

const glbPath = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const stats = fs.statSync(glbPath);
console.log('File size:', stats.size, 'bytes', `(${(stats.size / 1024 / 1024).toFixed(2)} MB)`);

const buf = fs.readFileSync(glbPath);
const magic = buf.readUInt32LE(0);
const version = buf.readUInt32LE(4);
const length = buf.readUInt32LE(8);

const jsonChunkLength = buf.readUInt32LE(12);
const jsonChunkType = buf.readUInt32LE(16);
const jsonString = buf.toString('utf8', 20, 20 + jsonChunkLength);
const gltf = JSON.parse(jsonString);

console.log('=== GLTF Header ===');
console.log('Magic:', magic.toString(16), 'Version:', version, 'Length:', length);
console.log('Asset metadata:', gltf.asset);
console.log('Extensions used:', gltf.extensionsUsed || 'None');
console.log('Default scene:', gltf.scene);

console.log('\n=== Images / Textures ===');
if (gltf.images) {
  gltf.images.forEach((img, i) => {
    console.log(`Image [${i}]: name="${img.name || ''}", mimeType="${img.mimeType}", bufferView=${img.bufferView}`);
  });
} else {
  console.log('No images found in JSON.');
}

console.log('\n=== Materials ===');
if (gltf.materials) {
  gltf.materials.forEach((mat, i) => {
    console.log(`Material [${i}]: name="${mat.name}"`, JSON.stringify(mat.pbrMetallicRoughness || {}));
  });
} else {
  console.log('No materials found.');
}

console.log('\n=== Meshes ===');
let totalTriangles = 0;
if (gltf.meshes) {
  gltf.meshes.forEach((mesh, i) => {
    console.log(`\nMesh [${i}]: "${mesh.name}"`);
    (mesh.primitives || []).forEach((prim, pi) => {
      const mode = prim.mode !== undefined ? prim.mode : 4; // 4 = TRIANGLES
      const posAccIdx = prim.attributes ? prim.attributes.POSITION : undefined;
      const posAcc = posAccIdx !== undefined ? gltf.accessors[posAccIdx] : null;
      const idxAcc = prim.indices !== undefined ? gltf.accessors[prim.indices] : null;
      let triCount = 0;
      if (idxAcc) {
        triCount = idxAcc.count / 3;
      } else if (posAcc) {
        triCount = posAcc.count / 3;
      }
      totalTriangles += triCount;
      console.log(`  Primitive [${pi}]: mode=${mode}, triangles=${triCount}, material=${prim.material !== undefined ? gltf.materials[prim.material].name : 'none'}`);
      if (posAcc) {
        console.log(`    Position bounds: min=[${posAcc.min}], max=[${posAcc.max}], count=${posAcc.count}`);
      }
    });
  });
}
console.log('\nTotal Triangles:', totalTriangles);

console.log('\n=== Node Hierarchy ===');
function printNode(nodeIdx, indent = '') {
  const node = gltf.nodes[nodeIdx];
  const meshStr = node.mesh !== undefined ? ` [Mesh: "${gltf.meshes[node.mesh].name}"]` : '';
  const transStr = [];
  if (node.translation) transStr.push(`T:[${node.translation.map(v => v.toFixed(2))}]`);
  if (node.rotation) transStr.push(`R:[${node.rotation.map(v => v.toFixed(3))}]`);
  if (node.scale) transStr.push(`S:[${node.scale.map(v => v.toFixed(3))}]`);
  const xform = transStr.length ? ` (${transStr.join(' ')})` : '';
  console.log(`${indent}- Node [${nodeIdx}] "${node.name || 'unnamed'}"${meshStr}${xform}`);
  if (node.children) {
    node.children.forEach(c => printNode(c, indent + '  '));
  }
}

const rootScene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
if (rootScene && rootScene.nodes) {
  rootScene.nodes.forEach(n => printNode(n));
} else if (gltf.nodes) {
  gltf.nodes.forEach((n, i) => printNode(i));
}
