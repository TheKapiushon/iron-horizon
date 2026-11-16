import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5186;
const DEBUG_PORT = 9256;
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/641bbc20-aec2-4725-89fc-c88f03cda914';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });
  await sleep(1500);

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
  for (let i = 0; i < 40; i++) {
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
      const p = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) p.reject(msg.error);
      else p.resolve(msg.result);
    }
  };

  await new Promise(r => { ws.onopen = r; });
  await send('Runtime.enable');
  await send('Page.enable');

  await sleep(1500);

  console.log('--- 1. SCENARIO 1: SAM DIRECT CONTROL RADAR SCOPE ---');
  // Start in direct control mode as sam_long
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.menuManager.controlMode = 'direct';
        window.__ironHorizon.menuManager.chosenVehicle = 'sam_long';
        window.__ironHorizon.menuManager.startGame();
        const overlay = document.getElementById('main-menu-overlay');
        if (overlay) {
          overlay.classList.remove('active');
          overlay.style.display = 'none';
        }
        const cfgModal = document.getElementById('newgame-config-modal');
        if (cfgModal) {
          cfgModal.classList.add('hidden');
          cfgModal.style.display = 'none';
        }
      })()
    `
  });

  await sleep(1200);

  // Position friendly S-400 and hostile OPFOR fighter in direct control
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon.gameState;
        // Find player unit
        let playerSam = game.getUnits().find(u => u.team === 'player' && u.type === 'sam_long');
        if (!playerSam) {
          playerSam = window.__ironHorizon.spawnUnit('sam_long', 'player', 10, 10, 0);
          game.selectUnit(playerSam.id);
        }
        playerSam.setDirectControlled(true);

        // Spawn hostile fighter circling 75m away at altitude 30m
        let enemyFighter = game.getUnits().find(u => u.team === 'enemy' && u.type === 'fighter');
        if (!enemyFighter) {
          enemyFighter = window.__ironHorizon.spawnUnit('fighter', 'enemy', 10, 85, Math.PI * 0.5);
        }
        enemyFighter.position.x = 10;
        enemyFighter.position.y = 30;
        enemyFighter.position.z = 85;

        // Force radar lock acquisition
        playerSam.lockState = 'locked';
        playerSam.radarTargetId = enemyFighter.id;
        playerSam.targetEnemyId = enemyFighter.id;
        playerSam.lockTimer = 2.5;
        playerSam.launcherElevation = 0.95;
        playerSam.radarSweepAngle = 1.8;

        const r = window.__ironHorizon.renderer;
        if (r && r.chaseCamera) {
          r.camera.position.set(10, 6, -2);
          r.camera.lookAt(10, 8, 85);
        }
      })()
    `
  });

  await sleep(1200);

  const ssScope = await send('Page.captureScreenshot', { format: 'png' });
  const bufScope = Buffer.from(ssScope.data, 'base64');
  const pathScope = `${ARTIFACT_DIR}/stage5c2_sam_radar_scope.png`;
  fs.writeFileSync(pathScope, bufScope);
  console.log(`Saved ${pathScope}`);

  console.log('--- 2. SCENARIO 2: FIGHTER COCKPIT RWR ALERT ---');
  // Switch control to Fighter under active SAM missile threat
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.setControlMode('direct');
        window.__ironHorizon.directControlHud.setVisible(true);
        const overlay = document.getElementById('main-menu-overlay');
        if (overlay) overlay.style.display = 'none';

        const game = window.__ironHorizon.gameState;
        let playerJet = game.getUnits().find(u => u.team === 'player' && u.type === 'fighter');
        if (!playerJet) {
          playerJet = window.__ironHorizon.spawnUnit('fighter', 'player', 0, 0, 0);
        }
        playerJet.position.set(0, 28, 0);
        playerJet.heading = 0;
        playerJet.pitch = -0.05;
        playerJet.roll = 0.25;
        playerJet.speed = 36;
        window.__ironHorizon.selectUnit(playerJet.id);
        playerJet.setDirectControlled(true);
        window.__ironHorizon.renderer.setDirectUnit(playerJet);

        // Mock incoming supersonic SAM missile on player's tail
        const samMissile = new (window.__ironHorizon.Projectile || game.projectiles[0]?.constructor || Object)({
          sourceUnitId: 'enemy_sam',
          sourceType: 'sam_long',
          targetUnitId: playerJet.id,
          team: 'enemy',
          startPosition: { x: 15, y: 5, z: -140 },
          targetPosition: { x: 0, y: 28, z: 0 },
          speed: 140,
          damage: 95,
          projectileType: 'missile',
          guidance: 'radar',
          turnRate: 3.5,
          vfxKey: 'vfx_sam_heavy',
          sfxKey: 'sfx_missile_launch',
          velocity: { x: -8, y: 15, z: 120 }
        });
        samMissile.position = { x: 10, y: 24, z: -85 };
        samMissile.alive = true;
        game.addProjectile(samMissile);

        // Update RWR threat structure
        playerJet.incomingMissiles = [{
          id: samMissile.id,
          distance: 88,
          eta: 0.6,
          relBearingDeg: 165,
          relBearingRad: 2.88,
          guidance: 'radar',
          isSam: true
        }];

        const r = window.__ironHorizon.renderer;
        if (r && r.chaseCamera) {
          r.camera.position.set(0, 31, -12);
          r.camera.lookAt(0, 28, 40);
        }
      })()
    `
  });

  await sleep(1000);

  const ssRwr = await send('Page.captureScreenshot', { format: 'png' });
  const bufRwr = Buffer.from(ssRwr.data, 'base64');
  const pathRwr = `${ARTIFACT_DIR}/stage5c2_fighter_rwr_alert.png`;
  fs.writeFileSync(pathRwr, bufRwr);
  console.log(`Saved ${pathRwr}`);

  console.log('--- 3. SCENARIO 3: S-400 VERTICAL VLS MISSILE LAUNCH ---');
  // External tactical screenshot of elevated S-400 firing into the sky in daylight
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const game = window.__ironHorizon.gameState;
        window.__ironHorizon.selectUnit(window.__ironHorizon.getUnits()[0].id);
        window.__ironHorizon.setCameraFollow(false);
        const r = window.__ironHorizon.renderer;
        if (r) r.setAtmosphereMode('day');

        const sx = 12;
        const sz = 8;
        let samUnit = game.getUnits().find(u => u.type === 'sam_long');
        if (!samUnit) {
          samUnit = window.__ironHorizon.spawnUnit('sam_long', 'player', sx, sz, Math.PI * 0.25);
        }
        samUnit.position.set(sx, 1.2, sz);
        samUnit.launcherElevation = 1.0; // fully elevated 90 deg VLS

        // Spawn vertical supersonic missile climbing with flame
        const vlsMissile = new (window.__ironHorizon.Projectile || game.projectiles[0]?.constructor || Object)({
          sourceUnitId: samUnit.id,
          sourceType: 'sam_long',
          targetUnitId: 'some_target',
          team: samUnit.team,
          startPosition: { x: sx, y: 5.5, z: sz },
          targetPosition: { x: sx, y: 150, z: sz + 40 },
          speed: 135,
          damage: 100,
          projectileType: 'missile',
          guidance: 'radar',
          turnRate: 3.5,
          vfxKey: 'vfx_sam_heavy',
          velocity: { x: 2, y: 85, z: 12 }
        });
        vlsMissile.position = { x: sx + 0.1, y: 11.5, z: sz + 0.4 };
        vlsMissile.alive = true;
        game.addProjectile(vlsMissile);

        // Muzzle launch flash
        if (r) {
          r.spawnMuzzleFlash(sx, 5.5, sz, 0, 1, 0);
          r.camera.position.set(sx - 12, 6.5, sz - 14);
          r.camera.lookAt(sx, 7.5, sz);
          if (r.controls) {
            r.controls.target.set(sx, 5.5, sz);
            r.controls.update();
          }
        }
      })()
    `
  });

  await sleep(1200);

  const ssLaunch = await send('Page.captureScreenshot', { format: 'png' });
  const bufLaunch = Buffer.from(ssLaunch.data, 'base64');
  const pathLaunch = `${ARTIFACT_DIR}/stage5c2_sam_launch.png`;
  fs.writeFileSync(pathLaunch, bufLaunch);
  console.log(`Saved ${pathLaunch}`);

  ws.close();
  chrome.kill();
  vite.kill();
  console.log('All Stage 5C-2 browser captures completed successfully!');
  process.exit(0);
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
