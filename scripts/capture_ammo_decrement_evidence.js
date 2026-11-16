import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5208;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9308;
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
  console.log('Connected to Chrome CDP WebSocket');

  await send('Page.enable');
  await send('Runtime.enable');

  console.log('Navigating and awaiting start...');
  await sleep(2000);

  async function takeScreenshot(filename) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const localPath = path.join('D:\\IronHorizon', filename);
    const artifactPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(localPath, buffer);
    fs.writeFileSync(artifactPath, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes) to ${artifactPath}`);
  }

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      console.error('Eval error:', res.exceptionDetails);
    }
    return res.result ? res.result.value : null;
  }

  // 1. Launch battle directly via menuManager
  console.log('Starting battle via menuManager...');
  await evaluate(`
    (async () => {
      if (window.__ironHorizon && window.__ironHorizon.menuManager) {
        window.__ironHorizon.menuManager.chosenVehicle = 'tank';
        window.__ironHorizon.menuManager.startGame();
      }
    })()
  `);
  await sleep(4000);

  // 2. Select Weapon 4 (7.62mm Coaxial MG) initial state (250/250)
  console.log('Selecting Coaxial MG before firing...');
  await evaluate(`
    (() => {
      const u = window.__ironHorizon?.gameState?.getSelectedUnit();
      if (u) {
        u.selectWeapon(3); // 7.62mm Coax MG
      }
    })()
  `);
  await sleep(600);

  // Capture Initial Ammo State Screenshot
  console.log('Capturing Initial Ammo Counter Screenshot...');
  await takeScreenshot('ammo_counter_sustained_fire_initial.png');

  // 3. Perform Sustained Fire via directInput (Hold mouse0 for 800ms)
  console.log('Holding fire for sustained burst via directInput...');
  await evaluate(`
    (() => {
      if (window.__ironHorizon?.directInput) {
        window.__ironHorizon.directInput.mouseButtons.add(0);
      }
    })()
  `);
  await sleep(900); // 900ms = ~11-12 rounds discharged @ 12.5rps

  // Capture Active Sustained Fire Ammo Decrement Screenshot
  console.log('Capturing Active Ammo Decrement Screenshot...');
  await takeScreenshot('ammo_counter_sustained_fire_active.png');

  // Release fire
  await evaluate(`
    (() => {
      if (window.__ironHorizon?.directInput) {
        window.__ironHorizon.directInput.mouseButtons.delete(0);
      }
    })()
  `);
  await sleep(400);

  // 4. Switch to Main Cannon (AP Shell 1/1, reserve 20) and fire to show reload progress
  console.log('Switching to 75mm APCBC Cannon and firing shell...');
  await evaluate(`
    (() => {
      const u = window.__ironHorizon?.gameState?.getSelectedUnit();
      if (u) {
        u.selectWeapon(0); // 75mm AP shell
      }
      if (window.__ironHorizon?.directInput) {
        window.__ironHorizon.directInput.mouseButtons.add(0);
      }
    })()
  `);
  await sleep(150);
  await evaluate(`
    (() => {
      if (window.__ironHorizon?.directInput) {
        window.__ironHorizon.directInput.mouseButtons.delete(0);
      }
    })()
  `);
  await sleep(350);

  // Capture Reload Progress Screenshot
  console.log('Capturing Reload State Screenshot...');
  await takeScreenshot('ammo_counter_reload_progress.png');

  console.log('Closing browser and preview server...');
  chrome.kill();
  server.kill();
  console.log('All screenshots captured successfully!');
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
