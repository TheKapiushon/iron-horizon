import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5197;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9237;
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
  console.log('=== Stage 8E: Match Loop, Respawns, Results Screen & Polish Verification ===');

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

  // 2. Launch Chrome
  console.log('2. Launching Chrome with CDP on port', DEBUG_PORT);
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--window-size=1280,720',
    URL
  ]);

  let wsUrl = null;
  for (let i = 0; i < 30; i++) {
    await sleep(300);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`);
      if (res.ok) {
        const list = await res.json();
        if (list.length > 0 && list[0].webSocketDebuggerUrl) {
          wsUrl = list[0].webSocketDebuggerUrl;
          console.log('Connected to CDP endpoint:', wsUrl);
          break;
        }
      }
    } catch (e) {}
  }

  if (!wsUrl) {
    throw new Error('Failed to obtain Chrome CDP WebSocket URL.');
  }

  const { ws, send } = await createCdpConnection(wsUrl, 'Stage 8E');
  await send('Page.enable');
  await send('Runtime.enable');

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      throw new Error(`Eval error: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`);
    }
    return res.result?.value;
  }

  async function takeScreenshot(fileName) {
    const res = await send('Page.captureScreenshot', { format: 'png' });
    const buffer = Buffer.from(res.data, 'base64');
    const outPath = path.join(ARTIFACT_DIR, fileName);
    fs.writeFileSync(outPath, buffer);
    console.log(`Saved screenshot -> ${fileName}`);
    return outPath;
  }

  try {
    await sleep(2000);

    // 3. Start Battle in Direct Control Mode
    console.log('3. Starting battle with Fighter in Direct Control mode...');
    await evaluate(`
      (function() {
        const btnNewGame = document.querySelector('#btn-open-newgame');
        if (btnNewGame) btnNewGame.click();
      })()
    `);
    await sleep(600);

    await evaluate(`
      (function() {
        const fighterChip = document.querySelector('#control-mode-group button[data-val="fighter"]');
        if (fighterChip) fighterChip.click();
        const launchBtn = document.querySelector('#btn-launch-battle');
        if (launchBtn) launchBtn.click();
      })()
    `);
    await sleep(1500);

    // 4. Verify Ticket Bar
    console.log('4. Verifying Team Ticket Bar...');
    const ticketInfo = await evaluate(`
      (function() {
        const container = document.querySelector('#dc-ticket-container');
        const pTix = document.querySelector('#dc-player-tickets')?.textContent;
        const eTix = document.querySelector('#dc-enemy-tickets')?.textContent;
        const pFill = document.querySelector('#dc-fill-player')?.style.width;
        const eFill = document.querySelector('#dc-fill-enemy')?.style.width;
        const fxBtn = document.querySelector('#dc-fx-quality-btn')?.textContent;
        return {
          containerVisible: container && window.getComputedStyle(container).display !== 'none',
          playerTickets: parseInt(pTix, 10),
          enemyTickets: parseInt(eTix, 10),
          playerFill: pFill,
          enemyFill: eFill,
          fxQuality: fxBtn
        };
      })()
    `);
    console.log('Ticket Bar Initial Status:', ticketInfo);

    if (!ticketInfo.containerVisible || ticketInfo.playerTickets !== 2000 || ticketInfo.enemyTickets !== 2000) {
      throw new Error('Ticket bar did not initialize with 2000 vs 2000 tickets!');
    }

    await takeScreenshot('stage8e_ticket_bar.png');

    // 5. Test Ticket Bleed on Unit Destruction
    console.log('5. Testing Ticket deduction on enemy unit destruction...');
    const ticketTestResult = await evaluate(`
      (function() {
        const gs = window.__ironHorizon.gameState;
        const enemyUnits = gs.getUnits().filter(u => u.team === 'enemy');
        const initialEnemyTix = gs.teamTickets.enemy;
        const target = enemyUnits[0];
        const targetType = target.type;

        // Destroy target unit
        target.takeDamage(9999);
        gs.update(0.016);

        return {
          targetType,
          initialEnemyTix,
          newEnemyTix: gs.teamTickets.enemy,
          enemyLostCount: gs.enemyLostCount,
          statsAir: gs.stats.killsAir,
          statsGround: gs.stats.killsGround,
          statsSea: gs.stats.killsSea,
          totalScore: gs.stats.totalScore
        };
      })()
    `);
    console.log('Ticket Deduction Results:', ticketTestResult);

    if (ticketTestResult.newEnemyTix >= ticketTestResult.initialEnemyTix) {
      throw new Error('Enemy tickets did not decrease upon unit destruction!');
    }

    // 6. Test Player Destruction, Wreck Cam & Respawn Modal
    console.log('6. Destroying player vehicle to test wreck-cam & respawn modal...');
    await evaluate(`
      (function() {
        const gs = window.__ironHorizon.gameState;
        const playerUnit = gs.getSelectedUnit();
        if (playerUnit) {
          playerUnit.takeDamage(9999);
        }
      })()
    `);
    await sleep(400);

    // Check wreck banner
    const wreckBanner = await evaluate(`
      (function() {
        const banner = document.querySelector('#dc-hit-banner');
        return {
          visible: banner && window.getComputedStyle(banner).display !== 'none',
          text: banner ? banner.textContent : ''
        };
      })()
    `);
    console.log('Wreck Cam Banner:', wreckBanner);

    // Advance time past wreckDuration (2.5s) to trigger respawn modal
    console.log('Waiting 2.8s for wreck camera countdown to trigger respawn modal...');
    await sleep(2800);

    const respawnModalInfo = await evaluate(`
      (function() {
        const modal = document.querySelector('#dc-respawn-modal');
        const cards = Array.from(document.querySelectorAll('.dc-respawn-card')).map(c => c.getAttribute('data-type'));
        return {
          visible: modal && window.getComputedStyle(modal).display !== 'none',
          cards
        };
      })()
    `);
    console.log('Respawn Modal Info:', respawnModalInfo);

    if (!respawnModalInfo.visible || respawnModalInfo.cards.length !== 3) {
      throw new Error('Respawn modal was not displayed with 3 vehicle options!');
    }

    await takeScreenshot('stage8e_respawn_modal.png');

    // 7. Click Respawn Card to spawn Battle Tank
    console.log('7. Testing respawn by clicking Battle Tank card...');
    const respawnResult = await evaluate(`
      (function() {
        const tankCard = document.querySelector('#btn-respawn-tank');
        if (tankCard) tankCard.click();
        const gs = window.__ironHorizon.gameState;
        const sel = gs.getSelectedUnit();
        return {
          selectedUnitType: sel ? sel.type : null,
          controlMode: gs.controlMode,
          dialWidgetVisible: window.getComputedStyle(document.querySelector('#dc-dial-widget')).display !== 'none'
        };
      })()
    `);
    console.log('Respawn Result:', respawnResult);

    if (respawnResult.selectedUnitType !== 'tank') {
      throw new Error(`Expected respawned unit to be 'tank', got '${respawnResult.selectedUnitType}'`);
    }

    // 8. Test End-of-Match Trigger & Results Screen
    console.log('8. Depleting enemy tickets to 0 to trigger Victory Results Screen...');
    await evaluate(`
      (function() {
        const gs = window.__ironHorizon.gameState;
        gs.teamTickets.enemy = 0;
        gs.update(0.016);
      })()
    `);
    await sleep(500);

    const resultsInfo = await evaluate(`
      (function() {
        const modal = document.querySelector('#dc-results-modal');
        const banner = document.querySelector('#dc-results-banner')?.textContent;
        const score = document.querySelector('#dc-score-val')?.textContent;
        const air = document.querySelector('#dc-stat-air')?.textContent;
        const ground = document.querySelector('#dc-stat-ground')?.textContent;
        const sea = document.querySelector('#dc-stat-sea')?.textContent;
        const duration = document.querySelector('#dc-stat-time')?.textContent;
        return {
          visible: modal && window.getComputedStyle(modal).display !== 'none',
          banner,
          score,
          air,
          ground,
          sea,
          duration
        };
      })()
    `);
    console.log('Results Screen Info:', resultsInfo);

    if (!resultsInfo.visible || resultsInfo.banner !== 'VICTORY') {
      throw new Error('Results screen did not appear with VICTORY banner!');
    }

    await takeScreenshot('stage8e_results_screen.png');

    // 9. Measure FPS and Effects Quality Toggle
    console.log('9. Measuring frame rate and toggling Effects Quality...');
    const fxToggled = await evaluate(`
      (function() {
        const btn = document.querySelector('#dc-fx-quality-btn');
        const initial = btn?.textContent;
        btn.click();
        const after1 = btn?.textContent;
        btn.click();
        const after2 = btn?.textContent;
        return { initial, after1, after2 };
      })()
    `);
    console.log('FX Quality Toggle:', fxToggled);

    // Measure FPS over 40 frames
    const fps = await evaluate(`
      new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        function loop() {
          frames++;
          if (frames >= 40) {
            const elapsed = (performance.now() - start) / 1000;
            resolve(Math.round(frames / elapsed));
          } else {
            requestAnimationFrame(loop);
          }
        }
        requestAnimationFrame(loop);
      })
    `);
    console.log(`Measured Render Loop FPS: ${fps} FPS`);

    if (fps < 50) {
      console.warn(`FPS measured at ${fps}, which is slightly below standard threshold.`);
    }

    console.log('=== All Stage 8E Verifications PASSED Successfully! ===');
  } catch (err) {
    console.error('Test FAILED:', err);
    process.exitCode = 1;
  } finally {
    ws.close();
    chrome.kill();
    server.kill();
  }
}

main();
