import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5183;
const DEBUG_PORT = 9253;
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/641bbc20-aec2-4725-89fc-c88f03cda914';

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
    '--hide-scrollbars',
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

  // Setup adjusted scale comparison
  const setupRes = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
        const { DRACOLoader } = await import('/node_modules/three/examples/jsm/loaders/DRACOLoader.js');
        const THREE = await import('/node_modules/three/build/three.module.js');

        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x131a26);

        const grid = new THREE.GridHelper(36, 36, 0x00ffcc, 0x243447);
        grid.position.y = 0;
        scene.add(grid);

        const ambLight = new THREE.AmbientLight(0xffffff, 0.9);
        scene.add(ambLight);

        const dirLight = new THREE.DirectionalLight(0xfffaed, 2.2);
        dirLight.position.set(15, 25, 20);
        scene.add(dirLight);

        const backLight = new THREE.DirectionalLight(0x64b5f6, 0.8);
        backLight.position.set(-15, 12, -20);
        scene.add(backLight);

        const dracoLoader = new DRACOLoader();
        dracoLoader.setDecoderPath('/draco/');
        const loader = new GLTFLoader();
        loader.setDRACOLoader(dracoLoader);

        // 1. Tank Model (center: x = 0, z = 0)
        const tankGltf = await new Promise((res, rej) => loader.load('/models/Tank.glb', res, undefined, rej));
        const tankRoot = tankGltf.scene;
        tankRoot.scale.setScalar(0.55);
        tankRoot.position.set(0, 0.5, 0);
        scene.add(tankRoot);

        // 2. SAM Patriot Model (left: x = -6.5, z = 0)
        const patriotGltf = await new Promise((res, rej) => loader.load('/models/sam_patriot.glb', res, undefined, rej));
        const patriotRoot = patriotGltf.scene;
        const patriotGroup = new THREE.Group();
        patriotGroup.position.set(-6.5, 0, 0);
        
        const patriotInner = new THREE.Group();
        patriotInner.scale.setScalar(0.24);
        patriotInner.rotation.y = -Math.PI * 0.5;
        patriotInner.position.set(0, 0.05, 0);
        patriotRoot.position.set(2.424, 0, 0);
        patriotInner.add(patriotRoot);
        patriotGroup.add(patriotInner);
        scene.add(patriotGroup);

        // 3. SAM S-400 Model (right: x = 6.5, z = 0)
        const s400Gltf = await new Promise((res, rej) => loader.load('/models/sam_s400.glb', res, undefined, rej));
        const s400Root = s400Gltf.scene;
        
        const truckSub = s400Root.getObjectByName('SM_S400_VarA_01_01_Truck_1001_2');
        if (truckSub) truckSub.rotation.set(0, 0, 0);
        const rocketsSub = s400Root.getObjectByName('SM_S400_VarA_01_01_Rockets_4001_0');
        if (rocketsSub) rocketsSub.rotation.set(0, 0, 0);

        const s400Group = new THREE.Group();
        s400Group.position.set(6.5, 0, 0);

        const s400Inner = new THREE.Group();
        s400Inner.scale.setScalar(0.0052);
        // Center along Z so pivot is at center of 8x8 truck wheelbase
        s400Root.position.set(0, 0.02, -320);
        s400Inner.add(s400Root);
        s400Group.add(s400Inner);
        scene.add(s400Group);

        const tBox = new THREE.Box3().setFromObject(tankRoot);
        const tSize = new THREE.Vector3(); tBox.getSize(tSize);
        const pBox = new THREE.Box3().setFromObject(patriotGroup);
        const pSize = new THREE.Vector3(); pBox.getSize(pSize);
        const sBox = new THREE.Box3().setFromObject(s400Group);
        const sSize = new THREE.Vector3(); sBox.getSize(sSize);

        const renderer = new THREE.WebGLRenderer({ antialias: true });
        renderer.setSize(1280, 720);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.1;
        document.body.appendChild(renderer.domElement);
        renderer.domElement.id = 'comparisonCanvas';
        renderer.domElement.style.position = 'absolute';
        renderer.domElement.style.top = '0';
        renderer.domElement.style.left = '0';
        renderer.domElement.style.zIndex = '999999';

        const camera = new THREE.PerspectiveCamera(45, 1280 / 720, 0.1, 100);

        window.__compScene = { scene, camera, renderer, s400Root };

        return {
          tank: { width: +tSize.x.toFixed(2), height: +tSize.y.toFixed(2), length: +tSize.z.toFixed(2) },
          patriot: { width: +pSize.x.toFixed(2), height: +pSize.y.toFixed(2), length: +pSize.z.toFixed(2) },
          s400: { width: +sSize.x.toFixed(2), height: +sSize.y.toFixed(2), length: +sSize.z.toFixed(2) }
        };
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });

  console.log('Final Adjusted Dimensions (meters):', setupRes.result.value);

  // 1. FRONT VIEW: Camera at (0, 3.2, 16), looking at (0, 1.4, 0)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const { scene, camera, renderer } = window.__compScene;
        camera.position.set(0, 3.2, 16);
        camera.lookAt(0, 1.4, 0);
        renderer.render(scene, camera);
      })()
    `
  });
  await sleep(400);
  const ssFront = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5c1_scale_front.png`, Buffer.from(ssFront.data, 'base64'));
  console.log('Updated stage5c1_scale_front.png');

  // 2. SIDE VIEW: Camera at (-16, 3.8, 0), looking at (0, 1.4, 0)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const { scene, camera, renderer } = window.__compScene;
        camera.position.set(-16, 3.8, 0);
        camera.lookAt(0, 1.4, 0);
        renderer.render(scene, camera);
      })()
    `
  });
  await sleep(400);
  const ssSide = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5c1_scale_side.png`, Buffer.from(ssSide.data, 'base64'));
  console.log('Updated stage5c1_scale_side.png');

  // 3. TOP/ISOMETRIC VIEW: Camera at (11, 15, 12), looking at (0, 0.8, 0)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const { scene, camera, renderer } = window.__compScene;
        camera.position.set(11, 15, 12);
        camera.lookAt(0, 0.8, 0);
        renderer.render(scene, camera);
      })()
    `
  });
  await sleep(400);
  const ssTop = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5c1_scale_top.png`, Buffer.from(ssTop.data, 'base64'));
  console.log('Updated stage5c1_scale_top.png');

  ws.close();
  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
