const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9293;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureBefore() {
  console.log('Capturing BEFORE screenshots...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting_before');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
    '--window-size=1280,720',
    `http://127.0.0.1:${PORT}/`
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
    chrome.kill();
    throw new Error('Failed to connect to Chrome debug port');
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

  ws.onmessage = (msg) => {
    const data = JSON.parse(msg.data);
    if (data.id && pending.has(data.id)) {
      const { resolve, reject } = pending.get(data.id);
      pending.delete(data.id);
      if (data.error) reject(data.error);
      else resolve(data.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Page.enable');
  await send('Runtime.enable');

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  await sleep(4000);

  // 1. Capture B-52 (Bomber) in match (defaults to dusk/dawn or current environment)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (game && game.respawnPlayer) game.respawnPlayer('bomber');
      })()
    `
  });
  await sleep(2500);
  await takeScreenshot('before_b52_lighting.png');

  // 2. Capture Tank in match
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (game && game.respawnPlayer) game.respawnPlayer('tank');
      })()
    `
  });
  await sleep(2500);
  await takeScreenshot('before_tank_lighting.png');

  // 3. Capture Fighter in match
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (game && game.respawnPlayer) game.respawnPlayer('fighter');
      })()
    `
  });
  await sleep(2500);
  await takeScreenshot('before_fighter_lighting.png');

  // 4. Capture Ship in match
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon;
        if (game && game.respawnPlayer) game.respawnPlayer('ship');
      })()
    `
  });
  await sleep(2500);
  await takeScreenshot('before_ship_lighting.png');

  ws.close();
  chrome.kill();
  console.log('All BEFORE screenshots captured successfully!');
}

captureBefore().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
