import { spawn } from 'child_process';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5181;
const DEBUG_PORT = 9251;
const URL = `http://127.0.0.1:${PORT}/`;

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });
  await sleep(1500);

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

  const res = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
        const { DRACOLoader } = await import('/node_modules/three/examples/jsm/loaders/DRACOLoader.js');
        const THREE = await import('/node_modules/three/build/three.module.js');

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/');
        const loader = new GLTFLoader();
        loader.setDRACOLoader(dracoLoader);

        const s400Gltf = await new Promise((res, rej) => loader.load('/models/sam_s400.glb', res, undefined, rej));
        const scene = s400Gltf.scene;

        const info = [];
        scene.traverse(child => {
          info.push({
            name: child.name,
            pos: child.position.toArray().map(v => +v.toFixed(3)),
            rot: [child.rotation.x, child.rotation.y, child.rotation.z].map(v => +v.toFixed(3)),
            scale: child.scale.toArray().map(v => +v.toFixed(3)),
            isMesh: !!child.isMesh
          });
        });

        // Also check truck vs rockets local boxes
        const truckNode = scene.getObjectByName('SM_S400_VarA_01_01_Truck_1_3');
        const rocketNode = scene.getObjectByName('SM_S400_VarA_01_01_Rockets_4_1');

        const tBox = new THREE.Box3().setFromObject(truckNode);
        const rBox = new THREE.Box3().setFromObject(rocketNode);

        return {
          nodes: info,
          truckBounds: { min: tBox.min.toArray(), max: tBox.max.toArray() },
          rocketBounds: { min: rBox.min.toArray(), max: rBox.max.toArray() }
        };
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });

  console.log(JSON.stringify(res.result.value, null, 2));

  ws.close();
  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
