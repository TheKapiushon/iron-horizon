import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const realDims = JSON.parse(fs.readFileSync('data/real_dimensions.json', 'utf-8')).models;
const catalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8'));
const models = catalog.models;

async function calibrate() {
  const loader = new GLTFLoader();
  const report = {};

  for (const [id, m] of Object.entries(models)) {
    const real = realDims[id];
    if (!real) {
      console.warn(`No real dimensions for ${id}`);
      continue;
    }

    if (m.isPlaceholder || !m.runtimePath) {
      report[id] = {
        status: 'MISSING_SOURCE',
        reason: 'File not provided in assets/models'
      };
      continue;
    }

    let filePath = path.join(process.cwd(), 'public', m.runtimePath.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      filePath = path.join(process.cwd(), m.runtimePath.replace(/^\//, ''));
    }
    if (!fs.existsSync(filePath)) {
      filePath = path.join(process.cwd(), 'assets', 'runtime_models', m.runtimePath.replace(/^\/models\/runtime\//, ''));
    }
    if (!fs.existsSync(filePath)) {
      report[id] = {
        status: 'MISSING_FILE',
        reason: `File ${filePath} not found`
      };
      continue;
    }

    try {
      const buffer = fs.readFileSync(filePath);
      const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
      const gltf = await new Promise((res, rej) => loader.parse(arrayBuffer, '', res, rej));
      const root = gltf.scene || gltf.scenes[0];

      // Test possible 90-degree rotations to find the orientation where:
      // Z is aligned with real length, X is aligned with real width/wingspan, Y is aligned with real height
      const rotations = [
        [0, 0, 0],
        [0, Math.PI * 0.5, 0],
        [0, -Math.PI * 0.5, 0],
        [0, Math.PI, 0],
        [Math.PI * 0.5, 0, 0],
        [-Math.PI * 0.5, 0, 0],
        [Math.PI * 0.5, Math.PI * 0.5, 0],
        [Math.PI * 0.5, -Math.PI * 0.5, 0],
        [-Math.PI * 0.5, Math.PI * 0.5, 0],
        [-Math.PI * 0.5, -Math.PI * 0.5, 0]
      ];

      // Find the best rotation and scale
      let bestRot = [0, 0, 0];
      let bestScale = 1.0;
      let bestDiff = Infinity;
      let bestDims = { x: 0, y: 0, z: 0 };
      let bestPivot = [0, 0, 0];
      let bestGroundOffset = 0;

      // Real target dimensions: width (X), height (Y), length (Z)
      const targetX = real.width;
      const targetY = real.height;
      const targetZ = real.length;

      for (const rot of rotations) {
        const testGroup = new THREE.Group();
        const clone = root.clone(true);
        testGroup.rotation.set(rot[0], rot[1], rot[2]);
        testGroup.add(clone);
        testGroup.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(testGroup);
        const rawSize = new THREE.Vector3();
        box.getSize(rawSize);

        // Longest raw axis
        const rawMax = Math.max(rawSize.x, rawSize.y, rawSize.z);
        const realMax = Math.max(real.length, real.width, real.height);
        const scale = realMax / rawMax;

        // Scaled dimensions
        const scaledX = rawSize.x * scale;
        const scaledY = rawSize.y * scale;
        const scaledZ = rawSize.z * scale;

        // Difference against real targets (length along Z, width along X, height along Y)
        const diff = Math.abs(scaledX - targetX) / targetX +
                     Math.abs(scaledZ - targetZ) / targetZ;

        if (diff < bestDiff) {
          bestDiff = diff;
          bestRot = rot;
          bestScale = scale;
          bestDims = { x: scaledX, y: scaledY, z: scaledZ };

          const center = new THREE.Vector3();
          box.getCenter(center);
          bestPivot = [-center.x, -center.y, -center.z];
          bestGroundOffset = box.min.y;
        }
      }

      // Check second dimension error
      const lenError = Math.abs(bestDims.z - real.length) / real.length;
      const widthError = Math.abs(bestDims.x - real.width) / real.width;
      const heightError = Math.abs(bestDims.y - real.height) / real.height;

      const secondError = Math.min(lenError, widthError);
      const isPass = (lenError <= 0.10 && widthError <= 0.10) || secondError <= 0.10;

      report[id] = {
        status: isPass ? 'PASS' : 'FLAGGED_DIMENSION',
        real: real,
        measured: {
          length: Number(bestDims.z.toFixed(2)),
          width: Number(bestDims.x.toFixed(2)),
          height: Number(bestDims.y.toFixed(2))
        },
        errorPct: {
          length: Number((lenError * 100).toFixed(1)),
          width: Number((widthError * 100).toFixed(1)),
          height: Number((heightError * 100).toFixed(1))
        },
        recommendedScale: Number(bestScale.toFixed(6)),
        recommendedRotation: bestRot,
        recommendedPivot: bestPivot.map(v => Number(v.toFixed(3))),
        recommendedGroundOffset: Number(bestGroundOffset.toFixed(3))
      };
    } catch (e) {
      report[id] = {
        status: 'ERROR',
        error: e.message
      };
    }
  }

  fs.writeFileSync('scripts/calibration_report.json', JSON.stringify(report, null, 2));
  console.log('Saved calibration report to scripts/calibration_report.json');
}

calibrate();
