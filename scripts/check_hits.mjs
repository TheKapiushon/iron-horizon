import fs from 'fs';
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { getTerrainHeight, setActiveTerrainMap } from '../src/core/terrain.js';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

setActiveTerrainMap('desert_outpost');
const buf = fs.readFileSync('assets/maps/new_map.glb');
const jsonChunkLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonChunkLen));
const binDataOffset = 20 + jsonChunkLen + 8;

function getBufferData(accIdx) {
  const acc = gltf.accessors[accIdx];
  const bv = gltf.bufferViews[acc.bufferView];
  return new Float32Array(buf.buffer, buf.byteOffset + binDataOffset + (bv.byteOffset||0) + (acc.byteOffset||0), acc.count*3);
}

const m0 = new THREE.Matrix4().fromArray(gltf.nodes[0].matrix);
const geo = new THREE.BufferGeometry();
const pos = getBufferData(gltf.meshes[0].primitives[0].attributes.POSITION);
geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
const idxAcc = gltf.accessors[gltf.meshes[0].primitives[0].indices];
const bv = gltf.bufferViews[idxAcc.bufferView];
geo.setIndex(new THREE.BufferAttribute(new Uint32Array(buf.buffer, buf.byteOffset + binDataOffset + (bv.byteOffset||0) + (idxAcc.byteOffset||0), idxAcc.count), 1));
geo.applyMatrix4(m0);
geo.computeBoundsTree();

const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
m.scale.set(100, 100, 100);
m.position.set(267, 0, -182);
m.updateMatrixWorld(true);

const rc = new THREE.Raycaster();
let seed = 42;
function random() {
  seed = (seed * 9301 + 49297) % 233280;
  return seed / 233280;
}

let matchCount = 0, tested = 0;
for(let i=0; i<500; i++) {
  const angle = random()*Math.PI*2, dist = random()*2200;
  const x = Math.cos(angle)*dist, z = Math.sin(angle)*dist;
  rc.set(new THREE.Vector3(x, 600, z), new THREE.Vector3(0, -1, 0));
  const hits = rc.intersectObject(m, false);
  if(hits.length > 0) {
    tested++;
    const hGrid = getTerrainHeight(x, z);
    const bestHit = hits.find(h => Math.abs(h.point.y - hGrid) < 0.50);
    if(bestHit) matchCount++;
    else console.log('Mismatch at', Math.round(x), Math.round(z), 'hGrid:', hGrid.toFixed(2), 'hits:', hits.map(h => h.point.y.toFixed(2)));
  }
}
console.log({ tested, matchCount, passRate: (matchCount/tested*100).toFixed(1) + '%' });
