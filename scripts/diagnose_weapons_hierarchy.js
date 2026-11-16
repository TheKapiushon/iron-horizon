import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9290;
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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_diag_' + Date.now());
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

  const diagResult = await client.evaluate(`(async () => {
    try {
      const THREE = window.__ironHorizon?.THREE || (await import('three'));
      const { createUnitMesh } = await import('/src/render/unitMesh.js');
      const { modelLoader } = await import('/src/render/modelLoader.js');
      const unitsConfig = await fetch('/data/units.json').then(r => r.json());
      const modelsConfig = await fetch('/data/models.json').then(r => r.json());

      const testKeys = ['f-16', 'f-22', 'f-5', 'b-52'];
      const results = {};

      for (const key of testKeys) {
        console.log('Loading', key);
        await modelLoader.loadModel(key);
        const allUnits = unitsConfig.units || {};
        const unitSpec = allUnits[key] || {};
        const mockUnit = {
          id: 'unit_' + key,
          type: unitSpec.baseClass || key,
          variant: key,
          modelId: unitSpec.modelId || key,
          team: 'player',
          faction: 'usa',
          domain: unitSpec.domain || 'air',
          baseClass: unitSpec.baseClass || 'fighter',
          health: 100,
          maxHp: 100,
          speed: 0,
          spec: unitSpec
        };

        const mesh = createUnitMesh(mockUnit);
        await new Promise(r => setTimeout(r, 200));
        mesh.updateMatrixWorld(true);

        function inspectNode(node) {
          node.updateMatrixWorld(true);
          const wp = new THREE.Vector3();
          const ws = new THREE.Vector3();
          node.getWorldPosition(wp);
          node.getWorldScale(ws);

          const ret = {
            name: node.name || '<unnamed>',
            type: node.type,
            parent: node.parent?.name || 'null',
            localPos: [Number(node.position.x.toFixed(3)), Number(node.position.y.toFixed(3)), Number(node.position.z.toFixed(3))],
            localRot: [Number(node.rotation.x.toFixed(3)), Number(node.rotation.y.toFixed(3)), Number(node.rotation.z.toFixed(3))],
            localScl: [Number(node.scale.x.toFixed(3)), Number(node.scale.y.toFixed(3)), Number(node.scale.z.toFixed(3))],
            worldPos: [Number(wp.x.toFixed(3)), Number(wp.y.toFixed(3)), Number(wp.z.toFixed(3))],
            worldScl: [Number(ws.x.toFixed(3)), Number(ws.y.toFixed(3)), Number(ws.z.toFixed(3))],
            visible: node.visible
          };

          const children = [];
          for (const c of node.children) {
            if (c.name.startsWith('weapon') || c.name.startsWith('pylon') || c.name === 'fighterHardpoints' ||
                c.name === 'unitModelMesh' || c.name === 'innerModelTransform' || c.name === 'afterburner' ||
                c.name === 'outerCone' || c.name === 'innerCone' || c.name.includes('template')) {
              children.push(inspectNode(c));
            }
          }
          if (children.length > 0) ret.children = children;
          return ret;
        }

        results[key] = inspectNode(mesh);
      }
      return results;
    } catch (err) {
      return { error: err.message, stack: err.stack };
    }
  })()`, true);

  console.log('=== SCENE GRAPH DIAGNOSIS ===');
  console.log(JSON.stringify(diagResult, null, 2));

  client.close();
  chromeProcess.kill();
}

run().catch(console.error);
