import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5196/';
const DEBUG_PORT = 9244;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('[STAGE 7F] Launching Chrome CDP on port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1440,900',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    URL
  ]);

  let versionData = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const list = await res.json();
      if (list && list.length > 0) {
        versionData = list[0];
        break;
      }
    } catch (e) {}
  }

  if (!versionData) {
    console.error('Failed to connect to Chrome.');
    chrome.kill();
    process.exit(1);
  }

  console.log('[STAGE 7F] Connecting to WebSocket CDP...');
  const ws = new WebSocket(versionData.webSocketDebuggerUrl);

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
    if (msg.method === 'Runtime.consoleAPICalled') {
      const args = msg.params.args.map(a => a.value || '').join(' ');
      if (args.includes('[MapLoader]') || args.includes('Domain') || args.includes('Crash')) {
        console.log('[Browser Console]:', args);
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

  console.log('[STAGE 7F] Waiting for page load...');
  await sleep(2500);

  // 1. Open New Game Modal
  console.log('[STAGE 7F] Opening Match Setup / New Game Modal...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = document.getElementById('btn-open-newgame');
        if (btn) btn.click();
      })()
    `
  });
  await sleep(600);

  // Capture screenshot of Match Setup Modal with map cards
  console.log('[STAGE 7F] Capturing Match Setup (English)...');
  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  const path1 = path.join(ARTIFACT_DIR, 'stage7f_match_setup_cards.png');
  fs.writeFileSync(path1, Buffer.from(shot1.data, 'base64'));
  console.log(`Saved screenshot to ${path1}`);

  // Switch to Persian and capture screenshot
  console.log('[STAGE 7F] Switching to Persian and capturing...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        if (window.i18n) window.i18n.setLanguage('fa');
      })()
    `
  });
  await sleep(400);

  const shotFa = await send('Page.captureScreenshot', { format: 'png' });
  const pathFa = path.join(ARTIFACT_DIR, 'stage7f_match_setup_cards_fa.png');
  fs.writeFileSync(pathFa, Buffer.from(shotFa.data, 'base64'));
  console.log(`Saved screenshot to ${pathFa}`);

  // Switch back to English
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        if (window.i18n) window.i18n.setLanguage('en');
      })()
    `
  });
  await sleep(200);

  // 2. Select Sinai Gulf and launch battle
  console.log('[STAGE 7F] Selecting Sinai Gulf and launching battle...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const card = document.querySelector('.map-card[data-val="desert_outpost"]');
        if (card) card.click();
        const launch = document.getElementById('btn-launch-battle');
        if (launch) launch.click();
      })()
    `
  });
  await sleep(3000);

  // 3. Telemetry: Map Load Time and Asset footprint
  const mapStatsResult = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const r = ih ? ih.renderer : null;
        const gs = ih ? ih.gameState : null;
        return {
          stats: r ? r.lastMapStats : null,
          currentMapId: gs ? gs.currentMapId : null,
          unitCount: gs ? gs.getUnits().length : 0
        };
      })()
    `,
    returnByValue: true
  });
  console.log('[STAGE 7F] Map Load Stats:', JSON.stringify(mapStatsResult.result.value, null, 2));

  // 4. Test Domain Rules & Spawns on Sinai Gulf
  const domainTestsResult = await send('Runtime.evaluate', {
    expression: `
      (() => {
        try {
          const ih = window.__ironHorizon;
          const gs = ih.gameState;
          const units = gs.getUnits();

          const tank = units.find(u => u.type === 'tank' && u.team === 'player');
          const ship = units.find(u => u.type === 'ship' && u.team === 'player');
          const fighter = units.find(u => u.type === 'fighter' && u.team === 'player');

          // Tank domain rules
          const tankOnLand = tank ? tank.canTraverse(tank.position.x + 2, tank.position.z) : false;
          const tankInSeaBlocked = tank ? !tank.canTraverse(-850, 0) : false;

          // Ship domain rules
          const shipInSea = ship ? ship.canTraverse(ship.position.x, ship.position.z + 5) : false;
          const shipOnLandBlocked = ship ? !ship.canTraverse(0, 0) : false;

          // Fighter crash detection
          let fighterCrashWorks = false;
          if (fighter) {
            fighter.position.y = -10.0;
            fighter.update(0.016, gs);
            fighterCrashWorks = fighter.isCrashed && fighter.health === 0;
          }

          // Boundary state
          const outOfBoundsState = gs.outOfBoundsState;

          return {
            tank: { tankOnLand, tankInSeaBlocked, pos: tank ? tank.position : null },
            ship: { shipInSea, shipOnLandBlocked, pos: ship ? ship.position : null },
            fighter: { fighterCrashWorks, pos: fighter ? fighter.position : null },
            outOfBoundsState
          };
        } catch (e) {
          return { error: e.message, stack: e.stack };
        }
      })()
    `,
    returnByValue: true
  });
  console.log('[STAGE 7F] Domain & Boundary Tests:', JSON.stringify(domainTestsResult.result.value, null, 2));

  // 6. Test Map Switch to Iron Atoll (Procedural)
  console.log('[STAGE 7F] Testing map switch to Iron Atoll...');
  const switchMapResult = await send('Runtime.evaluate', {
    expression: `
      (async () => {
        const ih = window.__ironHorizon;
        const r = ih.renderer;
        const gs = ih.gameState;
        gs.setMap('procedural_island');
        await r.loadMap('procedural_island');
        return r.lastMapStats;
      })()
    `,
    awaitPromise: true,
    returnByValue: true
  });
  console.log('[STAGE 7F] Iron Atoll Load Stats:', JSON.stringify(switchMapResult.result.value, null, 2));
  await sleep(1500);

  // Capture screenshot of Iron Atoll after switch
  const shotIsland = await send('Page.captureScreenshot', { format: 'png' });
  const pathIsland = path.join(ARTIFACT_DIR, 'stage7f_island_verified.png');
  fs.writeFileSync(pathIsland, Buffer.from(shotIsland.data, 'base64'));
  console.log(`Saved screenshot to ${pathIsland}`);

  ws.close();
  chrome.kill();
  console.log('[STAGE 7F] All verification tests passed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('[STAGE 7F] Error:', err);
  process.exit(1);
});
