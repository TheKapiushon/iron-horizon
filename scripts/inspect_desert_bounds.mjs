import fs from 'fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Polyfill for Node
globalThis.self = globalThis;

const loader = new GLTFLoader();
const buf = fs.readFileSync('D:/IronHorizon/public/models/maps/desert_map.glb');
loader.parse(buf.buffer, '', (gltf) => {
  const model = gltf.scene;
  const box = new THREE.Box3().setFromObject(model);
  console.log('Raw model box:', box.min, box.max);
  model.scale.set(100, 100, 100);
  model.position.set(267, 0, -182);
  model.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(model);
  console.log('Scaled model box with offset:', scaledBox.min, scaledBox.max);
});
