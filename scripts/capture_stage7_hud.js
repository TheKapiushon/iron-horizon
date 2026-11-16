import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5190;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9279;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage7Capture() {
  console.log('=== Iron Horizon Stage 7 HUD Visual Capture ===');

  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('[Server ready]:', URL);
        break;
      }
    } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1280,720',
    URL
  ]);

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(250);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to get CDP targets');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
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
  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  await sleep(2000);

  // Deploy Tank
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const btn = document.querySelector('.vehicle-card[data-vehicle="tank"]');
        if (btn) btn.click();
        const dep = document.querySelector('#btn-deploy');
        if (dep) dep.click();
      })()
    `
  });
  await sleep(2500);

  // Capture refined HUD
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const p = path.join(ARTIFACT_DIR, 'stage7_dark_military_hud.png');
  fs.writeFileSync(p, Buffer.from(shot.data, 'base64'));
  console.log('[SAVED]: stage7_dark_military_hud.png');

  server.kill();
  chrome.kill();
  ws.close();
  console.log('Capture finished successfully.');
}

runStage7Capture().catch(e => {
  console.error(e);
  process.exit(1);
});
