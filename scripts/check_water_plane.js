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

console.log('=== Checking for Flat/Water Planes ===');
function analyzeElevations(pos, name) {
  const heights = [];
  for (let i = 2; i < pos.length; i += 3) {
    heights.push(pos[i]); // Raw Z is world elevation
  }
  heights.sort((a, b) => a - b);
  console.log(`${name}:`);
  console.log(`  Min height: ${heights[0].toFixed(4)}`);
  console.log(`  5% percentile: ${heights[Math.floor(heights.length * 0.05)].toFixed(4)}`);
  console.log(`  25% percentile: ${heights[Math.floor(heights.length * 0.25)].toFixed(4)}`);
  console.log(`  50% percentile (median): ${heights[Math.floor(heights.length * 0.5)].toFixed(4)}`);
  console.log(`  75% percentile: ${heights[Math.floor(heights.length * 0.75)].toFixed(4)}`);
  console.log(`  95% percentile: ${heights[Math.floor(heights.length * 0.95)].toFixed(4)}`);
  console.log(`  Max height: ${heights[heights.length - 1].toFixed(4)}`);

  // Count exact identical heights (potential water plane)
  const counts = {};
  for (const h of heights) {
    const key = h.toFixed(2);
    counts[key] = (counts[key] || 0) + 1;
  }
  const topKeys = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  console.log(`  Top repeated elevation levels:`, topKeys);
}

analyzeElevations(pos0, 'Mesh 0 (Object_0)');
analyzeElevations(pos1, 'Mesh 1 (Object_1)');
