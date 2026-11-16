import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9297;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.id && this.pending.has(data.id)) {
            const { resolve: res, reject: rej } = this.pending.get(data.id);
            this.pending.delete(data.id);
            if (data.error) rej(data.error);
            else res(data.result);
          }
        } catch (e) {}
      };
    });
  }
  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    });
    return res && res.result ? res.result.value : null;
  }
  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_check_' + Date.now());
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--window-size=1600,900',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${PORT}/?lab=1`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      const tabs = await resp.json();
      const tab = tabs.find(t => t.type === 'page');
      if (tab && tab.webSocketDebuggerUrl) {
        client = new CDPClient(tab.webSocketDebuggerUrl);
        await client.connect();
        break;
      }
    } catch (_) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Failed to connect to Chrome on port ' + DEBUG_PORT);
  }

  // Wait for lab page to fully settle
  await sleep(2500);

  const boundsData = await client.evaluate(`(async () => {
    try {
      const THREE = window.__ironHorizon?.THREE || (await import('three'));
      const { modelLoader } = await import('/src/render/modelLoader.js');

      const testKeys = ['f-16', 'f-22', 'f-5', 'b-52', 'f-35', 'f-15', 'f-18', 'su-57', 'su-35', 'mig-29', 'tu-160'];
      const results = {};

      for (const key of testKeys) {
        await modelLoader.loadModel(key);
        const inst = modelLoader.createInstance(key, 'player');
        inst.updateMatrixWorld(true);

        const innerTransform = inst.getObjectByName('innerModelTransform');
        const meshVisual = innerTransform.getObjectByName('meshVisual');
        const box = new THREE.Box3().setFromObject(meshVisual);

        results[key] = {
          minX: Number(box.min.x.toFixed(3)),
          maxX: Number(box.max.x.toFixed(3)),
          minY: Number(box.min.y.toFixed(3)),
          maxY: Number(box.max.y.toFixed(3)),
          minZ: Number(box.min.z.toFixed(3)),
          maxZ: Number(box.max.z.toFixed(3)),
          lenZ: Number((box.max.z - box.min.z).toFixed(3)),
          spanX: Number((box.max.x - box.min.x).toFixed(3)),
          hY: Number((box.max.y - box.min.y).toFixed(3))
        };
      }
      return results;
    } catch (e) {
      return { error: e.message };
    }
  })()`, true);

  console.log('=== MEASURED AIRCRAFT MESH BOUNDS ===');
  console.log(JSON.stringify(boundsData, null, 2));

  fs.writeFileSync('scripts/aircraft_mesh_bounds.json', JSON.stringify(boundsData, null, 2), 'utf8');

  client.close();
  chromeProcess.kill();
}

run().catch(console.error);
