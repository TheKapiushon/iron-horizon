import fs from 'fs';

const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonLen = buf.readUInt32LE(12);
const jsonBuf = buf.slice(20, 20 + jsonLen);
const gltf = JSON.parse(jsonBuf.toString('utf8'));

console.log('Nodes count:', gltf.nodes ? gltf.nodes.length : 0);
if (gltf.nodes) {
  gltf.nodes.forEach((n, i) => {
    console.log(`Node ${i}: name='${n.name || ''}' mesh=${n.mesh} translation=${JSON.stringify(n.translation)} rotation=${JSON.stringify(n.rotation)} scale=${JSON.stringify(n.scale)} children=${JSON.stringify(n.children)}`);
  });
}
if (gltf.meshes) {
  console.log('Meshes count:', gltf.meshes.length);
  gltf.meshes.forEach((m, i) => console.log(`Mesh ${i}: name='${m.name}' prims=${m.primitives.length}`));
}
if (gltf.accessors && gltf.accessors.length > 0) {
  console.log('Bounds from accessors:');
  const posAcc = gltf.accessors.filter(a => a.type === 'VEC3' && a.min && a.max);
  posAcc.forEach((a, i) => console.log(`Acc ${i}: min=${JSON.stringify(a.min)} max=${JSON.stringify(a.max)}`));
}
