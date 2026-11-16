import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5198;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9295;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Preview server ready at', URL);
        break;
      }
    } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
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
  await send('Page.enable');
  await send('Runtime.enable');
  await sleep(4000);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${outPath} (${buffer.length} bytes)`);
  }

  try {
    // 1. Click New Game button
    console.log('Clicking New Game button...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const btnNew = document.getElementById('btn-new-game');
        if (btnNew) btnNew.click();
      })()`
    });
    await sleep(600);

    // 2. Click Launch Battle -> triggers Spawn Selection screen
    console.log('Clicking Launch Battle to open Spawn Selection screen...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const btnLaunch = document.getElementById('btn-launch-battle');
        if (btnLaunch) btnLaunch.click();
      })()`
    });
    await sleep(1000);
    await takeScreenshot('stage_spawn_selection_en.png');

    // 3. Switch language to Persian RTL inside the modal
    console.log('Switching to Persian RTL...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        if (window.__ironHorizon) {
          window.__ironHorizon.setLanguage('fa');
          const mm = window.__ironHorizon.menuManager;
          if (mm && mm.spawnSelector) {
            mm.spawnSelector.render();
          }
        }
      })()`
    });
    await sleep(1000);
    await takeScreenshot('stage_spawn_selection_fa.png');

    // 4. Click Deploy to start match with chosen spawn
    console.log('Clicking Deploy / To Battle...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const btnDeploy = document.getElementById('btn-spawn-deploy');
        if (btnDeploy) btnDeploy.click();
      })()`
    });
    await sleep(4000);

    // 5. Update camera and take in-game screenshot
    console.log('Capturing in-game screenshot at spawn point with spawn protection...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        const cam = window.__ironHorizon.chaseCamera;
        if (cam && sel) {
          for (let i = 0; i < 40; i++) cam.update(0.016, sel, false);
        }
      })()`
    });
    await sleep(800);
    await takeScreenshot('stage_spawn_deployed_in_game.png');

    console.log('All workflow screenshots captured successfully!');
  } finally {
    ws.close();
    chrome.kill();
    server.kill();
  }
}

capture().catch(err => {
  console.error('Capture script error:', err);
  process.exit(1);
});
