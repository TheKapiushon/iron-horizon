import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9234;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\3ca274ea-463f-47ab-b71f-6f976d08468c';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('1. Starting Vite preview on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', data => console.log('[Vite]:', data.toString().trim()));

  for (let i = 0; i < 25; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite server online.');
        break;
      }
    } catch (e) {}
  }

  console.log('2. Launching Chrome...');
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

  let versionData = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      const list = await res.json();
      if (list && list.length > 0) {
        versionData = list[0];
        break;
      }
    } catch (e) {}
  }

  if (!versionData) {
    console.error('Failed to connect to Chrome.');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  console.log('3. Connecting to WebSocket CDP...');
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
  await send('Runtime.enable');
  await send('Page.enable');

  console.log('4. Waiting for initial page load...');
  await sleep(2000);

  // Click start battle and open AI Debug overlay
  console.log('5. Starting game and opening AI Debug overlay...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const newGameBtn = document.getElementById('btn-open-newgame');
        if (newGameBtn) newGameBtn.click();
        setTimeout(() => {
          const launchBtn = document.getElementById('btn-launch-battle');
          if (launchBtn) launchBtn.click();
        }, 300);
      })()
    `
  });

  // Let game simulate 5.0 seconds so attack delay elapses
  await sleep(5000);

  // Toggle AI Debug overlay
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        if (window.__ironHorizon && window.__ironHorizon.toggleAiDebug) {
          window.__ironHorizon.toggleAiDebug();
        }
      })()
    `
  });

  await sleep(500);

  // Fetch telemetry
  const debugData = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const h = window.__ironHorizon;
        return {
          matchInfo: h.getAiMatchInfo ? h.getAiMatchInfo() : null,
          telemetry: h.getAiDebugTelemetry ? h.getAiDebugTelemetry() : null
        };
      })()
    `,
    returnByValue: true
  });

  console.log('Live Browser AI Telemetry:', JSON.stringify(debugData.result.value, null, 2));

  // Capture screenshot
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const shotPath = path.join(ARTIFACT_DIR, 'ai_debug_overlay.png');
  fs.writeFileSync(shotPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`Saved screenshot to ${shotPath}`);

  ws.close();
  chrome.kill();
  server.kill();
  console.log('Browser AI Debug test completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
