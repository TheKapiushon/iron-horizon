import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const modelsCatalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8')).models;
const realDims = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf-8')).models;

async function auditShips() {
  const loader = new GLTFLoader();
  const results = {};

  const shipKeys = [
    'ship',
    'arleigh_burke_destroyer',
    'admiral_gorshkov_frigate',
    'slava_class_cruiser',
    'brandenburg_class_frigate',
    'makin-island',
    'roose-type-054a_class_frigate',
    'sovremenny-class_destroyer',
    'kirov-class_cruiser',
    'steregushchiy_class_corvette',
    'uss_nimitz_cvn-68_aircraft_carrier',
    'charles_de_gaulle_aircraft_carrier'
  ];

  for (const id of shipKeys) {
    const m = modelsCatalog[id];
    const targetReal = realDims[id] || (m ? m.realDimensions : null);

    let glbPath = null;
    if (id === 'ship') {
      glbPath = 'public/models/Ship.glb';
    } else if (m && m.runtimePath) {
      glbPath = path.join('public', m.runtimePath.replace(/^\//, ''));
    }

    if (!glbPath || !fs.existsSync(glbPath)) {
      results[id] = {
        id,
        status: 'NO_GLB_FILE',
        glbPath,
        targetReal,
        note: 'Model uses procedural fallback in unitMesh.js'
      };
      continue;
    }

    try {
      const buf = fs.readFileSync(glbPath);
      const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      const gltf = await new Promise((res, rej) => loader.parse(arrayBuffer, '', res, rej));
      const root = gltf.scene || gltf.scenes[0];

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      const center = new THREE.Vector3();
      box.getCenter(center);

      // Check primary axes: length is typically the largest dimension
      const dims = [
        { axis: 'X', size: size.x },
        { axis: 'Y', size: size.y },
        { axis: 'Z', size: size.z }
      ].sort((a, b) => b.size - a.size);

      const rawLength = dims[0].size;
      const rawLengthAxis = dims[0].axis;
      const rawHeightAxis = dims[1].axis;
      const rawWidthAxis = dims[2].axis;

      // Recommended scale to match target length from real_dimensions.json
      const desiredLength = (targetReal && targetReal.length) || 150.0;
      const recommendedScale = desiredLength / rawLength;

      // Check current scale in models.json
      const currentScale = (m && m.scale) || 1.0;
      const currentScaledLength = rawLength * currentScale;

      results[id] = {
        id,
        status: 'OK',
        glbPath,
        rawBounds: {
          min: { x: +box.min.x.toFixed(3), y: +box.min.y.toFixed(3), z: +box.min.z.toFixed(3) },
          max: { x: +box.max.x.toFixed(3), y: +box.max.y.toFixed(3), z: +box.max.z.toFixed(3) },
          size: { x: +size.x.toFixed(3), y: +size.y.toFixed(3), z: +size.z.toFixed(3) },
          center: { x: +center.x.toFixed(3), y: +center.y.toFixed(3), z: +center.z.toFixed(3) }
        },
        rawLengthAxis,
        rawLength: +rawLength.toFixed(3),
        targetRealLength: desiredLength,
        currentScale,
        currentScaledLength: +currentScaledLength.toFixed(2),
        recommendedScale: Number(recommendedScale.toPrecision(6))
      };
    } catch (e) {
      results[id] = { id, status: 'LOAD_ERROR', glbPath, error: e.message };
    }
  }

  console.log(JSON.stringify(results, null, 2));
}

auditShips().catch(console.error);
