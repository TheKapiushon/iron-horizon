import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9294;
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
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = async () => {
        try {
          await this.send('Runtime.enable');
          resolve();
        } catch (e) { resolve(); }
      };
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
        } catch (e) {}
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
  if (!fs.existsSync('D:\\temp')) fs.mkdirSync('D:\\temp', { recursive: true });
  const userDataDir = path.join('D:\\temp', 'chrome_vp_' + Date.now());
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
    `http://127.0.0.1:${PORT}/`
  ], { stdio: 'ignore' });

  let client = null;
  for (let i = 0; i < 30; i++) {
    await sleep(400);
    try {
      const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      const tabs = await resp.json();
      const tab = tabs.find(t => t.type === 'page' && t.webSocketDebuggerUrl);
      if (tab) {
        client = new CDPClient(tab.webSocketDebuggerUrl);
        await client.connect();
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

  const targets = ['f-16', 'f-22', 'f-5', 'b-52'];

  for (const t of targets) {
    // 1. Select vehicle & disable auto-rotate
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.setVehicle('${t}', 'usa');
      vp.autoRotate = false;
      if (vp.afterburnerActive) vp.toggleAfterburner();
    `, true);
    await sleep(700);

    // SIDE VIEW (Azimuth 90 deg, Pitch ~0 deg)
    await client.evaluate(`
      const vp = window.__ironHorizon.menuManager.vehiclePreview;
      vp.orbitAzimuth = Math.PI * 0.5;
      vp.targetAzimuth = Math.PI * 0.5;
      vp.orbitPitch = 0.08;
      vp.targetPitch = 0.08;
      vp.orbitDistance = vp.baseDistance * 1.1;
      vp.targetDistance = vp.baseDistance * 1.1;
    `, true);
    await sleep(400);
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${t}_side_view.png`));

    // TOP (ABOVE) VIEW (Pitch 85 deg)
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
    await client.captureScreenshot(path.join(ARTIFACTS_DIR, `wpn_${t}_top_view.png`));
  }

  // AFTERBURNER PROOF: F-16 & F-22 Rear View with Afterburner ON
  console.log('Capturing Rear Afterburner Flame Proofs...');
  // F-16
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('f-16', 'usa');
    vp.autoRotate = false;
    if (!vp.afterburnerActive) vp.toggleAfterburner();
    vp.orbitAzimuth = Math.PI; // Rear view
    vp.targetAzimuth = Math.PI;
    vp.orbitPitch = 0.18;
    vp.targetPitch = 0.18;
    vp.orbitDistance = vp.baseDistance * 0.85;
    vp.targetDistance = vp.baseDistance * 0.85;
  `, true);
  await sleep(600);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'wpn_f16_afterburner_ignited.png'));

  // F-22
  await client.evaluate(`
    const vp = window.__ironHorizon.menuManager.vehiclePreview;
    vp.setVehicle('f-22', 'usa');
    vp.autoRotate = false;
    if (!vp.afterburnerActive) vp.toggleAfterburner();
    vp.orbitAzimuth = Math.PI; // Rear view
    vp.targetAzimuth = Math.PI;
    vp.orbitPitch = 0.18;
    vp.targetPitch = 0.18;
    vp.orbitDistance = vp.baseDistance * 0.95;
    vp.targetDistance = vp.baseDistance * 0.95;
  `, true);
  await sleep(600);
  await client.captureScreenshot(path.join(ARTIFACTS_DIR, 'wpn_f22_twin_afterburner_ignited.png'));

  client.close();
  chromeProcess.kill();
  console.log('Done capturing vehicle preview multi-angle proofs!');
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
