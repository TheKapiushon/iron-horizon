import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9296;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Preview server ready at', URL);
        break;
      }
    } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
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
  await sleep(4000);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    const localPath = path.join('D:\\IronHorizon', filename);
    fs.writeFileSync(outPath, buffer);
    fs.writeFileSync(localPath, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  try {
    // 1. Start match directly with Fighter
    console.log('Starting match directly with Fighter...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const app = window.__ironHorizon;
        if (!app) return 'NO_APP';
        // Hide menus and start game
        const menuEl = document.getElementById('screen-main-menu');
        if (menuEl) menuEl.classList.add('hidden');
        const hudEl = document.getElementById('direct-control-hud');
        if (hudEl) hudEl.classList.remove('hidden');

        // Spawn player fighter in air
        const fighter = app.respawnPlayer('fighter');
        fighter.position.x = 0;
        fighter.position.y = 80;
        fighter.position.z = -100;
        fighter.speed = 35;
        fighter.heading = 0;

        // Activate targeting pod view with white-hot thermal shader
        const cam = app.chaseCamera;
        if (cam) {
          cam.setPodView(true, fighter);
          cam.setPodZoomStep(1); // 4x zoom
          cam.slewPodGimbal(0.1, -0.25); // Gimbal pointing down towards ground
          cam.podLockedPos = { x: 40, y: 0, z: 80 };
          fighter.designatedGroundPos = { x: 40, y: 0, z: 80 };
        }
        return 'POD_READY';
      })()`
    });
    await sleep(2000);

    // Capture FLIR / Targeting Pod Screenshot
    console.log('Capturing FLIR Targeting Pod view...');
    await takeScreenshot('stage_targeting_pod_flir.png');

    // 2. Switch to Ship & Open Tab Tactical Map
    console.log('Switching to Frigate & opening Tab Tactical Map...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const app = window.__ironHorizon;
        if (!app) return;
        const cam = app.chaseCamera;
        if (cam) cam.setPodView(false);

        // Respawn player as Ship
        const ship = app.respawnPlayer('ship');
        ship.position.x = 300;
        ship.position.y = 0.45;
        ship.position.z = 500;
        ship.speed = 6;

        // Open Tab Tactical Map
        const tacMap = app.tacticalMap;
        if (tacMap) {
          tacMap.open(app.gameState, ship);
          // Designate target
          const mapData = app.gameState.getTacticalMapData();
          if (mapData && mapData.structures && mapData.structures.length > 0) {
            tacMap.toggleTarget({
              id: mapData.structures[0].id,
              type: 'structure',
              name: mapData.structures[0].name || 'Enemy Radar Facility',
              nameFa: 'تاسیسات رادار دشمن',
              position: { ...mapData.structures[0].position }
            });
          }
        }
        return 'TAC_MAP_READY';
      })()`
    });
    await sleep(1500);

    // Capture Tab Tactical Map Screenshot
    console.log('Capturing Tab Tactical Map...');
    await takeScreenshot('stage_tactical_map_strike.png');

    // 3. Launch Cruise Missile and engage Missile Tracking Camera
    console.log('Launching Cruise Missile & engaging Weapon Camera...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const app = window.__ironHorizon;
        if (!app) return;
        const tacMap = app.tacticalMap;
        const ship = app.getSelectedUnit();
        if (tacMap && tacMap.isOpen()) {
          tacMap.launchSalvo();
        }

        // Activate missile tracking camera
        const cam = app.chaseCamera;
        if (cam) {
          cam.setMissileCamHold(true, app.gameState, ship);
        }
        return 'MISSILE_CAM_READY';
      })()`
    });
    await sleep(2500);

    // Capture Missile Chase Cam Screenshot
    console.log('Capturing Missile Chase Camera...');
    await takeScreenshot('stage_missile_chase_cam.png');

    console.log('All screenshots captured successfully!');
  } catch (err) {
    console.error('Error during capture:', err);
  } finally {
    try {
      ws.close();
      chrome.kill();
      server.kill();
    } catch (e) {}
    process.exit(0);
  }
}

capture().catch(err => {
  console.error('Fatal capture error:', err);
  process.exit(1);
});
