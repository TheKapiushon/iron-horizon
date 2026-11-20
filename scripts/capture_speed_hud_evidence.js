import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5234;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9334;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\641bbc20-aec2-4725-89fc-c88f03cda914';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureSpeedEvidence() {
  console.log(`[1/6] Starting Vite dev server on port ${PORT}...`);
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Dev server ready at ${URL}`);
        break;
      }
    } catch (e) {}
  }

  console.log(`[2/6] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_speed_hud');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--window-size=1280,720',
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

  if (!targetList || targetList.length === 0) {
    chrome.kill();
    server.kill();
    throw new Error('Failed to connect to Chrome CDP debug port');
  }

  const target = targetList[0];
  const WebSocket = globalThis.WebSocket;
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

  console.log('[3/6] Waiting for Iron Horizon game engine to load...');
  await sleep(3500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buf);
    console.log(`  📸 Captured: ${filename} (${buf.length} bytes)`);
  }

  // 1. Fighter HUD (F-22 at high cruise ~2250 km/h, Mach 1.84)
  console.log('[4/6] Spawning F-22 Fighter and accelerating to high speed...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        window.game.startMatch({
          vehicleType: 'f-22',
          weatherId: 'clear',
          teamFactions: { player: 'usa', enemy: 'russia' }
        });
      }
    `
  });
  await sleep(1500);
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.playerUnit) {
        const p = window.game.playerUnit;
        p.speed = p.maxSpeed;
        p.throttlePercent = 100;
        if (window.game.directControlHud) {
          window.game.directControlHud.updateUnit(p);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('hud_fighter_speed.png');

  // 2. Bomber HUD (B-52 Stratofortress at cruise ~1000 km/h)
  console.log('[5/6] Spawning B-52 Stratofortress at calibrated ~1000 km/h...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        window.game.startMatch({
          vehicleType: 'b-52',
          weatherId: 'clear',
          teamFactions: { player: 'usa', enemy: 'russia' }
        });
      }
    `
  });
  await sleep(1500);
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.playerUnit) {
        const p = window.game.playerUnit;
        p.speed = p.maxSpeed;
        p.throttlePercent = 100;
        if (window.game.directControlHud) {
          window.game.directControlHud.updateUnit(p);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('hud_bomber_speed.png');

  // 3. Tank HUD (M1A2 Abrams at ~67 km/h)
  console.log('[6/6] Spawning M1A2 Abrams Tank and Arleigh Burke Warship...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        window.game.startMatch({
          vehicleType: 'm1a2_abrams',
          weatherId: 'clear',
          teamFactions: { player: 'usa', enemy: 'russia' }
        });
      }
    `
  });
  await sleep(1500);
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.playerUnit) {
        const p = window.game.playerUnit;
        p.speed = p.maxSpeed;
        if (window.game.directControlHud) {
          window.game.directControlHud.updateUnit(p);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('hud_tank_speed.png');

  // 4. Ship HUD (Arleigh Burke Destroyer at ~60 km/h / 32.4 kts)
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        window.game.startMatch({
          vehicleType: 'arleigh_burke_destroyer',
          mapId: 'fortress_island',
          weatherId: 'clear',
          teamFactions: { player: 'usa', enemy: 'russia' }
        });
      }
    `
  });
  await sleep(1500);
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.playerUnit) {
        const p = window.game.playerUnit;
        p.speed = p.maxSpeed;
        p.currentTelegraphIndex = (p.telegraphSteps ? p.telegraphSteps.length - 1 : 4);
        if (window.game.directControlHud) {
          window.game.directControlHud.updateUnit(p);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('hud_ship_speed.png');

  ws.close();
  chrome.kill();
  server.kill();

  console.log('\n✅ All 4 HUD screenshots captured and saved to artifacts directory successfully!');
}

captureSpeedEvidence().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
