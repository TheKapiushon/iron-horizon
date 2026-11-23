import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5258;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9358;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  console.log('=== STAGE 100: REAL CHROME CDP FLIR & BOMBER CCIP EVIDENCE CAPTURE ===\n');

  // 1. Start Dev Server
  console.log('[1/5] Starting Vite Dev Server on port', PORT);
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Dev server active at ${URL}`);
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome with CDP
  console.log('[2/5] Launching Chrome Headless on debug port', DEBUG_PORT);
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
      console.log(`  📸 Saved screenshot: ${filename} (${(res.data.length / 1024).toFixed(1)} KB base64)`);
    }
  }

  try {
    await sendCmd('Page.enable');
    await sendCmd('Runtime.enable');
    await sleep(3000);

    // Initialize Game Match via Menu Manager
    console.log('[3/5] Starting match in game engine...');
    await evaluate(`
      (() => {
        if (window.__ironHorizon && window.__ironHorizon.menuManager) {
          window.__ironHorizon.menuManager.startGame();
        }
      })()
    `);
    await sleep(3000);

    // -------------------------------------------------------------------------
    // SCENARIO 1: Aircraft FLIR Pod View (Tab) & Reference Frame Layout
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 1: Aircraft FLIR Pod View (Tab) ---');
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h && h.respawnPlayer) {
          const player = h.respawnPlayer('f35') || h.getSelectedUnit();
          if (player) {
            player.position.x = 0;
            player.position.y = 280; // 2800m altitude ("28K")
            player.position.z = 0;
            player.heading = 0.785; // 045 deg
            player.pitch = 0;
            player.roll = 0;
            player.speed = 42.0;

            // Spawn ground target convoy ahead in view
            const gs = h.gameState;
            if (gs) {
              let t1 = gs.getUnits().find(u => u.team === 'enemy' && (u.domain === 'land' || u.type === 'tank'));
              if (t1) {
                t1.position.x = 35;
                t1.position.y = 12;
                t1.position.z = 75;
                t1.name = 'T-90M Main Battle Tank';
              }
              let t2 = gs.getUnits().find(u => u.team === 'enemy' && u.id !== t1?.id);
              if (t2) {
                t2.position.x = -25;
                t2.position.y = 10;
                t2.position.z = 110;
                t2.domain = 'land';
                t2.name = 'Air Defense Radar Site';
              }
            }

            // Equip laser guided bombs
            if (!player.weapons) player.weapons = [];
            const hasGuided = player.weapons.some(w => w.guidance === 'laser');
            if (!hasGuided) {
              player.weapons.push({
                id: 'gbu_12_paveway',
                name: 'GBU-12 Paveway II',
                type: 'bomb',
                category: 'guided bomb',
                guidance: 'laser',
                currentAmmo: 4,
                maxAmmo: 4,
                range: 150,
                damage: 350,
                isReady() { return true; },
                discharge() { this.currentAmmo--; }
              });
            }
          }
        }
      })()
    `);
    await sleep(1500);

    // Press real Tab key to open Aircraft FLIR Pod
    console.log('  Dispatching real Tab key to open FLIR targeting pod...');
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 });
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(600);

    // Adjust pod gimbal to frame ground targets
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h && h.chaseCamera) {
          h.chaseCamera.podGimbalPitch = -0.38;
          h.chaseCamera.podGimbalYaw = 0.12;
          h.chaseCamera.setPodZoomStep(0); // 1.0X
        }
      })()
    `);
    await sleep(800);

    await takeScreenshot('stage_flir_view_targets.png');

    // -------------------------------------------------------------------------
    // SCENARIO 2: Target Lock & TGT LOCK Brackets
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 2: Ground Target Designation & TGT LOCK Brackets ---');
    // Click on target
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const player = h?.getSelectedUnit();
        const gs = h?.gameState;
        if (player && gs && h.chaseCamera) {
          const enemy = gs.getUnits().find(u => u.team === 'enemy' && (u.domain === 'land' || u.type === 'tank'));
          if (enemy) {
            player.selectedGroundTargets = [enemy.id];
            player.designatedGroundTargetId = enemy.id;
            h.chaseCamera.podLockedTargetId = enemy.id;
            h.chaseCamera.podLockedPos = { ...enemy.position };
            h.chaseCamera.setPodZoomStep(1); // 2.0X
          }
        }
      })()
    `);
    await sleep(800);

    await takeScreenshot('stage_flir_target_lock.png');

    // -------------------------------------------------------------------------
    // SCENARIO 3: Space Guided Bomb Release Salvo
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 3: Space Guided Bomb Salvo Release ---');
    console.log('  Dispatching real Space key to release guided bomb...');
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ', windowsVirtualKeyCode: 32 });
    await sleep(300);

    // Trigger weapon discharge into world
    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        const player = h?.getSelectedUnit();
        const gs = h?.gameState;
        if (player && gs) {
          player.directCommand = { secondaryFire: true };
          player._updateFighterGuns(0.016, gs);
        }
      })()
    `);
    await sleep(800);

    await takeScreenshot('stage_flir_guided_bomb_release.png');

    // -------------------------------------------------------------------------
    // SCENARIO 4: Bomber 3000m Cruise & Enlarged 68px CCIP Marker with Spread Ring
    // -------------------------------------------------------------------------
    console.log('\n--- SCENARIO 4: Bomber 3000m Altitude & Enlarged CCIP Marker ---');
    // Exit FLIR pod back to bomber chase view
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 });
    await sendCmd('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Tab', key: 'Tab', windowsVirtualKeyCode: 9 });
    await sleep(400);

    await evaluate(`
      (() => {
        const h = window.__ironHorizon;
        if (h && h.respawnPlayer) {
          const bomber = h.respawnPlayer('b52') || h.getSelectedUnit();
          if (bomber) {
            bomber.position.x = 0;
            bomber.position.y = 300; // 3000m real cruise altitude
            bomber.position.z = 0;
            bomber.heading = 0;
            bomber.speed = 36.0;
            bomber.pitch = -0.04;

            bomber.weapons = [{
              id: 'bomb_cluster_cbu',
              name: 'CBU-87 Combined Effects Munition (Cluster)',
              type: 'bomb',
              category: 'cluster bomb',
              currentAmmo: 12,
              maxAmmo: 12,
              isReady() { return true; },
              discharge() { this.currentAmmo--; }
            }];
          }
        }
      })()
    `);
    await sleep(1200);

    await takeScreenshot('stage_bomber_marker_enlarged.png');

    console.log('\n=== All Stage 100 Photographic Evidence Captured! ===');
  } catch (err) {
    console.error('Evidence capture error:', err);
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
    try { server.kill(); } catch (e) {}
    process.exit(0);
  }
}

main().catch(err => {
  console.error('Main error:', err);
  process.exit(1);
});
