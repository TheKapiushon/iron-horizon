import fs from 'fs';
import path from 'path';

const glbPath = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const buf = fs.readFileSync(glbPath);

const jsonChunkLength = buf.readUInt32LE(12);
const jsonString = buf.toString('utf8', 20, 20 + jsonChunkLength);
const gltf = JSON.parse(jsonString);

const binChunkOffset = 20 + jsonChunkLength;
const binDataOffset = binChunkOffset + 8;

function getBufferData(accessorIdx) {
  const acc = gltf.accessors[accessorIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const byteOffset = binDataOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  
  if (acc.componentType === 5126) { // FLOAT
    return new Float32Array(buf.buffer, buf.byteOffset + byteOffset, count * (acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : 1));
  } else if (acc.componentType === 5123) { // UNSIGNED_SHORT
    return new Uint16Array(buf.buffer, buf.byteOffset + byteOffset, count);
  } else if (acc.componentType === 5125) { // UNSIGNED_INT
    return new Uint32Array(buf.buffer, buf.byteOffset + byteOffset, count);
  }
}

console.log('=== Analyzing Mesh Geometry ===');
gltf.meshes.forEach((mesh, idx) => {
  const prim = mesh.primitives[0];
  const pos = getBufferData(prim.attributes.POSITION);
  const norm = getBufferData(prim.attributes.NORMAL);
  const uv = getBufferData(prim.attributes.TEXCOORD_0);
  const indices = getBufferData(prim.indices);

  // Compute min/max in raw and world coordinates (applying node 0 matrix: X=x, Y=z, Z=-y)
  let rawMin = [Infinity, Infinity, Infinity];
  let rawMax = [-Infinity, -Infinity, -Infinity];
  let worldMin = [Infinity, Infinity, Infinity];
  let worldMax = [-Infinity, -Infinity, -Infinity];

  let sumNormalY = 0; // In world space
  for (let i = 0; i < pos.length; i += 3) {
    const rx = pos[i];
    const ry = pos[i + 1];
    const rz = pos[i + 2];

    rawMin[0] = Math.min(rawMin[0], rx); rawMax[0] = Math.max(rawMax[0], rx);
    rawMin[1] = Math.min(rawMin[1], ry); rawMax[1] = Math.max(rawMax[1], ry);
    rawMin[2] = Math.min(rawMin[2], rz); rawMax[2] = Math.max(rawMax[2], rz);

    const wx = rx;
    const wy = rz;
    const wz = -ry;

    worldMin[0] = Math.min(worldMin[0], wx); worldMax[0] = Math.max(worldMax[0], wx);
    worldMin[1] = Math.min(worldMin[1], wy); worldMax[1] = Math.max(worldMax[1], wy);
    worldMin[2] = Math.min(worldMin[2], wz); worldMax[2] = Math.max(worldMax[2], wz);

    if (norm) {
      const wny = norm[i + 2]; // world normal Y corresponds to raw normal Z
      sumNormalY += wny;
    }
  }

  const avgWorldNormalY = norm ? (sumNormalY / (pos.length / 3)) : 0;

  console.log(`\nMesh [${idx}] "${mesh.name}":`);
  console.log(`  Vertex count: ${pos.length / 3}, Triangles: ${indices.length / 3}`);
  console.log(`  Raw Bounds: X:[${rawMin[0].toFixed(2)}, ${rawMax[0].toFixed(2)}], Y:[${rawMin[1].toFixed(2)}, ${rawMax[1].toFixed(2)}], Z:[${rawMin[2].toFixed(2)}, ${rawMax[2].toFixed(2)}]`);
  console.log(`  World Bounds (Y-up):`);
  console.log(`    X: [${worldMin[0].toFixed(2)}, ${worldMax[0].toFixed(2)}] (size: ${(worldMax[0] - worldMin[0]).toFixed(2)})`);
  console.log(`    Y (elevation): [${worldMin[1].toFixed(2)}, ${worldMax[1].toFixed(2)}] (height: ${(worldMax[1] - worldMin[1]).toFixed(2)})`);
  console.log(`    Z: [${worldMin[2].toFixed(2)}, ${worldMax[2].toFixed(2)}] (size: ${(worldMax[2] - worldMin[2]).toFixed(2)})`);
  console.log(`  Average World Normal Y: ${avgWorldNormalY.toFixed(3)} (>0 means pointing upwards)`);

  // UV coverage
  let minUV = [Infinity, Infinity], maxUV = [-Infinity, -Infinity];
  if (uv) {
    for (let i = 0; i < uv.length; i += 2) {
      minUV[0] = Math.min(minUV[0], uv[i]); maxUV[0] = Math.max(maxUV[0], uv[i]);
      minUV[1] = Math.min(minUV[1], uv[i + 1]); maxUV[1] = Math.max(maxUV[1], uv[i + 1]);
    }
    console.log(`  UV Bounds: U:[${minUV[0].toFixed(2)}, ${maxUV[0].toFixed(2)}], V:[${minUV[1].toFixed(2)}, ${maxUV[1].toFixed(2)}]`);
  }
});
