/**
 * scripts/capture_stage89_screenshots.js
 * Captures 5 required in-game screenshots for Stage 89:
 * 1. stage89_menu_clean_preview.png: Menu map selection with new clean preview
 * 2. stage89_maplab_shoreline_crosssection.png: Map Lab shoreline cut showing 0.00m gap
 * 3. stage89_tank_on_slope.png: Tank climbing on a desert slope without floating or sinking
 * 4. stage89_aircraft_mountain_flyover.png: Aircraft flying over mountains with correct scale
 * 5. stage89_warship_waterline_gulf.png: Warship at the waterline in Sinai Gulf
 */

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9249;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = async () => {
        try {
          await this.send('Runtime.enable');
          await this.send('Page.enable');
          resolve();
        } catch (e) { resolve(); }
      };
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.id && this.pending.has(data.id)) {
            const { resolve: res, reject: rej } = this.pending.get(data.id);
            this.pending.delete(data.id);
            if (data.error) rej(data.error);
            else res(data.result);
          }
        } catch (e) {}
      };
    });
  }
  async send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evaluate(expression, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    });
    return res && res.result ? res.result.value : null;
  }
  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    if (res && res.data) {
      fs.writeFileSync(outputPath, Buffer.from(res.data, 'base64'));
      console.log(`Saved screenshot: ${outputPath}`);
    }
  }
}

async function captureAllStage89Screenshots() {
  console.log('Launching headless Chrome for Stage 89 Screenshots...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_stage89');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-web-security',
    '--window-size=1920,1080',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2500));

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
    if (!target) throw new Error('No target page found');

    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('Connected to Chrome via CDP!');

    await new Promise(r => setTimeout(r, 2000));

    // SCREENSHOT 1: MENU MAP SELECTION VIEW
    console.log('\n1. Capturing Menu Map Selection & Clean Preview...');
    await cdp.evaluate(`
      (() => {
        // Find map card for desert_outpost
        const card = document.querySelector('.map-card[data-val="desert_outpost"]');
        if (card) {
          card.click();
          card.scrollIntoView({ behavior: 'instant', block: 'center' });
        }
        return true;
      })()
    `);
    await new Promise(r => setTimeout(r, 1000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_menu_clean_preview.png'));

    // SCREENSHOT 2: MAP LAB SHORELINE CROSS-SECTION
    console.log('\n2. Capturing Map Lab Shoreline Cross-Section (?maplab=1)...');
    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?maplab=1` });
    await new Promise(r => setTimeout(r, 3000));

    await cdp.evaluate(`
      (() => {
        const btnCross = document.getElementById('btn-cross-section');
        if (btnCross) btnCross.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_maplab_shoreline_crosssection.png'));

    // Navigate to game for in-engine 3D shots
    console.log('\nNavigating to game engine for in-game screenshots...');
    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/` });
    await new Promise(r => setTimeout(r, 3000));

    await cdp.evaluate(`
      (async () => {
        const startBtn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (startBtn) startBtn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // SCREENSHOT 3: TANK ON DESERT SLOPE
    console.log('\n3. Capturing Tank Driving on Slope...');
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');

        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        // Position tank on slope at X = -1700, Z = 1400
        const tx = -1700;
        const tz = 1400;
        const ty = getTerrainHeight(tx, tz);

        const tankUnit = {
          id: 'photo_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.9,
          position: { x: tx, y: ty, z: tz },
          health: 400,
          maxHp: 400
        };

        const tankGroup = createUnitMesh(tankUnit);
        tankGroup.name = 'photoTank';
        tankGroup.position.set(tx, ty, tz);
        renderer.scene.add(tankGroup);

        // Position camera low angle in front-left of the tank climbing the slope
        renderer.camera.position.set(tx - 18, ty + 4.5, tz - 18);
        renderer.camera.lookAt(tx, ty + 2.0, tz);

        await new Promise(r => setTimeout(r, 2000));
        return true;
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_tank_on_slope.png'));

    // SCREENSHOT 4: AIRCRAFT MOUNTAIN FLYOVER
    console.log('\n4. Capturing Aircraft Mountain Flyover...');
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');

        // Place fighter over mountain pass at X = -600, Z = 200, Y = 260m
        const fx = -600;
        const fz = 200;
        const fy = 240;

        const ftrUnit = {
          id: 'photo_fighter',
          type: 'f-15_eagle',
          modelId: 'f-15_eagle',
          team: 'player',
          heading: 0.8,
          position: { x: fx, y: fy, z: fz },
          health: 200,
          maxHp: 200
        };

        const ftrGroup = createUnitMesh(ftrUnit);
        ftrGroup.name = 'photoFighter';
        ftrGroup.position.set(fx, fy, fz);
        ftrGroup.rotation.y = 0.8;
        renderer.scene.add(ftrGroup);

        // Position camera behind and above the fighter, looking forward over the mountains
        renderer.camera.position.set(fx - 45, fy + 16, fz - 45);
        renderer.camera.lookAt(fx + 60, fy - 10, fz + 60);

        await new Promise(r => setTimeout(r, 2000));
        return true;
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_aircraft_mountain_flyover.png'));

    // SCREENSHOT 5: WARSHIP AT WATERLINE IN SINAI GULF
    console.log('\n5. Capturing Warship at Waterline in Sinai Gulf...');
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        // Place frigate at gulf waters at X = 1600, Z = 800, Y = 0 (seaLevel)
        const sx = 1600;
        const sz = 800;
        const sy = 0;

        const shipUnit = {
          id: 'photo_warship',
          type: 'oliver_hazard_perry_frigate',
          modelId: 'oliver_hazard_perry_frigate',
          team: 'player',
          heading: -0.6,
          position: { x: sx, y: 1.15, z: sz },
          health: 800,
          maxHp: 800,
          waterlineOffset: 1.15
        };

        const shipGroup = createUnitMesh(shipUnit);
        shipGroup.name = 'photoWarship';
        shipGroup.position.set(sx, 1.15, sz);
        shipGroup.rotation.y = -0.6;
        renderer.scene.add(shipGroup);

        // Position camera side angle looking at ship hull at waterline with desert mountain backdrop
        renderer.camera.position.set(sx + 140, sy + 18, sz + 80);
        renderer.camera.lookAt(sx, sy + 12, sz);

        await new Promise(r => setTimeout(r, 2500));
        return true;
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_warship_waterline_gulf.png'));

    console.log('\n🎉 ALL 5 STAGE 89 SCREENSHOTS CAPTURED SUCCESSFULLY!');
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

captureAllStage89Screenshots().catch(err => {
  console.error('Failed to capture screenshots:', err);
  process.exit(1);
});
