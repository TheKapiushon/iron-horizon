import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const PORT = 5175;
const DEBUG_PORT = 9260;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

class SimpleCDP {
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
          await this.send('Page.enable');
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
    return new Promise((resolve, reject) => {
      const id = this.msgId++;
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
}

async function main() {
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_diag_lighting');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-web-security',
    '--window-size=1920,1080',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2000));

  let cdp = null;
  try {
    const listRes = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await listRes.json();
    const page = pages.find(p => p.type === 'page');
    if (!page) throw new Error('No page found');

    cdp = new SimpleCDP(page.webSocketDebuggerUrl);
    await cdp.connect();

    // Wait for match to start
    await new Promise(r => setTimeout(r, 3500));

    const diag = await cdp.evaluate(`
      (() => {
        const r = window.game?.renderer;
        if (!r) return { error: 'No renderer found' };

        const u = window.game?.gameState?.getUnits ? window.game.gameState.getUnits() : [];
        const pu = u.find(x => x.team === 'player');
        const mesh = pu ? r.unitMeshes?.get(pu.id) : null;
        const mats = [];
        if (mesh) {
          mesh.traverse(n => {
            if (n.isMesh && n.material) {
              const m = n.material;
              mats.push({
                meshName: n.name,
                matType: m.constructor.name,
                color: '#' + (m.color?.getHexString() || ''),
                roughness: m.roughness,
                metalness: m.metalness,
                hasEnvMap: Boolean(m.envMap || r.scene.environment),
                envMapIntensity: m.envMapIntensity
              });
            }
          });
        }

        return {
          playerUnit: pu ? { id: pu.id, type: pu.type, model: pu.model, pos: pu.position } : null,
          materials: mats.slice(0, 10),
          renderer: {
            outputColorSpace: r.renderer?.outputColorSpace,
            toneMapping: r.renderer?.toneMapping,
            toneMappingExposure: r.renderer?.toneMappingExposure
          },
          environmentPresent: Boolean(r.scene?.environment),
          timeOfDay: r.currentTimeOfDay,
          weather: r.currentWeather
        };
      })()
    `);

    console.log('--- VEHICLE & LIGHTING DIAGNOSTIC ---');
    console.log(JSON.stringify(diag, null, 2));

  } catch (err) {
    console.error('Error:', err);
  } finally {
    try { chromeProc.kill(); } catch (e) {}
    process.exit(0);
  }
}

main();
