import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5188;
const DEBUG_PORT = 9258;
const URL = `http://127.0.0.1:${PORT}/`;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/641bbc20-aec2-4725-89fc-c88f03cda914';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function run() {
  console.log('Starting Vite server on port', PORT);
  const vite = spawn('npx.cmd', ['vite', '--port', PORT.toString(), '--strictPort'], {
    cwd: 'D:\\IronHorizon',
    stdio: 'pipe'
  });
  await sleep(1500);

  console.log('Launching headless Chrome on port', DEBUG_PORT);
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

  // --- SCENARIO 1: Tank Direct Control Combat, Subsystems & Damage Numbers ---
  console.log('--- 1. SCENARIO 1: TANK COMBAT, SUBSYSTEMS & HIT FEEDBACK ---');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        window.__ironHorizon.menuManager.controlMode = 'direct';
        window.__ironHorizon.menuManager.chosenVehicle = 'tank';
        window.__ironHorizon.menuManager.startGame();
      })()
    `
  });
  await sleep(1500);

  // Trigger hit on player tank: damage tracks & engine, show floating damage and hit banner
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const app = window.__ironHorizon;
        const player = app.gameState.getSelectedUnit ? app.gameState.getSelectedUnit() : null;
        if (player) {
          player.takeArmorDamage(55, { x: player.position.x, y: player.position.y + 0.5, z: player.position.z - 2 }, { x: 0, y: 0, z: 1 }, 'ap');
          app.gameState.recentImpacts.push({
            x: player.position.x,
            y: player.position.y + 1.2,
            z: player.position.z - 1.5,
            surface: 'land',
            hitUnitId: player.id,
            timestamp: Date.now(),
            hitDetails: {
              damageDealt: 57,
              hitZone: 'rear',
              subsystemHit: 'engine',
              ricochet: false
            }
          });
        }
      })()
    `
  });
  await sleep(350);

  const shot1 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5d_tank_combat.png`, Buffer.from(shot1.data, 'base64'));
  console.log('Saved stage5d_tank_combat.png');

  // --- SCENARIO 2: Persistent Battlefield Wreck on Terrain ---
  console.log('--- 2. SCENARIO 2: PERSISTENT BATTLEFIELD WRECK ---');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const app = window.__ironHorizon;
        const player = app.gameState.getSelectedUnit();
        // Add persistent charred wreck right in front of player tank
        app.gameState.wrecks.push({
          id: 'wreck_test_1',
          unitId: 'enemy_tank_dead',
          unitType: 'tank',
          team: 'enemy',
          position: { x: player.position.x + 3.5, y: player.position.y, z: player.position.z + 8.0 },
          heading: 0.8,
          pitch: 0.1,
          roll: -0.15,
          timeOfDeath: app.gameState.time,
          lifetime: 40.0
        });
        // Add smoke screen near wreck
        app.gameState.addSmokeScreen({
          x: player.position.x - 4.0,
          y: player.position.y,
          z: player.position.z + 9.0,
          radius: 12.0,
          duration: 15.0
        });
      })()
    `
  });
  await sleep(600);

  const shot2 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5d_wreck_persistence.png`, Buffer.from(shot2.data, 'base64'));
  console.log('Saved stage5d_wreck_persistence.png');

  // --- SCENARIO 3: Ship Combat & Anti-Air Defense Battery ---
  console.log('--- 3. SCENARIO 3: SHIP AUTOMATED ANTI-AIR & COMPARTMENTS ---');
  await send('Runtime.evaluate', {
    expression: `
      (() => {
        const app = window.__ironHorizon;
        // Switch to direct control ship
        const ship = app.gameState.getUnits().find(u => u.type === 'ship');
        if (ship) {
          app.gameState.selectUnit(ship.id);
          app.renderer.setDirectUnit(ship);
          ship.takeCompartmentDamage(75, { x: ship.position.x, y: 1.0, z: ship.position.z }, 'shell');

          // Spawn approaching hostile jet
          let jet = app.gameState.getUnits().find(u => u.domain === 'air' && u.team !== ship.team);
          if (jet) {
            jet.position.x = ship.position.x + 20;
            jet.position.y = 12;
            jet.position.z = ship.position.z + 20;
          }
        }
      })()
    `
  });
  await sleep(600);

  const shot3 = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`${ARTIFACT_DIR}/stage5d_ship_combat.png`, Buffer.from(shot3.data, 'base64'));
  console.log('Saved stage5d_ship_combat.png');

  console.log('All 3 screenshots saved successfully!');

  // Cleanup
  chrome.kill();
  vite.kill();
  process.exit(0);
}

run().catch(err => {
  console.error('Browser test failed:', err);
  process.exit(1);
});
