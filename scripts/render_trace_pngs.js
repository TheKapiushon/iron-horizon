import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const DEBUG_PORT = 9298;
const ARTIFACTS_DIR = 'C:/Users/Norozi/.gemini/antigravity/brain/58f76eb7-1402-4266-895b-87ed2d8a805b';

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

async function captureUrl(url, outputPath, width = 1200, height = 900) {
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${DEBUG_PORT}`,
    '--no-sandbox',
    `--window-size=${width},${height}`,
    url
  ]);

  let targetList = null;
  for (let i = 0; i < 40; i++) {
    await sleep(200);
    try {
      const res = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/list`);
      targetList = await res.json();
      if (targetList && targetList.length > 0) break;
    } catch (e) {}
  }

  if (!targetList || targetList.length === 0) {
    chrome.kill();
    throw new Error('Chrome failed to start');
  }

  const ws = new WebSocket(targetList[0].webSocketDebuggerUrl);
  let id = 1;
  const pending = new Map();
  ws.onmessage = (evt) => {
    const data = JSON.parse(evt.data);
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)(data.result);
      pending.delete(data.id);
    }
  };
  await new Promise(r => ws.onopen = r);

  function send(method, params = {}) {
    return new Promise(res => {
      const msgId = id++;
      pending.set(msgId, res);
      ws.send(JSON.stringify({ id: msgId, method, params }));
    });
  }

  await send('Page.enable');
  await sleep(1000);

  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const buf = Buffer.from(shot.data, 'base64');
  fs.writeFileSync(outputPath, buf);
  console.log(`Saved ${path.basename(outputPath)} (${buf.length} bytes)`);

  ws.close();
  chrome.kill();
  await sleep(500);
}

async function main() {
  console.log('Rendering minimap trace PNGs from SVGs...');
  
  // 1. Render Gallery
  const galleryHtml = path.join(ARTIFACTS_DIR, 'movement_traces_gallery.html');
  if (fs.existsSync(galleryHtml)) {
    await captureUrl(`file:///${galleryHtml}`, path.join(ARTIFACTS_DIR, 'minimap_traces_gallery.png'), 1400, 1600);
  }

  // 2. Render each class trace
  const classes = ['fighter', 'bomber', 'tank', 'ship', 'sam_long'];
  for (const c of classes) {
    const svgPath = path.join(ARTIFACTS_DIR, `minimap_trace_${c}.svg`);
    if (fs.existsSync(svgPath)) {
      await captureUrl(`file:///${svgPath}`, path.join(ARTIFACTS_DIR, `minimap_trace_${c}.png`), 900, 900);
    }
  }

  console.log('✓ All minimap trace PNGs successfully captured and saved to artifacts directory!');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
