import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5185;
const DEBUG_PORT = 9255;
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

  // 1. Start game in Vehicle mode
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.menuManager.controlMode = 'Vehicle';
      window.__ironHorizon.menuManager.startGame();
    `
  });

  await sleep(800);

  // 2. Spawn both SAM units near friendly Tank
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const uTank = window.__ironHorizon.gameState.getUnits().find(u => u.team === 'player' && u.type === 'tank');
        const tx = uTank ? uTank.position.x : 10;
        const tz = uTank ? uTank.position.z : 5;

        const uLong = window.__ironHorizon.spawnUnit('sam_long', 'player', tx + 8, tz + 4, Math.PI * 0.25);
        const uMed = window.__ironHorizon.spawnUnit('sam_medium', 'player', tx - 8, tz - 4, Math.PI * 0.25);

        // Turn off camera follow and select the S-400 SAM unit
        window.__ironHorizon.setCameraFollow(false);
        window.__ironHorizon.selectUnit(uLong.id);

        const r = window.__ironHorizon.renderer;
        if (r && r.camera) {
          r.camera.position.set(tx + 4, 12, tz + 18);
          r.camera.lookAt(tx, 2, tz);
          if (r.controls) {
            r.controls.target.set(tx, 2, tz);
            r.controls.update();
          }
        }
      })()
    `
  });

  await sleep(1500);

  // Capture close-up Vehicle screenshot
  const ssVehicle = await send('Page.captureScreenshot', { format: 'png' });
  const bufVehicle = Buffer.from(ssVehicle.data, 'base64');
  const pathVehicle = `${ARTIFACT_DIR}/stage5c1_Vehicle_in_game.png`;
  fs.writeFileSync(pathVehicle, bufVehicle);
  console.log(`Saved ${pathVehicle}`);

  ws.close();
  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
