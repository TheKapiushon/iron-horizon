import fs from 'fs';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9245;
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

    await new Promise(r => setTimeout(r, 2000));

    const evalCode = `
      (async () => {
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
          'brandenburg_class_frigate',
          'makin-island',
          'roose-type-054a_class_frigate',
          'sovremenny-class_destroyer',
          'kirov-class_cruiser',
          'steregushchiy_class_corvette',
          'uss_nimitz_cvn-68_aircraft_carrier',
          'charles_de_gaulle_aircraft_carrier'
        ];

        const report = {};

        for (const key of shipKeys) {
          const cfg = MODEL_CONFIG[key] || getModelConfig(key) || {};
          const cat = modelsCatalog[key] || {};
          const real = realDims[key] || {};
          const uSpec = unitsData[key] || {};

          const glb = cfg.path || cat.runtimePath;
          const gltf = await new Promise((res, rej) => loader.load(glb, res, undefined, rej));
          const root = gltf.scene;

          // Build hierarchy exactly like modelLoader.js
          const modelGroup = new THREE.Group();
          const innerTransform = new THREE.Group();
          const scaleVal = cfg.scale || 1.0;
          innerTransform.scale.setScalar(scaleVal);

          const visual = new THREE.Group();
          if (cfg.rotation) visual.rotation.set(cfg.rotation[0], cfg.rotation[1], cfg.rotation[2]);
          if (cfg.offset) root.position.set(cfg.offset[0], cfg.offset[1], cfg.offset[2]);
          visual.add(root);
          innerTransform.add(visual);
          modelGroup.add(innerTransform);

          const box = new THREE.Box3().setFromObject(modelGroup);
          const size = new THREE.Vector3();
          box.getSize(size);

          const totalHeight = size.y;
          const keelY = box.min.y;
          const mastTopY = box.max.y;

          // Waterline sitting at Y = 0:
          // Submerged draft = -keelY (if keel is at -draft, then draft meters are underwater)
          // Draft ratio = submergedDraft / totalHeight
          const submergedDraft = -keelY;
          const currentDraftRatio = totalHeight > 0 ? (submergedDraft / totalHeight) : 0;

          // Target draft ratio: in naval architecture, 18% to 22% of total height is below waterline
          // Desired draft in meters:
          const desiredDraftRatio = 0.20; // 20%
          const desiredDraft = totalHeight * desiredDraftRatio;
          // To have draft = desiredDraft when unit is at Y=0,
          // the model offset Y should adjust so that box.min.y = -desiredDraft!
          const requiredYOffsetAdjustment = -desiredDraft - keelY;

          report[key] = {
            key,
            realDimensions: real,
            scaledDimensions: {
              length: +size.z.toFixed(2),
              width: +size.x.toFixed(2),
              height: +size.y.toFixed(2)
            },
            lengthAxis: 'Z',
            bounds: {
              minY: +keelY.toFixed(2),
              maxY: +mastTopY.toFixed(2),
              totalHeight: +totalHeight.toFixed(2)
            },
            currentSubmergedDraft: +submergedDraft.toFixed(2),
            currentDraftRatio: +(currentDraftRatio * 100).toFixed(1) + '%',
            targetDraftRatio: '20.0%',
            targetDraftMeters: +desiredDraft.toFixed(2),
            recommendedOffsetAdjustmentY: +requiredYOffsetAdjustment.toFixed(3)
          };
        }

        return report;
      })()
    `;

    const report = await cdp.evaluate(evalCode, true);
    console.log('WATERLINE REPORT:');
    console.log(JSON.stringify(report, null, 2));

    fs.writeFileSync('scripts/ship_waterline_report.json', JSON.stringify(report, null, 2));
  } finally {
    chromeProc.kill();
  }
}

run().catch(console.error);
