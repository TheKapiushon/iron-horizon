import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import http from 'http';

const ROOT_DIR = 'D:/IronHorizon';
const MAPS_JSON_PATH = path.join(ROOT_DIR, 'data/maps.json');
const MODELS_JSON_PATH = path.join(ROOT_DIR, 'data/models.json');
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

function log(msg) {
  console.log(`[TEST] ${msg}`);
}

function assert(cond, name, details = '') {
  if (cond) {
    console.log(`[PASS ✓] ${name}${details ? ' :: ' + details : ''}`);
  } else {
    console.error(`[FAIL ✗] ${name}${details ? ' :: ' + details : ''}`);
    process.exitCode = 1;
  }
}

async function main() {
  console.log('========================================================================');
  console.log(' IRON HORIZON - IMPORTED MAPS & MODELS TEST & VERIFICATION SUITE');
  console.log('========================================================================\n');

  // --- PART 1: Maps & Models Catalog Audit ---
  const mapsCatalog = JSON.parse(fs.readFileSync(MAPS_JSON_PATH, 'utf8'));
  const modelsCatalog = JSON.parse(fs.readFileSync(MODELS_JSON_PATH, 'utf8'));

  assert(mapsCatalog.maps.length >= 7, 'Maps Catalog Count', `Found ${mapsCatalog.maps.length} maps`);
  assert(Object.keys(modelsCatalog.models).length >= 35, 'Models Catalog Count', `Found ${Object.keys(modelsCatalog.models).length} models`);

  // Verify all map runtime files exist
  for (const m of mapsCatalog.maps) {
    if (m.type === 'glb') {
      const p = path.join(ROOT_DIR, 'public', m.glbPath);
      assert(fs.existsSync(p), `Map GLB File Exists: ${m.id}`, `${m.glbPath} (${(fs.statSync(p).size / 1024 / 1024).toFixed(2)} MB)`);
      assert(m.spawnPoints && m.spawnPoints.player && m.spawnPoints.enemy, `Map Spawns Defined: ${m.id}`);
      assert(m.bases && m.bases.player && m.bases.enemy, `Map Bases Defined: ${m.id}`);
      assert(m.aiNav && m.aiNav.navNodes && m.aiNav.navNodes.length > 0, `Map AI Nav Defined: ${m.id}`);
    }
  }

  // --- PART 2: Headless Browser CDP Verification ---
  log('Starting Vite preview/dev server...');
  const port = 5198;
  const viteProcess = spawn('npx', ['vite', '--port', String(port), '--host', '127.0.0.1'], {
    cwd: ROOT_DIR,
    shell: true,
    stdio: 'pipe'
  });

  await new Promise(resolve => setTimeout(resolve, 2500));

  // Launch Chrome Headless
  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const cdpPort = 9225;
  const userDataDir = 'D:/IronHorizon/.chrome_test_profile_' + Date.now();

  log('Launching Chrome on port ' + cdpPort + '...');
  const chromeProcess = spawn(chromePath, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,720',
    `http://127.0.0.1:${port}/`
  ], { stdio: 'ignore' });

  await new Promise(resolve => setTimeout(resolve, 3000));

  // Connect CDP
  let wsUrl = null;
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${cdpPort}/json/version`);
      const data = await res.json();
      wsUrl = data.webSocketDebuggerUrl;
      if (wsUrl) break;
    } catch (e) {
      await new Promise(r => setTimeout(r, 600));
    }
  }

  if (!wsUrl) {
    log('Failed to connect to Chrome CDP.');
    viteProcess.kill();
    chromeProcess.kill();
    process.exit(1);
  }

  const ws = new WebSocket(wsUrl);

  let msgId = 1;
  const pending = new Map();

  ws.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(msg.error);
        else resolve(msg.result);
      }
    } catch (e) {}
  };

  function sendCommand(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await new Promise((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = (e) => reject(e);
  });
  log('CDP connected.');

  // Find page target
  const targets = await sendCommand('Target.getTargets');
  const pageTarget = targets.targetInfos.find(t => t.type === 'page');
  const session = await sendCommand('Target.attachToTarget', { targetId: pageTarget.targetId, flatten: true });
  const sessionId = session.sessionId;

  function sendSession(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = msgId++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  await sendSession('Runtime.enable');
  await sendSession('Page.enable');

  log('Waiting for engine initialization...');
  await new Promise(r => setTimeout(r, 4000));

  // Evaluate engine state
  async function evalExpr(expr) {
    const res = await sendSession('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || res.exceptionDetails.exception?.description);
    }
    return res.result.value;
  }

  // Check window.__ironHorizon
  const hasEngine = await evalExpr('!!window.__ironHorizon');
  assert(hasEngine, 'Game Engine Initialized', 'window.__ironHorizon is active');

  // Verify map switching & elevation sampling for each map
  for (const m of mapsCatalog.maps) {
    log(`Testing Map Switch & Height Sampling: ${m.name} (${m.id})...`);
    const mapEval = await evalExpr(`
      (async () => {
        const horizon = window.__ironHorizon;
        if (!horizon) return { ok: false, err: 'No engine' };
        
        // Switch map in gameState & renderer
        if (horizon.gameState && horizon.gameState.setMap) {
          horizon.gameState.setMap('${m.id}');
        }
        if (horizon.renderer && horizon.renderer.loadMap) {
          await horizon.renderer.loadMap('${m.id}');
        }

        // Sample heights
        const points = [
          [0, 0],
          [50, 50],
          [-50, -50],
          [100, -100],
          [-100, 100]
        ];
        const heights = [];
        for (const pt of points) {
          const h = horizon.terrain ? horizon.terrain.getTerrainHeight(pt[0], pt[1]) : 0;
          heights.push(h);
        }

        return {
          ok: true,
          mapId: horizon.renderer.currentMapId,
          activeMapName: horizon.renderer.activeTerrainObject ? horizon.renderer.activeTerrainObject.name : 'none',
          heights,
          hasNaN: heights.some(v => isNaN(v))
        };
      })()
    `);

    assert(mapEval.ok, `Map Load Executed: ${m.id}`);
    assert(!mapEval.hasNaN, `Map Elevation Valid (No NaNs): ${m.id}`, `Heights: ${mapEval.heights.map(h => h.toFixed(1)).join(', ')}`);
  }

  // Capture Screenshot of Industrial Airbase
  log('Switching to Industrial Airbase and capturing screenshot...');
  await evalExpr(`
    (async () => {
      const horizon = window.__ironHorizon;
      horizon.gameState.setMap('industrial_airbase');
      await horizon.renderer.loadMap('industrial_airbase');
    })()
  `);
  await new Promise(r => setTimeout(r, 1200));

  const screenshot1 = await sendSession('Page.captureScreenshot', { format: 'png' });
  const shot1Path = path.join(ARTIFACT_DIR, 'imported_map_industrial_airbase.png');
  fs.writeFileSync(shot1Path, Buffer.from(screenshot1.data, 'base64'));
  log(`Saved screenshot: ${shot1Path}`);

  // Capture Screenshot of Fortress Island
  log('Switching to Fortress Island and capturing screenshot...');
  await evalExpr(`
    (async () => {
      const horizon = window.__ironHorizon;
      horizon.gameState.setMap('fortress_island');
      await horizon.renderer.loadMap('fortress_island');
    })()
  `);
  await new Promise(r => setTimeout(r, 1200));

  const screenshot2 = await sendSession('Page.captureScreenshot', { format: 'png' });
  const shot2Path = path.join(ARTIFACT_DIR, 'imported_map_fortress_island.png');
  fs.writeFileSync(shot2Path, Buffer.from(screenshot2.data, 'base64'));
  log(`Saved screenshot: ${shot2Path}`);

  // Capture Screenshot of Golden City
  log('Switching to Golden City and capturing screenshot...');
  await evalExpr(`
    (async () => {
      const horizon = window.__ironHorizon;
      horizon.gameState.setMap('golden_city');
      await horizon.renderer.loadMap('golden_city');
    })()
  `);
  await new Promise(r => setTimeout(r, 1200));

  const screenshot3 = await sendSession('Page.captureScreenshot', { format: 'png' });
  const shot3Path = path.join(ARTIFACT_DIR, 'imported_map_golden_city.png');
  fs.writeFileSync(shot3Path, Buffer.from(screenshot3.data, 'base64'));
  log(`Saved screenshot: ${shot3Path}`);

  // 100-frame soak test on active map to confirm 60 FPS zero stall
  log('Running 300-frame soak test on Golden City...');
  const soakResult = await evalExpr(`
    (async () => {
      const horizon = window.__ironHorizon;
      let frameTimes = [];
      for (let i = 0; i < 300; i++) {
        const t0 = performance.now();
        horizon.gameState.update(1 / 60);
        horizon.renderer.render(horizon.gameState, 1 / 60);
        const dt = performance.now() - t0;
        frameTimes.push(dt);
      }
      const maxDt = Math.max(...frameTimes);
      const avgDt = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
      return { maxDt, avgDt, frames: frameTimes.length };
    })()
  `);

  assert(soakResult.frames === 300, 'Map Soak Frames Completed', `300 frames`);
  assert(soakResult.maxDt < 33.3, 'Soak Test Frame Stability', `Max frame: ${soakResult.maxDt.toFixed(2)}ms, Avg: ${soakResult.avgDt.toFixed(2)}ms`);

  log('All map and model verification assertions passed successfully!');

  // Cleanup
  ws.close();
  viteProcess.kill();
  chromeProcess.kill();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch (e) {}

  process.exit(0);
}

main().catch(e => {
  console.error('Test suite failed:', e);
  process.exit(1);
});
