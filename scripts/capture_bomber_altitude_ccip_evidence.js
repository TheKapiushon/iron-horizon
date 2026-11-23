import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5237;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9337;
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

  console.log('[3/5] Initializing match and selecting B-52 Stratofortress bomber...');
  await sleep(2500);

  // 1. Select B-52 and launch game
  await evaluate(`
    (async () => {
      const selectBtn = document.querySelector('.vehicle-card[data-id="b-52"]') || document.querySelector('.vehicle-card[data-id="b52"]');
      if (selectBtn) selectBtn.click();
      const launchBtn = document.getElementById('btn-launch') || document.querySelector('#btn-launch-match') || document.querySelector('.btn-launch');
      if (launchBtn) launchBtn.click();
    })()
  `);
  await sleep(3000);

  // 2. Set B-52 at 3000m Cruise Altitude
  console.log('[4/5] Setting B-52 at 3000m cruise altitude in flight...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState } = window.gameInstance;
        const player = gameState.getSelectedUnit();
        if (player) {
          player.position.set(0, 3000, 0);
          player.speed = 28.0;
          player.heading = 0;
          player.pitch = 0;
          player.gearState = 'UP';
          if (renderer.chaseCamera) {
            renderer.chaseCamera.distance = 45;
            renderer.chaseCamera.pitch = -0.15;
          }
        }
      }
    })()
  `);
  await sleep(1000);

  // Capture 1: Bomber cruising at 3000m altitude
  console.log('[4/5] Capturing B-52 at 3000m cruise altitude (stage_bomber_3000m_cruise.png)...');
  await takeScreenshot('stage_bomber_3000m_cruise.png');

  // 3. Aim slightly downward to bring CCIP ground impact marker into camera field of view
  console.log('[4/5] Orienting bomber in shallow glide to bring CCIP ground impact marker into camera FOV...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState } = window.gameInstance;
        const player = gameState.getSelectedUnit();
        if (player) {
          player.pitch = -0.12; // shallow descent
          player.speed = 32.0;
          if (renderer.chaseCamera) {
            renderer.chaseCamera.pitch = -0.25;
            renderer.chaseCamera.distance = 50;
          }
        }
      }
    })()
  `);
  await sleep(1000);

  // Capture 2: Ballistic CCIP impact marker on ground and HUD
  console.log('[4/5] Capturing CCIP ground marker & HUD reticle (stage_bomber_ccip_impact_marker.png)...');
  await takeScreenshot('stage_bomber_ccip_impact_marker.png');

  // 4. Trigger Continuous Salvo Bomb Release (hold Space)
  console.log('[4/5] Triggering Space hold: continuous salvo bomb release and open bay doors...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { gameState } = window.gameInstance;
        const player = gameState.getSelectedUnit();
        if (player) {
          player.directCommand = { secondaryFire: true };
          // Simulate 3 salvo steps to spawn falling bombs with open bay doors
          for (let i = 0; i < 20; i++) {
            player._updateFighterGuns(0.016, gameState);
            player._updateFighterDirectPhysics(0.016, gameState);
          }
        }
      }
    })()
  `);
  await sleep(1000);

  // Capture 3: Continuous salvo release with open bay doors and falling bombs
  console.log('[4/5] Capturing continuous salvo release (stage_bomber_continuous_salvo_release.png)...');
  await takeScreenshot('stage_bomber_continuous_salvo_release.png');

  console.log('[5/5] All screenshots captured successfully. Tearing down browser and server...');
  try {
    chrome.kill();
    server.kill();
  } catch (e) {}
  process.exit(0);
}

captureEvidence().catch(err => {
  console.error('[CAPTURE ERROR]:', err);
  process.exit(1);
});
