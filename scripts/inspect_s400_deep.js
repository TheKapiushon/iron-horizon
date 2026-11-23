import fs from 'fs';

function inspectS400Deep() {
  const filePath = 'D:/IronHorizon/assets/models/Russia/Russia-AntiAirs/s-400.glb';
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  console.log('--- S-400 GLTF Materials ---');
  gltf.materials?.forEach((m, i) => console.log(`Mat ${i}: ${m.name}`));

  console.log('\n--- S-400 Nodes Hierarchy ---');
  function printNode(nodeIdx, indent = '') {
    const n = gltf.nodes[nodeIdx];
    let extra = '';
    if (n.mesh !== undefined) {
      const m = gltf.meshes[n.mesh];
      extra = `-> Mesh ${n.mesh} "${m.name}"`;
    }
    console.log(`${indent}Node ${nodeIdx}: "${n.name}" ${extra}`);
    if (n.children) {
      n.children.forEach(c => printNode(c, indent + '  '));
    }
  }

  const rootScene = gltf.scenes[gltf.scene || 0];
  rootScene.nodes.forEach(n => printNode(n));

  console.log('\n--- Mesh Primitives Details ---');
  gltf.meshes.forEach((m, mIdx) => {
    console.log(`Mesh ${mIdx}: "${m.name}" (${m.primitives.length} primitives)`);
    m.primitives.forEach((p, pIdx) => {
      const posAcc = gltf.accessors[p.attributes.POSITION];
      const mat = p.material !== undefined ? gltf.materials[p.material].name : 'no-mat';
      console.log(`  Prim ${pIdx}: mat="${mat}" min=[${posAcc.min.map(v=>v.toFixed(2))}] max=[${posAcc.max.map(v=>v.toFixed(2))}] count=${posAcc.count}`);
    });
  });
}

inspectS400Deep();
