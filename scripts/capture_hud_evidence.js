import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5212;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9312;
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
    fs.writeFileSync(artifactPath, buf);
    console.log(`Saved screenshot: ${filename} (${buf.length} bytes) to ${artifactPath}`);
  }

  await sleep(1500);

  // 1. Menu Screen: Breadcrumbs & Derived Specs for F-22
  console.log('Navigating to Vehicle Select Screen to inspect breadcrumbs and derived specs...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.openMatchSetup();
      window.__ironHorizon.menuManager.openVehicleSelect();
      window.__ironHorizon.menuManager.selectVehicle('f-22');
    }
  `);
  await sleep(1000);
  await saveScreenshot('menu_breadcrumbs_and_specs.png', 'Vehicle Selection Screen (Breadcrumbs & Realistic Specs)');

  // 2. Launch Match with F-22 Fighter
  console.log('Launching battle with F-22 Fighter...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.startBattle();
    }
  `);
  await sleep(2500);
  await saveScreenshot('hud_fighter.png', 'Fighter In-Game HUD (Airspeed, Altitude, Compass, Weapon Hotbar)');

  // 3. Switch to B-52 Bomber
  console.log('Switching vehicle to B-52 Bomber...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.gameState) {
      window.__ironHorizon.gameState.switchPlayerVehicle('b-52');
    }
  `);
  await sleep(2500);
  await saveScreenshot('hud_bomber.png', 'Bomber In-Game HUD (BOMBS Counter, Cruise Altitude, CCIP, Bomber Controls Hint)');

  // 4. Switch to Tank
  console.log('Switching vehicle to M1A2 Abrams Tank...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.gameState) {
      window.__ironHorizon.gameState.switchPlayerVehicle('m1a2_abrams');
    }
  `);
  await sleep(2500);
  await saveScreenshot('hud_tank.png', 'Tank In-Game HUD (Gear dial, RPM, Speed km/h, Coax MG, Shell hotbar)');

  // 5. Switch to Ship
  console.log('Switching vehicle to Arleigh Burke Destroyer...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.gameState) {
      window.__ironHorizon.gameState.switchPlayerVehicle('arleigh_burke_destroyer');
    }
  `);
  await sleep(2500);
  await saveScreenshot('hud_ship.png', 'Ship In-Game HUD (Telegraph, Speed kt/kmh, Dual Turrets, Damage Panel)');

  // 6. Switch to SAM
  console.log('Switching vehicle to S-400 SAM Battery...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.gameState) {
      window.__ironHorizon.gameState.switchPlayerVehicle('s-400');
    }
  `);
  await sleep(2500);
  await saveScreenshot('hud_sam.png', 'SAM In-Game HUD (Radar PPI Scope, Missile Canisters, Aim Reticle)');

  console.log('Closing browser and preview server...');
  ws.close();
  chrome.kill();
  server.kill();
  console.log('All screenshots captured successfully!');
  process.exit(0);
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
