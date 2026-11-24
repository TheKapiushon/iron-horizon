import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5263;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9363;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  console.log('Capturing MiG-29 landing gear DOWN and UP...');
  const server = spawn('npx', ['vite', '--port', PORT.toString(), '--host', '127.0.0.1'], { cwd: 'D:\\IronHorizon', shell: true });
  for (let i = 0; i < 40; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) break;
    } catch (e) {}
  }

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--enable-gpu',
    '--use-gl=angle',
    '--use-angle=d3d11',
    '--no-sandbox',
    '--window-size=1280,720',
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

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);

  let msgId = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const resolve = pending.get(msg.id);
      pending.delete(msg.id);
      resolve(msg.result);
    }
  };

  await new Promise((resolve) => ws.onopen = resolve);

  function sendCmd(method, params = {}) {
    return new Promise((resolve) => {
      const id = msgId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const res = await sendCmd('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    return res && res.result ? res.result.value : null;
  }

  async function takeScreenshot(filename) {
    const res = await sendCmd('Page.captureScreenshot', { format: 'png' });
    if (res && res.data) {
      const outPath = path.join(ARTIFACT_DIR, filename);
      fs.writeFileSync(outPath, Buffer.from(res.data, 'base64'));
      console.log(`Saved ${filename}`);
    }
  }

  await sendCmd('Page.enable');
  await sendCmd('Runtime.enable');
  await sleep(1500);

  // Spawn MiG-29 on runway
  await evaluate(`
    (() => {
      if (window.__ih_game) {
        window.__ih_game.startDirectControlMatch('mig-29', 'player', 'sinai_gulf');
      }
    })();
  `);
  await sleep(3500);

  // MiG-29 Gear DOWN
  await evaluate(`
    (() => {
      const u = window.__ih_game && window.__ih_game.gameState && window.__ih_game.gameState.units.find(x => x.team === 'player' && x.domain === 'air');
      if (u) {
        u.gearState = 'DOWN';
        u.gearProgress = 0.0;
      }
    })();
  `);
  await sleep(600);
  await takeScreenshot('stage103_gear_down_mig29.png');

  // MiG-29 Gear UP
  await evaluate(`
    (() => {
      const u = window.__ih_game && window.__ih_game.gameState && window.__ih_game.gameState.units.find(x => x.team === 'player' && x.domain === 'air');
      if (u) {
        u.gearState = 'UP';
        u.gearProgress = 1.0;
      }
    })();
  `);
  await sleep(600);
  await takeScreenshot('stage103_gear_up_mig29.png');

  ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
