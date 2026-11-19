import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9244;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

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
      this.ws.onopen = async () => {
        try {
          await this.send('Runtime.enable');
          resolve();
        } catch (e) { resolve(); }
      };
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
}

async function run() {
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2000));

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
    if (!target) throw new Error('No target page found');

    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('Connected to Chrome!');

    // Wait for game and three.js to load
    await new Promise(r => setTimeout(r, 2500));

    // Audit ships using in-browser ModelLoader and Three.js
    const auditCode = `
      (async () => {
        try {
          const { getModelConfig, MODEL_CONFIG } = await import('/src/render/modelConfig.js');
          const realDimsResp = await fetch('/data/real_dimensions.json');
          const realDims = (await realDimsResp.json()).models;
          const modelsCatalogResp = await fetch('/data/models.json');
          const modelsCatalog = (await modelsCatalogResp.json()).models;
          const unitsResp = await fetch('/data/units.json');
          const unitsData = (await unitsResp.json()).units;

          const THREE = await import('/node_modules/.vite/deps/three.js');
          const { GLTFLoader } = await import('/node_modules/.vite/deps/three_examples_jsm_loaders_GLTFLoader__js.js');
          const { DRACOLoader } = await import('/node_modules/.vite/deps/three_examples_jsm_loaders_DRACOLoader__js.js');

          const draco = new DRACOLoader();
          draco.setDecoderPath('/draco/');
          const loader = new GLTFLoader();
          loader.setDRACOLoader(draco);

          const shipKeys = [
            'ship',
            'arleigh_burke_destroyer',
            'admiral_gorshkov_frigate',
            'slava_class_cruiser',
            'brandenburg_class_frigate',
            'makin-island',
            'roose-type-054a_class_frigate',
            'sovremenny-class_destroyer',
            'kirov-class_cruiser',
            'steregushchiy_class_corvette',
            'uss_nimitz_cvn-68_aircraft_carrier',
            'charles_de_gaulle_aircraft_carrier'
          ];

          const results = {};

          for (const key of shipKeys) {
            const cfg = MODEL_CONFIG[key] || getModelConfig(key) || {};
            const catalogEntry = modelsCatalog[key] || {};
            const targetReal = realDims[key] || catalogEntry.realDimensions || {};

            let glbUrl = cfg.path || catalogEntry.runtimePath;
            if (key === 'ship' && !glbUrl) glbUrl = '/models/Ship.glb';

            if (!glbUrl) {
              results[key] = {
                key,
                hasGlb: false,
                targetReal,
                note: 'Procedural fallback in unitMesh.js'
              };
              continue;
            }

            try {
              const gltf = await new Promise((res, rej) => loader.load(glbUrl, res, undefined, rej));
              const root = gltf.scene;

              const rawBox = new THREE.Box3().setFromObject(root);
              const rawSize = new THREE.Vector3();
              rawBox.getSize(rawSize);
              const rawCenter = new THREE.Vector3();
              rawBox.getCenter(rawCenter);

              const axes = [
                { axis: 'x', size: rawSize.x },
                { axis: 'y', size: rawSize.y },
                { axis: 'z', size: rawSize.z }
              ].sort((a, b) => b.size - a.size);

              const primaryLengthAxis = axes[0].axis;
              const primaryLength = axes[0].size;
              const targetLength = targetReal.length || 155.0;
              const idealScale = targetLength / primaryLength;

              results[key] = {
                key,
                hasGlb: true,
                glbUrl,
                rawSize: { x: +rawSize.x.toFixed(3), y: +rawSize.y.toFixed(3), z: +rawSize.z.toFixed(3) },
                rawCenter: { x: +rawCenter.x.toFixed(3), y: +rawCenter.y.toFixed(3), z: +rawCenter.z.toFixed(3) },
                primaryLengthAxis,
                primaryLength: +primaryLength.toFixed(3),
                targetReal: {
                  length: targetReal.length,
                  width: targetReal.width,
                  height: targetReal.height
                },
                idealScale: Number(idealScale.toPrecision(6)),
                currentConfig: {
                  scale: cfg.scale,
                  rotation: cfg.rotation,
                  offset: cfg.offset,
                  waterlineOffset: cfg.waterlineOffset
                }
              };
            } catch (err) {
              results[key] = {
                key,
                hasGlb: false,
                glbUrl,
                targetReal,
                error: err.message,
                note: 'Failed to load GLB'
              };
            }
          }
          return results;
        } catch (e) {
          return { fatalError: e.message, stack: e.stack };
        }
      })()
    `;

    const auditResults = await cdp.evaluate(auditCode, true);
    console.log('AUDIT RESULTS:');
    console.log(JSON.stringify(auditResults, null, 2));

    fs.writeFileSync('scripts/browser_ship_audit.json', JSON.stringify(auditResults, null, 2));
  } finally {
    chromeProc.kill();
  }
}

run().catch(console.error);
