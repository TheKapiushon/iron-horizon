import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5180;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9226;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/3f6ecf98-e401-4a39-a979-0088240397fd';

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
  await send('Network.enable');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(shot.data, 'base64'));
    console.log(`[Screenshot] Saved: ${filename}`);
  }

  console.log('4. Waiting for initial page & dusk 3D scene load...');
  await sleep(2500);

  // Screen 1: Main Menu (Dark Military Style, Dusk Camera Orbit)
  console.log('--- Capturing Screen 1: Main Menu ---');
  await takeScreenshot('after_screen1_main_menu.png');

  // Screen 2: New Game Modal (Player Count & Difficulty)
  console.log('--- Capturing Screen 2: New Game Setup ---');
  await send('Runtime.evaluate', {
    expression: `document.getElementById('btn-open-newgame').click()`
  });
  await sleep(400);
  await takeScreenshot('after_screen2_newgame_setup.png');

  // Screen 3: Settings Modal (English)
  console.log('--- Capturing Screen 3: Settings Modal (English) ---');
  await send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-close-newgame').click();
      document.getElementById('btn-open-settings').click();
    `
  });
  await sleep(400);
  await takeScreenshot('after_screen3_settings_en.png');

  // Screen 4: Settings Modal (Persian RTL)
  console.log('--- Capturing Screen 4: Settings Modal (Persian RTL) ---');
  await send('Runtime.evaluate', {
    expression: `
      const faBtn = document.querySelector('#language-group [data-val="fa"]');
      if (faBtn) faBtn.click();
    `
  });
  await sleep(400);
  await takeScreenshot('after_screen4_settings_fa.png');

  // Screen 5: About Modal (Persian)
  console.log('--- Capturing Screen 5: About Modal ---');
  await send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-close-settings').click();
      document.getElementById('btn-open-about').click();
    `
  });
  await sleep(400);
  await takeScreenshot('after_screen5_about.png');

  // Screen 6: Launch Battle -> In-Game HUD (Persian RTL)
  console.log('--- Capturing Screen 6: In-Game HUD (Persian RTL) ---');
  await send('Runtime.evaluate', {
    expression: `
      document.getElementById('btn-close-about').click();
      window.__ironHorizon.menuManager.startGame();
    `
  });
  await sleep(2500); // Allow simulation and lighting to settle
  await takeScreenshot('after_screen6_ingame_hud_fa.png');

  // Screen 7: In-Game HUD (English LTR)
  console.log('--- Capturing Screen 7: In-Game HUD (English LTR) ---');
  await send('Runtime.evaluate', {
    expression: `window.__ironHorizon.setLanguage('en');`
  });
  await sleep(1000);
  await takeScreenshot('after_screen7_ingame_hud_en.png');

  // Screen 8: Pause Menu (Pressing Esc key)
  console.log('--- Capturing Screen 8: Pause Menu ---');
  await send('Runtime.evaluate', {
    expression: `window.__ironHorizon.menuManager.togglePause(true);`
  });
  await sleep(400);
  await takeScreenshot('after_screen8_pause_menu.png');

  // Screen 9: Victory Screen (Stark Military Banner)
  console.log('--- Capturing Screen 9: Victory Screen ---');
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.triggerGameOver(true, {
        duration: 142.5,
        unitsLost: 1,
        enemiesDestroyed: 3
      });
    `
  });
  await sleep(500);
  await takeScreenshot('after_screen9_victory_screen.png');

  // Screen 10: Defeat Screen (Persian Stark Military Banner)
  console.log('--- Capturing Screen 10: Defeat Screen (Persian) ---');
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.setLanguage('fa');
      window.__ironHorizon.menuManager.endScreenShown = false;
      window.__ironHorizon.triggerGameOver(false, {
        duration: 86.2,
        unitsLost: 3,
        enemiesDestroyed: 2
      });
    `
  });
  await sleep(500);
  await takeScreenshot('after_screen10_defeat_screen_fa.png');

  // Clean shutdown
  ws.close();
  chrome.kill();
  server.kill();
  console.log('All AFTER screenshots captured successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
