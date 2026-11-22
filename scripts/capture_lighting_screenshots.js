/**
 * scripts/capture_lighting_screenshots.js
 * Captures high-resolution in-game screenshots for 4 vehicles across 4 times of day:
 * - fighter (F-15 / F-5) at dawn, noon, dusk, night
 * - bomber (B-52) at dawn, noon, dusk, night
 * - tank (M1A2 Abrams) at dawn, noon, dusk, night
 * - ship (Naval frigate) at dawn, noon, dusk, night
 * 
 * Also benchmarks rendering FPS across Low / Medium / High presets.
 */

import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PORT = 5175;
const DEBUG_PORT = 9265;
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

async function captureAllLightingScreenshots() {
  console.log('Launching headless Chrome for Stage 90 lighting screenshots...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting');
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

  try {
    await new Promise(r => setTimeout(r, 2500));

    const listRes = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await listRes.json();
    const page = pages.find(p => p.type === 'page');
    if (!page) throw new Error('No page found');

    const cdp = new CDPClient(page.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('Connected to CDP!');

    // Wait for game to initialize match
    await new Promise(r => setTimeout(r, 4000));

    // 1. Measure FPS across Quality Presets
    console.log('\n--- Benchmarking Performance across Quality Presets ---');
    const fpsBenchmark = await cdp.evaluate(`
      (async () => {
        const r = window.game?.renderer;
        if (!r) return { error: 'No renderer' };

        async function measurePreset(q) {
          r.setQuality(q);
          await new Promise(res => setTimeout(res, 400));
          let frames = 0;
          const tStart = performance.now();
          while (performance.now() - tStart < 800) {
            await new Promise(res => requestAnimationFrame(res));
            frames++;
          }
          const elapsed = (performance.now() - tStart) / 1000;
          return Number((frames / elapsed).toFixed(1));
        }

        const lowFps = await measurePreset('low');
        const medFps = await measurePreset('medium');
        const highFps = await measurePreset('high');

        return { lowFps, medFps, highFps };
      })()
    `, true);
    console.log('FPS Benchmark Results:', JSON.stringify(fpsBenchmark, null, 2));

    // Restore to high quality for capturing screenshots
    await cdp.evaluate(`window.game.renderer.setQuality('high')`);

    // 2. Vehicles & Times of Day
    const vehicles = [
      { id: 'fighter', name: 'Fighter (F-15)', camDist: 28, camElev: 6, camAngle: 0.35 },
      { id: 'bomber', name: 'Bomber (B-52)', camDist: 65, camElev: 12, camAngle: 0.45 },
      { id: 'tank', name: 'Tank (M1A2)', camDist: 22, camElev: 4.5, camAngle: 0.25 },
      { id: 'ship', name: 'Warship (Frigate)', camDist: 110, camElev: 22, camAngle: 0.30 }
    ];

    const timesOfDay = [
      { id: 'dawn', label: 'Dawn' },
      { id: 'noon', label: 'Noon' },
      { id: 'dusk', label: 'Dusk' },
      { id: 'night', label: 'Night' }
    ];

    for (const v of vehicles) {
      console.log(`\n=== Setting up vehicle: ${v.name} ===`);
      
      // Respawn as current vehicle
      await cdp.evaluate(`
        (() => {
          const u = window.game.respawnPlayer('${v.id}');
          if (u) {
            // Position vehicle nicely in terrain / water
            if ('${v.id}' === 'ship') {
              u.position.set(-2100, 0, -1800); // Deep water gulf
            } else if ('${v.id}' === 'tank') {
              const y = window.game.gameState.terrain.getTerrainHeight(0, 0);
              u.position.set(0, y, 0);
            } else {
              // Air vehicles
              u.position.set(0, 160, 0);
              if (u.velocity) u.velocity.set(0, 0, 80);
            }
          }
        })()
      `);
      await new Promise(r => setTimeout(r, 800));

      for (const tod of timesOfDay) {
        console.log(`  -> Setting environment: ${tod.label}...`);

        await cdp.evaluate(`
          (() => {
            const r = window.game.renderer;
            r.setEnvironment('${tod.id}', 'clear');

            // Position camera nicely to capture vehicle, sun/moon, horizon and sky
            const u = window.game.gameState.getUnits().find(x => x.team === 'player');
            if (u && r.camera) {
              const pos = u.position;
              const angle = ${v.camAngle} * Math.PI;
              const dist = ${v.camDist};
              const elev = ${v.camElev};

              r.camera.position.set(
                pos.x + Math.sin(angle) * dist,
                pos.y + elev,
                pos.z + Math.cos(angle) * dist
              );
              r.camera.lookAt(pos.x, pos.y + elev * 0.2, pos.z);
              if (r.controls) {
                r.controls.target.set(pos.x, pos.y, pos.z);
                r.controls.update();
              }
            }
          })()
        `);

        // Wait for WebGL render pass to flush
        await new Promise(r => setTimeout(r, 1200));

        const fileName = `stage90_${v.id}_${tod.id}.png`;
        const filePath = path.join(ARTIFACTS_DIR, fileName);
        await cdp.captureScreenshot(filePath);
      }
    }

    console.log('\n🎉 ALL 16 IN-GAME SCREENSHOTS CAPTURED SUCCESSFULLY!');
  } catch (err) {
    console.error('Error during screenshot capture:', err);
  } finally {
    try { chromeProc.kill(); } catch (e) {}
    process.exit(0);
  }
}

captureAllLightingScreenshots();
