import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';

globalThis.self = globalThis;

const loader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
// Node doesn't run wasm draco directly without wasm wrappers, but let's check uncompressed source if any or check GLB
const rawPath = 'public/models/runtime/USA/USA-Tanks/leopard_2a7v.glb';
if (fs.existsSync(rawPath)) {
  const buf = fs.readFileSync(rawPath);
  loader.parse(buf.buffer, '', (gltf) => {
    const box = new THREE.Box3().setFromObject(gltf.scene);
    console.log('leopard_2a7v raw bounds:', box.min, box.max);
    console.log('Center:', box.getCenter(new THREE.Vector3()));
    console.log('Size:', box.getSize(new THREE.Vector3()));
  }, (err) => console.error('Parse err:', err));
} else {
  console.log('rawPath does not exist:', rawPath);
}
