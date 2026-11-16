import fs from 'fs';
import path from 'path';

const glbPath = path.resolve('D:/IronHorizon/assets/map/new_map.glb');
const buf = fs.readFileSync(glbPath);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
const binDataOffset = 20 + jsonLen + 8;

function getPos(idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const off = binDataOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  return new Float32Array(buf.buffer, buf.byteOffset + off, acc.count * 3);
}

const pos0 = getPos(gltf.meshes[0].primitives[0].attributes.POSITION);
const pos1 = getPos(gltf.meshes[1].primitives[0].attributes.POSITION);

const pts = [];
function add(pos) {
  for (let i = 0; i < pos.length; i += 3) {
    pts.push({
      x: pos[i] * 40 + 106.82,
      y: pos[i + 2] * 40,
      z: -pos[i + 1] * 40 - 72.72
    });
  }
}
add(pos0); add(pos1);

function check(name, x, z) {
  const near = pts.filter(p => Math.hypot(p.x - x, p.z - z) <= 30);
  if (near.length === 0) return console.log(name, `(${x}, ${z}) -> OUTSIDE`);
  const avg = near.reduce((a, b) => a + b.y, 0) / near.length;
  console.log(name, `(${x}, ${z}) -> avg Y = ${avg.toFixed(2)}m (pts: ${near.length})`);
}

check('Player Tank', -350, 50);
check('Enemy Tank option A (Central-East)', 250, -100);
check('Enemy Tank option B (North-West)', -200, 450);
check('Enemy Tank option C (South-East)', 450, -350);
check('Player Ship (North-East bay)', 300, 500);
check('Enemy Ship (Far-East bay)', 650, 400);
check('Deep Sea North', 100, 950);
