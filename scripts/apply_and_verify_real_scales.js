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
  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_calib_' + Date.now());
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

  console.log('Computing precise normalized scale, orientation, pivot, and offsets for all models...');

  const calibratedCatalog = await client.evaluate(`
    (async () => {
      const THREE = window.__ironHorizon.THREE;
      const loader = window.__ironHorizon.modelLoader;
      const realCatalog = (await fetch('/data/real_dimensions.json').then(r => r.json())).models;
      const modelsCatalog = (await fetch('/data/models.json').then(r => r.json())).models;

      const updatedModels = {};

      for (const [id, m] of Object.entries(modelsCatalog)) {
        const real = realCatalog[id];
        if (!real) {
          updatedModels[id] = m;
          continue;
        }

        if (m.isPlaceholder) {
          // Keep procedural placeholder settings but update targetLength to real length
          updatedModels[id] = {
            ...m,
            targetLength: real.length,
            realDimensions: { length: real.length, width: real.width, height: real.height },
            scale: 1.0,
            groundOffset: (m.category === 'ship') ? 0 : 0.08,
            waterlineOffset: (m.category === 'ship') ? 0.45 : 0
          };
          continue;
        }

        const template = loader.modelsCache.get(id);
        if (!template) {
          updatedModels[id] = m;
          continue;
        }

        // We want to find the optimal rotation and pivot so that:
        // 1. Nose / Front faces +Z (Length along Z axis)
        // 2. Wings / Beam face +/- X (Width along X axis)
        // 3. Top faces +Y (Height along Y axis)
        // 4. Pivot is centered at Center-of-Mass (center of bounding box in X, Y, Z)
        // 5. groundOffset aligns bottom of wheels/tracks/landing gear with Y=0
        // 6. waterlineOffset for ships puts water surface at realistic draft

        // Test the standard 24 rotation permutations
        const testRotations = [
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

        let bestRot = m.rotation || [0, 0, 0];
        let bestDiff = Infinity;
        let bestSize = new THREE.Vector3();
        let bestRawLongest = 1.0;

        for (const rot of testRotations) {
          const testGroup = new THREE.Group();
          const clone = template.clone(true);
          testGroup.rotation.set(rot[0], rot[1], rot[2]);
          testGroup.add(clone);
          testGroup.updateMatrixWorld(true);

          const box = new THREE.Box3().setFromObject(testGroup);
          const size = new THREE.Vector3();
          box.getSize(size);

          // We expect Z to correspond to real.length, X to real.width, Y to real.height
          const rawLongest = Math.max(size.x, size.y, size.z);
          if (rawLongest < 0.001) continue;

          // Scale factor derived from longest axis
          const realLongest = Math.max(real.length, real.width, real.height);
          const scale = realLongest / rawLongest;

          const testW = size.x * scale;
          const testH = size.y * scale;
          const testL = size.z * scale;

          // Calculate normalized mismatch to target [width, height, length]
          const diff = Math.abs(testW - real.width) / real.width +
                       Math.abs(testH - real.height) / real.height +
                       Math.abs(testL - real.length) / real.length;

          if (diff < bestDiff) {
            bestDiff = diff;
            bestRot = rot;
            bestSize.copy(size);
            bestRawLongest = rawLongest;
          }
        }

        // Calculate final exact scale from longest real-world axis
        const realLongest = Math.max(real.length, real.width, real.height);
        const finalScale = Number((realLongest / bestRawLongest).toFixed(6));

        // Now calculate exact pivot to center the model at (0, 0, 0)
        // Note: template is inside innerGroup which has rotation `bestRot` and scale `finalScale`
        // clone has local position `pivot`
        // We set up a group with `bestRot` and clone inside, and measure unscaled center
        const pivotTestGroup = new THREE.Group();
        const pivotClone = template.clone(true);
        pivotTestGroup.add(pivotClone);
        pivotTestGroup.rotation.set(bestRot[0], bestRot[1], bestRot[2]);
        pivotTestGroup.updateMatrixWorld(true);

        const worldBox = new THREE.Box3().setFromObject(pivotTestGroup);
        const worldCenter = new THREE.Vector3();
        worldBox.getCenter(worldCenter);

        // To center in world space, we rotate (-worldCenter) back into clone local space
        const invRot = new THREE.Euler(-bestRot[0], -bestRot[1], -bestRot[2]);
        const localOffset = worldCenter.clone().negate().applyEuler(invRot);

        const pivot = [
          Number(localOffset.x.toFixed(3)),
          Number(localOffset.y.toFixed(3)),
          Number(localOffset.z.toFixed(3))
        ];

        // Now measure ground contact point and waterline offset
        // In centered orientation, bottom is worldBox.min.y
        const halfHeight = (worldBox.max.y - worldBox.min.y) * 0.5 * finalScale;
        const groundOffset = Number(halfHeight.toFixed(3));

        let waterlineOffset = 0;
        const cat = (m.category || '').toLowerCase();
        if (cat === 'ship' || cat === 'carrier' || cat === 'cruiser' || cat === 'destroyer' || cat === 'frigate' || cat === 'corvette') {
          // Waterline for ships: draft is typically ~15-25% of ship total height
          waterlineOffset = Number((halfHeight * 0.35).toFixed(3));
        }

        updatedModels[id] = {
          ...m,
          scale: finalScale,
          rotation: bestRot,
          pivot: pivot,
          groundOffset: groundOffset,
          waterlineOffset: waterlineOffset,
          targetLength: real.length,
          realDimensions: {
            length: real.length,
            width: real.width,
            height: real.height
          },
          modelDimensions: {
            dx: Number((bestSize.x * finalScale).toFixed(2)),
            dy: Number((bestSize.y * finalScale).toFixed(2)),
            dz: Number((bestSize.z * finalScale).toFixed(2))
          }
        };
      }

      return updatedModels;
    })()
  `, true);

  // Write updated models catalog
  const catalog = JSON.parse(fs.readFileSync('data/models.json', 'utf-8'));
  catalog.models = calibratedCatalog;
  catalog.metadata.calibratedWithRealDimensions = true;
  catalog.metadata.calibratedAt = new Date().toISOString();
  fs.writeFileSync('data/models.json', JSON.stringify(catalog, null, 2));
  console.log('✓ Successfully updated data/models.json with true real-world scales and orientations!');

  client.close();
  chromeProcess.kill();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch(e){}
}

main().catch(err => {
  console.error('Calibration failed:', err);
  process.exit(1);
});
