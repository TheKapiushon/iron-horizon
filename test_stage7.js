import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5190;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9230;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createCdpConnection(wsUrl, prefix = '') {
  const ws = new WebSocket(wsUrl);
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
    if (msg.method === 'Runtime.consoleAPICalled') {
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      console.log(`[${prefix} Browser]`, ...texts);
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  return new Promise((resolve) => {
    ws.onopen = () => resolve({ ws, send });
  });
}

async function main() {
  console.log('=== Stage 7: Real Models & Optimization Verification ===');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Start Vite preview server
  console.log('1. Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', d => {
    const s = d.toString().trim();
    if (s) console.log('[Vite Preview]:', s);
  });

  for (let i = 0; i < 25; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite preview server is ready.');
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome headless with WebGL & GPU enabled
  console.log('2. Launching Chrome headless...');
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
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging endpoint.');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  console.log('3. Connecting CDP to target:', target.title);
  const { ws, send } = await createCdpConnection(target.webSocketDebuggerUrl, 'IronHorizon');

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');

  await sleep(1500);

  // 4. Start battle from menu
  console.log('4. Launching skirmish battle...');
  await send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-open-newgame').click();
      setTimeout(() => {
        document.getElementById('btn-launch-battle').click();
      }, 300);
    `
  });

  // Wait 3.5s for 3D models to load asynchronously via GLTFLoader/Draco
  console.log('5. Waiting for models to load and unpack...');
  await sleep(3500);

  // 5. Inspect active unit meshes in renderer
  const meshInspectionRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const renderer = window.__ironHorizon.renderer;
        const results = [];
        renderer.unitMeshes.forEach((mesh, id) => {
          const hasRealModel = Boolean(mesh.getObjectByName('unitModelMesh'));
          const hasPlaceholder = Boolean(mesh.getObjectByName('placeholderVisual'));
          const hasHealthBar = Boolean(mesh.getObjectByName('healthBarGroup'));
          const modelGroup = mesh.getObjectByName('unitModelMesh');
          let childCount = 0;
          if (modelGroup) {
            modelGroup.traverse(n => { if (n.isMesh) childCount++; });
          }
          results.push({
            id,
            type: mesh.userData.unitType,
            team: mesh.userData.team,
            hasRealModel,
            hasPlaceholder,
            hasHealthBar,
            meshCount: childCount,
            pos: { x: +mesh.position.x.toFixed(1), y: +mesh.position.y.toFixed(1), z: +mesh.position.z.toFixed(1) }
          });
        });
        return results;
      })()
    `,
    returnByValue: true
  });

  console.log('Active Unit Meshes Status:');
  console.log(JSON.stringify(meshInspectionRes.result.value, null, 2));

  // 6. Measure live FPS over 100 frames
  console.log('6. Measuring live rendering FPS over 100 frames...');
  const fpsMeasurementRes = await send('Runtime.evaluate', {
    awaitPromise: true,
    expression: `
      new Promise((resolve) => {
        let frames = 0;
        const maxFrames = 100;
        let lastTime = performance.now();
        const deltas = [];

        function frame(now) {
          const dt = now - lastTime;
          deltas.push(dt);
          lastTime = now;
          frames++;
          if (frames < maxFrames) {
            requestAnimationFrame(frame);
          } else {
            const avgDt = deltas.slice(5).reduce((a, b) => a + b, 0) / (deltas.length - 5);
            const fps = 1000 / avgDt;
            resolve({
              fps: +fps.toFixed(1),
              sampleCount: deltas.length,
              avgFrameTimeMs: +avgDt.toFixed(2),
              minDt: +Math.min(...deltas.slice(5)).toFixed(2),
              maxDt: +Math.max(...deltas.slice(5)).toFixed(2)
            });
          }
        }
        requestAnimationFrame(frame);
      })
    `,
    returnByValue: true
  });

  console.log('FPS Measurement Result:', fpsMeasurementRes.result.value);

  // 7. Test Service Worker & PWA Offline Mode
  console.log('7. Testing PWA Offline Mode & Caching...');
  const swStatusRes = await send('Runtime.evaluate', {
    awaitPromise: true,
    expression: `
      (async () => {
        const swReady = 'serviceWorker' in navigator;
        let registered = false;
        let controller = Boolean(navigator.serviceWorker?.controller);
        if (swReady) {
          const reg = await navigator.serviceWorker.ready;
          registered = Boolean(reg);
        }
        const cacheKeys = await window.caches?.keys() || [];
        let cachedModelsCount = 0;
        if (cacheKeys.length > 0) {
          const cache = await window.caches.open(cacheKeys[0]);
          const testTank = await cache.match('/models/Tank.glb');
          const testFighter = await cache.match('/models/Fighter.glb');
          const testShip = await cache.match('/models/Ship.glb');
          if (testTank) cachedModelsCount++;
          if (testFighter) cachedModelsCount++;
          if (testShip) cachedModelsCount++;
        }
        return {
          swReady,
          registered,
          controller,
          cacheKeys,
          cachedModelsCount
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Service Worker & Cache Status:', swStatusRes.result.value);

  // Emulate offline network conditions and test fetching cached assets
  console.log('8. Emulating offline network condition...');
  await send('Network.emulateNetworkConditions', {
    offline: true,
    latency: 0,
    downloadThroughput: 0,
    uploadThroughput: 0
  });

  const offlineFetchRes = await send('Runtime.evaluate', {
    awaitPromise: true,
    expression: `
      (async () => {
        try {
          const res1 = await fetch('/models/Fighter.glb');
          const res2 = await fetch('/models/Tank.glb');
          const res3 = await fetch('/data/units.json');
          return {
            offlineSuccess: res1.ok && res2.ok && res3.ok,
            fighterStatus: res1.status,
            tankStatus: res2.status,
            unitsJsonStatus: res3.status
          };
        } catch (err) {
          return { offlineSuccess: false, error: err.message };
        }
      })()
    `,
    returnByValue: true
  });
  console.log('Offline Fetch Result:', offlineFetchRes.result.value);

  // Restore network
  await send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1
  });

  // 9. Capture screenshot of 3D models in action
  console.log('9. Capturing battlefield screenshot...');
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const screenshotPath = path.join(ARTIFACT_DIR, 'stage7_models.png');
  fs.writeFileSync(screenshotPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`Saved screenshot to: ${screenshotPath}`);

  // 10. Clean up
  console.log('10. Cleaning up processes...');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}

  console.log('=== Stage 7 Testing Completed Successfully ===');
}

main().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
