import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5214;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9314;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\3f6ecf98-e401-4a39-a979-0088240397fd';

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
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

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
    if (fs.existsSync(ARTIFACTS_DIR)) {
      fs.writeFileSync(artifactPath, buf);
    }
    console.log(`Saved screenshot: ${filename} (${buf.length} bytes) to ${artifactPath}`);
  }

  await sleep(1500);

  // 1. Open Match Setup screen to inspect Map Selector Cards
  console.log('Opening Match Setup Screen...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.showMatchSetup();
    }
  `);
  await sleep(800);
  await saveScreenshot('setup_map_selector_cards.png', 'Match Setup Map Selector (Random Option, 7 Operational Theaters, Thumbnails, Environment, Supported Vehicles)');

  // 2. Open Spawn Selection Screen at 1080p
  console.log('Opening Tactical Spawn Selection Screen at 1080p...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      // Pick Sinai Gulf and show spawn selection for Fighter
      window.__ironHorizon.menuManager._selectMap('desert_outpost');
      window.__ironHorizon.menuManager.showSpawnSelection({
        vehicleType: 'fighter'
      });
    }
  `);
  await sleep(1000);
  await saveScreenshot('spawn_screen_tactical_1080p.png', 'Tactical Spawn Screen at 1080p (>=70% Viewport, 3D Hillshade Relief, SAM Threat Rings, Distance Rings, Coordinates, Valid Pins)');

  // 3. Zoom in on the Spawn Map to show detailed relief, runway tarmac, and threat assessment
  console.log('Zooming tactical map to 160%...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager && window.__ironHorizon.menuManager.spawnSelector) {
      const ss = window.__ironHorizon.menuManager.spawnSelector;
      ss.zoom = 1.6;
      ss.panOffset = { x: -60, y: 40 };
      ss.hoveredStructureId = 'struct_sinai_e_sam';
      ss._drawTacticalMap();
      ss._updateReadout();
    }
  `);
  await sleep(800);
  await saveScreenshot('spawn_screen_zoom_detail.png', 'Tactical Spawn Screen Zoomed In (160% Zoom, Runway Markings, Hostile SAM Engagement Zone, Tooltip)');

  // 4. Capture at 1440p (2560x1440)
  console.log('Switching viewport to 1440p (2560x1440)...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 2560,
    height: 1440,
    deviceScaleFactor: 1,
    mobile: false
  });
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager && window.__ironHorizon.menuManager.spawnSelector) {
      const ss = window.__ironHorizon.menuManager.spawnSelector;
      ss.zoom = 1.0;
      ss.panOffset = { x: 0, y: 0 };
      ss._resizeCanvas();
      ss._drawTacticalMap();
    }
  `);
  await sleep(1000);
  await saveScreenshot('spawn_screen_tactical_1440p.png', 'Tactical Spawn Screen at 1440p (2560x1440 Responsive Command Console)');

  // 5. Reset to 1080p and Deploy in battle
  console.log('Resetting to 1080p and confirming deployment...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.chosenVehicle = 'fighter';
      window.__ironHorizon.menuManager.selectedSpawnPointId = 'spawn_sinai_player_runway';
      window.__ironHorizon.menuManager.selectedSpawnMode = 'runway';
      window.__ironHorizon.menuManager.startGame();
    }
  `);
  await sleep(3500);
  await saveScreenshot('ingame_spawned_at_selected_base.png', 'In-Game Deployment at Selected Airbase Runway with Spawn Protection & Tactical HUD');

  console.log('All screenshots successfully captured!');

  try {
    ws.close();
    chrome.kill();
    server.kill();
  } catch (e) {}
  process.exit(0);
}

capture().catch(err => {
  console.error('Capture script error:', err);
  process.exit(1);
});
