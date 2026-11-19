/**
 * Iron Horizon - High-Resolution Screenshot Capture for Weapons and Engine Nozzles
 * 
 * Captures:
 * 1. F-15: Preview Side, Top, Rear | In-Game Side, Top, Rear
 * 2. F/A-18: Preview Side, Top, Rear | In-Game Side, Top, Rear
 * 3. F-22: Preview Side, Top, Rear | In-Game Side, Top, Rear
 * 4. F-35: Preview Side, Top, Rear | In-Game Side, Top, Rear
 * 5. Hardpoint & Nozzle Editor in Model Lab with Ghost Weapon & Raycast Snap
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL_BASE = 'http://127.0.0.1:5173/';
const DEBUG_PORT = 9520;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_wpn_proofs';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('[Proofs] Launching Headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1920,1080',
    URL_BASE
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
  console.log('[Proofs] Connected to Chrome CDP.');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');

  console.log('[Proofs] Waiting for app to initialize...');
  await sleep(4000);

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

  // ---------------------------------------------------------------------------
  // PART 1: 3D VEHICLE PREVIEW SCREENSHOTS (F-15, F-18, F-22, F-35)
  // ---------------------------------------------------------------------------
  console.log('\n--- PART 1: VEHICLE PREVIEW (Side, Top, Rear) ---');

  // Navigate to vehicle select in menu
  await evalJs(`
    (() => {
      const app = window.gameApp;
      if (app && app.menuManager) {
        app.menuManager.showVehicleSelect();
      }
    })();
  `);
  await sleep(1500);

  const previewVehicles = [
    { id: 'f-15', name: 'F-15 Eagle' },
    { id: 'f-18', name: 'F/A-18 Hornet' },
    { id: 'f-22', name: 'F-22 Raptor' },
    { id: 'f-35', name: 'F-35 Lightning II' }
  ];

  for (const v of previewVehicles) {
    console.log(`\nCapturing Preview for ${v.name} (${v.id})...`);
    // Select vehicle in preview
    await evalJs(`
      (() => {
        const app = window.gameApp;
        app.menuManager.chosenVehicle = '${v.id}';
        app.menuManager.vehiclePreview.setVehicle('${v.id}', 'usa');
        app.menuManager.vehiclePreview.autoRotate = false;
      })();
    `);
    await sleep(2000);

    // 1. SIDE VIEW: Azimuth = Math.PI * 0.5 (90 deg), Pitch = 0.05
    await evalJs(`
      (() => {
        const vp = window.gameApp.menuManager.vehiclePreview;
        vp.targetAzimuth = Math.PI * 0.5;
        vp.orbitAzimuth = Math.PI * 0.5;
        vp.targetPitch = 0.08;
        vp.orbitPitch = 0.08;
        vp.update();
        vp.render();
      })();
    `);
    await sleep(500);
    await takeScreenshot(`weapon_preview_${v.id}_side.png`, `${v.name} Preview Side View`);

    // 2. TOP VIEW: Azimuth = 0, Pitch = Math.PI * 0.48 (almost straight down)
    await evalJs(`
      (() => {
        const vp = window.gameApp.menuManager.vehiclePreview;
        vp.targetAzimuth = 0;
        vp.orbitAzimuth = 0;
        vp.targetPitch = Math.PI * 0.46;
        vp.orbitPitch = Math.PI * 0.46;
        vp.update();
        vp.render();
      })();
    `);
    await sleep(500);
    await takeScreenshot(`weapon_preview_${v.id}_top.png`, `${v.name} Preview Top View`);

    // 3. REAR VIEW (Engine Nozzles & Tail): Azimuth = Math.PI, Pitch = 0.12
    await evalJs(`
      (() => {
        const vp = window.gameApp.menuManager.vehiclePreview;
        vp.targetAzimuth = Math.PI;
        vp.orbitAzimuth = Math.PI;
        vp.targetPitch = 0.12;
        vp.orbitPitch = 0.12;
        vp.update();
        vp.render();
      })();
    `);
    await sleep(500);
    await takeScreenshot(`weapon_preview_${v.id}_rear.png`, `${v.name} Preview Rear View`);
  }

  // ---------------------------------------------------------------------------
  // PART 2: IN-GAME ACTIVE FLIGHT SCREENSHOTS (F-15, F-18, F-22, F-35)
  // ---------------------------------------------------------------------------
  console.log('\n--- PART 2: IN-GAME ACTIVE FLIGHT (Side, Top, Rear) ---');

  for (const v of previewVehicles) {
    console.log(`\nLaunching In-Game Match with ${v.name} (${v.id})...`);
    await evalJs(`
      (() => {
        const app = window.gameApp;
        app.menuManager.chosenVehicle = '${v.id}';
        app.menuManager.playerFaction = 'usa';
        app.menuManager.startGame({
          mode: 'offline',
          vehicle: '${v.id}',
          faction: 'usa',
          map: 'desert_outpost'
        });
      })();
    `);
    await sleep(3500);

    // Find the player unit in game
    await evalJs(`
      (() => {
        const app = window.gameApp;
        const playerUnit = app.gameState.getUnits().find(u => u.isPlayerControlled || u.team === 'player');
        if (playerUnit) {
          playerUnit.speed = 35;
          playerUnit.throttle = 1.0;
          playerUnit.pitch = 0;
          playerUnit.roll = 0;
        }
      })();
    `);
    await sleep(500);

    // 1. IN-GAME REAR VIEW: Chase camera looking forward along +Z at nozzles & weapons
    await evalJs(`
      (() => {
        const app = window.gameApp;
        const cam = app.renderer.camera;
        const player = app.gameState.getUnits().find(u => u.team === 'player');
        if (player) {
          cam.position.set(player.position.x, player.position.y + 1.2, player.position.z - 12);
          cam.lookAt(player.position.x, player.position.y + 0.5, player.position.z + 15);
        }
      })();
    `);
    await sleep(600);
    await takeScreenshot(`weapon_ingame_${v.id}_rear.png`, `${v.name} In-Game Flight Rear View`);

    // 2. IN-GAME TOP VIEW: Looking directly down at wings & pylons
    await evalJs(`
      (() => {
        const app = window.gameApp;
        const cam = app.renderer.camera;
        const player = app.gameState.getUnits().find(u => u.team === 'player');
        if (player) {
          cam.position.set(player.position.x, player.position.y + 22, player.position.z);
          cam.lookAt(player.position.x, player.position.y, player.position.z);
        }
      })();
    `);
    await sleep(600);
    await takeScreenshot(`weapon_ingame_${v.id}_top.png`, `${v.name} In-Game Flight Top View`);

    // 3. IN-GAME SIDE VIEW: Looking at aircraft profile and underwing weapon attachment
    await evalJs(`
      (() => {
        const app = window.gameApp;
        const cam = app.renderer.camera;
        const player = app.gameState.getUnits().find(u => u.team === 'player');
        if (player) {
          cam.position.set(player.position.x + 16, player.position.y + 0.8, player.position.z);
          cam.lookAt(player.position.x, player.position.y, player.position.z);
        }
      })();
    `);
    await sleep(600);
    await takeScreenshot(`weapon_ingame_${v.id}_side.png`, `${v.name} In-Game Flight Side View`);
  }

  // ---------------------------------------------------------------------------
  // PART 3: MODEL LAB HARDPOINT & ENGINE EDITOR WITH GHOST WEAPON & RAYCAST SNAP
  // ---------------------------------------------------------------------------
  console.log('\n--- PART 3: MODEL LAB HARDPOINT & ENGINE EDITOR ---');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/?lab=1' });
  await sleep(6500);

  // Open Hardpoint Editor for F-15 with ghost weapon AIM-9
  await evalJs(`
    (() => {
      const lab = window.modelLab;
      lab.focusModel('f-15');
      lab.hardpointEditor.open('f-15');
      lab.hardpointEditor.selectedHpId = 'hp_wing_l_out';
      lab.hardpointEditor.ghostWeaponType = 'aim9';
      lab.hardpointEditor.rebuildMarkers();
      lab.hardpointEditor.updateInspectorUI();

      // Camera view focusing on left wing station with ghost AIM-9
      const item = lab.modelRegistry.get('f-15');
      const p = item.group.position;
      lab.camera.position.set(p.x - 7.5, p.y + 1.2, p.z - 3.5);
      lab.controls.target.set(p.x - 5.65, p.y - 0.2, p.z - 1.8);
      lab.controls.update();
    })();
  `);
  await sleep(1500);
  await takeScreenshot('model_lab_hardpoint_editor_ghost_weapon.png', 'Model Lab Hardpoint Editor with Ghost AIM-9 & Raycast Snap');

  // Open Nozzle Mode in Editor for F-22 2D vectoring nozzles
  await evalJs(`
    (() => {
      const lab = window.modelLab;
      lab.focusModel('f-22');
      lab.hardpointEditor.open('f-22');
      lab.hardpointEditor.switchMode('nozzles');
      lab.hardpointEditor.selectedNozzleId = 'nozzle_l';
      lab.hardpointEditor.rebuildMarkers();
      lab.hardpointEditor.updateNozzlesUI();

      const item = lab.modelRegistry.get('f-22');
      const p = item.group.position;
      lab.camera.position.set(p.x, p.y + 1.5, p.z - 12);
      lab.controls.target.set(p.x, p.y + 0.1, p.z - 8.85);
      lab.controls.update();
    })();
  `);
  await sleep(1500);
  await takeScreenshot('model_lab_nozzle_editor_f22_2d_vectoring.png', 'Model Lab Engine Nozzle Editor F-22 2D Vectoring Nozzles');

  console.log('\n[Proofs] All screenshots captured successfully.');
  ws.close();
  chrome.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('[Proofs] Error:', err);
  process.exit(1);
});
