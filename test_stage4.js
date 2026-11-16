import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5178;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9224;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\3ca274ea-463f-47ab-b71f-6f976d08468c';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function main() {
  console.log('1. Starting Vite preview server on port', PORT);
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

  console.log('2. Launching Chrome headless...');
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

  console.log('4. Waiting for game loop and initial AI state...');
  await sleep(2000);

  // Evaluate AI Match telemetry in browser
  const aiTelemetry = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const h = window.__ironHorizon;
        return {
          matchInfo: h.getAiMatchInfo ? h.getAiMatchInfo() : null,
          units: h.getUnits().map(u => ({
            id: u.id,
            team: u.team,
            type: u.type,
            health: Math.round(u.health),
            aiState: u.aiState || 'idle',
            pos: { x: Math.round(u.position.x), z: Math.round(u.position.z) }
          })),
          fps: h.getFps()
        };
      })()
    `,
    returnByValue: true
  });

  console.log('Browser AI Telemetry:', JSON.stringify(aiTelemetry.result.value, null, 2));

  // Let simulation advance 3 seconds
  await sleep(3000);

  // Capture screenshot of HUD and 3D scene
  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const shotPath = path.join(ARTIFACT_DIR, 'stage4_ai.png');
  fs.writeFileSync(shotPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`Saved screenshot to ${shotPath}`);

  // Clean shutdown
  ws.close();
  chrome.kill();
  server.kill();
  console.log('Stage 4 browser verification completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
