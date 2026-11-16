import fs from 'fs';
import path from 'path';

function inspectGLB(filePath) {
  const stat = fs.statSync(filePath);
  const buf = fs.readFileSync(filePath);

  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) {
    throw new Error('Not a valid GLB file');
  }
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);

  const jsonChunkLength = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  const jsonString = buf.toString('utf8', 20, 20 + jsonChunkLength);
  const gltf = JSON.parse(jsonString);

  let binChunkOffset = 20 + jsonChunkLength;
  let binChunk = null;
  if (binChunkOffset < totalLength) {
    const binChunkLength = buf.readUInt32LE(binChunkOffset);
    binChunk = buf.subarray(binChunkOffset + 8, binChunkOffset + 8 + binChunkLength);
  }

  console.log(`\n==================================================`);
  console.log(`FILE: ${path.basename(filePath)}`);
  console.log(`Size: ${(stat.size / 1024 / 1024).toFixed(2)} MB (${stat.size} bytes)`);
  console.log(`GLTF Version: ${version}`);
  console.log(`Extensions Used: ${JSON.stringify(gltf.extensionsUsed || [])}`);
  console.log(`Extensions Required: ${JSON.stringify(gltf.extensionsRequired || [])}`);

  // 1. Node Tree
  console.log(`\n--- NODE TREE (${(gltf.nodes || []).length} nodes) ---`);
  const childSet = new Set();
  (gltf.nodes || []).forEach(n => {
    if (n.children) n.children.forEach(c => childSet.add(c));
  });

  const rootIndices = [];
  (gltf.nodes || []).forEach((n, idx) => {
    if (!childSet.has(idx)) rootIndices.push(idx);
  });

  function printNode(nodeIndex, indent = '') {
    const node = gltf.nodes[nodeIndex];
    let info = `${indent}Node ${nodeIndex}: "${node.name || 'unnamed'}"`;
    if (node.mesh !== undefined) {
      const mesh = gltf.meshes[node.mesh];
      info += ` [Mesh: "${mesh.name || 'unnamed'}"]`;
    }
    if (node.translation) info += ` T:${JSON.stringify(node.translation.map(v => +v.toFixed(3)))}`;
    if (node.rotation) info += ` R:${JSON.stringify(node.rotation.map(v => +v.toFixed(3)))}`;
    if (node.scale) info += ` S:${JSON.stringify(node.scale.map(v => +v.toFixed(3)))}`;
    console.log(info);

    if (node.children) {
      node.children.forEach(c => printNode(c, indent + '  '));
    }
  }

  rootIndices.forEach(r => printNode(r));

  // 2. Meshes & Triangle Count
  console.log(`\n--- MESHES & TRIANGLES ---`);
  let totalTriangles = 0;
  let overallMin = [Infinity, Infinity, Infinity];
  let overallMax = [-Infinity, -Infinity, -Infinity];

  (gltf.meshes || []).forEach((m, mIdx) => {
    let meshTris = 0;
    (m.primitives || []).forEach((p, pIdx) => {
      let triCount = 0;
      if (p.indices !== undefined) {
        const acc = gltf.accessors[p.indices];
        triCount = acc.count / 3;
      } else if (p.attributes && p.attributes.POSITION !== undefined) {
        const acc = gltf.accessors[p.attributes.POSITION];
        triCount = acc.count / 3;
      }
      meshTris += triCount;

      if (p.attributes && p.attributes.POSITION !== undefined) {
        const posAcc = gltf.accessors[p.attributes.POSITION];
        if (posAcc.min && posAcc.max) {
          for (let i = 0; i < 3; i++) {
            if (posAcc.min[i] < overallMin[i]) overallMin[i] = posAcc.min[i];
            if (posAcc.max[i] > overallMax[i]) overallMax[i] = posAcc.max[i];
          }
        }
      }
    });
    totalTriangles += meshTris;
    console.log(`Mesh ${mIdx}: "${m.name || 'unnamed'}" - ${m.primitives.length} prim(s), ~${Math.round(meshTris)} tris`);
  });
  console.log(`Total Model Triangle Count: ~${Math.round(totalTriangles)}`);

  // Bounding box from POSITION accessors
  const size = [
    overallMax[0] - overallMin[0],
    overallMax[1] - overallMin[1],
    overallMax[2] - overallMin[2]
  ];
  console.log(`\n--- BOUNDING BOX (Raw Local Mesh Bounds) ---`);
  console.log(`Min: [${overallMin.map(v => v.toFixed(3)).join(', ')}]`);
  console.log(`Max: [${overallMax.map(v => v.toFixed(3)).join(', ')}]`);
  console.log(`Size (Width x Height x Depth): ${size[0].toFixed(3)} x ${size[1].toFixed(3)} x ${size[2].toFixed(3)}`);

  // 3. Materials
  console.log(`\n--- MATERIALS (${(gltf.materials || []).length}) ---`);
  (gltf.materials || []).forEach((mat, idx) => {
    console.log(`Material ${idx}: "${mat.name || 'unnamed'}" (pbr: ${!!mat.pbrMetallicRoughness})`);
  });

  // 4. Textures / Images
  console.log(`\n--- TEXTURES / IMAGES (${(gltf.images || []).length}) ---`);
  (gltf.images || []).forEach((img, idx) => {
    let imgInfo = `Image ${idx}: "${img.name || 'unnamed'}" mime: ${img.mimeType || 'unknown'}`;
    if (img.bufferView !== undefined) {
      const bv = gltf.bufferViews[img.bufferView];
      imgInfo += ` (size: ${(bv.byteLength / 1024).toFixed(1)} KB)`;
    }
    console.log(imgInfo);
  });

  // 5. Animations
  console.log(`\n--- ANIMATIONS (${(gltf.animations || []).length}) ---`);
  (gltf.animations || []).forEach((anim, idx) => {
    console.log(`Animation ${idx}: "${anim.name || 'unnamed'}" with ${anim.channels.length} channels`);
  });
}

console.log('=== INSPECTING SAM PATRIOT ===');
inspectGLB('D:/IronHorizon/assets_raw/sam_patriot.glb');

console.log('\n\n=== INSPECTING SAM S400 ===');
inspectGLB('D:/IronHorizon/assets_raw/sam_s400.glb');
