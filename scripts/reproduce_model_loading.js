import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const ROOT_DIR = 'D:/IronHorizon';
const MODELS_JSON_PATH = path.join(ROOT_DIR, 'data/models.json');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5199;
const DEBUG_PORT = 9299;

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

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(`Eval exception: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    if (this.ws) {
      try { this.ws.close(); } catch (e) {}
    }
  }
}

async function main() {
  console.log('========================================================================');
  console.log(' STEP 1: REPRODUCE - AUDIT LOADING OF ALL REGISTERED MODELS');
  console.log('========================================================================\n');

  const modelsCatalog = JSON.parse(fs.readFileSync(MODELS_JSON_PATH, 'utf8'));
  const modelEntries = Object.entries(modelsCatalog.models);

  // Start Vite Dev Server
  const viteProcess = spawn('npx.cmd', ['vite', '--port', String(PORT), '--strictPort'], {
    cwd: ROOT_DIR,
    shell: true,
    stdio: 'ignore'
  });

  await sleep(2500);

  const userDataDir = path.join(process.env.TEMP || 'C:\\Temp', 'chrome_model_audit_' + Date.now());
  const chromeProcess = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu-sandbox',
    '--enable-webgl',
    '--use-gl=angle',
    '--window-size=1280,720',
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
      if (resp.ok) {
        const list = await resp.json();
        if (list && list.length > 0 && list[0].webSocketDebuggerUrl) {
          client = new CDPClient(list[0].webSocketDebuggerUrl);
          await client.connect();
          break;
        }
      }
    } catch (e) {}
  }

  if (!client) {
    console.error('Failed to connect to Chrome CDP.');
    chromeProcess.kill();
    viteProcess.kill();
    process.exit(1);
  }

  await client.send('Network.enable');
  await client.send('Network.setCacheDisabled', { cacheDisabled: true });
  await client.send('Page.enable');
  await client.send('Runtime.enable');

  console.log('Waiting for engine initialization in browser...');
  let engineReady = false;
  for (let i = 0; i < 60; i++) {
    await sleep(300);
    try {
      const val = await client.evaluate('Boolean(window.__ironHorizon && window.__ironHorizon.modelLoader)');
      if (val) {
        engineReady = true;
        break;
      }
    } catch (e) {}
  }

  if (!engineReady) {
    console.error('Engine failed to initialize within timeout.');
    client.close();
    chromeProcess.kill();
    viteProcess.kill();
    process.exit(1);
  }
  console.log('Engine initialized successfully. Running model audits...\n');

  const auditResults = [];
  const modelKeys = Object.keys(modelsCatalog.models);

  for (let i = 0; i < modelKeys.length; i++) {
    const id = modelKeys[i];
    const m = modelsCatalog.models[id];
    process.stdout.write(`[${String(i + 1).padStart(2, '0')}/${modelKeys.length}] Auditing "${id}" (${m.category})... `);

    try {
      const res = await client.evaluate(`
        (async () => {
          const loader = window.__ironHorizon.modelLoader;
          const m = window.__ironHorizon.modelCatalog.models['${id}'];
          if (!m) return { id: '${id}', status: 'NO_CATALOG', error: 'Missing from catalog' };

          const startTime = performance.now();
          try {
            const gltf = await loader.loadGLB(m.runtimePath);
            const elapsed = (performance.now() - startTime).toFixed(1);

            let meshCount = 0;
            let triCount = 0;
            gltf.scene.traverse(node => {
              if (node.isMesh) {
                meshCount++;
                if (node.geometry) {
                  triCount += (node.geometry.index ? node.geometry.index.count / 3 : (node.geometry.attributes.position ? node.geometry.attributes.position.count / 3 : 0));
                }
              }
            });

            return {
              id: '${id}',
              name: m.name,
              category: m.category,
              path: m.runtimePath,
              status: 'LOADED',
              error: null,
              loadTimeMs: elapsed,
              meshes: meshCount,
              triangles: Math.round(triCount)
            };
          } catch (err) {
            const elapsed = (performance.now() - startTime).toFixed(1);
            const errorMsg = err.message || (err.target ? 'Network/HTTP Error' : String(err));
            let errorType = errorMsg;
            if (errorMsg.includes('404')) {
              errorType = '404 NOT FOUND';
            } else if (errorMsg.includes('DRACOLoader') || errorMsg.includes('draco')) {
              errorType = 'DRACO ERROR';
            } else if (errorMsg.includes('meshopt') || errorMsg.includes('Meshopt')) {
              errorType = 'MESHOPT ERROR';
            } else if (errorMsg.includes('texture') || errorMsg.includes('blob:')) {
              errorType = 'TEXTURE ERROR';
            } else if (errorMsg.includes('PARSE ERROR') || errorMsg.includes('Unexpected token')) {
              errorType = 'PARSE ERROR';
            }

            return {
              id: '${id}',
              name: m.name,
              category: m.category,
              path: m.runtimePath,
              status: 'FAILED',
              error: errorType,
              loadTimeMs: elapsed,
              meshes: 0,
              triangles: 0
            };
          }
        })()
      `);

      auditResults.push(res);
      if (res.status === 'LOADED') {
        console.log(`✓ LOADED (${res.loadTimeMs}ms, ${res.triangles.toLocaleString()} tris)`);
      } else {
        console.log(`✗ FAILED: ${res.error}`);
      }
    } catch (evalErr) {
      console.log(`✗ EVAL ERROR: ${evalErr.message}`);
      auditResults.push({
        id,
        name: m.name,
        category: m.category,
        path: m.runtimePath,
        status: 'FAILED',
        error: 'EVAL_EXCEPTION: ' + evalErr.message,
        loadTimeMs: 0,
        meshes: 0,
        triangles: 0
      });
    }
  }

  client.close();
  chromeProcess.kill();
  viteProcess.kill();

  try {
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch (e) {}

  console.log('========================================================================');
  console.log(' MODEL AUDIT REPORT TABLE: MODEL ID -> STATUS -> ERROR');
  console.log('========================================================================\n');
  console.table(auditResults);

  const passed = auditResults.filter(r => r.status === 'LOADED').length;
  const failed = auditResults.filter(r => r.status === 'FAILED').length;
  console.log(`\nTotal: ${auditResults.length} | Loaded: ${passed} | Failed: ${failed}`);

  fs.writeFileSync('D:/IronHorizon/scripts/model_audit_reproduce.json', JSON.stringify(auditResults, null, 2));
}

main().catch(err => {
  console.error('Audit run error:', err);
  process.exit(1);
});
