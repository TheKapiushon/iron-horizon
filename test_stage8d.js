import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5199;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9239;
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
  console.log('=== Stage 8D: Fighter Direct Flight & Dogfight Gunnery Verification ===');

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

  // 2. Launch Chrome headless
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
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      if (res.ok) {
        targetList = await res.json();
        if (targetList.length > 0) break;
      }
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debug port.');
    chrome.kill();
    server.kill();
    process.exit(1);
  }

  const pageTarget = targetList.find(t => t.type === 'page');
  const { ws, send } = await createCdpConnection(pageTarget.webSocketDebuggerUrl, 'FIGHTER');

  await send('Page.enable');
  await send('Runtime.enable');

  console.log('3. Waiting for game initialization and main menu...');
  await sleep(1500);

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      console.error('Eval error:', res.exceptionDetails.exception?.description || res.exceptionDetails.text);
      return null;
    }
    return res.result?.value;
  }

  async function takeScreenshot(filename) {
    const snap = await send('Page.captureScreenshot', { format: 'png' });
    const fullPath = path.join(ARTIFACT_DIR, filename);
    fs.writeFileSync(fullPath, Buffer.from(snap.data, 'base64'));
    console.log(`Saved screenshot -> ${filename}`);
  }

  // STEP 1: Launch game with Pre-match Direct Pilot (Fighter) selected
  console.log('4. Launching into Fighter Direct Control via pre-match menu...');
  const launchRes = await evaluate(`
    (() => {
      document.getElementById('btn-open-newgame').click();
      const chips = document.querySelectorAll('#control-mode-group .select-chip');
      chips.forEach(c => {
        if (c.getAttribute('data-val') === 'fighter') c.click();
      });
      document.getElementById('btn-launch-battle').click();
      return {
        controlMode: window.__ironHorizon.getControlMode(),
        selectedUnit: window.__ironHorizon.getSelectedUnit()?.type
      };
    })()
  `);
  console.log('Pre-match Launch Result:', launchRes);

  await sleep(1000);

  // Prevent enemy AI from attacking while we test flight
  await evaluate(`
    (() => {
      const gs = window.__ironHorizon.gameState;
      for (const u of gs.getUnits()) {
        if (u.team === 'enemy') {
          u.attackCooldownTimer = 9999;
          u.attackDamage = 0;
        }
      }
    })()
  `);

  // STEP 2: Inspect Aviation HUD components
  console.log('5. Inspecting Aviation HUD elements...');
  const hudCheck = await evaluate(`
    (() => {
      const telem = document.getElementById('dc-aviation-telemetry');
      const att = document.getElementById('dc-attitude-widget');
      const dial = document.getElementById('dc-dial-widget');
      const naval = document.getElementById('dc-naval-nav-widget');
      return {
        telemDisplay: telem ? getComputedStyle(telem).display : null,
        attitudeDisplay: att ? getComputedStyle(att).display : null,
        tankDialDisplay: dial ? getComputedStyle(dial).display : null,
        navalNavDisplay: naval ? getComputedStyle(naval).display : null,
        speedText: document.getElementById('dc-air-spd')?.textContent,
        altText: document.getElementById('dc-air-alt')?.textContent,
        thrText: document.getElementById('dc-air-thr')?.textContent
      };
    })()
  `);
  console.log('HUD Elements Display Check:', hudCheck);

  // STEP 3: Throttle and WEP (110%) Acceleration
  console.log('6. Accelerating throttle with W key to activate WEP (110%)...');
  await evaluate(`window.__ironHorizon.directInput.keys.add('KeyW')`);
  await sleep(1500); // Hold W for 1.5s
  await evaluate(`window.__ironHorizon.directInput.keys.delete('KeyW')`);

  const wepState = await evaluate(`
    (() => {
      const u = window.__ironHorizon.getSelectedUnit();
      return {
        throttlePercent: Math.round(u.throttlePercent),
        isWepActive: u.isWepActive,
        speed: +u.speed.toFixed(1),
        speedKmh: Math.round(u.speed * 3.6),
        thrDisplay: document.getElementById('dc-air-thr')?.textContent,
        wepBadgePresent: Boolean(document.querySelector('.dc-wep-badge'))
      };
    })()
  `);
  console.log('WEP Flight State:', wepState);

  await takeScreenshot('stage8d_fighter_hud.png');

  // STEP 4: Aerodynamic Banking & Attitude Indicator
  console.log('7. Testing banking turn with D key and artificial horizon...');
  await evaluate(`window.__ironHorizon.directInput.keys.add('KeyD')`);
  await sleep(600); // Bank right
  await evaluate(`window.__ironHorizon.directInput.keys.delete('KeyD')`);

  const bankState = await evaluate(`
    (() => {
      const u = window.__ironHorizon.getSelectedUnit();
      const disk = document.getElementById('dc-horizon-disk');
      return {
        heading: +u.heading.toFixed(2),
        roll: +u.roll.toFixed(2),
        pitch: +u.pitch.toFixed(2),
        horizonTransform: disk ? disk.style.transform : null
      };
    })()
  `);
  console.log('Bank Attitude State:', bankState);

  // STEP 5: Rapid-fire Cannon, Heat & Jamming
  console.log('8. Testing Cannon Rapid Fire, Overheating, and Jamming...');
  await evaluate(`window.__ironHorizon.directInput.mouseButtons.add(0)`); // Hold left click
  await sleep(2200); // Fire continuously for 2.2s
  await evaluate(`window.__ironHorizon.directInput.mouseButtons.delete(0)`); // Release

  const cannonState = await evaluate(`
    (() => {
      const u = window.__ironHorizon.getSelectedUnit();
      const heatFill = document.getElementById('dc-gun-heat-fill');
      const heatVal = document.getElementById('dc-gun-heat-val');
      const bullets = window.__ironHorizon.gameState.projectiles.filter(p => p.projectileType === 'bullet');
      return {
        ammoRemaining: u.ammo,
        gunHeat: +u.gunHeat.toFixed(2),
        isGunJammed: u.isGunJammed,
        heatValText: heatVal ? heatVal.textContent : null,
        bulletsSpawned: bullets.length
      };
    })()
  `);
  console.log('Cannon & Overheat State:', cannonState);

  // STEP 6: Dogfight Lead Indicator Reticle
  console.log('9. Spawning enemy aircraft ahead to test Dogfight Lead Indicator...');
  await evaluate(`
    (() => {
      const gs = window.__ironHorizon.gameState;
      const u = window.__ironHorizon.getSelectedUnit();
      u.speed = 32.0;
      u.pitch = 0;
      u.roll = 0;

      const enemy = gs.getUnits().find(e => e.team === 'enemy');
      if (enemy) {
        enemy.health = 200;
        enemy.speed = 22.0;
        enemy.heading = u.heading + 0.8;
        enemy.position = {
          x: u.position.x + Math.sin(u.heading) * 120,
          y: u.position.y + 1.5,
          z: u.position.z + Math.cos(u.heading) * 120
        };
      }
    })()
  `);
  await sleep(400);

  const leadState = await evaluate(`
    (() => {
      const gs = window.__ironHorizon.gameState;
      const renderer = window.__ironHorizon.renderer;
      const u = window.__ironHorizon.getSelectedUnit();
      const lead = renderer.getFighterLeadIndicator(u, gs);
      const leadEl = document.getElementById('dc-lead-marker');
      const leadText = document.getElementById('dc-lead-text');

      return {
        leadComputed: Boolean(lead),
        leadVisible: lead ? lead.visible : false,
        leadScreenX: lead ? Math.round(lead.x) : null,
        leadScreenY: lead ? Math.round(lead.y) : null,
        leadDistance: lead ? lead.distance : null,
        markerDisplay: leadEl ? getComputedStyle(leadEl).display : null,
        markerText: leadText ? leadText.textContent : null
      };
    })()
  `);
  console.log('Dogfight Lead Indicator State:', leadState);

  await takeScreenshot('stage8d_lead_indicator.png');

  // STEP 7: Flight Stall & Stall Warning Banner
  console.log('10. Cutting throttle to test stall physics and stall banner...');
  await evaluate(`
    (() => {
      const u = window.__ironHorizon.getSelectedUnit();
      u.speed = 9.0; // below 14 m/s stall threshold
      u.throttlePercent = 0;
    })()
  `);
  await sleep(500);

  const stallState = await evaluate(`
    (() => {
      const u = window.__ironHorizon.getSelectedUnit();
      const stallEl = document.getElementById('dc-stall-banner');
      return {
        speed: +u.speed.toFixed(1),
        isStalled: u.isStalled,
        stallDisplay: stallEl ? getComputedStyle(stallEl).display : null,
        stallText: stallEl ? stallEl.textContent : null
      };
    })()
  `);
  console.log('Flight Stall State:', stallState);

  await takeScreenshot('stage8d_stall_warning.png');

  // STEP 8: Ground Crash Detection
  console.log('11. Testing crash detection on ground...');
  const crashState = await evaluate(`
    (() => {
      const gs = window.__ironHorizon.gameState;
      const UnitClass = gs.getUnits()[0]?.constructor;
      if (!UnitClass) return { error: 'Unit class not accessible', playerLostCount: gs.playerLostCount };

      const testFighter = new UnitClass({
        type: 'fighter',
        team: 'player',
        x: 0,
        z: 0,
        heading: 0
      });
      testFighter.position.y = 0.2; // at ground level
      testFighter.pitch = -0.5;
      testFighter.speed = 30.0;
      testFighter.applyDirectCommand({ throttle: 0, steer: 0, aimDirection: { x: 0, y: -0.5, z: 1.0 } });
      testFighter._updateFighterDirectPhysics(0.05, gs);

      return {
        health: testFighter.health,
        isCrashed: testFighter.isCrashed,
        altitude: +testFighter.position.y.toFixed(2),
        playerLostCount: gs.playerLostCount
      };
    })()
  `);
  console.log('Crash State:', crashState);

  console.log('=== Stage 8D All Verifications Complete! ===');

  await ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}

main().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
