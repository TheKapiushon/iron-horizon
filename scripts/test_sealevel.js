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
  return new Float32Array(buf.buffer, buf.byteOffset + byteOffset, count * 3);
}

const pos0 = getBufferData(gltf.meshes[0].primitives[0].attributes.POSITION);
const pos1 = getBufferData(gltf.meshes[1].primitives[0].attributes.POSITION);

const SCALE = 40.0;
const OFFSET_X = 2.6705 * SCALE;
const OFFSET_Z = -1.818 * SCALE;

// Combine world positions
const allPoints = [];
function addPositions(pos) {
  for (let i = 0; i < pos.length; i += 3) {
    const rx = pos[i];
    const ry = pos[i + 1];
    const rz = pos[i + 2];
    const wx = rx * SCALE + OFFSET_X;
    const wy = rz * SCALE; // World elevation
    const wz = -ry * SCALE + OFFSET_Z;
    allPoints.push({ x: wx, y: wy, z: wz });
  }
}
addPositions(pos0);
addPositions(pos1);

console.log(`Total sample vertices: ${allPoints.length}`);

// Test different seaLevel candidates
const candidateLevels = [-15, -10, -5, 0, 5, 10, 15, 20];
console.log('\n--- Elevation Distribution (World Units at Scale 40.0) ---');
for (const sl of candidateLevels) {
  let submerged = 0;
  for (const pt of allPoints) {
    if (pt.y <= sl) submerged++;
  }
  const pct = (submerged / allPoints.length * 100).toFixed(1);
  console.log(`SeaLevel = ${sl >= 0 ? '+' : ''}${sl}m : ${pct}% of terrain area is submerged`);
}

// Find min, max, average of outer perimeter boundary
const perimeterPts = allPoints.filter(p => Math.abs(p.x) > 1000 || Math.abs(p.z) > 900);
let periMinY = Infinity, periMaxY = -Infinity, periSumY = 0;
for (const p of perimeterPts) {
  periMinY = Math.min(periMinY, p.y);
  periMaxY = Math.max(periMaxY, p.y);
  periSumY += p.y;
}
console.log(`\nPerimeter edge elevation: min=${periMinY.toFixed(1)}m, max=${periMaxY.toFixed(1)}m, avg=${(periSumY/perimeterPts.length).toFixed(1)}m`);
