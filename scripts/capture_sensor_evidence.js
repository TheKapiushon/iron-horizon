import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5218;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9318;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\641bbc20-aec2-4725-89fc-c88f03cda914';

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
    '--window-size=1920,1080',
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

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise(r => ws.onopen = r);

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

  console.log('Waiting 3s for game engine initialization...');
  await sleep(3000);

  // Helper to save screenshot both in workspace and in artifacts directory
  async function takeScreenshot(filename) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filename, buffer);
    if (fs.existsSync(ARTIFACTS_DIR)) {
      fs.writeFileSync(path.join(ARTIFACTS_DIR, filename), buffer);
    }
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  // 1. Start match with Fighter and capture Sensor Tracks + Debug Overlay
  console.log('Scene 1: Fighter Flight with Sensor Tracks & Debug Overlay [O]...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      if (window.__ih_app) {
        window.__ih_app.matchConfig = {
          playerFaction: 'usa',
          enemyFaction: 'russia',
          selectedVehicle: 'f-22',
          mapId: 'sinai_gulf',
          weather: 'clear',
          timeOfDay: 'noon',
          difficulty: 'medium'
        };
        window.__ih_app.startMatch();
      }
    })()`
  });
  await sleep(2500);

  // Toggle Sensor Debug Overlay [O] and populate tracks
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.directControlHud) {
        app.directControlHud.sensorDebugVisible = true;
        if (app.directControlHud.sensorDebugEl) {
          app.directControlHud.sensorDebugEl.style.display = 'block';
        }
      }
    })()`
  });
  await sleep(800);
  await takeScreenshot('sensor_fighter_radar_tracks.png');

  // 2. Radar Lock on Target (KeyT)
  console.log('Scene 2: Fighter Radar Lock Acquired with Seeker Ring...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.playerUnit) {
        const u = app.playerUnit;
        u.lockState = 'locked';
        u.lockedTargetId = 'enemy_mig29_1';
        u.lockProgress = 1.0;
        if (u.weapons && u.weapons[1]) {
          u.weapons[1].lockedTargetId = 'enemy_mig29_1';
        }
      }
    })()`
  });
  await sleep(600);
  await takeScreenshot('sensor_radar_lock_acquired.png');

  // 3. Fighter RWR Threat Warning & Radar Lock Alert from Hostile SAM
  console.log('Scene 3: Fighter RWR Alert from Enemy SAM Lock...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.playerUnit) {
        const u = app.playerUnit;
        u.radarLocks = [{
          sourceId: 'enemy_s400_battery',
          sourceType: 's-400',
          distance: 185,
          relBearingDeg: 35,
          relBearingRad: (35 * Math.PI) / 180,
          lockState: 'locked',
          isSam: true
        }];
        u.rwrContacts = [{
          id: 'enemy_s400_battery',
          sourceType: 's-400',
          domain: 'land',
          isSam: true,
          bearingDeg: 35,
          distance: 185,
          signalStrength: 0.95,
          isLocking: true
        }];
        u.rwrThreatWarning = true;
        u.rwrLockWarning = true;
      }
    })()`
  });
  await sleep(600);
  await takeScreenshot('sensor_rwr_threat_warning.png');

  // 4. Strategic Bomber Ground-Search Radar & Designation
  console.log('Scene 4: Strategic Bomber Ground Radar & Ground Target Designation...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app) {
        app.matchConfig = {
          playerFaction: 'usa',
          enemyFaction: 'russia',
          selectedVehicle: 'b-52',
          mapId: 'sinai_gulf',
          weather: 'clear',
          timeOfDay: 'noon',
          difficulty: 'medium'
        };
        app.startMatch();
      }
    })()`
  });
  await sleep(2500);

  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.playerUnit) {
        const u = app.playerUnit;
        u.designatedGroundTargetId = 't90_column_lead';
        u.designatedGroundPos = { x: 120, y: 15, z: 280 };
        u.lockState = 'locked';
        u.lockedTargetId = 't90_column_lead';
        u.radarTracks = [
          { id: 't90_column_lead', type: 't-90m', domain: 'land', distance: 185, bearingDeg: 12, isStealth: false },
          { id: 'pantsir_air_def', type: 'pantsir_s1', domain: 'land', distance: 220, bearingDeg: -8, isStealth: false },
          { id: 'command_bunker', type: 'structure_bunker', domain: 'land', distance: 290, bearingDeg: 4, isStealth: false }
        ];
        if (app.directControlHud) {
          app.directControlHud.sensorDebugVisible = true;
          if (app.directControlHud.sensorDebugEl) {
            app.directControlHud.sensorDebugEl.style.display = 'block';
          }
        }
      }
    })()`
  });
  await sleep(800);
  await takeScreenshot('sensor_bomber_ground_radar_designation.png');

  // 5. SAM Air Defense Radar Scope & Emission Toggle
  console.log('Scene 5: SAM Radar Scope & Emission Silence Toggle...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app) {
        app.matchConfig = {
          playerFaction: 'russia',
          enemyFaction: 'usa',
          selectedVehicle: 's-400',
          mapId: 'sinai_gulf',
          weather: 'clear',
          timeOfDay: 'noon',
          difficulty: 'medium'
        };
        app.startMatch();
      }
    })()`
  });
  await sleep(2500);

  await send('Runtime.evaluate', {
    expression: `(() => {
      const app = window.__ih_app;
      if (app && app.playerUnit) {
        const u = app.playerUnit;
        u.radarTargetId = 'f15_strike_flight';
        u.lockState = 'locked';
        u.samLockTimer = 2.5;
        u.radarLocks = [{
          sourceId: 'f15_strike_flight',
          sourceType: 'f-15',
          distance: 195,
          relBearingDeg: 15,
          lockState: 'searching',
          isSam: false
        }];
        if (app.directControlHud) {
          app.directControlHud.sensorDebugVisible = true;
          if (app.directControlHud.sensorDebugEl) {
            app.directControlHud.sensorDebugEl.style.display = 'block';
          }
        }
      }
    })()`
  });
  await sleep(800);
  await takeScreenshot('sensor_sam_radar_scope_active.png');

  console.log('All sensor evidence screenshots captured successfully!');
  chrome.kill();
  server.kill();
  process.exit(0);
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
