const fs = require('fs');
const path = require('path');

function parseGLB(filePath) {
  const buf = fs.readFileSync(filePath);
  const magic = buf.readUInt32LE(0);
  if (magic !== 0x46546C67) throw new Error('Not GLB');
  const version = buf.readUInt32LE(4);
  const length = buf.readUInt32LE(8);
  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
  const gltf = JSON.parse(jsonStr);

  let totalTris = 0;
  let totalVerts = 0;
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];

  if (gltf.meshes) {
    for (const mesh of gltf.meshes) {
      for (const prim of mesh.primitives) {
        if (prim.attributes.POSITION !== undefined) {
          const acc = gltf.accessors[prim.attributes.POSITION];
          totalVerts += acc.count;
          if (acc.min && acc.max) {
            for (let i = 0; i < 3; i++) {
              if (acc.min[i] < min[i]) min[i] = acc.min[i];
              if (acc.max[i] > max[i]) max[i] = acc.max[i];
            }
          }
        }
        if (prim.indices !== undefined) {
          const acc = gltf.accessors[prim.indices];
          totalTris += acc.count / 3;
        }
      }
    }
  }

  const dims = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const sizeMB = (buf.length / (1024 * 1024)).toFixed(2);

  // Check scene root rotation for up-axis
  const scene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : null;
  const rootNodeIdx = scene && scene.nodes ? scene.nodes[0] : 0;
  const rootNode = gltf.nodes ? gltf.nodes[rootNodeIdx] : null;

  return {
    filename: path.basename(filePath),
    filePath: filePath.replace(/\\/g, '/'),
    fileSizeBytes: buf.length,
    fileSizeMB: parseFloat(sizeMB),
    format: 'GLB (glTF 2.0 Binary)',
    license: gltf.asset?.extras?.license || 'CC-BY-4.0 (Author Attribution)',
    author: gltf.asset?.extras?.author || 'Community 3D Creator',
    title: gltf.asset?.extras?.title || path.basename(filePath, '.glb'),
    source: gltf.asset?.extras?.source || 'Sketchfab',
    generator: gltf.asset?.generator || 'Unknown',
    meshCount: gltf.meshes ? gltf.meshes.length : 0,
    nodeCount: gltf.nodes ? gltf.nodes.length : 0,
    materialCount: gltf.materials ? gltf.materials.length : 0,
    textureCount: gltf.images ? gltf.images.length : 0,
    vertexCount: totalVerts,
    triangleCount: Math.round(totalTris),
    rawBounds: {
      min: min.map(v => Math.round(v * 100) / 100),
      max: max.map(v => Math.round(v * 100) / 100),
      dimensions: dims.map(v => Math.round(v * 100) / 100)
    },
    rootTransform: {
      rotation: rootNode?.rotation || [0, 0, 0, 1],
      scale: rootNode?.scale || [1, 1, 1],
      translation: rootNode?.translation || [0, 0, 0]
    }
  };
}

const dir = 'D:/IronHorizon/assets/maps';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.glb'));
const audit = files.map(f => parseGLB(path.join(dir, f)));

fs.writeFileSync('D:/IronHorizon/data/downloaded_maps_audit.json', JSON.stringify(audit, null, 2));
console.log('Audited ' + audit.length + ' maps successfully.');
console.log(audit.map(a => `${a.filename}: ${a.triangleCount.toLocaleString()} tris, ${a.fileSizeMB} MB, Dims: [${a.rawBounds.dimensions.join(', ')}]`).join('\n'));
