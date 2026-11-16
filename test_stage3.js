import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5177;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9223;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\641bbc20-aec2-4725-89fc-c88f03cda914';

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

  console.log('4. Waiting for game loop and initial combat state...');
  await sleep(1500);

  // Order player tank towards enemy tank to trigger direct battle
  console.log('5. Ordering player tank into combat range of enemy tank...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const h = window.__ironHorizon;
        const playerTank = h.getUnits().find(u => u.team === 'player' && u.type === 'tank');
        const enemyTank = h.getUnits().find(u => u.team === 'enemy' && u.type === 'tank');
        if (playerTank && enemyTank) {
          playerTank.moveTo(enemyTank.position.x, enemyTank.position.z);
          return { moved: true, px: playerTank.position.x, ex: enemyTank.position.x };
        }
        return { moved: false };
      })()
    `,
    returnByValue: true
  });

  // Let combat simulate for 3.5 seconds
  await sleep(3500);

  const combatTelemetry = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const h = window.__ironHorizon;
        const units = h.getUnits().map(u => ({
          id: u.id,
          type: u.type,
          team: u.team,
          health: Math.round(u.health),
          maxHp: u.maxHp,
          targetEnemyId: u.targetEnemyId
        }));
        const projs = h.getProjectiles ? h.getProjectiles().map(p => ({
          id: p.id,
          sourceType: p.sourceType,
          team: p.team
        })) : [];
        return { units, projectileCount: projs.length };
      })()
    `,
    returnByValue: true
  });

  console.log('Combat Telemetry:', JSON.stringify(combatTelemetry.result.value, null, 2));

  // Capture screenshot
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  const shotPath = path.join(ARTIFACT_DIR, 'stage3_combat.png');
  fs.writeFileSync(shotPath, Buffer.from(screenshot.data, 'base64'));
  console.log(`Saved screenshot to ${shotPath}`);

  // Clean shutdown
  ws.close();
  chrome.kill();
  server.kill();
  console.log('Stage 3 browser verification completed successfully!');
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
