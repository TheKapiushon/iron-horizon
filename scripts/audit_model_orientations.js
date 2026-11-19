import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9428;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_orient_audit';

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

  await sleep(3500);

  const expr = `(async () => {
    try {
      const modelsModule = await import('/src/render/modelConfig.js');
      const modelLoaderModule = await import('/src/render/modelLoader.js');
      const catalog = modelsModule.MODEL_CATALOG.models;
      const modelLoader = modelLoaderModule.modelLoader;

      const report = [];

      for (const [id, m] of Object.entries(catalog)) {
        const item = {
          id,
          name: m.name,
          category: m.category,
          path: m.runtimePath || m.path,
          status: 'LOADED',
          error: null,
          assumedRotation: m.rotation || [0, 0, 0],
          rawNoseAxis: null,
          rawUpAxis: null,
          effectiveForwardAxis: '+Z',
          isReversed: false,
          details: ''
        };

        try {
          const resp = await fetch(encodeURI(item.path));
          if (!resp.ok) {
            item.status = 'BROKEN';
            item.error = '404 NOT FOUND (' + resp.status + ')';
            report.push(item);
            continue;
          }
          const ct = resp.headers.get('content-type') || '';
          if (ct.includes('text/html')) {
            item.status = 'BROKEN';
            item.error = '404 SPA HTML fallback';
            report.push(item);
            continue;
          }

          const gltf = await modelLoader.loadGLB(item.path);
          if (!gltf || !gltf.scene) {
            item.status = 'BROKEN';
            item.error = 'GLTF parsed but empty scene';
            report.push(item);
            continue;
          }

          const scene = gltf.scene;

          // Find vertex coordinates to discover geometry orientation
          // For planes: cockpit/nose vs nozzles/tail
          // Let's inspect subnodes or vertex bounding box
          let minX = Infinity, maxX = -Infinity;
          let minY = Infinity, maxY = -Infinity;
          let minZ = Infinity, maxZ = -Infinity;

          scene.traverse(node => {
            if (node.isMesh && node.geometry) {
              const pos = node.geometry.attributes.position;
              if (pos) {
                for (let i = 0; i < pos.count; i += 5) {
                  const x = pos.getX(i);
                  const y = pos.getY(i);
                  const z = pos.getZ(i);
                  minX = Math.min(minX, x); maxX = Math.max(maxX, x);
                  minY = Math.min(minY, y); maxY = Math.max(maxY, y);
                  minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
                }
              }
            }
          });

          const dx = maxX - minX;
          const dy = maxY - minY;
          const dz = maxZ - minZ;

          item.rawDimensions = { dx: Number(dx.toFixed(2)), dy: Number(dy.toFixed(2)), dz: Number(dz.toFixed(2)) };

          // Find longest axis in raw model
          // Usually aircraft length > span > height (or span > length for B-2 flying wing)
          // Look at node names in the scene
          const nodeNames = [];
          scene.traverse(n => { if (n.name) nodeNames.push(n.name.toLowerCase()); });
          item.nodeNamesSample = nodeNames.slice(0, 15);

          // Test if there are specific nose/tail nodes
          const noseNodes = [];
          const tailNodes = [];
          scene.traverse(n => {
            const name = (n.name || '').toLowerCase();
            if (name.includes('nose') || name.includes('cockpit') || name.includes('radome') || name.includes('cannon') || name.includes('gun') || name.includes('barrel') || name.includes('bow')) {
              noseNodes.push(n);
            }
            if (name.includes('nozzle') || name.includes('exhaust') || name.includes('engine') || name.includes('tail') || name.includes('rudder') || name.includes('elevator') || name.includes('stern') || name.includes('propeller')) {
              tailNodes.push(n);
            }
          });

          // Check transformed position of nose vs tail when applying config.rotation
          const rot = m.rotation || [0, 0, 0];
          item.appliedRotation = rot;

          // If raw dimensions dz > dx, model is along Z; if dx > dz, model is along X (except B-2 where wingspan dx is larger)
          if (dz > dx * 1.2) {
            item.rawForwardAxis = 'Z';
          } else if (dx > dz * 1.2 && id !== 'b2') {
            item.rawForwardAxis = 'X';
          } else {
            item.rawForwardAxis = 'Z or X';
          }

          // In Three.js, rotation [0, -Math.PI*0.5, 0] rotates +X to +Z!
          // rotation [0, Math.PI*0.5, 0] rotates -X to +Z!
          // rotation [0, Math.PI, 0] rotates -Z to +Z (reverses 180 degrees)!
          // Let's compute effective orientation
          const rotYDeg = Math.round((rot[1] * 180 / Math.PI) % 360);
          item.rotYDeg = rotYDeg;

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
  fs.writeFileSync('scripts/model_orientation_audit.json', JSON.stringify(val, null, 2));
  console.log('Orientation audit finished. Total models:', Array.isArray(val) ? val.length : val);

  ws.close();
  chrome.kill();
}

main().catch(console.error);
