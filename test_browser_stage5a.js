import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5178;
const DEBUG_PORT = 9248;
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/641bbc20-aec2-4725-89fc-c88f03cda914';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  console.log('Starting Vite server on port', PORT);
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });

  vite.stdout.on('data', d => {
    // console.log('[Vite]', d.toString());
  });

  await sleep(1500);

  console.log('Launching headless Chrome...');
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
    return;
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
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(msg.error);
      else p.resolve(msg.result);
    }
  };

  await new Promise(r => { ws.onopen = r; });
  console.log('Connected to Chrome WebSocket.');

  await send('Runtime.enable');
  await send('Page.enable');

  // Wait for game initialization
  await sleep(2000);

  // Check window.__ironHorizon exists
  const checkRes = await send('Runtime.evaluate', {
    expression: 'Boolean(window.__ironHorizon && window.__ironHorizon.menuManager)',
    returnByValue: true
  });
  console.log('Game initialized:', checkRes.result.value);

  // Start game in Direct Control mode with Fighter
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.menuManager.controlMode = 'direct';
      window.__ironHorizon.menuManager.chosenVehicle = 'fighter';
      window.__ironHorizon.menuManager.startGame();
    `
  });

  await sleep(1500);

  // Verify Direct Control is active
  const modeRes = await send('Runtime.evaluate', {
    expression: 'window.__ironHorizon.getControlMode()',
    returnByValue: true
  });
  console.log('Control mode:', modeRes.result.value);

  // Check weapon hotbar DOM
  const hotbarInfo = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const bar = document.getElementById('dc-weapon-hotbar');
        const cards = bar ? Array.from(bar.querySelectorAll('.dc-weapon-card')).map(c => ({
          active: c.classList.contains('dc-weapon-active'),
          key: c.querySelector('.dc-wpn-key')?.textContent,
          badge: c.querySelector('.dc-wpn-type-badge')?.textContent,
          name: c.querySelector('.dc-wpn-name')?.textContent,
          ammo: c.querySelector('.dc-wpn-ammo')?.textContent,
          status: c.querySelector('.dc-wpn-status')?.textContent
        })) : [];
        return {
          barVisible: bar ? bar.style.display !== 'none' : false,
          cardCount: cards.length,
          cards
        };
      })()
    `,
    returnByValue: true
  });

  console.log('Weapon hotbar DOM inspection:');
  console.log(JSON.stringify(hotbarInfo.result.value, null, 2));

  // Test weapon switching via keyboard key (Digit2 -> Sidewinder IR missile)
  await send('Runtime.evaluate', {
    expression: `
      const u = window.__ironHorizon.getSelectedUnit();
      u.selectWeapon(1);
    `
  });

  await sleep(300);

  const switchedInfo = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const active = u.getActiveWeapon();
        return {
          selectedIndex: u.selectedWeaponIndex,
          weaponId: active ? active.id : null,
          displayName: active ? active.displayName : null,
          ammo: active ? active.currentAmmo : null
        };
      })()
    `,
    returnByValue: true
  });

  console.log('Switched to slot 2:', switchedInfo.result.value);

  // Capture screenshot of HUD with weapon hotbar
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(screenshot.data, 'base64');
  const outPath = `${ARTIFACT_DIR}/stage5a_weapon_hotbar.png`;
  fs.writeFileSync(outPath, buf);
  console.log(`Screenshot saved to ${outPath} (${buf.length} bytes)`);

  ws.close();
  chrome.kill();
  vite.kill();
  console.log('Browser test complete.');
}

run().catch(console.error);
