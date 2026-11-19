import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9431;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_orient_deep2';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1920,1080',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  const ws = new WebSocket(targetList[0].webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Runtime.enable');
  await send('Page.enable');

  await sleep(4000);

  const expr = `(async () => {
    try {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const catalogModule = await import('/src/render/modelConfig.js');
      const catalog = catalogModule.MODEL_CATALOG.models;
      const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;

      const profile = [];

      for (const [id, m] of Object.entries(catalog)) {
        const path = m.runtimePath || m.path;
        try {
          const resp = await fetch(encodeURI(path));
          if (!resp.ok) {
            profile.push({ id, status: 'BROKEN', error: '404' });
            continue;
          }
          const gltf = await modelLoader.loadGLB(path);
          if (!gltf || !gltf.scene) {
            profile.push({ id, status: 'BROKEN', error: 'Empty scene' });
            continue;
          }

          const scene = gltf.scene;

          // Compute raw vertex distribution along X, Y, Z
          let xMin = Infinity, xMax = -Infinity;
          let yMin = Infinity, yMax = -Infinity;
          let zMin = Infinity, zMax = -Infinity;

          const points = [];
          scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              const pos = node.geometry.attributes.position;
              if (pos) {
                node.updateWorldMatrix(true, false);
                for (let i = 0; i < pos.count; i += 4) {
                  const pt = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                  pt.applyMatrix4(node.matrixWorld);
                  points.push(pt);
                  xMin = Math.min(xMin, pt.x); xMax = Math.max(xMax, pt.x);
                  yMin = Math.min(yMin, pt.y); yMax = Math.max(yMax, pt.y);
                  zMin = Math.min(zMin, pt.z); zMax = Math.max(zMax, pt.z);
                }
              }
            }
          });

          const dx = xMax - xMin;
          const dy = yMax - yMin;
          const dz = zMax - zMin;

          // For the dominant horizontal axes (between X, Y, Z):
          // In some Blender exports, Z is UP (so dZ is height), Y is forward, X is span.
          // In standard glTF, Y is UP, Z is depth/length, X is width.
          // Let's identify which axis is vertical UP (height):
          // Height is almost always the smallest dimension (height < width and height < length).
          let upAxis = 'Y';
          let forwardCandidate1 = 'Z';
          let forwardCandidate2 = 'X';

          if (dy < dx && dy < dz) {
            upAxis = 'Y'; // Standard Three.js / glTF
          } else if (dz < dx && dz < dy) {
            upAxis = 'Z'; // Blender Z-up export
          } else if (dx < dy && dx < dz) {
            upAxis = 'X';
          }

          // Let's analyze current config.rotation
          const currentRot = m.rotation || [0, 0, 0];
          const testGroup = new THREE.Group();
          const clone = scene.clone();
          testGroup.rotation.set(currentRot[0], currentRot[1], currentRot[2]);
          testGroup.add(clone);
          testGroup.updateMatrixWorld(true);

          // In testGroup, evaluate points in transformed space
          let txMin = Infinity, txMax = -Infinity;
          let tyMin = Infinity, tyMax = -Infinity;
          let tzMin = Infinity, tzMax = -Infinity;

          // We slice transformed points along Z into 5 segments:
          // Front (highest Z), Mid-Front, Center, Mid-Rear, Rear (lowest Z)
          const transPoints = [];
          for (let i = 0; i < points.length; i += 2) {
            const tp = points[i].clone().applyEuler(new THREE.Euler(currentRot[0], currentRot[1], currentRot[2]));
            transPoints.push(tp);
            txMin = Math.min(txMin, tp.x); txMax = Math.max(txMax, tp.x);
            tyMin = Math.min(tyMin, tp.y); tyMax = Math.max(tyMax, tp.y);
            tzMin = Math.min(tzMin, tp.z); tzMax = Math.max(tzMax, tp.z);
          }

          const tLen = tzMax - tzMin;
          const tWidth = txMax - txMin;
          const tHeight = tyMax - tyMin;

          // Cross-sectional width at positive Z end (supposed nose) vs negative Z end (supposed tail):
          // Planes & ships are pointy at the nose/bow (narrow width) and wider at the wing/stern!
          // Tanks have a gun barrel extending forward at one end (very narrow width at the tip)!
          let posZEndWidth = 0, negZEndWidth = 0;
          let posZPoints = [], negZPoints = [];
          const margin = tLen * 0.15; // 15% end slices

          for (const tp of transPoints) {
            if (tp.z > tzMax - margin) posZPoints.push(tp);
            if (tp.z < tzMin + margin) negZPoints.push(tp);
          }

          if (posZPoints.length > 0) {
            const minX = Math.min(...posZPoints.map(p => p.x));
            const maxX = Math.max(...posZPoints.map(p => p.x));
            posZEndWidth = maxX - minX;
          }
          if (negZPoints.length > 0) {
            const minX = Math.min(...negZPoints.map(p => p.x));
            const maxX = Math.max(...negZPoints.map(p => p.x));
            negZEndWidth = maxX - minX;
          }

          // Height of vertical tail fin vs nose:
          // In aircraft, vertical tail fin reaches high Y at the REAR, while nose is low Y!
          let posZMaxY = -Infinity, negZMaxY = -Infinity;
          for (const tp of posZPoints) posZMaxY = Math.max(posZMaxY, tp.y);
          for (const tp of negZPoints) negZMaxY = Math.max(negZMaxY, tp.y);

          profile.push({
            id,
            status: 'LOADED',
            force: m.force,
            category: m.category,
            currentRotDeg: currentRot.map(r => Math.round(r * 180 / Math.PI)),
            rawSize: { dx: Number(dx.toFixed(2)), dy: Number(dy.toFixed(2)), dz: Number(dz.toFixed(2)) },
            upAxis,
            transSize: { width: Number(tWidth.toFixed(2)), height: Number(tHeight.toFixed(2)), length: Number(tLen.toFixed(2)) },
            posZEndWidth: Number(posZEndWidth.toFixed(2)),
            negZEndWidth: Number(negZEndWidth.toFixed(2)),
            posZMaxY: Number(posZMaxY.toFixed(2)),
            negZMaxY: Number(negZMaxY.toFixed(2)),
            // A model is aligned if length is along Z (tLen > tWidth * 0.9 or B-2 flying wing)
            // AND nose is pointy/barrel (posZEndWidth < negZEndWidth, or posZMaxY < negZMaxY for planes with vertical tails)
          });

        } catch (e) {
          profile.push({ id, status: 'BROKEN', error: e.message });
        }
      }

      return profile;
    } catch (err) {
      return { error: err.message };
    }
  })()`;

  const evalRes = await send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true
  });

  const val = evalRes.result.value;
  fs.writeFileSync('scripts/model_profile_analysis.json', JSON.stringify(val, null, 2));
  console.log('Saved model profile analysis.');

  ws.close();
  chrome.kill();
}

main().catch(console.error);
