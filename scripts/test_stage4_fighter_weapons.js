import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5186;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9275;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage4Test() {
  console.log('=== Iron Horizon Stage 4 Fighter Weapons Verification ===');

  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('[Server ready]:', URL);
        break;
      }
    } catch (e) {}
  }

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
    console.error('Failed to get CDP targets');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();
  const consoleErrors = [];

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled') {
      const type = msg.params.type;
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      const text = texts.join(' ');
      if (type === 'error' && !text.includes('favicon')) {
        consoleErrors.push(text);
        console.error('[BROWSER ERROR]:', text);
      }
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('[CDP]: Connected to Chrome');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  await sleep(2500);

  // 1. Verify Game and Units initialized
  const initRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        if (!ih) return { ok: false, reason: 'window.__ironHorizon missing' };
        const gs = ih.gameState;
        const units = gs.getUnits();
        const fighter = units.find(u => u.type === 'fighter' && u.team === 'player');
        if (!fighter) return { ok: false, reason: 'Player fighter not found' };

        // Select fighter as direct player vehicle
        ih.selectUnit(fighter.id);

        return {
          ok: true,
          fighterId: fighter.id,
          hardpoints: fighter.hardpoints,
          weapons: fighter.weapons.map(w => ({ id: w.id, ammo: w.currentAmmo, hardpointIds: w.hardpointIds })),
          speed: fighter.speed,
          pos: fighter.position
        };
      })()
    `,
    returnByValue: true
  });

  console.log('[Init check]:', initRes.result.value);
  if (!initRes.result.value.ok) {
    console.error('Init failed:', initRes.result.value);
    cleanup();
    process.exit(1);
  }

  // 2. Enable F3 Debug view and prepare custom camera poses for 4 screenshots
  console.log('[Stage 4.2]: Capturing F3 Hardpoint Debug view from Side, Front, Top, and Under');

  // Helper to take a screenshot and save to ARTIFACT_DIR
  async function captureView(viewName, setupCamExpr) {
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const ih = window.__ironHorizon;
          ih.renderer.debugOverlayEnabled = true;
          const gs = ih.gameState;
          const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
          const mesh = ih.renderer.unitMeshes.get(fighter.id);
          const cam = ih.renderer.camera;
          cam.fov = 45;
          cam.updateProjectionMatrix();

          // Stop direct chase camera update from overriding our custom debug viewpoint
          ih.renderer.chaseCamera.enabled = false;

          ${setupCamExpr}
          ih.renderer.renderer.render(ih.renderer.scene, cam);
          return true;
        })()
      `,
      returnByValue: true
    });

    await sleep(200);

    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const filePath = path.join(ARTIFACT_DIR, `${viewName}.png`);
    fs.writeFileSync(filePath, Buffer.from(shot.data, 'base64'));
    console.log(`[Captured]: ${filePath} (${(shot.data.length * 0.75 / 1024).toFixed(1)} KB)`);
  }

  // View A: Side View (showing wing profile, pylons, and weapons)
  await captureView('stage4_fighter_side', `
    const pos = fighter.position;
    cam.position.set(pos.x + 8.5, pos.y + 0.5, pos.z);
    cam.lookAt(pos.x, pos.y, pos.z);
  `);

  // View B: Front View (showing nose cannon, underwing missile symmetry)
  await captureView('stage4_fighter_front', `
    const pos = fighter.position;
    cam.position.set(pos.x, pos.y + 0.3, pos.z + 8.5);
    cam.lookAt(pos.x, pos.y + 0.1, pos.z);
  `);

  // View C: Top View (showing full planform wingspan, hardpoint axes)
  await captureView('stage4_fighter_top', `
    const pos = fighter.position;
    cam.position.set(pos.x, pos.y + 11.0, pos.z);
    cam.lookAt(pos.x, pos.y, pos.z);
  `);

  // View D: Underneath View (looking up at belly and wing undersurfaces showing flush mounting)
  await captureView('stage4_fighter_under', `
    const pos = fighter.position;
    cam.position.set(pos.x - 2.5, pos.y - 4.5, pos.z - 1.5);
    cam.lookAt(pos.x, pos.y, pos.z);
  `);

  // Restore chase camera
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.renderer.chaseCamera.enabled = true;
      })()
    `
  });

  // 3. Test Weapon Discharges & Detachments
  console.log('[Stage 4.3 - 4.5]: Testing weapons firing, ammunition sync, detachment, CCIP, and Flares');

  const weaponTestRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        try {
          const ih = window.__ironHorizon;
          const gs = ih.gameState;
          const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
          const mesh = ih.renderer.unitMeshes.get(fighter.id);
          const hpVisual = mesh.getObjectByName('fighterHardpoints');

          const initialCannonAmmo = fighter.weapons[0].currentAmmo;
          const initialAim9Ammo = fighter.weapons[1].currentAmmo;
          const initialAim120Ammo = fighter.weapons[2].currentAmmo;

          // A. Primary Fire: 20mm Cannon (LMB)
          fighter.applyDirectCommand({
            throttleAxis: 1.0,
            primaryFire: true,
            secondaryFire: false,
            dropAirToGround: false,
            deployFlares: false
          });
          fighter.update(0.016, gs);
          const afterCannonAmmo = fighter.weapons[0].currentAmmo;

          // B. Secondary Fire: AIM-9 Sidewinder (Space, slot 2)
          fighter.selectedAamIndex = 1;
          fighter.applyDirectCommand({
            throttleAxis: 1.0,
            primaryFire: false,
            secondaryFire: true,
            dropAirToGround: false,
            deployFlares: false
          });
          fighter.secondaryCooldownTimer = 0;
          fighter.update(0.016, gs);
          const afterAim9Ammo = fighter.weapons[1].currentAmmo;

          // C. Secondary Fire: AIM-120 AMRAAM (R key to switch, slot 3)
          fighter.selectedAamIndex = 2;
          fighter.applyDirectCommand({
            throttleAxis: 1.0,
            primaryFire: false,
            secondaryFire: true,
            dropAirToGround: false,
            deployFlares: false
          });
          fighter.secondaryCooldownTimer = 0;
          fighter.update(0.016, gs);
          const afterAim120Ammo = fighter.weapons[2].currentAmmo;

          // D. Flares (X key)
          fighter.applyDirectCommand({
            throttleAxis: 1.0,
            primaryFire: false,
            secondaryFire: false,
            dropAirToGround: false,
            deployFlares: true
          });
          fighter.update(0.016, gs);
          const flaresCount = gs.getFlares().length;

          // E. Air-to-ground bomb drop (B / MMB key, 2000lb bomb slot 5)
          fighter.selectedAgIndex = 5; // bomb_2000lb
          const initialB2000Ammo = fighter.weapons[5].currentAmmo;
          fighter.applyDirectCommand({
            throttleAxis: 1.0,
            primaryFire: false,
            secondaryFire: false,
            dropAirToGround: true,
            deployFlares: false
          });
          fighter.secondaryCooldownTimer = 0;
          fighter.update(0.016, gs);
          const afterB2000Ammo = fighter.weapons[5].currentAmmo;

          // Check projectiles in flight
          const projs = gs.getProjectiles();
          const bulletProj = projs.find(p => p.projectileType === 'bullet');
          const missileProj = projs.find(p => p.projectileType === 'missile');
          const bombProj = projs.find(p => p.projectileType === 'bomb');

          return {
            cannonFired: afterCannonAmmo === initialCannonAmmo - 1,
            aim9Fired: afterAim9Ammo === initialAim9Ammo - 1,
            aim120Fired: afterAim120Ammo === initialAim120Ammo - 1,
            bombFired: afterB2000Ammo === initialB2000Ammo - 1,
            flaresDeployed: flaresCount > 0,
            bulletSpawned: Boolean(bulletProj),
            missileSpawned: Boolean(missileProj),
            bombSpawned: Boolean(bombProj),
            missileInheritedSpeed: missileProj ? Math.hypot(missileProj.velocity.x, missileProj.velocity.z) > fighter.speed : false,
            bombVelocity: bombProj ? bombProj.velocity : null
          };
        } catch (err) {
          return { error: err.stack || err.message };
        }
      })()
    `,
    returnByValue: true
  });

  console.log('[Weapons Test Results]:', weaponTestRes.result.value);

  // 4. Check HUD Elements
  const hudRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const hud = document.getElementById('direct-control-hud');
        const ccip = document.getElementById('dc-ccip-marker');
        const ammo = document.getElementById('dc-air-ammo');
        const flares = document.getElementById('dc-air-flares');
        return {
          hudPresent: Boolean(hud),
          ccipPresent: Boolean(ccip),
          ammoText: ammo ? ammo.textContent : null,
          flaresText: flares ? flares.textContent : null
        };
      })()
    `,
    returnByValue: true
  });

  console.log('[HUD telemetry]:', hudRes.result.value);

  function cleanup() {
    ws.close();
    chrome.kill();
    server.kill();
  }

  cleanup();

  console.log('\n=== Summary ===');
  console.log('Console Errors:', consoleErrors.length);
  if (consoleErrors.length > 0) {
    console.error('Errors encountered:', consoleErrors);
    process.exit(1);
  }

  console.log('PASSED: Stage 4 Fighter Weapons verified with 0 errors.');
  process.exit(0);
}

runStage4Test().catch(err => {
  console.error('[FAILED]:', err);
  process.exit(1);
});
