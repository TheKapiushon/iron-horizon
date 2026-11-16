import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9292;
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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_bounds_' + Date.now());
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

  console.log('Connected to Chrome via CDP!');
  await sleep(1500);

  const boundsResult = await client.evaluate(`(async () => {
    try {
      const THREE = window.__ironHorizon?.THREE || (await import('three'));
      const { modelLoader } = await import('/src/render/modelLoader.js');
      const modelsConfig = (await fetch('/data/models.json').then(r => r.json())).models;

      const testKeys = ['f-16', 'f-22', 'f-5', 'b-52', 'f-35', 'f-15', 'f-18', 'f-4', 'a-10', 'su-57', 'su-35', 'su-27', 'su-34', 'mig-29', 'tu-160'];
      const report = {};

      for (const key of testKeys) {
        const root = await modelLoader.loadModel(key);
        if (!root) continue;
        const inst = modelLoader.createInstance(key, 'player');
        inst.updateMatrixWorld(true);

        const instBox = new THREE.Box3().setFromObject(inst);
        const inner = inst.getObjectByName('innerModelTransform');
        const innerBox = inner ? new THREE.Box3().setFromObject(inner) : null;

        // Find clone
        const clone = inner ? inner.children[0] : null;

        // Traverse clone to find any nozzle or engine nodes
        const interestingNodes = [];
        clone.traverse(n => {
          const lName = (n.name || '').toLowerCase();
          if (lName.includes('nozzle') || lName.includes('exhaust') || lName.includes('engine') ||
              lName.includes('flame') || lName.includes('burner') || lName.includes('thrust') ||
              lName.includes('pylon') || lName.includes('wing') || lName.includes('missile') || lName.includes('gear')) {
            const wp = new THREE.Vector3();
            n.getWorldPosition(wp);
            interestingNodes.push({ name: n.name, worldPos: [Number(wp.x.toFixed(3)), Number(wp.y.toFixed(3)), Number(wp.z.toFixed(3))] });
          }
        });

        report[key] = {
          cfgScale: modelsConfig[key]?.scale,
          cfgRot: modelsConfig[key]?.rotation,
          cfgPivot: modelsConfig[key]?.pivot,
          worldBoxMin: [Number(instBox.min.x.toFixed(3)), Number(instBox.min.y.toFixed(3)), Number(instBox.min.z.toFixed(3))],
          worldBoxMax: [Number(instBox.max.x.toFixed(3)), Number(instBox.max.y.toFixed(3)), Number(instBox.max.z.toFixed(3))],
          worldBoxSize: [
            Number((instBox.max.x - instBox.min.x).toFixed(3)),
            Number((instBox.max.y - instBox.min.y).toFixed(3)),
            Number((instBox.max.z - instBox.min.z).toFixed(3))
          ],
          interestingNodes: interestingNodes.slice(0, 10)
        };
      }
      return report;
    } catch (err) {
      return { error: err.message, stack: err.stack };
    }
  })()`, true);

  console.log('=== EXACT AIRCRAFT WORLD BOUNDS ===');
  console.log(JSON.stringify(boundsResult, null, 2));

  client.close();
  chromeProcess.kill();
}

run().catch(console.error);
