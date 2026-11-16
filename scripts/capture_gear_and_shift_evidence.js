import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5202;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9302;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Preview server ready at', URL);
        break;
      }
    } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    throw new Error('Failed to connect to Chrome debug port');
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Page.enable');
  await send('Runtime.enable');

  console.log('Navigating and awaiting start...');
  await sleep(2000);

  // Helper to take screenshot
  async function takeScreenshot(filename, artifactSummary) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const localPath = path.join('D:\\IronHorizon', filename);
    const artifactPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(localPath, buffer);
    fs.writeFileSync(artifactPath, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  // Helper to evaluate in page
  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      console.error('Eval error:', res.exceptionDetails);
    }
    return res.result ? res.result.value : null;
  }

  // 1. Start battle with fighter
  console.log('Starting battle with fighter...');
  await evaluate(`
    (async () => {
      const startBtn = document.getElementById('btn-quick-play');
      if (startBtn) startBtn.click();
      await new Promise(r => setTimeout(r, 600));

      const fighterCard = document.getElementById('card-fighter');
      if (fighterCard) fighterCard.click();
      await new Promise(r => setTimeout(r, 300));

      const launchBtn = document.getElementById('btn-launch-battle');
      if (launchBtn) launchBtn.click();
    })()
  `);
  await sleep(3500);

  // Open F1 Input Debug Overlay
  await evaluate(`
    (() => {
      if (window.__ironHorizon && window.__ironHorizon.inputDebugOverlay) {
        window.__ironHorizon.inputDebugOverlay.toggle(true);
      }
    })()
  `);
  await sleep(500);

  // 1. Capture Fighter Initial Gear State (UP) with F1 Overlay
  console.log('Capturing Fighter Gear UP...');
  await evaluate(`
    (() => {
      const u = window.__ironHorizon.gameState.getSelectedUnit();
      if (u) {
        u.gearState = 'UP';
        u.gearProgress = 1.0;
        u.isTakeoffPhase = false;
      }
      if (window.__ironHorizon.directInput) {
        window.__ironHorizon.directInput.onKeyEvent({
          type: 'KEYDOWN',
          code: 'KeyG',
          handler: 'Unit.toggleGear',
          target: 'window',
          consumed: true
        });
      }
    })()
  `);
  await sleep(400);
  await takeScreenshot('stage_gear_up_fighter.png');

  // 2. Toggle Landing Gear DOWN with G key
  console.log('Toggling Landing Gear DOWN...');
  await evaluate(`
    (() => {
      const u = window.__ironHorizon.gameState.getSelectedUnit();
      if (u) {
        u.gearState = 'DOWN';
        u.gearProgress = 0.0;
      }
      if (window.__ironHorizon.directInput) {
        window.__ironHorizon.directInput.onKeyEvent({
          type: 'KEYDOWN',
          code: 'KeyG',
          handler: 'Unit.toggleGear',
          target: 'window',
          consumed: true
        });
        window.__ironHorizon.directInput.keys.add('KeyG');
      }
    })()
  `);
  await sleep(400);
  await takeScreenshot('stage_gear_down_fighter.png');

  // 3. Capture F1 Input Debug Overlay Detail
  console.log('Capturing F1 Input Debug Overlay Detail...');
  await evaluate(`
    (() => {
      if (window.__ironHorizon.directInput) {
        window.__ironHorizon.directInput.onKeyEvent({
          type: 'KEYDOWN',
          code: 'ShiftLeft',
          handler: 'ChaseCamera.missileCam',
          target: 'window',
          consumed: true
        });
        window.__ironHorizon.directInput.onKeyEvent({
          type: 'KEYDOWN',
          code: 'KeyW',
          handler: 'DirectInput.throttle',
          target: 'window',
          consumed: true
        });
      }
    })()
  `);
  await sleep(400);
  await takeScreenshot('stage_input_debug_f1_overlay.png');

  // 4. Fire Real Cruise Missile / Anti-Ship Missile & Hold Shift for Weapon Follow Camera
  console.log('Spawning ship missile salvo and activating Shift weapon camera...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      if (!app) return;
      const ship = app.respawnPlayer('ship');
      ship.position.x = 200;
      ship.position.y = 0.45;
      ship.position.z = 350;
      ship.speed = 8;

      const tacMap = app.tacticalMap;
      if (tacMap) {
        tacMap.open(app.gameState, ship);
        const mapData = app.gameState.getTacticalMapData();
        if (mapData && mapData.structures && mapData.structures.length > 0) {
          tacMap.toggleTarget({
            id: mapData.structures[0].id,
            type: 'structure',
            name: mapData.structures[0].name || 'Enemy Radar Facility',
            nameFa: 'تاسیسات رادار دشمن',
            position: { ...mapData.structures[0].position }
          });
        }
        tacMap.launchSalvo();
        tacMap.close();
      }

      // Activate weapon camera (Shift hold)
      app.chaseCamera.setMissileCamHold(true, app.gameState, ship);
    })()
  `);
  await sleep(1200);
  await takeScreenshot('stage_shift_weapon_follow_cam.png');

  // 5. Trigger Missile Impact & 2.0s Explosion Hold View
  console.log('Triggering impact & 2.0s explosion hold view...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      const gs = app.gameState;
      const cc = app.chaseCamera;
      const ship = gs.getSelectedUnit();

      // Trigger detonation at target
      if (gs.projectiles.length > 0) {
        const p = gs.projectiles[0];
        p.alive = false;
        if (app.renderer && app.renderer.explosionSystem) {
          app.renderer.explosionSystem.triggerExplosion(p.position, 'cruise_missile');
        }
      }
      gs.projectiles = []; // Filtered out immediately
      cc.update(0.016, ship, false, [], gs);
    })()
  `);
  await sleep(600);
  await takeScreenshot('stage_shift_weapon_explosion_hold.png');

  console.log('All screenshots captured successfully!');

  // Cleanup
  ws.close();
  chrome.kill();
  server.kill();
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
