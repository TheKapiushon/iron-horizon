import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5215;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9315;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\641bbc20-aec2-4725-89fc-c88f03cda914';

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
    '--window-size=1920,1080',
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

  async function saveScreenshot(filename, desc) {
    console.log(`Capturing ${desc}...`);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(data, 'base64');
    const localPath = path.join('D:\\IronHorizon', filename);
    const artifactPath = path.join(ARTIFACTS_DIR, filename);

    fs.writeFileSync(localPath, buf);
    try {
      fs.writeFileSync(artifactPath, buf);
    } catch (e) {
      console.warn('Could not write to artifact dir:', e.message);
    }
    console.log(`Saved ${filename} (${buf.length} bytes)`);
  }

  await sleep(1500);

  // 1. Navigate to Vehicle Selection and then Loadout for F-22
  console.log('Navigating to Vehicle Select and Loadout for F-22...');
  await evaluate(`(() => {
    const app = window.__ironHorizon;
    if (app && app.menuManager) {
      app.menuManager.chosenVehicle = 'f-22';
      app.menuManager.currentLoadout = [];
      app.menuManager.showLoadout();
    }
  })()`);
  await sleep(1000);
  await saveScreenshot('loadout_presets_fighter_air_superiority.png', 'Fighter Air Superiority Preset & Expanded Weapons');

  // 2. Click STRIKE preset
  console.log('Activating STRIKE preset...');
  await evaluate(`(() => {
    const btn = document.querySelector('.preset-pill-btn[data-preset="strike"]');
    if (btn) btn.click();
  })()`);
  await sleep(600);
  await saveScreenshot('loadout_preset_strike.png', 'Fighter Strike Preset Loadout');

  // 3. Click SEAD preset
  console.log('Activating SEAD preset...');
  await evaluate(`(() => {
    const btn = document.querySelector('.preset-pill-btn[data-preset="sead"]');
    if (btn) btn.click();
  })()`);
  await sleep(600);
  await saveScreenshot('loadout_preset_sead.png', 'Fighter SEAD Preset Loadout');

  // 4. Bomber Loadout
  console.log('Switching to Bomber B-52 and inspecting loadout...');
  await evaluate(`(() => {
    const app = window.__ironHorizon;
    if (app && app.menuManager) {
      app.menuManager.chosenVehicle = 'b-52';
      app.menuManager.currentLoadout = [];
      app.menuManager.showLoadout();
    }
  })()`);
  await sleep(800);
  await saveScreenshot('loadout_preset_bomber.png', 'Strategic Bomber Internal Bay Presets');

  // 5. Start Game with F-22 Strike Loadout and Capture In-Game Combat
  console.log('Starting direct play with F-22...');
  await evaluate(`(() => {
    const app = window.__ironHorizon;
    if (app && app.menuManager) {
      app.menuManager.chosenVehicle = 'f-22';
      app.menuManager.currentLoadout = [];
      app.menuManager.startGame();
    }
  })()`);
  await sleep(3500);

  // Fire cannon bursts in direct control
  await evaluate(`(() => {
    const gs = window.__ironHorizon.gameState;
    if (gs && gs.playerVehicle) {
      gs.playerVehicle.speed = 32.0;
      for (let i = 0; i < 6; i++) {
        gs.playerVehicle.shootDirect(gs);
      }
    }
  })()`);
  await sleep(800);
  await saveScreenshot('combat_new_weapons_fire.png', 'In-Game Direct Control Combat with New Weapons');

  console.log('All screenshots captured successfully!');

  try {
    chrome.kill();
    server.kill();
  } catch (e) {}
  process.exit(0);
}

capture().catch(err => {
  console.error('Fatal capture error:', err);
  process.exit(1);
});
