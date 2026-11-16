import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5197;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9251;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/58f76eb7-1402-4266-895b-87ed2d8a805b';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  console.log(`[1/4] Starting Vite dev server on port ${PORT}...`);
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });

  await sleep(2000);

  console.log('[2/4] Launching headless Chrome with WebGL D3D11...');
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
  console.log('[3/4] Connected to Chrome via WebSocket CDP.');
  await send('Page.enable');
  await send('Runtime.enable');

  await sleep(2500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(`${ARTIFACT_DIR}/${filename}`, buffer);
    console.log(`  📸 Saved screenshot: ${filename} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  // 1. Capture USA Roster in Vehicle Selection
  console.log('[4/4] Opening Vehicle Selection for USA Faction...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const mm = window.__menuManager;
      if (mm) {
        mm.playerFaction = 'usa';
        mm.enemyFaction = 'russia';
        mm.chosenVehicle = 'f-22';
        mm.showVehicleSelect();
      }
    })()`
  });

  await sleep(2000);
  console.log('  Capturing USA Roster & F-22 3D Preview...');
  await takeScreenshot('factions_usa_roster_select.png');

  // 2. Capture Russia Roster in Vehicle Selection
  console.log('  Switching to Russia Faction and Su-57 Felon...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const mm = window.__menuManager;
      if (mm) {
        mm.playerFaction = 'russia';
        mm.enemyFaction = 'usa';
        mm.chosenVehicle = 'su-57';
        mm.renderVehicleSelect();
        if (mm.vehiclePreview) {
          mm.vehiclePreview.setVehicle('su-57', 'russia');
        }
      }
    })()`
  });

  await sleep(2000);
  console.log('  Capturing Russia Roster & Su-57 3D Preview...');
  await takeScreenshot('factions_russia_roster_select.png');

  // 3. Launch Match with Factions & Doctrines
  console.log('  Launching in-game match with F3 AI telemetry overlay...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const mm = window.__menuManager;
      if (mm) {
        mm.playerFaction = 'usa';
        mm.enemyFaction = 'russia';
        mm.chosenVehicle = 'f-22';
        mm.startGame();
      }
    })()`
  });

  await sleep(2000);

  // Enable F3 overlay and position camera
  await send('Runtime.evaluate', {
    expression: `(() => {
      const ih = window.__ironHorizon;
      if (ih && ih.renderer) {
        if (!ih.renderer.debugOverlayEnabled) {
          ih.renderer.toggleDebugOverlay();
        }
        ih.renderer.cameraFollow = false;
        ih.renderer.controls.target.set(0, 30, 100);
        ih.renderer.camera.position.set(-250, 130, 460);
        ih.renderer.controls.update();
      }
    })()`
  });

  await sleep(3000);
  console.log('  Capturing USA vs Russia live battle with F3 telemetry overlay...');
  await takeScreenshot('factions_duel_battle.png');

  console.log('\n✅ All faction evidence screenshots captured successfully.');

  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('Fatal error during capture:', err);
  process.exit(1);
});
