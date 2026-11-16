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

const pts = [];
function addPositions(pos) {
  for (let i = 0; i < pos.length; i += 3) {
    const rx = pos[i];
    const ry = pos[i + 1];
    const rz = pos[i + 2];
    const wx = rx * SCALE + OFFSET_X;
    const wy = rz * SCALE;
    const wz = -ry * SCALE + OFFSET_Z;
    pts.push({ x: wx, y: wy, z: wz });
  }
}
addPositions(pos0);
addPositions(pos1);

// Grid 5x5 sectors
const gridSize = 5;
const minX = -1300, maxX = 1300;
const minZ = -1200, maxZ = 1200;
const stepX = (maxX - minX) / gridSize;
const stepZ = (maxZ - minZ) / gridSize;

console.log('Average elevation in 5x5 sectors across map (scale 40m):');
console.log('Rows = Z (North to South), Cols = X (West to East)\n');

for (let r = 0; r < gridSize; r++) {
  const z0 = maxZ - (r + 1) * stepZ;
  const z1 = maxZ - r * stepZ;
  let rowStr = `Z [${z0.toFixed(0)} to ${z1.toFixed(0)}]: `;
  for (let c = 0; c < gridSize; c++) {
    const x0 = minX + c * stepX;
    const x1 = minX + (c + 1) * stepX;
    const sectorPts = pts.filter(p => p.x >= x0 && p.x < x1 && p.z >= z0 && p.z < z1);
    if (sectorPts.length === 0) {
      rowStr += ' [  N/A  ]';
    } else {
      const avgY = sectorPts.reduce((acc, p) => acc + p.y, 0) / sectorPts.length;
      rowStr += ` [${avgY >= 0 ? '+' : ''}${avgY.toFixed(1).padStart(5, ' ')}m]`;
    }
  }
  console.log(rowStr);
}
