import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5198;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9297;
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

  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('Launching headless Chrome with clean profile on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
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
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.reload', { ignoreCache: true });
  console.log('Reloaded page with zero cache. Waiting for engine to initialize...');
  await sleep(4500);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${outPath} (${buffer.length} bytes)`);
  }

  try {
    // 1. Cleanly start match via MenuManager (hiding all main menu DOM)
    console.log('Starting battle match cleanly via MenuManager...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'tank';
        mm.selectedSpawnPointId = 'ground_desert_player';
        mm.selectedMapId = 'desert_outpost';
        mm.selectedTimeOfDay = 'noon';
        mm.selectedWeather = 'clear';
        mm.startGame();
      })()`
    });
    await sleep(3500);

    // Let camera update smoothly to tank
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
    await sleep(500);

    // --- QUALITY PRESETS ---
    console.log('Capturing High Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('high')` });
    await sleep(600);
    await takeScreenshot('graphics_preset_high.png');

    console.log('Capturing Medium Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('medium')` });
    await sleep(600);
    await takeScreenshot('graphics_preset_medium.png');

    console.log('Capturing Low Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('low')` });
    await sleep(600);
    await takeScreenshot('graphics_preset_low.png');

    // Switch back to High for detailed weather and explosion captures
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('high')` });
    await sleep(400);

    // --- WEATHER STATES ---
    console.log('Capturing Clear Sky...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('noon', 'clear')` });
    await sleep(600);
    await takeScreenshot('graphics_weather_clear.png');

    console.log('Capturing Overcast...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('noon', 'overcast')` });
    await sleep(600);
    await takeScreenshot('graphics_weather_overcast.png');

    console.log('Capturing Rain...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('dusk', 'rain')` });
    await sleep(600);
    await takeScreenshot('graphics_weather_rain.png');

    console.log('Capturing Storm with Lightning...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('dusk', 'storm')` });
    await sleep(600);
    await takeScreenshot('graphics_weather_storm.png');

    console.log('Capturing Light Fog...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('dawn', 'light_fog')` });
    await sleep(600);
    await takeScreenshot('graphics_weather_fog.png');

    // Reset to Clear Noon for crisp explosion captures
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.renderer.setEnvironment('noon', 'clear')` });
    await sleep(400);

    // --- REALISTIC EXPLOSIONS ---
    console.log('Capturing Heavy Bomb Explosion & Smoke Column on Land...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const sel = window.__ironHorizon.gameState.getSelectedUnit();
        const fwdX = Math.sin(sel.heading || 0);
        const fwdZ = Math.cos(sel.heading || 0);
        const explX = sel.position.x + fwdX * 22;
        const explZ = sel.position.z + fwdZ * 22;
        const groundY = window.__ironHorizon.getTerrainAt(explX, explZ).height;

        rnd.explosionSystem.triggerExplosion({
          x: explX,
          y: groundY + 0.5,
          z: explZ,
          type: 'bomb',
          surface: 'land',
          isBomb: true,
          blastRadius: 14.0
        });
        // Advance simulation to peak fireball and smoke billow
        for (let i = 0; i < 14; i++) {
          rnd.explosionSystem.update(0.016);
        }
      })()`
    });
    await sleep(400);
    await takeScreenshot('graphics_explosion_bomb_land.png');

    console.log('Capturing Cruise Missile Catastrophic Blast & Shockwave...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const sel = window.__ironHorizon.gameState.getSelectedUnit();
        const fwdX = Math.sin(sel.heading || 0);
        const fwdZ = Math.cos(sel.heading || 0);
        const explX = sel.position.x + fwdX * 36;
        const explZ = sel.position.z + fwdZ * 36;
        const groundY = window.__ironHorizon.getTerrainAt(explX, explZ).height;

        rnd.explosionSystem.triggerExplosion({
          x: explX,
          y: groundY + 0.5,
          z: explZ,
          type: 'cruise_missile',
          surface: 'land',
          blastRadius: 26.0
        });
        for (let i = 0; i < 18; i++) {
          rnd.explosionSystem.update(0.016);
        }
      })()`
    });
    await sleep(400);
    await takeScreenshot('graphics_explosion_cruise_missile.png');

    console.log('Capturing Naval Water Column Geyser & Foam Ring on Sea...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const sel = window.__ironHorizon.gameState.getSelectedUnit();
        const explX = sel.position.x + 18;
        const explZ = sel.position.z + 18;

        rnd.explosionSystem.triggerExplosion({
          x: explX,
          y: 0.1,
          z: explZ,
          type: 'shell',
          surface: 'sea',
          isBomb: true,
          blastRadius: 8.0
        });
        for (let i = 0; i < 12; i++) {
          rnd.explosionSystem.update(0.016);
        }
      })()`
    });
    await sleep(400);
    await takeScreenshot('graphics_explosion_naval_geyser.png');

    console.log('Capturing Lingering Vehicle Wreck Fire & Secondary Ammo Cook-Off...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const sel = window.__ironHorizon.gameState.getSelectedUnit();
        const fwdX = Math.sin(sel.heading || 0);
        const fwdZ = Math.cos(sel.heading || 0);
        const wreckX = sel.position.x + fwdX * 14;
        const wreckZ = sel.position.z + fwdZ * 14;
        const groundY = window.__ironHorizon.getTerrainAt(wreckX, wreckZ).height;

        rnd.explosionSystem.triggerWreckFire({
          x: wreckX,
          y: groundY + 0.3,
          z: wreckZ,
          vehicleType: 'tank',
          surface: 'land'
        });
        // Run wreck for 2.2 seconds to produce billowing black smoke and trigger cook-off
        for (let i = 0; i < 130; i++) {
          rnd.explosionSystem.update(0.016);
        }
      })()`
    });
    await sleep(500);
    await takeScreenshot('graphics_explosion_wreck_cookoff.png');

    console.log('All graphics & explosion screenshots captured successfully!');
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
