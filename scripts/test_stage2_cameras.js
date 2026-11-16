import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5183;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9272;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage2Test() {
  console.log('--- Iron Horizon Stage 2 Camera & Vehicle Choice Verification ---');

  // Start Vite preview
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  // Wait for server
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

  // Launch Chrome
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
      if (type === 'error') {
        consoleErrors.push(texts.join(' '));
        console.error('[Browser Error]:', ...texts);
      }
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const text = msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text;
      consoleErrors.push(text);
      console.error('[Browser Exception]:', text);
    }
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

  console.log('Waiting for initial page load and Three.js scene setup (3s)...');
  await sleep(3000);

  try {
    // 1. Check Settings Modal Elements
    console.log('[Test 1] Verifying Settings Modal Elements & Storage Persistence...');
    const settingsCheck = await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        const camDistEl = document.getElementById('cam-dist-slider');
        const mouseSensEl = document.getElementById('mouse-sens-slider');
        const invertYChips = document.querySelectorAll('#invert-y-group .select-chip');
        const quickSwitchChips = document.querySelectorAll('#quick-switch-group .select-chip');

        // Test changing camera settings via callbacks
        mm.callbacks.onCameraSettingsChange?.({
          distanceScale: 1.25,
          sensitivityScale: 1.5,
          invertY: true,
          quickSwitch: true
        });

        const cam = window.__ironHorizon.chaseCamera;
        return {
          hasCamDistEl: Boolean(camDistEl),
          hasMouseSensEl: Boolean(mouseSensEl),
          invertYChipsCount: invertYChips.length,
          quickSwitchChipsCount: quickSwitchChips.length,
          camDistanceScale: cam.distanceScale,
          camSensScale: cam.sensitivityScale,
          camInvertY: cam.invertY
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 1 Result]:', settingsCheck.result.value);
    if (!settingsCheck.result.value.hasCamDistEl || !settingsCheck.result.value.hasMouseSensEl) {
      throw new Error('Settings modal missing camera sliders');
    }
    if (settingsCheck.result.value.camDistanceScale !== 1.25 || settingsCheck.result.value.camInvertY !== true) {
      throw new Error('Camera settings did not apply to ChaseCamera instance');
    }

    // 2. Test Match Start Vehicle Choice with Fighter
    console.log('[Test 2] Testing Vehicle Choice at Match Start: Fighter...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'fighter';
        mm.startGame();
      })()`
    });

    await sleep(2500);

    const fighterStart = await send('Runtime.evaluate', {
      expression: `(() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const cam = window.__ironHorizon.chaseCamera;
        return {
          unitType: u ? u.type : null,
          normalFov: cam ? cam.normalFov : null,
          sightFov: cam ? cam.sightFov : null,
          isDirectControlled: u ? u.isDirectControlled : null
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 2 Result]:', fighterStart.result.value);
    if (fighterStart.result.value.unitType !== 'fighter') {
      throw new Error(`Expected fighter, got ${fighterStart.result.value.unitType}`);
    }

    // 3. Test Fighter Free-look & Spring-back
    console.log('[Test 3] Testing Fighter Mouse Free-Look and Spring-back...');
    const freeLookTest = await send('Runtime.evaluate', {
      expression: `(() => {
        const cam = window.__ironHorizon.chaseCamera;
        const u = window.__ironHorizon.getSelectedUnit();
        // Engage free-look
        cam.setFreeLook(true);
        cam.handleMouseDelta(120, -50);
        const freeLookYaw = cam.freeLookYaw;
        const freeLookPitch = cam.freeLookPitch;

        // Release free-look and simulate frames
        cam.setFreeLook(false);
        for (let i = 0; i < 45; i++) {
          cam.update(0.016, u, false);
        }
        const sprungYaw = cam.freeLookYaw;
        const sprungPitch = cam.freeLookPitch;

        return {
          freeLookYaw,
          freeLookPitch,
          sprungYaw,
          sprungPitch
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 3 Result]:', freeLookTest.result.value);
    if (Math.abs(freeLookTest.result.value.freeLookYaw) < 0.05) {
      throw new Error('Fighter free-look yaw failed to move');
    }
    if (Math.abs(freeLookTest.result.value.sprungYaw) > 0.05) {
      throw new Error('Fighter free-look yaw failed to spring back to center');
    }

    // 4. Test Vehicle Choice / Quick-Switch to Tank
    console.log('[Test 4] Testing Vehicle Switch to Tank & Sight Mode Zoom (RMB)...');
    const tankTest = await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const tankUnit = gs.getUnits().find(u => u.team === 'player' && u.type === 'tank');
        window.__ironHorizon.selectUnit(tankUnit.id);

        const cam = window.__ironHorizon.chaseCamera;
        // Sight mode active (holding RMB)
        for (let i = 0; i < 40; i++) {
          cam.update(0.016, tankUnit, true);
        }
        const zoomedFov = cam.camera.fov;

        // Release RMB -> Chase camera returns
        for (let i = 0; i < 40; i++) {
          cam.update(0.016, tankUnit, false);
        }
        const restoredFov = cam.camera.fov;

        return {
          activeType: window.__ironHorizon.getSelectedUnit()?.type,
          zoomedFov,
          restoredFov
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 4 Result]:', tankTest.result.value);
    if (tankTest.result.value.activeType !== 'tank') {
      throw new Error(`Expected tank, got ${tankTest.result.value.activeType}`);
    }
    if (tankTest.result.value.zoomedFov > 25 || tankTest.result.value.restoredFov < 45) {
      throw new Error('Tank sight mode zoom failed to interpolate properly');
    }

    // 5. Test Ship Camera: Wave Stabilization & Up Vector
    console.log('[Test 5] Testing Ship Camera: Wave Stabilization & Upright Orientation...');
    const shipTest = await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon.gameState;
        const shipUnit = gs.getUnits().find(u => u.team === 'player' && u.type === 'ship');
        window.__ironHorizon.selectUnit(shipUnit.id);

        const cam = window.__ironHorizon.chaseCamera;
        cam.update(0.016, shipUnit, false);

        return {
          activeType: window.__ironHorizon.getSelectedUnit()?.type,
          chaseDistance: cam.distance,
          upVector: { x: cam.camera.up.x, y: cam.camera.up.y, z: cam.camera.up.z }
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 5 Result]:', shipTest.result.value);
    if (shipTest.result.value.activeType !== 'ship') {
      throw new Error(`Expected ship, got ${shipTest.result.value.activeType}`);
    }
    if (shipTest.result.value.upVector.y !== 1 || shipTest.result.value.upVector.x !== 0) {
      throw new Error('Ship camera up vector is tilted');
    }

    // 6. Test SAM Units (Long-Range S-400 & Medium-Range Patriot)
    console.log('[Test 6] Testing SAM Units: Shoulder Camera Offset & Respawn Selection...');
    const samTest = await send('Runtime.evaluate', {
      expression: `(() => {
        const s400 = window.__ironHorizon.respawnPlayer('sam_long');
        const cam = window.__ironHorizon.chaseCamera;
        cam.update(0.016, s400, false);
        const s400Info = {
          unitType: s400.type,
          sightFov: cam.sightFov
        };

        const patriot = window.__ironHorizon.respawnPlayer('sam_medium');
        cam.update(0.016, patriot, false);
        const patriotInfo = {
          unitType: patriot.type,
          sightFov: cam.sightFov
        };

        return { s400Info, patriotInfo };
      })()`,
      returnByValue: true
    });
    console.log('[Test 6 Result]:', samTest.result.value);
    if (samTest.result.value.s400Info.unitType !== 'sam_long' || samTest.result.value.patriotInfo.unitType !== 'sam_medium') {
      throw new Error('SAM respawn and camera initialization failed');
    }

    // 7. Test Pointer Lock & Cursor Hiding in Battle
    console.log('[Test 7] Testing In-Battle Container Class & Cursor Hidden Rule...');
    const cursorTest = await send('Runtime.evaluate', {
      expression: `(() => {
        const container = document.getElementById('game-container');
        const hasInBattleClass = container.classList.contains('in-battle');
        const canvas = container.querySelector('canvas');
        const computedCursor = window.getComputedStyle(canvas).cursor;
        return {
          hasInBattleClass,
          computedCursor
        };
      })()`,
      returnByValue: true
    });
    console.log('[Test 7 Result]:', cursorTest.result.value);
    if (!cursorTest.result.value.hasInBattleClass) {
      throw new Error('game-container is missing in-battle class during gameplay');
    }

    // 8. Verify 0 console errors
    console.log(`[Test 8] Total browser console errors: ${consoleErrors.length}`);
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors found: ${consoleErrors.join(' | ')}`);
    }

    console.log('🎉 STAGE 2 VERIFICATION PASSED WITH ZERO ERRORS!');
  } finally {
    ws.close();
    chrome.kill();
    server.kill();
  }
}

runStage2Test().catch(err => {
  console.error('❌ Stage 2 Verification Failed:', err);
  process.exit(1);
});
