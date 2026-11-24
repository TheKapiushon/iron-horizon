import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9265;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.msgId = 1;
    this.pending = new Map();
    this.consoleLogs = [];
  }
  async connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.onopen = async () => {
        try {
          await this.send('Runtime.enable');
          await this.send('Console.enable');
          await this.send('Network.enable');
          resolve();
        } catch (e) { resolve(); }
      };
      this.ws.onerror = (err) => reject(err);
      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.method === 'Runtime.consoleAPICalled') {
            this.consoleLogs.push({
              type: data.params.type,
              args: data.params.args.map(a => a.value || a.description)
            });
          }
          if (data.method === 'Runtime.exceptionThrown') {
            this.consoleLogs.push({
              type: 'exception',
              desc: data.params.exceptionDetails?.text,
              stack: data.params.exceptionDetails?.stackTrace
            });
          }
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
  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    return res && res.result ? res.result.value : null;
  }
}

async function run() {
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-web-security',
    '--window-size=1280,720',
    `http://localhost:${PORT}/`
  ]);

  await new Promise(r => setTimeout(r, 2000));

  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page' && p.url.includes(String(PORT)));
    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    const evalResult = await cdp.evaluate(`
      (async () => {
        try {
          const { modelLoader } = await import('/src/render/modelLoader.js');
          const key = 'uss_nimitz_cvn-68_aircraft_carrier';
          console.log('[TEST] Calling loadModel for:', key);
          const t0 = performance.now();
          const m = await modelLoader.loadModel(key);
          const dt = performance.now() - t0;
          console.log('[TEST] Finished loadModel in ' + dt.toFixed(0) + 'ms, result:', Boolean(m));
          
          let meshCount = 0;
          let triCount = 0;
          const materials = new Set();
          if (m) {
            m.traverse(c => {
              if (c.isMesh) {
                meshCount++;
                const tris = c.geometry.index ? c.geometry.index.count / 3 : c.geometry.attributes.position.count / 3;
                triCount += tris;
                if (c.material) {
                  materials.add(c.material.name || c.material.type);
                }
              }
            });
          }

          // Check if game has spawned player or units
          const gameState = window.gameState;
          const units = gameState?.getUnits ? gameState.getUnits() : [];
          const carrierUnit = units.find(u => u.type === 'uss_nimitz_cvn-68_aircraft_carrier' || u.modelId === 'uss_nimitz_cvn-68_aircraft_carrier');

          return {
            loadSuccess: Boolean(m),
            loadTimeMs: dt,
            meshCount,
            triCount,
            materialsCount: materials.size,
            materials: Array.from(materials),
            carrierUnitInGame: Boolean(carrierUnit)
          };
        } catch (e) {
          console.error('[TEST ERROR]', e.message, e.stack);
          return { error: e.message, stack: e.stack };
        }
      })()
    `);

    console.log('Evaluate result:', JSON.stringify(evalResult, null, 2));
    console.log('Console logs:', JSON.stringify(cdp.consoleLogs, null, 2));
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

run().catch(console.error);
