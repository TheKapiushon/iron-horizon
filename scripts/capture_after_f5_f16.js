import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import http from 'http';

const DEBUG_PORT = 9452;
const GAME_PORT = 5173;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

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
      this.ws.onerror = reject;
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
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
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
  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  if (!fs.existsSync(ARTIFACTS_DIR)) {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  }

  console.log('Spawning Chrome for AFTER screenshots...');
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    '--window-size=1920,1080',
    `http://localhost:${GAME_PORT}/?lab=1`
  ]);

  await sleep(4000);

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page');
    if (!target) throw new Error('No target page found');

    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('CDP connected to Model Lab.');

    await sleep(4000);

    // 1. AFTER: F-5 in Model Lab
    console.log('Capturing AFTER: F-5 in Model Lab...');
    await cdp.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        if (!lab) return false;
        lab.focusModel('f-5');
        const item = lab.modelRegistry.get('f-5');
        if (item) {
          lab.camera.position.set(item.posX + 10, item.size.y * 1.5 + 4, item.posZ - 12);
          lab.camera.lookAt(item.posX, item.size.y * 0.5, item.posZ);
          lab.controls.target.set(item.posX, item.size.y * 0.5, item.posZ);
        }
        return true;
      })()
    `);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_lab_f5.png'));

    // 2. AFTER: F-16 in Model Lab
    console.log('Capturing AFTER: F-16 in Model Lab...');
    await cdp.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        if (!lab) return false;
        lab.focusModel('f-16');
        const item = lab.modelRegistry.get('f-16');
        if (item) {
          lab.camera.position.set(item.posX + 10, item.size.y * 1.5 + 4, item.posZ - 12);
          lab.camera.lookAt(item.posX, item.size.y * 0.5, item.posZ);
          lab.controls.target.set(item.posX, item.size.y * 0.5, item.posZ);
        }
        return true;
      })()
    `);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_lab_f16.png'));

    // 3. AFTER: Vehicle Preview for F-5 and F-16
    console.log('Navigating to Main Menu for Vehicle Preview...');
    await cdp.send('Page.navigate', { url: `http://localhost:${GAME_PORT}/` });
    await sleep(5000);

    // Open Vehicle Preview for F-5
    console.log('Capturing AFTER: F-5 in Vehicle Preview...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        if (game.menuManager) {
          game.menuManager.showScreen('VEHICLE_SELECT');
          game.menuManager.selectVehicle('f-5');
          const vp = game.menuManager.vehiclePreview;
          if (vp) {
            vp.setVehicle('f-5', 'usa');
            vp.toggleAfterburner(true);
            if (vp.camera) {
              vp.camera.position.set(11, 4.5, -13);
              vp.camera.lookAt(0, 0, 0);
            }
          }
        }
        return true;
      })()
    `, true);
    await sleep(2500);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_preview_f5.png'));

    // Open Vehicle Preview for F-16
    console.log('Capturing AFTER: F-16 in Vehicle Preview...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        if (game.menuManager) {
          game.menuManager.selectVehicle('f-16');
          const vp = game.menuManager.vehiclePreview;
          if (vp) {
            vp.setVehicle('f-16', 'usa');
            vp.toggleAfterburner(true);
            if (vp.camera) {
              vp.camera.position.set(11, 4.5, -13);
              vp.camera.lookAt(0, 0, 0);
            }
          }
        }
        return true;
      })()
    `, true);
    await sleep(2500);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_preview_f16.png'));

    // 4. AFTER: Real Game page for F-5 (Rear 3/4 chase view)
    console.log('Capturing AFTER: F-5 in Real Game...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        if (game.menuManager) game.menuManager.hide();
        if (renderer.chaseCamera) renderer.chaseCamera.enabled = false;

        const f5 = game.spawnUnit('f-5', 'player', 0, 0, 0);
        f5.speed = 45;
        f5.throttle = 1.0;
        f5.heading = 0;
        window._f5_unit = f5;

        for (let i = 0; i < 15; i++) f5.update(0.016, i * 0.016, game.gameState);

        renderer.camera.position.set(f5.position.x + 12, f5.position.y + 4.5, f5.position.z - 15);
        renderer.camera.lookAt(f5.position.x, f5.position.y, f5.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_game_f5.png'));

    // 4b. AFTER: F-5 Top View
    await cdp.evaluate(`
      (() => {
        const game = window.game;
        const renderer = game.renderer;
        const f5 = window._f5_unit;
        if (f5) {
          renderer.camera.position.set(f5.position.x, f5.position.y + 22, f5.position.z);
          renderer.camera.lookAt(f5.position.x, f5.position.y, f5.position.z);
        }
      })()
    `);
    await sleep(1000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_game_f5_top.png'));

    // 5. AFTER: Real Game page for F-16 (Rear 3/4 chase view)
    console.log('Capturing AFTER: F-16 in Real Game...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        if (window._f5_unit) window._f5_unit.position.set(500, 0, 500);

        const f16 = game.spawnUnit('f-16', 'player', 0, 0, 0);
        f16.speed = 45;
        f16.throttle = 1.0;
        f16.heading = 0;
        window._f16_unit = f16;

        for (let i = 0; i < 15; i++) f16.update(0.016, i * 0.016, game.gameState);

        renderer.camera.position.set(f16.position.x + 12, f16.position.y + 4.5, f16.position.z - 15);
        renderer.camera.lookAt(f16.position.x, f16.position.y, f16.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_game_f16.png'));

    // 5b. AFTER: F-16 Top View
    await cdp.evaluate(`
      (() => {
        const game = window.game;
        const renderer = game.renderer;
        const f16 = window._f16_unit;
        if (f16) {
          renderer.camera.position.set(f16.position.x, f16.position.y + 22, f16.position.z);
          renderer.camera.lookAt(f16.position.x, f16.position.y, f16.position.z);
        }
      })()
    `);
    await sleep(1000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'after_game_f16_top.png'));

    console.log('\nAll AFTER screenshots captured successfully!');
    cdp.close();
  } catch (err) {
    console.error('Error during AFTER screenshot capture:', err.stack || err);
    process.exit(1);
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

run();
