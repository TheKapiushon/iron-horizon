import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5184;
const DEBUG_PORT = 9254;
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/641bbc20-aec2-4725-89fc-c88f03cda914';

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

  // 1. Start game in Vehicle mode
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.menuManager.controlMode = 'Vehicle';
      window.__ironHorizon.menuManager.startGame();
    `
  });

  await sleep(1000);

  // 2. Spawn both SAM units near the friendly player base in Vehicle mode
  const spawnRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const uLong = window.__ironHorizon.spawnUnit('sam_long', 'player', 16, 4, Math.PI * 0.25);
        const uMed = window.__ironHorizon.spawnUnit('sam_medium', 'player', 6, 14, Math.PI * 0.25);
        return {
          longId: uLong.id,
          longName: uLong.name,
          longHp: uLong.health,
          medId: uMed.id,
          medName: uMed.name,
          medHp: uMed.health
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Spawned units status:', spawnRes.result.value);

  // Wait 1.5s for 3D GLB models to load and replace placeholders
  await sleep(1500);

  // 3. Move camera to view the spawned units on the battlefield
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const r = window.__ironHorizon.renderer;
        if (r && r.camera) {
          r.camera.position.set(22, 14, 20);
          r.camera.lookAt(11, 2, 8);
          if (r.controls) {
            r.controls.target.set(11, 2, 8);
            r.controls.update();
          }
        }
      })()
    `
  });

  await sleep(500);

  // 4. Capture screenshot of Vehicle mode with Tank, Patriot, and S-400
  const ssVehicle = await send('Page.captureScreenshot', { format: 'png' });
  const bufVehicle = Buffer.from(ssVehicle.data, 'base64');
  const pathVehicle = `${ARTIFACT_DIR}/stage5c1_Vehicle_in_game.png`;
  fs.writeFileSync(pathVehicle, bufVehicle);
  console.log(`Saved ${pathVehicle}`);

  // 5. Check meshes inside renderer
  const meshCheck = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const r = window.__ironHorizon.renderer;
        const gs = window.__ironHorizon.gameState;
        const units = gs.getUnits();
        const results = [];
        for (const u of units) {
          const meshGroup = r.unitMeshes.get(u.id);
          const hasModel = meshGroup ? Boolean(meshGroup.getObjectByName('unitModelMesh')) : false;
          results.push({
            id: u.id,
            type: u.type,
            name: u.name,
            hasMesh: Boolean(meshGroup),
            has3DModel: hasModel
          });
        }
        return results;
      })()
    `,
    returnByValue: true
  });
  console.log('Unit meshes in renderer:', meshCheck.result.value);

  ws.close();
  chrome.kill();
  vite.kill();
  console.log('Stage 5C-1 Vehicle test completed successfully!');
  process.exit(0);
}

run().catch(err => {
  console.error('Error during test:', err);
  process.exit(1);
});
