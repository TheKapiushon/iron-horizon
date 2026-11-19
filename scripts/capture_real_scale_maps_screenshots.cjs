const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const WebSocket = globalThis.WebSocket;

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5175;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9298;
const ARTIFACTS_DIR = 'C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function capture() {
  console.log('Connecting to dev server on port', PORT);
  const tempProfileDir = path.join(ARTIFACTS_DIR, 'chrome_clean_profile_maps');
  if (fs.existsSync(tempProfileDir)) {
    try { fs.rmSync(tempProfileDir, { recursive: true, force: true }); } catch (e) {}
  }

  console.log('Launching headless Chrome on debug port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--user-data-dir=${tempProfileDir}`,
    '--disable-cache',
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

  if (!targetList || targetList.length === 0) {
    throw new Error('Failed to connect to Chrome debug port');
  }

  const target = targetList[0];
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
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.reload', { ignoreCache: true });
  console.log('Reloaded page. Waiting for game initialization...');
  await sleep(4500);

  async function takeScreenshot(filename) {
    const result = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(result.data, 'base64');
    const outPath = path.join(ARTIFACTS_DIR, filename);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot: ${outPath} (${(buffer.length / 1024).toFixed(1)} KB)`);
  }

  const benchmarks = [];

  try {
    // Start match
    console.log('Entering game...');
    await send('Runtime.evaluate', {
      expression: `(() => {
        const mm = window.__ironHorizon.menuManager;
        mm.chosenVehicle = 'm1a2_abrams';
        mm.selectedMapId = 'desert_outpost';
        mm.startGame();
      })()`
    });
    await sleep(3500);

    const mapList = [
      { id: 'desert_outpost', name: 'Sinai Gulf', vehicleType: 'ship', camY: 3400, chaseCam: { x: -1800, y: 35, z: -1400, heading: 0.7 } },
      { id: 'fortress_island', name: 'Fortress Island', vehicleType: 'ship', camY: 3800, chaseCam: { x: -2100, y: 35, z: -1600, heading: 0.6 } },
      { id: 'golden_city', name: 'Golden City Waterfront', vehicleType: 'tank', camY: 3200, chaseCam: { x: -1000, y: 25, z: -400, heading: 0.8 } },
      { id: 'industrial_airbase', name: 'Industrial Airbase', vehicleType: 'fighter', camY: 3200, chaseCam: { x: -1500, y: 40, z: -700, heading: 0.0 } },
      { id: 'sector_78', name: 'Sector 78 Outpost', vehicleType: 'tank', camY: 3200, chaseCam: { x: -900, y: 35, z: -500, heading: 0.8 } },
      { id: 'sea_cave', name: 'Umanose Sea Arches', vehicleType: 'ship', camY: 3200, chaseCam: { x: -1800, y: 35, z: -1400, heading: 0.6 } }
    ];

    for (const m of mapList) {
      console.log(`\n--- Loading Map: ${m.name} (${m.id}) ---`);
      
      // Load map in game renderer
      await send('Runtime.evaluate', {
        expression: `window.__ironHorizon.renderer.loadMap('${m.id}')`,
        awaitPromise: true
      });
      await sleep(1500);

      // Measure draw calls and performance before and after LOD optimization
      const perfRes = await send('Runtime.evaluate', {
        expression: `(() => {
          const r = window.__ironHorizon.renderer;
          const grp = r.mapGroups['${m.id}'];
          let totalMeshes = 0;
          let visibleMeshes = 0;
          let totalTris = 0;
          
          if (grp) {
            grp.traverse(n => {
              if (n.isMesh) {
                totalMeshes++;
                if (n.visible) visibleMeshes++;
                if (n.geometry && n.geometry.attributes.position) {
                  totalTris += (n.geometry.index ? n.geometry.index.count / 3 : n.geometry.attributes.position.count / 3);
                }
              }
            });
          }

          // Benchmark 60 frames render loop
          const t0 = performance.now();
          for (let f = 0; f < 60; f++) {
            r.render(window.__ironHorizon.gameState, 0.016);
          }
          const tElapsed = performance.now() - t0;
          const avgFrameMs = tElapsed / 60;
          const fps = Math.round(1000 / avgFrameMs);

          return {
            mapId: '${m.id}',
            totalMeshes,
            visibleMeshes,
            culledMeshes: totalMeshes - visibleMeshes,
            totalTris: Math.round(totalTris),
            avgFrameMs: parseFloat(avgFrameMs.toFixed(2)),
            fps: Math.min(60, fps)
          };
        })()`,
        returnByValue: true
      });

      const metrics = perfRes.result?.value || {};
      benchmarks.push({
        mapId: m.id,
        mapName: m.name,
        ...metrics
      });
      console.log(`Metrics for ${m.name}:`, metrics);

      // 1. Top-Down Reconnaissance Screenshot (Altitude ~3,500m looking down)
      await send('Runtime.evaluate', {
        expression: `(() => {
          const r = window.__ironHorizon.renderer;
          r.camera.position.set(0, ${m.camY}, 200);
          r.camera.lookAt(0, 0, 0);
          r.camera.updateMatrixWorld();
          r.render(window.__ironHorizon.gameState, 0.016);
        })()`
      });
      await sleep(300);
      await takeScreenshot(`map_topdown_${m.id}.png`);

      // 2. Player Perspective View
      await send('Runtime.evaluate', {
        expression: `(() => {
          const r = window.__ironHorizon.renderer;
          const p = ${JSON.stringify(m.chaseCam)};
          r.camera.position.set(p.x - 70, p.y + 25, p.z - 70);
          r.camera.lookAt(p.x, p.y + 5, p.z);
          r.camera.updateMatrixWorld();
          r.render(window.__ironHorizon.gameState, 0.016);
        })()`
      });
      await sleep(300);
      await takeScreenshot(`map_playerview_${m.id}.png`);
    }

    fs.writeFileSync('D:/IronHorizon/data/map_fps_benchmarks.json', JSON.stringify(benchmarks, null, 2));
    console.log('\nAll map screenshots and benchmarks completed successfully!');

  } catch (err) {
    console.error('Error during capture:', err);
  } finally {
    try { ws.close(); } catch (e) {}
    try { chrome.kill(); } catch (e) {}
  }
}

capture();
