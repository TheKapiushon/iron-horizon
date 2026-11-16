/**
 * Iron Horizon - Capture Hardpoint Evidence Screenshots
 * 
 * Uses Chrome DevTools Protocol to capture high-resolution visual evidence of:
 * - Full vs Partial loadouts on primary combat aircraft (F-16, F-22, B-52, F-5)
 * - Empty external pylon mounting rails (retains bracket, zero missiles)
 * - Internal weapon bays (concealed inside fuselage vs doors open)
 * - Hardpoint Editor 3D interactive markers and calibration UI in Model Lab
 * - Deck VLS missile cells on warships and launcher tubes on SAM systems
 */

import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/?lab=1';
const DEBUG_PORT = 9333;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_hp';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function run() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('[Capture] Launching Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1600,900',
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

  // 1. Model Lab Overview with Hardpoint Editor active on F-16
  console.log('\n[SHOT 1] Hardpoint Editor 3D Interactive Markers on F-16...');
  await evalJs(`
    window.modelLab.focusModel('f-16');
    window.modelLab.hardpointEditor.open('f-16');
  `);
  await sleep(1500);
  await takeScreenshot('hp_editor_model_lab_overview.png', 'Model Lab Hardpoint Editor with 3D markers and side panel');

  // 2. F-16: Full Loadout
  console.log('\n[SHOT 2] F-16 Full Loadout (AIM-9s, AIM-120s, Centerline Bomb)...');
  await evalJs(`
    window.modelLab.hardpointEditor.close();
    const item = window.modelLab.modelRegistry.get('f-16');
    const inner = item.group.getObjectByName('innerModelTransform');
    const oldHp = inner.getObjectByName('fighterHardpoints');
    if (oldHp) inner.remove(oldHp);
    const newHp = window.modelLab.hardpointEditor.createVisualFor('f-16', 'full', false);
    // Alternatively call editor loadout toggle
    window.modelLab.hardpointEditor.open('f-16');
    document.querySelector('#btn-loadout-full').click();
  `);
  await sleep(1200);
  await takeScreenshot('hp_f16_full_loadout.png', 'F-16 Full Loadout with all external pylon stations mounted');

  // 3. F-16: Partial Loadout
  console.log('\n[SHOT 3] F-16 Partial Loadout (Wingtip AIM-9s only, clean inboard/belly pylons)...');
  await evalJs(`
    document.querySelector('#btn-loadout-partial').click();
  `);
  await sleep(1200);
  await takeScreenshot('hp_f16_partial_loadout.png', 'F-16 Partial Loadout (Wingtips only, empty inboard/belly pylons)');

  // 4. F-22: Full Loadout
  console.log('\n[SHOT 4] F-22 Full Loadout (Internal bays + External ferry pylons)...');
  await evalJs(`
    window.modelLab.focusModel('f-22');
    window.modelLab.hardpointEditor.open('f-22');
    document.querySelector('#btn-loadout-full').click();
  `);
  await sleep(1500);
  await takeScreenshot('hp_f22_full_loadout.png', 'F-22 Full Loadout including external ferry pylons');

  // 5. F-22: Partial / Stealth Clean Wings Loadout
  console.log('\n[SHOT 5] F-22 Stealth Loadout (Clean wings, empty external pylons)...');
  await evalJs(`
    document.querySelector('#btn-loadout-partial').click();
  `);
  await sleep(1200);
  await takeScreenshot('hp_f22_partial_loadout.png', 'F-22 Stealth Loadout (Clean wings, zero external weapons)');

  // 6. B-52: Strategic Bomber Internal Bay Doors CLOSED vs OPEN
  console.log('\n[SHOT 6] B-52 Strategic Bomber Internal Bay Doors OPEN (Weapons Revealed)...');
  await evalJs(`
    window.modelLab.focusModel('b-52');
    window.modelLab.hardpointEditor.open('b-52');
    document.querySelector('#btn-loadout-full').click();
    document.querySelector('#btn-toggle-bay-doors').click(); // OPEN DOORS
  `);
  await sleep(1500);
  await takeScreenshot('hp_internal_bay_doors_open.png', 'B-52 Internal Bomb Bay Doors OPEN with heavy bombs revealed');

  // 7. B-52: Partial Loadout (Forward Bay only, Aft & External Empty)
  console.log('\n[SHOT 7] B-52 Strategic Bomber Partial Loadout...');
  await evalJs(`
    document.querySelector('#btn-loadout-partial').click();
  `);
  await sleep(1200);
  await takeScreenshot('hp_b52_partial_loadout.png', 'B-52 Partial Loadout (Forward bay only, aft bay & wings empty)');

  // 8. Ships: Deck VLS Missile Cells & Naval Turret
  console.log('\n[SHOT 8] Warship Deck VLS Cells & Naval Gun Turret...');
  await evalJs(`
    window.modelLab.focusModel('kirov-class_cruiser');
    window.modelLab.hardpointEditor.open('kirov-class_cruiser');
  `);
  await sleep(1600);
  await takeScreenshot('hp_vls_ship_deck.png', 'Kirov Cruiser with Deck VLS missile cells and gun turret hardpoints');

  // 9. SAM Systems: Canister Tubes & Launcher Stations
  console.log('\n[SHOT 9] SAM Launcher Canister Tubes...');
  await evalJs(`
    window.modelLab.focusModel('patriot');
    window.modelLab.hardpointEditor.open('patriot');
  `);
  await sleep(1500);
  await takeScreenshot('hp_sam_launcher_tubes.png', 'Patriot SAM System with 4 angled launcher canister tube stations');

  // 10. Close Editor and Show Clean Battlefield View
  console.log('\n[SHOT 10] Hardpoint Editor Close & Clean Overview...');
  await evalJs(`
    window.modelLab.hardpointEditor.close();
    window.modelLab.focusCategory('fighter');
  `);
  await sleep(1200);
  await takeScreenshot('hp_fighters_fleet_calibrated.png', 'Fleet of calibrated fighter hardpoints on 10m precision grid');

  console.log('\n[Capture] All 10 screenshots captured successfully!');
  ws.close();
  chrome.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('[Capture] ERROR:', err);
  process.exit(1);
});
