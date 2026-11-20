import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5218;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9318;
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

  console.log('[3/5] Waiting for game to load...');
  await sleep(3500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buf);
    console.log(`  📸 Captured: ${filename}`);
  }

  // 1. Controls Screen Modal (Table of all keybindings)
  console.log('[4/5] Opening Controls Help Screen...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.__ih_menuManager) {
        window.__ih_menuManager.showControlsHelp();
      } else {
        const btn = document.querySelector('#btn-open-controls-main');
        if (btn) btn.click();
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('stage_controls_help_modal.png');

  // Close controls screen
  await send('Runtime.evaluate', {
    expression: `
      const btn = document.querySelector('#btn-close-controls');
      if (btn) btn.click();
    `
  });
  await sleep(500);

  // 2. Launch match with Tank and capture Tank HUD with controls hint bar
  console.log('  Spawning Tank match...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        window.game.startMatch({
          vehicleType: 'tank',
          weatherId: 'clear',
          teamFactions: { player: 'us', enemy: 'ru' }
        });
      }
    `
  });
  await sleep(2500);
  await takeScreenshot('stage_hud_tank_controls_hint.png');

  // 3. Switch to Ship and capture Tab Map with targets
  console.log('  Switching to Warship...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.playerUnit) {
        const ship = window.game.spawnUnit({
          id: 'player_ship',
          name: 'Type 054A Frigate',
          type: 'ship',
          domain: 'sea',
          baseClass: 'ship',
          team: 'player',
          position: { x: -850, y: 0, z: -850 }
        });
        window.game.playerUnit = ship;
        window.game.directControlHud.updateUnit(ship);
      }
    `
  });
  await sleep(1200);
  await takeScreenshot('stage_hud_ship_controls_hint.png');

  // Open Tab Tactical Map on Ship
  console.log('  Opening Tab Tactical Map for Ship...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game && window.game.tacticalMap) {
        window.game.tacticalMap.open(window.game.gameState, window.game.playerUnit);
        // Select targets on map
        const mapData = window.game.gameState.getTacticalMapData();
        if (mapData && mapData.structures && mapData.structures.length > 0) {
          const targets = mapData.structures.filter(s => s.team !== 'player');
          if (targets.length > 0) window.game.tacticalMap.selectTarget(targets[0], false);
          if (targets.length > 1) window.game.tacticalMap.selectTarget(targets[1], true);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('stage_tabmap_ship_targeting.png');

  // Close Tab Map
  await send('Runtime.evaluate', {
    expression: `if (window.game && window.game.tacticalMap) window.game.tacticalMap.close();`
  });
  await sleep(500);

  // 4. Switch to Fighter and capture Fighter HUD controls hint bar
  console.log('  Switching to Fighter...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        const fighter = window.game.spawnUnit({
          id: 'player_f15',
          name: 'F-15C Eagle',
          type: 'fighter',
          domain: 'air',
          baseClass: 'fighter',
          team: 'player',
          position: { x: 0, y: 350, z: 0 }
        });
        window.game.playerUnit = fighter;
        window.game.directControlHud.updateUnit(fighter);
      }
    `
  });
  await sleep(1200);
  await takeScreenshot('stage_hud_fighter_controls_hint.png');

  // 5. Switch to Bomber and open Tab Map for Guided Bombs
  console.log('  Switching to Strategic Bomber & opening Tab Map...');
  await send('Runtime.evaluate', {
    expression: `
      if (window.game) {
        const bomber = window.game.spawnUnit({
          id: 'player_b52',
          name: 'B-52H Stratofortress',
          type: 'bomber',
          domain: 'air',
          baseClass: 'bomber',
          team: 'player',
          position: { x: 0, y: 400, z: 0 },
          weapons: [{
            id: 'bomber_guided_heavy_bomb',
            displayName: 'GBU-31 JDAM',
            currentAmmo: 6,
            magazineSize: 6,
            range: 850,
            isReady: () => true
          }]
        });
        window.game.playerUnit = bomber;
        window.game.directControlHud.updateUnit(bomber);
        window.game.tacticalMap.open(window.game.gameState, bomber);
        const mapData = window.game.gameState.getTacticalMapData();
        if (mapData && mapData.structures) {
          const targets = mapData.structures.filter(s => s.team !== 'player');
          if (targets.length > 0) window.game.tacticalMap.selectTarget(targets[0], false);
          if (targets.length > 1) window.game.tacticalMap.selectTarget(targets[1], true);
          if (targets.length > 2) window.game.tacticalMap.selectTarget(targets[2], true);
        }
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('stage_tabmap_bomber_strike.png');

  console.log('[5/5] Cleanup and termination...');
  ws.close();
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}
  console.log('Done capturing all evidence screenshots!');
}

captureEvidence().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
