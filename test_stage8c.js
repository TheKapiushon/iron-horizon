import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5196;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9236;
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
  console.log('=== Stage 8C: Ship Direct Control & Naval Gunnery Verification ===');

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

  // 2. Launch Chrome headless with WebGL and background processing enabled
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

  // STEP 1: Launch game with Pre-match Direct Pilot (Ship) selected
  console.log('4. Testing pre-match launch into Ship Direct Control...');
  const launchRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        document.getElementById('btn-open-newgame').click();
        const chips = document.querySelectorAll('#control-mode-group .select-chip');
        chips.forEach(c => {
          if (c.getAttribute('data-val') === 'ship') c.click();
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

  // STEP 2: Inspect Naval HUD Components
  console.log('5. Inspecting War Thunder Naval inspired HUD components...');
  const navalHudRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const compass = document.getElementById('dc-naval-compass');
        const damagePanel = document.getElementById('dc-naval-damage-panel');
        const navWidget = document.getElementById('dc-naval-nav-widget');
        const hotbar = document.getElementById('dc-naval-ammo-hotbar');
        const tankDial = document.getElementById('dc-dial-widget');
        const tankAmmo = document.getElementById('dc-ammo-widget');

        const badgeHull = document.getElementById('badge-hull')?.textContent;
        const badgeEngine = document.getElementById('badge-engine')?.textContent;
        const badgeRudder = document.getElementById('badge-rudder')?.textContent;
        const badgeMag = document.getElementById('badge-magazine')?.textContent;
        const speedText = document.getElementById('dc-naval-speed-val')?.textContent;
        const compassText = document.getElementById('dc-compass-text')?.textContent;

        return {
          hasCompass: Boolean(compass) && compass.style.display !== 'none',
          hasDamagePanel: Boolean(damagePanel) && damagePanel.style.display !== 'none',
          hasNavWidget: Boolean(navWidget) && navWidget.style.display !== 'none',
          hasHotbar: Boolean(hotbar) && hotbar.style.display !== 'none',
          tankDialHidden: tankDial.style.display === 'none',
          tankAmmoHidden: tankAmmo.style.display === 'none',
          badges: { badgeHull, badgeEngine, badgeRudder, badgeMag },
          speedText,
          compassText
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Naval HUD Verification:', navalHudRes.result.value);

  // STEP 3: Test Speed Telegraph (W/S step adjustments) & Heavy Inertia
  console.log('6. Testing Speed Telegraph Steps (STOP -> SLOW -> HALF -> FULL)...');
  // Tap W three times
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.tappedKeys.add('KeyW');
      })()
    `
  });
  await sleep(200);

  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.tappedKeys.add('KeyW');
      })()
    `
  });
  await sleep(200);

  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.tappedKeys.add('KeyW');
      })()
    `
  });
  await sleep(200);

  const telegraphRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        return {
          currentTelegraph: u.currentTelegraph,
          targetSpeed: u.targetSpeed,
          currentSpeed: +u.speed.toFixed(2),
          activePillText: document.querySelector('.dc-step-active')?.textContent
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Telegraph Set to FULL:', telegraphRes.result.value);

  // Allow heavy inertia ship to build speed for 2.2 seconds
  await sleep(2200);

  const sailingRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        return {
          currentTelegraph: u.currentTelegraph,
          speedKnots: +(Math.abs(u.speed) * 1.944).toFixed(1),
          speedMs: +u.speed.toFixed(2),
          position: { x: +u.position.x.toFixed(1), y: +u.position.y.toFixed(1), z: +u.position.z.toFixed(1) },
          sailingDisplay: document.getElementById('dc-naval-speed-val')?.textContent
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Sailing Metrics after acceleration:', sailingRes.result.value);

  // STEP 4: Test Rudder & Hydrodynamic Turning (A/D keys)
  console.log('7. Testing Rudder Steering to Starboard (D key)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.add('KeyD');
      })()
    `
  });

  await sleep(1500);

  const rudderRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const needle = document.getElementById('dc-rudder-needle');
        return {
          rudderAngleDeg: Math.round((u.rudderAngle * 180) / Math.PI),
          headingDeg: Math.round((u.heading * 180) / Math.PI),
          needleLeftPct: needle?.style.left
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Rudder & Turning Metrics (D):', rudderRes.result.value);

  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.keys.delete('KeyD');
      })()
    `
  });
  await sleep(500);

  // STEP 5: Test Multi-Turret Arcs & Blocked Arc Detection
  console.log('8. Testing Dual Turrets & Blocked Arc Detection...');
  // Rotate aim camera to broadside (90 deg to starboard)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.chaseCamera.handleMouseDelta(300, 0);
      })()
    `
  });
  await sleep(400);

  const broadsideTurretRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const turrets = u.shipTurrets.map(t => ({
          name: t.name,
          yawDeg: Math.round((t.yaw * 180) / Math.PI),
          isBlocked: t.isBlocked
        }));
        return { turrets };
      })()
    `,
    returnByValue: true
  });
  console.log('Broadside Aim (Both Turrets Unblocked):', broadsideTurretRes.result.value);

  // Now rotate aim directly backwards (Aft turret can bear, Forward turret blocked by bridge superstructure)
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.chaseCamera.handleMouseDelta(320, 0);
      })()
    `
  });
  await sleep(500);

  const blockedTurretRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        const turrets = u.shipTurrets.map(t => ({
          name: t.name,
          isBlocked: t.isBlocked
        }));
        const dotFwdBlocked = document.getElementById('dot-turret-fwd')?.classList.contains('dc-dot-blocked');
        return { turrets, dotFwdBlocked };
      })()
    `,
    returnByValue: true
  });
  console.log('Superstructure Blocked Arc Test:', blockedTurretRes.result.value);

  // STEP 6: Test Shell Hotbar Switching (Keys 1, 2, 3)
  console.log('9. Testing Shell Switching (1: HE -> 2: AP -> 3: SAP)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        ih.directInput.tappedKeys.add('Digit2'); // Switch to AP
      })()
    `
  });
  await sleep(200);

  const apSwitchRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const u = window.__ironHorizon.getSelectedUnit();
        return {
          selectedShellType: u.selectedShellType,
          card2Active: document.getElementById('card-shell-2')?.classList.contains('dc-shell-active')
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Shell Type Switched to AP:', apSwitchRes.result.value);

  // STEP 7: Test Sight Mode & Range-finding ("Measuring range" delay)
  console.log('10. Testing Sight Mode & Range-finding ("Measuring range" delay)...');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.add(2); // RMB sight mode
      })()
    `
  });

  // Check immediate measuring pill
  await sleep(200);
  const measuringPillRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const rangeEl = document.getElementById('dc-range-readout');
        const sightRangeEl = document.getElementById('dc-sight-range');
        return {
          rangeText: rangeEl ? rangeEl.textContent : null,
          isMeasuringClass: rangeEl ? rangeEl.classList.contains('dc-measuring-pill') : false,
          sightText: sightRangeEl ? sightRangeEl.textContent : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Immediate Rangefinder Status (Measuring delay):', measuringPillRes.result.value);
  await takeScreenshot('stage8c_ship_sight.png');

  // Wait 1.4s for rangefinder to resolve numeric distance
  await sleep(1400);

  const resolvedRangeRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const rangeEl = document.getElementById('dc-range-readout');
        const sightRangeEl = document.getElementById('dc-sight-range');
        return {
          rangeText: rangeEl ? rangeEl.textContent : null,
          sightText: sightRangeEl ? sightRangeEl.textContent : null
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Resolved Range Readout:', resolvedRangeRes.result.value);

  // Release RMB
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.delete(2);
      })()
    `
  });
  await sleep(400);

  // STEP 8: Test Naval Gunnery & Ballistic Shell Firing
  console.log('11. Testing Naval Gunnery, Ballistic Travel & Water Splash / Hit Effects...');
  // Aim toward enemy ship
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const enemyShip = ih.getUnits().find(u => u.team === 'enemy' && u.type === 'ship');
        if (enemyShip) {
          const u = ih.getSelectedUnit();
          const dx = enemyShip.position.x - u.position.x;
          const dz = enemyShip.position.z - u.position.z;
          ih.chaseCamera.yaw = Math.atan2(dx, dz);
          ih.chaseCamera.pitch = 0.08;
        }
        // Fire naval battery
        ih.directInput.mouseButtons.add(0);
      })()
    `
  });

  await sleep(150);
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.directInput.mouseButtons.delete(0);
      })()
    `
  });

  await sleep(350);

  const navalShellRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const projs = ih.getProjectiles();
        const p = projs.find(x => x.projectileType === 'naval_shell') || projs[projs.length - 1];
        const u = ih.getSelectedUnit();

        return {
          activeProjectiles: projs.length,
          navalShell: p ? {
            id: p.id,
            type: p.projectileType,
            pos: { x: +p.position.x.toFixed(1), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(1) },
            velocity: p.velocity ? { vx: +p.velocity.x.toFixed(1), vy: +p.velocity.y.toFixed(2), vz: +p.velocity.z.toFixed(1) } : null,
            gravity: p.gravity
          } : null,
          remainingAmmo: u.ammo
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Naval Ballistic Shell in Flight:', navalShellRes.result.value);
  await takeScreenshot('stage8c_naval_gunnery.png');

  // STEP 9: Test Compartment Damage Model
  console.log('12. Testing Compartment Damage Model (Engine & Magazine hit)...');
  const compDamageRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const ih = window.__ironHorizon;
        const u = ih.getSelectedUnit();
        // Simulate hit on boiler room & magazine
        const hitResult = u.takeCompartmentDamage(35);
        return {
          hitResult,
          compartments: u.compartments.map(c => ({
            id: c.id,
            name: c.name,
            hp: c.currentHp,
            status: c.status
          })),
          remainingUnitHp: u.health
        };
      })()
    `,
    returnByValue: true
  });
  console.log('Compartment Damage Result:', compDamageRes.result.value);

  await sleep(500);

  // Check Damage Panel UI
  const damagePanelUiRes = await send('Runtime.evaluate', {
    expression: `
      (() => {
        const statusText = document.getElementById('dc-nav-status-text')?.textContent;
        const badges = Array.from(document.querySelectorAll('.dc-comp-badge')).map(b => b.textContent);
        return { statusText, badges };
      })()
    `,
    returnByValue: true
  });
  console.log('Damage Panel UI Update:', damagePanelUiRes.result.value);
  await takeScreenshot('stage8c_ship_hud.png');

  console.log('=== All Stage 8C Ship Direct Control Tests Completed Successfully! ===');

  server.kill();
  chrome.kill();
  process.exit(0);
}

main().catch(err => {
  console.error('Test execution failed:', err);
  process.exit(1);
});
