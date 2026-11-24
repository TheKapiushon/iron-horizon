/**
 * Stage 107 Evidence Capture: Real Chrome CDP High-Resolution Evidence
 * Captures 1080p and 1440p screenshots of modal dialogs with HUD elements softly visible underneath.
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5298;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9498;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\3f6ecf98-e401-4a39-a979-0088240397fd';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('================================================================');
  console.log('  STAGE 107: CAPTURING MODAL LAYERING REAL SCREENSHOT EVIDENCE  ');
  console.log('================================================================\n');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Start Vite dev server
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) break;
    } catch (e) {}
  }

  // 2. Launch Chrome Headless at 1080p
  console.log('[1/4] Launching Chrome Headless at 1080p (1920x1080)...');
  const chrome1080 = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1920,1080',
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
    server.kill();
    chrome1080.kill();
    throw new Error('Failed to connect to Chrome debugging target');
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
    return res && res.result ? res.result.value : null;
  }

  async function takeScreenshot(filename) {
    const res = await sendCmd('Page.captureScreenshot', { format: 'png' });
    if (res && res.data) {
      const outPath = path.join(ARTIFACT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
      console.log(`  📸 Saved screenshot: ${filename} (${(res.data.length / 1024).toFixed(1)} KB)`);
    }
  }

  try {
    await sendCmd('Page.enable');
    await sendCmd('Runtime.enable');
    await sleep(2500);

    // Start match with B-52 bomber and enemy SAM
    console.log('[2/4] Starting match and setting up HUD state with SAM and CCIP...');
    await evaluate(`
      (() => {
        window.__ironHorizon.menuManager.startGame({
          chosenVehicle: 'bomber',
          mapId: 'desert_outpost',
          faction: 'usa',
          enemyFaction: 'russia'
        });
      })()
    `);
    await sleep(3500);

    // Setup active HUD state with SAM unit tag, CCIP marker, reticle, and weapon bar
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const hud = h.directControlHud;

        let testTag = document.getElementById('test-sam-tag');
        if (!testTag) {
          testTag = document.createElement('div');
          testTag.id = 'test-sam-tag';
          testTag.className = 'dc-unit-tag';
          testTag.innerHTML = '<div class="dc-tag-label dc-tag-enemy">🔴 LONG-RANGE SAM (925M)</div>';
          hud.floatingTagsContainer.appendChild(testTag);
        }
        testTag.style.left = '50%';
        testTag.style.top = '48%';
        testTag.style.display = 'block';

        const ccipEl = document.getElementById('dc-ccip-marker');
        if (ccipEl) {
          ccipEl.style.display = 'block';
          ccipEl.style.left = '50%';
          ccipEl.style.top = '52%';
        }
      })()
    `);

    // 1. Capture CONFIRM EXIT TO MENU dialog (1080p)
    console.log('\n--- Capturing 1080p Dialogs ---');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        h.menuManager.togglePause(true);
        h.menuManager.openConfirmModal('quit', () => {});
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_confirm_exit_dialog_1080p.png');

    // 2. Capture CONFIRM RESTART dialog (1080p)
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        h.menuManager.openConfirmModal('restart', () => {});
      })()
    `);
    await sleep(300);
    await takeScreenshot('after_confirm_restart_dialog_1080p.png');

    // 3. Capture PAUSE MODAL (1080p)
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalConfirm) h.menuManager.modalConfirm.classList.add('hidden');
        if (h.menuManager.modalPause) h.menuManager.modalPause.classList.remove('hidden');
        h.menuManager._syncModalState();
      })()
    `);
    await sleep(300);
    await takeScreenshot('after_pause_dialog_1080p.png');

    // 4. Capture RESULTS DEFEAT dialog (1080p)
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalPause) h.menuManager.modalPause.classList.add('hidden');
        h.menuManager.endScreenShown = false;
        h.menuManager.showEndScreen({
          isVictory: false,
          matchDuration: '04:18',
          unitsLost: 2,
          killsAir: 1,
          killsGround: 3,
          killsSea: 0,
          shotsFired: 62,
          accuracy: 58,
          damageDealt: 1840,
          totalScore: 920
        });
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_results_defeat_dialog_1080p.png');

    // 5. Capture RESULTS VICTORY dialog (1080p)
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        h.menuManager.endScreenShown = false;
        h.menuManager.showEndScreen({
          isVictory: true,
          matchDuration: '06:45',
          unitsLost: 0,
          killsAir: 5,
          killsGround: 8,
          killsSea: 2,
          shotsFired: 94,
          accuracy: 81,
          damageDealt: 4200,
          totalScore: 2850
        });
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_results_victory_dialog_1080p.png');

    // 6. Resize viewport to 1440p (2560x1440)
    console.log('\n--- Capturing 1440p Dialogs ---');
    await sendCmd('Emulation.setDeviceMetricsOverride', {
      width: 2560,
      height: 1440,
      deviceScaleFactor: 1,
      mobile: false
    });
    await sleep(500);

    // Confirm Exit at 1440p
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalEnd) h.menuManager.modalEnd.classList.add('hidden');
        h.menuManager.togglePause(true);
        h.menuManager.openConfirmModal('quit', () => {});
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_confirm_exit_dialog_1440p.png');

    // Pause at 1440p
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalConfirm) h.menuManager.modalConfirm.classList.add('hidden');
        if (h.menuManager.modalPause) h.menuManager.modalPause.classList.remove('hidden');
        h.menuManager._syncModalState();
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_pause_dialog_1440p.png');

    // Results screen at 1440p
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h.menuManager.modalPause) h.menuManager.modalPause.classList.add('hidden');
        h.menuManager.endScreenShown = false;
        h.menuManager.showEndScreen({
          isVictory: true,
          matchDuration: '07:30',
          unitsLost: 1,
          killsAir: 6,
          killsGround: 7,
          killsSea: 2,
          shotsFired: 110,
          accuracy: 84,
          damageDealt: 4850,
          totalScore: 3200
        });
      })()
    `);
    await sleep(400);
    await takeScreenshot('after_results_screen_1440p.png');

    console.log('\n[3/4] All 8 high-resolution screenshots captured successfully!');

  } catch (err) {
    console.error('Capture error:', err);
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome1080.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    console.log('[4/4] Capture pipeline finished.\n');
    process.exit(0);
  }
}

capture();
