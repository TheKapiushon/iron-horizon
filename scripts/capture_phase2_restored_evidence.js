import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5198;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9253;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/58f76eb7-1402-4266-895b-87ed2d8a805b';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  console.log(`[1/5] Starting Vite dev server on port ${PORT}...`);
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });

  await sleep(2500);

  console.log('[2/5] Launching headless Chrome with WebGL D3D11...');
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1600,900',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging endpoint.');
    chrome.kill();
    vite.kill();
    process.exit(1);
  }

  const target = targetList.find(t => t.url.includes(PORT.toString())) || targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('[3/5] Connected to Chrome via WebSocket CDP.');
  await send('Page.enable');
  await send('Runtime.enable');

  await sleep(2500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(`${ARTIFACT_DIR}/${filename}`, buffer);
    console.log(`  📸 Saved screenshot: ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  console.log('[4/5] Starting match in Desert Outpost...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      if (window.__menuManager) {
        window.__menuManager.startGame();
      }
    })()`
  });

  await sleep(1500);

  // Activate F3 Debug Overlay and set camera to tactical overview
  await send('Runtime.evaluate', {
    expression: `(() => {
      const ih = window.__ironHorizon;
      if (ih && ih.renderer) {
        if (!ih.renderer.debugOverlayEnabled) {
          ih.renderer.toggleDebugOverlay();
        }
        ih.renderer.cameraFollow = false;
        ih.renderer.controls.target.set(-50, 30, 50);
        ih.renderer.camera.position.set(-320, 160, 420);
        ih.renderer.controls.update();
      }
    })()`
  });

  await sleep(1000);
  console.log('  Capturing t=0s match start evidence screenshot...');
  await takeScreenshot('movement_restored_t0.png');

  console.log('[5/5] Simulating live match movement for 30.0 seconds...');
  for (let s = 1; s <= 30; s++) {
    await sleep(1000);
    if (s % 5 === 0) {
      const evalRes = await send('Runtime.evaluate', {
        expression: `(() => {
          const units = window.__ironHorizon.gameState.getUnits();
          return units.map(u => ({
            id: u.id,
            type: u.type,
            team: u.team,
            x: Math.round(u.position.x),
            y: Math.round(u.position.y),
            z: Math.round(u.position.z),
            spd: +u.speed.toFixed(1),
            ai: u.aiState
          }));
        })()`,
        returnByValue: true
      });
      console.log(`  [t=${s}s] Active units:`, JSON.stringify(evalRes.result.value));
    }
  }

  // Position camera to show active battle maneuvers and displaced units
  await send('Runtime.evaluate', {
    expression: `(() => {
      const ih = window.__ironHorizon;
      if (ih && ih.renderer) {
        ih.renderer.controls.target.set(0, 20, 80);
        ih.renderer.camera.position.set(-220, 180, 480);
        ih.renderer.controls.update();
      }
    })()`
  });

  await sleep(1000);
  console.log('  Capturing t=30s active movement evidence screenshot...');
  await takeScreenshot('movement_restored_t30.png');

  console.log('\n✅ Evidence capture complete. Cleaning up processes...');
  ws.close();
  chrome.kill();
  vite.kill();
}

run().catch(err => {
  console.error('Evidence capture failed:', err);
  process.exit(1);
});
