import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5184;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9275;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) break;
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
  await sleep(2500);

  async function takeScreenshot(fileName) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, fileName);
    fs.writeFileSync(outPath, buffer);
    console.log(`[Captured]: ${outPath}`);
  }

  try {
    // 1. Settings Modal
    await send('Runtime.evaluate', {
      expression: `(() => {
        document.getElementById('btn-open-settings').click();
      })()`
    });
    await sleep(600);
    await takeScreenshot('stage2_settings_modal.png');

    await send('Runtime.evaluate', {
      expression: `(() => {
        document.getElementById('btn-close-settings').click();
      })()`
    });
    await sleep(400);

    // 2. Start game with Fighter
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'fighter';
        mm.startGame();
      })()`
    });
    await sleep(2500);
    await takeScreenshot('stage2_fighter_chase.png');

    // 3. Switch to Tank sight zoom
    await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const tank = gs.getUnits().find(u => u.team === 'player' && u.type === 'tank');
        window.__ironHorizon.selectUnit(tank.id);
        const cam = window.__ironHorizon.chaseCamera;
        for (let i = 0; i < 40; i++) {
          cam.update(0.016, tank, true);
        }
      })()`
    });
    await sleep(600);
    await takeScreenshot('stage2_tank_sight_zoom.png');

    // 4. Switch to Ship chase
    await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const ship = gs.getUnits().find(u => u.team === 'player' && u.type === 'ship');
        window.__ironHorizon.selectUnit(ship.id);
        const cam = window.__ironHorizon.chaseCamera;
        for (let i = 0; i < 30; i++) {
          cam.update(0.016, ship, false);
        }
      })()`
    });
    await sleep(600);
    await takeScreenshot('stage2_ship_wave_stable.png');

    // 5. Respawn SAM Long (S-400) shoulder camera
    await send('Runtime.evaluate', {
      expression: `(() => {
        const sam = window.__ironHorizon.respawnPlayer('sam_long');
        const cam = window.__ironHorizon.chaseCamera;
        for (let i = 0; i < 30; i++) {
          cam.update(0.016, sam, false);
        }
      })()`
    });
    await sleep(600);
    await takeScreenshot('stage2_sam_shoulder_cam.png');

    console.log('All screenshots captured successfully!');
  } finally {
    ws.close();
    chrome.kill();
    server.kill();
  }
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
