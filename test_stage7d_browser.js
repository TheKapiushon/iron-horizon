import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5192;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9245;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTest() {
  console.log('Testing STAGE 7D in browser...');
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
  for (let i = 0; i < 30; i++) {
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
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  await new Promise(r => ws.onopen = r);
  await send('Page.enable');
  await send('Runtime.enable');

  await sleep(2000);
  // Click launch
  await send('Runtime.evaluate', {
    expression: `(() => {
      const openBtn = document.getElementById('btn-open-newgame');
      if (openBtn) openBtn.click();
      setTimeout(() => {
        const launchBtn = document.getElementById('btn-launch-battle');
        if (launchBtn) launchBtn.click();
      }, 400);
    })()`
  });
  await sleep(3500);

  // 1. Select Tank and inspect pitch/roll on desert slopes + BVH query
  console.log('Testing Tank slope tracking and three-mesh-bvh...');
  const tankData = await send('Runtime.evaluate', {
    expression: `(() => {
      const tank = window.__ironHorizon.getUnits().find(u => u.type === 'tank' && u.team === 'player');
      if (tank) {
        window.__ironHorizon.selectUnit(tank.id);
        const r = window.__ironHorizon.renderer;
        r.controls.target.set(tank.position.x, tank.position.y, tank.position.z);
        r.camera.position.set(tank.position.x - 35, tank.position.y + 16, tank.position.z - 35);
        r.controls.update();
        if (!r.debugOverlayEnabled) r.toggleDebugOverlay();

        const bvhHeight = r.getBvhTerrainHeight ? r.getBvhTerrainHeight(tank.position.x, tank.position.z) : null;
        return {
          id: tank.id,
          pos: tank.position,
          pitch: tank.pitch,
          roll: tank.roll,
          pitchDeg: (tank.pitch * 180 / Math.PI).toFixed(1),
          rollDeg: (tank.roll * 180 / Math.PI).toFixed(1),
          contactPoints: tank.contactPoints,
          bvhHeight
        };
      }
      return null;
    })()`,
    returnByValue: true
  });
  console.log('Tank Telemetry & BVH:', tankData.result.value);

  // Capture tank slope screenshot
  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage7d_tank_slope.png`, Buffer.from(shot1.data, 'base64'));

  // 2. Test Fighter terrain crash & bomb crater
  console.log('Testing Fighter crash detection on terrain...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
      if (fighter) {
        window.__ironHorizon.selectUnit(fighter.id);
        const r = window.__ironHorizon.renderer;
        // Crash into ridge
        fighter.setDirectControlled(true);
        fighter.position.y = 12.0; // below ridge height (which is ~51m)
        r.controls.target.set(fighter.position.x, fighter.position.y, fighter.position.z);
        r.camera.position.set(fighter.position.x - 40, fighter.position.y + 25, fighter.position.z - 40);
        r.controls.update();
      }
    })()`
  });
  await sleep(1500);

  const crashData = await send('Runtime.evaluate', {
    expression: `(() => {
      const fighter = window.__ironHorizon.getUnits().find(u => u.type === 'fighter');
      const craters = window.__ironHorizon.renderer.craterDecals ? window.__ironHorizon.renderer.craterDecals.length : 0;
      return {
        isCrashed: fighter ? fighter.isCrashed : false,
        health: fighter ? fighter.health : 0,
        craters
      };
    })()`,
    returnByValue: true
  });
  console.log('Crash Data:', crashData.result.value);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage7d_fighter_crash.png`, Buffer.from(shot2.data, 'base64'));

  // Measure FPS
  const fpsData = await send('Runtime.evaluate', {
    expression: `(() => {
      const fps = window.__ironHorizon.getFps();
      return { fps };
    })()`,
    returnByValue: true
  });
  console.log('FPS:', fpsData.result.value);

  ws.close();
  chrome.kill();
  console.log('Browser tests complete.');
}

runTest().catch(console.error);
