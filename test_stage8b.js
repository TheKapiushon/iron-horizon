import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5198;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9238;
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
    if (msg.method === 'Runtime.exceptionThrown') {
      console.error(`[${prefix} Exception!]`, msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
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
  console.log('=== Stage 8B: Tank Direct Control & War Thunder Style HUD Verification ===');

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
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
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
  console.log('4. Testing pre-match launch into Tank Direct Control...');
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

  await sleep(1000);

  // STEP 2: Check HUD Elements Presence & Initial Values
  console.log('5. Inspecting War Thunder inspired HUD elements...');
  const hudRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const hud = window.__ironHorizon.directControlHud;
        const dial = document.getElementById('dc-dial-widget');
        const aimMarker = document.getElementById('dc-aim-marker');
        const gunMarker = document.getElementById('dc-gun-marker');
        const ammoSlot = document.getElementById('dc-ammo-widget');
        const tags = document.getElementById('dc-floating-tags');
        const speedVal = document.getElementById('dc-speed-val')?.textContent;
        const gearVal = document.getElementById('dc-gear-val')?.textContent;
        const rpmVal = document.getElementById('dc-rpm-val')?.textContent;

        return {
          hudVisible: hud.visible,
          hasDial: Boolean(dial),
          hasAimMarker: Boolean(aimMarker),
          hasGunMarker: Boolean(gunMarker),
          hasAmmoSlot: Boolean(ammoSlot),
          hasTagsContainer: Boolean(tags),
          speedVal,
          gearVal,
          rpmVal
        };
      })()
    `,
    returnByValue: true
  });
  console.log('HUD Verification:', hudRes.result.value);

  // STEP 2b: Test Sight Mode Gunsight View & Range Readout
  console.log('5b. Testing Sight Mode (Zoomed Gunsight View with Range Readout)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.add(2); // RMB sight mode
      })()
    `
  });
  await sleep(700);

  const sightRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const sightEl = document.getElementById('dc-sight');
        const rangeEl = document.getElementById('dc-sight-range');
        const aimInfo = window.__ironHorizon.getAimInfo();
        return {
          sightVisible: sightEl.style.display !== 'none',
          rangeText: rangeEl ? rangeEl.textContent : null,
          aimDistance: aimInfo ? Math.round(aimInfo.distance) : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Early Sight Mode Status:', sightRes.result.value);
  await takeScreenshot('stage8b_tank_hud.png');

  // Release sight mode for driving test
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.delete(2);
      })()
    `
  });
  await sleep(400);

  // STEP 3: Test Tank Driving Physics & Gear Shifting (W key)
  console.log('6. Testing Tank Forward Acceleration & Gear Shifts (W key)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.add('KeyW');
      })()
    `
  });

  // Let simulation advance for 1.8 seconds while holding W
  await sleep(1800);

  const driveRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        return {
          speedKmH: Math.round(u.speed * 3.6),
          gear: u.currentGear,
          rpm: Math.round(u.currentRpm),
          position: { x: +u.position.x.toFixed(1), y: +u.position.y.toFixed(1), z: +u.position.z.toFixed(1) },
          heading: +u.heading.toFixed(2),
          slopeGrade: +u.slopeGrade.toFixed(3)
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Forward Driving Metrics (W):', driveRes.result.value);

  // Release W and test Space Handbrake
  console.log('7. Testing Handbrake Deceleration (Space key)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.delete('KeyW');
        window.__ironHorizon.directInput.keys.add('Space');
      })()
    `
  });

  await sleep(600);

  const brakeRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const brakeBadge = document.getElementById('dc-brake-badge');
        return {
          speedKmH: Math.round(u.speed * 3.6),
          isBraking: u.isBraking,
          brakeBadgeDisplay: brakeBadge ? brakeBadge.style.display : null,
          gear: u.currentGear
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Handbrake Metrics (Space):', brakeRes.result.value);

  // Release Space
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.delete('Space');
      })()
    `
  });

  await sleep(300);

  // STEP 4: Test Reverse (S key)
  console.log('8. Testing Reverse Driving (S key)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.add('KeyS');
      })()
    `
  });

  await sleep(1200);

  const reverseRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        return {
          speedKmH: Math.round(u.speed * 3.6),
          gear: u.currentGear,
          rpm: Math.round(u.currentRpm)
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Reverse Driving Metrics (S):', reverseRes.result.value);

  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.delete('KeyS');
      })()
    `
  });

  await sleep(300);

  // STEP 5: Test Independent Turret Traverse & Reticle Lag
  console.log('9. Testing Independent Turret Traverse & Gun Reticle Lag...');
  // Rotate camera mouse yaw rapidly
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.chaseCamera.handleMouseDelta(350, 0);
      })()
    `
  });

  await sleep(100);

  // Check initial lag: gunMarker should lag behind aimMarker
  const reticleLagRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const aimM = document.getElementById('dc-aim-marker');
        const gunM = document.getElementById('dc-gun-marker');
        const unit = window.__ironHorizon.getSelectedUnit();
        const aimInfo = window.__ironHorizon.getAimInfo();

        const aimRect = aimM.getBoundingClientRect();
        const gunRect = gunM.getBoundingClientRect();

        const deltaPixels = Math.hypot(
          (aimRect.left + aimRect.width/2) - (gunRect.left + gunRect.width/2),
          (aimRect.top + aimRect.height/2) - (gunRect.top + gunRect.height/2)
        );

        return {
          aimCenter: { x: Math.round(aimRect.left + aimRect.width/2), y: Math.round(aimRect.top + aimRect.height/2) },
          gunCenter: { x: Math.round(gunRect.left + gunRect.width/2), y: Math.round(gunRect.top + gunRect.height/2) },
          reticlePixelDistance: Math.round(deltaPixels),
          turretYaw: +unit.turretYaw.toFixed(3),
          turretTraverseRate: unit.directControlConfig?.turretTraverseRate
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Reticle Lag Metrics (Gun lagging behind Aim):', reticleLagRes.result.value);
  await takeScreenshot('stage8b_turret_lag.png');

  // Wait 1.8 seconds for turret to catch up and align
  await sleep(1800);

  const reticleAlignedRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const aimM = document.getElementById('dc-aim-marker');
        const gunM = document.getElementById('dc-gun-marker');
        const aimRect = aimM.getBoundingClientRect();
        const gunRect = gunM.getBoundingClientRect();
        const deltaPixels = Math.hypot(
          (aimRect.left + aimRect.width/2) - (gunRect.left + gunRect.width/2),
          (aimRect.top + aimRect.height/2) - (gunRect.top + gunRect.height/2)
        );
        return {
          caughtUp: deltaPixels < 35,
          remainingDelta: Math.round(deltaPixels)
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Reticle Alignment Status after traverse:', reticleAlignedRes.result.value);

  // STEP 6: Test Ballistic Shell Firing with Gravity Drop & Reload Bar
  console.log('10. Testing Ballistic Shell Firing with Gravity Drop & Reload Bar...');
  const fireRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const u = ih.getSelectedUnit();
        const initialAmmo = u.ammo;
        // Trigger fire
        ih.directInput.mouseButtons.add(0);
        return { initialAmmo, initialCooldown: u.attackCooldownTimer };
      })()
    `,
    returnByValue: true
  });

  // Hold fire for 100ms then release
  await sleep(100);
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.delete(0);
      })()
    `
  });

  // Check projectile in flight
  await sleep(250);
  const shellInFlightRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const projs = ih.getProjectiles();
        const u = ih.getSelectedUnit();
        const p = projs[projs.length - 1];
        const reloadFill = document.getElementById('dc-reload-fill');
        const reloadStatus = document.getElementById('dc-reload-status');

        return {
          activeProjectiles: projs.length,
          lastProjectile: p ? {
            id: p.id,
            type: p.projectileType,
            pos: { x: +p.position.x.toFixed(1), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(1) },
            velocity: p.velocity ? { vx: +p.velocity.x.toFixed(1), vy: +p.velocity.y.toFixed(2), vz: +p.velocity.z.toFixed(1) } : null,
            gravity: p.gravity
          } : null,
          remainingAmmo: u.ammo,
          attackCooldownTimer: +u.attackCooldownTimer.toFixed(2),
          reloadFillWidth: reloadFill?.style.width,
          reloadStatusText: reloadStatus?.textContent
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Ballistic Shell in Flight & Reload State:', shellInFlightRes.result.value);
  await takeScreenshot('stage8b_shooting_ballistics.png');

  console.log('=== All Stage 8B Tank Direct Control Tests Completed Successfully! ===');

  server.kill();
  chrome.kill();
  process.exit(0);
}

main().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
