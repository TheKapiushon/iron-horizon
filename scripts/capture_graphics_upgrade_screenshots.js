import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5200;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9299;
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

  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_gfx');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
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
  console.log('Reloaded page. Initializing engine...');
  await sleep(4500);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${outPath} (${buffer.length} bytes)`);
  }

  try {
    // 1. Start match cleanly with tank on desert outpost
    console.log('Starting match cleanly...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'tank';
        mm.selectedSpawnPointId = 'ground_desert_player';
        mm.selectedMapId = 'desert_outpost';
        mm.startGame();
      })()`
    });
    await sleep(3500);

    // Position camera
    await send('Runtime.evaluate', {
      expression: `(() => {
        const cam = window.__ironHorizon.chaseCamera;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (cam && sel) {
          cam.pitch = 0.05;
          cam.yaw = 0.25;
          for (let i = 0; i < 30; i++) cam.update(0.016, sel, false);
        }
      })()`
    });
    await sleep(500);

    // --- EFFECT 1, 2, 3: Quality Presets ---
    console.log('Capturing High Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('high')` });
    await sleep(600);
    await takeScreenshot('graphics_quality_high.png');

    console.log('Capturing Medium Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('medium')` });
    await sleep(600);
    await takeScreenshot('graphics_quality_medium.png');

    console.log('Capturing Low Preset...');
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('low')` });
    await sleep(600);
    await takeScreenshot('graphics_quality_low.png');

    // Restore High quality
    await send('Runtime.evaluate', { expression: `window.__ironHorizon.setQuality('high')` });
    await sleep(300);

    // --- EFFECT 4: Smoother Terrain Shading ---
    console.log('Capturing Smoother Terrain Shading...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const cam = window.__ironHorizon.chaseCamera;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (cam && sel) {
          cam.pitch = -0.05; // Look across dunes and mountain base
          cam.yaw = -0.85;
          for (let i = 0; i < 30; i++) cam.update(0.016, sel, false);
        }
      })()`
    });
    await sleep(600);
    await takeScreenshot('graphics_terrain_smooth_shading.png');

    // --- EFFECT 5: Ocean Waves, Sun Glint & Foam ---
    console.log('Capturing Ocean Waves & Foam...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        rnd.setEnvironment('noon', 'clear');
        const cam = window.__ironHorizon.chaseCamera;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (cam && sel) {
          cam.pitch = 0.02;
          cam.yaw = 2.4; // Look towards open ocean horizon
          for (let i = 0; i < 30; i++) cam.update(0.016, sel, false);
        }
      })()`
    });
    await sleep(700);
    await takeScreenshot('graphics_ocean_waves_foam.png');

    // --- EFFECT 6: Layered Bomb Explosion on Land ---
    console.log('Capturing Layered Bomb Explosion on Land...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (rnd && rnd.explosionSystem && sel) {
          rnd.explosionSystem.triggerExplosion({
            x: sel.position.x + 18,
            y: sel.position.y + 1.5,
            z: sel.position.z - 25,
            type: 'bomb',
            isBomb: true,
            surface: 'land'
          });
        }
      })()`
    });
    await sleep(220); // Capture mid-detonation fireball & smoke
    await takeScreenshot('graphics_explosion_layered_bomb.png');

    // --- EFFECT 7: Cruise Missile Shockwave Ring ---
    console.log('Capturing Cruise Missile Shockwave Ring...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (rnd && rnd.explosionSystem && sel) {
          rnd.explosionSystem.triggerExplosion({
            x: sel.position.x - 22,
            y: sel.position.y + 1.0,
            z: sel.position.z - 30,
            type: 'cruise_missile',
            surface: 'land'
          });
        }
      })()`
    });
    await sleep(150); // Capture fast expanding shockwave ring
    await takeScreenshot('graphics_explosion_cruise_shockwave.png');

    // --- EFFECT 8: Naval Water Column Geyser & Splash ---
    console.log('Capturing Naval Water Geyser & Splash...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (rnd && rnd.explosionSystem && sel) {
          rnd.explosionSystem.triggerExplosion({
            x: sel.position.x,
            y: 0,
            z: sel.position.z - 45,
            type: 'bomb',
            surface: 'sea'
          });
        }
      })()`
    });
    await sleep(250); // Capture vertical geyser column
    await takeScreenshot('graphics_explosion_naval_geyser.png');

    // --- EFFECT 9: Burning Wreck Fire & Ammo Cook-Off ---
    console.log('Capturing Burning Wreck Fire & Cook-Off...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const rnd = window.__ironHorizon.renderer;
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        if (rnd && rnd.explosionSystem && sel) {
          rnd.explosionSystem.spawnWreckFire({
            x: sel.position.x + 8,
            y: sel.position.y,
            z: sel.position.z - 16,
            unitType: 'tank'
          });
          // Update a few frames to get billowing soot
          for (let i = 0; i < 90; i++) {
            rnd.explosionSystem.update(0.016);
          }
        }
      })()`
    });
    await sleep(500);
    await takeScreenshot('graphics_explosion_wreck_fire.png');

    // --- EFFECT 10: Missile Trails & Engine Visuals ---
    console.log('Capturing Missile Trails...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const rnd = window.__ironHorizon.renderer;
        const sel = gs.getSelectedUnit();
        if (gs && sel) {
          // Spawn missile in flight ahead of unit
          const p = gs.spawnProjectile({
            x: sel.position.x,
            y: sel.position.y + 6,
            z: sel.position.z - 12,
            vx: 0,
            vy: 8,
            vz: -90,
            damage: 220,
            range: 400,
            projectileType: 'missile',
            team: 'player'
          });
          if (p) p._smokeTimer = 0.05;
          if (rnd) {
            for (let i = 0; i < 20; i++) {
              rnd.updateProjectiles(gs, 0.016);
              rnd._updateUnitDamagePuffs(gs.getUnits(), 0.016);
            }
          }
        }
      })()`
    });
    await sleep(400);
    await takeScreenshot('graphics_missile_smoke_trail.png');

    console.log('All graphics upgrade screenshots captured successfully!');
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
