import fs from 'fs';

function inspectS400Meshes() {
  const filePath = 'D:/IronHorizon/assets_raw/sam_s400.glb';
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  console.log('--- S-400 NODES & MESH BOUNDS ---');
  gltf.nodes.forEach((node, nIdx) => {
    let info = `Node ${nIdx}: "${node.name}"`;
    if (node.mesh !== undefined) {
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
      info += ` -> Mesh ${node.mesh} ("${mesh.name}")\n   Min: [${min.map(v => v.toFixed(3)).join(', ')}]\n   Max: [${max.map(v => v.toFixed(3)).join(', ')}]\n   Size: ${size.map(v => v.toFixed(3)).join(' x ')}`;
    }
    if (node.translation) info += `\n   Translation: ${JSON.stringify(node.translation)}`;
    if (node.rotation) info += `\n   Rotation: ${JSON.stringify(node.rotation)}`;
    if (node.scale) info += `\n   Scale: ${JSON.stringify(node.scale)}`;
    console.log(info);
  });
}

inspectS400Meshes();
