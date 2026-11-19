import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9447;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_pivots';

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

    const adjustments = {};

    for (const [id, m] of Object.entries(catalog)) {
      if (m.status === 'BROKEN') continue;

      try {
        const template = await modelLoader.loadModel(id);
        if (!template) continue;

        // Measure raw clone at origin without any offset
        const rawClone = template.clone(true);
        const rawBox = new THREE.Box3().setFromObject(rawClone);
        const rawCenter = rawBox.getCenter(new THREE.Vector3());

        // Desired pivot in raw clone space to center it at origin
        const optimalPivot = [-rawCenter.x, -rawCenter.y, -rawCenter.z];

        adjustments[id] = {
          currentPivot: m.offset || m.pivot || [0, 0, 0],
          rawCenter: [rawCenter.x, rawCenter.y, rawCenter.z],
          optimalPivot,
          rawBox: {
            min: [rawBox.min.x, rawBox.min.y, rawBox.min.z],
            max: [rawBox.max.x, rawBox.max.y, rawBox.max.z]
          }
        };
      } catch (e) {
        adjustments[id] = { error: e.message };
      }
    }

    return adjustments;
  })()`;

  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  fs.writeFileSync('D:/IronHorizon/scripts/raw_pivots_analysis.json', JSON.stringify(res.result.value, null, 2));
  console.log('Saved raw_pivots_analysis.json');

  ws.close();
  chrome.kill();
}

main().catch(console.error);
