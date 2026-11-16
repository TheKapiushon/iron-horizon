import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9296;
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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_align_' + Date.now());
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

  const auditData = await client.evaluate(`(async () => {
    try {
      const THREE = window.__ironHorizon?.THREE || (await import('three'));
      const { modelLoader } = await import('/src/render/modelLoader.js');
      const modelsCatalog = (await fetch('/data/models.json').then(r => r.json())).models;
      const realCatalog = (await fetch('/data/real_dimensions.json').then(r => r.json())).models;

      const keys = Object.keys(modelsCatalog).filter(k => modelsCatalog[k].force === 'air');
      const res = {};

      for (const k of keys) {
        const root = await modelLoader.loadModel(k);
        if (!root) continue;
        const cfg = modelsCatalog[k];
        const clone = root.clone(true);

        const rotGroup = new THREE.Group();
        if (cfg.rotation) rotGroup.rotation.set(cfg.rotation[0], cfg.rotation[1], cfg.rotation[2]);
        rotGroup.add(clone);

        rotGroup.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(rotGroup);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());

        // We want to center the rotated model at X=0, Z=0 and bottom contact Y=0
        // If clone is shifted by delta, what should pivot be in raw space?
        // rotGroup(clone + pivot) -> rotMatrix * (P_raw + pivot)
        // Center of rotGroup currently is center. To make center at (0, y_contact, 0):
        // delta_world = -center
        // delta_raw = rotMatrix.transpose() * delta_world
        const rotMat = new THREE.Matrix4().makeRotationFromEuler(rotGroup.rotation);
        const invRot = rotMat.clone().transpose(); // For pure rotation, inverse is transpose

        // Target center: X = 0, Z = 0, Y contact = 0 (so min.y = 0)
        const targetWorldShift = new THREE.Vector3(-center.x, -box.min.y, -center.z);
        const rawPivot = targetWorldShift.clone().applyMatrix4(invRot);

        // Compute resulting bounds with this rawPivot
        clone.position.copy(rawPivot);
        rotGroup.scale.setScalar(cfg.scale || 1.0);
        rotGroup.updateMatrixWorld(true);

        const calibratedBox = new THREE.Box3().setFromObject(rotGroup);

        res[k] = {
          realLength: realCatalog[k]?.length,
          realWidth: realCatalog[k]?.width,
          realHeight: realCatalog[k]?.height,
          scale: cfg.scale,
          recommendedPivot: [Number(rawPivot.x.toFixed(3)), Number(rawPivot.y.toFixed(3)), Number(rawPivot.z.toFixed(3))],
          calibratedBounds: {
            minX: Number(calibratedBox.min.x.toFixed(2)),
            maxX: Number(calibratedBox.max.x.toFixed(2)),
            minY: Number(calibratedBox.min.y.toFixed(2)),
            maxY: Number(calibratedBox.max.y.toFixed(2)),
            minZ: Number(calibratedBox.min.z.toFixed(2)),
            maxZ: Number(calibratedBox.max.z.toFixed(2)),
            sizeX: Number((calibratedBox.max.x - calibratedBox.min.x).toFixed(2)),
            sizeY: Number((calibratedBox.max.y - calibratedBox.min.y).toFixed(2)),
            sizeZ: Number((calibratedBox.max.z - calibratedBox.min.z).toFixed(2))
          }
        };
      }
      return res;
    } catch (e) {
      return { error: e.message, stack: e.stack };
    }
  })()`, true);

  console.log('=== CALIBRATED AIR PIVOTS & BOUNDS ===');
  console.log(JSON.stringify(auditData, null, 2));

  fs.writeFileSync('scripts/air_pivots_bounds.json', JSON.stringify(auditData, null, 2), 'utf8');

  client.close();
  chromeProcess.kill();
}

run().catch(console.error);
