import { spawn } from 'child_process';
import http from 'http';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5178;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9268;

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function main() {
  console.log('--- Iron Horizon Runtime Startup Audit ---');

  // Start Vite preview
  const server = spawn('npx', ['vite', 'preview', '--port', PORT.toString(), '--host', '127.0.0.1'], {
    cwd: 'D:\\IronHorizon',
    shell: true
  });

  server.stdout.on('data', d => {
    const s = d.toString().trim();
    if (s.includes('Local:')) console.log('[Server ready]:', s);
  });

  // Wait for server
  for (let i = 0; i < 25; i++) {
    await sleep(250);
    try {
      const res = await fetch(URL);
      if (res.ok) break;
    } catch (e) {}
  }

  // Launch Chrome
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    '--window-size=1280,720',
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

  if (!targetList || targetList.length === 0) {
    console.error('Failed to get CDP targets');
    server.kill();
    chrome.kill();
    process.exit(1);
  }

  const target = targetList[0];
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let idCounter = 1;
  const pending = new Map();
  const consoleErrors = [];
  const consoleWarnings = [];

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
      const type = msg.params.type;
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      if (type === 'error') {
        consoleErrors.push(texts.join(' '));
        console.error('[Browser Error]:', ...texts);
      } else if (type === 'warning') {
        consoleWarnings.push(texts.join(' '));
      }
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const text = msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text;
      consoleErrors.push(text);
      console.error('[Browser Exception]:', text);
    }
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

  console.log('Waiting for initial page load and Three.js scene setup (3s)...');
  await sleep(3000);

  // Check globals and scene state
  const state = await send('Runtime.evaluate', {
    expression: `(() => {
      return {
        hasIronHorizon: Boolean(window.__ironHorizon),
        currentScreen: window.__ironHorizon?.menuManager?.currentScreen,
        unitsCount: window.__ironHorizon?.getUnits ? window.__ironHorizon.getUnits().length : 0,
        activeMap: window.__ironHorizon?.gameState?.activeMapId,
        controlMode: window.__ironHorizon?.gameState?.controlMode
      };
    })()`,
    returnByValue: true
  });

  console.log('Engine state on startup:', state.result?.value);

  // Check Build Stamp in Main Menu
  const stampInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const el = document.getElementById('menu-build-stamp');
      return {
        exists: Boolean(el),
        text: el ? el.innerText : null,
        visible: el ? window.getComputedStyle(el).display !== 'none' : false
      };
    })()`,
    returnByValue: true
  });
  console.log('Build Stamp DOM Status:', stampInfo.result?.value);

  // Capture screenshot of Main Menu with build stamp
  const screenshotData = await send('Page.captureScreenshot', { format: 'png' });
  if (screenshotData?.data) {
    import('fs').then(fs => {
      fs.writeFileSync('C:\\Users\\Norozi\\.gemini\\antigravity\\brain\\becac893-ee6f-436f-8352-e1bf47b606b7\\sync_main_menu_stamp.png', Buffer.from(screenshotData.data, 'base64'));
      console.log('[Screenshot saved]: sync_main_menu_stamp.png');
    });
  }

  // Open New Game dialog
  console.log('Testing opening New Game modal...');
  await send('Runtime.evaluate', {
    expression: `(() => {
      const btn = document.getElementById('btn-open-newgame');
      if (btn) btn.click();
    })()`
  });

  await sleep(1000);

  // Check map cards
  const modalInfo = await send('Runtime.evaluate', {
    expression: `(() => {
      const cards = document.querySelectorAll('.map-tactical-card');
      return {
        modalVisible: !document.getElementById('screen-newgame-modal').classList.contains('hidden'),
        mapCardCount: cards.length,
        selectedMap: document.querySelector('.map-tactical-card.selected')?.getAttribute('data-map')
      };
    })()`,
    returnByValue: true
  });

  console.log('Modal status:', modalInfo.result?.value);

  console.log('\n--- Summary of Startup Diagnostics ---');
  console.log(`Console Errors: ${consoleErrors.length}`);
  console.log(`Console Warnings: ${consoleWarnings.length}`);

  ws.close();
  chrome.kill();
  server.kill();

  if (consoleErrors.length > 0) {
    console.error('FAILED: Detected console errors on startup.');
    process.exit(1);
  } else {
    console.log('PASSED: Clean startup with zero console errors.');
    process.exit(0);
  }
}

main().catch(err => {
  console.error('Audit failed:', err);
  process.exit(1);
});
