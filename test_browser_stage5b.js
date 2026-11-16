import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5179;
const DEBUG_PORT = 9249;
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

  await sleep(2000);

  // Start game in Direct Control mode as Fighter
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.menuManager.controlMode = 'direct';
      window.__ironHorizon.menuManager.chosenVehicle = 'fighter';
      window.__ironHorizon.menuManager.startGame();
    `
  });

  await sleep(1500);

  // 1. Check weapon hotbar cards (should have 6 weapons)
  const hotbarRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const bar = document.getElementById('dc-weapon-hotbar');
        const cards = Array.from(bar.querySelectorAll('.dc-weapon-card')).map(c => ({
          key: c.querySelector('.dc-wpn-key')?.textContent,
          badge: c.querySelector('.dc-wpn-type-badge')?.textContent,
          name: c.querySelector('.dc-wpn-name')?.textContent,
          ammo: c.querySelector('.dc-wpn-ammo')?.textContent
        }));
        const flareVal = document.getElementById('dc-air-flares')?.textContent;
        return { count: cards.length, cards, flareVal };
      })()
    `,
    returnByValue: true
  });
  console.log('Hotbar state:', hotbarRes.result.value);

  // 2. Select slot 5 (Mk 82 500lb Bomb) to show CCIP Pipper
  await send('Runtime.evaluate', {
    expression: `
      const u = window.__ironHorizon.getSelectedUnit();
      u.selectWeapon(4); // index 4 = slot 5 (bomb_500lb)
    `
  });

  await sleep(500);

  const ccipRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const marker = document.getElementById('dc-ccip-marker');
        const text = document.getElementById('dc-ccip-text');
        return {
          display: marker ? marker.style.display : null,
          left: marker ? marker.style.left : null,
          top: marker ? marker.style.top : null,
          text: text ? text.textContent : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('CCIP Pipper state:', ccipRes.result.value);

  // Capture screenshot: CCIP Bomb Pipper
  const ss1 = await send('Page.captureScreenshot', { format: 'png' });
  const buf1 = Buffer.from(ss1.data, 'base64');
  const path1 = `${ARTIFACT_DIR}/stage5b_fighter_bomb_ccip.png`;
  fs.writeFileSync(path1, buf1);
  console.log(`Saved ${path1}`);

  // 3. Select slot 2 (AIM-9 Sidewinder IR missile) to show seeker circle
  const switchRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        u.selectWeapon(1); // index 1 = slot 2 (aam_short_heat)
        const w = u.getActiveWeapon();
        return {
          idx: u.selectedWeaponIndex,
          type: u.type,
          weaponId: w ? w.id : null,
          guidance: w ? w.guidance : null,
          ammo: w ? w.currentAmmo : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Switch to slot 2 result:', switchRes.result.value);

  await sleep(600);

  const seekerRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const circle = document.getElementById('dc-seeker-circle');
        const status = document.getElementById('dc-seeker-status');
        const u = window.__ironHorizon.getSelectedUnit();
        const w = u.getActiveWeapon();
        return {
          unitType: u.type,
          activeWpnId: w ? w.id : null,
          display: circle ? circle.style.display : null,
          width: circle ? circle.style.width : null,
          height: circle ? circle.style.height : null,
          statusText: status ? status.textContent : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Seeker circle state:', seekerRes.result.value);

  // Capture screenshot: Missile seeker FOV
  const ss2 = await send('Page.captureScreenshot', { format: 'png' });
  const buf2 = Buffer.from(ss2.data, 'base64');
  const path2 = `${ARTIFACT_DIR}/stage5b_fighter_seeker.png`;
  fs.writeFileSync(path2, buf2);
  console.log(`Saved ${path2}`);

  // 4. Deploy Flares
  const flareCallRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const gs = window.__ironHorizon.gameState;
        const res = u.deployFlares(gs);
        return {
          deployResult: res,
          type: u.type,
          flares: u.flares,
          flareCooldown: u.flareCooldown,
          hasAddFlare: typeof gs.addFlare === 'function',
          activeCount: gs.getFlares().length
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Flare call details:', flareCallRes.result.value);

  await sleep(150);

  const flareStatus = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const gs = window.__ironHorizon.gameState;
        return {
          fighterFlares: u.flares,
          activeFlaresCount: gs.getFlares().length,
          flareHudText: document.getElementById('dc-air-flares')?.textContent
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Flares deployed status:', flareStatus.result.value);

  // Capture screenshot: Flares in air
  const ss3 = await send('Page.captureScreenshot', { format: 'png' });
  const buf3 = Buffer.from(ss3.data, 'base64');
  const path3 = `${ARTIFACT_DIR}/stage5b_fighter_flares.png`;
  fs.writeFileSync(path3, buf3);
  console.log(`Saved ${path3}`);

  ws.close();
  chrome.kill();
  vite.kill();
  console.log('All stage 5b browser tests completed successfully!');
  process.exit(0);
}

run().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
