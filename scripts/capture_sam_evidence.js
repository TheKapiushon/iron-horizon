import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const GAME_PORT = 5173;
const DEBUG_PORT = 9388;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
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
    if (this.ws) {
      this.ws.close();
    }
  }
}

async function run() {
  if (!fs.existsSync(ARTIFACTS_DIR)) {
    fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  }

  console.log('Spawning headless Chrome...');
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    '--window-size=1920,1080',
    `http://localhost:${GAME_PORT}/?lab=1`
  ]);

  await sleep(3500);

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page');
    if (!target) throw new Error('No target page found');

    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();
    console.log('CDP connected to Model Lab.');

    // Wait for Model Lab to initialize and models to load
    await sleep(4000);

    // 1. S-400 at rest in Model Lab
    console.log('Configuring Model Lab camera for S-400 at rest...');
    await cdp.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        if (!lab) return false;
        // Hide info badges and bounding boxes for photo clarity
        lab.setToggleBoundingBoxes(false);
        lab.setToggleInfoCards(false);
        lab.setToggleOrientationArrows(false);
        
        lab.focusModel('s-400');
        const item = lab.modelRegistry.get('s-400');
        if (item) {
          lab.camera.position.set(item.posX + 12, item.size.y * 1.2, item.posZ - 14);
          lab.camera.lookAt(item.posX, item.size.y * 0.4, item.posZ);
          lab.controls.target.set(item.posX, item.size.y * 0.4, item.posZ);
        }
        return true;
      })()
    `);
    await sleep(1500);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'sam_s400_rest_model_lab.png'));

    // 2. Patriot at rest in Model Lab
    console.log('Configuring Model Lab camera for Patriot at rest...');
    await cdp.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        if (!lab) return false;
        lab.focusModel('patriot');
        const item = lab.modelRegistry.get('patriot');
        if (item) {
          lab.camera.position.set(item.posX + 10, item.size.y * 1.3, item.posZ - 12);
          lab.camera.lookAt(item.posX, item.size.y * 0.4, item.posZ);
          lab.controls.target.set(item.posX, item.size.y * 0.4, item.posZ);
        }
        return true;
      })()
    `);
    await sleep(1500);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'sam_patriot_rest_model_lab.png'));

    // 3. Navigate to Main Game for in-action firing & slope movement
    console.log('Navigating to Game scene...');
    await cdp.send('Page.navigate', { url: `http://localhost:${GAME_PORT}/` });
    await sleep(5000);

    // Setup Game Scene
    console.log('Setting up game scene for SAM firing and movement...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        if (renderer.chaseCamera) {
          renderer.chaseCamera.enabled = false;
        }

        // Spawn S-400 unit
        const s400 = game.spawnUnit('s-400', 'player', 0, 0, 0);
        window._s400 = s400;

        // Position camera for 3/4 angle view of S-400
        renderer.camera.position.set(14, 8, -16);
        renderer.camera.lookAt(0, 3, 0);
        if (renderer.controls) {
          renderer.controls.target.set(0, 3, 0);
        }

        return { ready: true };
      })()
    `, true);
    await sleep(2000);

    // 3. S-400 90-degree Vertical Launch Action
    console.log('Triggering S-400 Vertical Launch...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;
        const s400 = window._s400;

        // Elevate launcher to 90 degrees vertical
        s400.launcherElevation = 1.0;
        s400.meshState = s400.meshState || {};
        s400.meshState.launcherElevation = 1.0;

        // Force unit update to apply erection transforms
        s400.update(0.016, 1.0, game.gameState);

        // Target high in the air
        const airTarget = game.spawnUnit('fighter', 'enemy', 0, 400, 0);
        airTarget.position.set(0, 150, 400);

        // Fire missile from tube mouth
        s400.fireAt(airTarget, game.gameState);

        // Adjust camera to frame truck and vertical missile exhaust
        renderer.camera.position.set(12, 6, -18);
        renderer.camera.lookAt(0, 7, 0);
        return true;
      })()
    `, true);
    await sleep(1000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'sam_s400_vertical_launch.png'));

    // 4. Patriot Traversed & Elevated Launch Action
    console.log('Triggering Patriot Traversed Launch...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        // Hide S-400 or move aside
        if (window._s400) window._s400.position.set(200, 0, 200);

        // Spawn Patriot
        const patriot = game.spawnUnit('patriot', 'player', 0, 0, 0);
        window._patriot = patriot;

        // Traverse turntable to 35 deg and elevate canisters to 38 deg
        patriot.turretYaw = 0.61; // ~35 degrees
        patriot.launcherElevation = 0.66; // ~38 degrees elevation

        patriot.update(0.016, 1.0, game.gameState);

        // Target airborne
        const airTarget2 = game.spawnUnit('bomber', 'enemy', 150, 300, 0);
        airTarget2.position.set(120, 100, 350);

        patriot.fireAt(airTarget2, game.gameState);

        renderer.camera.position.set(12, 5, -15);
        renderer.camera.lookAt(0, 3.5, 0);
        return true;
      })()
    `, true);
    await sleep(1000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'sam_patriot_traverse_launch.png'));

    // 5. S-400 Slope Ground Contact (Wheels flush, no sinking, pitch aligned)
    console.log('Configuring S-400 Slope Ground Contact...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        // Place S-400 on slope terrain
        const s400 = window._s400;
        s400.position.set(60, 0, 80);
        s400.heading = 0.45;
        s400.launcherElevation = 0.0; // travel mode

        // Run several physics updates so suspension and 4-point ground alignment settles
        for (let i = 0; i < 40; i++) {
          s400.update(0.016, i * 0.016, game.gameState);
        }

        renderer.camera.position.set(s400.position.x + 14, s400.position.y + 4, s400.position.z - 15);
        renderer.camera.lookAt(s400.position.x, s400.position.y + 1.8, s400.position.z);
        return {
          pos: s400.position,
          pitch: s400.pitch,
          roll: s400.roll,
          contactPoints: s400.contactPoints
        };
      })()
    `, true);
    await sleep(1000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'sam_s400_slope_ground_contact.png'));

    console.log('\nAll 5 evidence screenshots successfully captured!');
    cdp.close();
  } catch (err) {
    console.error('Error during screenshot capture:', err);
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

run();
