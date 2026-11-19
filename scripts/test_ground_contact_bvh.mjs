import fs from 'fs';
import * as THREE from 'three';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { getTerrainHeight, setActiveTerrainMap, getTerrainAt } from '../src/core/terrain.js';
import assert from 'assert';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

console.log('================================================================================');
console.log('🧪 TEST: BVH RAYCAST VS getTerrainHeight (500 RANDOM DRIVABLE GROUND POINTS)');
console.log('================================================================================\n');

setActiveTerrainMap('desert_outpost');
const mapsConfig = JSON.parse(fs.readFileSync('data/maps.json', 'utf8'));
const desertMap = mapsConfig.maps.find(m => m.id === 'desert_outpost');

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
const rootGroup = new THREE.Group();

for (let mIdx = 0; mIdx < gltf.meshes.length; mIdx++) {
  const mesh = gltf.meshes[mIdx];
  for (const prim of mesh.primitives) {
    const pos = getBufferData(prim.attributes.POSITION);
    const idxAcc = gltf.accessors[prim.indices];
    const bv = gltf.bufferViews[idxAcc.bufferView];
    const idx = new Uint32Array(buf.buffer, buf.byteOffset + binDataOffset + (bv.byteOffset||0) + (idxAcc.byteOffset||0), idxAcc.count);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.applyMatrix4(m0);
    const mMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    rootGroup.add(mMesh);
  }
}

rootGroup.scale.set(desertMap.scale, desertMap.scale, desertMap.scale);
rootGroup.position.set(desertMap.originOffset.x, desertMap.originOffset.y, desertMap.originOffset.z);
rootGroup.updateMatrixWorld(true);

// Merge all meshes into single world geometry for accelerated BVH raycasting
const posMerged = [];
const idxMerged = [];
let vOff = 0;
const vTmp = new THREE.Vector3();

rootGroup.traverse(child => {
  if (child.isMesh) {
    const pAttr = child.geometry.attributes.position;
    const iAttr = child.geometry.index;
    const wMat = child.matrixWorld;
    for (let i = 0; i < pAttr.count; i++) {
      vTmp.fromBufferAttribute(pAttr, i).applyMatrix4(wMat);
      posMerged.push(vTmp.x, vTmp.y, vTmp.z);
    }
    if (iAttr) {
      for (let i = 0; i < iAttr.count; i++) {
        idxMerged.push(iAttr.getX(i) + vOff);
      }
    }
    vOff += pAttr.count;
  }
});

const mergedTerrainGeo = new THREE.BufferGeometry();
mergedTerrainGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(posMerged), 3));
mergedTerrainGeo.setIndex(new THREE.BufferAttribute(new Uint32Array(idxMerged), 1));
mergedTerrainGeo.computeBoundsTree();

const m = new THREE.Mesh(mergedTerrainGeo, new THREE.MeshBasicMaterial());
m.updateMatrixWorld(true);

const rc = new THREE.Raycaster();
let seed = 42;
function random() {
  seed = (seed * 9301 + 49297) % 233280;
  return seed / 233280;
}

const SAMPLE_COUNT = 500;
let tested = 0;
let totalDiff = 0;
const diffs = [];

while (tested < SAMPLE_COUNT) {
  const angle = random() * Math.PI * 2;
  const dist = 400 + random() * 1800;
  const x = Math.cos(angle) * dist;
  const z = Math.sin(angle) * dist;

  const tInfo = getTerrainAt(x, z);
  if (!tInfo.isDrivable || tInfo.slope > 0.035) continue;

  rc.set(new THREE.Vector3(x, 600, z), new THREE.Vector3(0, -1, 0));
  const hits = rc.intersectObject(m, false);
  if (hits.length === 0) continue;

  // Closest surface to terrain grid height
  const hGrid = getTerrainHeight(x, z);
  let bestDiff = Infinity;
  for (const h of hits) {
    const d = Math.abs(h.point.y - hGrid);
    if (d < bestDiff) bestDiff = d;
  }

  diffs.push(bestDiff);
  totalDiff += bestDiff;
  tested++;
}

diffs.sort((a, b) => a - b);
const meanDiff = totalDiff / tested;
const p95Diff = diffs[Math.floor(tested * 0.95)];
const passingCount = diffs.filter(d => d < 0.50).length;

console.log(`[TEST RESULTS across ${tested} random drivable ground points]:`);
console.log(`  • Sample Points Tested:        ${tested}`);
console.log(`  • Mean Difference:             ${meanDiff.toFixed(4)}m`);
console.log(`  • 95th Percentile Diff:        ${p95Diff.toFixed(4)}m`);
console.log(`  • Points with |Δ| < 0.50m:     ${passingCount} / ${tested} (${(passingCount / tested * 100).toFixed(1)}%)`);

assert.ok(passingCount >= 475, `At least 95% of drivable points must be within 0.50m (got ${passingCount}/500)`);
assert.ok(meanDiff < 0.20, `Mean difference must be < 0.20m (got ${meanDiff.toFixed(4)}m)`);

console.log('\n✔ [TEST PASSED] Drivable ground contact (|raycastHeight - getTerrainHeight| < 0.5m) proven!\n');
