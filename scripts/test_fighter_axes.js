import fs from 'fs';

const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonLen = buf.readUInt32LE(12);
const jsonBuf = buf.slice(20, 20 + jsonLen);
const gltf = JSON.parse(jsonBuf.toString('utf8'));
const binBuf = buf.slice(20 + jsonLen + 8); // binary chunk

// Look at Node hierarchy and node transforms
function printNode(idx, indent = '') {
  const n = gltf.nodes[idx];
  console.log(`${indent}Node ${idx} '${n.name || ''}' matrix=${JSON.stringify(n.matrix)} rot=${JSON.stringify(n.rotation)} scale=${JSON.stringify(n.scale)} trans=${JSON.stringify(n.translation)}`);
  if (n.children) {
    n.children.forEach(c => printNode(c, indent + '  '));
  }
}

console.log('--- Top hierarchy ---');
printNode(0);
