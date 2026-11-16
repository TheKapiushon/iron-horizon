import * as THREE from 'three';
import fs from 'fs';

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

// Find nodes by name
let noseGearIdx = -1, topDoorIdx = -1, vertStabIdx = -1;
gltf.nodes.forEach((n, i) => {
  if (n.name === 'noseGear_45') noseGearIdx = i;
  if (n.name === 'topLiftDoor_29') topDoorIdx = i;
  if (n.name === 'vertStab_2') vertStabIdx = i;
});

console.log('Indices:', { noseGearIdx, topDoorIdx, vertStabIdx });

// In modelLoader:
// innerGroup rotation is [0, -Math.PI * 0.5, 0]
const cfgRot = new THREE.Euler(0, -Math.PI * 0.5, 0);
const innerMat = new THREE.Matrix4().makeRotationFromEuler(cfgRot);

function getPos(idx) {
  const m = worldMatrices.get(idx);
  const p = new THREE.Vector3();
  m.decompose(p, new THREE.Quaternion(), new THREE.Vector3());
  const transformed = p.clone().applyMatrix4(innerMat);
  return { raw: p, transformed };
}

console.log('noseGear_45 (BELLY):', getPos(noseGearIdx));
console.log('topLiftDoor_29 (TOP):', getPos(topDoorIdx));
console.log('vertStab_2 (TAIL FIN):', getPos(vertStabIdx));
