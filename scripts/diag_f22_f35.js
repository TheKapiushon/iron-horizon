import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9444;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_f22_diag';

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
    
    async function inspect(id) {
      await modelLoader.loadModel(id);
      const instance = modelLoader.createInstance(id, 'player');
      if (!instance) return { id, error: 'Failed to create instance' };

      // Find innerModelTransform
      const inner = instance.getObjectByName('innerModelTransform');
      const meshVisual = instance.getObjectByName('meshVisual');
      
      inner.updateMatrixWorld(true);
      const meshBox = new THREE.Box3().setFromObject(meshVisual);
      
      // Get hardpoints
      const hpGroup = instance.getObjectByName('fighterHardpoints');
      const hpData = [];
      if (hpGroup) {
        hpGroup.children.forEach(c => {
          const w = new THREE.Vector3();
          c.getWorldPosition(w);
          hpData.push({
            id: c.name,
            localPos: [c.position.x, c.position.y, c.position.z],
            worldPos: [w.x, w.y, w.z]
          });
        });
      }

      // Get nozzles
      const nozzleData = [];
      instance.traverse(c => {
        if (c.name && c.name.startsWith('nozzleNode_')) {
          const w = new THREE.Vector3();
          c.getWorldPosition(w);
          nozzleData.push({
            id: c.name,
            localPos: [c.position.x, c.position.y, c.position.z],
            worldPos: [w.x, w.y, w.z]
          });
        }
      });

      return {
        id,
        meshBox: {
          min: [meshBox.min.x, meshBox.min.y, meshBox.min.z],
          max: [meshBox.max.x, meshBox.max.y, meshBox.max.z],
          size: [meshBox.max.x - meshBox.min.x, meshBox.max.y - meshBox.min.y, meshBox.max.z - meshBox.min.z]
        },
        hpData,
        nozzleData
      };
    }

    const f35 = await inspect('f-35');
    const f22 = await inspect('f-22');
    const f15 = await inspect('f-15');
    const f18 = await inspect('f-18');
    const b2 = await inspect('b2');

    return { f35, f22, f15, f18, b2 };
  })()`;

  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  console.log(JSON.stringify(res.result.value, null, 2));

  ws.close();
  chrome.kill();
}

main().catch(console.error);
