const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const DEBUG_PORT = 9294;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureAfter() {
  console.log('Capturing AFTER screenshots for all vehicles across dawn, noon, dusk, and night...');
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_lighting_after');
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

  await new Promise(res => ws.onopen = res);
  await send('Page.enable');
  await send('Runtime.enable');

  console.log('Waiting 5s for game init...');
  await sleep(5000);

  // Close menus or modal dialogs if any
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const modal = document.querySelector('.modal-overlay');
        if (modal) modal.style.display = 'none';
        const startBtn = document.querySelector('#start-btn');
        if (startBtn) startBtn.click();
      })()
    `
  });
  await sleep(1500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  const vehicles = [
    { type: 'bomber', name: 'b52' },
    { type: 'tank', name: 'tank' },
    { type: 'fighter', name: 'fighter' },
    { type: 'ship', name: 'ship' }
  ];

  const timesOfDay = ['noon', 'dawn', 'dusk', 'night'];

  for (const v of vehicles) {
    console.log(`\n--- Switching to vehicle: ${v.type} (${v.name}) ---`);
    await send('Runtime.evaluate', {
      expression: `
        (() => {
          const game = window.__ironHorizon;
          if (game && game.respawnPlayer) game.respawnPlayer('${v.type}');
        })()
      `
    });
    await sleep(2200);

    for (const tod of timesOfDay) {
      console.log(`Setting environment to ${tod}...`);
      await send('Runtime.evaluate', {
        expression: `
          (() => {
            const game = window.__ironHorizon;
            if (game?.renderer) {
              game.renderer.setEnvironment('${tod}', 'clear');
            }
          })()
        `
      });
      await sleep(1000);

      const filename = `after_${v.name}_${tod}.png`;
      await takeScreenshot(filename);
    }
  }

  ws.close();
  chrome.kill();
  console.log('\nAll 16 AFTER screenshots successfully captured!');
}

captureAfter().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
