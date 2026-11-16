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
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });
  await sleep(1200);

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
  await send('Runtime.enable');
  await send('Page.enable');
  await sleep(1500);

  // Start Tank
  console.log('Testing Tank Direct Control...');
  await send('Runtime.evaluate', {
    expression: `
      window.__ironHorizon.menuManager.controlMode = 'direct';
      window.__ironHorizon.menuManager.chosenVehicle = 'tank';
      window.__ironHorizon.menuManager.startGame();
    `
  });
  await sleep(1000);

  const tankHotbar = await send('Runtime.evaluate', {
    expression: `
      Array.from(document.querySelectorAll('#dc-weapon-hotbar .dc-weapon-card')).map(c => ({
        key: c.querySelector('.dc-wpn-key')?.textContent,
        name: c.querySelector('.dc-wpn-name')?.textContent,
        ammo: c.querySelector('.dc-wpn-ammo')?.textContent
      }))
    `,
    returnByValue: true
  });
  console.log('Tank weapons:', tankHotbar.result.value);

  const tankScreen = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5a_tank_hotbar.png`, Buffer.from(tankScreen.data, 'base64'));

  // Switch to Ship
  console.log('Testing Ship Direct Control...');
  await send('Runtime.evaluate', {
    expression: `
      const shipUnit = window.__ironHorizon.getUnits().find(u => u.type === 'ship' && u.team === 'player');
      window.__ironHorizon.selectUnit(shipUnit.id);
      window.__ironHorizon.renderer.setDirectUnit(shipUnit);
    `
  });
  await sleep(1000);

  const shipHotbar = await send('Runtime.evaluate', {
    expression: `
      Array.from(document.querySelectorAll('#dc-weapon-hotbar .dc-weapon-card')).map(c => ({
        key: c.querySelector('.dc-wpn-key')?.textContent,
        name: c.querySelector('.dc-wpn-name')?.textContent,
        ammo: c.querySelector('.dc-wpn-ammo')?.textContent
      }))
    `,
    returnByValue: true
  });
  console.log('Ship weapons:', shipHotbar.result.value);

  const shipScreen = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5a_ship_hotbar.png`, Buffer.from(shipScreen.data, 'base64'));

  ws.close();
  chrome.kill();
  vite.kill();
  console.log('Tank and Ship tests complete.');
}

run().catch(console.error);
