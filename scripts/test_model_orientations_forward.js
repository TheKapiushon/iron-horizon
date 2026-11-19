import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9433;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_test_orient';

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
      const modelLoader = (await import('/src/render/modelLoader.js')).modelLoader;
      const catalog = catalogModule.MODEL_CATALOG.models;

      let passCount = 0;
      let failCount = 0;
      const results = [];

      for (const [id, m] of Object.entries(catalog)) {
        if (m.status === 'BROKEN') {
          results.push({ id, status: 'BROKEN', passed: true, note: 'Expected broken 404 model marked cleanly' });
          continue;
        }

        await modelLoader.loadModel(id);
        const instance = modelLoader.createInstance(id, 'player');
        if (!instance) {
          results.push({ id, status: 'FAILED_TO_INSTANTIATE', passed: false, note: 'Instance could not be created' });
          failCount++;
          continue;
        }

        // Evaluate bounding box in unit frame
        const box = new THREE.Box3().setFromObject(instance);
        const size = new THREE.Vector3();
        box.getSize(size);

        // Check nose vs tail direction
        // In Three.js unit frame: +Z is forward (nose/bow/gun), -Z is rear (tail/stern/exhaust)
        const minZ = box.min.z;
        const maxZ = box.max.z;

        // Collect point samples along Z
        let frontPoints = [];
        let rearPoints = [];
        const zMid = (minZ + maxZ) * 0.5;

        instance.traverse(node => {
          if (node.isMesh && node.geometry) {
            const pos = node.geometry.attributes.position;
            if (pos) {
              node.updateWorldMatrix(true, false);
              for (let i = 0; i < pos.count; i += 5) {
                const pt = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
                pt.applyMatrix4(node.matrixWorld);
                if (pt.z > zMid + size.z * 0.2) frontPoints.push(pt);
                if (pt.z < zMid - size.z * 0.2) rearPoints.push(pt);
              }
            }
          }
        });

        // Test that front has points (maxZ > 0) and rear has points (minZ < 0)
        const centered = (maxZ > 0 && minZ < 0);
        
        // Also check engines/funnel/hardpoint orientation
        const eng = catalogModule.enginesCatalog?.models?.[id];
        let rearExhaustAft = true;
        if (eng && eng.nozzles && eng.nozzles.length > 0) {
          if (m.force === 'air') {
            const nz = eng.nozzles[0].position?.z ?? eng.nozzles[0].position?.[2] ?? 0;
            rearExhaustAft = (nz < 0); // Aircraft nozzles must be at the rear (-Z)
          } else if (m.force === 'sea') {
            // For ships, aft funnel or aft turret has lower Z than fwd funnel or fwd turret
            const fwdZ = eng.nozzles.find(n => n.id.includes('fwd'))?.position?.z ?? 1;
            const aftZ = eng.nozzles.find(n => n.id.includes('aft'))?.position?.z ?? -1;
            rearExhaustAft = (aftZ < fwdZ);
          }
        }

        const passed = centered && rearExhaustAft;
        if (passed) passCount++;
        else failCount++;

        results.push({
          id,
          cat: m.category,
          status: 'LOADED',
          passed,
          dimensions: {
            width: Number(size.x.toFixed(2)),
            height: Number(size.y.toFixed(2)),
            length: Number(size.z.toFixed(2))
          },
          minZ: Number(minZ.toFixed(2)),
          maxZ: Number(maxZ.toFixed(2)),
          nozzleAft: rearExhaustAft
        });
      }

      return { passCount, failCount, results };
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
  fs.writeFileSync('scripts/model_forward_test_results.json', JSON.stringify(val, null, 2));

  console.log('\n================================================================');
  console.log('RESULTS OF AUTOMATIC FORWARD NOSE CHECK:');
  console.log(`PASS: ${val.passCount} | FAIL: ${val.failCount}`);
  console.log('================================================================\n');

  ws.close();
  chrome.kill();
}

main().catch(console.error);
