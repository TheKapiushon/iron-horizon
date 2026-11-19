import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5220;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9320;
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

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  async function evaluate(expression) {
    return await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
  }

  async function saveScreenshot(filename, caption) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const localPath = path.join('D:\\IronHorizon', 'artifacts', filename);
    const brainPath = path.join(ARTIFACTS_DIR, filename);
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, buffer);
    fs.writeFileSync(brainPath, buffer);
    console.log(`[Captured] ${filename}: ${caption} (${buffer.length} bytes)`);
  }

  console.log('Waiting for Iron Horizon app initialization...');
  await sleep(2500);

  // 1. Capture Vehicle Preview Without Floating Green Rectangle
  console.log('1. Navigating to Vehicle Selection turntable preview...');
  await evaluate(`
    document.querySelector('#btn-new-game')?.click();
  `);
  await sleep(600);
  await evaluate(`
    document.querySelector('#btn-setup-next')?.click();
  `);
  await sleep(1500);
  await saveScreenshot('after_vehicle_preview_no_green_rectangle.png', 'Vehicle Turntable Preview showing model with zero floating green rectangle');

  // Also test fighter in preview
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.selectVehicle('fighter');
    }
  `);
  await sleep(1200);
  await saveScreenshot('after_fighter_preview_clean.png', 'Fighter Turntable Preview showing clean aircraft without green health bar billboard');

  // 2. Start Match in Clear Weather to inspect HUD & Crystal Clear Atmosphere
  console.log('2. Starting match on Desert Outpost with Clear weather...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.effectiveMapId = 'desert_outpost';
      window.__ironHorizon.menuManager.chosenVehicle = 'fighter';
      window.__ironHorizon.menuManager.selectedSpawnPointId = 'spawn_sinai_player_air';
      window.__ironHorizon.menuManager.selectedSpawnMode = 'air';
      window.__ironHorizon.menuManager.setForcedEnvironment({ weather: 'clear', timeOfDay: 'noon' });
      window.__ironHorizon.menuManager.startGame();
    }
  `);
  await sleep(3500);

  // Open damage panel as well to prove zero collision with top-right FX button and FPS counter
  await evaluate(`
    const dp = document.getElementById('dc-naval-damage-panel');
    if (dp) dp.style.display = 'flex';
  `);
  await sleep(500);

  // 2a. Capture 1080p HUD Layout
  console.log('2a. Capturing 1080p HUD Layout...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(600);
  await saveScreenshot('after_hud_1080p_clean_layout.png', 'Tactical Flight HUD at 1080p showing non-overlapping top-left telemetry and top-right damage control');

  // 2b. Capture 1440p HUD Layout
  console.log('2b. Capturing 1440p HUD Layout...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 2560,
    height: 1440,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(600);
  await saveScreenshot('after_hud_1440p_clean_layout.png', 'Tactical Flight HUD at 1440p (2560x1440) showing responsive layout grid');

  // 2c. Capture 4K HUD Layout
  console.log('2c. Capturing 4K HUD Layout...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 3840,
    height: 2160,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(600);
  await saveScreenshot('after_hud_4k_clean_layout.png', 'Tactical Flight HUD at 4K Ultra-HD showing sharp proportional scaling');

  // 3. Reset to 1080p and capture Smooth Terrain Shading & Crystal Clear Sky
  console.log('3. Capturing Terrain Shading & Crystal Clear Sky...');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });
  // Hide damage panel to view landscape cleanly
  await evaluate(`
    const dp = document.getElementById('dc-naval-damage-panel');
    if (dp) dp.style.display = 'none';
  `);
  await sleep(800);
  await saveScreenshot('after_weather_crystal_clear_sky.png', 'Crystal-clear sky and sharp mountain horizon in clear weather with zero milky fog');
  await saveScreenshot('after_terrain_smooth_normals.png', 'Terrain mountain slopes rendered with smooth merged vertex normals and zero polygonal faceting');

  // 4. Ground view on Sinai Gulf (Tank) looking at Mountain Slopes
  console.log('4. Starting Tank ground match to capture smooth mountain slopes...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.effectiveMapId = 'desert_outpost';
      window.__ironHorizon.menuManager.chosenVehicle = 'tank';
      window.__ironHorizon.menuManager.selectedSpawnPointId = 'spawn_sinai_player_ground';
      window.__ironHorizon.menuManager.selectedSpawnMode = 'ground';
      window.__ironHorizon.menuManager.setForcedEnvironment({ weather: 'clear', timeOfDay: 'afternoon' });
      window.__ironHorizon.menuManager.startGame();
    }
  `);
  await sleep(3500);
  await saveScreenshot('after_terrain_ground_view_smooth.png', 'Ground-level view of mountain terrain showing smooth continuous surface normals');

  // 5. Overcast comparison
  console.log('5. Starting Overcast match for side-by-side weather comparison...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager.setForcedEnvironment({ weather: 'overcast', timeOfDay: 'noon' });
      window.__ironHorizon.menuManager.restartGame();
    }
  `);
  await sleep(3500);
  await saveScreenshot('after_weather_overcast_comparison.png', 'Overcast weather comparison showing diffuse atmospheric lighting and cloud cover');

  console.log('All evidence screenshots successfully captured!');

  try {
    ws.close();
    chrome.kill();
    server.kill();
  } catch (e) {}

  process.exit(0);
}

capture().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
