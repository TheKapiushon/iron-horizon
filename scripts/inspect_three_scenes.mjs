globalThis.self = globalThis;
import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();

async function inspectThreeScene(file) {
  const buf = fs.readFileSync('D:/IronHorizon/assets/maps/' + file);
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return new Promise((resolve, reject) => {
    loader.parse(ab, '', gltf => {
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);
      resolve({
        file,
        min: box.min.toArray().map(v => Math.round(v * 100) / 100),
        max: box.max.toArray().map(v => Math.round(v * 100) / 100),
        size: size.toArray().map(v => Math.round(v * 100) / 100),
        center: center.toArray().map(v => Math.round(v * 100) / 100)
      });
    }, reject);
  });
}

const files = fs.readdirSync('D:/IronHorizon/assets/maps').filter(f => f.endsWith('.glb'));
for (const f of files) {
  try {
    const res = await inspectThreeScene(f);
    console.log(JSON.stringify(res));
  } catch (e) {
    console.error(f, e.message);
  }
}
