import fs from 'fs';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9246;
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

        const calibrated = {};

        for (const key of shipKeys) {
          const cfg = MODEL_CONFIG[key] || getModelConfig(key) || {};
          const cat = modelsCatalog[key] || {};
          const real = realDims[key] || {};

          const glb = cfg.path || cat.runtimePath;
          const gltf = await new Promise((res, rej) => loader.load(glb, res, undefined, rej));
          const root = gltf.scene;

          const scaleVal = cfg.scale || 1.0;
          const rot = cfg.rotation || [0, 0, 0];
          const origOffset = cfg.offset || [0, 0, 0];

          // Function to test offset and return bounds
          function testOffset(ox, oy, oz) {
            const mg = new THREE.Group();
            const it = new THREE.Group();
            it.scale.setScalar(scaleVal);
            const vis = new THREE.Group();
            vis.rotation.set(rot[0], rot[1], rot[2]);
            root.position.set(ox, oy, oz);
            vis.add(root);
            it.add(vis);
            mg.add(it);
            const b = new THREE.Box3().setFromObject(mg);
            const s = new THREE.Vector3();
            b.getSize(s);
            return { box: b, size: s };
          }

          // Initial test with 0 offset Y
          let res = testOffset(origOffset[0], 0, origOffset[2]);
          const totalH = res.size.y;
          const draftTarget = totalH * 0.20; // 20% draft

          // We want res.box.min.y === -draftTarget
          // With offset oy, root moves. Because rot might map root.Y or root.Z to world Y,
          // let's test a +1 step in root Y to find derivative dWorldY / dRootY
          let stepTest = testOffset(origOffset[0], 1.0, origOffset[2]);
          const dWorldY = stepTest.box.min.y - res.box.min.y;

          let targetOy = 0;
          if (Math.abs(dWorldY) > 0.0001) {
            targetOy = (-draftTarget - res.box.min.y) / dWorldY;
          } else {
            // maybe rotation maps root Z to world Y or root X to world Y!
            let stepTestZ = testOffset(origOffset[0], 0, origOffset[2] + 1.0);
            const dWorldYZ = stepTestZ.box.min.y - res.box.min.y;
            if (Math.abs(dWorldYZ) > 0.0001) {
              // need to adjust Z
            }
          }

          // Verify calibrated offset
          let finalRes = testOffset(origOffset[0], targetOy, origOffset[2]);
          const finalKeel = finalRes.box.min.y;
          const finalMast = finalRes.box.max.y;
          const finalDraft = -finalKeel;
          const finalDraftRatio = finalDraft / finalRes.size.y;

          calibrated[key] = {
            key,
            scale: scaleVal,
            rotation: rot,
            originalOffset: origOffset,
            calibratedOffset: [
              +origOffset[0].toFixed(3),
              +targetOy.toFixed(3),
              +origOffset[2].toFixed(3)
            ],
            totalHeight: +finalRes.size.y.toFixed(2),
            keelY: +finalKeel.toFixed(2),
            mastTopY: +finalMast.toFixed(2),
            draftMeters: +finalDraft.toFixed(2),
            draftRatioPercent: +(finalDraftRatio * 100).toFixed(1) + '%'
          };
        }

        return calibrated;
      })()
    `;

    const calibrated = await cdp.evaluate(evalCode, true);
    console.log('CALIBRATED OFFSETS:');
    console.log(JSON.stringify(calibrated, null, 2));

    fs.writeFileSync('scripts/calibrated_ship_offsets.json', JSON.stringify(calibrated, null, 2));
  } finally {
    chromeProc.kill();
  }
}

run().catch(console.error);
