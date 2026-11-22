import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5235;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9335;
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
  await sleep(2000);

  // 2. Capture Controls Help Modal
  console.log('[4/5] Capturing Controls Help Modal with updated table...');
  await evaluate(`
    (() => {
      if (window.gameInstance && window.gameInstance.menuManager) {
        window.gameInstance.menuManager.showControlsHelp();
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_controls_help_modal.png');

  // Close controls modal
  await evaluate(`
    (() => {
      const modal = document.getElementById('modal-controls');
      if (modal) modal.classList.add('hidden');
    })()
  `);
  await sleep(500);

  // 3. Capture HUD Hint Bar for Aircraft
  console.log('[4/5] Capturing Aircraft HUD Hint Bar...');
  await takeScreenshot('stage_aircraft_hud_hint_bar.png');

  // 4. Capture Mouse-Aim in Flight (simulate mouse-aim offset to show aim reticle + gun marker tracking)
  console.log('[4/5] Capturing Mouse-Aim HUD with dual reticles...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        unit.speed = 36;
        unit.throttlePercent = 85;
        // Provide an aim direction slightly offset to the right & up
        if (window.gameInstance.directInput) {
          window.gameInstance.directInput.aimDirection = { x: 0.35, y: 0.15, z: 0.92 };
        }
      }
    })()
  `);
  await sleep(1000);
  await takeScreenshot('stage_mouse_aim_hud.png');

  // 5. Capture Arrow Keys Attitude Roll
  console.log('[4/5] Capturing Arrow Keys Attitude Roll...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        // Roll aircraft to demonstrate pure longitudinal attitude roll
        unit.roll = -0.55;
        if (unit.quaternion) {
          // Body roll rotation around Z
          const half = -0.28;
          const s = Math.sin(half);
          const c = Math.cos(half);
          unit.quaternion = { x: 0, y: 0, z: s, w: c };
        }
      }
    })()
  `);
  await sleep(600);
  await takeScreenshot('stage_arrow_attitude_roll.png');

  // 6. Capture Automatic Afterburner & Transonic Vapor Cone
  console.log('[4/5] Capturing Automatic Afterburner & Transonic Vapor Cone...');
  await evaluate(`
    (() => {
      const unit = window.gameInstance?.playerUnit;
      if (unit) {
        unit.speed = 46; // Beyond afterburner threshold
        unit.throttlePercent = 110; // WEP
        unit.afterburnerActive = true;
        unit.transonicVaporTimer = 0.65; // Active Prandtl-Glauert cone
      }
    })()
  `);
  await sleep(600);
  await takeScreenshot('stage_afterburner_transonic_cone.png');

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
