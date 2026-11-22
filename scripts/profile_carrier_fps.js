import { spawn } from 'child_process';

const PORT = 5175;
const DEBUG_PORT = 9245;
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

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
}

async function profile() {
  // Launch Chrome without disable-gpu to measure real WebGL rendering FPS
  const chromeProc = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--use-gl=angle',
    '--no-sandbox',
    '--disable-web-security',
    `http://localhost:${PORT}/?vehicle=ship&carrier_bench=1`
  ]);

  await new Promise(r => setTimeout(r, 3000));
  try {
    const resp = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
    const pages = await resp.json();
    const target = pages.find(p => p.type === 'page');
    if (!target) throw new Error('No target page');
    const cdp = new CDPClient(target.webSocketDebuggerUrl);
    await cdp.connect();

    // Spawn a carrier near the camera and measure FPS over 120 frames
    const stats = await cdp.evaluate(`
      (async () => {
        // Wait for game to be initialized
        let attempts = 0;
        while (!window.game && attempts < 50) {
          await new Promise(r => setTimeout(r, 100));
          attempts++;
        }
        if (!window.game) return { error: 'Game not ready' };

        const g = window.game;
        // Spawn USS Nimitz 80m in front of camera
        let carrierUnit = null;
        try {
          carrierUnit = g.spawnUnit('uss_nimitz_cvn-68_aircraft_carrier', 'enemy', 0, 120);
        } catch (e) {
          return { error: 'Failed to create carrier: ' + e.message };
        }

        // Wait 3 seconds for model to load and render
        await new Promise(r => setTimeout(r, 3000));

        // Measure frame times for 100 steady-state frames (ignoring first warmup frame)
        const frameTimes = [];
        let lastTime = performance.now();
        await new Promise(resolve => {
          let frames = 0;
          function loop() {
            const now = performance.now();
            const dt = now - lastTime;
            lastTime = now;
            if (frames > 2) {
              frameTimes.push(dt);
            }
            frames++;
            if (frames >= 105) resolve();
            else requestAnimationFrame(loop);
          }
          requestAnimationFrame(loop);
        });

        const totalTime = frameTimes.reduce((a, b) => a + b, 0);
        const avgFrameTime = totalTime / frameTimes.length;
        const avgFps = 1000 / avgFrameTime;
        const minFps = 1000 / Math.max(...frameTimes);
        const maxFps = 1000 / Math.min(...frameTimes);

        // Get renderer info
        const info = g.renderer ? {
          drawCalls: g.renderer.renderer?.info?.render?.calls,
          triangles: g.renderer.renderer?.info?.render?.triangles,
          geometries: g.renderer.renderer?.info?.memory?.geometries
        } : null;

        return {
          avgFps: Math.round(avgFps * 10) / 10,
          minFps: Math.round(minFps * 10) / 10,
          maxFps: Math.round(maxFps * 10) / 10,
          avgFrameTimeMs: Math.round(avgFrameTime * 100) / 100,
          renderInfo: info
        };
      })()
    `, true);

    console.log('Carrier Performance Profile:');
    console.log(JSON.stringify(stats, null, 2));
  } finally {
    chromeProc.kill();
  }
}

profile().catch(console.error);
