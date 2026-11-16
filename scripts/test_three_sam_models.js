import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5180;
const DEBUG_PORT = 9250;
const URL = `http://127.0.0.1:${PORT}/`;

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  console.log('Starting Vite server on port', PORT);
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });

  await sleep(1500);

  console.log('Launching headless Chrome...');
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1280,720',
    '--no-sandbox',
    '--disable-setuid-sandbox',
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
    console.error('Failed to connect to Chrome debugging endpoint.');
    chrome.kill();
    vite.kill();
    return;
  }

  const target = targetList.find(t => t.url.includes(PORT.toString())) || targetList[0];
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
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(msg.error);
      else p.resolve(msg.result);
    }
  };

  await new Promise(r => { ws.onopen = r; });
  await send('Runtime.enable');
  await send('Page.enable');

  await sleep(1500);

  const evalRes = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
        const { DRACOLoader } = await import('/node_modules/three/examples/jsm/loaders/DRACOLoader.js');
        const THREE = await import('/node_modules/three/build/three.module.js');

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/');
        const loader = new GLTFLoader();
        loader.setDRACOLoader(dracoLoader);

        function analyzeModel(gltf, name) {
          const scene = gltf.scene;
          const box = new THREE.Box3().setFromObject(scene);
          const size = new THREE.Vector3();
          box.getSize(size);
          const center = new THREE.Vector3();
          box.getCenter(center);

          const nodes = [];
          scene.traverse(child => {
            const childBox = new THREE.Box3().setFromObject(child);
            const childSize = new THREE.Vector3();
            childBox.getSize(childSize);
            nodes.push({
              name: child.name,
              type: child.type,
              isMesh: child.isMesh,
              childCount: child.children ? child.children.length : 0,
              size: { x: +childSize.x.toFixed(3), y: +childSize.y.toFixed(3), z: +childSize.z.toFixed(3) }
            });
          });

          return {
            name,
            rawBounds: {
              min: { x: +box.min.x.toFixed(3), y: +box.min.y.toFixed(3), z: +box.min.z.toFixed(3) },
              max: { x: +box.max.x.toFixed(3), y: +box.max.y.toFixed(3), z: +box.max.z.toFixed(3) },
              size: { x: +size.x.toFixed(3), y: +size.y.toFixed(3), z: +size.z.toFixed(3) },
              center: { x: +center.x.toFixed(3), y: +center.y.toFixed(3), z: +center.z.toFixed(3) }
            },
            nodes
          };
        }

        const patriotGltf = await new Promise((res, rej) => loader.load('/models/sam_patriot.glb', res, undefined, rej));
        const s400Gltf = await new Promise((res, rej) => loader.load('/models/sam_s400.glb', res, undefined, rej));

        return {
          patriot: analyzeModel(patriotGltf, 'Patriot'),
          s400: analyzeModel(s400Gltf, 'S400')
        };
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });

  console.log('--- PATRIOT ANALYSIS ---');
  console.log(JSON.stringify(evalRes.result.value.patriot, null, 2));

  console.log('\n--- S400 ANALYSIS ---');
  console.log(JSON.stringify(evalRes.result.value.s400, null, 2));

  ws.close();
  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
