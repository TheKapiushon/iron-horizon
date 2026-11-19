import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9446;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_calib_all';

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

  await sleep(3000);

  const expr = `(async () => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const catalogModule = await import('/src/render/modelConfig.js');
    const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;
    const catalog = catalogModule.MODEL_CATALOG.models;

    const report = {};

    for (const [id, m] of Object.entries(catalog)) {
      if (m.status === 'BROKEN') continue;

      try {
        await modelLoader.loadModel(id);
        const instance = modelLoader.createInstance(id, 'player');
        if (!instance) continue;

        const inner = instance.getObjectByName('innerModelTransform');
        const meshVisual = instance.getObjectByName('meshVisual');
        if (!inner || !meshVisual) continue;

        inner.updateMatrixWorld(true);
        meshVisual.updateMatrixWorld(true);

        // Collect all mesh world vertices
        const verts = [];
        meshVisual.traverse(child => {
          if (child.isMesh && child.geometry && child.geometry.attributes.position) {
            const pos = child.geometry.attributes.position;
            const v = new THREE.Vector3();
            const step = Math.max(1, Math.floor(pos.count / 400)); // ~400 samples per mesh
            for (let i = 0; i < pos.count; i += step) {
              v.fromBufferAttribute(pos, i);
              child.localToWorld(v);
              verts.push([v.x, v.y, v.z]);
            }
          }
        });

        if (verts.length === 0) continue;

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
        verts.forEach(([x, y, z]) => {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        });

        const span = maxX - minX;
        const length = maxZ - minZ;
        const height = maxY - minY;

        // Find rear nozzle area: vertices in rear 12% of length (z near minZ)
        const rearZCut = minZ + length * 0.12;
        const rearVerts = verts.filter(v => v[2] <= rearZCut && Math.abs(v[0]) <= span * 0.35);

        // Find wing underside slices
        // Outboard left: x in [minX + span*0.04, minX + span*0.18]
        const outLeftX1 = minX + span * 0.04;
        const outLeftX2 = minX + span * 0.18;
        const outLeftVerts = verts.filter(v => v[0] >= outLeftX1 && v[0] <= outLeftX2);

        // Inboard left: x in [minX + span*0.22, minX + span*0.36]
        const inLeftX1 = minX + span * 0.22;
        const inLeftX2 = minX + span * 0.36;
        const inLeftVerts = verts.filter(v => v[0] >= inLeftX1 && v[0] <= inLeftX2);

        // Belly center: |x| <= span*0.12, z in [minZ + length*0.35, minZ + length*0.65]
        const bellyVerts = verts.filter(v => Math.abs(v[0]) <= span * 0.12 && v[2] >= (minZ + length * 0.35) && v[2] <= (minZ + length * 0.65));

        function getLowestY(arr) {
          if (!arr.length) return null;
          let lowY = Infinity;
          let best = null;
          arr.forEach(v => {
            if (v[1] < lowY) { lowY = v[1]; best = v; }
          });
          return best;
        }

        function getCenterOfMass(arr) {
          if (!arr.length) return null;
          const s = arr.reduce((acc, v) => [acc[0]+v[0], acc[1]+v[1], acc[2]+v[2]], [0,0,0]);
          return [s[0]/arr.length, s[1]/arr.length, s[2]/arr.length];
        }

        report[id] = {
          category: m.category,
          force: m.force,
          bounds: { minX, maxX, minY, maxY, minZ, maxZ, span, length, height },
          rearCenter: getCenterOfMass(rearVerts),
          bellyLowest: getLowestY(bellyVerts),
          outLeftLowest: getLowestY(outLeftVerts),
          inLeftLowest: getLowestY(inLeftVerts),
          rearSampleCount: rearVerts.length,
          outLeftCount: outLeftVerts.length,
          inLeftCount: inLeftVerts.length
        };
      } catch (e) {
        report[id] = { error: e.message };
      }
    }

    return report;
  })()`;

  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  fs.writeFileSync('D:/IronHorizon/scripts/all_vehicles_geometry_report.json', JSON.stringify(res.result.value, null, 2));
  console.log('Saved all_vehicles_geometry_report.json');

  ws.close();
  chrome.kill();
}

main().catch(console.error);
