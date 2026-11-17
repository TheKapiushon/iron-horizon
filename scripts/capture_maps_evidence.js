import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5173/';
const DEBUG_PORT = 9414;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\758a5e6f-e4ad-4c93-8aac-0b6435c482ce';
const TEMP_USER_DATA = 'D:\\temp\\chrome_user_data_maps';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  if (!fs.existsSync(TEMP_USER_DATA)) {
    fs.mkdirSync(TEMP_USER_DATA, { recursive: true });
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${TEMP_USER_DATA}`,
    '--disable-cache',
    '--window-size=1920,1080',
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
  console.log('Connected to Chrome CDP WebSocket');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      console.error('Eval error for', expression, res.exceptionDetails);
    }
    return res.result ? res.result.value : null;
  }

  async function saveScreenshot(filename, desc) {
    console.log(`Capturing ${desc}...`);
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    const buf = Buffer.from(data, 'base64');
    const localPath = path.join('D:\\IronHorizon', filename);
    const artifactPath = path.join(ARTIFACTS_DIR, filename);

    fs.writeFileSync(localPath, buf);
    if (fs.existsSync(ARTIFACTS_DIR)) {
      fs.writeFileSync(artifactPath, buf);
    }
    console.log(`Saved screenshot: ${filename} (${buf.length} bytes) to ${artifactPath}`);
  }

  // Wait for game app initialization
  await sleep(2500);

  const isReady = await evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.renderer)`);
  console.log('Game initialized in browser:', isReady);

  const benchmarks = [];

  const mapList = [
    { id: 'desert_outpost', name: 'Sinai Gulf', shot: 'map_desert_outpost.png', camPos: { x: -420, y: 75, z: 250 } },
    { id: 'industrial_airbase', name: 'Industrial Airbase', shot: 'map_industrial_airbase.png', camPos: { x: -300, y: 60, z: -100 } },
    { id: 'fortress_island', name: 'Fortress Island', shot: 'map_fortress_island.png', camPos: { x: 350, y: 80, z: 450 } },
    { id: 'golden_city', name: 'Golden City Waterfront', shot: 'map_golden_city.png', camPos: { x: 200, y: 40, z: -150 } },
    { id: 'sector_78', name: 'Sector 78 Outpost', shot: 'map_sector_78.png', camPos: { x: -280, y: 55, z: -100 } },
    { id: 'sea_cave', name: 'Umanose Sea Arches', shot: 'map_sea_cave.png', camPos: { x: 50, y: 75, z: -300 } },
    { id: 'procedural_island', name: 'Iron Atoll', shot: 'map_procedural_island.png', camPos: { x: 0, y: 70, z: 120 } }
  ];

  for (const m of mapList) {
    console.log(`\nBenchmarking & Rendering Map: ${m.name} (${m.id})...`);

    const result = await evaluate(`
      (async () => {
        const app = window.__ironHorizon;
        if (!app) return { error: 'No app' };

        const t0 = performance.now();
        const memBefore = performance.memory ? performance.memory.usedJSHeapSize : 0;

        app.gameState.setMap('${m.id}');
        if (app.renderer && app.renderer.loadMap) {
          await app.renderer.loadMap('${m.id}');
        }

        const t1 = performance.now();
        const memAfter = performance.memory ? performance.memory.usedJSHeapSize : 0;

        if (app.renderer && app.renderer.camera) {
          app.renderer.camera.position.set(${m.camPos.x}, ${m.camPos.y}, ${m.camPos.z});
          app.renderer.camera.lookAt(${m.camPos.x * 0.5}, 15, ${m.camPos.z * 0.5});
          app.renderer.camera.updateProjectionMatrix();
        }

        const mm = document.getElementById('main-menu');
        if (mm) mm.style.display = 'none';
        const ms = document.getElementById('match-setup-modal');
        if (ms) ms.style.display = 'none';
        const ss = document.getElementById('spawn-selection-modal');
        if (ss) ss.style.display = 'none';

        return {
          mapId: '${m.id}',
          loadTimeMs: (t1 - t0).toFixed(2),
          heapUsedMB: (memAfter / (1024 * 1024)).toFixed(2),
          heapDeltaMB: ((memAfter - memBefore) / (1024 * 1024)).toFixed(2)
        };
      })()
    `);

    console.log(`  Map ${m.id} loaded in ${result.loadTimeMs} ms | Heap: ${result.heapUsedMB} MB (Delta: ${result.heapDeltaMB} MB)`);
    benchmarks.push({ ...m, ...result });

    await sleep(600);
    await saveScreenshot(m.shot, `In-Game 3D View of ${m.name} (${m.id})`);
  }

  // 8. Capture Tactical Spawn Selector Overview
  console.log('\nCapturing Tactical Spawn Selector Overview...');
  await evaluate(`
    if (window.__ironHorizon && window.__ironHorizon.menuManager) {
      window.__ironHorizon.menuManager._selectMap('desert_outpost');
      window.__ironHorizon.menuManager.showSpawnSelection({
        vehicleType: 'fighter'
      });
    }
  `);
  await sleep(1000);
  await saveScreenshot('map_tactical_spawn_selection.png', 'Tactical Spawn Selection Screen with Bases, Threats, and Grid');

  fs.writeFileSync('D:\\IronHorizon\\scripts\\maps_benchmark_results.json', JSON.stringify(benchmarks, null, 2));
  console.log('\nBenchmark Results Saved to scripts/maps_benchmark_results.json');

  chrome.kill();
  console.log('Capture finished successfully.');
}

capture().catch(err => {
  console.error('Capture failed:', err);
  process.exit(1);
});
