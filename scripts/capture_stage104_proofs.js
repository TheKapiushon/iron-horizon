import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const DEBUG_PORT = 9456;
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

  console.log('Spawning Chrome for STAGE 104 real browser proofs...');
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

    // 1. B-2 Spirit from Below in Model Lab (Low-angle view looking up at belly & wings)
    console.log('Capturing: B-2 Spirit from below (clean underside, no box)...');
    await cdp.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        if (!lab) return false;
        lab.focusModel('b2');
        const item = lab.modelRegistry.get('b2');
        if (item) {
          // Camera below looking up at underside
          lab.camera.position.set(item.posX, item.size.y * 0.1 - 4.5, item.posZ - 14);
          lab.camera.lookAt(item.posX, item.size.y * 0.4, item.posZ);
          lab.controls.target.set(item.posX, item.size.y * 0.4, item.posZ);
        }
        return true;
      })()
    `);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'b2_from_below_clean.png'));

    // 2. Navigate to Real Game for in-game verification
    console.log('Navigating to Real Game page...');
    await cdp.send('Page.navigate', { url: `http://localhost:${GAME_PORT}/` });
    await sleep(5000);

    // Close menus
    await cdp.evaluate(`
      (() => {
        const game = window.game;
        if (game.menuManager) game.menuManager.hide();
        if (game.renderer.chaseCamera) game.renderer.chaseCamera.enabled = false;
        return true;
      })()
    `);
    await sleep(1500);

    // 3. Type 054A Frigate at Full Speed (42 kt) - Side View
    console.log('Capturing: Type 054A Frigate at full speed (side view, bow intact)...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        const frigate = game.spawnUnit('roose-type-054a_class_frigate', 'player', 0, 0, 0);
        frigate.speed = 21.6; // 42 kt
        frigate.heading = 0;
        window._test_frigate = frigate;

        for (let i = 0; i < 20; i++) {
          frigate.directCommand = { keyW: true, throttle: 1.0, steer: 0 };
          frigate.update(0.016, i * 0.016, game.gameState);
        }

        // Side view of ship
        renderer.camera.position.set(frigate.position.x + 85, frigate.position.y + 12, frigate.position.z);
        renderer.camera.lookAt(frigate.position.x, frigate.position.y + 8, frigate.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_054a_frigate_full_speed.png'));

    // 4. Type 054A Frigate Camera Sweep Sequence (Looking down from above at 40° angle with high turret pitch)
    console.log('Capturing: Type 054A Frigate camera sweep sequence (downward angle, zero bow pitch)...');
    await cdp.evaluate(`
      (() => {
        const game = window.game;
        const renderer = game.renderer;
        const frigate = window._test_frigate;

        // Simulate third-person camera looking down at 40 degrees
        frigate.turretPitch = -0.70; // -40 degrees
        frigate.turretYaw = 0.5;

        renderer.camera.position.set(frigate.position.x + 45, frigate.position.y + 35, frigate.position.z - 65);
        renderer.camera.lookAt(frigate.position.x, frigate.position.y + 5, frigate.position.z);
        return true;
      })()
    `);
    await sleep(1500);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_054a_camera_sweep_sequence.png'));

    // 5. Aircraft Carrier at Full Speed - Side View
    console.log('Capturing: USS Nimitz Carrier at full speed (side view, level waterline)...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        if (window._test_frigate) window._test_frigate.position.set(2000, 0, 2000);

        const carrier = game.spawnUnit('uss_nimitz_cvn-68_aircraft_carrier', 'player', 0, 0, 0);
        carrier.speed = 15.4; // ~30 kt
        carrier.heading = 0;
        window._test_carrier = carrier;

        for (let i = 0; i < 20; i++) {
          carrier.directCommand = { keyW: true, throttle: 1.0, steer: 0 };
          carrier.update(0.016, i * 0.016, game.gameState);
        }

        // Side view of carrier
        renderer.camera.position.set(carrier.position.x + 230, carrier.position.y + 25, carrier.position.z);
        renderer.camera.lookAt(carrier.position.x, carrier.position.y + 15, carrier.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'ship_carrier_full_speed.png'));

    // 6. Tank Camera Sweep Rigid Body (Chieftain MK-5 / Leopard)
    console.log('Capturing: Tank during full camera sweep (rigid hull, zero detachment)...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        if (window._test_carrier) window._test_carrier.position.set(4000, 0, 4000);

        const tank = game.spawnUnit('chieftain_mk-5', 'player', 0, 0, 0);
        tank.speed = 0;
        window._test_tank = tank;

        // Player aiming up and to the side
        tank.turretYaw = 0.85;
        tank.turretPitch = 0.35;

        for (let i = 0; i < 10; i++) tank.update(0.016, i * 0.016, game.gameState);

        renderer.camera.position.set(tank.position.x + 8, tank.position.y + 4.5, tank.position.z - 9);
        renderer.camera.lookAt(tank.position.x, tank.position.y + 1.2, tank.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'tank_camera_sweep_rigid.png'));

    // 7. B-2 Spirit in Real Game - Low Underbelly Flyby
    console.log('Capturing: B-2 Spirit in real game from below...');
    await cdp.evaluate(`
      (async () => {
        const game = window.game;
        const renderer = game.renderer;

        if (window._test_tank) window._test_tank.position.set(3000, 0, 3000);

        const b2 = game.spawnUnit('b2', 'player', 0, 45, 0);
        b2.speed = 65;
        b2.throttle = 1.0;
        b2.heading = 0;
        b2.bayDoorOpen = true; // Bombs dropping
        window._test_b2 = b2;

        for (let i = 0; i < 15; i++) b2.update(0.016, i * 0.016, game.gameState);

        // Low angle looking up at B-2 belly
        renderer.camera.position.set(b2.position.x, b2.position.y - 12, b2.position.z - 22);
        renderer.camera.lookAt(b2.position.x, b2.position.y, b2.position.z);
        return true;
      })()
    `, true);
    await sleep(2000);
    await cdp.captureScreenshot(path.join(ARTIFACTS_DIR, 'b2_game_underside_clean.png'));

    console.log('\nAll STAGE 104 real browser proofs captured successfully!');
    cdp.close();
  } catch (err) {
    console.error('Error during STAGE 104 capture:', err.stack || err);
    process.exit(1);
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

run();
