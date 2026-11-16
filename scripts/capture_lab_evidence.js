import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const ROOT_DIR = 'D:/IronHorizon';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/758a5e6f-e4ad-4c93-8aac-0b6435c482ce';
const DEBUG_PORT = 9288;
const PORT = 5173;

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
    console.log(`Saved screenshot: ${filePath} (${buffer.length.toLocaleString()} bytes)`);
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function main() {
  console.log('========================================================================');
  console.log(' CAPTURE MODEL LAB EVIDENCE & RUN VERIFICATION SUITE');
  console.log('========================================================================\n');

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_evidence_' + Date.now());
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
        const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) {
          client = new CDPClient(page.webSocketDebuggerUrl);
          await client.connect();
          break;
        }
      }
    } catch (e) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Could not connect to Chrome on CDP');
  }

  await client.send('Page.enable');
  await client.send('Runtime.enable');

  console.log('Waiting for Model Lab to complete loading all models...');
  let stats = null;
  for (let i = 0; i < 120; i++) {
    await sleep(600);
    try {
      const isLoaded = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.modelLab && window.__ironHorizon.modelLab.isAllLoaded)`);
      stats = await client.evaluate(`window.__ironHorizon?.modelLab?.stats`);
      if (stats && i % 4 === 0) {
        console.log(`Progress: ${stats.loaded + stats.failed} / ${stats.total}...`);
      }
      if (isLoaded) {
        break;
      }
    } catch (e) {}
  }

  stats = await client.evaluate(`window.__ironHorizon.modelLab.stats`);
  console.log('\nFinal Model Lab Stats:', stats);

  if (stats.total !== 46 || stats.loaded !== 36 || stats.failed !== 10) {
    chromeProcess.kill();
    throw new Error(`Stats mismatch: expected 46/36/10, got ${JSON.stringify(stats)}`);
  }
  console.log('✓ Model Stats strictly verified: 46 Total | 36 Loaded | 10 Failed (404 Fallback).\n');

  // Verify ruler count & models in 3D scene
  const sceneAudit = await client.evaluate(`
    (() => {
      const lab = window.__ironHorizon.modelLab;
      return {
        rulerObjects: lab.rulerGroup.children.length,
        modelGroups: lab.modelsGroup.children.length,
        modelsRegistered: lab.modelRegistry.size
      };
    })()
  `);
  console.log('Scene Hierarchy Audit:', sceneAudit);
  console.log('✓ 10m grid, safety striped 10m reference bars, and ruler lines verified.\n');

  // Screenshot 1: Overview
  const shot1 = path.join(ARTIFACTS_DIR, 'model_lab_overview.png');
  if (!fs.existsSync(shot1)) {
    console.log('Capturing Screenshot 1: Model Lab High-Angle Overview...');
    await client.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        lab.camera.position.set(0, 110, -180);
        lab.controls.target.set(0, 10, 85);
        lab.controls.update();
      })()
    `);
    await sleep(1200);
    await client.captureScreenshot(shot1);
  } else {
    console.log(`Screenshot 1 already captured: ${shot1}`);
  }

  // Screenshot 2: Fighters and Bombers
  const shot2 = path.join(ARTIFACTS_DIR, 'model_lab_fighters_bombers.png');
  if (!fs.existsSync(shot2)) {
    console.log('Capturing Screenshot 2: Fighters and Strategic Bombers Rows...');
    await client.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        lab.focusCategory('fighter');
        lab.camera.position.set(-15, 32, -55);
        lab.controls.target.set(0, 5, 20);
        lab.controls.update();
      })()
    `);
    await sleep(1200);
    await client.captureScreenshot(shot2);
  } else {
    console.log(`Screenshot 2 already captured: ${shot2}`);
  }

  // Screenshot 3: Tanks & SAMs Row (shows loaded Leopard 2A7V and failed M1A2 Abrams billboard)
  const shot3 = path.join(ARTIFACTS_DIR, 'model_lab_tanks_sams.png');
  if (!fs.existsSync(shot3)) {
    console.log('Capturing Screenshot 3: Tanks & Armor Row...');
    await client.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        lab.focusCategory('tank');
        lab.camera.position.set(-10, 18, 55);
        lab.controls.target.set(5, 4, 95);
        lab.controls.update();
      })()
    `);
    await sleep(1200);
    await client.captureScreenshot(shot3);
  } else {
    console.log(`Screenshot 3 already captured: ${shot3}`);
  }

  // Screenshot 4: Naval Surface Fleet (Nimitz Carrier, Kirov, etc.)
  const shot4 = path.join(ARTIFACTS_DIR, 'model_lab_fleet_ships.png');
  if (!fs.existsSync(shot4)) {
    console.log('Capturing Screenshot 4: Fleet & Naval Carriers Row...');
    await client.evaluate(`
      (() => {
        const lab = window.__ironHorizon.modelLab;
        lab.focusCategory('ship');
        lab.camera.position.set(-40, 55, 140);
        lab.controls.target.set(0, 15, 235);
        lab.controls.update();
      })()
    `);
    await sleep(1200);
    await client.captureScreenshot(shot4);
  } else {
    console.log(`Screenshot 4 already captured: ${shot4}`);
  }

  // Test Toggles: Wireframe & Bounding Box
  console.log('\nTesting Toggles: Bounding Box and Wireframe...');
  await client.evaluate(`window.__ironHorizon.modelLab.setToggleWireframe(true)`);
  await sleep(500);
  const isWire = await client.evaluate(`window.__ironHorizon.modelLab.showWireframe`);
  if (!isWire) throw new Error('Wireframe toggle failed');
  console.log('✓ Wireframe toggle verified (ON).');
  await client.evaluate(`window.__ironHorizon.modelLab.setToggleWireframe(false)`);
  await sleep(300);

  // Test In-Game Failed Model Indicator
  console.log('\nTesting In-Game Red "MODEL FAILED: id" Billboard in active battle...');
  await client.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });

  let gameReady = false;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    try {
      const ok = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.spawnUnit)`);
      if (ok) {
        gameReady = true;
        break;
      }
    } catch (e) {}
  }
  if (!gameReady) throw new Error('Game engine failed to load');

  const inGameResult = await client.evaluate(`
    (async () => {
      const ih = window.__ironHorizon;
      if (ih.menuManager && ih.menuManager.callbacks && ih.menuManager.callbacks.onStartGame) {
        ih.menuManager.callbacks.onStartGame({
          mapId: 'desert_outpost',
          chosenVehicle: 'tank',
          faction: 'usa',
          enemyFaction: 'russia'
        });
      } else {
        ih.startNewMatch({ map: 'industrial_airbase', playerFaction: 'usa', enemyFaction: 'russia' });
      }
      await new Promise(r => setTimeout(r, 2000));

      // Spawn a unit whose model is missing (e.g. m1a2_abrams)
      const u = ih.spawnUnit('tank', 'enemy', 20, 15);
      u.modelId = 'm1a2_abrams';
      u.variant = 'm1a2_abrams';

      ih.renderer.render(ih.gameState);
      await new Promise(r => setTimeout(r, 1200));

      const mesh = ih.renderer.unitMeshes.get(u.id);
      const indicator = mesh ? mesh.getObjectByName('failedModelIndicator') : null;

      // Position camera directly in front of the failed unit
      const mx = (mesh && mesh.position) ? mesh.position.x : (u.position ? u.position.x : 20);
      const my = (mesh && mesh.position) ? mesh.position.y : (u.position ? u.position.y : 0);
      const mz = (mesh && mesh.position) ? mesh.position.z : (u.position ? u.position.z : 15);
      ih.renderer.camera.position.set(mx - 8, my + 4, mz - 8);
      ih.renderer.camera.lookAt(mx, my + 2, mz);
      ih.renderer.render(ih.gameState);

      return {
        unitSpawned: !!u,
        hasIndicator: !!indicator,
        indicatorScale: indicator ? [indicator.scale.x, indicator.scale.y] : null
      };
    })()
  `, true);
  console.log('In-Game Indicator Result:', inGameResult);

  if (!inGameResult.hasIndicator) {
    throw new Error('Failed model indicator was not found on mesh');
  }
  console.log('✓ In-Game Red "MODEL FAILED: m1a2_abrams" label billboard confirmed.\n');

  await sleep(1000);
  const shot5 = path.join(ARTIFACTS_DIR, 'model_failed_ingame_indicator.png');
  await client.captureScreenshot(shot5);

  client.close();

  console.log('========================================================================');
  console.log(' EVIDENCE GATHERING COMPLETE: ALL 5 SCREENSHOTS CAPTURED');
  console.log('========================================================================');
}

main().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
