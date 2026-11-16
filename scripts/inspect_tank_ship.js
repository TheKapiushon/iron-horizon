import fs from 'fs';

for (const u of ['Tank', 'Ship']) {
  const buf = fs.readFileSync(`D:/IronHorizon/public/models/${u}.glb`);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  console.log(`=== ${u}.glb (${(gltf.nodes || []).length} nodes) ===`);
  (gltf.nodes || []).forEach((n, idx) => {
    console.log(`  [${idx}] ${n.name || 'unnamed'}`);
  });
}
