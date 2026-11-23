import fs from 'fs';

function inspectTubeEnds(filePath, meshIdx) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));

  const mesh = gltf.meshes[meshIdx];
  const p = mesh.primitives[0];
  const posAcc = gltf.accessors[p.attributes.POSITION];
  const bv = gltf.bufferViews[posAcc.bufferView];
  const byteOffset = 20 + jsonLen + 8 + (bv.byteOffset || 0) + (posAcc.byteOffset || 0);
  const floatArr = new Float32Array(buf.buffer, buf.byteOffset + byteOffset, posAcc.count * 3);

  let minZ = Infinity, maxZ = -Infinity;
  const vertices = [];
  for (let i = 0; i < posAcc.count; i++) {
    const x = floatArr[i * 3];
    const y = floatArr[i * 3 + 1];
    const z = floatArr[i * 3 + 2];
    vertices.push([x, y, z]);
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  // Find centers of clusters near minZ and near maxZ
  const nearMinZ = vertices.filter(v => v[2] < minZ + (maxZ - minZ) * 0.1);
  const nearMaxZ = vertices.filter(v => v[2] > maxZ - (maxZ - minZ) * 0.1);

  const avgMinZ = [0, 0, 0];
  nearMinZ.forEach(v => { avgMinZ[0] += v[0]; avgMinZ[1] += v[1]; avgMinZ[2] += v[2]; });
  avgMinZ[0] /= nearMinZ.length; avgMinZ[1] /= nearMinZ.length; avgMinZ[2] /= nearMinZ.length;

  const avgMaxZ = [0, 0, 0];
  nearMaxZ.forEach(v => { avgMaxZ[0] += v[0]; avgMaxZ[1] += v[1]; avgMaxZ[2] += v[2]; });
  avgMaxZ[0] /= nearMaxZ.length; avgMaxZ[1] /= nearMaxZ.length; avgMaxZ[2] /= nearMaxZ.length;

  console.log(`=== MESH ${meshIdx} (${mesh.name}) ===`);
  console.log(`Z Range: [${minZ.toFixed(2)}, ${maxZ.toFixed(2)}]`);
  console.log(`Cluster near Min Z (count=${nearMinZ.length}): center = [${avgMinZ.map(v=>v.toFixed(2)).join(', ')}]`);
  console.log(`Cluster near Max Z (count=${nearMaxZ.length}): center = [${avgMaxZ.map(v=>v.toFixed(2)).join(', ')}]`);

  // Find sub-tube centers (4 quadrants)
  console.log('Quadrant centers near Max Z:');
  const q1 = nearMaxZ.filter(v => v[0] > 0 && v[1] > avgMaxZ[1]);
  const q2 = nearMaxZ.filter(v => v[0] < 0 && v[1] > avgMaxZ[1]);
  const q3 = nearMaxZ.filter(v => v[0] > 0 && v[1] < avgMaxZ[1]);
  const q4 = nearMaxZ.filter(v => v[0] < 0 && v[1] < avgMaxZ[1]);
  function getAvg(arr) {
    if (arr.length === 0) return [0, 0, 0];
    const c = [0, 0, 0];
    arr.forEach(v => { c[0]+=v[0]; c[1]+=v[1]; c[2]+=v[2]; });
    return [c[0]/arr.length, c[1]/arr.length, c[2]/arr.length];
  }
  console.log('  Top Right (+X, +Y):', getAvg(q1).map(v=>v.toFixed(2)));
  console.log('  Top Left  (-X, +Y):', getAvg(q2).map(v=>v.toFixed(2)));
  console.log('  Btm Right (+X, -Y):', getAvg(q3).map(v=>v.toFixed(2)));
  console.log('  Btm Left  (-X, -Y):', getAvg(q4).map(v=>v.toFixed(2)));

  console.log('Quadrant centers near Min Z:');
  const mq1 = nearMinZ.filter(v => v[0] > 0 && v[1] > avgMinZ[1]);
  const mq2 = nearMinZ.filter(v => v[0] < 0 && v[1] > avgMinZ[1]);
  const mq3 = nearMinZ.filter(v => v[0] > 0 && v[1] < avgMinZ[1]);
  const mq4 = nearMinZ.filter(v => v[0] < 0 && v[1] < avgMinZ[1]);
  console.log('  Top Right (+X, +Y):', getAvg(mq1).map(v=>v.toFixed(2)));
  console.log('  Top Left  (-X, +Y):', getAvg(mq2).map(v=>v.toFixed(2)));
  console.log('  Btm Right (+X, -Y):', getAvg(mq3).map(v=>v.toFixed(2)));
  console.log('  Btm Left  (-X, -Y):', getAvg(mq4).map(v=>v.toFixed(2)));
}

console.log('--- S-400 Object_6 (Mesh 1) ---');
inspectTubeEnds('D:/IronHorizon/assets/models/Russia/Russia-AntiAirs/s-400.glb', 1);

console.log('\n--- Patriot Object_6 (Mesh 4) ---');
inspectTubeEnds('D:/IronHorizon/assets/models/USA/USA-AntiAirs/Patriot.glb', 4);
