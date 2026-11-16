import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5222;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9322;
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

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise(r => ws.onopen = r);

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

  console.log('Waiting 3s for game engine initialization...');
  await sleep(3000);

  async function takeScreenshot(filename) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filename, buffer);
    if (fs.existsSync(ARTIFACTS_DIR)) {
      fs.writeFileSync(path.join(ARTIFACTS_DIR, filename), buffer);
    }
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  // 1. Capture Match Setup screen with Faction Selection
  console.log('Scene 1: Match Setup Screen (Factions: USA vs Russia)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.menuManager) {
        app.menuManager.showScreen('MATCH_SETUP');
      }
    })()`
  });
  await sleep(1500);
  await takeScreenshot('faction_match_setup_selection.png');

  // 2. Capture Vehicle Selection: USA Roster (F-35 / F-22)
  console.log('Scene 2: USA Vehicle Roster (F-35 / F-22)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.menuManager) {
        app.menuManager.playerFaction = 'usa';
        app.menuManager.enemyFaction = 'russia';
        app.menuManager.chosenVehicle = 'f-35';
        app.menuManager.showScreen('VEHICLE_SELECT');
      }
    })()`
  });
  await sleep(2500);
  await takeScreenshot('faction_roster_vehicle_selection_usa.png');

  // 3. Capture Vehicle Selection: Russia Roster (Su-57 / Su-35)
  console.log('Scene 3: Russia Vehicle Roster (Su-57 / Su-35)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.menuManager) {
        app.menuManager.playerFaction = 'russia';
        app.menuManager.enemyFaction = 'usa';
        app.menuManager.chosenVehicle = 'su-57';
        app.menuManager.renderVehicleSelect();
        if (app.menuManager.vehiclePreview) {
          app.menuManager.vehiclePreview.setVehicle('su-57', 'russia');
        }
      }
    })()`
  });
  await sleep(2500);
  await takeScreenshot('faction_roster_vehicle_selection_russia.png');

  // 4. Capture In-Game Combat View with Faction Battle & Active Doctrine
  console.log('Scene 4: In-Game Combat View with USA vs Russia...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app) {
        app.matchConfig = {
          playerFaction: 'usa',
          enemyFaction: 'russia',
          selectedVehicle: 'f-22',
          mapId: 'sinai_gulf',
          weather: 'clear',
          timeOfDay: 'noon',
          difficulty: 'medium'
        };
        app.startMatch();
      }
    })()`
  });
  await sleep(3000);
  await takeScreenshot('faction_ingame_battle_doctrine.png');

  console.log('Closing browser and server...');
  try {
    chrome.kill();
    server.kill();
  } catch (e) {}
  process.exit(0);
}

capture().catch(err => {
  console.error('Error during capture:', err);
  process.exit(1);
});
