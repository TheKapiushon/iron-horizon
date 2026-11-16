import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';

// Setup basic environment for Three.js in Node
const loader = new GLTFLoader();
const glbBuffer = fs.readFileSync('public/models/Fighter.glb');

loader.parse(glbBuffer.buffer, '', (gltf) => {
  const scene = gltf.scene;

  // Let's compute raw bounding box
  const rawBox = new THREE.Box3().setFromObject(scene);
  console.log('Raw Bounding Box:');
  console.log('Min:', rawBox.min);
  console.log('Max:', rawBox.max);
  console.log('Size:', new THREE.Vector3().subVectors(rawBox.max, rawBox.min));

  // Now let's apply the transform from units.json:
  // modelScale: 0.22, modelRotation: [0, -1.570796, 0], modelOffset: [0, 0, 0]
  const container = new THREE.Group();
  scene.scale.set(0.22, 0.22, 0.22);
  scene.rotation.set(0, -Math.PI * 0.5, 0);
  container.add(scene);
  container.updateMatrixWorld(true);

  const transformedBox = new THREE.Box3().setFromObject(container);
  console.log('\nTransformed Bounding Box (scale=0.22, rotY=-PI/2):');
  console.log('Min:', transformedBox.min);
  console.log('Max:', transformedBox.max);
  const size = new THREE.Vector3().subVectors(transformedBox.max, transformedBox.min);
  console.log('Size (Width x Height x Length):', size);

  // Traverse meshes to find wing and fuselage extremities
  console.log('\nMesh parts and positions:');
  scene.traverse(child => {
    if (child.isMesh && child.geometry) {
      child.geometry.computeBoundingBox();
      const b = new THREE.Box3().copy(child.geometry.boundingBox).applyMatrix4(child.matrixWorld);
      if (child.name.toLowerCase().includes('wing') || child.name.toLowerCase().includes('fuselage') || child.name.toLowerCase().includes('body')) {
        console.log(`- ${child.name}: min=[${b.min.x.toFixed(2)}, ${b.min.y.toFixed(2)}, ${b.min.z.toFixed(2)}] max=[${b.max.x.toFixed(2)}, ${b.max.y.toFixed(2)}, ${b.max.z.toFixed(2)}]`);
      }
    }
  });

}, (err) => {
  console.error('Failed to parse GLB:', err);
});
