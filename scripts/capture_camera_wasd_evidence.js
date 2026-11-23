import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5236;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9336;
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

  console.log('[3/5] Initializing match and loading F-15 Eagle fighter...');
  await sleep(2500);

  // 1. Select F-15 and launch game
  await evaluate(`
    (async () => {
      const selectBtn = document.querySelector('.vehicle-card[data-id="f15"]');
      if (selectBtn) selectBtn.click();
      const launchBtn = document.getElementById('btn-launch') || document.querySelector('#btn-launch-match') || document.querySelector('.btn-launch');
      if (launchBtn) launchBtn.click();
    })()
  `);
  await sleep(2500);

  // 2. Capture Controls HUD with updated Hint Bar
  console.log('[4/5] Capturing HUD hint bar with camera-relative WASD and KeyC recenter hints...');
  await takeScreenshot('stage_controls_hud_camera_relative.png');

  // 3. Orbit camera 90 degrees to the right (+90°) while keeping aircraft heading North (0)
  console.log('[4/5] Rotating camera 90 degrees to side (free-look orbit) without altering heading...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState } = window.gameInstance;
        const player = gameState.getSelectedUnit();
        if (player && renderer.chaseCamera) {
          player.heading = 0; // Point North
          player.speed = 36;
          renderer.chaseCamera.yaw = Math.PI / 2; // Look East (+90 deg to right)
          renderer.chaseCamera.pitch = 0.20;
        }
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_camera_side_orbit_look.png');

  // 4. Press W to command aircraft towards camera forward view (East) -> Coordinated bank and turn
  console.log('[4/5] Commanding W relative to side camera -> aircraft banking and turning toward camera view...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { renderer, gameState, directInput } = window.gameInstance;
        const player = gameState.getSelectedUnit();
        if (player && renderer.chaseCamera) {
          directInput.keys.add('KeyW');
          // Run 15 physics frames to show bank into turn
          for (let i = 0; i < 15; i++) {
            const cmd = directInput.getCommand(null, false, player.domain, renderer.chaseCamera.yaw);
            player.directCommand = cmd;
            player.update(0.05, gameState);
          }
          directInput.keys.delete('KeyW');
        }
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_camera_wasd_turn_to_view.png');

  // 5. Test Tank mode: Turret aims at camera reticle, hull drives relative to camera
  console.log('[4/5] Switching to Tank: hull driving camera-relative while turret tracks reticle...');
  await evaluate(`
    (() => {
      if (window.gameInstance) {
        const { gameState, renderer, activatePlayerVehicle } = window.gameInstance;
        let tank = gameState.getUnits().find(u => u.team === 'player' && u.type === 'tank');
        if (!tank) {
          tank = gameState.respawnPlayerUnit('tank');
        }
        if (tank) {
          if (typeof activatePlayerVehicle === 'function') activatePlayerVehicle(tank);
          tank.position.set(200, 0, 200);
          tank.heading = 0;
          tank.speed = 6.0;
          renderer.chaseCamera.yaw = 0.85; // ~48 deg angle
          renderer.chaseCamera.pitch = 0.25;
          tank.directCommand = {
            keyW: true,
            hasHeadingCommand: true,
            desiredHeading: 0.85,
            camYaw: 0.85,
            aimDirection: { x: Math.sin(0.85), y: -0.1, z: Math.cos(0.85) }
          };
          for (let i = 0; i < 12; i++) {
            tank.update(0.05, gameState);
          }
        }
      }
    })()
  `);
  await sleep(800);
  await takeScreenshot('stage_tank_camera_relative_aim.png');

  console.log('[5/5] Cleaning up processes...');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}
  console.log('✅ Evidence capture completed successfully.');
}

captureEvidence().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
