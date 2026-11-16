import fs from 'fs';

function inspectPatriotMeshes() {
  const filePath = 'D:/IronHorizon/assets_raw/sam_patriot.glb';
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  console.log('--- PATRIOT NODES & MESH BOUNDS ---');
  gltf.nodes.forEach((node, nIdx) => {
    if (node.mesh === undefined) {
      console.log(`Node ${nIdx}: "${node.name}" (no mesh)`);
      return;
    }
    const mesh = gltf.meshes[node.mesh];
    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];
    mesh.primitives.forEach(p => {
      const acc = gltf.accessors[p.attributes.POSITION];
      if (acc.min && acc.max) {
        for (let i = 0; i < 3; i++) {
          if (acc.min[i] < min[i]) min[i] = acc.min[i];
          if (acc.max[i] > max[i]) max[i] = acc.max[i];
        }
      }
    });
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    console.log(`Node ${nIdx}: "${node.name}" -> Mesh ${node.mesh} ("${mesh.name}")`);
    console.log(`   Min: [${min.map(v => v.toFixed(3)).join(', ')}]`);
    console.log(`   Max: [${max.map(v => v.toFixed(3)).join(', ')}]`);
    console.log(`   Size: ${size.map(v => v.toFixed(3)).join(' x ')}`);
  });
}

inspectPatriotMeshes();
