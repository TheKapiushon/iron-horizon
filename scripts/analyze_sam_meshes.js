import fs from 'fs';

function analyzeMeshes(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  console.log('=== ANALYZE:', filePath, '===');
  gltf.nodes.forEach((n, idx) => {
    if (n.mesh !== undefined) {
      const mesh = gltf.meshes[n.mesh];
      let min = [Infinity, Infinity, Infinity];
      let max = [-Infinity, -Infinity, -Infinity];
      let triCount = 0;
      mesh.primitives.forEach(p => {
        const acc = gltf.accessors[p.attributes.POSITION];
        if (acc.min && acc.max) {
          for (let i = 0; i < 3; i++) {
            if (acc.min[i] < min[i]) min[i] = acc.min[i];
            if (acc.max[i] > max[i]) max[i] = acc.max[i];
          }
        }
        if (p.indices !== undefined) {
          triCount += gltf.accessors[p.indices].count / 3;
        } else {
          triCount += acc.count / 3;
        }
      });
      const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
      console.log(`Node ${idx}: "${n.name}" -> Mesh ${n.mesh} ("${mesh.name || ''}"):`);
      console.log(`   Tris: ${triCount}`);
      console.log(`   Min:  [${min.map(v => v.toFixed(3)).join(', ')}]`);
      console.log(`   Max:  [${max.map(v => v.toFixed(3)).join(', ')}]`);
      console.log(`   Size: [${size.map(v => v.toFixed(3)).join(' x ')}]`);
      console.log(`   Trans:`, n.translation, `Rot:`, n.rotation, `Scale:`, n.scale);
    }
  });
}

analyzeMeshes('D:/IronHorizon/assets/models/Russia/Russia-AntiAirs/s-400.glb');
analyzeMeshes('D:/IronHorizon/assets/models/USA/USA-AntiAirs/Patriot.glb');
