import * as THREE from 'three';
import fs from 'fs';

const buf = fs.readFileSync('public/models/Fighter.glb');
const jsonLen = buf.readUInt32LE(12);
const jsonBuf = buf.slice(20, 20 + jsonLen);
const gltf = JSON.parse(jsonBuf.toString('utf8'));
const binBuf = buf.slice(20 + jsonLen + 8);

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

// Read mesh vertices from accessor
function getPositions(meshIdx) {
  const mesh = gltf.meshes[meshIdx];
  const prim = mesh.primitives[0];
  const accIdx = prim.attributes.POSITION;
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  const offset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  const floatArr = new Float32Array(binBuf.buffer, binBuf.byteOffset + offset, count * 3);
  const pts = [];
  for (let i = 0; i < count; i++) {
    pts.push(new THREE.Vector3(floatArr[i * 3], floatArr[i * 3 + 1], floatArr[i * 3 + 2]));
  }
  return pts;
}

// Node 10 has mesh 4 (vertStab)
const stabPts = getPositions(4);
const n10Mat = worldMatrices.get(10);
const innerMat = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -Math.PI * 0.5, 0));
const finalMat = innerMat.clone().multiply(n10Mat);

let minY = Infinity, maxY = -Infinity;
for (const p of stabPts) {
  const wp = p.clone().applyMatrix4(finalMat);
  if (wp.y < minY) minY = wp.y;
  if (wp.y > maxY) maxY = wp.y;
}
console.log('vertStab Y range in innerGroup:', { minY, maxY });

// Also check cockpit canopy (Node 4 Object_4 or Node 247 Cube.002_99 etc)
// Let's check Node 4 Object_4 (fuselage)
const fusePts = getPositions(0);
const n4Mat = worldMatrices.get(4);
const finalFuse = innerMat.clone().multiply(n4Mat);
let fMinY = Infinity, fMaxY = -Infinity;
for (const p of fusePts) {
  const wp = p.clone().applyMatrix4(finalFuse);
  if (wp.y < fMinY) fMinY = wp.y;
  if (wp.y > fMaxY) fMaxY = wp.y;
}
console.log('fuselage Y range in innerGroup:', { fMinY, fMaxY });
