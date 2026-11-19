import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9427;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_diag_46_3';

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

  // In the page context, modelLab is available on window.modelLab!
  const expr = `(async () => {
    try {
      const lab = window.modelLab;
      if (!lab) return { error: 'window.modelLab not found' };

      // We can also access modelLoader through window.modelLab
      // Wait until lab finishes loading or inspect lab.modelRegistry
      const registry = lab.modelRegistry;
      const results = [];

      // Also get raw catalog from window.modelLab
      const catalog = (await import('/src/render/modelConfig.js')).MODEL_CATALOG.models;
      const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;

      for (const [id, m] of Object.entries(catalog)) {
        const item = {
          id,
          name: m.name,
          category: m.category,
          path: m.runtimePath || m.path,
          status: 'UNKNOWN',
          error: null,
          triangles: 0,
          rawDimensions: null,
          assumedRotation: m.rotation || [0, 0, 0],
          scale: m.scale,
          hasProceduralFlag: !!m.proceduralFallback
        };

        try {
          const resp = await fetch(encodeURI(item.path));
          if (!resp.ok) {
            item.status = 'FAILED';
            item.error = '404 NOT FOUND (' + resp.status + ')';
            results.push(item);
            continue;
          }
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('text/html')) {
            item.status = 'FAILED';
            item.error = '404 SPA HTML fallback';
            results.push(item);
            continue;
          }

          // Directly load GLB bypassing proceduralFallback flag
          const gltf = await modelLoader.loadGLB(item.path);
          if (!gltf || !gltf.scene) {
            item.status = 'FAILED';
            item.error = 'Empty scene';
            results.push(item);
            continue;
          }

          item.status = 'LOADED';
          let tris = 0;
          let meshCount = 0;
          gltf.scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              meshCount++;
              const geo = node.geometry;
              tris += geo.index ? geo.index.count / 3 : (geo.attributes.position ? geo.attributes.position.count / 3 : 0);
            }
          });
          item.triangles = Math.round(tris);
          item.meshCount = meshCount;

          // Compute raw box
          const b = new (lab.camera.constructor.name === 'PerspectiveCamera' ? window.modelLab.scene.children[0].constructor : Object)();
          // Or compute box via standard Box3 from an existing object
          const helper = lab.modelsGroup; // three object
          // Compute bounding box using modelLoader or custom function:
          let minX = Infinity, minY = Infinity, minZ = Infinity;
          let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

          gltf.scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
              const bbox = node.geometry.boundingBox;
              if (bbox) {
                // transform points
                const v = bbox.min.clone().applyMatrix4(node.matrixWorld);
                minX = Math.min(minX, bbox.min.x);
                minY = Math.min(minY, bbox.min.y);
                minZ = Math.min(minZ, bbox.min.z);
                maxX = Math.max(maxX, bbox.max.x);
                maxY = Math.max(maxY, bbox.max.y);
                maxZ = Math.max(maxZ, bbox.max.z);
              }
            }
          });

          item.rawDimensions = {
            dx: Number((maxX - minX).toFixed(2)),
            dy: Number((maxY - minY).toFixed(2)),
            dz: Number((maxZ - minZ).toFixed(2))
          };

        } catch (err) {
          item.status = 'FAILED';
          item.error = err.message || String(err);
        }

        results.push(item);
      }

      return results;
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
  fs.writeFileSync('scripts/model_diagnosis_report.json', JSON.stringify(val, null, 2));
  console.log('Result saved. Count:', Array.isArray(val) ? val.length : val);

  ws.close();
  chrome.kill();
}

main().catch(console.error);
