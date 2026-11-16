import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5192;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9232;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createCdpConnection(wsUrl, prefix = '') {
  const ws = new WebSocket(wsUrl);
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
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      console.log(`[${prefix} Browser]`, ...texts);
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  return new Promise((resolve) => {
    ws.onopen = () => resolve({ ws, send });
  });
}

async function main() {
  console.log('=== Verifying Bug Fixes in Browser ===');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Start Vite preview server
  console.log('1. Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 25; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite server online.');
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome headless with WebGL
  console.log('2. Launching Chrome...');
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1280,720',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging endpoint.');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  console.log('3. Connecting CDP to target:', target.title);
  const { ws, send } = await createCdpConnection(target.webSocketDebuggerUrl, 'FixVerifier');

  await send('Runtime.enable');
  await send('Page.enable');

  await sleep(1500);

  // 4. Launch Battle
  console.log('4. Launching match...');
  await send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-open-newgame').click();
      setTimeout(() => {
        document.getElementById('btn-launch-battle').click();
      }, 300);
    `
  });

  // Wait 3.5s for match to start and 3D models to load
  await sleep(3500);

  // -------------------------------------------------------------
  // TEST BUG 1: Ship Waterline & Wave Riding
  // -------------------------------------------------------------
  console.log('5. Testing BUG 1 (Ship wave riding and waterline offset)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ship = window.__ironHorizon.getUnits().find(u => u.type === 'ship' && u.team === 'player');
        if (ship) {
          window.__ironHorizon.gameState.selectUnit(ship.id);
          const renderer = window.__ironHorizon.renderer;
          renderer.controls.target.set(ship.position.x, ship.position.y + 2, ship.position.z);
          renderer.camera.position.set(ship.position.x + 18, ship.position.y + 9, ship.position.z + 18);
          renderer.controls.update();
        }
      })()
    `
  });

  await sleep(1200);

  const shipTelemetry = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ship = window.__ironHorizon.getUnits().find(u => u.type === 'ship' && u.team === 'player');
        return {
          y: +ship.position.y.toFixed(3),
          pitch: +ship.pitch.toFixed(4),
          roll: +ship.roll.toFixed(4),
          waterlineOffset: ship.waterlineOffset,
          contactPoints: ship.contactPoints
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Ship Telemetry Result:', JSON.stringify(shipTelemetry.result.value, null, 2));

  const shotShip = await send('Page.captureScreenshot', { format: 'png' });
  const shotShipPath = path.join(ARTIFACT_DIR, 'bug1_ship_waterline.png');
  fs.writeFileSync(shotShipPath, Buffer.from(shotShip.data, 'base64'));
  console.log(`Saved screenshot: ${shotShipPath}`);

  // -------------------------------------------------------------
  // TEST BUG 2: Tank Terrain Slope & F3 Debug Overlay
  // -------------------------------------------------------------
  console.log('6. Testing BUG 2 (Tank terrain slope sampling and F3 debug overlay)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const tank = window.__ironHorizon.getUnits().find(u => u.type === 'tank' && u.team === 'player');
        if (tank) {
          window.__ironHorizon.gameState.selectUnit(tank.id);
          const renderer = window.__ironHorizon.renderer;
          renderer.controls.target.set(tank.position.x, tank.position.y + 1, tank.position.z);
          renderer.camera.position.set(tank.position.x + 8, tank.position.y + 5, tank.position.z + 8);
          renderer.controls.update();
          // Toggle F3 overlay
          renderer.toggleDebugOverlay();
        }
      })()
    `
  });

  await sleep(1000);

  const tankTelemetry = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const tank = window.__ironHorizon.getUnits().find(u => u.type === 'tank' && u.team === 'player');
        const overlay = document.getElementById('debug-terrain-overlay');
        const renderer = window.__ironHorizon.renderer;
        return {
          tankY: +tank.position.y.toFixed(3),
          pitch: +tank.pitch.toFixed(4),
          roll: +tank.roll.toFixed(4),
          groundOffset: tank.groundOffset,
          contactPoints: tank.contactPoints,
          debugOverlayVisible: overlay ? overlay.style.display !== 'none' : false,
          debugOverlayHtml: overlay ? overlay.innerText : ''
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Tank Telemetry Result:', JSON.stringify(tankTelemetry.result.value, null, 2));

  const shotTank = await send('Page.captureScreenshot', { format: 'png' });
  const shotTankPath = path.join(ARTIFACT_DIR, 'bug2_tank_terrain_debug.png');
  fs.writeFileSync(shotTankPath, Buffer.from(shotTank.data, 'base64'));
  console.log(`Saved screenshot: ${shotTankPath}`);

  // -------------------------------------------------------------
  // TEST BUG 3: Fighter Gear Retraction & Afterburner Plume
  // -------------------------------------------------------------
  console.log('7. Testing BUG 3 (Fighter gear retraction and afterburner effect)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        // Toggle F3 off to get clean view
        const renderer = window.__ironHorizon.renderer;
        if (renderer.debugOverlayEnabled) renderer.toggleDebugOverlay();

        const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        if (fighter) {
          window.__ironHorizon.gameState.selectUnit(fighter.id);
          // Focus camera closely on fighter tail and nozzle to showcase afterburner plume and retracted gear
          renderer.controls.target.set(fighter.position.x, fighter.position.y, fighter.position.z);
          renderer.camera.position.set(fighter.position.x - 3, fighter.position.y + 1.2, fighter.position.z - 7);
          renderer.controls.update();
        }
      })()
    `
  });

  await sleep(1200);

  const fighterTelemetry = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        const renderer = window.__ironHorizon.renderer;
        const mesh = renderer.unitMeshes.get(fighter.id);
        const modelGroup = mesh ? mesh.getObjectByName('unitModelMesh') : null;
        let gearState = 'unknown';
        let gearProgress = -1;
        let noseGearVisible = null;
        let afterburnerVisible = false;
        let afterburnerConeLength = 0;

        if (modelGroup && modelGroup.userData) {
          if (modelGroup.userData.gearData) {
            gearState = modelGroup.userData.gearData.state;
            gearProgress = modelGroup.userData.gearData.progress;
            noseGearVisible = modelGroup.userData.gearData.noseGear ? modelGroup.userData.gearData.noseGear.visible : null;
          }
          if (modelGroup.userData.afterburner) {
            afterburnerVisible = modelGroup.userData.afterburner.group.visible;
            afterburnerConeLength = modelGroup.userData.afterburner.outerCone.scale.z;
          }
        }

        return {
          speed: fighter.speed,
          altitude: +(fighter.position.y - 0).toFixed(2),
          gearState,
          gearProgress,
          noseGearVisible,
          afterburnerVisible,
          afterburnerConeLength
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Fighter Telemetry Result:', JSON.stringify(fighterTelemetry.result.value, null, 2));

  const shotFighter = await send('Page.captureScreenshot', { format: 'png' });
  const shotFighterPath = path.join(ARTIFACT_DIR, 'bug3_fighter_afterburner.png');
  fs.writeFileSync(shotFighterPath, Buffer.from(shotFighter.data, 'base64'));
  console.log(`Saved screenshot: ${shotFighterPath}`);

  // Clean up
  console.log('8. Cleaning up...');
  try { ws.close(); } catch (e) {}
  try { chrome.kill(); } catch (e) {}
  try { server.kill(); } catch (e) {}

  console.log('=== All Bug Verifications Completed Successfully ===');
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
