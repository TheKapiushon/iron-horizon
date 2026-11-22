/**
 * scripts/capture_all_remaining_maps_screenshots.js
 * Captures in-game screenshots for all converted remaining maps:
 * - fortress_island (Ocean island)
 * - sea_cave (Coastal cliffs & bay)
 * - industrial_airbase (Landlocked airbase plateau, no ocean)
 * - golden_city (Landlocked urban valley & hills, no ocean)
 * - sector_78 (Landlocked canyon outpost, no ocean)
 */

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PORT = 5175;
const DEBUG_PORT = 9251;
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
      console.log(`Saved screenshot: ${path.basename(outputPath)} (${(res.data.length * 0.75 / 1024).toFixed(1)} KB)`);
    }
  }
}

async function captureAllRemainingScreenshots() {
  console.log('Launching headless Chrome for remaining converted map screenshots...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_remaining_maps');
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

    // ==========================================
    // 1. FORTRESS ISLAND
    // ==========================================
    console.log('\n==========================================');
    console.log('Capturing: Fortress Island (fortress_island)...');
    console.log('==========================================');

    // Menu preview
    await cdp.evaluate(`
      (() => {
        const card = document.querySelector('.map-card[data-val="fortress_island"]');
        if (card) { card.click(); card.scrollIntoView({ behavior: 'instant', block: 'center' }); }
      })()
    `);
    await new Promise(r => setTimeout(r, 1000));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_fortress_menu.png'));

    // Launch game with fortress_island
    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?map=fortress_island` });
    await new Promise(r => setTimeout(r, 3500));
    await cdp.evaluate(`
      (async () => {
        const btn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (btn) btn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // Fortress Tank on green slope
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const tx = -600, tz = 500;
        const ty = getTerrainHeight(tx, tz);
        const tank = {
          id: 'ft_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.8,
          position: { x: tx, y: ty, z: tz }
        };
        const grp = createUnitMesh(tank);
        grp.position.set(tx, ty, tz);
        renderer.scene.add(grp);

        renderer.camera.position.set(tx - 20, ty + 5, tz - 20);
        renderer.camera.lookAt(tx, ty + 2.0, tz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_fortress_tank_slope.png'));

    // Fortress Flyover
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const fx = 350, fz = 0, fy = 200;
        const ftr = {
          id: 'ft_ftr',
          type: 'f-15_eagle',
          modelId: 'f-15_eagle',
          team: 'player',
          heading: 1.57,
          position: { x: fx, y: fy, z: fz }
        };
        const grp = createUnitMesh(ftr);
        grp.position.set(fx, fy, fz);
        grp.rotation.y = 1.57;
        renderer.scene.add(grp);

        renderer.camera.position.set(fx - 55, fy + 20, fz - 30);
        renderer.camera.lookAt(fx + 80, fy - 10, fz + 20);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_fortress_flyover.png'));

    // Fortress Ship Waterline
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const sx = -2100, sz = -1800, sy = 0;
        const ship = {
          id: 'ft_ship',
          type: 'oliver_hazard_perry_frigate',
          modelId: 'oliver_hazard_perry_frigate',
          team: 'player',
          heading: 0.8,
          position: { x: sx, y: 1.15, z: sz },
          waterlineOffset: 1.15
        };
        const grp = createUnitMesh(ship);
        grp.position.set(sx, 1.15, sz);
        renderer.scene.add(grp);

        renderer.camera.position.set(sx + 150, sy + 22, sz + 80);
        renderer.camera.lookAt(sx, sy + 10, sz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_fortress_ship_waterline.png'));

    // ==========================================
    // 2. INDUSTRIAL AIRBASE (LANDLOCKED, NO OCEAN)
    // ==========================================
    console.log('\n==========================================');
    console.log('Capturing: Industrial Airbase (industrial_airbase)...');
    console.log('==========================================');

    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?map=industrial_airbase` });
    await new Promise(r => setTimeout(r, 3500));
    await cdp.evaluate(`
      (async () => {
        const btn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (btn) btn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // Industrial Tank on flat apron / tarmac
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const tx = -400, tz = 450;
        const ty = getTerrainHeight(tx, tz);
        const tank = {
          id: 'ind_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.8,
          position: { x: tx, y: ty, z: tz }
        };
        const grp = createUnitMesh(tank);
        grp.position.set(tx, ty, tz);
        renderer.scene.add(grp);

        renderer.camera.position.set(tx - 22, ty + 5, tz - 20);
        renderer.camera.lookAt(tx, ty + 1.8, tz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_industrial_tank.png'));

    // Industrial Flyover (runway and dry hills, NO ocean)
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const fx = -400, fz = 0, fy = 160;
        const ftr = {
          id: 'ind_ftr',
          type: 'f-15_eagle',
          modelId: 'f-15_eagle',
          team: 'player',
          heading: 1.57,
          position: { x: fx, y: fy, z: fz }
        };
        const grp = createUnitMesh(ftr);
        grp.position.set(fx, fy, fz);
        grp.rotation.y = 1.57;
        renderer.scene.add(grp);

        renderer.camera.position.set(fx - 50, fy + 22, fz - 35);
        renderer.camera.lookAt(fx + 90, fy - 15, fz + 20);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_industrial_flyover.png'));

    // ==========================================
    // 3. SECTOR 78 (CANYON OUTPOST, LANDLOCKED)
    // ==========================================
    console.log('\n==========================================');
    console.log('Capturing: Sector 78 Canyon Outpost (sector_78)...');
    console.log('==========================================');

    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?map=sector_78` });
    await new Promise(r => setTimeout(r, 3500));
    await cdp.evaluate(`
      (async () => {
        const btn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (btn) btn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // Sector 78 Tank on terracotta canyon floor
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const tx = 0, tz = -400;
        const ty = getTerrainHeight(tx, tz);
        const tank = {
          id: 's78_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.0,
          position: { x: tx, y: ty, z: tz }
        };
        const grp = createUnitMesh(tank);
        grp.position.set(tx, ty, tz);
        renderer.scene.add(grp);

        renderer.camera.position.set(tx - 22, ty + 6, tz - 22);
        renderer.camera.lookAt(tx, ty + 2.0, tz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_sector78_tank.png'));

    // Sector 78 Canyon Flyover
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const fx = 0, fz = -200, fy = 140;
        const ftr = {
          id: 's78_ftr',
          type: 'f-15_eagle',
          modelId: 'f-15_eagle',
          team: 'player',
          heading: 0.0,
          position: { x: fx, y: fy, z: fz }
        };
        const grp = createUnitMesh(ftr);
        grp.position.set(fx, fy, fz);
        renderer.scene.add(grp);

        renderer.camera.position.set(fx - 40, fy + 24, fz - 45);
        renderer.camera.lookAt(fx, fy - 15, fz + 80);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_sector78_flyover.png'));

    // ==========================================
    // 4. SEA CAVE (UMANOSE SEA ARCHES)
    // ==========================================
    console.log('\n==========================================');
    console.log('Capturing: Umanose Sea Arches (sea_cave)...');
    console.log('==========================================');

    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?map=sea_cave` });
    await new Promise(r => setTimeout(r, 3500));
    await cdp.evaluate(`
      (async () => {
        const btn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (btn) btn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // Sea Cave Tank on coastal cliff plateau
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const tx = -1200, tz = 200;
        const ty = getTerrainHeight(tx, tz);
        const tank = {
          id: 'sc_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.8,
          position: { x: tx, y: ty, z: tz }
        };
        const grp = createUnitMesh(tank);
        grp.position.set(tx, ty, tz);
        renderer.scene.add(grp);

        renderer.camera.position.set(tx - 22, ty + 5, tz - 20);
        renderer.camera.lookAt(tx, ty + 2.0, tz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_seacave_tank_slope.png'));

    // Sea Cave Ship in deep fjord bay
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const sx = 1400, sz = -1200, sy = 0;
        const ship = {
          id: 'sc_ship',
          type: 'oliver_hazard_perry_frigate',
          modelId: 'oliver_hazard_perry_frigate',
          team: 'player',
          heading: 0.8,
          position: { x: sx, y: 1.15, z: sz },
          waterlineOffset: 1.15
        };
        const grp = createUnitMesh(ship);
        grp.position.set(sx, 1.15, sz);
        renderer.scene.add(grp);

        renderer.camera.position.set(sx + 140, sy + 20, sz + 80);
        renderer.camera.lookAt(sx, sy + 10, sz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1500));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_seacave_ship_waterline.png'));

    // ==========================================
    // 5. GOLDEN CITY (URBAN VALLEY, LANDLOCKED)
    // ==========================================
    console.log('\n==========================================');
    console.log('Capturing: Golden City (golden_city)...');
    console.log('==========================================');

    await cdp.send('Page.navigate', { url: `http://localhost:${PORT}/?map=golden_city` });
    await new Promise(r => setTimeout(r, 3500));
    await cdp.evaluate(`
      (async () => {
        const btn = document.getElementById('btn-start-match') || document.querySelector('.btn-primary');
        if (btn) btn.click();
      })()
    `);
    await new Promise(r => setTimeout(r, 3000));

    // Golden City Tank in urban valley
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');
        const { getTerrainHeight } = await import('/src/core/terrain.js');
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const tx = -600, tz = -600;
        const ty = getTerrainHeight(tx, tz);
        const tank = {
          id: 'gc_tank',
          type: 'm1a2_abrams_tank',
          modelId: 'm1a2_abrams_tank',
          team: 'player',
          heading: 0.8,
          position: { x: tx, y: ty, z: tz }
        };
        const grp = createUnitMesh(tank);
        grp.position.set(tx, ty, tz);
        renderer.scene.add(grp);

        renderer.camera.position.set(tx - 22, ty + 5, tz - 20);
        renderer.camera.lookAt(tx, ty + 2.0, tz);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_goldencity_tank.png'));

    // Golden City Flyover
    await cdp.evaluate(`
      (async () => {
        const game = window.__ironHorizon || window.game;
        const renderer = game.renderer;
        const { createUnitMesh } = await import('/src/render/unitMesh.js');

        const fx = -600, fz = 0, fy = 160;
        const ftr = {
          id: 'gc_ftr',
          type: 'f-15_eagle',
          modelId: 'f-15_eagle',
          team: 'player',
          heading: 1.57,
          position: { x: fx, y: fy, z: fz }
        };
        const grp = createUnitMesh(ftr);
        grp.position.set(fx, fy, fz);
        grp.rotation.y = 1.57;
        renderer.scene.add(grp);

        renderer.camera.position.set(fx - 50, fy + 22, fz - 35);
        renderer.camera.lookAt(fx + 90, fy - 15, fz + 20);
      })()
    `, true);
    await new Promise(r => setTimeout(r, 1200));
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'stage89_goldencity_flyover.png'));

    console.log('\n🎉 ALL REMAINING MAP SCREENSHOTS CAPTURED SUCCESSFULLY!');
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

captureAllRemainingScreenshots().catch(err => {
  console.error('Failed to capture remaining map screenshots:', err);
  process.exit(1);
});
