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
  console.log('--- PHASE 1: Vehicle Preview & Afterburner Proofs ---');
  let chromeProcess = spawn(CHROME_PATH, [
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
    throw new Error('Failed to connect to Chrome on game route');
  }

  for (let i = 0; i < 40; i++) {
    await sleep(400);
    const ready = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.menuManager)`);
    if (ready) break;
  }
  await sleep(1000);

  // Open Vehicle Select
  await client.evaluate(`window.__ironHorizon.menuManager.showVehicleSelect();`, true);
  await sleep(1000);

  const aircraftList = [
    { id: 'f-35', faction: 'usa', ab: true },
    { id: 'f-22', faction: 'usa', ab: true },
    { id: 'f-15', faction: 'usa', ab: true },
    { id: 'f-18', faction: 'usa', ab: true },
    { id: 'f-16', faction: 'usa', ab: true },
    { id: 'f-4', faction: 'usa', ab: true },
    { id: 'f-5', faction: 'usa', ab: true },
    { id: 'a-10', faction: 'usa', ab: false },
    { id: 'b2', faction: 'usa', ab: false },
    { id: 'b-52', faction: 'usa', ab: false },
    { id: 'su-27', faction: 'russia', ab: true },
    { id: 'su-35', faction: 'russia', ab: true },
    { id: 'su-57', faction: 'russia', ab: true },
    { id: 'mig-29', faction: 'russia', ab: true },
    { id: 'mig-23', faction: 'russia', ab: true },
    { id: 'mig-21', faction: 'russia', ab: true },
    { id: 'tu-95', faction: 'russia', ab: false },
    { id: 'tu-160', faction: 'russia', ab: true }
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
    await sleep(700);

    // 1. SIDE VIEW (showing weapons touching pylons and fuselage)
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = Math.PI * 0.5;
      vp.targetAzimuth = Math.PI * 0.5;
      vp.orbitPitch = 0.05;
      vp.targetPitch = 0.05;
      vp.orbitDistance = vp.baseDistance * 1.05;
      vp.targetDistance = vp.baseDistance * 1.05;
    `, true);
    await sleep(350);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${plane.id}_side.png`));

    // 2. TOP VIEW (showing symmetric wing span and stations)
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = 0;
      vp.targetAzimuth = 0;
      vp.orbitPitch = Math.PI * 0.48;
      vp.targetPitch = Math.PI * 0.48;
      vp.orbitDistance = vp.baseDistance * 1.25;
      vp.targetDistance = vp.baseDistance * 1.25;
    `, true);
    await sleep(350);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${plane.id}_top.png`));

    // 3. REAR VIEW WITH AFTERBURNER (if applicable)
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      if (${plane.ab} && !vp.afterburnerActive) {
        vp.toggleAfterburner();
      }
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
  // B-2 Spirit with Bay Doors OPEN (showing internal Mk 84 2000lb bombs)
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

  // F-22 Raptor with Afterburners IGNITED (twin 2D stealth vectoring nozzles)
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

  // F-16 Falcon Centerline Nozzle with Afterburner IGNITED
  console.log('Capturing F-16 Falcon Afterburner Ignited...');
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('f-16', 'usa');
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
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'preview_f16_afterburner_ignited.png'));

  // Su-35 Flanker-E Rear Twin Vectoring Nozzles with Afterburner IGNITED
  console.log('Capturing Su-35 Flanker Twin Afterburner Ignited...');
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('su-35', 'russia');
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
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'preview_su35_twin_afterburner_ignited.png'));

  // IN-GAME SCREENSHOT: Launch combat round and capture third-person flight view
  console.log('Capturing In-Game Combat Flight View with Afterburner...');
  await client.evaluate(`
    window.__ironHorizon.menuManager.hideVehicleSelect();
    window.__ironHorizon.menuManager.startGame('industrial_airbase', 'team_deathmatch');
  `, true);
  await sleep(3500);

  // In-game: throttle up to WEP / afterburner
  await client.evaluate(`
    const player = window.__ironHorizon.playerUnit;
    if (player) {
      player.throttle = 1.1; // WEP
    }
  `, true);
  await sleep(1000);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'ingame_aircraft_weapons_and_afterburner.png'));

  client.close();
  chromeProcess.kill();

  // --- PHASE 2: Model Lab Views with Markers & Ghost Previews ---
  console.log('--- PHASE 2: Model Lab Views with Markers & Ghost Previews ---');
  chromeProcess = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/?lab=1`
  ], { stdio: 'ignore' });

  client = null;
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
    throw new Error('Failed to connect to Chrome on ?lab=1');
  }

  for (let i = 0; i < 50; i++) {
    await sleep(300);
    const ready = await client.evaluate(`Boolean(window.__ironHorizon && window.__ironHorizon.modelLab && window.__ironHorizon.modelLab.hardpointEditor)`);
    if (ready) break;
  }
  await sleep(2000);

  // 1. Model Lab: Focus F-16 and open Hardpoint Editor with Ghost Previews
  console.log('Capturing Model Lab F-16 with Markers and Ghost Preview...');
  await client.evaluate(`
    const ml = window.__ironHorizon.modelLab;
    ml.focusModel('f-16');
    ml.hardpointEditor.open('f-16');
  `, true);
  await sleep(1200);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'lab_f16_markers_and_ghost_preview.png'));

  // 2. Model Lab: Focus Su-35 with Twin Nozzles and Markers
  console.log('Capturing Model Lab Su-35 with Markers and Ghost Preview...');
  await client.evaluate(`
    const ml = window.__ironHorizon.modelLab;
    ml.focusModel('su-35');
    ml.hardpointEditor.open('su-35');
  `, true);
  await sleep(1200);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'lab_su35_markers_and_ghost_preview.png'));

  // 3. Model Lab: Focus B-52 Stratofortress Heavy Pylons & 8 Turbofans
  console.log('Capturing Model Lab B-52 Stratofortress...');
  await client.evaluate(`
    const ml = window.__ironHorizon.modelLab;
    ml.focusModel('b-52');
    ml.hardpointEditor.open('b-52');
  `, true);
  await sleep(1200);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'lab_b52_heavy_pylons_and_nozzles.png'));

  console.log('🎉 ALL SCREENSHOTS CAPTURED CLEANLY!');
  client.close();
  chromeProcess.kill();
}

run().catch(err => {
  console.error('Error during screenshot capture:', err);
  process.exit(1);
});
