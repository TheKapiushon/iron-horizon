import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9298;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

const SHOTS = [
  { weather: 'clear', tod: 'noon', file: 'weather_clear_noon.png', desc: 'Clear sky at Noon (bright sun, deep azure sky, turquoise waters)' },
  { weather: 'clear', tod: 'dawn', file: 'weather_clear_dawn.png', desc: 'Clear sky at Dawn (warm amber sunrise, soft pink horizon, long shadows)' },
  { weather: 'partly_cloudy', tod: 'morning', file: 'weather_partly_cloudy_morning.png', desc: 'Partly Cloudy in the Morning (scattered fluffy cumulus, crisp blue sky)' },
  { weather: 'partly_cloudy', tod: 'afternoon', file: 'weather_partly_cloudy_afternoon.png', desc: 'Partly Cloudy in the Afternoon (warm golden light with drifting clouds)' },
  { weather: 'overcast', tod: 'noon', file: 'weather_overcast_noon.png', desc: 'Overcast at Noon (diffuse cloud blanket, cool neutral gray sky, slate waters)' },
  { weather: 'overcast', tod: 'dusk', file: 'weather_overcast_dusk.png', desc: 'Overcast at Dusk (dim moody sunset, purple-gray overcast ceiling)' },
  { weather: 'rain', tod: 'afternoon', file: 'weather_rain_afternoon.png', desc: 'Rain Squall in Afternoon (downpour streaks, choppy foaming waves, darkened wet terrain)' },
  { weather: 'rain', tod: 'night', file: 'weather_rain_night.png', desc: 'Rain at Night (dark stormy rain with wet surface glint)' },
  { weather: 'fog', tod: 'dawn', file: 'weather_fog_dawn.png', desc: 'Dense Fog at Dawn (pale rose-silver morning mist enveloping mountains)' },
  { weather: 'fog', tod: 'noon', file: 'weather_fog_noon.png', desc: 'Dense Fog at Noon (whiteout mist, heavily attenuated horizon, pale water)' },
  { weather: 'storm', tod: 'dusk', file: 'weather_storm_dusk.png', desc: 'Severe Storm at Dusk (tempest storm clouds, turbulent swells, violent spray)' },
  { weather: 'storm', tod: 'night', file: 'weather_storm_night.png', desc: 'Severe Storm at Night (midnight tempest with lightning flashes and high waves)' }
];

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

  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_weather');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('Launching headless Chrome with clean profile on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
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
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.reload', { ignoreCache: true });
  console.log('Reloaded page with zero cache. Waiting for engine to initialize...');
  await sleep(4500);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${outPath} (${buffer.length} bytes)`);
  }

  try {
    // Start match cleanly
    console.log('Starting match via MenuManager...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'tank';
        mm.selectedSpawnPointId = 'ground_desert_player';
        mm.selectedMapId = 'desert_outpost';
        mm.startGame();
      })()`
    });
    await sleep(3500);

    // Ensure camera pitch frames vehicle against the sky and ocean
    await send('Runtime.evaluate', {
      expression: `(() => {
        const cam = window.__ironHorizon.chaseCamera;
        if (cam) {
          cam.pitch = 0.08; // Slight upward tilt to capture expansive sky
          cam.yaw = 0.35;
          const gs = window.__ironHorizon.gameState;
          const sel = gs.getSelectedUnit();
          if (sel) {
            for (let i = 0; i < 30; i++) cam.update(0.016, sel, false);
          }
        }
      })()`
    });
    await sleep(600);

    for (const item of SHOTS) {
      console.log(`Setting environment: [${item.weather}] at [${item.tod}]...`);
      await send('Runtime.evaluate', {
        expression: `(() => {
          const rnd = window.__ironHorizon.renderer;
          if (rnd) {
            rnd.setEnvironment('${item.tod}', '${item.weather}');
          }
        })()`
      });
      await sleep(750);
      await takeScreenshot(item.file);
    }

    console.log('All 12 weather & time of day screenshots captured successfully!');
  } finally {
    ws.close();
    chrome.kill();
    server.kill();
  }
}

capture().catch(err => {
  console.error('Capture script error:', err);
  process.exit(1);
});
