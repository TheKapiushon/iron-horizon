import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = 'http://127.0.0.1:5176/';
const DEBUG_PORT = 9222;
const SCREENSHOT_PATH = 'C:\\\\Users\\\\Norozi\\\\.gemini\\\\antigravity\\\\brain\\\\16cf6567-3d6f-4bba-9378-034bd277e794\\\\stage1_scene.png';

async function main() {
  console.log('Launching Chrome...');
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--window-size=1280,720',
    '--hide-scrollbars',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    URL
  ]);

  chrome.on('error', (err) => console.error('Chrome spawn error:', err));

  // Wait for Chrome CDP endpoint
  let versionData = null;
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 300));
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const list = await res.json();
      if (list && list.length > 0) {
        versionData = list[0];
        break;
      }
    } catch (e) {
      // Retrying
    }
  }

  if (!versionData) {
    console.error('Failed to connect to Chrome CDP.');
    chrome.kill();
    process.exit(1);
  }

  console.log('Connected to target:', versionData.title, versionData.webSocketDebuggerUrl);
  const ws = new WebSocket(versionData.webSocketDebuggerUrl);

  let idCounter = 1;
  const pending = new Map();

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await new Promise((resolve) => ws.onopen = resolve);

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');

  // Let scene warm up and render frames for 3.5 seconds
  console.log('Waiting for scene simulation and FPS measurement...');
  await new Promise(r => setTimeout(r, 3500));

  // Query FPS and test core functions
  const evalResult = await send('Runtime.evaluate', {
    expression: `(() => {
      const fps = window.__ironHorizon ? window.__ironHorizon.getFps() : null;
      const tCenter = window.__ironHorizon ? window.__ironHorizon.getTerrainAt(0, 0) : null;
      const tFarSea = window.__ironHorizon ? window.__ironHorizon.getTerrainAt(95, 95) : null;
      const tCoast = window.__ironHorizon ? window.__ironHorizon.getTerrainAt(65, 0) : null;
      const fpsText = document.getElementById('fps-val') ? document.getElementById('fps-val').textContent : null;
      return { fps, fpsText, tCenter, tFarSea, tCoast };
    })()`,
    returnByValue: true
  });

  console.log('Runtime telemetry:', JSON.stringify(evalResult.result.value, null, 2));

  // Take screenshot
  console.log('Capturing screenshot...');
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(SCREENSHOT_PATH, Buffer.from(shot.data, 'base64'));
  console.log('Screenshot saved to:', SCREENSHOT_PATH);

  ws.close();
  chrome.kill();
  console.log('Test completed successfully.');
}

main().catch(err => {
  console.error('Error during browser testing:', err);
  process.exit(1);
});
