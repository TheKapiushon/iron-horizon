import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const DEBUG_PORT = 9285;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

const chromeProc = spawn(CHROME_PATH, [
  `--remote-debugging-port=${DEBUG_PORT}`,
  '--headless=new',
  '--no-sandbox',
  '--user-data-dir=C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794/chrome_tmp_test_shots',
  '--window-size=1920,1080',
  'http://localhost:5175/'
]);

async function run() {
  await new Promise(r => setTimeout(r, 2500));
  const list = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
  const ws = new WebSocket(list[0].webSocketDebuggerUrl);
  await new Promise(res => { ws.onopen = res; });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }));
  ws.send(JSON.stringify({ id: 2, method: 'Page.enable' }));
  await new Promise(r => setTimeout(r, 3000));

  let msgId = 100;
  async function send(method, params = {}) {
    return new Promise(resolve => {
      const id = msgId++;
      ws.send(JSON.stringify({ id, method, params }));
      const handler = e => {
        const d = JSON.parse(e.data);
        if (d.id === id) {
          ws.removeEventListener('message', handler);
          resolve(d.result);
        }
      };
      ws.addEventListener('message', handler);
    });
  }

  async function evaluate(expr) {
    const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return res?.result?.value;
  }

  async function captureShot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Captured screenshot: ${outPath} (${(buffer.length/1024).toFixed(1)} KB)`);
    return outPath;
  }

  // 1. Scene 1: Open Sea Scene (Frigate)
  await evaluate(`
    (() => {
      const u = window.game.respawnPlayer('ship');
      if (u) {
        u.position.x = -2100;
        u.position.y = 0;
        u.position.z = -1800;
      }
    })()
  `);
  await new Promise(r => setTimeout(r, 3000));
  await captureShot('perf_scene1_opensea_60fps.png');

  // 2. Scene 2: Carrier Scene (USS Nimitz)
  await evaluate(`
    (() => {
      const u = window.game.respawnPlayer('uss_nimitz_cvn-68_aircraft_carrier');
      if (u) {
        u.position.x = -2100;
        u.position.y = 0;
        u.position.z = -1800;
      }
    })()
  `);
  await new Promise(r => setTimeout(r, 3500));
  await captureShot('perf_scene2_carrier_60fps.png');

  // 3. Scene 3: Ground Combat (M1A2 Tank)
  await evaluate(`
    (() => {
      const u = window.game.respawnPlayer('tank');
      if (u) {
        const y = window.game.gameState.terrain.getTerrainHeight(0, 0);
        u.position.x = 0;
        u.position.y = y;
        u.position.z = 0;
      }
    })()
  `);
  await new Promise(r => setTimeout(r, 3000));
  await captureShot('perf_scene3_groundcombat_60fps.png');

  chromeProc.kill();
  process.exit(0);
}

run();
