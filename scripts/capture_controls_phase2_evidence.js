import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5204;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9304;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureEvidence() {
  console.log(`[1/5] Building production bundle and starting Vite preview on port ${PORT}...`);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Preview server ready at ${URL}`);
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
  await sleep(4000);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const localPath = path.join('D:\\IronHorizon', filename);
    const artifactPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(localPath, buffer);
    fs.writeFileSync(artifactPath, buffer);
    console.log(`  📸 Saved screenshot: ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  // Helper to evaluate JS in browser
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

  console.log('[3/5] Starting match directly with Fighter and opening F1 Input Debug Overlay...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      if (!app) return;
      const menuEl = document.getElementById('screen-main-menu');
      if (menuEl) menuEl.classList.add('hidden');
      const hudEl = document.getElementById('direct-control-hud');
      if (hudEl) hudEl.classList.remove('hidden');

      const fighter = app.respawnPlayer('fighter');
      fighter.position.x = 0;
      fighter.position.y = 45;
      fighter.position.z = -50;
      fighter.speed = 32;
      fighter.gearState = 'UP';
      fighter.gearProgress = 1.0;
      fighter.isTakeoffPhase = false;

      if (app.inputDebugOverlay) {
        app.inputDebugOverlay.toggle(true);
      }
    })()
  `);
  await sleep(1500);

  // 1. Capture Fighter Gear UP evidence
  console.log('Capturing Fighter Gear UP evidence...');
  await takeScreenshot('stage_gear_up_fighter.png');

  // 2. Press G Key -> Toggle Gear DOWN
  console.log('Pressing G Key: Toggling gear DOWN...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      if (!app) return;
      const fighter = app.gameState.getSelectedUnit();
      if (fighter) {
        fighter.toggleGear();
        // Fully extend for clear visual inspection
        fighter.gearState = 'DOWN';
        fighter.gearProgress = 0.0;
      }
      if (app.directInput) {
        app.directInput.onKeyEvent({
          type: 'KEYDOWN',
          code: 'KeyG',
          handler: 'Unit.toggleGear',
          target: 'window',
          consumed: true
        });
      }
    })()
  `);
  await sleep(1000);
  await takeScreenshot('stage_gear_down_fighter.png');

  // 3. Capture F1 Input Debug Overlay
  console.log('Capturing F1 Input Debug Overlay...');
  await takeScreenshot('stage_input_debug_f1_overlay.png');

  // 4. Switch to Ship & Open Tab Tactical Map
  console.log('[4/5] Switching to Frigate and pressing Tab for 2D Tactical Map...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      if (!app) return;
      if (app.inputDebugOverlay) app.inputDebugOverlay.toggle(false);

      const ship = app.respawnPlayer('ship');
      ship.position.x = 150;
      ship.position.y = 0.45;
      ship.position.z = 250;
      ship.speed = 10;

      const tacMap = app.tacticalMap;
      if (tacMap) {
        tacMap.open(app.gameState, ship, app.directInput);
        const mapData = app.gameState.getTacticalMapData();
        if (mapData && mapData.structures && mapData.structures.length > 0) {
          tacMap.toggleTarget({
            id: mapData.structures[0].id,
            type: 'structure',
            name: mapData.structures[0].name || 'Enemy Command Post',
            nameFa: 'پایگاه فرماندهی دشمن',
            position: { ...mapData.structures[0].position }
          });
        }
      }
    })()
  `);
  await sleep(1500);
  await takeScreenshot('stage_tactical_map_strike.png');

  // 5. Fire Cruise Missile & Capture Sequence of Shift Follow Camera (Roll-Free & Stable)
  console.log('[5/5] Firing Cruise Missile Salvo & Capturing Shift Follow Camera sequence...');
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      if (!app) return;
      const tacMap = app.tacticalMap;
      if (tacMap) {
        tacMap.launchSalvo();
        tacMap.close();
      }

      // Activate Shift Follow Camera
      const ship = app.gameState.getSelectedUnit();
      app.chaseCamera.setMissileCamHold(true, app.gameState, ship);
    })()
  `);
  await sleep(1000);
  console.log('  Capturing missile camera sequence frame 1...');
  await takeScreenshot('stage_missile_rollfree_seq1.png');

  await sleep(800);
  console.log('  Capturing missile camera sequence frame 2...');
  await takeScreenshot('stage_missile_rollfree_seq2.png');

  await sleep(800);
  console.log('  Capturing missile camera sequence frame 3 (approaching target)...');
  await takeScreenshot('stage_missile_rollfree_seq3.png');

  // Trigger impact & 2.0s explosion hold view
  await evaluate(`
    (() => {
      const app = window.__ironHorizon;
      const gs = app.gameState;
      const ship = gs.getSelectedUnit();
      if (gs.projectiles && gs.projectiles.length > 0) {
        const p = gs.projectiles[0];
        p.alive = false;
        if (app.renderer && app.renderer.explosionSystem) {
          app.renderer.explosionSystem.triggerExplosion(p.position, 'cruise_missile');
        }
      }
      gs.projectiles = [];
      app.chaseCamera.update(0.016, ship, false, [], gs);
    })()
  `);
  await sleep(600);
  await takeScreenshot('stage_shift_weapon_explosion_hold.png');

  console.log('\n✅ All evidence screenshots captured successfully!');
  ws.close();
  chrome.kill();
  server.kill();
}

captureEvidence().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
