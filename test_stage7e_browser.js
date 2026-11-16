import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5195;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9248;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runTest() {
  console.log('Testing STAGE 7E in browser...');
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

  await sleep(1500);

  // Helper for screenshot
  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(shot.data, 'base64');
    fs.writeFileSync(`${ARTIFACT_DIR}/${filename}`, buffer);
    console.log(`Saved screenshot: ${filename} (${buffer.length} bytes)`);
  }

  // Helper to measure FPS
  async function measureFPS(durationMs = 1200) {
    const res = await send('Runtime.evaluate', {
      expression: `new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        function loop() {
          frames++;
          if (performance.now() - start < ${durationMs}) {
            requestAnimationFrame(loop);
          } else {
            const elapsed = (performance.now() - start) / 1000;
            resolve((frames / elapsed).toFixed(1));
          }
        }
        requestAnimationFrame(loop);
      })`,
      awaitPromise: true
    });
    return parseFloat(res.result.value);
  }

  // 1. Launch Game with Sinai Gulf, Noon, Clear Sky
  console.log('1. Launching Game on Sinai Gulf (Noon, Clear)...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const openBtn = document.getElementById('btn-open-newgame');
      if (openBtn) openBtn.click();
      setTimeout(() => {
        const launchBtn = document.getElementById('btn-launch-battle');
        if (launchBtn) launchBtn.click();
      }, 300);
    })()`
  });
  await sleep(3500);

  // Position camera overlooking bay and mountains
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      r.cameraFollow = false;
      r.controls.target.set(0, 25, 200);
      r.camera.position.set(-250, 110, 520);
      r.controls.update();
      r.setEnvironment('noon', 'clear');
    })()`
  });
  await sleep(1000);
  const fpsNoonClearHigh = await measureFPS();
  console.log(`FPS (Noon / Clear / High Quality): ${fpsNoonClearHigh}`);
  await takeScreenshot('stage7e_noon_clear.png');

  // 2. Dusk / Overcast
  console.log('2. Testing Dusk / Overcast...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      r.setEnvironment('dusk', 'overcast');
    })()`
  });
  await sleep(1000);
  const fpsDuskOvercast = await measureFPS();
  console.log(`FPS (Dusk / Overcast): ${fpsDuskOvercast}`);
  await takeScreenshot('stage7e_dusk_overcast.png');

  // 3. Night with Starfield
  console.log('3. Testing Night Sky & Stars...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      r.camera.position.set(-180, 50, 420);
      r.controls.target.set(0, 180, 120);
      r.controls.update();
      r.setEnvironment('night', 'clear');
    })()`
  });
  await sleep(1000);
  const fpsNight = await measureFPS();
  console.log(`FPS (Night / Stars): ${fpsNight}`);
  await takeScreenshot('stage7e_night_stars.png');

  // 4. Rain with Falling Streaks, Water Ripples & Shoreline Foam
  console.log('4. Testing Rain with Falling Streaks and Ripples...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      r.camera.position.set(120, 28, 280);
      r.controls.target.set(220, 5, 380);
      r.controls.update();
      r.setEnvironment('noon', 'rain');
    })()`
  });
  await sleep(1200);
  const fpsRain = await measureFPS();
  console.log(`FPS (Rain / High): ${fpsRain}`);
  await takeScreenshot('stage7e_rain_coastal.png');

  // 5. Severe Storm with 2.85x Waves, Crest Foam, and Lightning Flash
  console.log('5. Testing Storm Waves and Lightning...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      r.camera.position.set(180, 24, 340);
      r.controls.target.set(300, 2, 450);
      r.controls.update();
      r.setEnvironment('dusk', 'storm');
      // Trigger a lightning flash burst for visual inspection
      if (r.weatherSystem) {
        r.weatherSystem.isFlashing = true;
        r.weatherSystem.flashDuration = 0.12;
      }
    })()`
  });
  await sleep(80);
  await takeScreenshot('stage7e_storm_lightning.png');
  await sleep(800);
  const fpsStorm = await measureFPS();
  console.log(`FPS (Storm / High): ${fpsStorm}`);

  // 6. Fighter Flying through Layered Clouds (In-cloud mist reduction)
  console.log('6. Testing Fighter Flying through Layered Clouds...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      const gs = window.__ironHorizon.gameState;
      r.cameraFollow = false;
      const fighter = gs.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
      if (fighter && r.altitudeCues && r.altitudeCues.cloudPuffPositions.length > 0) {
        const puff = r.altitudeCues.cloudPuffPositions[0];
        fighter.position.set(puff.x, puff.y, puff.z);
        fighter.speed = 38.0;

        r.controls.target.set(puff.x, puff.y, puff.z);
        r.camera.position.set(puff.x - 24, puff.y + 4, puff.z - 38);
        r.controls.update();
        r.setEnvironment('noon', 'overcast');
      }
    })()`
  });
  await sleep(1200);
  const cloudInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const r = window.__ironHorizon.renderer;
      return {
        inCloudFactor: r.altitudeCues ? r.altitudeCues.inCloudFactor.toFixed(2) : null,
        mistOpacity: r.altitudeCues && r.altitudeCues.mistMat ? r.altitudeCues.mistMat.opacity.toFixed(2) : null,
        cloudDeckCount: r.altitudeCues ? r.altitudeCues.deckMeshes.length : 0
      };
    })()`,
    returnByValue: true
  });
  console.log('In-cloud Telemetry:', cloudInfo.result.value);
  await takeScreenshot('stage7e_fighter_clouds.png');

  // 7. Benchmark Quality Modes: Low vs Medium vs High
  console.log('7. Quality Presets Benchmarking...');
  // Low Quality
  await send('Runtime.evaluate', {
    expression: `window.__ironHorizon.renderer.setQuality('low');`
  });
  await sleep(600);
  const fpsLow = await measureFPS();
  console.log(`FPS (Low Quality): ${fpsLow}`);
  await takeScreenshot('stage7e_quality_low.png');

  // Medium Quality
  await send('Runtime.evaluate', {
    expression: `window.__ironHorizon.renderer.setQuality('medium');`
  });
  await sleep(600);
  const fpsMed = await measureFPS();
  console.log(`FPS (Medium Quality): ${fpsMed}`);

  // High Quality
  await send('Runtime.evaluate', {
    expression: `window.__ironHorizon.renderer.setQuality('high');`
  });
  await sleep(600);
  const fpsHigh = await measureFPS();
  console.log(`FPS (High Quality): ${fpsHigh}`);

  // 8. Test Core Simulation Wave Sync with Ship Riding Surface
  const waveSyncTest = await send('Runtime.evaluate', {
    expression: `(() => {
      const gs = window.__ironHorizon.gameState;
      const ship = gs.getUnits().find(u => u.type === 'ship');
      const r = window.__ironHorizon.renderer;
      
      // Test at different weather wave multipliers
      r.setEnvironment('noon', 'clear'); // 1.0x
      const hClear = ship.position.y;
      
      r.setEnvironment('noon', 'storm'); // 2.85x
      // Advance simulation 0.1s
      gs.update(0.1);
      const hStorm = ship.position.y;
      
      return {
        shipClearY: hClear.toFixed(3),
        shipStormY: hStorm.toFixed(3),
        shipPitch: (ship.pitch * 180 / Math.PI).toFixed(2),
        shipRoll: (ship.roll * 180 / Math.PI).toFixed(2)
      };
    })()`,
    returnByValue: true
  });
  console.log('Wave Sync & Ship Physics:', waveSyncTest.result.value);

  // Close chrome
  chrome.kill();
  console.log('\n--- PERFORMANCE SUMMARY ---');
  console.log(`FPS High Quality (Clear / Noon): ${fpsNoonClearHigh}`);
  console.log(`FPS High Quality (Storm / Dusk): ${fpsStorm}`);
  console.log(`FPS Medium Quality: ${fpsMed}`);
  console.log(`FPS Low Quality: ${fpsLow}`);
}

runTest().catch(console.error);
