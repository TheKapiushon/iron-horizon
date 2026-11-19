import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9429;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_orient_deep';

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
      const lab = window.modelLab;
      const THREE = await import('/node_modules/three/build/three.module.js');
      const catalogModule = await import('/src/render/modelConfig.js');
      const catalog = catalogModule.MODEL_CATALOG.models;
      const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;

      const report = [];

      for (const [id, m] of Object.entries(catalog)) {
        const item = {
          id,
          name: m.name,
          category: m.category,
          force: m.force,
          path: m.runtimePath || m.path,
          status: 'LOADED',
          error: null,
          currentRotation: m.rotation || [0, 0, 0],
          rawBox: null,
          transformedBox: null,
          noseEstimateZ: null,
          tailEstimateZ: null,
          isPointingForward: true, // +Z
          recommendedRotation: m.rotation || [0, 0, 0],
          notes: ''
        };

        try {
          const resp = await fetch(encodeURI(item.path));
          if (!resp.ok) {
            item.status = 'BROKEN';
            item.error = '404 NOT FOUND';
            report.push(item);
            continue;
          }

          const gltf = await modelLoader.loadGLB(item.path);
          if (!gltf || !gltf.scene) {
            item.status = 'BROKEN';
            item.error = 'Empty scene';
            report.push(item);
            continue;
          }

          const root = gltf.scene;

          // 1. Raw Bounding Box (before any rotation)
          const rawBox = new THREE.Box3().setFromObject(root);
          const rawSize = new THREE.Vector3();
          rawBox.getSize(rawSize);
          item.rawBox = {
            dx: Number(rawSize.x.toFixed(2)),
            dy: Number(rawSize.y.toFixed(2)),
            dz: Number(rawSize.z.toFixed(2))
          };

          // 2. Transformed Bounding Box with currently configured rotation & pivot
          const rot = m.rotation || [0, 0, 0];
          const pivot = m.pivot || [0, 0, 0];
          const group = new THREE.Group();
          const clone = root.clone(true);
          clone.position.set(pivot[0], pivot[1], pivot[2]);
          const rotGroup = new THREE.Group();
          rotGroup.rotation.set(rot[0], rot[1], rot[2]);
          rotGroup.add(clone);
          group.add(rotGroup);

          const transBox = new THREE.Box3().setFromObject(group);
          const transSize = new THREE.Vector3();
          transBox.getSize(transSize);
          item.transformedBox = {
            dx: Number(transSize.x.toFixed(2)),
            dy: Number(transSize.y.toFixed(2)),
            dz: Number(transSize.z.toFixed(2)),
            minZ: Number(transBox.min.z.toFixed(2)),
            maxZ: Number(transBox.max.z.toFixed(2))
          };

          // 3. Inspect semantic nodes
          let noseZSum = 0, noseCount = 0;
          let tailZSum = 0, tailCount = 0;

          group.updateMatrixWorld(true);

          group.traverse(node => {
            const name = (node.name || '').toLowerCase();
            const worldPos = new THREE.Vector3();
            node.getWorldPosition(worldPos);

            // Nose / Front clues
            if (name.includes('nose') || name.includes('cockpit') || name.includes('radome') || 
                name.includes('bow') || name.includes('cannon') || name.includes('gun') || 
                name.includes('barrel') || name.includes('front')) {
              noseZSum += worldPos.z;
              noseCount++;
            }

            // Tail / Rear clues
            if (name.includes('nozzle') || name.includes('exhaust') || name.includes('engine') || 
                name.includes('tail') || name.includes('rudder') || name.includes('stabilizer') || 
                name.includes('elevator') || name.includes('stern') || name.includes('propeller') || 
                name.includes('helipad') || name.includes('rear') || name.includes('back')) {
              tailZSum += worldPos.z;
              tailCount++;
            }
          });

          if (noseCount > 0) item.noseEstimateZ = Number((noseZSum / noseCount).toFixed(2));
          if (tailCount > 0) item.tailEstimateZ = Number((tailZSum / tailCount).toFixed(2));

          // If we have both, nose must have higher Z than tail (nose at +Z, tail at -Z)
          if (item.noseEstimateZ !== null && item.tailEstimateZ !== null) {
            item.isPointingForward = (item.noseEstimateZ > item.tailEstimateZ);
          } else {
            // Check hardpoint / nozzle catalogs as secondary source of truth
            const engines = catalogModule.enginesCatalog?.models?.[id];
            if (engines && engines.nozzles && engines.nozzles.length > 0) {
              const nz = engines.nozzles[0].position?.z ?? engines.nozzles[0].position?.[2] ?? null;
              if (nz !== null) {
                // If nozzle Z is negative, nozzle is at tail (-Z), so nose is at +Z
                item.isPointingForward = (nz < 0);
              }
            }
          }

        } catch (err) {
          item.status = 'BROKEN';
          item.error = err.message;
        }

        report.push(item);
      }

      return report;
    } catch (e) {
      return { error: e.message, stack: e.stack };
    }
  })()`;

  const evalRes = await send('Runtime.evaluate', {
    expression: expr,
    awaitPromise: true,
    returnByValue: true
  });

  const val = evalRes.result.value;
  fs.writeFileSync('scripts/model_semantic_orientation_report.json', JSON.stringify(val, null, 2));
  console.log('Semantic orientation report saved. Total:', Array.isArray(val) ? val.length : val);

  ws.close();
  chrome.kill();
}

main().catch(console.error);
