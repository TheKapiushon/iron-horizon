import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9322;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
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
    this.ws = new WebSocket(this.wsUrl);
    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.id && this.pending.has(data.id)) {
          const { resolve, reject } = this.pending.get(data.id);
          this.pending.delete(data.id);
          if (data.error) reject(data.error);
          else resolve(data.result);
        }
      } catch (e) {}
    };
    if (this.ws.readyState !== 1) {
      await new Promise((resolve, reject) => {
        this.ws.onopen = resolve;
        this.ws.onerror = reject;
      });
    }
    await this.send('Page.enable');
    await this.send('Runtime.enable');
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
    return res && res.result ? res.result.value : null;
  }
  async captureScreenshot(outputPath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    fs.writeFileSync(outputPath, buffer);
    console.log(`Saved screenshot: ${path.basename(outputPath)} (${buffer.length} bytes)`);
  }
  close() {
    if (this.ws) this.ws.close();
  }
}

async function run() {
  const chromeProcess = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const tabs = await resp.json();
      const tab = tabs.find(t => t.webSocketDebuggerUrl && (t.title?.includes('Iron Horizon') || t.url?.includes('5173')));
      if (tab) {
        const c = new CDPClient(tab.webSocketDebuggerUrl);
        await c.connect();
        client = c;
        break;
      }
    } catch (_) {}
  }

  if (!client) {
    chromeProcess.kill();
    throw new Error('Failed to connect to Chrome');
  }

  console.log('Connected to Chrome!');
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const ready = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.menuManager)`);
    if (ready) break;
  }
  await sleep(1000);

  // Open Vehicle Select
  await client.evaluate(`window.__ironHorizon.menuManager.showVehicleSelect();`, true);
  await sleep(1000);

  const aircraftList = [
    { id: 'f-35', faction: 'usa' },
    { id: 'f-22', faction: 'usa' },
    { id: 'f-15', faction: 'usa' },
    { id: 'f-16', faction: 'usa' },
    { id: 'f-18', faction: 'usa' },
    { id: 'f-4', faction: 'usa' },
    { id: 'f-5', faction: 'usa' },
    { id: 'a-10', faction: 'usa' },
    { id: 'b2', faction: 'usa' },
    { id: 'b-52', faction: 'usa' },
    { id: 'su-35', faction: 'russia' },
    { id: 'su-57', faction: 'russia' },
    { id: 'mig-29', faction: 'russia' },
    { id: 'tu-95', faction: 'russia' },
    { id: 'tu-160', faction: 'russia' }
  ];

  for (const plane of aircraftList) {
    console.log(`Capturing multi-angle views for ${plane.id}...`);
    // Select vehicle
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.setVehicle('${plane.id}', '${plane.faction}');
      vp.autoRotate = false;
      if (vp.afterburnerActive) vp.toggleAfterburner();
      if (vp.bayDoorsOpen) vp.toggleBayDoors();
    `, true);
    await sleep(800);

    // 1. SIDE VIEW
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = Math.PI * 0.5;
      vp.targetAzimuth = Math.PI * 0.5;
      vp.orbitPitch = 0.05;
      vp.targetPitch = 0.05;
      vp.orbitDistance = vp.baseDistance * 1.05;
      vp.targetDistance = vp.baseDistance * 1.05;
    `, true);
    await sleep(400);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${plane.id}_side.png`));

    // 2. TOP VIEW
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = 0;
      vp.targetAzimuth = 0;
      vp.orbitPitch = Math.PI * 0.48;
      vp.targetPitch = Math.PI * 0.48;
      vp.orbitDistance = vp.baseDistance * 1.25;
      vp.targetDistance = vp.baseDistance * 1.25;
    `, true);
    await sleep(400);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${plane.id}_top.png`));

    // 3. REAR VIEW (Showing Exhaust Nozzles)
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = Math.PI;
      vp.targetAzimuth = Math.PI;
      vp.orbitPitch = 0.12;
      vp.targetPitch = 0.12;
      vp.orbitDistance = vp.baseDistance * 0.90;
      vp.targetDistance = vp.baseDistance * 0.90;
    `, true);
    await sleep(400);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${plane.id}_rear.png`));
  }

  // SPECIAL FEATURE PROOFS:
  // 1. B-2 Spirit with Bay Doors OPEN (showing internal Mk 84 2000lb bombs)
  console.log('Capturing B-2 Spirit with Bay Doors OPEN...');
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('b2', 'usa');
    vp.autoRotate = false;
    if (!vp.bayDoorsOpen) vp.toggleBayDoors();
    vp.orbitAzimuth = Math.PI * 0.35;
    vp.targetAzimuth = Math.PI * 0.35;
    vp.orbitPitch = -0.35; // looking up from belly
    vp.targetPitch = -0.35;
    vp.orbitDistance = vp.baseDistance * 0.85;
    vp.targetDistance = vp.baseDistance * 0.85;
  `, true);
  await sleep(700);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'preview_b2_bay_doors_open_bombs.png'));

  // 2. F-22 Raptor with Afterburners IGNITED (twin 2D stealth vectoring nozzles)
  console.log('Capturing F-22 Raptor Afterburner Ignited...');
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('f-22', 'usa');
    vp.autoRotate = false;
    if (!vp.afterburnerActive) vp.toggleAfterburner();
    vp.orbitAzimuth = Math.PI;
    vp.targetAzimuth = Math.PI;
    vp.orbitPitch = 0.12;
    vp.targetPitch = 0.12;
    vp.orbitDistance = vp.baseDistance * 0.85;
    vp.targetDistance = vp.baseDistance * 0.85;
  `, true);
  await sleep(700);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'preview_f22_twin_afterburner_ignited.png'));

  // 3. F-15 Eagle Rear Nozzles with Afterburner IGNITED
  console.log('Capturing F-15 Eagle Twin Afterburner Ignited...');
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('f-15', 'usa');
    vp.autoRotate = false;
    if (!vp.afterburnerActive) vp.toggleAfterburner();
    vp.orbitAzimuth = Math.PI;
    vp.targetAzimuth = Math.PI;
    vp.orbitPitch = 0.14;
    vp.targetPitch = 0.14;
    vp.orbitDistance = vp.baseDistance * 0.85;
    vp.targetDistance = vp.baseDistance * 0.85;
  `, true);
  await sleep(700);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'preview_f15_twin_afterburner_ignited.png'));

  console.log('All aircraft proof screenshots captured successfully!');
  client.close();
  chromeProcess.kill();
}

run().catch(err => {
  console.error('Error during screenshot capture:', err);
  process.exit(1);
});
