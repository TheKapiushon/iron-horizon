import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5176;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9222;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\58f76eb7-1402-4266-895b-87ed2d8a805b';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('1. Starting Vite preview server...');
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', data => console.log('[Vite stdout]:', data.toString().trim()));
  server.stderr.on('data', data => console.error('[Vite stderr]:', data.toString().trim()));

  // Wait for server to come online
  for (let i = 0; i < 20; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite preview server is ready.');
        break;
      }
    } catch (e) {}
  }

  console.log('2. Launching Headless Chrome with WebGL...');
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

  chrome.on('error', err => console.error('Chrome error:', err));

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
    console.error('Failed to connect to Chrome CDP.');
    chrome.kill();
    server.kill();
    process.exit(1);
  }

  console.log('Connected to Chrome target:', versionData.title);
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

  await new Promise(resolve => ws.onopen = resolve);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');

  async function evaluate(code) {
    const res = await send('Runtime.evaluate', {
      expression: code,
      returnByValue: true,
      awaitPromise: true
    });
    return res.result.value;
  }

  async function takeScreenshot(fileName) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const targetPath = path.join(ARTIFACT_DIR, fileName);
    fs.writeFileSync(targetPath, Buffer.from(shot.data, 'base64'));
    console.log(`Saved screenshot: ${targetPath}`);
    return targetPath;
  }

  // Warmup and load
  console.log('3. Warming up scene and simulation...');
  await sleep(2500);

  // Initial Scene Overview Screenshot
  await takeScreenshot('stage2_initial_overview.png');

  // Test Unit Selection & Stats
  const initialUnits = await evaluate(`(() => {
    const units = window.__ironHorizon.getUnits();
    return units.map(u => ({
      id: u.id,
      type: u.type,
      team: u.team,
      domain: u.domain,
      hp: u.health,
      speed: u.speed,
      pos: u.position
    }));
  })()`);
  console.log('Initial Units loaded in simulation:', JSON.stringify(initialUnits, null, 2));

  // TEST 1: Fighter continuous movement & minimum speed check
  console.log('\n--- TEST 1: Fighter Flight & MinSpeed ---');
  await evaluate(`(() => {
    const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
    window.__ironHorizon.selectUnit(fighter.id);
    fighter.moveTo(25, -25);
  })()`);

  await sleep(1500);
  const fighterStatus = await evaluate(`(() => {
    const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
    return {
      speed: fighter.speed,
      minSpeed: fighter.minSpeed,
      pos: fighter.position,
      cannotStopVerified: fighter.speed >= fighter.minSpeed && fighter.minSpeed > 0
    };
  })()`);
  console.log('Fighter status:', fighterStatus);
  await takeScreenshot('stage2_fighter_flight.png');

  // TEST 2: Tank Land-Only rule (attempt move into deep sea)
  console.log('\n--- TEST 2: Tank Land-Only Boundary Rule ---');
  await evaluate(`(() => {
    const tank = window.__ironHorizon.getUnits().find(u => u.type === 'tank' && u.team === 'player');
    window.__ironHorizon.selectUnit(tank.id);
    // Order tank into deep sea outside the island (at 85, 85)
    tank.moveTo(85, 85);
  })()`);

  console.log('Simulating tank approaching sea edge for 3.5 seconds...');
  await sleep(3500);

  const tankStatus = await evaluate(`(() => {
    const tank = window.__ironHorizon.getUnits().find(u => u.type === 'tank' && u.team === 'player');
    const terrain = window.__ironHorizon.getTerrainAt(tank.position.x, tank.position.z);
    return {
      pos: tank.position,
      terrainType: terrain.type,
      isStillOnLand: terrain.type === 'land',
      speed: tank.speed
    };
  })()`);
  console.log('Tank status after trying to enter sea:', tankStatus);
  await takeScreenshot('stage2_tank_border_slide.png');

  // TEST 3: Ship Sea-Only rule (attempt move into central land island)
  console.log('\n--- TEST 3: Ship Sea-Only Boundary Rule ---');
  await evaluate(`(() => {
    const ship = window.__ironHorizon.getUnits().find(u => u.type === 'ship' && u.team === 'player');
    window.__ironHorizon.selectUnit(ship.id);
    // Order ship into the center of island (0, 0)
    ship.moveTo(0, 0);
  })()`);

  console.log('Simulating ship approaching land coast for 3.5 seconds...');
  await sleep(3500);

  const shipStatus = await evaluate(`(() => {
    const ship = window.__ironHorizon.getUnits().find(u => u.type === 'ship' && u.team === 'player');
    const terrain = window.__ironHorizon.getTerrainAt(ship.position.x, ship.position.z);
    return {
      pos: ship.position,
      terrainType: terrain.type,
      isStillAtSea: terrain.type === 'sea',
      speed: ship.speed
    };
  })()`);
  console.log('Ship status after trying to enter land:', shipStatus);
  await takeScreenshot('stage2_ship_coast_slide.png');

  // Teardown
  console.log('\nTests finished successfully. Closing browser and server...');
  ws.close();
  chrome.kill();
  server.kill();

  const success = fighterStatus.cannotStopVerified && tankStatus.isStillOnLand && shipStatus.isStillAtSea;
  console.log('Final Verification Status:', success ? 'ALL PASS ✓' : 'FAIL ✗');
  process.exit(success ? 0 : 1);
}

main().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
