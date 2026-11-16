import fs from 'fs';
import path from 'path';
import * as THREE from 'three';

const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonChunkLen = buf.readUInt32LE(12);
const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
const gltf = JSON.parse(jsonStr);

console.log('Nodes in Fighter.glb:');
for (let i = 0; i < gltf.nodes.length; i++) {
  const n = gltf.nodes[i];
  if (n.name && (n.name.includes('wing') || n.name.includes('Wing') || n.name.includes('Nose') || n.name.includes('nose') || n.name.includes('tail') || n.name.includes('root') || n.name.includes('Root') || n.name.includes('F35') || n.name.includes('f35'))) {
    console.log(i, n.name, 'translation:', n.translation, 'rotation:', n.rotation, 'scale:', n.scale);
  }
}
