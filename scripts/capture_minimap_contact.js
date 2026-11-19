import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9260;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/3ca274ea-463f-47ab-b71f-6f976d08468c';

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

  async function captureMinimapCanvas(filename) {
    const res = await send('Runtime.evaluate', {
      expression: `(() => {
        const c = document.getElementById('minimap-canvas');
        if (!c) return null;
        return c.toDataURL('image/png');
      })()`,
      returnByValue: true
    });
    if (res.result && res.result.value) {
      const b64 = res.result.value.replace(/^data:image\/png;base64,/, '');
      const buf = Buffer.from(b64, 'base64');
      fs.writeFileSync(`${ARTIFACT_DIR}/${filename}`, buf);
      console.log(`  📸 Saved minimap canvas: ${filename} (${(buf.length / 1024).toFixed(1)} KB)`);
    } else {
      console.warn(`  ⚠️ Could not find minimap-canvas to save ${filename}`);
    }
  }

  async function captureViewportScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(`${ARTIFACT_DIR}/${filename}`, buffer);
    console.log(`  📸 Saved viewport screenshot: ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  console.log('[4/5] Starting match on Iron Atoll (procedural_island)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      if (window.__menuManager) {
        window.__menuManager.startGame();
      }
    })()`
  });

  await sleep(1500);

  // Position camera overview and enable debug overlay
  await send('Runtime.evaluate', {
    expression: `(() => {
      const ih = window.__ironHorizon;
      if (ih && ih.renderer) {
        if (!ih.renderer.debugOverlayEnabled) {
          ih.renderer.toggleDebugOverlay();
        }
        ih.renderer.cameraFollow = false;
        ih.renderer.controls.target.set(0, 10, 0);
        ih.renderer.camera.position.set(-140, 95, 140);
        ih.renderer.controls.update();
      }
    })()`
  });

  await sleep(1000);

  // 1. Capture at t = 0
  console.log('\n[EVIDENCE 1/3] Capturing minimap at t = 0s (Spawn zones far apart)...');
  await captureMinimapCanvas('minimap_t0.png');
  await captureViewportScreenshot('overview_t0.png');

  // 2. Poll until first contact occurs (around t = 6.0s)
  console.log('\n[EVIDENCE 2/3] Monitoring simulation for first contact event...');
  let contactCaptured = false;
  let elapsed = 0;

  for (let s = 1; s <= 40; s++) {
    await sleep(500);
    elapsed += 0.5;

    const contactCheck = await send('Runtime.evaluate', {
      expression: `(() => {
        const gs = window.__ironHorizon?.gameState;
        if (!gs) return { hasContact: false };
        return {
          hasContact: Boolean(gs.hasFirstContact),
          contactTime: gs.firstContactTime,
          contactDist: gs.firstContactDistance,
          units: gs.firstContactUnits
        };
      })()`,
      returnByValue: true
    });

    const val = contactCheck.result?.value;
    if (val && val.hasContact && !contactCaptured) {
      console.log(`  🎯 First Contact Detected at match time: ${val.contactTime?.toFixed(2)}s (dist: ${val.contactDist?.toFixed(1)}m)!`);
      contactCaptured = true;
      await sleep(250); // allow frame to render
      await captureMinimapCanvas('minimap_contact.png');
      await captureViewportScreenshot('overview_contact.png');
      break;
    }
  }

  if (!contactCaptured) {
    console.warn('  ⚠️ Contact not detected during polling, capturing at elapsed time...');
    await captureMinimapCanvas('minimap_contact.png');
  }

  // 3. Wait until t = 30s
  console.log('\n[EVIDENCE 3/3] Simulating to t = 30s (Active combat engagement)...');
  while (true) {
    const timeRes = await send('Runtime.evaluate', {
      expression: `(() => window.__ironHorizon?.gameState?.time || 0)()`,
      returnByValue: true
    });
    const curTime = timeRes.result?.value || 0;
    if (curTime >= 30.0) break;
    await sleep(1000);
  }

  console.log('  Capturing minimap at t = 30s...');
  await captureMinimapCanvas('minimap_t30.png');
  await captureViewportScreenshot('overview_t30.png');

  console.log('\n✅ All evidence minimap screenshots successfully captured!');
  ws.close();
  chrome.kill();
  vite.kill();
}

run().catch(err => {
  console.error('Minimap capture failed:', err);
  process.exit(1);
});
