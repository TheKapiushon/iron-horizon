import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5290;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9490;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\3f6ecf98-e401-4a39-a979-0088240397fd';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  console.log('=== REPRODUCING MODAL LAYERING BUG VIA CHROME CDP ===\n');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Start Vite dev server on dedicated port
  console.log('[1/4] Starting Vite server on port', PORT);
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Vite server ready at ${URL}`);
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome Headless
  console.log('[2/4] Launching Chrome Headless on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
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
    chrome.kill();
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
    if (res && res.exceptionDetails) {
      console.error('EVAL ERROR:', res.exceptionDetails.text, res.exceptionDetails.exception);
    }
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

    console.log('[3/4] Starting match with B-52 bomber and enemy SAM...');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (!h) return;
        h.menuManager.startGame({
          chosenVehicle: 'bomber',
          mapId: 'desert_outpost',
          faction: 'usa',
          enemyFaction: 'russia'
        });
      })()
    `);
    await sleep(3500);

    // Set up mock HUD state if needed to reproduce exact overlap:
    // target tag LONG-RANGE SAM (925M), CCIP bomb impact marker, reticle, and weapon bar right in the center
    const bugDiagnostics = await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const hud = h.directControlHud;
        const menu = h.menuManager;

        // Position player and ensure weapons are active
        const player = h.getSelectedUnit();
        if (player && player.position) {
          player.position.x = 0;
          player.position.y = 180;
          player.position.z = 0;
          player.heading = 0;
        }

        // Spawn or position an enemy SAM battery
        let sam = h.gameState.getUnits().find(u => u.team === 'enemy' && u.type.includes('sam'));
        if (!sam) {
          sam = h.spawnUnit('sam_long', 'enemy', 10, -850);
          sam.name = 'Long-Range SAM';
        }

        // Open pause menu and open confirm exit dialog
        menu.togglePause(true);
        menu.openConfirmModal('quit', () => {});

        // Inspect DOM z-indexes and stacking contexts
        const menuSystem = document.getElementById('menu-system');
        const hudEl = document.getElementById('direct-control-hud');
        const confirmModal = document.getElementById('screen-confirm-modal');
        const confirmBox = confirmModal ? confirmModal.querySelector('.modal-box') : null;
        const ccipEl = document.getElementById('dc-ccip-marker');

        // Force a floating tag directly over the confirm box to check overlap
        if (hud && hud.floatingTagsContainer) {
          let testTag = document.getElementById('test-sam-tag');
          if (!testTag) {
            testTag = document.createElement('div');
            testTag.id = 'test-sam-tag';
            testTag.className = 'dc-unit-tag';
            testTag.innerHTML = '<div class=\"dc-tag-label dc-tag-enemy\">🔴 LONG-RANGE SAM (925M)</div>';
            hud.floatingTagsContainer.appendChild(testTag);
          }
          // Center over dialog
          testTag.style.left = '50%';
          testTag.style.top = '48%';
          testTag.style.display = 'block';
        }

        // Force CCIP marker visible over dialog
        if (ccipEl) {
          ccipEl.style.display = 'block';
          ccipEl.style.left = '50%';
          ccipEl.style.top = '52%';
        }

        const menuStyle = window.getComputedStyle(menuSystem);
        const hudStyle = window.getComputedStyle(hudEl);
        const modalStyle = window.getComputedStyle(confirmModal);

        return {
          menuSystemZIndex: menuStyle.zIndex,
          hudZIndex: hudStyle.zIndex,
          confirmModalZIndex: modalStyle.zIndex,
          hudOpacity: hudStyle.opacity,
          isConfirmOpen: !confirmModal.classList.contains('hidden')
        };
      })()
    `);

    console.log('[BUG DIAGNOSTICS BEFORE FIX]:', bugDiagnostics);

    console.log('[4/4] Capturing BEFORE screenshots...');
    await takeScreenshot('before_confirm_exit_hud_overlap_1080p.png');

    // Also check Pause menu overlap
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const menu = h.menuManager;
        if (menu.modalConfirm) menu.modalConfirm.classList.add('hidden');
        if (menu.modalPause) menu.modalPause.classList.remove('hidden');
      })()
    `);
    await sleep(500);
    await takeScreenshot('before_pause_hud_overlap_1080p.png');

    // Also check End Screen overlap
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const menu = h.menuManager;
        if (menu.modalPause) menu.modalPause.classList.add('hidden');
        menu.showEndScreen({
          isVictory: false,
          matchDuration: '03:45',
          unitsLost: 1,
          killsAir: 2,
          killsGround: 3,
          killsSea: 0,
          shotsFired: 45,
          accuracy: 67,
          damageDealt: 1250,
          totalScore: 850
        });
      })()
    `);
    await sleep(500);
    await takeScreenshot('before_end_screen_hud_overlap_1080p.png');

  } catch (err) {
    console.error('Error in reproduction script:', err);
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(0);
  }
}

main();
