import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9277;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage5Capture() {
  console.log('=== Iron Horizon Stage 5 Visual Verification & Capture ===');

  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('[Server ready]:', URL);
        break;
      }
    } catch (e) {}
  }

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
    console.error('Failed to get CDP targets');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();
  const consoleErrors = [];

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
      const type = msg.params.type;
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      const text = texts.join(' ');
      if (type === 'error' && !text.includes('favicon')) {
        consoleErrors.push(text);
        console.error('[BROWSER ERROR]:', text);
      }
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('[CDP]: Connected to Chrome');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  await sleep(2500);

  // Helper to click DOM selector
  async function clickSelector(sel) {
    const res = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const el = document.querySelector('${sel}');
          if (el) { el.click(); return true; }
          return false;
        })()
      `,
      returnByValue: true
    });
    return res && res.result && res.result.value;
  }

  // 1. Pick Tank in Vehicle Select
  console.log('Selecting Tank vehicle...');
  await clickSelector('.vehicle-card[data-vehicle="tank"]');
  await sleep(200);
  await clickSelector('#btn-deploy');
  await sleep(2000);

  // Fire Tank main gun & trigger recoil
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ih_game?.gameState?.getSelectedUnit();
        if (u) {
          u.applyDirectCommand({ primaryFire: true, fire: true, steer: 0, throttle: 0 });
        }
      })()
    `
  });
  await sleep(250);

  // Capture Tank screenshot
  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  const p1 = path.join(ARTIFACT_DIR, 'stage5_tank_weapons.png');
  fs.writeFileSync(p1, Buffer.from(shot1.data, 'base64'));
  console.log('[SAVED]: stage5_tank_weapons.png');

  // 2. Switch to Ship
  console.log('Switching to Ship...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const gs = window.__ih_game?.gameState;
        if (gs) {
          const ship = gs.getUnits().find(u => u.type === 'ship' && u.team === 'player');
          if (ship) {
            gs.selectUnit(ship.id);
            ship.isDirectControlled = true;
          }
        }
      })()
    `
  });
  await sleep(1500);

  // Fire 40mm AA and Space missile launch
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ih_game?.gameState?.getSelectedUnit();
        if (u) {
          u.selectWeapon(4); // cruise missile
          u.applyDirectCommand({ primaryFire: true, fire: true, secondaryFire: true, steer: 0, throttle: 0 });
        }
      })()
    `
  });
  await sleep(350);

  // Capture Ship screenshot
  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  const p2 = path.join(ARTIFACT_DIR, 'stage5_ship_weapons.png');
  fs.writeFileSync(p2, Buffer.from(shot2.data, 'base64'));
  console.log('[SAVED]: stage5_ship_weapons.png');

  server.kill();
  chrome.kill();
  ws.close();

  console.log(`=== Capture Complete (Console errors: ${consoleErrors.length}) ===`);
  if (consoleErrors.length > 0) {
    console.error('Console errors detected:', consoleErrors);
    process.exit(1);
  }
}

runStage5Capture().catch(e => {
  console.error(e);
  process.exit(1);
});
