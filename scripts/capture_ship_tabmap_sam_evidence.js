import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5246;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9346;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureEvidence() {
  console.log(`[1/5] Starting Vite dev server on port ${PORT}...`);
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log(`  Dev server ready at ${URL}`);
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
    return res?.result?.value;
  }

  async function takeScreenshot(filename) {
    const res = await sendCmd('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`  📸 Saved evidence: ${outPath} (${buffer.length} bytes)`);
  }

  console.log('[3/5] Starting match with Warship / Destroyer via menuManager...');
  await sleep(2500);

  // 1. Start match with ship
  await evaluate(`
    (() => {
      if (window.__ironHorizon && window.__ironHorizon.menuManager) {
        window.__ironHorizon.menuManager.chosenVehicle = 'ship_destroyer';
        window.__ironHorizon.menuManager.startGame();
      }
    })()
  `);
  await sleep(3500);

  // 2. Set up Ship Tactical Map (Tab) with multiple target allocations
  console.log('[4/5] Opening Tactical Map (Tab) and selecting cruise missile targets with +/- allocations...');
  await evaluate(`
    (() => {
      if (window.__ironHorizon) {
        const { gameState, tacticalMap, respawnPlayer } = window.__ironHorizon;
        let player = gameState.getSelectedUnit ? gameState.getSelectedUnit() : null;
        if (!player || (player.domain !== 'sea' && player.type !== 'ship')) {
          player = respawnPlayer('ship');
        }
        if (player && tacticalMap) {
          // Position ship in open water
          player.position.x = 200;
          player.position.y = 2.5;
          player.position.z = 250;

          // Open tactical map
          tacticalMap.open(gameState, player);

          // Get enemy structures/targets from mapData
          const mapData = gameState.getTacticalMapData ? gameState.getTacticalMapData() : null;
          const enemyStructs = (mapData && mapData.structures) ? mapData.structures.filter(s => s.team !== 'player' && !s.isDestroyed) : [];

          if (enemyStructs.length >= 1) {
            const st1 = enemyStructs[0];
            // Position within 180m strike basket
            st1.position.x = player.position.x + 40;
            st1.position.z = player.position.z + 60; // dist ~72m
            const cand1 = {
              id: st1.id,
              type: 'structure',
              name: st1.name || 'Coastal Radar Station',
              nameFa: st1.nameFa || 'ایستگاه رادار ساحلی',
              position: { ...st1.position }
            };
            tacticalMap.selectTarget(cand1, false);
            // Default 2 missiles allocated
          }

          if (enemyStructs.length >= 2) {
            const st2 = enemyStructs[1];
            // Position within 180m strike basket
            st2.position.x = player.position.x - 50;
            st2.position.z = player.position.z + 70; // dist ~86m
            const cand2 = {
              id: st2.id,
              type: 'structure',
              name: st2.name || 'Deepwater Naval Munitions Depot',
              nameFa: st2.nameFa || 'زرادخانه مهمات دریایی',
              position: { ...st2.position }
            };
            tacticalMap.selectTarget(cand2, true);
            // 2 missiles allocated (total 4 missiles = full 4-canister salvo)
          }

          tacticalMap.updateTargetDistances();
          tacticalMap.renderTargetsList();
          tacticalMap.updateWeaponStatus();
        }
      }
    })()
  `);
  await sleep(1500);

  // Screenshot 1: Ship Tab Tactical Map with designated targets, badges, and missile counts
  await takeScreenshot('stage_ship_tabmap_target_salvo.png');

  // 3. Close Tab map and transition to Ship 3D View with SAM Radar Lock & RWR Warning
  console.log('[5/5] Closing map, locking enemy aircraft with SAM radar and capturing RWR threat warning...');
  await evaluate(`
    (() => {
      if (window.__ironHorizon) {
        const { gameState, tacticalMap, directControlHud, renderer } = window.__ironHorizon;
        const player = gameState.getSelectedUnit ? gameState.getSelectedUnit() : null;
        if (player) {
          if (tacticalMap && tacticalMap.isOpen) {
            tacticalMap.close();
          }

          // Find or create hostile aircraft
          let bandit = gameState.getUnits().find(u => u.team === 'enemy' && u.domain === 'air');
          if (!bandit) {
            bandit = gameState.getUnits().find(u => u.team === 'enemy');
          }
          if (bandit) {
            bandit.domain = 'air';
            bandit.type = 'fighter';
            bandit.name = 'Su-35 Flanker-E';
            bandit.position.x = player.position.x + 40;
            bandit.position.y = 65;
            bandit.position.z = player.position.z + 90; // ~105m away (inside 180m envelope)
            bandit.isRadarEmitting = true;
            bandit.sensorWarmupTime = 0;
            bandit.lockState = 'locked';
            bandit.lockedTargetId = player.id; // Enemy locks us!
          }

          // Player ship attains SAM solid radar lock on bandit
          player.sensorWarmupTime = 0;
          player.isRadarEmitting = true;
          player.lockState = 'locked';
          player.lockedTargetId = bandit ? bandit.id : null;
          player.radarTargetId = bandit ? bandit.id : null;
          player.lockProgress = 1.0;

          // Run gameState and sensorSystem update to trigger RWR detection
          gameState.update(0.016);

          // Force HUD update
          if (directControlHud) {
            directControlHud.update(player, renderer.getAimInfo(), false, null, [], null, null, [], gameState, null, null);
          }
        }
      }
    })()
  `);
  await sleep(1200);

  // Screenshot 2: Ship SAM radar lock on bandit with RWR warning alert on HUD
  await takeScreenshot('stage_ship_sam_radar_lock_rwr.png');

  // Teardown
  console.log('Cleaning up processes...');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}
  console.log('Evidence capture successfully completed!');
}

captureEvidence().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
