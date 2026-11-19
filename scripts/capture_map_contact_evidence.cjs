const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9299;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('Connecting to dev server on port', PORT);
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_contact');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/?maplab=1`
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
    chrome.kill();
    throw new Error('Failed to connect to Chrome debug port');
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

  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('WebSocket connected to Chrome DevTools');

  await send('Page.enable');
  await send('Runtime.enable');

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  console.log('Waiting for MapLab to initialize and load GLB terrain...');
  await sleep(4000);

  // 1. Map Lab Shoreline Cross-Section View
  await send('Runtime.evaluate', {
    expression: `
      if (window.__ironHorizon && window.__ironHorizon.mapLab) {
        window.__ironHorizon.mapLab.setViewMode('cross-section');
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('shoreline_cross_section_aligned.png');

  // 2. Map Lab Top-Down Tactical View
  await send('Runtime.evaluate', {
    expression: `
      if (window.__ironHorizon && window.__ironHorizon.mapLab) {
        window.__ironHorizon.mapLab.setViewMode('top-down');
      }
    `
  });
  await sleep(1000);
  await takeScreenshot('shoreline_topdown_tactical.png');

  // 3. Switch to Fortress Island to show multi-map alignment
  await send('Runtime.evaluate', {
    expression: `
      if (window.__ironHorizon && window.__ironHorizon.mapLab) {
        window.__ironHorizon.mapLab.loadMap('fortress_island').then(() => {
          window.__ironHorizon.mapLab.setViewMode('cross-section');
        });
      }
    `
  });
  await sleep(3500);
  await takeScreenshot('fortress_island_shoreline_cross_section.png');

  // 4. Navigate to Main Game to capture Tank on slope, Ship at waterline, and Minimap
  console.log('Navigating to in-game match to capture Tank and Ship evidence...');
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await sleep(4000);

  // Spawn a tank on slope and position camera
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (!game || !game.gameState) return;
        const gs = game.gameState;
        // Find player tank
        let tank = gs.units.find(u => u.team === 'player' && (u.type === 'tank' || u.unitClass === 'tank'));
        if (!tank) {
          // If player isn't a tank, find any tank
          tank = gs.units.find(u => u.type === 'tank' || u.unitClass === 'tank');
        }
        if (tank && game.renderer && game.renderer.camera) {
          // Position tank on a known slope
          tank.x = -1200;
          tank.z = 1300;
          tank.updateGroundMovement(0.016);
          // Focus camera right near the tracks
          const cam = game.renderer.camera;
          cam.position.set(tank.x + 18, tank.y + 6, tank.z + 18);
          cam.lookAt(tank.x, tank.y + 2, tank.z);
        }
      })()
    `
  });
  await sleep(1500);
  await takeScreenshot('tank_ground_contact_slope.png');

  // Spawn / inspect ship at waterline
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (!game || !game.gameState) return;
        const gs = game.gameState;
        const ship = gs.units.find(u => u.type === 'ship' || u.unitClass === 'ship');
        if (ship && game.renderer && game.renderer.camera) {
          const cam = game.renderer.camera;
          cam.position.set(ship.x + 80, ship.y + 25, ship.z + 80);
          cam.lookAt(ship.x, ship.y + 5, ship.z);
        }
      })()
    `
  });
  await sleep(1500);
  await takeScreenshot('ship_waterline_draft.png');

  // Capture Tactical Minimap at t=0 showing faction separation
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (game && game.tacticalMap) {
          game.tacticalMap.show();
        }
      })()
    `
  });
  await sleep(1000);
  await takeScreenshot('faction_spacing_minimap_t0.png');

  ws.close();
  chrome.kill();
  console.log('All contact and alignment screenshots captured successfully!');
}

capture().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
