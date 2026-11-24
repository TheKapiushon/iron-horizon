import { spawn } from 'child_process';

const PORT = 5173;
const DEBUG_PORT = 9266;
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

    // Start a match or spawn carrier into real gameState and check renderer.unitMeshes
    const spawnCheck = await cdp.evaluate(`
      (async () => {
        try {
          const game = window.__ironHorizon || window.game;
          const gameState = game?.gameState;
          const renderer = game?.renderer;

          console.log('[SPAWN_TEST] game exists:', Boolean(game), 'gameState exists:', Boolean(gameState), 'renderer exists:', Boolean(renderer));

          // Spawn a carrier
          const carrier = gameState.spawnUnit('uss_nimitz_cvn-68_aircraft_carrier', 'player', 0, 250, 0);
          console.log('[SPAWN_TEST] carrier spawned:', carrier.id, carrier.type, carrier.modelId);

          // Wait 4 seconds for async model loading
          await new Promise(r => setTimeout(r, 4500));

          // Check the mesh in renderer.unitMeshes
          const meshGroup = renderer.unitMeshes.get(carrier.id);
          console.log('[SPAWN_TEST] meshGroup in renderer:', Boolean(meshGroup));

          let placeholderVisible = null;
          let failedLabelFound = false;
          let realMeshes = [];
          if (meshGroup) {
            meshGroup.traverse(c => {
              if (c.name === 'placeholderVisual') placeholderVisible = c.visible;
              if (c.name === 'failedModelLabel') failedLabelFound = true;
              if (c.isMesh && c.name !== 'placeholderVisual' && c.name !== 'healthBarFill') {
                realMeshes.push({
                  name: c.name,
                  materialName: c.material?.name,
                  visible: c.visible,
                  parentName: c.parent?.name
                });
              }
            });
          }

          return {
            carrierId: carrier.id,
            meshGroupFound: Boolean(meshGroup),
            placeholderVisible,
            failedLabelFound,
            realMeshCount: realMeshes.length,
            sampleMeshes: realMeshes.slice(0, 10)
          };
        } catch (e) {
          console.error('[SPAWN_TEST ERROR]', e.message, e.stack);
          return { error: e.message, stack: e.stack };
        }
      })()
    `);

    console.log('Spawn check:', JSON.stringify(spawnCheck, null, 2));
    console.log('Console logs:', JSON.stringify(cdp.consoleLogs, null, 2));
  } finally {
    try { chromeProc.kill(); } catch (e) {}
  }
}

run().catch(console.error);
