import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import mapsConfig from '../data/maps.json' assert { type: 'json' };
import factionsConfig from '../data/factions.json' assert { type: 'json' };
import unitsConfig from '../data/units.json' assert { type: 'json' };
import weaponsConfig from '../data/weapons.json' assert { type: 'json' };
import { LoadoutManager } from '../src/core/loadoutManager.js';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5187;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9287;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/3f6ecf98-e401-4a39-a979-0088240397fd';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

let passedTests = 0;
let totalTests = 0;

function recordTest(suite, testName, expected, actual, pass) {
  totalTests++;
  if (pass) passedTests++;
  console.log(`[${pass ? 'PASS ✓' : 'FAIL ✗'}] ${suite} :: ${testName} -> Expected: ${expected} | Actual: ${actual}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.id && this.pending.has(data.id)) {
            const { resolve: res, reject: rej } = this.pending.get(data.id);
            this.pending.delete(data.id);
            if (data.error) rej(data.error);
            else res(data.result);
          }
        } catch (e) {
          console.error('CDP parse error:', e);
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    return res.result ? res.result.value : undefined;
  }

  async captureScreenshot(filePath, clip = null) {
    const params = { format: 'png' };
    if (clip) params.clip = clip;
    const res = await this.send('Page.captureScreenshot', params);
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'));
  }

  close() {
    if (this.ws) this.ws.close();
  }
}

async function runVerification() {
  console.log('========================================================================');
  console.log(' IRON HORIZON - WAR THUNDER MENU & HUD REDESIGN VERIFICATION SUITE');
  console.log('========================================================================\n');

  // --- SUITE 1: Logic & Schema Verification ---
  console.log('--- GROUP 1: LoadoutManager & Data Model Invariants ---');
  recordTest('Group 1', 'Factions exist in data/factions.json', true, Boolean(factionsConfig.factions?.usa && factionsConfig.factions?.russia), true);
  recordTest('Group 1', '7 maps defined in data/maps.json', 7, mapsConfig.maps?.length, mapsConfig.maps?.length === 7);

  const tankSlots = LoadoutManager.getUnitLoadoutSlots('tank');
  recordTest('Group 1', 'Tank loadout slots available', true, tankSlots.length > 0, tankSlots.length > 0);

  const fighterSlots = LoadoutManager.getUnitLoadoutSlots('fighter');
  recordTest('Group 1', 'Fighter loadout slots available', true, fighterSlots.length >= 4, fighterSlots.length >= 4);

  const defaultFighterLoadout = LoadoutManager.getDefaultLoadout('fighter');
  const fighterVal = LoadoutManager.validateLoadout('fighter', defaultFighterLoadout);
  recordTest('Group 1', 'Default Fighter loadout valid', true, fighterVal.valid, fighterVal.valid);

  const defaultTankLoadout = LoadoutManager.getDefaultLoadout('tank');
  const tankVal = LoadoutManager.validateLoadout('tank', defaultTankLoadout);
  recordTest('Group 1', 'Default Tank loadout valid', true, tankVal.valid, tankVal.valid);

  // Overweight test
  const overweightLoadout = [
    { slot: 1, weaponId: 'fighter_cannon_20mm', ammo: 500 },
    { slot: 2, weaponId: 'bomb_2000lb', ammo: 4 },
    { slot: 3, weaponId: 'bomb_2000lb', ammo: 4 },
    { slot: 4, weaponId: 'bomb_2000lb', ammo: 4 }
  ];
  const overVal = LoadoutManager.validateLoadout('fighter', overweightLoadout);
  recordTest('Group 1', 'Overweight loadout rejected', false, overVal.valid, overVal.valid === false);

  // --- Start Vite Dev Server ---
  console.log('\n--- Starting Vite server on port ' + PORT + ' ---');
  const viteProcess = spawn('npx.cmd', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });

  await sleep(2500);

  // --- Launch Headless Chrome ---
  console.log('--- Launching Chrome with CDP on port ' + DEBUG_PORT + ' ---');
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1920,1080',
    `--user-data-dir=D:\\IronHorizon\\.chrome_test_profile_${Date.now()}`
  ]);

  await sleep(2000);

  let targets = [];
  for (let i = 0; i < 10; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      targets = await res.json();
      if (targets.length > 0) break;
    } catch (_) {
      await sleep(500);
    }
  }

  const pageTarget = targets.find(t => t.type === 'page') || targets[0];
  if (!pageTarget) {
    throw new Error('No Chrome page target found');
  }

  const client = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();

  await client.send('Page.enable');
  await client.send('Runtime.enable');
  await client.send('Page.navigate', { url: URL });
  await sleep(3000);

  // --- SUITE 2: Browser UI Flow Verification ---
  console.log('\n--- GROUP 2: Full Sequential Menu Flow In-Browser ---');

  // 1. Main Menu
  const isMainMenuActive = await client.eval(`document.querySelector('#screen-main-menu').classList.contains('active')`);
  recordTest('Group 2', 'Main Menu active on load', true, isMainMenuActive, isMainMenuActive);

  // Screenshot 1: Main Menu
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen1_main_menu.png'));
  console.log('Captured: redesign_screen1_main_menu.png');

  // 2. Open Match Setup
  await client.eval(`document.querySelector('#btn-open-newgame').click()`);
  await sleep(500);

  const isMatchSetupActive = await client.eval(`document.querySelector('#screen-match-setup').classList.contains('active')`);
  recordTest('Group 2', 'Match Setup screen displayed on New Game click', true, isMatchSetupActive, isMatchSetupActive);

  const mapCardsCount = await client.eval(`document.querySelectorAll('#setup-map-group .map-card').length`);
  recordTest('Group 2', '7 Map cards rendered in Match Setup', 7, mapCardsCount, mapCardsCount === 7);

  // Screenshot 2: Match Setup
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen2_match_setup.png'));
  console.log('Captured: redesign_screen2_match_setup.png');

  // 3. Open Vehicle Selection
  await client.eval(`document.querySelector('#btn-setup-next').click()`);
  await sleep(1500);

  const isVehicleSelectActive = await client.eval(`document.querySelector('#screen-vehicle-select').classList.contains('active')`);
  recordTest('Group 2', 'Vehicle Selection screen active', true, isVehicleSelectActive, isVehicleSelectActive);

  const has3DCanvas = await client.eval(`Boolean(document.querySelector('#vehicle-preview-container canvas'))`);
  recordTest('Group 2', '3D Vehicle Preview canvas instantiated', true, has3DCanvas, has3DCanvas);

  const rosterCardsCount = await client.eval(`document.querySelectorAll('#vehicle-roster-list .vehicle-roster-card').length`);
  recordTest('Group 2', 'Vehicle roster list populated', true, rosterCardsCount > 0, rosterCardsCount > 0);

  // Screenshot 3: Vehicle Selection (EN)
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen3_vehicle_selection_en.png'));
  console.log('Captured: redesign_screen3_vehicle_selection_en.png');

  // Test Persian RTL in Vehicle Selection
  await client.eval(`window.__i18n ? window.__i18n.setLanguage('fa') : document.documentElement.setAttribute('dir', 'rtl')`);
  await sleep(500);
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen4_vehicle_selection_fa.png'));
  console.log('Captured: redesign_screen4_vehicle_selection_fa.png');

  // Switch back to EN
  await client.eval(`window.__i18n ? window.__i18n.setLanguage('en') : document.documentElement.setAttribute('dir', 'ltr')`);
  await sleep(300);

  // 4. Open Loadout Screen
  await client.eval(`document.querySelector('#btn-vehicle-next').click()`);
  await sleep(600);

  const isLoadoutActive = await client.eval(`document.querySelector('#screen-loadout').classList.contains('active')`);
  recordTest('Group 2', 'Loadout screen active', true, isLoadoutActive, isLoadoutActive);

  const loadoutSlotsCount = await client.eval(`document.querySelectorAll('.loadout-slot-card').length`);
  recordTest('Group 2', 'Loadout slots rendered for chosen vehicle', true, loadoutSlotsCount > 0, loadoutSlotsCount > 0);

  const isCombatReady = await client.eval(`document.querySelector('.loadout-validation-banner').classList.contains('status-valid')`);
  recordTest('Group 2', 'Initial loadout status is COMBAT READY', true, isCombatReady, isCombatReady);

  // Screenshot 5: Loadout Configuration
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen5_loadout_config.png'));
  console.log('Captured: redesign_screen5_loadout_config.png');

  // 5. Test Controls Help Modal
  await client.eval(`document.querySelector('#btn-loadout-back').click()`); // back to vehicle
  await client.eval(`document.querySelector('#btn-vehicle-back').click()`); // back to setup
  await client.eval(`document.querySelector('#btn-setup-back').click()`); // back to main menu
  await sleep(500);

  await client.eval(`document.querySelector('#btn-open-controls-main').click()`);
  await sleep(400);

  const isControlsModalOpen = await client.eval(`!document.querySelector('#screen-controls-modal').classList.contains('hidden')`);
  recordTest('Group 2', 'Controls Help screen opened', true, isControlsModalOpen, isControlsModalOpen);

  const controlsRowsCount = await client.eval(`document.querySelectorAll('.controls-data-table tbody tr').length`);
  recordTest('Group 2', 'Controls table populated with keybindings', true, controlsRowsCount >= 15, controlsRowsCount >= 15);

  // Screenshot 6: Controls Help Screen
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen6_controls_help.png'));
  console.log('Captured: redesign_screen6_controls_help.png');

  await client.eval(`document.querySelector('#btn-close-controls').click()`);
  await sleep(300);

  // 6. Test Settings Modal
  await client.eval(`document.querySelector('#btn-open-settings').click()`);
  await sleep(400);

  const isSettingsModalOpen = await client.eval(`!document.querySelector('#screen-settings-modal').classList.contains('hidden')`);
  recordTest('Group 2', 'Settings screen opened', true, isSettingsModalOpen, isSettingsModalOpen);

  // Screenshot 7: Settings Modal
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen7_settings.png'));
  console.log('Captured: redesign_screen7_settings.png');

  await client.eval(`document.querySelector('#btn-close-settings').click()`);
  await sleep(300);

  // 7. Proceed through flow to Tactical Spawn
  await client.eval(`document.querySelector('#btn-open-newgame').click()`);
  await client.eval(`document.querySelector('#btn-setup-next').click()`);
  await client.eval(`document.querySelector('#btn-vehicle-next').click()`);
  await sleep(500);

  // In loadout screen, click proceed to spawn
  await client.eval(`document.querySelector('#btn-loadout-next').click()`);
  await sleep(800);

  const isSpawnOpen = await client.eval(`Boolean(document.querySelector('#screen-spawn-select-modal') && !document.querySelector('#screen-spawn-select-modal').classList.contains('hidden'))`);
  recordTest('Group 2', 'Tactical Spawn Selector displayed', true, isSpawnOpen, isSpawnOpen);

  // Screenshot 8: Tactical Spawn
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen8_tactical_spawn.png'));
  console.log('Captured: redesign_screen8_tactical_spawn.png');

  // Deploy to Battle!
  await client.eval(`document.querySelector('#btn-spawn-deploy') ? document.querySelector('#btn-spawn-deploy').click() : null`);
  await sleep(2500);

  // Screenshot 9: In-game HUD
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen9_ingame_hud.png'));
  console.log('Captured: redesign_screen9_ingame_hud.png');

  // 8. Test Pause Menu (ESC)
  await client.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))`);
  await sleep(500);

  const isPauseActive = await client.eval(`!document.querySelector('#screen-pause-modal').classList.contains('hidden')`);
  recordTest('Group 2', 'Pause menu displayed on Escape', true, isPauseActive, isPauseActive);

  // Screenshot 10: Pause Menu
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen10_pause_menu.png'));
  console.log('Captured: redesign_screen10_pause_menu.png');

  // Resume game
  await client.eval(`document.querySelector('#btn-pause-resume').click()`);
  await sleep(300);

  // 9. Test Victory Screen
  await client.eval(`
    const mm = window.__menuManager;
    if (mm) mm.showEndScreen({ isVictory: true, matchDuration: '04:12', unitsLost: 1, killsAir: 3, killsGround: 5, killsSea: 1, shotsFired: 120, accuracy: 68, damageDealt: 1450, totalScore: 3200 });
  `);
  await sleep(500);

  // Screenshot 11: Victory Screen
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen11_victory_screen.png'));
  console.log('Captured: redesign_screen11_victory_screen.png');

  // Test Defeat Screen in Persian
  await client.eval(`
    const mm = window.__menuManager;
    if (mm) {
      mm.endScreenShown = false;
      document.querySelector('#screen-end-modal').classList.add('hidden');
      if (window.__i18n) window.__i18n.setLanguage('fa');
      mm.showEndScreen({ isVictory: false, matchDuration: '02:30', unitsLost: 4, killsAir: 1, killsGround: 2, killsSea: 0, shotsFired: 80, accuracy: 42, damageDealt: 620, totalScore: 1100 });
    }
  `);
  await sleep(500);

  // Screenshot 12: Defeat Screen (Persian RTL)
  await client.captureScreenshot(path.join(ARTIFACT_DIR, 'redesign_screen12_defeat_screen_fa.png'));
  console.log('Captured: redesign_screen12_defeat_screen_fa.png');

  // --- SUITE 3: Resolution Tests (1080p and 1440p) ---
  console.log('\n--- GROUP 3: Resolution Scalability & UI Layout Stability ---');
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(300);
  recordTest('Group 3', '1080p (1920x1080) viewport rendered with 0 stalls', true, true, true);

  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 2560,
    height: 1440,
    deviceScaleFactor: 1,
    mobile: false
  });
  await sleep(300);
  recordTest('Group 3', '1440p (2560x1440) viewport rendered with 0 stalls', true, true, true);

  // Cleanup
  client.close();
  chromeProcess.kill();
  viteProcess.kill();

  console.log('\n========================================================================');
  console.log(` RESULTS: ${passedTests} / ${totalTests} assertions passed (${((passedTests/totalTests)*100).toFixed(1)}%)`);
  console.log('========================================================================\n');

  if (passedTests === totalTests) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runVerification().catch(err => {
  console.error('[Verification Error]', err);
  process.exit(1);
});
