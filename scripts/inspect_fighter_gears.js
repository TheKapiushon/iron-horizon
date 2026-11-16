import fs from 'fs';
import * as THREE from 'three';

const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonChunkLen = buf.readUInt32LE(12);
const jsonStr = buf.toString('utf8', 20, 20 + jsonChunkLen);
const gltf = JSON.parse(jsonStr);

// Find nodes by name
const names = ['noseGear_45', 'leftGear_51', 'rightGear_57', 'leftDoor_25', 'rightDoor_26'];
for (let i = 0; i < gltf.nodes.length; i++) {
  const n = gltf.nodes[i];
  if (names.includes(n.name)) {
    console.log(n.name, 'translation:', n.translation, 'rotation:', n.rotation, 'matrix:', n.matrix);
  }
}
