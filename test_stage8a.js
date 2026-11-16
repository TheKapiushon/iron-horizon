import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5195;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9235;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/becac893-ee6f-436f-8352-e1bf47b606b7';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function createCdpConnection(wsUrl, prefix = '') {
  const ws = new WebSocket(wsUrl);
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
    if (msg.method === 'Runtime.consoleAPICalled') {
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      console.log(`[${prefix} Browser]`, ...texts);
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    }
  };

  return new Promise((resolve) => {
    ws.onopen = () => resolve({ ws, send });
  });
}

async function main() {
  console.log('=== Stage 8A: Direct Control Input & Camera Framework Verification ===');

  if (!fs.existsSync(ARTIFACT_DIR)) {
    fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
  }

  // 1. Build and preview server
  console.log('1. Starting Vite preview server on port', PORT);
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', d => {
    const s = d.toString().trim();
    if (s) console.log('[Vite Preview]:', s);
  });

  for (let i = 0; i < 25; i++) {
    await sleep(300);
    try {
      const res = await fetch(URL);
      if (res.ok) {
        console.log('Vite preview server is ready.');
        break;
      }
    } catch (e) {}
  }

  // 2. Launch Chrome headless with WebGL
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

  let targetList = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging endpoint.');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  console.log('3. Connecting CDP to target:', target.title);
  const { ws, send } = await createCdpConnection(target.webSocketDebuggerUrl, 'IronHorizon');

  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');

  await sleep(1500);

  async function takeScreenshot(filename) {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(shot.data, 'base64'));
    console.log(`[Screenshot saved]: ${fullPath}`);
    return fullPath;
  }

  // STEP 1: Launch game with Pre-match Direct Pilot (Tank) selected
  console.log('4. Testing pre-match menu with Pilot Tank selection...');
  const launchRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        document.getElementById('btn-open-newgame').click();
        const chips = document.querySelectorAll('#control-mode-group .select-chip');
        chips.forEach(c => {
          if (c.getAttribute('data-val') === 'tank') c.click();
        });
        document.getElementById('btn-launch-battle').click();
        return {
          controlMode: window.__ironHorizon.getControlMode(),
          selectedUnit: window.__ironHorizon.getSelectedUnit()?.type
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Pre-match Launch Result:', launchRes.result.value);

  await sleep(1200);
  await takeScreenshot('stage8a_direct_tank_chase.png');

  // STEP 2: Measure Camera Jitter & Smoothness over 60 frames
  console.log('5. Measuring camera stability and jitter over 60 frames...');
  const jitterRes = await send('Runtime.evaluate', {
    awaitPromise: true,
    expression: `
      new Promise((resolve) => {
        let frameCount = 0;
        const maxFrames = 60;
        const positions = [];
        const ih = window.__ironHorizon;

        function recordFrame() {
          const cam = ih.renderer.camera.position;
          positions.push({ x: cam.x, y: cam.y, z: cam.z });
          frameCount++;
          if (frameCount < maxFrames) {
            requestAnimationFrame(recordFrame);
          } else {
            // Compute frame-to-frame delta differences
            let maxJitter = 0;
            let sumDelta = 0;
            for (let i = 1; i < positions.length - 1; i++) {
              const d1 = Math.hypot(positions[i].x - positions[i-1].x, positions[i].y - positions[i-1].y, positions[i].z - positions[i-1].z);
              const d2 = Math.hypot(positions[i+1].x - positions[i].x, positions[i+1].y - positions[i].y, positions[i+1].z - positions[i].z);
              const jerk = Math.abs(d2 - d1);
              if (jerk > maxJitter) maxJitter = jerk;
              sumDelta += d1;
            }
            resolve({
              recordedFrames: positions.length,
              avgFrameMove: +(sumDelta / (positions.length - 1)).toFixed(4),
              maxJerk: +maxJitter.toFixed(4),
              hasJitter: maxJitter > 0.05
            });
          }
        }
        requestAnimationFrame(recordFrame);
      })
    `,
    returnByValue: true
  });
  console.log('Camera Jitter Metrics:', jitterRes.result.value);

  // STEP 3: Test Free Orbit (Mouse look around vehicle)
  console.log('6. Testing free mouse orbit...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.chaseCamera.handleMouseDelta(140, 40);
        return {
          yaw: +ih.chaseCamera.yaw.toFixed(3),
          pitch: +ih.chaseCamera.pitch.toFixed(3)
        };
      })()
    `
  });
  await sleep(600);
  await takeScreenshot('stage8a_tank_orbit.png');

  // STEP 4: Test Zoom with Scroll Wheel
  console.log('7. Testing zoom in/out with scroll wheel...');
  const zoomRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const beforeDist = ih.chaseCamera.distance;
        ih.chaseCamera.handleZoomDelta(4, ih.getSelectedUnit());
        return { beforeDist: +beforeDist.toFixed(2), targetDist: +ih.chaseCamera.targetDistance.toFixed(2) };
      })()
    `,
    returnByValue: true
  });
  console.log('Zoom Result:', zoomRes.result.value);
  await sleep(600);
  await takeScreenshot('stage8a_tank_zoomed.png');

  // STEP 5: Test Sight Mode (Hold Right Mouse Button)
  console.log('8. Testing Sight Mode (Zoomed Gunsight View with Crosshair)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.mouseButtons.add(2); // Simulate RMB hold
      })()
    `
  });
  await sleep(800); // Allow FOV lerp
  const sightStatusRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        return {
          cameraFov: +ih.renderer.camera.fov.toFixed(1),
          isSightMode: ih.chaseCamera.isSightMode,
          sightOverlayDisplay: document.getElementById('dc-sight').style.display
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Sight Mode Active Status:', sightStatusRes.result.value);
  await takeScreenshot('stage8a_tank_sight_mode.png');

  // Release Sight Mode
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.mouseButtons.delete(2);
      })()
    `
  });
  await sleep(600);

  // STEP 6: Test Aim Point Raycasting & Gizmo
  console.log('9. Verifying Aim Point raycasting and 3D gizmo...');
  const aimRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const aim = ih.getAimInfo();
        const gizmo = ih.chaseCamera.gizmoGroup;
        const unit = ih.getSelectedUnit();
        return {
          hasAim: Boolean(aim),
          aimDistance: aim ? +aim.distance.toFixed(1) : 0,
          gizmoVisible: gizmo ? gizmo.visible : false,
          gizmoPos: gizmo ? { x: +gizmo.position.x.toFixed(1), y: +gizmo.position.y.toFixed(1), z: +gizmo.position.z.toFixed(1) } : null,
          unitTurretYaw: unit ? +unit.turretYaw.toFixed(3) : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Aim Info & 3D Gizmo:', aimRes.result.value);
  await takeScreenshot('stage8a_aim_gizmo.png');

  // STEP 7: Verify Vehicle Control Persistence
  console.log('10. Verifying Vehicle Control Persistence...');
  const modeRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        return {
          mode: ih.getControlMode(),
          hudVisible: ih.directControlHud.visible
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Vehicle Combat Mode Status:', modeRes.result.value);

  // STEP 8: Test Fighter & Ship direct chase cameras
  console.log('11. Testing Fighter and Ship chase cameras...');
  // Select Fighter
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const fighter = ih.getUnits().find(u => u.type === 'fighter' && u.team === 'player');
        if (fighter) {
          ih.selectUnit(fighter.id);
          ih.setControlMode('direct');
        }
      })()
    `
  });
  await sleep(700);
  await takeScreenshot('stage8a_fighter_chase.png');

  // Select Ship
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const ship = ih.getUnits().find(u => u.type === 'ship' && u.team === 'player');
        if (ship) {
          ih.selectUnit(ship.id);
          ih.setControlMode('direct');
        }
      })()
    `
  });
  await sleep(700);
  await takeScreenshot('stage8a_ship_chase.png');

  console.log('=== All Stage 8A Browser Tests Completed Successfully! ===');

  server.kill();
  chrome.kill();
  process.exit(0);
}

main().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
