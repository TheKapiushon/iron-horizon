import * as THREE from 'three';
import fs from 'fs';

// Let's inspect using Three.js GLTFLoader in Node if possible, or read the node matrices
// Let's compute node transforms directly using THREE.Matrix4!
const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonLen = buf.readUInt32LE(12);
const jsonBuf = buf.slice(20, 20 + jsonLen);
const gltf = JSON.parse(jsonBuf.toString('utf8'));

function getNodeMatrix(n) {
  const m = new THREE.Matrix4();
  if (n.matrix) {
    m.fromArray(n.matrix);
  } else {
    const pos = n.translation ? new THREE.Vector3().fromArray(n.translation) : new THREE.Vector3();
    const rot = n.rotation ? new THREE.Quaternion().fromArray(n.rotation) : new THREE.Quaternion();
    const scl = n.scale ? new THREE.Vector3().fromArray(n.scale) : new THREE.Vector3(1, 1, 1);
    m.compose(pos, rot, scl);
  }
  return m;
}

// Compute world matrix for each node in gltf
const worldMatrices = new Map();
function computeWorld(idx, parentMat = new THREE.Matrix4()) {
  const n = gltf.nodes[idx];
  const local = getNodeMatrix(n);
  const world = parentMat.clone().multiply(local);
  worldMatrices.set(idx, world);
  if (n.children) {
    for (const c of n.children) {
      computeWorld(c, world);
    }
  }
}
computeWorld(0);

// Let's find node 9 'vertStab_2'
const stabMat = worldMatrices.get(9);
const stabPos = new THREE.Vector3();
stabMat.decompose(stabPos, new THREE.Quaternion(), new THREE.Vector3());
console.log('vertStab_2 raw world pos in glb:', stabPos);

// In modelLoader:
// innerGroup has rotation: [0, -Math.PI * 0.5, 0]
const cfgRot = new THREE.Euler(0, -Math.PI * 0.5, 0);
const innerMat = new THREE.Matrix4().makeRotationFromEuler(cfgRot);
const stabInInner = stabPos.clone().applyMatrix4(innerMat);
console.log('vertStab_2 with [0, -PI/2, 0]:', stabInInner);
