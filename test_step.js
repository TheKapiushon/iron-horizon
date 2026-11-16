import { spawn } from 'child_process';
import fs from 'fs';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 5192;
const URL = `http://127.0.0.1:${PORT}/`;
const DEBUG_PORT = 9245;
const ARTIFACT_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/16cf6567-3d6f-4bba-9378-034bd277e794';

async function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function runStep(screenshotName = 'baseline.png', customCode = '') {
  console.log(`Testing with screenshot ${screenshotName}...`);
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

  if (!targetList || targetList.length === 0) {
    console.error('Failed to connect to Chrome debugging endpoint.');
    chrome.kill();
    return null;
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
    if (msg.method === 'Runtime.consoleAPICalled') {
      const texts = (msg.params.args || []).map(a => a.value !== undefined ? a.value : a.description);
      console.log('[Browser Console]', ...texts);
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      console.error('[Browser Exception]', msg.params.exceptionDetails);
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

  // Wait for 2.0 seconds, then start game if menu is visible
  await sleep(2000);
  await send('Runtime.evaluate', {
    expression: `(() => {
      const openBtn = document.getElementById('btn-open-newgame');
      if (openBtn) openBtn.click();
      setTimeout(() => {
        const launchBtn = document.getElementById('btn-launch-battle');
        if (launchBtn) launchBtn.click();
      }, 400);
    })()`
  });
  // Wait for match loading & asset initialization to settle
  await sleep(3500);

  if (customCode) {
    await send('Runtime.evaluate', { expression: customCode });
    await sleep(1000);
  }

  // Measure FPS over 2 seconds
  const fpsData = await send('Runtime.evaluate', {
    expression: `(() => {
      const fps = window.__ironHorizon ? window.__ironHorizon.getFps() : 0;
      const el = document.getElementById('fps-val');
      const text = el ? el.textContent : '';
      const quality = (window.__ironHorizon && window.__ironHorizon.renderer) ? window.__ironHorizon.renderer.quality : 'unknown';
      return { fps, text, quality };
    })()`,
    returnByValue: true
  });

  // Capture screenshot
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const outPath = `${ARTIFACT_DIR}/${screenshotName}`;
  fs.writeFileSync(outPath, Buffer.from(shot.data, 'base64'));
  console.log(`Screenshot saved to: ${outPath}`);

  ws.close();
  chrome.kill();

  console.log('Result:', fpsData.result.value);
  return fpsData.result.value;
}

const shotName = process.argv[2] || 'baseline.png';
const code = process.argv[3] || '';
runStep(shotName, code).then(() => process.exit(0)).catch(err => {
  console.error(err);
  process.exit(1);
});
