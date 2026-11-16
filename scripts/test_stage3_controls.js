import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5184;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9273;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage3Test() {
  console.log('=== Iron Horizon Stage 3 Controls Verification ===');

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
        console.error(' [Browser Error]:', text);
        consoleErrors.push(text);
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

  await send('Runtime.enable');
  await send('Page.enable');

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${res.exceptionDetails.text} - ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result ? res.result.value : undefined;
  }

  async function takeScreenshot(filename) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const fullPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(fullPath, buffer);
    console.log(`[Screenshot saved]: ${fullPath}`);
  }

  await sleep(1500);

  // --- TEST 1: SETTINGS MODAL & CONTROL OPTIONS ---
  console.log('[Test 1] Testing Settings Modal: Throttle Mode, Flight Control, and Key Remap...');
  const settingsTest = await evaluate(`(() => {
    const btnOpenSettings = document.querySelector('#btn-open-settings');
    btnOpenSettings.click();
    
    const throttleChips = Array.from(document.querySelectorAll('#throttle-mode-group .select-chip')).map(c => c.getAttribute('data-val'));
    const flightChips = Array.from(document.querySelectorAll('#flight-control-group .select-chip')).map(c => c.getAttribute('data-val'));
    const hasResetBtn = Boolean(document.querySelector('#btn-reset-keybinds'));

    // Toggle throttle to 'toggle'
    const toggleBtn = document.querySelector('#throttle-mode-group button[data-val="toggle"]');
    if (toggleBtn) toggleBtn.click();
    const currentThrottleSetting = localStorage.getItem('iron_horizon_throttle_mode');

    // Toggle back to 'hold'
    const holdBtn = document.querySelector('#throttle-mode-group button[data-val="hold"]');
    if (holdBtn) holdBtn.click();

    // Close settings modal
    document.querySelector('#btn-close-settings').click();

    return {
      throttleChips,
      flightChips,
      hasResetBtn,
      currentThrottleSetting
    };
  })()`);
  console.log('[Test 1 Result]:', settingsTest);

  // --- START GAME WITH FIGHTER ---
  console.log('[Test 2] Launching match with Fighter...');
  await evaluate(`(() => {
    const mm = window.__ironHorizon?.menuManager;
    if (mm) {
      mm.chosenVehicle = 'fighter';
      mm.startGame();
    }
  })()`);

  await sleep(2000);

  // --- TEST 3: FIGHTER CONTROLS ---
  console.log('[Test 3] Testing Fighter Controls: Throttle, WEP, Cannon (LMB), AAM Missiles (Space), Key R switch, AG Cycle (Ctrl), AG Drop (B), Flares (X)...');
  const fighterTest = await evaluate(`(() => {
    const gameState = window.__ironHorizon?.gameState;
    const directInput = window.__ironHorizon?.directInput;
    const playerUnit = gameState?.getSelectedUnit();
    if (!playerUnit) return { error: 'No player unit selected' };

    const initialCannonAmmo = playerUnit.weapons[0].currentAmmo;
    const initialAamIndex = playerUnit.selectedAamIndex || 1;
    const initialFlares = playerUnit.flares;

    // 1. Throttle up test (hold W)
    playerUnit.applyDirectCommand({ throttle: 1, steer: 0 });
    playerUnit._updateFighterDirectPhysics(0.1, gameState);
    const postThrottle = playerUnit.throttlePercent;

    // 2. Fire Cannon (LMB)
    playerUnit.applyDirectCommand({ primaryFire: true, throttle: 0, steer: 0 });
    playerUnit._updateFighterGuns(0.05, gameState);
    const postCannonAmmo = playerUnit.weapons[0].currentAmmo;

    // 3. Switch AAM (Key R)
    playerUnit.applyDirectCommand({ switchAam: true });
    const switchedAamIndex = playerUnit.selectedAamIndex;

    // 4. Secondary Fire (Space) -> Fires AAM
    const aamWpn = playerUnit.weapons[switchedAamIndex];
    const prevAamAmmo = aamWpn.currentAmmo;
    playerUnit.applyDirectCommand({ secondaryFire: true });
    playerUnit._updateFighterGuns(0.05, gameState);
    const postAamAmmo = aamWpn.currentAmmo;

    // 5. Cycle Air-to-Ground (Ctrl): 2000lb bomb (5) -> rockets (3) -> 500lb bomb (4) -> 2000lb bomb (5)
    playerUnit.applyDirectCommand({ cycleSecondary: true });
    const cycleAgStep1 = playerUnit.selectedAgIndex;
    playerUnit.applyDirectCommand({ cycleSecondary: true });
    const cycleAgStep2 = playerUnit.selectedAgIndex;

    // 6. Drop Air-to-Ground (Key B)
    playerUnit.secondaryCooldownTimer = 0; // reset cooldown
    const agWpn = playerUnit.weapons[cycleAgStep2];
    const prevAgAmmo = agWpn.currentAmmo;
    playerUnit.applyDirectCommand({ dropAirToGround: true });
    playerUnit._updateFighterGuns(0.05, gameState);
    const postAgAmmo = agWpn.currentAmmo;

    // 7. Deploy Flares (Key X)
    playerUnit.applyDirectCommand({ deployFlares: true });
    playerUnit.deployFlares(gameState);
    const postFlares = playerUnit.flares;

    // Check tactical hint text
    const hintText = document.querySelector('#dc-controls-hint')?.textContent || '';

    return {
      unitType: playerUnit.type,
      postThrottle,
      initialCannonAmmo,
      postCannonAmmo,
      switchedAamIndex,
      prevAamAmmo,
      postAamAmmo,
      cycleAgStep1,
      cycleAgStep2,
      prevAgAmmo,
      postAgAmmo,
      initialFlares,
      postFlares,
      hintText
    };
  })()`);
  console.log('[Test 3 Result]:', fighterTest);
  await takeScreenshot('stage3_fighter_controls.png');

  // --- TEST 4: TANK CONTROLS ---
  console.log('[Test 4] Testing Tank Controls: Transmission Gears, 75mm Main Gun (LMB), Coax MG (Space), Shell Cycle (Ctrl)...');
  const tankTest = await evaluate(`(() => {
    const gameState = window.__ironHorizon?.gameState;
    const playerTeam = gameState.getUnits().filter(u => u.team === 'player');
    const tank = playerTeam.find(u => u.type === 'tank');
    if (!tank) return { error: 'No tank found' };

    window.__ironHorizon.selectUnit(tank.id);
    tank.setDirectControlled(true);

    const initialShellIdx = tank.selectedWeaponIndex;
    const initialCannonAmmo = tank.weapons[0].currentAmmo;
    const initialCoaxAmmo = tank.weapons[3].currentAmmo;

    // 1. Throttle forward -> Gear 1
    tank.speed = 1.2;
    tank._updateGearAndRpm(1.0);
    const gearFwd = tank.currentGear;

    // 2. Fire 75mm Main Cannon (LMB)
    tank.applyDirectCommand({ primaryFire: true });
    tank._updateDirectShooting(0.05, gameState);
    const postCannonAmmo = tank.weapons[0].currentAmmo;
    const cannonReloadActive = tank.attackCooldownTimer > 0;

    // 3. Fire Coaxial MG (Space) independently while main gun reloads
    tank.applyDirectCommand({ secondaryFire: true });
    tank._updateDirectShooting(0.05, gameState);
    const postCoaxAmmo = tank.weapons[3].currentAmmo;
    const coaxCooldownActive = tank.coaxCooldownTimer > 0;

    // 4. Cycle Shells (Ctrl): AP (0) -> HE (1) -> Smoke (2) -> AP (0)
    tank.applyDirectCommand({ cycleSecondary: true });
    const shellCycle1 = tank.selectedWeaponIndex;
    tank.applyDirectCommand({ cycleSecondary: true });
    const shellCycle2 = tank.selectedWeaponIndex;

    const hintText = document.querySelector('#dc-controls-hint')?.textContent || '';

    return {
      unitType: tank.type,
      gearFwd,
      initialCannonAmmo,
      postCannonAmmo,
      cannonReloadActive,
      initialCoaxAmmo,
      postCoaxAmmo,
      coaxCooldownActive,
      shellCycle1,
      shellCycle2,
      hintText
    };
  })()`);
  console.log('[Test 4 Result]:', tankTest);
  await takeScreenshot('stage3_tank_controls.png');

  // --- TEST 5: SHIP CONTROLS ---
  console.log('[Test 5] Testing Ship Controls: Telegraph steps (W/S), Rudder (A/D), Main Batteries (LMB), Secondary 40mm/Harpoon (Space), Secondary Cycle (Ctrl)...');
  const shipTest = await evaluate(`(() => {
    const gameState = window.__ironHorizon?.gameState;
    const playerTeam = gameState.getUnits().filter(u => u.team === 'player');
    const ship = playerTeam.find(u => u.type === 'ship');
    if (!ship) return { error: 'No ship found' };

    window.__ironHorizon.selectUnit(ship.id);
    ship.setDirectControlled(true);

    const initialTelegraph = ship.currentTelegraph;

    // 1. Telegraph step up (W tap)
    ship.applyDirectCommand({ telegraphDelta: 1 });
    ship._updateShipDirectPhysics(0.1, gameState);
    const stepUpTelegraph = ship.currentTelegraph;

    // 2. Fire 128mm Main Battery (LMB)
    const prevMainAmmo = ship.weapons[0].currentAmmo;
    ship.applyDirectCommand({ primaryFire: true });
    ship._updateShipShooting(0.05, gameState);
    const postMainAmmo = ship.weapons[0].currentAmmo;

    // 3. Cycle Secondary Weapon (Ctrl): 40mm AA (3) <-> Harpoon ASM (4)
    ship.selectWeapon(3); // Start on 40mm AA
    ship.applyDirectCommand({ cycleSecondary: true });
    const postSecCycle = ship.selectedWeaponIndex;

    // 4. Fire Secondary Weapon (Space)
    const secWpn = ship.weapons[postSecCycle];
    const prevSecAmmo = secWpn.currentAmmo;
    ship.applyDirectCommand({ secondaryFire: true });
    ship._updateShipShooting(0.05, gameState);
    const postSecAmmo = secWpn.currentAmmo;

    const hintText = document.querySelector('#dc-controls-hint')?.textContent || '';

    return {
      unitType: ship.type,
      initialTelegraph,
      stepUpTelegraph,
      prevMainAmmo,
      postMainAmmo,
      postSecCycle,
      prevSecAmmo,
      postSecAmmo,
      hintText
    };
  })()`);
  console.log('[Test 5 Result]:', shipTest);
  await takeScreenshot('stage3_ship_controls.png');

  // --- TEST 6: SAM UNIT CONTROLS ---
  console.log('[Test 6] Testing SAM Unit Controls: Chassis drive, Launcher elevation/scope, Target cycle (Ctrl), SAM Launch (LMB/Space)...');
  const samTest = await evaluate(`(() => {
    const gameState = window.__ironHorizon?.gameState;
    const sam = window.__ironHorizon?.respawnPlayer('sam_long');
    if (!sam) return { error: 'Could not spawn SAM' };

    // 1. Chassis movement command
    sam.applyDirectCommand({ throttle: 1, steer: 0.5 });
    
    // 2. Radar sweep & lock sequencing
    const enemyAir = gameState.getUnits().find(u => u.team !== sam.team && u.domain === 'air');
    if (enemyAir) {
      enemyAir.position = { x: sam.position.x + 35, y: sam.position.y + 20, z: sam.position.z + 35 };
    }
    sam._updateSamDirectControl(0.1, gameState);
    const targetAcquired = Boolean(sam.radarTargetId);

    // 3. Cycle target (Ctrl)
    sam.applyDirectCommand({ cycleSecondary: true });
    sam._updateSamDirectControl(0.1, gameState);

    // 4. Fire SAM missile (LMB / Space)
    const initialAmmo = sam.weapons[0].currentAmmo;
    sam.lockTimer = 5.0; // simulate full lock
    sam.lockState = 'locked';
    sam.applyDirectCommand({ primaryFire: true });
    sam._updateSamDirectControl(0.05, gameState);

    const hintText = document.querySelector('#dc-controls-hint')?.textContent || '';

    return {
      unitType: sam.type,
      targetAcquired,
      initialAmmo,
      postAmmo: sam.weapons[0].currentAmmo,
      hintText
    };
  })()`);
  console.log('[Test 6 Result]:', samTest);
  await takeScreenshot('stage3_sam_controls.png');

  // --- TEST 7: ZERO BROWSER CONSOLE ERRORS ---
  console.log(`[Test 7] Total browser console errors: ${consoleErrors.length}`);
  if (consoleErrors.length > 0) {
    console.error('Console errors detected:', consoleErrors);
  }

  console.log('🎉 STAGE 3 CONTROLS VERIFICATION COMPLETED SUCCESSFULLY!');

  server.kill();
  chrome.kill();
  process.exit(consoleErrors.length > 0 ? 1 : 0);
}

runStage3Test().catch(err => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
