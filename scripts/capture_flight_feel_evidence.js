import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5240;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9340;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureEvidence() {
  console.log(`[1/5] Starting Vite dev server on port ${PORT}...`);
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Dev server ready at ${URL}`);
        break;
      }
    } catch (e) {}
  }

  console.log(`[2/5] Launching Chrome on debug port ${DEBUG_PORT}...`);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    throw new Error('Failed to connect to Chrome CDP debug port');
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);

  let msgId = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg.result);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  function sendCmd(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const res = await sendCmd('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res?.result?.value;
  }

  async function takeScreenshot(filename) {
    const res = await sendCmd('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`  📸 Saved evidence: ${outPath} (${buffer.length} bytes)`);
  }

  console.log('[3/5] Initializing match and loading F-15 Eagle...');
  await sleep(2500);

  // 1. Select F-15 Eagle fighter and launch
  await evaluate(`
    (async () => {
      const selectBtn = document.querySelector('.vehicle-card[data-id="f15"]');
      if (selectBtn) selectBtn.click();
      const launchBtn = document.getElementById('btn-launch') || document.querySelector('#btn-launch-match');
      if (launchBtn) launchBtn.click();
    })()
  `);
  await sleep(2500);

  // Screenshot 1: Fighter at Low Altitude & High Speed (Ground rush, mountain parallax, wide FOV)
  console.log('[4/5] Capturing Fighter at low altitude high speed...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        unit.position.y = 28.0; // Low altitude skimming terrain
        unit.speed = 64.0;
        unit.throttlePercent = 100;
        unit.currentG = 1.0;
        if (window.gameInstance.renderer?.chaseCamera) {
          window.gameInstance.renderer.chaseCamera.currentFov = 72.0;
        }
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_fighter_low_altitude_high_speed.png');

  // Screenshot 2: Fighter at Mach 1.5+ with Speed Streaks, Transonic Cone & Radial Blur
  console.log('[4/5] Capturing Fighter at Mach 1.5+ with speed streaks & radial blur...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        unit.speed = 72.0; // Supersonic WEP
        unit.throttlePercent = 110;
        unit.isWepActive = true;
        unit.afterburnerActive = true;
        unit.transonicVaporTimer = 0.75;
        unit.currentG = 1.2;
        if (window.gameInstance.renderer?.speedBlurQuad) {
          window.gameInstance.renderer.speedBlurQuad.visible = true;
          window.gameInstance.renderer.speedBlurMat.opacity = 0.35;
        }
        if (window.gameInstance.renderer?.chaseCamera) {
          window.gameInstance.renderer.chaseCamera.currentFov = 76.0;
        }
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_fighter_mach2_radial_blur_cone.png');

  // Screenshot 3: Fighter in Hard High-G Turn with Wingtip Vapor Vortices & G-Meter
  console.log('[4/5] Capturing Fighter in high-G turn with wingtip vortex ribbons...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        unit.speed = 52.0;
        unit.throttlePercent = 105;
        unit.currentG = 8.8; // High G turn
        unit.aoaDeg = 18.5;  // High AoA
        unit.wingtipVortexActive = true;
        // Bank 65 degrees
        const half = -0.56;
        unit.quaternion = { x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) };
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_fighter_high_g_wingtip_vortices.png');

  // Screenshot 4: Strategic Bomber (B-52) Heavy Cruise Flight
  console.log('[4/5] Switching to B-52 Stratofortress Bomber cruise...');
  await evaluate(`
    (() => {
      const gameState = window.gameInstance?.gameState;
      if (gameState) {
        const bomber = gameState.getUnits().find(u => u.type === 'b-52');
        if (bomber) {
          window.gameInstance.activatePlayerVehicle(bomber);
          bomber.speed = 27.5;
          bomber.throttlePercent = 90;
          bomber.currentG = 1.0;
        }
      }
    })()
  `);
  await sleep(1200);
  await takeScreenshot('stage_bomber_heavy_cruise.png');

  console.log('[5/5] Cleaning up processes...');
  ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}

captureEvidence().catch(err => {
  console.error('Fatal error capturing evidence:', err);
  process.exit(1);
});
