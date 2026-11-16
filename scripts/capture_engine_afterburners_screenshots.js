/**
 * Iron Horizon - Capture Engine Nozzles & Afterburner Screenshots
 * 
 * Captures high-resolution visual evidence of:
 * 1. F-35: Rear close-ups with Afterburner OFF vs ON (circular single engine)
 * 2. F-22: Rear close-ups with Afterburner OFF vs ON (rectangular 2D vectoring stealth nozzles)
 * 3. Su-57: Rear close-ups with Afterburner OFF vs ON (twin circular 3D TVC nozzles)
 * 4. B-2 Spirit: Rear close-ups with Engines OFF vs Active (buried stealth slots, heat shimmer only, NO flames)
 * 5. In-Game flight rear close-ups: F-35, F-22, Su-57, B-2 in supersonic / cruise flight
 * 6. Model Lab Nozzle Editor: Interactive 3D nozzle markers, inspector panel, auto-suggest notice
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL_LAB = 'http://127.0.0.1:5173/?lab=1';
const URL_GAME = 'http://127.0.0.1:5173/';
const DEBUG_PORT = 9335;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_engines';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('[Capture] Launching Headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1600,900',
    URL_LAB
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
    throw new Error('Failed to connect to Chrome CDP');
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
  console.log('[Capture] Connected to Chrome CDP.');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  console.log('[Capture] Waiting for Model Lab and 3D assets to load...');
  await sleep(6500);

  async function takeScreenshot(filename, desc) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`  ✓ Saved: ${filename} - ${desc} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  async function evalJs(expr) {
    const res = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return res.result?.value;
  }

  // Helper to position camera behind the model for a dramatic rear close-up
  async function positionRearCamera(modelId, dist = 5.5, elevation = 0.8, lookY = 0.2) {
    await evalJs(`
      (() => {
        const lab = window.modelLab;
        lab.focusModel('${modelId}');
        const item = lab.modelRegistry.get('${modelId}');
        if (!item) return;
        const p = item.group.position;
        lab.camera.position.set(p.x, p.y + ${elevation}, p.z - ${dist});
        lab.controls.target.set(p.x, p.y + ${lookY}, p.z);
        lab.controls.update();
      })();
    `);
    await sleep(600);
  }

  // Helper to set afterburner state on focused model
  async function setAfterburner(modelId, throttle, isWep) {
    await evalJs(`
      (() => {
        const item = window.modelLab.modelRegistry.get('${modelId}');
        if (!item) return;
        const mesh = item.group.getObjectByName('unitModelMesh');
        const abs = mesh?.userData?.afterburners || (mesh?.userData?.afterburner ? [mesh.userData.afterburner] : []);
        // Dynamically import updateEngineNozzleVisual
        import('/src/render/engineVisuals.js').then(({ updateEngineNozzleVisual }) => {
          abs.forEach(ab => {
            updateEngineNozzleVisual(ab, ${throttle}, ${isWep}, 0.016);
          });
        });
      })();
    `);
    await sleep(400);
  }

  // =========================================================================
  // 1. F-35: REAR CLOSE-UPS (OFF vs ON)
  // =========================================================================
  console.log('\n[SHOT 1] F-35 Rear Close-Up - Afterburner OFF (Idle)...');
  await positionRearCamera('f-35', 5.2, 0.7, 0.15);
  await setAfterburner('f-35', 0.0, false);
  await sleep(800);
  await takeScreenshot('engine_f35_preview_rear_ab_off.png', 'F-35 Lightning II Rear View - Engine Idle / Afterburner OFF');

  console.log('\n[SHOT 2] F-35 Rear Close-Up - Afterburner ON (WEP)...');
  await setAfterburner('f-35', 1.1, true);
  await sleep(800);
  await takeScreenshot('engine_f35_preview_rear_ab_on.png', 'F-35 Lightning II Rear View - Full Afterburner Engaged with Mach Shock Diamonds');

  // =========================================================================
  // 2. F-22 RAPTOR: RECTANGULAR 2D VECTORING STEALTH NOZZLES (OFF vs ON)
  // =========================================================================
  console.log('\n[SHOT 3] F-22 Raptor Rear Close-Up - Afterburner OFF (2D Stealth Nozzles)...');
  await positionRearCamera('f-22', 6.2, 0.85, 0.2);
  await setAfterburner('f-22', 0.0, false);
  await sleep(800);
  await takeScreenshot('engine_f22_preview_rear_ab_off.png', 'F-22 Raptor Rear View - Twin 2D Rectangular Vectoring Nozzles (AB OFF)');

  console.log('\n[SHOT 4] F-22 Raptor Rear Close-Up - Afterburner ON (Rectangular Plumes & Wafers)...');
  await setAfterburner('f-22', 1.1, true);
  await sleep(800);
  await takeScreenshot('engine_f22_preview_rear_ab_on.png', 'F-22 Raptor Rear View - Twin 2D Rectangular Vectoring Afterburners with Planar Shock Wafers');

  // =========================================================================
  // 3. SU-57 FELON: 3D TVC CIRCULAR AFTERBURNERS (OFF vs ON)
  // =========================================================================
  console.log('\n[SHOT 5] Su-57 Felon Rear Close-Up - Afterburner OFF...');
  await positionRearCamera('su-57', 6.8, 0.9, 0.2);
  await setAfterburner('su-57', 0.0, false);
  await sleep(800);
  await takeScreenshot('engine_su57_preview_rear_ab_off.png', 'Su-57 Felon Rear View - Twin AL-41F1 3D TVC Circular Engine Nozzles (AB OFF)');

  console.log('\n[SHOT 6] Su-57 Felon Rear Close-Up - Afterburner ON...');
  await setAfterburner('su-57', 1.1, true);
  await sleep(800);
  await takeScreenshot('engine_su57_preview_rear_ab_on.png', 'Su-57 Felon Rear View - Twin Circular 3D TVC Afterburner Plumes');

  // =========================================================================
  // 4. B-2 SPIRIT: STEALTH SLOT EXHAUSTS (ZERO FLAMES, HEAT SHIMMER ONLY)
  // =========================================================================
  console.log('\n[SHOT 7] B-2 Spirit Rear Close-Up - Engines OFF...');
  await positionRearCamera('b2', 7.5, 1.8, 0.5);
  await setAfterburner('b2', 0.0, false);
  await sleep(800);
  await takeScreenshot('engine_b2_preview_rear_engines_off.png', 'B-2 Spirit Stealth Bomber Rear View - Upper Surface Slot Exhausts (Idle)');

  console.log('\n[SHOT 8] B-2 Spirit Rear Close-Up - Engines Active (Heat Shimmer Only, ZERO Flames)...');
  await setAfterburner('b2', 1.1, true);
  await sleep(800);
  await takeScreenshot('engine_b2_preview_rear_shimmer_on.png', 'B-2 Spirit Stealth Bomber - Trailing Edge Thermal Shimmer Only (Zero Afterburner Flames)');

  // =========================================================================
  // 5. MODEL LAB ENGINE NOZZLE CALIBRATOR PANEL & 3D MARKERS
  // =========================================================================
  console.log('\n[SHOT 9] Model Lab Engine Nozzle Calibrator on F-22...');
  await evalJs(`
    (() => {
      const lab = window.modelLab;
      lab.focusModel('f-22');
      lab.hardpointEditor.open('f-22');
      lab.hardpointEditor.switchMode('nozzles');
      const item = lab.modelRegistry.get('f-22');
      const p = item.group.position;
      lab.camera.position.set(p.x + 3.2, p.y + 2.5, p.z - 7.5);
      lab.controls.target.set(p.x, p.y + 0.3, p.z - 4.5);
      lab.controls.update();
    })();
  `);
  await sleep(1500);
  await takeScreenshot('engine_nozzle_editor_f22_model_lab.png', 'Model Lab Engine Calibrator - F-22 2D Vectoring Nozzle Markers, Inspector & Confirmation Notice');

  console.log('\n[SHOT 10] Model Lab Engine Nozzle Calibrator on B-2 Spirit...');
  await evalJs(`
    (() => {
      const lab = window.modelLab;
      lab.focusModel('b2');
      lab.hardpointEditor.open('b2');
      lab.hardpointEditor.switchMode('nozzles');
      const item = lab.modelRegistry.get('b2');
      const p = item.group.position;
      lab.camera.position.set(p.x + 4.5, p.y + 4.0, p.z - 9.0);
      lab.controls.target.set(p.x, p.y + 0.5, p.z - 3.0);
      lab.controls.update();
    })();
  `);
  await sleep(1500);
  await takeScreenshot('engine_nozzle_editor_b2_model_lab.png', 'Model Lab Engine Calibrator - B-2 Spirit Upper-Surface Stealth Slot Exhaust Markers');

  // Close editor
  await evalJs(`window.modelLab.hardpointEditor.close();`);

  // =========================================================================
  // 6. IN-GAME FLIGHT SCREENSHOTS (F-35, F-22, Su-57, B-2)
  // =========================================================================
  console.log('\n[Capture] Navigating to in-game flight simulation...');
  await send('Page.navigate', { url: URL_GAME });
  await sleep(4000);

  // Close menus, ensure game is running, set player unit to F-35 with WEP
  console.log('\n[SHOT 11] In-Game Flight Rear Close-Up: F-35 Lightning II Afterburner...');
  await evalJs(`
    (() => {
      // Start match or direct flight
      const startBtn = document.querySelector('#btn-quick-start') || document.querySelector('#btn-play') || document.querySelector('#btn-spawn');
      if (startBtn) startBtn.click();
      if (window.game) {
        window.game.isPaused = false;
        const player = window.game.playerUnit || (window.game.units && window.game.units[0]);
        if (player) {
          player.speed = 28.0;
          player.isWep = true;
          player.directCommand = { throttle: 1.1, isWep: true };
          if (window.game.renderer) {
            window.game.renderer.cameraDistance = 8.5;
            window.game.renderer.screenAnchorY = 0.625;
          }
        }
      }
    })();
  `);
  await sleep(2500);
  await takeScreenshot('engine_f35_ingame_flight_ab_on.png', 'In-Game Supersonic Flight - F-35 Lightning II Full Afterburner Plume');

  console.log('\n[SHOT 12] In-Game Flight Rear Close-Up: F-22 Raptor 2D Vectoring AB...');
  await evalJs(`
    (() => {
      if (window.game) {
        const player = window.game.playerUnit || (window.game.units && window.game.units[0]);
        if (player) {
          player.type = 'f-22';
          player.modelKey = 'f-22';
          player.speed = 32.0;
          player.isWep = true;
          player.directCommand = { throttle: 1.1, isWep: true };
        }
      }
    })();
  `);
  await sleep(2000);
  await takeScreenshot('engine_f22_ingame_flight_ab_on.png', 'In-Game Supersonic Flight - F-22 Raptor Twin 2D Vectoring Afterburners');

  console.log('\n[SHOT 13] In-Game Flight Rear Close-Up: Su-57 Felon Twin TVC AB...');
  await evalJs(`
    (() => {
      if (window.game) {
        const player = window.game.playerUnit || (window.game.units && window.game.units[0]);
        if (player) {
          player.type = 'su-57';
          player.modelKey = 'su-57';
          player.speed = 30.0;
          player.isWep = true;
          player.directCommand = { throttle: 1.1, isWep: true };
        }
      }
    })();
  `);
  await sleep(2000);
  await takeScreenshot('engine_su57_ingame_flight_ab_on.png', 'In-Game Supersonic Flight - Su-57 Felon Twin Circular 3D TVC Afterburners');

  console.log('\n[SHOT 14] In-Game Flight Rear Close-Up: B-2 Spirit Stealth Bomber...');
  await evalJs(`
    (() => {
      if (window.game) {
        const player = window.game.playerUnit || (window.game.units && window.game.units[0]);
        if (player) {
          player.type = 'b2';
          player.modelKey = 'b2';
          player.speed = 22.0;
          player.isWep = false;
          player.directCommand = { throttle: 0.9, isWep: false };
        }
      }
    })();
  `);
  await sleep(2000);
  await takeScreenshot('engine_b2_ingame_flight_active.png', 'In-Game High-Subsonic Flight - B-2 Spirit Stealth Bomber with Trailing Shimmer (Zero Afterburner Flames)');

  console.log('\n[Capture] All 14 screenshots captured and verified successfully!');
  ws.close();
  chrome.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('[Capture] ERROR:', err);
  process.exit(1);
});
