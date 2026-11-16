import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8')).models;

async function measure() {
  const results = {};
  const loader = new GLTFLoader();

  for (const [id, m] of Object.entries(modelsCatalog)) {
    if (m.isPlaceholder || !m.runtimePath) {
      results[id] = { status: 'MISSING_SOURCE' };
      continue;
    }
    const filePath = path.join(process.cwd(), m.runtimePath.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      results[id] = { status: 'FILE_NOT_FOUND', path: filePath };
      continue;
    }

    try {
      const buffer = fs.readFileSync(filePath);
      const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      const gltf = await new Promise((res, rej) => {
        loader.parse(arrayBuffer, '', res, rej);
      });

      const root = gltf.scene || gltf.scenes[0];
      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);

      const nodes = [];
      root.traverse(child => {
        if (child.name) nodes.push(child.name);
      });

      results[id] = {
        status: 'OK',
        rawSize: { x: Number(size.x.toFixed(4)), y: Number(size.y.toFixed(4)), z: Number(size.z.toFixed(4)) },
        rawCenter: { x: Number(center.x.toFixed(4)), y: Number(center.y.toFixed(4)), z: Number(center.z.toFixed(4)) },
        nodeCount: nodes.length,
        nodes: nodes.slice(0, 10)
      };
    } catch (e) {
      results[id] = { status: 'PARSE_ERROR', error: e.message };
    }
  }

  fs.writeFileSync('scripts/raw_measurements.json', JSON.stringify(results, null, 2));
  console.log('Saved raw measurements to scripts/raw_measurements.json');
}

measure();
