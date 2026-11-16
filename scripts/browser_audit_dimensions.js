import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9288;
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
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }
  close() {
    if (this.ws) try { this.ws.close(); } catch(e){}
  }
}

async function main() {
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_audit_' + Date.now());
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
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
      if (resp.ok) {
        const list = await resp.json();
        const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          client = new CDPClient(page.webSocketDebuggerUrl);
          await client.connect();
          break;
        }
      }
    } catch (e) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Could not connect to Chrome CDP');
  }

  await client.send('Page.enable');
  await client.send('Runtime.enable');

  console.log('Connected to Chrome. Waiting for ModelLab to load...');
  for (let i = 0; i < 90; i++) {
    await sleep(1000);
    const ready = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.modelLab && window.__ironHorizon.modelLab.isAllLoaded)`);
    if (ready) break;
  }

  console.log('ModelLab ready. Inspecting loaded raw templates in browser...');

  const auditResult = await client.evaluate(`
    (async () => {
      const THREE = window.__ironHorizon.THREE;
      const loader = window.__ironHorizon.modelLoader;
      const realCatalog = (await fetch('/data/real_dimensions.json').then(r => r.json())).models;
      const modelsCatalog = (await fetch('/data/models.json').then(r => r.json())).models;

      const results = {};

      for (const [id, m] of Object.entries(modelsCatalog)) {
        const real = realCatalog[id];
        if (!real) continue;
        if (m.isPlaceholder) {
          results[id] = { status: 'MISSING_SOURCE' };
          continue;
        }

        const template = loader.modelsCache.get(id);
        if (!template) {
          results[id] = { status: 'FAILED_TO_LOAD' };
          continue;
        }

        // Measure raw template bounding box
        const rawBox = new THREE.Box3().setFromObject(template);
        const rawSize = new THREE.Vector3();
        rawBox.getSize(rawSize);
        const rawCenter = new THREE.Vector3();
        rawBox.getCenter(rawCenter);

        // Test 24 standard Euler 90-degree rotations
        const rotSteps = [0, Math.PI * 0.5, Math.PI, -Math.PI * 0.5];
        let bestRot = [0, 0, 0];
        let bestScale = 1.0;
        let bestDiff = Infinity;
        let bestDims = { x: 0, y: 0, z: 0 };
        let bestPivot = [0, 0, 0];
        let bestGroundOffset = 0;

        // In Iron Horizon:
        // X = width / wingspan (lateral)
        // Y = height (vertical)
        // Z = length (longitudinal / forward)
        const targetX = real.width;
        const targetY = real.height;
        const targetZ = real.length;
        const realMax = Math.max(real.length, real.width, real.height);

        // Test orientations
        const testOrientations = [
          [0, 0, 0],
          [0, Math.PI * 0.5, 0],
          [0, Math.PI, 0],
          [0, -Math.PI * 0.5, 0],
          [Math.PI * 0.5, 0, 0],
          [-Math.PI * 0.5, 0, 0],
          [0, 0, Math.PI * 0.5],
          [0, 0, -Math.PI * 0.5],
          [-Math.PI * 0.5, Math.PI * 0.5, 0],
          [-Math.PI * 0.5, -Math.PI * 0.5, 0],
          [Math.PI * 0.5, Math.PI * 0.5, 0],
          [Math.PI * 0.5, -Math.PI * 0.5, 0]
        ];

        for (const rot of testOrientations) {
          const testGroup = new THREE.Group();
          const clone = template.clone(true);
          testGroup.rotation.set(rot[0], rot[1], rot[2]);
          testGroup.add(clone);
          testGroup.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(testGroup);
          const size = new THREE.Vector3();
          box.getSize(size);

          // Longest axis determines the scale factor
          // User rule: "For each model compute the scale from its longest axis"
          const rawLongest = Math.max(size.x, size.y, size.z);
          if (rawLongest <= 0.0001) continue;
          const scale = realMax / rawLongest;

          const scaledX = size.x * scale;
          const scaledY = size.y * scale;
          const scaledZ = size.z * scale;

          // Normalized difference to target [width, height, length]
          const diff = Math.abs(scaledX - targetX) / targetX +
                       Math.abs(scaledY - targetY) / targetY +
                       Math.abs(scaledZ - targetZ) / targetZ;

          if (diff < bestDiff) {
            bestDiff = diff;
            bestRot = rot;
            bestScale = scale;
            bestDims = { x: scaledX, y: scaledY, z: scaledZ };

            const center = new THREE.Vector3();
            box.getCenter(center);
            bestPivot = [-center.x, -center.y, -center.z];
            bestGroundOffset = -box.min.y * scale;
          }
        }

        const lenError = Math.abs(bestDims.z - real.length) / real.length;
        const widthError = Math.abs(bestDims.x - real.width) / real.width;
        const heightError = Math.abs(bestDims.y - real.height) / real.height;

        // Second dimension verification (within 10%)
        // If longest is length, second is width; if longest is width, second is length.
        const secondError = (real.longestAxis === 'width') ? lenError : widthError;
        const isPass = secondError <= 0.10;

        results[id] = {
          status: isPass ? 'PASS' : 'FLAGGED_SECOND_DIM',
          rawSize: { x: Number(rawSize.x.toFixed(3)), y: Number(rawSize.y.toFixed(3)), z: Number(rawSize.z.toFixed(3)) },
          real: real,
          measured: {
            length: Number(bestDims.z.toFixed(2)),
            width: Number(bestDims.x.toFixed(2)),
            height: Number(bestDims.y.toFixed(2))
          },
          errorsPct: {
            length: Number((lenError * 100).toFixed(1)),
            width: Number((widthError * 100).toFixed(1)),
            height: Number((heightError * 100).toFixed(1)),
            secondDimension: Number((secondError * 100).toFixed(1))
          },
          recommendedScale: Number(bestScale.toFixed(6)),
          recommendedRotation: bestRot,
          recommendedPivot: bestPivot.map(v => Number(v.toFixed(3))),
          recommendedGroundOffset: Number(bestGroundOffset.toFixed(3))
        };
      }

      return results;
    })()
  `, true);

  fs.writeFileSync('scripts/browser_audit_results.json', JSON.stringify(auditResult, null, 2));
  console.log('Saved browser audit results to scripts/browser_audit_results.json');

  client.close();
  chromeProcess.kill();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch(e){}
}

main().catch(err => {
  console.error('Audit failed:', err);
  process.exit(1);
});
