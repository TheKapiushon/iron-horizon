import { spawn } from 'child_process';
import http from 'http';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5189;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9278;
const ARTIFACT_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function runStage6Capture() {
  console.log('=== Iron Horizon Stage 6 SAM Visual Verification & Capture ===');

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
  const consoleErrors = [];

  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = idCounter++;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === 'Runtime.consoleAPICalled') {
      const type = msg.params.type;
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      const text = texts.join(' ');
      if (type === 'error' && !text.includes('favicon')) {
        consoleErrors.push(text);
        console.error('[BROWSER ERROR]:', text);
      }
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  console.log('[CDP]: Connected to Chrome');

  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');

  await sleep(2500);

  async function clickSelector(sel) {
    const res = await send('Runtime.evaluate', {
      expression: `
        (() => {
          const el = document.querySelector('${sel}');
          if (el) { el.click(); return true; }
          return false;
        })()
      `,
      returnByValue: true
    });
    return res && res.result && res.result.value;
  }

  // 1. Pick S-400 SAM in vehicle picker
  console.log('Selecting S-400 Long-Range SAM...');
  await clickSelector('.vehicle-card[data-vehicle="sam_long"]');
  await sleep(200);
  await clickSelector('#btn-deploy');
  await sleep(2000);

  // Activate SAM radar scope view (aim / RMB)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ih_game?.gameState?.getSelectedUnit();
        const gs = window.__ih_game?.gameState;
        if (u && gs) {
          // Ensure an enemy fighter is in the sky for radar detection
          let enemyFighter = gs.getUnits().find(unit => unit.team === 'enemy' && unit.domain === 'air');
          if (!enemyFighter) {
            enemyFighter = gs.spawnUnit('fighter', 'enemy', u.position.x + 30, u.position.z + 65, 0);
            enemyFighter.position.y = 40;
          }
          u.radarTargetId = enemyFighter.id;
          u.lockState = 'locking';
          u.lockTimer = 1.2;
        }
      })()
    `
  });
  await sleep(300);

  // Capture SAM radar scope
  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  const p1 = path.join(ARTIFACT_DIR, 'stage6_sam_radar_scope.png');
  fs.writeFileSync(p1, Buffer.from(shot1.data, 'base64'));
  console.log('[SAVED]: stage6_sam_radar_scope.png');

  // 2. Launch SAM missile from tube
  console.log('Launching S-400 missile...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ih_game?.gameState?.getSelectedUnit();
        const gs = window.__ih_game?.gameState;
        if (u && gs) {
          const target = gs.getUnitById(u.radarTargetId) || gs.getUnits().find(unit => unit.team === 'enemy' && unit.domain === 'air');
          if (target) {
            u.lockState = 'locked';
            u.fireAt(target, gs);
          }
        }
      })()
    `
  });
  await sleep(250);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  const p2 = path.join(ARTIFACT_DIR, 'stage6_sam_missile_launch.png');
  fs.writeFileSync(p2, Buffer.from(shot2.data, 'base64'));
  console.log('[SAVED]: stage6_sam_missile_launch.png');

  // 3. Switch to Fighter to demonstrate Pilot RWR Alert Banner & Scope
  console.log('Switching to Fighter to capture RWR Warning...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const gs = window.__ih_game?.gameState;
        if (gs) {
          let fighter = gs.getUnits().find(unit => unit.team === 'player' && unit.type === 'fighter');
          if (!fighter) {
            fighter = gs.spawnUnit('fighter', 'player', 0, 80, 0);
            fighter.position.y = 35;
          }
          gs.selectUnit(fighter.id);
          fighter.isDirectControlled = true;
          // Inject incoming SAM missile threat
          fighter.incomingMissiles = [{
            id: 'sam_threat_proj',
            distance: 85,
            eta: 1.8,
            relBearingDeg: 145,
            relBearingRad: 2.53,
            guidance: 'radar',
            isSam: true
          }];
        }
      })()
    `
  });
  await sleep(300);

  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  const p3 = path.join(ARTIFACT_DIR, 'stage6_fighter_rwr_warning.png');
  fs.writeFileSync(p3, Buffer.from(shot3.data, 'base64'));
  console.log('[SAVED]: stage6_fighter_rwr_warning.png');

  server.kill();
  chrome.kill();
  ws.close();

  console.log(`=== Capture Complete (Console errors: ${consoleErrors.length}) ===`);
  if (consoleErrors.length > 0) {
    console.error('Console errors detected:', consoleErrors);
    process.exit(1);
  }
}

runStage6Capture().catch(e => {
  console.error(e);
  process.exit(1);
});
