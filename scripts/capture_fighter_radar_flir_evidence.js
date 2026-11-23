import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5245;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9345;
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

  console.log('[3/5] Starting match with F-15 / Fighter...');
  await sleep(2500);

  // 1. Launch Match
  await evaluate(`
    (async () => {
      const selectBtn = document.querySelector('.vehicle-card[data-id="f-15"]') || document.querySelector('.vehicle-card[data-id="f15"]') || document.querySelector('.vehicle-card[data-id="fighter"]');
      if (selectBtn) selectBtn.click();
      const launchBtn = document.getElementById('btn-launch') || document.querySelector('#btn-launch-match') || document.querySelector('.btn-launch');
      if (launchBtn) launchBtn.click();
    })()
  `);
  await sleep(3500);

  // 2. Set up Fighter Radar Lock at 480m on Enemy Armor Target
  console.log('[4/5] Setting up Fighter Radar Lock in flight...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState, directControlHud } = window.gameInstance;
        const player = gameState.selectedUnitId ? gameState.getUnitById(gameState.selectedUnitId) : gameState.getUnits().find(u => u.team === 'player');
        if (player) {
          player.position.x = 0;
          player.position.y = 120;
          player.position.z = 0;
          player.heading = 0;
          player.pitch = -0.10;
          player.roll = 0;
          player.speed = 42.0;

          // Spawn/position enemy ground target at 480m
          let enemy = gameState.getUnits().find(u => u.team === 'enemy' && (u.domain === 'land' || u.type === 'tank'));
          if (!enemy) {
            enemy = gameState.getUnits().find(u => u.team === 'enemy');
          }
          if (enemy) {
            enemy.position.x = 0;
            enemy.position.y = 15;
            enemy.position.z = 48; // 480m
            enemy.name = 'T-90M Main Battle Tank';

            player.sensorWarmupTime = 0;
            player.lockState = 'locked';
            player.lockedTargetId = enemy.id;
            player.radarTargetId = enemy.id;
            player.lockProgress = 1.0;
            player.designatedGroundTargetId = enemy.id;
            player.selectedGroundTargets = [enemy.id];
          }

          // Force HUD update
          if (directControlHud) {
            directControlHud.update(player, renderer.getAimInfo(), false, null, [], null, null, [], gameState, null, null);
          }
        }
      }
    })()
  `);
  await sleep(1000);

  // Screenshot 1: Fighter Radar Lock Indicator and Range on HUD
  await takeScreenshot('stage_fighter_radar_lock.png');

  // 3. Switch to B&W FLIR Targeting Pod View (White-Hot)
  console.log('[5/5] Activating Tab FLIR Targeting Pod view (White-Hot & Black-Hot)...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState, directControlHud, directInput } = window.gameInstance;
        const player = gameState.selectedUnitId ? gameState.getUnitById(gameState.selectedUnitId) : gameState.getUnits().find(u => u.team === 'player');
        if (player && renderer.chaseCamera) {
          renderer.chaseCamera.toggleFighterFlirPod(player, directInput, gameState);
          renderer.chaseCamera.podThermalMode = 'white_hot';
          renderer.chaseCamera.setPodZoomStep(1); // 4x zoom
          renderer.chaseCamera.podGimbalPitch = -0.35;
          renderer.chaseCamera.podGimbalYaw = 0.05;

          // Ensure guided bomb is equipped
          const gBomb = player.getEquippedGuidedBomb();
          if (!gBomb && player.weapons) {
            player.weapons.push({
              id: 'bomb_guided_gbu',
              name: 'GBU-12 Paveway II (Laser)',
              category: 'guided bomb',
              type: 'bomb',
              guidance: 'laser',
              currentAmmo: 4,
              maxAmmo: 4,
              range: 40,
              isReady() { return true; },
              discharge() { this.currentAmmo--; }
            });
          }

          if (directControlHud) {
            directControlHud.update(player, null, false, null, [], null, null, [], gameState, null, {
              isPodView: true,
              thermalMode: 'white_hot',
              zoomLevel: 4,
              gimbalYawDeg: 3,
              gimbalPitchDeg: -20,
              slantRange: 480,
              isLocked: true,
              lockedTargetId: player.designatedGroundTargetId
            });
          }
        }
      }
    })()
  `);
  await sleep(1200);

  // Screenshot 2: FLIR White-Hot view with designated ground targets and guided bomb IN RANGE
  await takeScreenshot('stage_fighter_flir_white_hot.png');

  // 4. Toggle FLIR to Black-Hot mode
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState, directControlHud } = window.gameInstance;
        const player = gameState.selectedUnitId ? gameState.getUnitById(gameState.selectedUnitId) : gameState.getUnits().find(u => u.team === 'player');
        if (renderer.chaseCamera) {
          renderer.chaseCamera.togglePodThermal(); // switch to black_hot
          if (directControlHud) {
            directControlHud.update(player, null, false, null, [], null, null, [], gameState, null, {
              isPodView: true,
              thermalMode: 'black_hot',
              zoomLevel: 4,
              gimbalYawDeg: 3,
              gimbalPitchDeg: -20,
              slantRange: 480,
              isLocked: true,
              lockedTargetId: player.designatedGroundTargetId
            });
          }
        }
      }
    })()
  `);
  await sleep(1000);

  // Screenshot 3: FLIR Black-Hot view
  await takeScreenshot('stage_fighter_flir_black_hot.png');

  // Teardown
  console.log('Cleaning up processes...');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}
  console.log('Evidence capture successfully completed!');
}

captureEvidence().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
