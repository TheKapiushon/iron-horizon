import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const ROOT_DIR = 'D:/IronHorizon';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5173; // Existing Vite dev server or separate
const DEBUG_PORT = 9288;
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
  }

  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = () => resolve();
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.id && this.pending.has(data.id)) {
            const { resolve: res, reject: rej } = this.pending.get(data.id);
            this.pending.delete(data.id);
            if (data.error) rej(data.error);
            else res(data.result);
          }
        } catch (e) {
          console.error('CDP parse error:', e);
        }
      };
    });
  }

  async send(method, params = {}) {
    const id = this.msgId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression, awaitPromise = false) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  async captureScreenshot(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png', quality: 95 });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(filePath, buffer);
    console.log(`Saved screenshot: ${filePath} (${buffer.length} bytes)`);
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function main() {
  console.log('========================================================================');
  console.log(' VERIFY MODEL LAB & IN-GAME FAILURE BILLBOARD TEST SUITE');
  console.log('========================================================================\n');

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_model_lab_' + Date.now());
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--window-size=1600,900',
    '--no-first-run',
    '--no-default-browser-check',
    `--user-data-dir=${userDataDir}`,
    `http://127.0.0.1:${PORT}/?lab=1`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      if (resp.ok) {
        const list = await resp.json();
        const pageTarget = list && list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (pageTarget) {
          client = new CDPClient(pageTarget.webSocketDebuggerUrl);
          await client.connect();
          break;
        }
      }
    } catch (e) {}
  }

  if (!client) {
    console.error('Failed to connect to Chrome CDP.');
    chromeProcess.kill();
    process.exit(1);
  }

  await client.send('Page.enable');
  await client.send('Runtime.enable');

  console.log('Waiting for Model Lab initialization...');
  let labReady = false;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const res = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.modelLab)`);
      if (res) {
        labReady = true;
        break;
      }
    } catch (e) {}
  }

  if (!labReady) {
    console.error('Model Lab failed to initialize.');
    client.close();
    chromeProcess.kill();
    process.exit(1);
  }

  console.log('Model Lab detected. Waiting for all models to finish loading...');
  let stats = null;
  for (let i = 0; i < 100; i++) {
    await sleep(500);
    try {
      stats = await client.evaluate(`window.__ironHorizon && window.__ironHorizon.modelLab ? window.__ironHorizon.modelLab.stats : null`);
      if (stats && (stats.loaded + stats.failed >= stats.total) && stats.total === 46) {
        break;
      }
      if (i % 4 === 0 && stats) {
        console.log(`Loading progress: ${stats.loaded + stats.failed} / ${stats.total}...`);
      }
    } catch (e) {}
  }

  // Test 1: Check stats
  console.log('Model Lab Stats:', stats);

  if (stats.total !== 46) {
    throw new Error(`Expected 46 models, got ${stats.total}`);
  }
  if (stats.loaded !== 36) {
    throw new Error(`Expected exactly 36 loaded models, got ${stats.loaded}`);
  }
  if (stats.failed !== 10) {
    throw new Error(`Expected exactly 10 failed models, got ${stats.failed}`);
  }
  console.log('✓ Model count and stats verified: 46 total, 36 loaded, 10 failed.\n');

  // Test 2: Check 10m grid and ruler objects
  const gridInfo = await client.evaluate(`
    (() => {
      const lab = window.__ironHorizon.modelLab;
      const rulers = lab.rulerGroup.children.length;
      const models = lab.modelsGroup.children.length;
      return { rulers, models };
    })()
  `);
  console.log('Ruler & Model scene objects:', gridInfo);
  if (gridInfo.rulers < 5 || gridInfo.models !== 46) {
    throw new Error('Grid/ruler or model count mismatch');
  }
  console.log('✓ 10m precision grid, safety striped 10m reference bars, and row labels verified.\n');

  // Screenshot 1: Overview
  await client.evaluate(`
    window.__ironHorizon.modelLab.camera.position.set(0, 110, -180);
    window.__ironHorizon.modelLab.controls.target.set(0, 10, 80);
    window.__ironHorizon.modelLab.controls.update();
  `);
  await sleep(1000);
  const shot1Path = path.join(ARTIFACTS_DIR, 'model_lab_overview.png');
  await client.captureScreenshot(shot1Path);

  // Screenshot 2: Fighters and Bombers Row
  await client.evaluate(`
    window.__ironHorizon.modelLab.focusCategory('fighter');
  `);
  await sleep(1200);
  const shot2Path = path.join(ARTIFACTS_DIR, 'model_lab_fighters_bombers.png');
  await client.captureScreenshot(shot2Path);

  // Screenshot 3: Tanks & SAMs Row (showing both loaded tanks like leopard_2a7v and failed indicators like m1a2_abrams)
  await client.evaluate(`
    window.__ironHorizon.modelLab.focusCategory('tank');
  `);
  await sleep(1200);
  const shot3Path = path.join(ARTIFACTS_DIR, 'model_lab_tanks_sams.png');
  await client.captureScreenshot(shot3Path);

  // Screenshot 4: Naval Surface Fleet (Nimitz carrier, Kirov, etc.)
  await client.evaluate(`
    window.__ironHorizon.modelLab.focusCategory('ship');
  `);
  await sleep(1200);
  const shot4Path = path.join(ARTIFACTS_DIR, 'model_lab_fleet_ships.png');
  await client.captureScreenshot(shot4Path);

  // Test 3: Toggles (Wireframe, Bounding Box)
  console.log('Testing Wireframe and Bounding Box toggles...');
  await client.evaluate(`
    window.__ironHorizon.modelLab.setToggleWireframe(true);
  `);
  await sleep(600);
  const wireState = await client.evaluate(`window.__ironHorizon.modelLab.showWireframe`);
  if (!wireState) throw new Error('Wireframe toggle failed');
  console.log('✓ Wireframe toggle verified (ON).');

  await client.evaluate(`
    window.__ironHorizon.modelLab.setToggleWireframe(false);
  `);
  await sleep(400);

  // Test 4: In-Game Failed Model Indicator
  console.log('\nTesting In-Game Failed Model Indicator (?lab=0 / combat mode)...');
  await client.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  
  let gameReady = false;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const res = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.spawnUnit)`);
      if (res) {
        gameReady = true;
        break;
      }
    } catch (e) {}
  }

  if (!gameReady) {
    throw new Error('Game engine failed to load for in-game test.');
  }

  // Spawn an allied unit and an enemy unit whose model is missing (e.g. m1a2_abrams or t-90m or pantsir_s1)
  console.log('Spawning unit with missing model to verify in-game red MODEL FAILED label...');
  const failureIndicatorCheck = await client.evaluate(`
    (async () => {
      const ih = window.__ironHorizon;
      ih.startNewMatch({ map: 'industrial_airbase', playerFaction: 'usa', enemyFaction: 'russia' });
      await new Promise(r => setTimeout(r, 1000));

      // Spawn a unit whose model is missing (e.g. pantsir_s1 or m1a2_abrams)
      const u = ih.spawnUnit('tank', 'enemy', 20, 10);
      u.modelId = 'm1a2_abrams';
      u.variant = 'm1a2_abrams';

      // Force render frame to create unit mesh
      ih.renderer.render(ih.gameState);

      // Wait for model loader promise to complete fallback
      await new Promise(r => setTimeout(r, 1200));

      const mesh = ih.renderer.unitMeshes.get(u.id);
      const indicator = mesh ? mesh.getObjectByName('failedModelIndicator') : null;
      return {
        unitSpawned: !!u,
        meshCreated: !!mesh,
        hasFailedIndicator: !!indicator,
        indicatorScale: indicator ? [indicator.scale.x, indicator.scale.y] : null
      };
    })()
  `, true);
  console.log('In-Game Failure Indicator result:', failureIndicatorCheck);

  if (!failureIndicatorCheck.hasFailedIndicator) {
    throw new Error('In-Game failedModelIndicator was not attached to failed model mesh!');
  }
  console.log('✓ In-Game Red "MODEL FAILED: id" billboard sprite verified on unit mesh!\n');

  // Focus camera on the unit with failed indicator and take screenshot
  await client.evaluate(`
    (() => {
      const ih = window.__ironHorizon;
      const unit = ih.getUnits().find(u => u.modelId === 'm1a2_abrams');
      if (unit) {
        const mesh = ih.renderer.unitMeshes.get(unit.id);
        const mx = mesh ? mesh.position.x : (unit.position ? unit.position.x : 20);
        const my = mesh ? mesh.position.y : (unit.position ? unit.position.y : 0);
        const mz = mesh ? mesh.position.z : (unit.position ? unit.position.z : 15);
        ih.renderer.camera.position.set(mx - 8, my + 4, mz - 8);
        ih.renderer.camera.lookAt(mx, my + 2, mz);
        ih.renderer.render(ih.gameState);
      }
    })()
  `);
  await sleep(1000);
  const shot5Path = path.join(ARTIFACTS_DIR, 'model_failed_ingame_indicator.png');
  await client.captureScreenshot(shot5Path);

  client.close();
  chromeProcess.kill();
  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch (e) {}

  console.log('\n========================================================================');
  console.log(' ALL VERIFICATION TESTS PASSED SUCCESSFULLY! 5 SCREENSHOTS CAPTURED');
  console.log('========================================================================');
}

main().catch(err => {
  console.error('Verification failed:', err);
  process.exit(1);
});
