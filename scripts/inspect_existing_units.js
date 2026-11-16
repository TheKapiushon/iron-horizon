import fs from 'fs';

function inspectExistingUnits() {
  const units = ['Tank', 'Ship', 'Fighter'];
  for (const u of units) {
    const filePath = `D:/IronHorizon/public/models/${u}.glb`;
    if (!fs.existsSync(filePath)) continue;
    const buf = fs.readFileSync(filePath);
    const jsonLen = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

    let min = [Infinity, Infinity, Infinity];
    let max = [-Infinity, -Infinity, -Infinity];

    (gltf.meshes || []).forEach(m => {
      (m.primitives || []).forEach(p => {
        if (p.attributes && p.attributes.POSITION !== undefined) {
          const acc = gltf.accessors[p.attributes.POSITION];
          if (acc.min && acc.max) {
            for (let i = 0; i < 3; i++) {
              if (acc.min[i] < min[i]) min[i] = acc.min[i];
              if (acc.max[i] > max[i]) max[i] = acc.max[i];
            }
          }
        }
      });
    });
    const rawSize = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
    console.log(`\nExisting Model: ${u}.glb`);
    console.log(`Raw Bounds Min: [${min.map(v => v.toFixed(3)).join(', ')}]`);
    console.log(`Raw Bounds Max: [${max.map(v => v.toFixed(3)).join(', ')}]`);
    console.log(`Raw Size: ${rawSize.map(v => v.toFixed(3)).join(' x ')}`);
  }
}

inspectExistingUnits();
