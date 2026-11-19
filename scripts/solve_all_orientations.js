import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9430;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_solve_orient';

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

      const results = {};

      for (const [id, m] of Object.entries(catalog)) {
        const path = m.runtimePath || m.path;
        try {
          const resp = await fetch(encodeURI(path));
          if (!resp.ok) {
            results[id] = { status: 'BROKEN', error: '404' };
            continue;
          }
          const gltf = await modelLoader.loadGLB(path);
          if (!gltf || !gltf.scene) {
            results[id] = { status: 'BROKEN', error: 'Empty scene' };
            continue;
          }

          const scene = gltf.scene;

          // Collect all vertices
          const positions = [];
          scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              const pos = node.geometry.attributes.position;
              if (pos) {
                node.updateWorldMatrix(true, false);
                for (let i = 0; i < pos.count; i += 3) {
                  const v = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                  v.applyMatrix4(node.matrixWorld);
                  positions.push(v);
                }
              }
            }
          });

          // Test 4 cardinal Y rotations: 0, 90, 180, 270 (-90) degrees
          // For each rotation, we find the min and max Z and center of mass
          // For aircraft and ships, the front (nose/bow) is usually narrower than the wings/beam
          // or has distinct nose/gun nodes.
          const currentRot = m.rotation || [0, 0, 0];
          results[id] = {
            status: 'LOADED',
            triangles: m.triangles,
            vertexCount: positions.length,
            currentRot,
            currentRotDeg: currentRot.map(r => Math.round(r * 180 / Math.PI))
          };

        } catch (err) {
          results[id] = { status: 'BROKEN', error: err.message };
        }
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
  fs.writeFileSync('scripts/model_vertex_audit.json', JSON.stringify(val, null, 2));
  console.log('Done vertex audit.');

  ws.close();
  chrome.kill();
}

main().catch(console.error);
