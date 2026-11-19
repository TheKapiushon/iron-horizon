import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/';
const DEBUG_PORT = 9416;
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_sg_diag';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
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

  if (!targetList || targetList.length === 0) {
    throw new Error('Failed to connect to Chrome debug port');
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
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
  console.log('Connected to Chrome CDP WebSocket');

  await send('Page.enable');
  await send('Runtime.enable');

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      console.error('Eval error for', expression, res.exceptionDetails);
    }
    return res.result ? res.result.value : null;
  }

  await sleep(2500);

  const targets = ['f-15', 'f-18', 'f-16', 'f-22', 'f-35', 'a-10'];

  const results = await evaluate(`
    (async () => {
      const { modelLoader } = await import('/src/render/modelLoader.js');
      const { getModelConfig } = await import('/src/render/modelConfig.js');
      const unitsConfig = await (await fetch('/data/units.json')).json();
      const THREE = window.THREE;

      const targets = ${JSON.stringify(targets)};
      const report = {};

      for (const key of targets) {
        const unitSpec = unitsConfig.units?.[key] || { id: key, baseClass: 'fighter' };
        const cfg = getModelConfig(key);

        try {
          await modelLoader.loadModel(key);
        } catch (e) {
          console.warn('loadModel err', key, e);
        }

        const instance = modelLoader.createInstance(key, 'player', { unitSpec });
        if (!instance) {
          report[key] = { error: 'Instance is null', cfg };
          continue;
        }

        instance.updateMatrixWorld(true);
        const rootBox = new THREE.Box3().setFromObject(instance);
        const meshVisual = instance.getObjectByName('meshVisual');
        const meshBox = meshVisual ? new THREE.Box3().setFromObject(meshVisual) : null;

        const nodes = [];
        instance.traverse((node) => {
          const isRelevant = node.name.startsWith('hp_') ||
                            node.name.startsWith('pylon_') ||
                            node.name.startsWith('weapon_') ||
                            node.name.startsWith('nozzleNode_') ||
                            node.name.startsWith('mesh_') ||
                            node.name === 'fighterHardpoints' ||
                            node.name === 'meshVisual' ||
                            node.name === 'innerModelTransform' ||
                            node.name === 'unitModelMesh';
          if (isRelevant) {
            const wp = new THREE.Vector3();
            const ws = new THREE.Vector3();
            node.getWorldPosition(wp);
            node.getWorldScale(ws);
            const b = new THREE.Box3().setFromObject(node);

            nodes.push({
              name: node.name,
              parent: node.parent ? node.parent.name : null,
              localPos: [Number(node.position.x.toFixed(3)), Number(node.position.y.toFixed(3)), Number(node.position.z.toFixed(3))],
              localScale: [Number(node.scale.x.toFixed(3)), Number(node.scale.y.toFixed(3)), Number(node.scale.z.toFixed(3))],
              localRot: [Number(node.rotation.x.toFixed(3)), Number(node.rotation.y.toFixed(3)), Number(node.rotation.z.toFixed(3))],
              worldPos: [Number(wp.x.toFixed(3)), Number(wp.y.toFixed(3)), Number(wp.z.toFixed(3))],
              worldScale: [Number(ws.x.toFixed(3)), Number(ws.y.toFixed(3)), Number(ws.z.toFixed(3))],
              worldBox: {
                min: [Number(b.min.x.toFixed(2)), Number(b.min.y.toFixed(2)), Number(b.min.z.toFixed(2))],
                max: [Number(b.max.x.toFixed(2)), Number(b.max.y.toFixed(2)), Number(b.max.z.toFixed(2))],
                size: [Number((b.max.x - b.min.x).toFixed(2)), Number((b.max.y - b.min.y).toFixed(2)), Number((b.max.z - b.min.z).toFixed(2))]
              }
            });
          }
        });

        report[key] = {
          cfg: {
            scale: cfg?.scale,
            rotation: cfg?.rotation,
            offset: cfg?.offset,
            targetLength: cfg?.targetLength,
            targetSpan: cfg?.targetSpan
          },
          rootBox: {
            min: [Number(rootBox.min.x.toFixed(2)), Number(rootBox.min.y.toFixed(2)), Number(rootBox.min.z.toFixed(2))],
            max: [Number(rootBox.max.x.toFixed(2)), Number(rootBox.max.y.toFixed(2)), Number(rootBox.max.z.toFixed(2))],
            size: [Number((rootBox.max.x - rootBox.min.x).toFixed(2)), Number((rootBox.max.y - rootBox.min.y).toFixed(2)), Number((rootBox.max.z - rootBox.min.z).toFixed(2))]
          },
          meshBox: meshBox ? {
            min: [Number(meshBox.min.x.toFixed(2)), Number(meshBox.min.y.toFixed(2)), Number(meshBox.min.z.toFixed(2))],
            max: [Number(meshBox.max.x.toFixed(2)), Number(meshBox.max.y.toFixed(2)), Number(meshBox.max.z.toFixed(2))],
            size: [Number((meshBox.max.x - meshBox.min.x).toFixed(2)), Number((meshBox.max.y - meshBox.min.y).toFixed(2)), Number((meshBox.max.z - meshBox.min.z).toFixed(2))]
          } : null,
          nodes
        };
      }

      return report;
    })()
  `);

  fs.writeFileSync('D:\\IronHorizon\\scripts\\scene_graph_report.json', JSON.stringify(results, null, 2));
  console.log('Saved report to D:\\IronHorizon\\scripts\\scene_graph_report.json');

  chrome.kill();
}

run().catch(err => {
  console.error('Error running diagnostic:', err);
  process.exit(1);
});
